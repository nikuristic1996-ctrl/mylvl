import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, AlertTriangle, Eye, RefreshCw, Settings2, Shield, Unlink } from "lucide-react";
import { CpButton, CpInfo } from "../../components/cp/ui";
import { supabase } from "../../services/supabase";
import { invokeForScope, isCurrentSessionScope, isSessionChange, requestForScope, type SessionScope } from "../../state/sessionScope.ts";
import { t, tSafe, tFormat, formatLocaleDate, formatLocaleNumber, formatMeasure } from "../../i18n/i18n";
import { GarminHistoryAwards, chunkIds, type AwardPreview, type AwardResultItem } from "./GarminHistoryAwards";
import { getGarminSyncBlockReason, getGarminSyncExpMode, isGarminExpSafetyStatus, GARMIN_STATUS_MAX_AGE_MS, GARMIN_SYNC_EXP_MODE_LABELS } from "./garminStatus";

type GarminStatus = {
  configured: boolean;
  lastSuccessfulSyncAt: string | null;
  lastErrorCode: string | null;
  importedActivityCount: number;
  keyExpiresAt: string | null;
  automaticSync: boolean;
  expAwardsEnabled: boolean;
  automaticExpAwardsEnabled: boolean;
  automaticExpAwardsActivationPending: boolean;
  automaticExpAwardsActivatedAt: string | null;
};
type ImportedActivity = {
  provider_activity_id: string;
  activity_type: string;
  started_at: string;
  duration_seconds: number | null;
  elapsed_duration_seconds: number | null;
  moving_duration_seconds: number | null;
  distance_meters: number | null;
  average_heart_rate_bpm: number | null;
  data_quality: "complete" | "partial";
  possible_duplicate_activity_id: string | null;
  possible_duplicate_activity_ids: string[];
  possible_duplicate_count: number;
  linked_activity_id: string | null;
  exp_award_status?: string | null;
  exp_award_reason?: string | null;
};

