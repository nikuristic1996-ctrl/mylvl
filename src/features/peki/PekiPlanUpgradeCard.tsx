import { useState } from "react";
import { CpButton, CpCard } from "../../components/cp/ui";
import type { PekiReadiness } from "../../../shared/domain/peki/pekiEngine.ts";
import type { SavedPekiState } from "../../../shared/domain/peki/pekiState.ts";
import { SCIENTIFIC_ENGINE_VERSION } from "../../../shared/domain/peki/scientific/config.ts";
import { undoableRevisions } from "../../../shared/domain/peki/scientific/server.ts";
import type { AdaptResult } from "../../../shared/domain/peki/scientific/adapt.ts";
import type { SessionScope } from "../../state/sessionScope.ts";
import { formatShortDuration, t, tFormat, tSafe, type TranslationKey } from "../../i18n/i18n";
import { reasonLabel, reasonLabels } from "./scientificDisplay";
import { checkInSafetyState, requestScientificPreview, scientificErrorText } from "./scientificServer";
import type { SafetyState } from "../../../shared/domain/peki/scientific/types.ts";
import { hasKnownAdditionalLoads } from "../../../shared/domain/peki/scientific/additionalLoad.ts";
import { PekiExtraLoadCheck } from "./PekiExtraLoads";

/** Non-preview answers of the server preview (shared core statuses). */
const blockedText: Record<string, TranslationKey> = {
  policy_unapproved: "The new training logic is not released yet.",
  current_version: "This plan already uses the current PEKI version.",
  event_passed: "The event date has passed; the plan is kept as it is.",
  no_open_future_workouts: "There are no open future workouts that could be updated.",
  not_scientific: "The plan calendar cannot be matched safely. Create a new plan instead.",
  blocked: "Coach Peki does not suggest training right now. Please check your answers in the check-in.",
  needs_input: "The update could not be calculated from the saved profile. Create a new plan instead.",
  no_change: "Your plan already fits; nothing needs to change.",
  safety: "To restore demanding sessions, Coach Peki needs a current check-in without complaints.",
  linked_or_reviewed: "This plan check can no longer be undone: a changed workout was completed, linked or is already due.",
  not_found: "This plan check can no longer be undone.",
};

/** Display summary of a server preview (the plan itself is never sent back). */
export type ServerPreview = {
  requestId: string; kind: string;
  kept?: { total: number; completed: number; linked: number; adapted: number };
  replaced?: number; added?: number; undoBecomesUnavailable?: boolean;
  reasons?: string[]; weeks?: { number: number; beforeMinutes: number; afterMinutes: number }[]; undo?: string;
};

type CheckIn = { recovery: NonNullable<PekiReadiness["recovery"]> | ""; complaints: NonNullable<PekiReadiness["complaints"]>; warningSigns: boolean; medicalStop: boolean };
const emptyCheckIn: CheckIn = { recovery: "", complaints: "none", warningSigns: false, medicalStop: false };
/** A check-in counts only when it has an answer; warning signs or a medical stop always count (S5 safety order). */
export const checkInToReadiness = (c: CheckIn, now: string): PekiReadiness | undefined =>
  c.recovery || c.warningSigns || c.medicalStop || c.complaints !== "none"
    ? { reportedAt: now, ...(c.recovery ? { recovery: c.recovery } : {}), complaints: c.complaints, warningSigns: c.warningSigns, medicalStop: c.medicalStop } : undefined;

type Props = {
  state: SavedPekiState;
  scope: SessionScope;
  saving: boolean;
  /** Confirms a server preview by its request id (Edge Function `peki-scientific`, never the save path). */
  onConfirm: (requestId: string) => Promise<string | null>;
  /** Called when the server reports that the pilot is no longer active (kill switch, revoked grant, opt-out). */
  onAccessLost: () => void;
  /** Today's safety state from a plan check-in, so the page can block training calls to action as well. */
  onSafetyCheck?: (state: SafetyState) => void;
  /** Running First (9.5d.8b.1, D19 C): stored additional loads shape the preview; ask once whether they are current. */
  dayLabel?: (weekday: number) => string;
  extraLoadsAnswered?: boolean;
  onExtraLoadsCurrent?: () => void;
  onEditExtraLoads?: () => void;
};

type ReviewView = { safety?: { state: AdaptResult["safety"]["state"] }; todayBlocked?: boolean; proposals?: AdaptResult["proposals"] };

/**
 * Phase 9.5d.2/9.5d.5 (S6): controlled plan update (legacy → 2.0.0), plan check and undo of the scientific engine.
 * Only rendered while the server reports the pilot as active for this account. Everything is calculated, validated
 * and stored on the server: the browser asks for a preview (kind, request id, check-in) and confirms it with the
 * request id only. The server re-checks the plan version, the activity basis and the links on confirmation and
 * rejects stale or manipulated confirmations. Past, completed, missed, linked and adapted workouts, feedback and
 * history stay untouched.
 */
