import { useState } from "react";
import { CpButton, CpCard } from "../../components/cp/ui";
import type { Activity } from "../../../shared/domain/activity/activity.ts";
import type { PekiReadiness } from "../../../shared/domain/peki/pekiEngine.ts";
import type { SavedPekiState } from "../../../shared/domain/peki/pekiState.ts";
import { SCIENTIFIC_ENGINE_VERSION, type ScientificContext } from "../../../shared/domain/peki/scientific/config.ts";
import { previewScientificUpgrade, previewStaleReason, type RevisionPreview } from "../../../shared/domain/peki/scientific/revision.ts";
import { adaptScientificPlan, type AdaptResult } from "../../../shared/domain/peki/scientific/adapt.ts";
import { formatShortDuration, t, tFormat, tSafe, type TranslationKey } from "../../i18n/i18n";
import { reasonLabel, reasonLabels } from "./scientificDisplay";

export type OkPreview = Extract<RevisionPreview, { ok: true }>;
const blockedText: Record<Exclude<RevisionPreview, { ok: true }>["reason"], TranslationKey> = {
  policy_unapproved: "The new training logic is not released yet.",
  current_version: "This plan already uses the current PEKI version.",
  event_passed: "The event date has passed; the plan is kept as it is.",
  no_open_future_workouts: "There are no open future workouts that could be updated.",
  not_scientific: "The plan calendar cannot be matched safely. Create a new plan instead.",
  blocked: "Coach Peki does not suggest training right now. Please check your answers in the check-in.",
  needs_input: "The update could not be calculated from the saved profile. Create a new plan instead.",
  no_change: "Your plan already fits; nothing needs to change.",
};

type CheckIn = { recovery: NonNullable<PekiReadiness["recovery"]> | ""; complaints: NonNullable<PekiReadiness["complaints"]>; warningSigns: boolean; medicalStop: boolean };
const emptyCheckIn: CheckIn = { recovery: "", complaints: "none", warningSigns: false, medicalStop: false };
/** A check-in counts only when it has an answer; warning signs or a medical stop always count (S5 safety order). */
export const checkInToReadiness = (c: CheckIn, now: string): PekiReadiness | undefined =>
  c.recovery || c.warningSigns || c.medicalStop || c.complaints !== "none"
    ? { reportedAt: now, ...(c.recovery ? { recovery: c.recovery } : {}), complaints: c.complaints, warningSigns: c.warningSigns, medicalStop: c.medicalStop } : undefined;

type Props = {
  state: SavedPekiState;
  activities: Activity[];
  context: ScientificContext;
  saving: boolean;
  /** Applies a confirmed preview through the server RPC peki_upgrade_plan (never through the save path). */
  onApply: (preview: OkPreview) => Promise<void>;
};

const newRequestId = () => globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + Math.random().toString(16).slice(2);

/**
 * Phase 9.5d.2 (S6): controlled plan update (legacy → 2.0.0) and plan check of the scientific engine. Only rendered
 * when the policy is active (release approval, or the authorised local test context). Nothing changes until the user
 * has seen the preview and confirmed it; past, completed, missed, linked and adapted workouts, feedback and history
 * stay untouched.
 */
