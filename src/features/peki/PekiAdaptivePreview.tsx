import { useEffect, useMemo, useRef, useState } from "react";
import type { Activity } from "../../../shared/domain/activity/activity.ts";
import type { PekiTrainingAnalysis } from "../../../shared/domain/peki/pekiAnalysis.ts";
import { isLegacyAdaptablePlan, previewPekiAdaptations, type AdaptationAction } from "../../../shared/domain/peki/pekiAdaptation.ts";
import { recommendPekiPaces } from "../../../shared/domain/peki/pekiPace.ts";
import { PEKI_CLAIMS, PEKI_SOURCES } from "../../../shared/domain/peki/pekiKnowledge.ts";
import type { PekiPlan } from "../../../shared/domain/peki/pekiEngine.ts";
import type { SavedPekiState } from "../../../shared/domain/peki/pekiState.ts";
import { decodePekiState } from "../../../shared/domain/peki/pekiState.ts";
import { pekiPlanIdentity } from "../../../shared/domain/peki/pekiPlanActions.ts";
import { Server, UserRound } from "lucide-react";
import { CpInfo, CpSwitch } from "../../components/cp/ui";
import { formatLocaleDate, formatShortDuration, t, tFormat, tSafe } from "../../i18n/i18n";
import { localizePekiWorkoutText } from "../../i18n/pekiCopy";
import { useLanguage } from "../../i18n/i18nProvider";
import { supabase } from "../../services/supabase";
import { invokeForScope, isCurrentSessionScope, isSessionChange, requestForScope, type SessionScope } from "../../state/sessionScope.ts";
import { displayPlannedKm, formatKm } from "./pekiDisplay";
import { PekiServerSimulation } from "./PekiServerSimulation";

type HistoryRow = {
  id: string; action: AdaptationAction; reason_key: string; applied_at: string;
  before_snapshot: Record<string, unknown>; after_snapshot: Record<string, unknown>;
  data_basis_keys: string[]; heuristic_keys: string[]; evidence_claim_ids: string[]; reverted_at: string | null;
};
type Props = {
  activities: Activity[];
  analysis: PekiTrainingAnalysis;
  plan?: PekiPlan | null;
  /** Sign-in this review belongs to; every request is sent with its token and results of an older sign-in are dropped. */
  scope: SessionScope;
  state?: SavedPekiState | null;
  onPersist?: (next: SavedPekiState) => Promise<void>;
  onStateUpdated?: (next: SavedPekiState) => void;
};
const actionLabels: Record<AdaptationAction, string> = {
  hold_for_pain: "Hold intensity due to pain",
  rest_for_pain: "Suggest rest due to pain",
  reduce_effort: "Reduce next hard session",
  account_for_sport: "Account for recent football",
  redistribute_remaining: "Move a remaining easy session",
  progress_long_run: "Offer a small long-run progression",
  refresh_pace: "Refresh estimated pace guidance",
};
function pace(value: number) {
  const total = Math.round(value);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")} /km`;
}
function date(value: string) {
  return formatLocaleDate(value + "T12:00:00.000Z", { day: "numeric", month: "short", year: "numeric" });
}
/**
 * Planned distances use the shared 0.5 km display rounding. When a suggestion changes the exact distance by
 * less than the display step, both sides show the exact value so the change stays visible.
 */