type ActivityCandidate = { id: string; activity_type: string; activity_date: string; distance_km: number | null };
function dateValue(date: Date) { return date.toISOString().slice(0, 10); }
function rangeStart(days: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days + 1);
  return dateValue(d);
}
function garminErrorLabel(code: string) {
  const labels: Record<string, string> = {
    garmin_auth_failed: t("Garmin rejected the Personal API key or bearer token."),
    garmin_rate_limited: t("Garmin rate limit reached; wait before retrying."),
    garmin_response_shape: t("Garmin returned a response MYLVL cannot safely parse."),
    garmin_result_limit: t("The selected period exceeds the 1,000 activity import limit."),
    garmin_token_unavailable: t("The Garmin token endpoint failed."),
    garmin_activity_unavailable: t("Garmin Activity Search failed."),
    garmin_network_error: t("A network error interrupted the Garmin request."),
    garmin_timeout: t("The Garmin request timed out."),
    garmin_storage_error: t("Supabase could not read, save, or finalize Garmin sync state."),
    garmin_processing_error: t("The Garmin response could not be processed safely."),
    garmin_unavailable: t("Garmin could not be reached."),
    configuration_missing: t("Garmin server configuration is incomplete."),
  };
  return labels[code] ?? t("Garmin sync failed.");
}
/** A failed sync: readable message plus the sanitized server diagnostic (code · stage · HTTP status) for the details. */
class GarminSyncError extends Error {
  constructor(message: string, readonly detail: string | null) { super(message); }
}
async function safeSyncError(data: any, invokeError: any): Promise<GarminSyncError> {
  let safeBody = data;
  const response = invokeError?.context;
  if ((!safeBody || typeof safeBody.code !== "string") && response && typeof response.clone === "function") {
    safeBody = await response.clone().json().catch(() => null);
  }
  if (safeBody && typeof safeBody.code === "string") {
    const code = safeBody.code;
    const status = Number.isInteger(safeBody?.diagnostic?.httpStatus)
      && safeBody.diagnostic.httpStatus >= 100 && safeBody.diagnostic.httpStatus <= 599
      ? safeBody.diagnostic.httpStatus : null;
    const stage = ["token_request", "activity_search", "database", "database_read", "database_save", "normalization", "lease", "sync_finalize", "award_processing"].includes(safeBody?.diagnostic?.stage)
      ? safeBody.diagnostic.stage : null;
    // Phase 9.5g: the readable message is shown; code, stage and HTTP status stay available as technical detail.
    return new GarminSyncError(garminErrorLabel(code), code + (stage ? " · " + stage : "") + (status ? " · HTTP " + status : ""));
  }
  const status = typeof response?.status === "number" ? response.status : null;
  tFormat("Garmin sync returned HTTP {status}. Check the sanitized server diagnostic code.", { status })
  return new GarminSyncError(t("The Garmin sync service is not available. Server setup or migration may still be pending."), status ? "HTTP " + status : null);
}
function formatSeconds(value: number | null) {
  if (value === null || !Number.isFinite(value) || value <= 0) return "—";
  const whole = Math.round(value);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const seconds = whole % 60;
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}` : `${minutes}:${String(seconds).padStart(2, "0")}`;
}
/** Import and EXP booking are reported separately: a failed booking never turns a successful import into an error. */
function syncAwardText(data: any): string {
  const award = data?.award;
  if (!award || award.status === "disabled") {
    return data?.expStatus === "automatic_since_activation"
      ? t("The server automatically evaluated only eligible activities recorded at or after the activation boundary.")
      : t("This sync awarded no EXP.");
  }
  if (award.status === "failed" && !Number(award.awarded ?? 0)) return t("Import succeeded. Automatic EXP booking failed and is retried on the next sync.");
  const text = tFormat("Automatic EXP: booked {booked} · skipped {skipped} · failed {failed}.", {
    booked: formatLocaleNumber(Number(award.awarded ?? 0)),
    skipped: formatLocaleNumber(Number(award.skipped ?? 0)),
    failed: formatLocaleNumber(Number(award.failed ?? 0) + Number(award.notAttempted ?? 0)),
  });
  return award.retry === "next_sync" ? text + " " + t("Unfinished bookings are retried on the next sync.") : text;
}
function niceDate(value: string | null) {
  if (!value) return t("Never");
  return formatLocaleDate(value, { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Garmin card of the signed-in account. Every request (status, import reads, link, preview, award, clear,
 * sync) is sent with the token of the sign-in it was started for (`invokeForScope`/`requestForScope`); after
 * a sign-out, an account switch or a new sign-in of the same account, nothing more is sent for the old sign-in
 * and its late responses, errors and `finally` blocks leave the visible state alone.
 */
export function GarminSettingsCard({ scope, onDataChanged }: { scope: SessionScope; onDataChanged?: () => void }) {
  const [status, setStatus] = useState<GarminStatus | null>(null);
  const [statusCheckedAt, setStatusCheckedAt] = useState<number | null>(null);
  const [statusRefreshing, setStatusRefreshing] = useState(false);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [activities, setActivities] = useState<ImportedActivity[]>([]);
  const [awardPreview, setAwardPreview] = useState<AwardPreview | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [candidateActivities, setCandidateActivities] = useState<Record<string, ActivityCandidate>>({});
  const [period, setPeriod] = useState("90");
  const [fromDate, setFromDate] = useState(rangeStart(90));
  const [untilDate, setUntilDate] = useState(dateValue(new Date()));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setErrorText] = useState("");
  /** Technical detail of the last error (sanitized server diagnostic), shown only in the advanced section. */
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const setError = (text: string, detail: string | null = null) => { setErrorText(text); setErrorDetail(detail); };
  const [advancedOpen, setAdvancedOpen] = useState(false);
  // Everything shown belongs to one sign-in. When the scope changes (also for the same user with a new session)
  // the state is reset during this render, before anything is painted, rather than afterwards in an effect.
  const [viewGeneration, setViewGeneration] = useState(scope.generation);
  if (viewGeneration !== scope.generation) {
    setViewGeneration(scope.generation);
    setStatus(null); setStatusCheckedAt(null); setStatusRefreshing(false);
    setActivities([]); setAwardPreview(null); setCandidateActivities({});
    setBusy(false); setMessage(""); setError("");
  }
  const ownView = viewGeneration === scope.generation;
  const shownActivities = ownView ? activities : [];
  const signedIn = Boolean(scope.userId);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  /** True while this card is mounted and `owner` is still the active sign-in. */
  const owns = (owner: SessionScope) => mounted.current && isCurrentSessionScope(owner);
  const statusRequestIdRef = useRef(0);
  /** Generation of the sign-in whose sync is running, or null. */
  const syncInFlightRef = useRef<number | null>(null);

  const refresh = useCallback(async (owner: SessionScope = scope): Promise<void> => {
    if (!owns(owner)) return;
    if (!owner.userId || !supabase) {
      setStatus(null); setStatusCheckedAt(null); setStatusRefreshing(false);
      return;
    }
    const userId = owner.userId;
    const requestId = ++statusRequestIdRef.current;
    const stillCurrent = () => requestId === statusRequestIdRef.current && owns(owner);
    setStatusRefreshing(true);
    setError("");
    try {
      const { data, error: invokeError } = await invokeForScope(owner, "garmin-personal", { action: "status" });
      if (!stillCurrent()) return;
      if (invokeError) {
        setStatus(null); setStatusCheckedAt(null); setActivities([]);
        setError(t("Garmin status is not available yet. The server setup or migration may still be pending."));
        return;
      }
      if (!data || typeof data !== "object" || data.error) {
        setStatus(null); setStatusCheckedAt(null); setActivities([]);
        setError(typeof data?.error === "string" ? data.error : t("Garmin status response is invalid."));
        return;
      }
      if (!isGarminExpSafetyStatus(data)) {
        setStatus(null); setStatusCheckedAt(null); setActivities([]);
        setError(t("Garmin safety status is incomplete or invalid. Sync is blocked."));
        return;
      }
      const loadedStatus = data as GarminStatus;
      setStatus(loadedStatus);
      setStatusCheckedAt(Date.now());

      const { data: rows, error: rowError } = await requestForScope(owner, (client, authorization) => client.from("garmin_activity_imports")
        .select("provider_activity_id,activity_type,started_at,duration_seconds,elapsed_duration_seconds,moving_duration_seconds,distance_meters,average_heart_rate_bpm,data_quality,possible_duplicate_activity_id,possible_duplicate_activity_ids,possible_duplicate_count,linked_activity_id,exp_award_status,exp_award_reason")
        .eq("user_id", userId).order("started_at", { ascending: false }).limit(10)
        .setHeader("Authorization", authorization));
      if (!stillCurrent()) return;
      if (rowError) {
        setError(t("Could not load your private Garmin import history."));
        return;
      }
      const imported = (rows ?? []) as ImportedActivity[];
      setActivities(imported);
      const ids = [...new Set(imported.flatMap((item) => item.possible_duplicate_activity_ids ?? (item.possible_duplicate_activity_id ? [item.possible_duplicate_activity_id] : [])))];
      if (ids.length) {
        const { data: matches, error: candidateError } = await requestForScope(owner, (client, authorization) => client.from("activities")
          .select("id,activity_type,activity_date,distance_km").in("id", ids)
          .setHeader("Authorization", authorization));
        if (!stillCurrent()) return;
        if (candidateError) {
          setError(t("Could not load possible duplicate details."));
          return;
        }
        setCandidateActivities(Object.fromEntries(((matches ?? []) as ActivityCandidate[]).map((item) => [item.id, item])));
      }
      return;
    } catch (e) {
      if (stillCurrent() && !isSessionChange(e)) {
        setStatus(null);
        setStatusCheckedAt(null);
        setActivities([]);
        setError(t("Garmin status refresh failed."));
      }
      return;
    } finally {
      if (stillCurrent()) setStatusRefreshing(false);
    }
  }, [scope]);

  useEffect(() => { void refresh(scope); }, [refresh]);
  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, []);

  const syncSafetyBlock = getGarminSyncBlockReason({
    status, checkedAt: statusCheckedAt, refreshing: statusRefreshing, now: clockNow,
    maxAgeMs: GARMIN_STATUS_MAX_AGE_MS,
  });
  const syncExpMode = getGarminSyncExpMode(status);
  const syncExpMessage = syncSafetyBlock
    ? t("EXP effect unavailable until a fresh, valid server status is loaded.")
    : syncExpMode === "automatic_awards_active"
      ? t("Automatic EXP is active. This manual sync can create MYLVL activities and award EXP for eligible activities at or after the activation boundary; registration time, duplicate checks and daily limits still apply.")
      : syncExpMode === "automatic_activation_pending"
        ? t("Automatic EXP is awaiting its first manual sync. That sync sets the server activation boundary; only eligible activities at or after the boundary can receive EXP.")
        : syncExpMode === "manual_historical_awards"
          ? t("This sync imports history without EXP. A separate preview and explicit confirmation are required for manual historical awards.")
          : t("This sync imports Garmin history only and awards no EXP.");

  /** Error message of a failed action, unless the action belonged to a sign-in that is no longer active. */
  const failed = (owner: SessionScope, e: unknown, fallback: string) => {
    if (!owns(owner) || isSessionChange(e)) return;
    setError(e instanceof Error ? e.message : fallback, e instanceof GarminSyncError ? e.detail : null);
  };

  const linkMatch = async (item: ImportedActivity, activityId: string) => {
    if (!supabase || !scope.userId) return;
    const owner = scope;
    const candidate = candidateActivities[activityId];
    const description = candidate ? tSafe(candidate.activity_type) + " " + t("on") + " " + formatLocaleDate(candidate.activity_date) + (candidate.distance_km == null ? "" : " · " + formatMeasure(candidate.distance_km) + " km") : t("the selected existing activity");
    if (!window.confirm(tFormat("Link this Garmin summary to {activity}? This does not create an activity or award EXP.", { activity: description }))) return;
    if (!owns(owner)) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const { data, error: invokeError } = await invokeForScope(owner, "garmin-personal", {
        action: "link", providerActivityId: item.provider_activity_id, activityId,
      });
      if (invokeError || data?.error) throw new Error(data?.error ?? t("Could not link the activity."));
      setMessage(t("Linked to the existing MYLVL activity. No activity or EXP was changed."));
      await refresh(owner);
    } catch (e) { failed(owner, e, t("Could not link the activity.")); }
    finally { if (owns(owner)) setBusy(false); }
  };

  const previewAwards = async () => {
    if (!supabase || !scope.userId) return;
    const owner = scope;
    setBusy(true); setError(""); setMessage(""); setAwardPreview(null);
    try {
      const { data, error: invokeError } = await invokeForScope(owner, "garmin-personal", { action: "preview_awards" });
      if (invokeError || data?.error) throw new Error(data?.error ?? t("Could not create the award preview."));
      setAwardPreview(data as AwardPreview);
      setPreviewKey((value) => value + 1);
      setMessage(t("Read-only preview created. No activities or EXP were changed."));
    } catch (e) { failed(owner, e, t("Could not create the award preview.")); }
    finally { if (owns(owner)) setBusy(false); }
  };

  /**
   * Books the selected historical activities. Only provider ids are sent (max. 100 per request); the server
   * re-checks eligibility and EXP immediately before each booking. Returns null when the sign-in changed.
   */
  const submitAwards = async (ids: string[]): Promise<AwardResultItem[] | null> => {
    if (!supabase || !scope.userId || !status?.expAwardsEnabled || !ids.length) return null;
    const owner = scope;
    if (!owns(owner)) return null;
    setBusy(true); setError(""); setMessage("");
    const collected: AwardResultItem[] = [];
    try {
      for (const chunk of chunkIds(ids)) {
        // Sent only with the confirming sign-in's token; after a sign-in change nothing more is sent.
        if (!owns(owner)) return null;
        const { data, error: invokeError } = await invokeForScope(owner, "garmin-personal", {
          action: "award_pending", confirmAward: true, providerActivityIds: chunk,
        });
        if (invokeError || data?.error || !Array.isArray(data?.results)) {
          // Earlier chunks stay booked; this chunk is reported as failed and can be retried safely.
          collected.push(...chunk.map((providerActivityId) => ({ providerActivityId, outcome: "failed" as const, xp: 0, reason: "storage_error" })));
          continue;
        }
        collected.push(...(data.results as AwardResultItem[]));
      }
      if (!owns(owner)) return null;
      const booked = collected.filter((item) => item.outcome === "awarded");
      setMessage(tFormat("Booked {booked} · skipped {skipped} · failed {failed}. EXP booked: {xp}.", {
        booked: formatLocaleNumber(booked.length),
        skipped: formatLocaleNumber(collected.filter((item) => item.outcome === "skipped").length),
        failed: formatLocaleNumber(collected.filter((item) => item.outcome === "failed" || item.outcome === "not_attempted").length),
        xp: formatLocaleNumber(booked.reduce((sum, item) => sum + Number(item.xp || 0), 0)),
      }));
      onDataChanged?.();
      await refresh(owner);
      return collected;
    } catch (e) { failed(owner, e, t("The Garmin award action failed.")); return collected.length ? collected : null; }
    finally { if (owns(owner)) setBusy(false); }
  };

  const clearImportedData = async () => {
    if (!supabase || !scope.userId || status?.configured) return;
    const owner = scope;
    if (!window.confirm(t("Delete all imported Garmin summaries? This never deletes MYLVL activities or EXP. First revoke the Personal API key in Garmin Connect and remove GARMIN_PERSONAL_API_KEY from Supabase Edge Function secrets."))) return;
    if (!owns(owner)) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const { data, error: invokeError } = await invokeForScope(owner, "garmin-personal", { action: "clear" });
      if (invokeError || data?.error) throw new Error(data?.error ?? t("Garmin data could not be cleared."));
      setMessage(tFormat("Deleted {count} private Garmin summaries. MYLVL activities and EXP were unchanged.", { count: formatLocaleNumber(data.deletedSummaries) }));
      await refresh(owner);
    } catch (e) { failed(owner, e, t("Garmin data could not be cleared.")); }
    finally { if (owns(owner)) setBusy(false); }
  };

  const sync = async () => {
    const owner = scope;
    if (syncInFlightRef.current === owner.generation) return;
    syncInFlightRef.current = owner.generation;
    let statusCheckInFlight = false;
    try {
      if (!owner.userId || !supabase) {
        setError(t("Sign in to the MYLVL account authorized for Garmin."));
        return;
      }
      const cachedSafetyBlock = getGarminSyncBlockReason({
        status, checkedAt: statusCheckedAt, refreshing: statusRefreshing, now: Date.now(),
        maxAgeMs: GARMIN_STATUS_MAX_AGE_MS,
      });
      if (cachedSafetyBlock || !status?.configured) {
        setError(tFormat("Garmin sync is blocked: {reason}.", { reason: t(cachedSafetyBlock ?? "server Garmin configuration is unavailable") }));
        return;
      }

      // Re-read the owner-bound status immediately before the sync. This call is
      // read-only and ensures a recently changed server flag cannot be hidden by
      // an otherwise still-fresh client cache.
      setError("");
      setStatusRefreshing(true);
      statusCheckInFlight = true;
      const { data: latestData, error: statusError } = await invokeForScope(owner, "garmin-personal", {
        action: "status",
      });
      if (statusError || !latestData || typeof latestData !== "object" || latestData.error
        || !isGarminExpSafetyStatus(latestData)) {
        setStatus(null);
        setStatusCheckedAt(null);
        throw new Error(t("Fresh Garmin EXP status could not be verified. Sync is blocked."));
      }
      const latestStatus = latestData as GarminStatus;
      const checkedAt = Date.now();
      setStatus(latestStatus);
      setStatusCheckedAt(checkedAt);
      setStatusRefreshing(false);
      statusCheckInFlight = false;

      const liveSafetyBlock = getGarminSyncBlockReason({
        status: latestStatus, checkedAt, refreshing: false, now: Date.now(),
        maxAgeMs: GARMIN_STATUS_MAX_AGE_MS,
      });
      if (liveSafetyBlock || !latestStatus.configured) {
        throw new Error(tFormat("Garmin sync is blocked: {reason}.", { reason: t(liveSafetyBlock ?? "server Garmin configuration is unavailable") }));
      }

      const mode = getGarminSyncExpMode(latestStatus);
      if (!mode) throw new Error(t("Garmin sync is blocked: server EXP status is invalid."));
      const confirmation = mode === "automatic_activation_pending"
        ? t("Automatic EXP is configured but not active yet. This sync will set the permanent activation boundary, even if the Garmin request later fails. The server may create MYLVL activities and award EXP only for eligible activities at or after that boundary; older activities remain history-only. Continue?")
        : mode === "automatic_awards_active"
          ? tFormat("Automatic EXP is active from {date}. This sync may create MYLVL activities and award EXP for eligible activities at or after that boundary. Registration time, duplicate detection and daily limits are checked again on the server. Continue?", { date: niceDate(latestStatus.automaticExpAwardsActivatedAt) })
          : null;
      if (confirmation && !window.confirm(confirmation)) return;

      const finalSafetyBlock = getGarminSyncBlockReason({
        status: latestStatus, checkedAt, refreshing: false, now: Date.now(),
        maxAgeMs: GARMIN_STATUS_MAX_AGE_MS,
      });
      if (finalSafetyBlock || !latestStatus.configured) {
        throw new Error(tFormat("Garmin sync is blocked: {reason}.", { reason: t(finalSafetyBlock ?? "server Garmin configuration is unavailable") }));
      }

      const start = period === "custom" ? fromDate : rangeStart(Number(period));
      const end = period === "custom" ? untilDate : dateValue(new Date());
      if (!owns(owner)) return;
      setBusy(true); setError(""); setMessage("");
      // Pinned to the sign-in that confirmed the sync; never sent with a token of a later sign-in.
      const { data, error: invokeError } = await invokeForScope(owner, "garmin-personal", {
        action: "sync", fromDate: start, untilDate: end,
      });
      if (invokeError || data?.error) throw await safeSyncError(data, invokeError);
      if (!owns(owner)) return;
      setMessage(tFormat("Processed {count} Garmin activity summaries. EXP awarded: {xp}.", { count: formatLocaleNumber(data.processed), xp: formatLocaleNumber(Number(data.expAwarded ?? 0)) })
        + " " + syncAwardText(data));
      onDataChanged?.();
      await refresh(owner);
    } catch (e) { failed(owner, e, t("Garmin sync failed.")); }
    finally {
      if (owns(owner)) {
        if (statusCheckInFlight) setStatusRefreshing(false);
        setBusy(false);
      }
      if (syncInFlightRef.current === owner.generation) syncInFlightRef.current = null;
    }
  };

  const candidatesOf = (a: ImportedActivity) => a.possible_duplicate_activity_ids ?? (a.possible_duplicate_activity_id ? [a.possible_duplicate_activity_id] : []);
  const needsReview = shownActivities.filter((a) => !a.linked_activity_id && candidatesOf(a).length > 0).length;
  const connection = statusRefreshing && !status ? { label: t("Checking…"), tone: "is-muted" }
    : status ? (status.configured ? { label: t("Connected"), tone: "is-on" } : { label: t("Setup required"), tone: "is-muted" })
      : { label: t("Status unavailable"), tone: "is-alert" };
  // Automatic EXP award (server state, read-only): active since the activation boundary, waiting for the first manual
  // sync, or off; manual historical bookings are listed separately in the details.
  const automaticText = !status ? t("Unavailable")
    : status.automaticExpAwardsEnabled ? tFormat("Active since {date}", { date: niceDate(status.automaticExpAwardsActivatedAt) })
      : status.automaticExpAwardsActivationPending ? t("Starts with the next sync") : t("Off");
  const yesNo = (value: boolean) => value ? t("Yes") : t("No");
  const onOff = (value: boolean) => value ? t("Enabled") : t("Disabled");

  // Phase 9.5g: compact card. Visible: connection, last successful sync, automatic EXP, sync effect or block, errors,
  // the sync button and the historical EXP preview. Technical details and management actions are collapsible. Every
  // request, confirmation and safety check above is unchanged.
  return (
    <section className="cp-card garmin-card" aria-labelledby="garmin-heading">
      <div className="settings-card-head">
        <span className="settings-icon is-blue" aria-hidden="true"><Activity size={18} /></span>
        <h3 id="garmin-heading">{t("Garmin Connect")}</h3>
        {signedIn && <span className={`settings-chip ${connection.tone}`} data-testid="garmin-connection">{connection.label}</span>}
      </div>
      {!signedIn ? (
        <p className="settings-note">{t("Sign in to manage your Garmin connection.")}</p>
      ) : (
        <>
          <dl className="settings-facts">
            <div><dt>{t("Last successful sync")}</dt><dd>{status ? niceDate(status.lastSuccessfulSyncAt) : "–"}</dd></div>
            <div><dt>{t("Automatic EXP award")}</dt><dd data-testid="garmin-auto-exp">{automaticText}</dd></div>
          </dl>
          <div className={`garmin-exp-safety${syncSafetyBlock ? " is-blocked" : " is-clear"}`}>
            {syncSafetyBlock
              ? <p className="garmin-exp-safety-block" role="alert"><AlertTriangle size={15} aria-hidden="true" /> {tFormat("Sync blocked: {reason}", { reason: t(syncSafetyBlock) })}</p>
              : status && <p className="garmin-exp-safety-clear" data-testid="garmin-sync-exp-mode"><Shield size={15} aria-hidden="true" /> {tFormat("Sync effect: {mode}", { mode: syncExpMode ? t(GARMIN_SYNC_EXP_MODE_LABELS[syncExpMode]) : "—" })}</p>}
            {status && <CpInfo label={t("What a sync does")}><p>{t("Scheduled sync is off.")} {tSafe(syncExpMessage)}</p></CpInfo>}
            <button className="garmin-status-refresh" type="button" onClick={() => void refresh()} disabled={busy || statusRefreshing}>
              <RefreshCw size={13} aria-hidden="true" /> {statusRefreshing ? t("Checking…") : t("Refresh status")}
            </button>
          </div>
          {status?.lastErrorCode && <p className="garmin-error" role="status">{tFormat("Last sync failed: {message}", { message: garminErrorLabel(status.lastErrorCode) })}</p>}
          {error && <p className="garmin-error" role="alert">{tSafe(error)}</p>}
          {message && <p className="garmin-success" role="status">{tSafe(message)}</p>}
          <div className="garmin-sync-row">
            <label className="garmin-period">
              <span className="sr-only">{t("History period")}</span>
              <select id="garmin-period" value={period} onChange={(event) => setPeriod(event.target.value)} aria-label={t("History period")}>
                <option value="30">{t("Last 30 days")}</option><option value="90">{t("Last 90 days")}</option>
                <option value="180">{t("Last 180 days")}</option><option value="365">{t("Last 365 days")}</option>
                <option value="custom">{t("Custom range")}</option>
              </select>
            </label>
            <CpButton variant="primary" size="md" icon={<RefreshCw size={16} />} loading={busy && syncInFlightRef.current !== null} onClick={() => void sync()}
              disabled={busy || statusRefreshing || Boolean(syncSafetyBlock) || !status?.configured}>
              {busy && syncInFlightRef.current !== null ? t("Syncing Garmin…") : t("Sync Garmin now")}
            </CpButton>
          </div>
          {period === "custom" && <div className="garmin-date-range">
            <label>{t("From")} <input type="date" value={fromDate} max={untilDate} onChange={(e) => setFromDate(e.target.value)} /></label>
            <label>{t("Until")} <input type="date" value={untilDate} max={dateValue(new Date())} onChange={(e) => setUntilDate(e.target.value)} /></label>
          </div>}
          <div className="garmin-award-review">
            <div className="garmin-award-head">
              <span><b>{t("Historical activities")}</b><small>{status?.expAwardsEnabled ? t("Preview, select and confirm EXP bookings.") : t("Preview only; manual EXP booking is off.")}</small></span>
              <CpButton variant="secondary" size="sm" icon={<Eye size={15} />} onClick={() => void previewAwards()} disabled={busy}>
                {busy && syncInFlightRef.current === null ? t("Preparing preview…") : t("Preview eligible activities")}
              </CpButton>
            </div>
            {awardPreview && <GarminHistoryAwards key={previewKey} preview={awardPreview} enabled={Boolean(status?.expAwardsEnabled)} busy={busy} submit={submitAwards} />}
          </div>
          {needsReview > 0 && !advancedOpen && <p className="garmin-review-note" role="status">
            <button type="button" className="settings-link" onClick={() => setAdvancedOpen(true)}>{tFormat(needsReview === 1 ? "{count} import needs a duplicate check" : "{count} imports need a duplicate check", { count: formatLocaleNumber(needsReview) })}</button>
          </p>}
          <details className="garmin-advanced" open={advancedOpen} onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}>
            <summary><Settings2 size={15} aria-hidden="true" /> {t("Details & management")}</summary>
            <p className="settings-note">{t("Private connection for the owner of this MYLVL account. The personal key stays in Supabase server secrets; it is never entered in this page.")}</p>
            <dl className="settings-facts is-grid">
              <div><dt>{t("Imported summaries")}</dt><dd>{status?.importedActivityCount ?? "—"}</dd></div>
              <div><dt>{t("Personal key expiry")}</dt><dd>{status?.keyExpiresAt ? niceDate(status.keyExpiresAt) : t("Not configured")}</dd></div>
              <div><dt>{t("Manual EXP")}</dt><dd>{status ? onOff(status.expAwardsEnabled) : t("Unavailable")}</dd></div>
              <div><dt>{t("Automatic EXP")}</dt><dd>{status ? onOff(status.automaticExpAwardsEnabled) : t("Unavailable")}</dd></div>
              <div><dt>{t("Activation pending")}</dt><dd>{status ? yesNo(status.automaticExpAwardsActivationPending) : t("Unavailable")}</dd></div>
              <div><dt>{t("Activated since")}</dt><dd>{status ? (status.automaticExpAwardsActivatedAt ? niceDate(status.automaticExpAwardsActivatedAt) : t("Not activated")) : t("Unavailable")}</dd></div>
              <div className="is-wide"><dt>{t("Last status check")}</dt><dd className="garmin-exp-safety-check">{statusRefreshing ? t("Refreshing server status…") : statusCheckedAt === null ? t("Never") : formatLocaleDate(statusCheckedAt, { dateStyle: "medium", timeStyle: "short" })}</dd></div>
              {(status?.lastErrorCode || errorDetail) && <div className="is-wide"><dt>{t("Technical error code")}</dt><dd><code>{[status?.lastErrorCode, errorDetail].filter(Boolean).join(" / ")}</code></dd></div>}
            </dl>
            <p className="settings-note">{t("Preview is read-only. Historical awards require this separate preview and confirmation flow. The sync effect is shown above before you start.")}</p>
            <div className="garmin-imports">
              <h4>{t("Recent imported summaries")}</h4>
              {!shownActivities.length ? <p className="settings-note">{t("No Garmin summaries imported yet.")}</p> : shownActivities.map((a) => (
                <div className="garmin-import-row" key={a.provider_activity_id}>
                  <span><b>{tSafe(a.activity_type)}</b> · {niceDate(a.started_at)}</span>
                  <span>{a.distance_meters == null ? t("Distance unavailable") : formatMeasure(a.distance_meters / 1000) + " km"} · {tSafe(a.data_quality)}</span>
                  <small>{t("Timer")} {formatSeconds(a.duration_seconds)} · {t("Elapsed")} {formatSeconds(a.elapsed_duration_seconds)} · {t("Moving")} {formatSeconds(a.moving_duration_seconds)}</small>
                  {a.linked_activity_id ? <small>{t("Linked to existing MYLVL activity · no EXP added")}</small>
                    : candidatesOf(a).length > 0 ? (
                      <div className="garmin-candidate-list"><small>{a.possible_duplicate_count > 1 ? t("Review and choose the matching existing activity:") : t("Possible duplicate — confirm before linking:")}</small>
                        {candidatesOf(a).map((id) => {
                          const candidate = candidateActivities[id];
                          const label = candidate
                            ? candidate.activity_type + " · " + candidate.activity_date + (candidate.distance_km == null ? "" : " · " + candidate.distance_km + " km")
                            : t("Existing activity");
                          return <CpButton key={id} variant="secondary" size="sm" disabled={busy} onClick={() => void linkMatch(a, id)}>{t("Link to {label}").replace("{label}", label)}</CpButton>;
                        })}
                      </div>
                    ) : a.possible_duplicate_count > 0 ? <small>{t("Possible matches are unavailable for review; left unlinked.")}</small> : null}
                </div>
              ))}
            </div>
            <div className="garmin-disconnect">
              <h4>{t("Disconnect")}</h4>
              <p className="settings-note"><Unlink size={14} aria-hidden="true" /> {t("To fully disconnect, revoke the Personal API key in Garmin Connect and remove GARMIN_PERSONAL_API_KEY from Supabase Edge Function secrets. Only then can you clear the private imported summaries below; existing MYLVL activities and EXP stay untouched.")}</p>
              <CpButton variant="danger" size="sm" icon={<Unlink size={15} />} onClick={() => void clearImportedData()} disabled={busy || status?.configured !== false}>
                {t("Delete imported Garmin data")}
              </CpButton>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
