import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Activity, Clipboard, RefreshCw, Shield, Unlink } from "lucide-react";
import { copyableDurationDiagnostic, isCurrentDurationStatusResponse, isDurationDiagnosticStatusAvailable, markDurationDiagnosticAttempted, sanitizeDurationDiagnostic, wasDurationDiagnosticAttempted, type SafeDurationField } from "./garminDurationDiagnostic";
import { supabase } from "./supabase";

type GarminStatus = {
  configured: boolean;
  lastSuccessfulSyncAt: string | null;
  lastErrorCode: string | null;
  importedActivityCount: number;
  keyExpiresAt: string | null;
  automaticSync: boolean;
  expAwardsEnabled: boolean;
  durationDiagnosticsVersion?: unknown;
  durationDiagnosticsEnabled?: unknown;
};
type ImportedActivity = {
  provider_activity_id: string;
  activity_type: string;
  started_at: string;
  duration_seconds: number | null;
  distance_meters: number | null;
  average_heart_rate_bpm: number | null;
  data_quality: "complete" | "partial";
  possible_duplicate_activity_id: string | null;
  possible_duplicate_activity_ids: string[];
  possible_duplicate_count: number;
  linked_activity_id: string | null;
};

type ActivityCandidate = { id: string; activity_type: string; activity_date: string; distance_km: number | null };
type GarminStatusSnapshot = { userId: string; requestId: number; status: GarminStatus };
function dateValue(date: Date) { return date.toISOString().slice(0, 10); }
function diagnosticSessionStorage(): Storage | null {
  try { return window.sessionStorage; } catch { return null; }
}
function rangeStart(days: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days + 1);
  return dateValue(d);
}
function garminErrorLabel(code: string) {
  const labels: Record<string, string> = {
    garmin_auth_failed: "Garmin rejected the Personal API key or bearer token.",
    garmin_rate_limited: "Garmin rate limit reached; wait before retrying.",
    garmin_response_shape: "Garmin returned a response MYLVL cannot safely parse.",
    garmin_result_limit: "The selected period exceeds the 1,000 activity import limit.",
    garmin_token_unavailable: "The Garmin token endpoint failed.",
    garmin_activity_unavailable: "Garmin Activity Search failed.",
    garmin_network_error: "A network error interrupted the Garmin request.",
    garmin_timeout: "The Garmin request timed out.",
    garmin_storage_error: "Supabase could not read, save, or finalize Garmin sync state.",
    garmin_processing_error: "The Garmin response could not be processed safely.",
    garmin_unavailable: "Garmin could not be reached.",
    configuration_missing: "Garmin server configuration is incomplete.",
  };
  return labels[code] ?? "Garmin sync failed.";
}
async function safeSyncError(data: any, invokeError: any): Promise<string> {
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
    const stage = ["token_request", "activity_search", "database", "normalization", "lease"].includes(safeBody?.diagnostic?.stage)
      ? safeBody.diagnostic.stage : null;
    return garminErrorLabel(code) + " (" + code + (stage ? " · " + stage : "") + (status ? " · HTTP " + status : "") + ").";
  }
  const status = typeof response?.status === "number" ? response.status : null;
  if (status !== null) return "Garmin sync returned HTTP " + status + ". Check the sanitized server diagnostic code.";
  return "The Garmin sync service is not available. Server setup or migration may still be pending.";
}
function niceDate(value: string | null) {
  if (!value) return "Never";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function GarminSettingsCard({ session }: { session: Session | null }) {
  const [status, setStatus] = useState<GarminStatus | null>(null);
  const [statusOwnerId, setStatusOwnerId] = useState<string | null>(null);
  const [statusLoaded, setStatusLoaded] = useState(false);
  const [statusRefreshing, setStatusRefreshing] = useState(false);
  const [activities, setActivities] = useState<ImportedActivity[]>([]);
  const [candidateActivities, setCandidateActivities] = useState<Record<string, ActivityCandidate>>({});
  const [period, setPeriod] = useState("90");
  const [fromDate, setFromDate] = useState(rangeStart(90));
  const [untilDate, setUntilDate] = useState(dateValue(new Date()));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [diagnosticActivityId, setDiagnosticActivityId] = useState("");
  const [diagnosticFields, setDiagnosticFields] = useState<SafeDurationField[] | null>(null);
  const [diagnosticBusy, setDiagnosticBusy] = useState(false);
  const [diagnosticPreparing, setDiagnosticPreparing] = useState(false);
  const [diagnosticAttempted, setDiagnosticAttempted] = useState(false);
  const [diagnosticError, setDiagnosticError] = useState("");
  const [diagnosticCopied, setDiagnosticCopied] = useState(false);
  const currentUserId = session?.user.id ?? null;
  const currentUserIdRef = useRef<string | null>(currentUserId);
  currentUserIdRef.current = currentUserId;
  const statusRequestIdRef = useRef(0);
  const statusRefreshingRef = useRef(false);
  const diagnosticPreparingRef = useRef(false);
  const diagnosticAttemptedRef = useRef(false);

  const diagnosticStatusAvailable = isDurationDiagnosticStatusAvailable(
    status, statusOwnerId, currentUserId, statusRefreshing, statusLoaded,
  );

  useEffect(() => {
    // Invalidate prior-session work synchronously through the ref above; clear its visible state.
    statusRequestIdRef.current += 1;
    statusRefreshingRef.current = false;
    diagnosticPreparingRef.current = false;
    setStatusRefreshing(false);
    setStatus(null);
    setStatusOwnerId(null);
    setStatusLoaded(false);
    setActivities([]);
    setCandidateActivities({});
    setDiagnosticActivityId("");
    setDiagnosticFields(null);
    setDiagnosticError("");
    setDiagnosticCopied(false);
    const alreadyAttempted = wasDurationDiagnosticAttempted(diagnosticSessionStorage(), currentUserId ?? "");
    diagnosticAttemptedRef.current = alreadyAttempted;
    setDiagnosticAttempted(alreadyAttempted);
    setDiagnosticPreparing(false);
  }, [currentUserId]);

  const refresh = useCallback(async (): Promise<GarminStatusSnapshot | null> => {
    if (!session || !supabase) return null;
    const userId = session.user.id;
    const requestId = ++statusRequestIdRef.current;
    const stillCurrent = () => isCurrentDurationStatusResponse(
      requestId, statusRequestIdRef.current, userId, currentUserIdRef.current,
    );
    statusRefreshingRef.current = true;
    setStatusRefreshing(true);
    setError("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("garmin-personal", { body: { action: "status" } });
      if (!stillCurrent()) return null;
      if (invokeError) {
        setStatus(null); setStatusOwnerId(null); setStatusLoaded(false); setActivities([]);
        setError("Garmin status is not available yet. The server setup or migration may still be pending.");
        return null;
      }
      if (!data || typeof data !== "object" || data.error) {
        setStatus(null); setStatusOwnerId(null); setStatusLoaded(false); setActivities([]);
        setError(typeof data?.error === "string" ? data.error : "Garmin status response is invalid.");
        return null;
      }
      const loadedStatus = data as GarminStatus;
      setStatus(loadedStatus);
      setStatusOwnerId(userId);
      setStatusLoaded(true);
      const snapshot: GarminStatusSnapshot = { userId, requestId, status: loadedStatus };

      const { data: rows, error: rowError } = await supabase.from("garmin_activity_imports")
        .select("provider_activity_id,activity_type,started_at,duration_seconds,distance_meters,average_heart_rate_bpm,data_quality,possible_duplicate_activity_id,possible_duplicate_activity_ids,possible_duplicate_count,linked_activity_id")
        .eq("user_id", userId).order("started_at", { ascending: false }).limit(10);
      if (!stillCurrent()) return null;
      if (rowError) {
        setError("Could not load your private Garmin import history.");
        setStatusLoaded(false);
        return null;
      }
      const imported = (rows ?? []) as ImportedActivity[];
      setActivities(imported);
      const ids = [...new Set(imported.flatMap((item) => item.possible_duplicate_activity_ids ?? (item.possible_duplicate_activity_id ? [item.possible_duplicate_activity_id] : [])))];
      if (ids.length) {
        const { data: matches, error: candidateError } = await supabase.from("activities")
          .select("id,activity_type,activity_date,distance_km").in("id", ids);
        if (!stillCurrent()) return null;
        if (candidateError) {
          setError("Could not load possible duplicate details.");
          setStatusLoaded(false);
          return null;
        }
        setCandidateActivities(Object.fromEntries(((matches ?? []) as ActivityCandidate[]).map((item) => [item.id, item])));
      }
      return snapshot;
    } catch {
      if (stillCurrent()) {
        setStatus(null);
        setStatusOwnerId(null);
        setStatusLoaded(false);
        setActivities([]);
        setError("Garmin status refresh failed. No diagnostic request was sent.");
      }
      return null;
    } finally {
      if (stillCurrent()) {
        statusRefreshingRef.current = false;
        setStatusRefreshing(false);
      }
    }
  }, [session]);

  useEffect(() => { void refresh(); }, [refresh]);

  const runDurationDiagnostic = async () => {
    if (!session || !supabase || !diagnosticActivityId || !diagnosticStatusAvailable
      || statusRefreshingRef.current || diagnosticPreparingRef.current || diagnosticBusy
      || diagnosticAttemptedRef.current) return;
    const selected = activities.find((item) => item.provider_activity_id === diagnosticActivityId);
    if (!selected) return;
    const userId = session.user.id;
    diagnosticPreparingRef.current = true;
    setDiagnosticPreparing(true);
    setDiagnosticError("");
    try {
      // Always revalidate via the authenticated status action; it never invokes the diagnostic.
      const latest = await refresh();
      if (!latest || latest.userId !== userId || currentUserIdRef.current !== userId
        || latest.requestId !== statusRequestIdRef.current
        || !isDurationDiagnosticStatusAvailable(latest.status, latest.userId, currentUserIdRef.current, statusRefreshingRef.current, true)) {
        setDiagnosticError("The server diagnostic capability is unavailable or changed. No diagnostic request was sent.");
        return;
      }
      const confirmed = window.confirm(
        "Start one read-only Garmin Activity Search diagnostic for " +
        selected.activity_type + " · " + new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(selected.started_at)) +
        " · " + (selected.distance_meters == null ? "Distance unavailable" : (selected.distance_meters / 1000).toFixed(2) + " km") +
        "? It will make one token request and one Activity Search request. No data or EXP will be changed. The action cannot be retried in this browser tab."
      );
      if (!confirmed) return;
      // A newer refresh, account switch, or lost capability after confirmation aborts before diagnosis.
      if (currentUserIdRef.current !== userId || statusRefreshingRef.current
        || latest.requestId !== statusRequestIdRef.current
        || !isDurationDiagnosticStatusAvailable(latest.status, latest.userId, currentUserIdRef.current, statusRefreshingRef.current, true)) {
        setDiagnosticError("The server diagnostic capability changed. No diagnostic request was sent.");
        return;
      }

      diagnosticAttemptedRef.current = true;
      setDiagnosticAttempted(true);
      markDurationDiagnosticAttempted(diagnosticSessionStorage(), userId);
      setDiagnosticBusy(true);
      setDiagnosticError("");
      setDiagnosticFields(null);
      setDiagnosticCopied(false);
      const { data, error: invokeError } = await supabase.functions.invoke("garmin-personal", {
        body: { action: "diagnose_duration", providerActivityId: diagnosticActivityId },
      });
      if (invokeError || !data) throw new Error("diagnostic_failed");
      const safeFields = sanitizeDurationDiagnostic(data);
      if (!safeFields) throw new Error("diagnostic_invalid_response");
      setDiagnosticFields(safeFields);
    } catch {
      setDiagnosticError("The diagnostic could not be completed. It is locked for this browser tab to prevent accidental retries. No automatic retry was made.");
    } finally {
      setDiagnosticBusy(false);
      diagnosticPreparingRef.current = false;
      setDiagnosticPreparing(false);
    }
  };

  const linkMatch = async (item: ImportedActivity, activityId: string) => {
    if (!supabase) return;
    const candidate = candidateActivities[activityId];
    const description = candidate ? candidate.activity_type + " on " + candidate.activity_date + (candidate.distance_km == null ? "" : " · " + candidate.distance_km + " km") : "the selected existing activity";
    if (!window.confirm("Link this Garmin summary to " + description + "? This does not create an activity or award EXP.")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("garmin-personal", {
        body: { action: "link", providerActivityId: item.provider_activity_id, activityId },
      });
      if (invokeError || data?.error) throw new Error(data?.error ?? "Could not link the activity.");
      setMessage("Linked to the existing MYLVL activity. No activity or EXP was changed.");
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not link the activity."); }
    finally { setBusy(false); }
  };

  const clearImportedData = async () => {
    if (!supabase || status?.configured) return;
    if (!window.confirm("Delete all imported Garmin summaries? This never deletes MYLVL activities or EXP. First revoke the Personal API key in Garmin Connect and remove GARMIN_PERSONAL_API_KEY from Supabase Edge Function secrets.")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("garmin-personal", { body: { action: "clear" } });
      if (invokeError || data?.error) throw new Error(data?.error ?? "Garmin data could not be cleared.");
      setMessage("Deleted " + data.deletedSummaries + " private Garmin summaries. MYLVL activities and EXP were unchanged.");
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Garmin data could not be cleared."); }
    finally { setBusy(false); }
  };

  const runDurationDiagnostic = async () => {
    if (!session || !supabase || !diagnosticActivityId || diagnosticBusy || diagnosticAttemptedRef.current) return;
    const selected = activities.find((item) => item.provider_activity_id === diagnosticActivityId);
    if (!selected) return;
    const distance = selected.distance_meters == null ? "Distance unavailable" : (selected.distance_meters / 1000).toFixed(2) + " km";
    const confirmed = window.confirm(
      "Start one read-only Garmin Activity Search diagnostic for " +
      selected.activity_type + " · " + new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(selected.started_at)) +
      " · " + distance + "? It will make one token request and one Activity Search request. No data or EXP will be changed. The action cannot be retried in this browser tab."
    );
    if (!confirmed) return;

    diagnosticAttemptedRef.current = true;
    setDiagnosticAttempted(true);
    markDurationDiagnosticAttempted(diagnosticSessionStorage(), session.user.id);
    setDiagnosticBusy(true);
    setDiagnosticError("");
    setDiagnosticFields(null);
    setDiagnosticCopied(false);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("garmin-personal", {
        body: { action: "diagnose_duration", providerActivityId: diagnosticActivityId },
      });
      if (invokeError || !data) throw new Error("diagnostic_failed");
      const safeFields = sanitizeDurationDiagnostic(data);
      if (!safeFields) throw new Error("diagnostic_invalid_response");
      setDiagnosticFields(safeFields);
    } catch {
      setDiagnosticError("The diagnostic could not be completed. It is locked for this browser tab to prevent accidental retries. No automatic retry was made.");
    } finally {
      setDiagnosticBusy(false);
    }
  };

  const copyDurationDiagnostic = async () => {
    if (!diagnosticFields) return;
    try {
      await navigator.clipboard.writeText(copyableDurationDiagnostic(diagnosticFields));
      setDiagnosticCopied(true);
    } catch {
      setDiagnosticCopied(false);
      setDiagnosticError("Clipboard access is unavailable. The safe result remains visible for manual copying.");
    }
  };

  const sync = async () => {
    if (!session || !supabase) {
      setError("Sign in to the MYLVL account authorized for Garmin.");
      return;
    }
    const start = period === "custom" ? fromDate : rangeStart(Number(period));
    const end = period === "custom" ? untilDate : dateValue(new Date());
    setBusy(true); setError(""); setMessage("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("garmin-personal", {
        body: { action: "sync", fromDate: start, untilDate: end },
      });
      if (invokeError || data?.error) throw new Error(await safeSyncError(data, invokeError));
      setMessage("Processed " + data.processed + " Garmin activity summaries. XP awarded: 0.");
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Garmin sync failed."); }
    finally { setBusy(false); }
  };

  return (
    <section className="panel settings-card garmin-card" aria-labelledby="garmin-heading">
      <div className="settings-card-icon blue-icon"><Activity size={18} /></div>
      <h3 id="garmin-heading">Garmin Connect · Personal API</h3>
      <p>Private connection for the owner of this MYLVL account. The personal key stays in Supabase server secrets; it is never entered in this page.</p>
      {!session ? (
        <div className="setting-status"><span /> Sign in to manage your Garmin connection.</div>
      ) : (
        <>
          <div className="garmin-status-grid">
            <div><small>Connection</small><strong>{status?.configured ? "Server key configured" : "Setup required"}</strong></div>
            <div><small>Last successful sync</small><strong>{niceDate(status?.lastSuccessfulSyncAt ?? null)}</strong></div>
            <div><small>Imported summaries</small><strong>{status?.importedActivityCount ?? "—"}</strong></div>
            <div><small>Personal key expiry</small><strong>{status?.keyExpiresAt ? niceDate(status.keyExpiresAt) : "Not configured"}</strong></div>
          </div>
          <label className="garmin-period-label" htmlFor="garmin-period">History period</label>
          <select id="garmin-period" value={period} onChange={(event) => setPeriod(event.target.value)}>
            <option value="30">Last 30 days</option><option value="90">Last 90 days</option>
            <option value="180">Last 180 days</option><option value="365">Last 365 days</option>
            <option value="custom">Custom range</option>
          </select>
          {period === "custom" && <div className="garmin-date-range">
            <label>From <input type="date" value={fromDate} max={untilDate} onChange={(e) => setFromDate(e.target.value)} /></label>
            <label>Until <input type="date" value={untilDate} max={dateValue(new Date())} onChange={(e) => setUntilDate(e.target.value)} /></label>
          </div>}
          <button className="secondary-button" type="button" onClick={() => void sync()} disabled={busy || !status?.configured}>
            <RefreshCw size={15} /> {busy ? "Syncing Garmin…" : "Sync Garmin now"}
          </button>
          <div className="garmin-policy-note"><Shield size={15} /><span>Manual pull only. Automatic sync is off because Garmin's public Personal API rate limit and schedule quota are not specified. This build stores a private review/PEKI copy; it does not create MYLVL activities or award EXP.</span></div>
          <div className="garmin-policy-note"><Unlink size={15} /><span>To fully disconnect, revoke the Personal API key in Garmin Connect and remove GARMIN_PERSONAL_API_KEY from Supabase Edge Function secrets. Only then can you clear the private imported summaries below; existing MYLVL activities and EXP stay untouched.</span></div>
          <button className="secondary-button" type="button" onClick={() => void clearImportedData()} disabled={busy || status?.configured !== false}>
            <Unlink size={15} /> {busy ? "Working…" : "Delete imported Garmin data"}
          </button>
          {message && <p className="garmin-success" role="status">{message}</p>}
          {error && <p className="garmin-error" role="alert">{error}</p>}
          {status?.lastErrorCode && <p className="garmin-error" role="status">Last sync error: {garminErrorLabel(status.lastErrorCode)} ({status.lastErrorCode})</p>}
          {(diagnosticStatusAvailable || (diagnosticPreparing && statusOwnerId === currentUserId)) && activities.length > 0 && (
            <section className="garmin-diagnostic" aria-labelledby="garmin-diagnostic-heading" style={{ marginTop: 18, padding: 16, border: "1px solid var(--border, #30333d)", borderRadius: 14 }}>
              <h4 id="garmin-diagnostic-heading">Temporary duration diagnostics</h4>
              <p>This owner-only tool inspects the field structure for one already imported activity. It does not sync or change Garmin data, activities, links, or EXP.</p>
              <label htmlFor="garmin-diagnostic-activity">Imported activity</label>
              <select id="garmin-diagnostic-activity" value={diagnosticActivityId} onChange={(event) => setDiagnosticActivityId(event.target.value)} disabled={diagnosticBusy || diagnosticPreparing || diagnosticAttempted || statusRefreshing}>
                <option value="">Choose an imported activity</option>
                {activities.map((item) => (
                  <option key={item.provider_activity_id} value={item.provider_activity_id}>
                    {new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(item.started_at))} · {item.activity_type} · {item.distance_meters == null ? "Distance unavailable" : (item.distance_meters / 1000).toFixed(2) + " km"}
                  </option>
                ))}
              </select>
              <button className="secondary-button" type="button" onClick={() => void runDurationDiagnostic()} disabled={!diagnosticActivityId || !diagnosticStatusAvailable || statusRefreshing || diagnosticPreparing || diagnosticBusy || diagnosticAttempted}>
                {diagnosticPreparing ? "Status wird geprüft…" : diagnosticBusy ? "Diagnose läuft…" : diagnosticAttempted ? "Diagnose bereits gestartet" : "Diagnose starten"}
              </button>
              {diagnosticError && <p className="garmin-error" role="alert">{diagnosticError}</p>}
              {diagnosticFields && (
                <div className="garmin-diagnostic-result" aria-live="polite">
                  <strong>Bereinigtes Ergebnis</strong>
                  <div style={{ overflowX: "auto" }}>
                    <table>
                      <thead><tr><th>Dauerfeld</th><th>Verschachtelung</th><th>Vorhanden</th><th>Datentyp</th><th>Werteform</th><th>Einheit</th></tr></thead>
                      <tbody>{diagnosticFields.map((field, index) => (
                        <tr key={field.fieldName + "-" + field.nestingDepth + "-" + index}>
                          <td>{field.fieldName}</td>
                          <td>{field.nesting === "root" ? "Root" : "Tiefe " + field.nestingDepth}</td>
                          <td>{field.present ? "Ja" : "Nein"}</td>
                          <td>{field.dataType}</td>
                          <td>{field.numericForm ?? field.stringForm ?? "—"}</td>
                          <td>{field.unit === "not_inferred" ? "Nicht abgeleitet" : field.unit}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                  <button className="secondary-button" type="button" onClick={() => void copyDurationDiagnostic()}><Clipboard size={15} /> {diagnosticCopied ? "Bereinigtes Ergebnis kopiert" : "Ergebnis kopieren"}</button>
                  <p>Die Browser-Sperre gilt nur für diesen Tab/diese Sitzung und ist keine globale Exactly-once-Garantie.</p>
                </div>
              )}
            </section>
          )}
          <div className="garmin-imports">
            <strong>Recent imported summaries</strong>
            {!activities.length ? <p>No Garmin summaries imported yet.</p> : activities.map((a) => (
              <div className="garmin-import-row" key={a.provider_activity_id}>
                <span>{a.activity_type} · {niceDate(a.started_at)}</span>
                <span>{a.distance_meters == null ? "Distance unavailable" : (a.distance_meters / 1000).toFixed(2) + " km"} · {a.data_quality}</span>
                {a.linked_activity_id ? <small>Linked to existing MYLVL activity · no EXP added</small>
                  : (a.possible_duplicate_activity_ids ?? (a.possible_duplicate_activity_id ? [a.possible_duplicate_activity_id] : [])).length > 0 ? (
                    <div className="garmin-candidate-list"><small>{a.possible_duplicate_count > 1 ? "Review and choose the matching existing activity:" : "Possible duplicate — confirm before linking:"}</small>
                      {(a.possible_duplicate_activity_ids ?? (a.possible_duplicate_activity_id ? [a.possible_duplicate_activity_id] : [])).map((id) => {
                        const candidate = candidateActivities[id];
                        const label = candidate
                          ? candidate.activity_type + " · " + candidate.activity_date + (candidate.distance_km == null ? "" : " · " + candidate.distance_km + " km")
                          : "Existing activity";
                        return <button key={id} className="secondary-button" type="button" disabled={busy} onClick={() => void linkMatch(a, id)}>Link to {label}</button>;
                      })}
                    </div>
                  ) : a.possible_duplicate_count > 0 ? <small>Possible matches are unavailable for review; left unlinked.</small> : null}
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