function snapshotText(value: Record<string, unknown>, other?: Record<string, unknown>) {
  const distance = Number(value.distanceKm);
  const duration = Number(value.durationMinutes);
  if (Number.isFinite(distance) && distance > 0) {
    const otherDistance = Number(other?.distanceKm);
    const hidden = Number.isFinite(otherDistance) && otherDistance !== distance && displayPlannedKm(otherDistance) === displayPlannedKm(distance);
    return formatKm(hidden || value.kind === "race" ? distance : displayPlannedKm(distance));
  }
  if (Number.isFinite(duration) && duration > 0) return formatShortDuration(duration);
  return t("Rest");
}
function eventKey(uid: string | undefined, state: SavedPekiState | null | undefined, activities: Activity[], preference: boolean) {
  const workouts = state?.plan.weeks.flatMap((week) => week.workouts).map((w) =>
    [w.id,w.date,w.status,w.feedback?.savedAt,w.feedback?.rpe,w.feedback?.recovery,w.feedback?.pain].join(":")).join("|") ?? "";
  const records = activities.map((a) => [a.id,a.date,a.type,a.distance,a.duration,a.sourceKey].join(":")).sort().join("|");
  return uid + ":" + (state?.plan.createdAt ?? "") + ":" + workouts + ":" + records + ":auto:" + preference;
}
/** Per-sign-in bookkeeping; replaced as a whole when the session scope changes, so an older sign-in's runs never count. */
type RunBook = {
  generation: number; activeRuns: number; reviewsInFlight: Set<string>; outcomes: Map<string, string>; requested: Set<string>;
  prior: { activityKey: string; activityIds: string[]; missedKey: string; reviewTick: number } | null;
  /** Sequence of the newest server response whose plan document was adopted; older responses never overwrite it. */
  requestSeq: number; adoptedSeq: number;
};
const newRunBook = (generation: number): RunBook => ({
  generation, activeRuns: 0, reviewsInFlight: new Set(), outcomes: new Map(), requested: new Set(), prior: null, requestSeq: 0, adoptedSeq: 0,
});
export function PekiAdaptivePreview({ activities, analysis, plan, scope, state, onPersist, onStateUpdated }: Props) {
  const { locale: appLocale } = useLanguage();
  const locale = appLocale === "de-CH" ? "de" : "en";
  const paces = useMemo(() => recommendPekiPaces(plan?.profile, activities, plan, analysis.generatedAt), [activities, analysis.generatedAt, plan]);
  const preview = useMemo(() => previewPekiAdaptations(activities, analysis, paces, plan, analysis.generatedAt), [activities, analysis, paces, plan]);
  const [serverEnabled, setServerEnabled] = useState<boolean | null>(null);
  const [statusAt, setStatusAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [runtimeMessage, setRuntimeMessage] = useState("");
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [historyError, setHistoryError] = useState(false);
  const [reviewTick, setReviewTick] = useState(0);
  // Visible state belongs to one sign-in. When the scope changes without a remount, it is reset during render
  // (before anything is painted), not afterwards in an effect.
  const [viewGeneration, setViewGeneration] = useState(scope.generation);
  if (viewGeneration !== scope.generation) {
    setViewGeneration(scope.generation);
    setServerEnabled(null); setStatusAt(""); setBusy(false); setReviewing(false); setRuntimeMessage("");
    setHistory([]); setHistoryError(false);
  }
  const book = useRef<RunBook>(newRunBook(scope.generation));
  if (book.current.generation !== scope.generation) book.current = newRunBook(scope.generation);
  const uid = scope.userId ?? undefined;
  const preference = state?.plan.profile.automaticAdaptationEnabled === true;
  // 9.5d.5: the legacy automation (peki-adaptive) never changes a scientific 2.x plan. For such a plan this card
  // sends no status, review, history or undo call and offers no switch; changes run through the plan check.
  const legacyAdaptable = !plan || isLegacyAdaptablePlan(plan);
  const key = scope.generation + ":" + eventKey(uid, state, activities, preference) + ":review:" + reviewTick;
  const activityKey = activities.map((a) => [a.id,a.date,a.type,a.sourceKey].join(":")).sort().join("|");
  const activityIds = activities.map((a) => a.id);
  const missedKey = state?.plan.weeks.flatMap((w) => w.workouts).filter((w) => w.status === "missed").map((w) => w.id).sort().join("|") ?? "";

  // Phase 7.2a fix: the review must not depend on object identities. A re-render that hands over an equal
  // activity list (e.g. the timeline first set to [] and then to the loaded, equally empty list) used to cancel
  // the in-flight evaluate call and drop its result, leaving the UI in the loading state. The latest props are
  // kept in refs; only content changes (key) start a new review.
  const latestKey = useRef(key);
  const latestState = useRef(state);
  const latestOnStateUpdated = useRef(onStateUpdated);
  latestKey.current = key;
  latestState.current = state;
  latestOnStateUpdated.current = onStateUpdated;
  const mounted = useRef(true);
  /** True while this component is mounted and `owner` is still the active sign-in. */
  const owns = (owner: SessionScope) => mounted.current && isCurrentSessionScope(owner);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  /** Adopt a plan document returned by the server unless the sign-in, the plan or a newer response superseded it. */
  function adoptServerState(value: unknown, owner: SessionScope, runs: RunBook, seq: number) {
    const next = decodePekiState(value);
    const current = latestState.current;
    if (!next || !owns(owner) || book.current !== runs || seq < runs.adoptedSeq) return false;
    if (current?.plan && pekiPlanIdentity(current.plan) !== pekiPlanIdentity(next.plan)) return false;
    runs.adoptedSeq = seq;
    latestOnStateUpdated.current?.(next);
    return true;
  }

  useEffect(() => {
    if (!supabase || !uid || !state?.plan || !legacyAdaptable) { setServerEnabled(null); return; }
    // Every request of this run is sent with the token of the sign-in it started for (`invokeForScope`); once
    // another sign-in is active, nothing more is sent and no result, error or `finally` touches the view.
    const owner = scope;
    const runs = book.current;
    const runKey = key;
    // Messages belong to the newest review of the signed-in user; a run superseded by different content stays silent.
    const isLatest = () => owns(owner) && latestKey.current === runKey;
    const settle = () => {
      if (!owns(owner)) return;
      setBusy(runs.activeRuns > 0);
      setReviewing(runs.reviewsInFlight.size > 0);
    };
    const finish = (message: string) => {
      if (!owns(owner)) return;
      runs.outcomes.set(runKey, message);
      if (isLatest()) setRuntimeMessage(message);
    };
    runs.activeRuns += 1;
    void (async () => {
      try {
        setBusy(true); setRuntimeMessage(t("Checking automation status…"));
        const statusResult = await invokeForScope<{ enabled?: boolean }>(owner, "peki-adaptive", { action: "status" });
        if (!isLatest()) return;
        if (statusResult.error || statusResult.data?.enabled !== true && statusResult.data?.enabled !== false) {
          setServerEnabled(null); setRuntimeMessage(t("Status unavailable; automatic changes are paused.")); return;
        }
        setServerEnabled(statusResult.data.enabled);
        setStatusAt(new Date().toISOString());
        if (runs.requested.has(runKey)) {
          // Same content as a review already requested: never send a second evaluate call, but show its state.
          if (runs.reviewsInFlight.has(runKey)) setRuntimeMessage(t("Automatic review is running…"));
          else setRuntimeMessage(runs.outcomes.get(runKey) ?? "");
          return;
        }
        runs.requested.add(runKey);
        if (!statusResult.data.enabled || !preference) {
          finish(statusResult.data.enabled ? t("Automatic adjustments are disabled for this plan.") : t("PEKI automation is off on the server."));
          return;
        }
        const previous = runs.prior;
        const trigger = !previous ? "app_open" :
          reviewTick > previous.reviewTick ? "scheduled_review" :
          activityKey !== previous.activityKey
            ? activities.some((a) => !previous.activityIds.includes(a.id) && a.type.toLowerCase() !== "running") ? "sport_saved" : "activity_saved"
            : missedKey !== previous.missedKey ? "workout_missed" : "workout_feedback";
        runs.prior = { activityKey, activityIds, missedKey, reviewTick };
        const seq = ++runs.requestSeq;
        runs.reviewsInFlight.add(runKey);
        setReviewing(true); setRuntimeMessage(t("Automatic review is running…"));
        let result: { data: { status?: string; state?: unknown } | null; error: unknown };
        try {
          // Pinned to `owner` right before sending: if another account signed in while this review was being
          // prepared, the evaluate call is not sent at all (SessionChangedError), never with the new token.
          result = await invokeForScope<{ status?: string; state?: unknown }>(owner, "peki-adaptive", { action: "evaluate", trigger });
        } finally {
          runs.reviewsInFlight.delete(runKey);
        }
        if (result.error) finish(t("Status unavailable; automatic changes are paused."));
        else if (result.data?.status === "applied") {
          // The server saved the adjustment; the returned document is adopted even when this run was superseded
          // by an activity update, but never for another user, another plan or over a newer response.
          adoptServerState(result.data.state, owner, runs, seq);
          finish(t("A future workout was adjusted automatically."));
        } else if (result.data?.status === "stale") finish(t("The plan changed elsewhere; no update was applied."));
        else if (result.data?.status === "not_applicable") finish(t("Automatic plan adjustments of the previous engine do not apply to this plan."));
        else finish(t(result.data?.status === "disabled" || result.data?.status === "user_disabled"
          ? "Automatic adjustments are disabled for this plan." : "No plan changes were needed."));
      } catch (error) {
        if (!isSessionChange(error)) finish(t("Status unavailable; automatic changes are paused."));
      } finally {
        runs.activeRuns -= 1;
        settle();
      }
    })();
  }, [scope.generation, uid, key, preference, !!state?.plan, legacyAdaptable]);

  useEffect(() => {
    const timer = window.setInterval(() => setReviewTick((tick) => tick + 1), 6 * 60 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!supabase || !uid || !legacyAdaptable) { setHistory([]); return; }
    let live = true;
    const owner = scope;
    void requestForScope(owner, (client, authorization) => client.from("peki_adaptation_events")
      .select("id,action,reason_key,applied_at,before_snapshot,after_snapshot,data_basis_keys,heuristic_keys,evidence_claim_ids,reverted_at")
      .eq("user_id", uid).order("applied_at", { ascending: false }).limit(20)
      .setHeader("Authorization", authorization))
      .then(({ data, error }) => {
        if (!live || !owns(owner)) return;
        setHistoryError(Boolean(error));
        setHistory((data ?? []) as HistoryRow[]);
      }, (error) => {
        if (!live || !owns(owner) || isSessionChange(error)) return;
        setHistoryError(true);
      });
    return () => { live = false; };
  }, [scope.generation, uid, state?.plan.adjustments.length, legacyAdaptable]);

  const preferenceStatus = !(state && onPersist) ? "" : serverEnabled === null ? busy ? t("Checking automation status…") : t("Status unavailable; automatic changes are paused.") :
    serverEnabled ? preference ? t("Automatic adjustments are enabled for this plan.") : t("Automatic adjustments are disabled for this plan.") :
      t("PEKI automation is off on the server.");
  const claimIds = new Set(preview.proposals.flatMap((item) => item.evidenceClaimIds));
  const claims = PEKI_CLAIMS.filter((claim) => claimIds.has(claim.id));
  async function savePreference(value: boolean) {
    if (!state || !onPersist || busy) return;
    const next: SavedPekiState = { ...state, plan: { ...state.plan, profile: { ...state.plan.profile, automaticAdaptationEnabled: value } } };
    await onPersist(next);
  }
  async function undo(eventId: string) {
    if (!supabase || !uid || busy) return;
    const owner = scope;
    const runs = book.current;
    const seq = ++runs.requestSeq;
    runs.activeRuns += 1;
    setBusy(true);
    try {
      // Sent only with the token of the sign-in that offered this undo; dropped if another one took over.
      const result = await invokeForScope<{ status?: string; state?: unknown }>(owner, "peki-adaptive", { action: "revert", eventId });
      if (!owns(owner)) return;
      if (result.error || result.data?.status !== "reverted") {
        setRuntimeMessage(result.data?.status === "stale" ? t("Undo is unavailable because the plan has changed since this adjustment.")
          : result.data?.status === "not_applicable" ? t("Automatic plan adjustments of the previous engine do not apply to this plan.")
            : t("Status unavailable; automatic changes are paused."));
      } else {
        adoptServerState(result.data.state, owner, runs, seq);
        setRuntimeMessage(t("Reverted"));
      }
    } catch (error) {
      if (owns(owner) && !isSessionChange(error)) setRuntimeMessage(t("Status unavailable; automatic changes are paused."));
    } finally {
      runs.activeRuns -= 1;
      if (owns(owner)) setBusy(runs.activeRuns > 0);
    }
  }

  if (!legacyAdaptable) return <section className="peki-adaptive panel" data-testid="peki-adaptive-preview" aria-labelledby="peki-adaptive-title">
    <div className="peki-area-head">
      <h3 id="peki-adaptive-title">{t("Adaptive training review")}</h3>
      <span className="peki-step-chip">{t("Not used for this plan")}</span>
    </div>
    <p role="status" className="peki-auto-summary" data-testid="peki-adaptive-not-applicable">{t("Automatic plan adjustments of the previous engine do not apply to this plan.")}</p>
    <p className="peki-muted">{t("Coach Peki suggests changes to this plan in the plan check. A change is saved only after you confirm it and can be undone there.")}</p>
  </section>;
  const active = preference && serverEnabled === true;
  const serverState = serverEnabled === null ? "unknown" : serverEnabled ? "on" : "off";
  return <section className="peki-adaptive panel" data-testid="peki-adaptive-preview" aria-labelledby="peki-adaptive-title">
    <div className="peki-area-head">
      <h3 id="peki-adaptive-title">{t("Adaptive training review")}</h3>
      <span className={"peki-step-chip" + (active ? " is-on" : "")}>{active ? t("Automatic adaptation") : t("Preview only")}</span>
      <CpInfo label={t("How the adaptive coach works")}>
        <p>{t("PEKI reviews future sessions and applies eligible changes only when both automation switches are on.")}</p>
        <p>{t("PEKI may adjust future planned sessions after fresh server-side checks.")}</p>
      </CpInfo>
    </div>
    {state && onPersist ? <div className="peki-adaptive-preference">
      <dl className="peki-switch-status">
        <div className={"peki-auto-row is-" + serverState}>
          <Server size={18} aria-hidden="true" />
          <dt>{t("Server release")}</dt>
          <dd><span className="peki-auto-dot" aria-hidden="true" />{serverEnabled === null ? busy ? t("Checking…") : t("Unknown") : serverEnabled ? t("On") : t("Off")}</dd>
        </div>
        <div className={"peki-auto-row is-" + (preference ? "on" : "off")}>
          <UserRound size={18} aria-hidden="true" />
          <dt>{t("Your setting")}</dt>
          <dd><span className="peki-auto-dot" aria-hidden="true" />{preference ? t("On") : t("Off")}</dd>
        </div>
      </dl>
      <CpSwitch checked={preference} disabled={busy || (!preference && serverEnabled !== true)} onChange={(value) => void savePreference(value)} label={t("Automatic plan adjustments")} />
      {!preference && serverEnabled !== true && !busy ? <small>{t("You can switch this on once the server release is on. Until then PEKI only shows suggestions.")}</small> : null}
      <p role="status" className="peki-auto-summary">{preferenceStatus}</p>
      {statusAt ? <small className="peki-muted">{t("Last successful status check")}: {formatLocaleDate(statusAt, { dateStyle: "short", timeStyle: "short" })}</small> : null}
    </div> : null}
    {(runtimeMessage || tSafe(preview.reasonKey)) !== preferenceStatus ? <p className="peki-adaptive-status" role="status">{runtimeMessage || tSafe(preview.reasonKey)}</p> : null}
    {reviewing ? <p role="status">{t("Automatic review is running…")}</p> : null}
    {preview.proposals.length > 0 ? <div className="peki-adaptive-list">
      {preview.proposals.map((item) => <article className="peki-adaptive-item" key={item.idempotencyKey} data-testid="peki-adaptive-proposal">
        <div className="peki-adaptive-item-head"><div><strong>{tSafe(actionLabels[item.action])}</strong><div>{localizePekiWorkoutText(item.workoutTitle, locale)}</div></div>
          <span className="peki-step-chip">{t(item.confidence === "moderate" ? "Moderate confidence" : "Limited confidence")}</span></div>
        <p>{tSafe(item.reasonKey)}</p>
        <div className="peki-adaptive-comparison">
          <div><small>{t("Current plan")}</small><strong>{date(item.before.date)} · {snapshotText(item.before as unknown as Record<string, unknown>, item.after as unknown as Record<string, unknown>)}</strong><span>{t("Effort")}: {tSafe(localizePekiWorkoutText(item.before.effort, locale))}</span></div>
          <div><small>{t("Suggestion only")}</small><strong>{date(item.after.date)} · {snapshotText(item.after as unknown as Record<string, unknown>, item.before as unknown as Record<string, unknown>)}</strong><span>{t("Effort")}: {tSafe(item.after.effort)}</span>{item.after.paceSecondsPerKm ? <strong>{pace(item.after.paceSecondsPerKm.min)}–{pace(item.after.paceSecondsPerKm.max)}</strong> : null}</div>
        </div>
        <details><summary>{t("Data, evidence and limits")}</summary><h4>{t("Data used")}</h4><ul>{item.dataBasisKeys.map((entry) => <li key={entry}>{tSafe(entry)}</li>)}</ul>
          <h4>{t("Product heuristics")}</h4><ul>{item.heuristicKeys.map((entry) => <li key={entry}>{tSafe(entry)}</li>)}</ul>
          <h4>{t("Scientific context")}</h4>{claims.length ? <ul>{claims.map((claim) => <li key={claim.id}><strong>{tSafe(claim.topic)} · {t("Evidence")} {claim.grade}</strong><p>{tSafe(claim.statement)}</p><small>{tFormat("Limit: {text}", { text: tSafe(claim.boundary) })}</small><div>{claim.sourceIds.map((sourceId) => PEKI_SOURCES.find((source) => source.id === sourceId)).filter((source) => source !== undefined).map((source) => <a key={source.id} href={source.url} target="_blank" rel="noreferrer">{source.title} ({source.year}) ↗</a>)}</div></li>)}</ul> : <p>{t("The recommendation reuses the separate PEKI pace model and its cited method.")}</p>}
        </details>
      </article>)}
    </div> : null}
    {historyError ? <p role="status">{t("Adjustment history could not be loaded.")}</p> : null}
    {history.length ? <details className="peki-adaptive-history"><summary>{t("Recent PEKI adjustments")}</summary>
      {history.map((entry) => <article key={entry.id}><strong>{tSafe(actionLabels[entry.action])}</strong><span> · {formatLocaleDate(entry.applied_at, { dateStyle: "medium", timeStyle: "short" })}</span>
        <p>{tSafe(entry.reason_key)}</p><p>{snapshotText(entry.before_snapshot, entry.after_snapshot)} → {snapshotText(entry.after_snapshot, entry.before_snapshot)} · {entry.reverted_at ? t("Reverted") : t("Applied")}</p>
        <details><summary>{t("Data, evidence and limits")}</summary>
          <h4>{t("Data used")}</h4><ul>{entry.data_basis_keys.map((item) => <li key={item}>{tSafe(item)}</li>)}</ul>
          <h4>{t("Product heuristics")}</h4><ul>{entry.heuristic_keys.map((item) => <li key={item}>{tSafe(item)}</li>)}</ul>
          {entry.evidence_claim_ids.length ? <ul>{entry.evidence_claim_ids.map((id) => PEKI_CLAIMS.find((claim) => claim.id === id)).filter((claim) => claim !== undefined).map((claim) =>
            <li key={claim.id}><strong>{tSafe(claim.topic)} · {t("Evidence")} {claim.grade}</strong><p>{tSafe(claim.statement)}</p><small>{tFormat("Limit: {text}", { text: tSafe(claim.boundary) })}</small></li>)}</ul> : null}
        </details>
        {!entry.reverted_at ? <button type="button" disabled={busy} onClick={() => void undo(entry.id)}>{t("Undo adjustment")}</button> : null}</article>)}
    </details> : null}
    {uid ? <PekiServerSimulation scope={scope} /> : null}
    <p className="peki-adaptive-footnote">{t("Only future planned sessions are eligible. Completed and missed sessions are preserved.")}</p>
  </section>;
}