export function PekiPlanUpgradeCard({ state, activities, context, saving, onApply }: Props) {
  const scientificPlan = Boolean(state.plan.scientific);
  const [checkIn, setCheckIn] = useState<CheckIn>(emptyCheckIn);
  const [preview, setPreview] = useState<OkPreview | null>(null);
  const [usedReadiness, setUsedReadiness] = useState<PekiReadiness | undefined>(undefined);
  const [review, setReview] = useState<AdaptResult | null>(null);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  const reset = () => { setPreview(null); setReview(null); };

  function open() {
    setMessage(""); setDone(false); reset();
    const now = new Date().toISOString();
    const readiness = checkInToReadiness(checkIn, now);
    setUsedReadiness(readiness);
    if (!scientificPlan) {
      const result = previewScientificUpgrade({ state, activities, now, context, requestId: newRequestId(), readiness });
      if (result.ok) setPreview(result); else setMessage(t(blockedText[result.reason]));
      return;
    }
    const result = adaptScientificPlan({ state, activities, now, context, requestId: newRequestId(), readiness });
    setReview(result);
    if (result.preview) setPreview(result.preview);
    else if (result.status !== "overlayOnly") setMessage(t(blockedText.no_change));
  }
  async function confirm() {
    if (!preview) return;
    // AD-18: a preview that has expired, or whose plan or data basis changed, is never applied.
    if (previewStaleReason(preview, { state, activities, now: new Date().toISOString(), readiness: usedReadiness })) {
      reset(); setMessage(t("The preview is out of date. Open it again to see the current suggestion.")); return;
    }
    try { await onApply(preview); reset(); setDone(true); }
    catch { reset(); }
  }

  const overlay = review && (review.status === "overlayOnly" || review.todayBlocked) ? review.safety.state : null;
  const proposals = (review?.proposals ?? []).filter((p) => p.action !== "safety_overlay");
  return <CpCard aria-labelledby="peki-upgrade-title" className="peki-upgrade-card" data-testid="peki-plan-upgrade">
    <h3 id="peki-upgrade-title">{scientificPlan ? t("Plan check") : t("Plan update available")}</h3>
    {!scientificPlan && <p>{tFormat("Your plan was created with PEKI {from}. Version {to} adds structured sessions, safer spacing of hard days and clearer long-run limits.", { from: state.plan.engineVersion, to: SCIENTIFIC_ENGINE_VERSION })}</p>}
    <p className="cp-muted">{t("Nothing changes until you confirm. Past, completed, missed and linked workouts, your feedback and your history are kept.")}</p>
    <p className="cp-muted" data-testid="peki-test-context-note">{t("Test context: the new training logic is not released and not clinically validated.")}</p>
    <fieldset className="peki-checkin" data-testid="peki-checkin"><legend>{t("Short check-in")}</legend>
      <label>{t("How do you feel today?")}<select data-testid="peki-checkin-recovery" value={checkIn.recovery} onChange={(event) => setCheckIn({ ...checkIn, recovery: event.target.value as CheckIn["recovery"] })}>
        <option value="">{t("No answer")}</option><option value="fresh">{t("Fresh")}</option><option value="normal">{t("Normal")}</option><option value="tired">{t("Tired")}</option><option value="very_tired">{t("Very tired")}</option></select></label>
      <label>{t("Complaints")}<select data-testid="peki-checkin-complaints" value={checkIn.complaints} onChange={(event) => setCheckIn({ ...checkIn, complaints: event.target.value as CheckIn["complaints"] })}>
        <option value="none">{t("None")}</option><option value="mild">{t("Mild, running is not affected")}</option><option value="affects_running">{t("Affects running")}</option></select></label>
      <label className="peki-checkbox"><input type="checkbox" data-testid="peki-checkin-warning" checked={checkIn.warningSigns} onChange={(event) => setCheckIn({ ...checkIn, warningSigns: event.target.checked })} />{t("Chest pain, shortness of breath, dizziness or fainting")}</label>
      <label className="peki-checkbox"><input type="checkbox" checked={checkIn.medicalStop} onChange={(event) => setCheckIn({ ...checkIn, medicalStop: event.target.checked })} />{t("A doctor advised me not to run")}</label>
    </fieldset>
    {!preview && <CpButton onClick={open} data-testid="peki-upgrade-open">{scientificPlan ? t("Check plan") : t("Preview update")}</CpButton>}
    {message && <p role="status" data-testid="peki-upgrade-message">{message}</p>}
    {done && <p role="status" data-testid="peki-upgrade-done">{t("Your plan was updated. Past and completed workouts were kept.")}</p>}
    {overlay && <p role="alert" data-testid="peki-safety-overlay">{safetyText(overlay)}</p>}
    {proposals.length > 0 && <ul data-testid="peki-review-proposals">{proposals.map((p, index) => <li key={index}>
      {reasonLabel(p.reason) ?? tSafe(p.reason)}{p.date ? " · " + p.date : ""}{p.before ? " · " + p.before + " → " + (p.after ?? t("removed")) : ""}</li>)}</ul>}
    {preview && <div data-testid="peki-plan-upgrade-preview">
      <ul>
        <li>{tFormat("{count} workouts kept unchanged ({completed} completed, {linked} linked, {adapted} adapted)", { count: preview.kept.total, completed: preview.kept.completed, linked: preview.kept.linked, adapted: preview.kept.adapted })}</li>
        <li>{tFormat("{replaced} open future workouts replaced by {added} new ones", { replaced: preview.replaced, added: preview.added })}</li>
        {preview.undoBecomesUnavailable && <li>{t("Earlier automatic adjustments can no longer be undone after the update.")}</li>}
      </ul>
      {reasonLabels(preview.reasons).length > 0 && <p className="cp-muted" data-testid="peki-upgrade-reasons">{reasonLabels(preview.reasons).join(" · ")}</p>}
      <details><summary>{t("Weekly time before and after")}</summary>
        <ul>{preview.weeks.map((week) => <li key={week.number}>{tFormat("Plan week {number}", { number: week.number })}: {formatShortDuration(week.beforeMinutes)} → {formatShortDuration(week.afterMinutes)}</li>)}</ul>
      </details>
      <div className="peki-form-actions">
        <CpButton disabled={saving} onClick={() => void confirm()} data-testid="peki-upgrade-confirm">{t("Confirm update")}</CpButton>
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