export function PekiPlanUpgradeCard({ state, scope, saving, onConfirm, onAccessLost, onSafetyCheck, dayLabel, extraLoadsAnswered = false, onExtraLoadsCurrent, onEditExtraLoads }: Props) {
  const scientificPlan = Boolean(state.plan.scientific);
  const [checkIn, setCheckIn] = useState<CheckIn>(emptyCheckIn);
  const [preview, setPreview] = useState<ServerPreview | null>(null);
  const [review, setReview] = useState<ReviewView | null>(null);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const reset = () => { setPreview(null); setReview(null); };
  const undoable = scientificPlan ? undoableRevisions(state.plan) : [];

  async function open(kind: "upgrade" | "revision" | "undo", adjustmentId?: string) {
    setMessage(""); setDone(false); reset(); setLoading(true);
    try {
      const readiness = checkInToReadiness(checkIn, "");
      const check = readiness ? { recovery: readiness.recovery, complaints: readiness.complaints, warningSigns: readiness.warningSigns, medicalStop: readiness.medicalStop } : undefined;
      const reply = await requestScientificPreview(scope, kind, {
        ...(check ? { readiness: Object.fromEntries(Object.entries(check).filter(([, v]) => v !== undefined && v !== false)) } : {}),
        ...(adjustmentId ? { adjustmentId } : {}),
      });
      const body = reply.body;
      if (reply.status !== 200) {
        const code = typeof body.error === "string" ? body.error : "";
        if (code === "not_enabled") onAccessLost();
        setMessage(tSafe(scientificErrorText[code] ?? "Could not load the preview. Please try again.")); return;
      }
      if (kind === "revision") {
        const checked = checkInSafetyState(body.safety);
        if (checked) onSafetyCheck?.(checked);
      }
      if (kind === "revision") setReview({ safety: body.safety as ReviewView["safety"], todayBlocked: body.todayBlocked === true, proposals: (body.proposals as ReviewView["proposals"]) ?? [] });
      if (body.status === "preview" && typeof body.requestId === "string") { setPreview(body as unknown as ServerPreview); return; }
      if (kind === "revision" && body.status === "overlayOnly") return;
      const status = String(body.status ?? "");
      setMessage(t(blockedText[status] ?? blockedText.no_change));
    } catch { setMessage(t("Could not load the preview. Please try again.")); }
    finally { setLoading(false); }
  }
  // An undo restores earlier workouts and computes nothing new from the profile, so it needs no answer.
  const needsExtraAnswer = Boolean(preview && !preview.undo && onExtraLoadsCurrent && hasKnownAdditionalLoads(state.plan.profile) && !extraLoadsAnswered);
  async function confirm() {
    if (!preview || needsExtraAnswer) return;
    const code = await onConfirm(preview.requestId);
    reset();
    if (!code) { setDone(true); return; }
    if (code === "not_enabled") onAccessLost();
  }

  const overlay = review && review.safety && (review.todayBlocked || !preview) && !["normal", "unknown", "reduced"].includes(review.safety.state) ? review.safety.state : null;
  const proposals = (review?.proposals ?? []).filter((p) => p.action !== "safety_overlay");
  return <CpCard id="peki-plan-upgrade" aria-labelledby="peki-upgrade-title" className="peki-upgrade-card" data-testid="peki-plan-upgrade">
    <h3 id="peki-upgrade-title">{scientificPlan ? t("Plan check") : t("Plan update available")}</h3>
    {!scientificPlan && <p>{tFormat("Your plan was created with PEKI {from}. Version {to} adds structured sessions, safer spacing of hard days and clearer long-run limits.", { from: state.plan.engineVersion, to: SCIENTIFIC_ENGINE_VERSION })}</p>}
    <p className="cp-muted">{t("Nothing changes until you confirm. Past, completed, missed and linked workouts, your feedback and your history are kept.")}</p>
    <p className="cp-muted" data-testid="peki-pilot-note">{t("Pilot: the new training logic is not generally released and not clinically validated. You can leave at any time; your saved plan stays as it is.")}</p>
    <fieldset className="peki-checkin" data-testid="peki-checkin"><legend>{t("Short check-in")}</legend>
      <label>{t("How do you feel today?")}<select data-testid="peki-checkin-recovery" value={checkIn.recovery} onChange={(event) => setCheckIn({ ...checkIn, recovery: event.target.value as CheckIn["recovery"] })}>
        <option value="">{t("No answer")}</option><option value="fresh">{t("Fresh")}</option><option value="normal">{t("Normal")}</option><option value="tired">{t("Tired")}</option><option value="very_tired">{t("Very tired")}</option></select></label>
      <label>{t("Complaints")}<select data-testid="peki-checkin-complaints" value={checkIn.complaints} onChange={(event) => setCheckIn({ ...checkIn, complaints: event.target.value as CheckIn["complaints"] })}>
        <option value="none">{t("None")}</option><option value="mild">{t("Mild, running is not affected")}</option><option value="affects_running">{t("Affects running")}</option></select></label>
      <label className="peki-checkbox"><input type="checkbox" data-testid="peki-checkin-warning" checked={checkIn.warningSigns} onChange={(event) => setCheckIn({ ...checkIn, warningSigns: event.target.checked })} />{t("Chest pain, shortness of breath, dizziness or fainting")}</label>
      <label className="peki-checkbox"><input type="checkbox" checked={checkIn.medicalStop} onChange={(event) => setCheckIn({ ...checkIn, medicalStop: event.target.checked })} />{t("A doctor advised me not to run")}</label>
    </fieldset>
    {!preview && <div className="peki-form-actions">
      <CpButton disabled={loading || saving} onClick={() => void open(scientificPlan ? "revision" : "upgrade")} data-testid="peki-upgrade-open">{scientificPlan ? t("Check plan") : t("Preview update")}</CpButton>
      {undoable.length > 0 && <CpButton variant="secondary" disabled={loading || saving} onClick={() => void open("undo", undoable[0])} data-testid="peki-undo-open">{t("Undo last plan check")}</CpButton>}
    </div>}
    {message && <p role="status" data-testid="peki-upgrade-message">{message}</p>}
    {done && <p role="status" data-testid="peki-upgrade-done">{t("Your plan was updated. Past and completed workouts were kept.")}</p>}
    {overlay && <p role="alert" data-testid="peki-safety-overlay">{safetyText(overlay)}</p>}
    {proposals.length > 0 && <ul data-testid="peki-review-proposals">{proposals.map((p, index) => <li key={index}>
      {reasonLabel(p.reason) ?? tSafe(p.reason)}{p.date ? " · " + p.date : ""}{p.before ? " · " + p.before + " → " + (p.after ?? t("removed")) : ""}</li>)}</ul>}
    {preview && <div data-testid="peki-plan-upgrade-preview">
      {preview.undo ? <p>{t("The last plan check is undone; the workouts it changed return to their earlier version.")}</p> : <ul>
        {preview.kept && <li>{tFormat("{count} workouts kept unchanged ({completed} completed, {linked} linked, {adapted} adapted)", { count: preview.kept.total, completed: preview.kept.completed, linked: preview.kept.linked, adapted: preview.kept.adapted })}</li>}
        <li>{tFormat("{replaced} open future workouts replaced by {added} new ones", { replaced: preview.replaced ?? 0, added: preview.added ?? 0 })}</li>
        {preview.undoBecomesUnavailable && <li>{t("Earlier automatic adjustments can no longer be undone after the update.")}</li>}
      </ul>}
      {reasonLabels(preview.reasons).length > 0 && <p className="cp-muted" data-testid="peki-upgrade-reasons">{reasonLabels(preview.reasons).join(" · ")}</p>}
      {(preview.weeks ?? []).length > 0 && <details><summary>{t("Weekly time before and after")}</summary>
        <ul>{(preview.weeks ?? []).map((week) => <li key={week.number}>{tFormat("Plan week {number}", { number: week.number })}: {formatShortDuration(week.beforeMinutes)} → {formatShortDuration(week.afterMinutes)}</li>)}</ul>
      </details>}
      {!preview.undo && dayLabel && onExtraLoadsCurrent ? <PekiExtraLoadCheck profile={state.plan.profile} dayLabel={dayLabel} answered={extraLoadsAnswered}
        onCurrent={onExtraLoadsCurrent} onEdit={onEditExtraLoads} /> : null}
      {needsExtraAnswer && <p className="cp-muted" data-testid="peki-extra-load-pending">{t("Please confirm first whether your additional loads are still current.")}</p>}
      <div className="peki-form-actions">
        <CpButton disabled={saving || needsExtraAnswer} onClick={() => void confirm()} data-testid="peki-upgrade-confirm">{preview.undo ? t("Confirm undo") : t("Confirm update")}</CpButton>
        <CpButton variant="secondary" disabled={saving} onClick={reset}>{t("Cancel")}</CpButton>
      </div>
    </div>}
  </CpCard>;
}

/** Safety overlay texts (S5 §3). The wording is a draft: clinicalSafetyCopy is UNAPPROVED (see the 9.5d.2 docs). */
export function safetyText(state: AdaptResult["safety"]["state"]): string {
  if (state === "stopEmergency") return t("Stop training. With chest pain, shortness of breath, dizziness or fainting, seek medical help immediately.");
  if (state === "stopMedical") return t("Follow your doctor's advice. Coach Peki does not plan runs until you are cleared.");
  return t("Pause running for now. Your plan stays saved; Coach Peki suggests no demanding sessions until your complaints are gone.");
}
