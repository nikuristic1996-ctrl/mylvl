import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Activity } from "../../../shared/domain/activity/activity.ts";
import { normalizeExperience, type PekiPlan } from "../../../shared/domain/peki/pekiEngine.ts";
import type { SavedPekiState } from "../../../shared/domain/peki/pekiState.ts";
import { previousPlan, reassessmentNeedsReturn, returnToPreviousPlan, type DataCheck, type PlanReassessment, type ReturnPreview } from "../../../shared/domain/peki/scientific/personalPlan.ts";
import { CpButton, CpCard } from "../../components/cp/ui";
import { formatLocaleDate, formatMeasure, formatShortDuration, t, tFormat, tSafe } from "../../i18n/i18n";
import { isCurrentSessionScope, type SessionScope } from "../../state/sessionScope.ts";
import type { HealthGate } from "./healthGate";
import { checkInPayload, emptyCheckIn, PekiCheckInFields, usePreviewTicket, type CheckIn } from "./PekiCheckInFields";
import { PekiHealthGateNote, safetyText } from "./PekiHealthCard";
import { developmentInfoOf, developmentReasonTexts } from "./PekiPlanFigures";
import { blockedSafetyState, requestScientificPreview, scientificErrorText, scientificProfilePayload, type ScientificStatus } from "./scientificServer";

type Props = {
  state: SavedPekiState; activities: Activity[]; scope: SessionScope; status: ScientificStatus | null;
  /** Whether the coming weeks may still be used (the same answer blocks the call to action of the page). */
  reassessment: PlanReassessment | null;
  saving: boolean; locked: boolean; healthGate: HealthGate; onHealthRetry: () => void; onHealthChange: () => void;
  renderWeeks: (plan: PekiPlan) => ReactNode;
  /** Confirms a server preview by its request id. */
  onConfirm: (requestId: string) => Promise<string | null>;
  /** Saves the way back through the normal save path (checked against the saved plan by the database). */
  onReturn: (next: SavedPekiState) => Promise<void>;
  onAccessLost: () => void;
};
type Shown = { requestId: string; plan: PekiPlan; data: DataCheck | null };

const day = (d: string) => formatLocaleDate(d + "T00:00:00Z", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** Facts next to the own statements; nothing is corrected. Contradictions are listed by the plan information below. */
function DataFacts({ data }: { data: DataCheck }) {
  return <div data-testid="peki-personal-data"><b>{t("Personal data title")}</b><ul>
    <li>{data.lastRun ? tFormat("Personal data last run", { date: day(data.lastRun), days: data.daysSinceLastRun ?? 0 }) : t("Personal data no run")}</li>
    <li>{tFormat("Personal data four weeks", { runs: data.runs28, km: formatMeasure(data.weeklyKm28), own: formatMeasure(data.profileWeeklyKm) })}</li>
    <li>{tFormat("Personal data longest", { km: formatMeasure(data.longestKm), own: formatMeasure(data.profileLongestKm) })}</li>
    <li>{t(data.paceKnown ? "Personal data pace known" : "Personal data pace unknown")}</li>
    {data.unclassified > 0 && <li data-testid="peki-personal-unclassified">{tFormat("Personal data unclassified", { count: data.unclassified })}</li>}
  </ul></div>;
}

/**
 * Stage A, the personal development plan (docs/scientific-training/CP_SCIENTIFIC_STAGE_A.md): shows which training logic the saved
 * plan uses and what is missing for the personal plan, and leads through switching, calculating again and going back. Each of the
 * three is a preview followed by an explicit confirmation; the replaced plan always stays complete in the history. Switching and
 * calculating again are decided by the server, this card opens nothing.
 */
export function PekiPersonalPlanCard({ state, activities, scope, status, reassessment, saving, locked, healthGate, onHealthRetry, onHealthChange, renderWeeks, onConfirm, onReturn, onAccessLost }: Props) {
  const plan = state.plan, dev = plan.scientific?.development, stages = status?.stages;
  const [checkIn, setCheckIn] = useState<CheckIn>(emptyCheckIn);
  const [shown, setShown] = useState<Shown | null>(null);
  const [refused, setRefused] = useState<DataCheck | null>(null);
  const [back, setBack] = useState<Extract<ReturnPreview, { ok: true }> | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const ticket = usePreviewTicket(), busy = useRef(false), identity = plan.planId ?? plan.createdAt;
  const reset = () => { ticket.invalidate(); setShown(null); setRefused(null); setBack(null); setLoading(false); };
  useEffect(() => { reset(); if (locked) setMessage(""); }, [scope.generation, identity, locked]); // eslint-disable-line react-hooks/exhaustive-deps
  const old = useMemo(() => previousPlan(state), [state]);
  const open = Boolean(stages?.personal.open), canCalculate = open && (!dev || Boolean(reassessment?.required));
  if (!stages && !old && !dev) return null;

  async function preview() {
    if (busy.current) return;
    busy.current = true; reset(); setMessage(""); setLoading(true);
    const current = ticket.begin(), wanted = () => current() && isCurrentSessionScope(scope);
    try {
      const check = checkInPayload(checkIn);
      const { status: code, body } = await requestScientificPreview(scope, "create", { personal: true, profile: scientificProfilePayload({ ...plan.profile, experience: normalizeExperience(plan.profile.experience) }), ...(check ? { readiness: check } : {}) });
      if (check) onHealthChange();
      if (!wanted()) return;
      const next = body.plan as PekiPlan | undefined;
      if (code === 200 && body.status === "preview" && typeof body.requestId === "string" && next?.scientific?.development) { setShown({ requestId: body.requestId, plan: next, data: (body.data as DataCheck | undefined) ?? null }); return; }
      if (code === 200 && body.status === "blocked") { setMessage(safetyText(blockedSafetyState(body.safety), body.cause as "warning_signs" | "illness" | undefined)); return; }
      if (code === 200 && body.status === "not_allowed") {
        setMessage(t(Array.isArray(body.reasons) && body.reasons.includes("RETURN_NOT_APPROVED") ? "Personal plan after break" : "Personal plan needs runs"));
        setRefused((body.data as DataCheck | undefined) ?? null); return;
      }
      if (code === 200 && body.status === "needsInput") { setMessage(t("Personal plan needs runs")); return; }
      if (code === 200 && body.status === "locked") { setMessage(t("Personal plan locked")); onAccessLost(); return; }
      const error = typeof body.error === "string" ? body.error : "";
      setMessage(tSafe(scientificErrorText[error] ?? "Could not load the preview. Please try again."));
      if (error === "not_enabled") onAccessLost();
    } catch { if (wanted()) setMessage(t("Could not load the preview. Please try again.")); }
    finally { busy.current = false; if (current()) setLoading(false); }
  }
  async function confirm() {
    if (!shown) return;
    const code = await onConfirm(shown.requestId);
    reset(); setMessage(code ? tSafe(scientificErrorText[code] ?? "Could not save the plan.") : t("Personal plan done"));
    if (code === "not_enabled") onAccessLost();
  }
  function previewReturn() {
    reset(); setMessage("");
    const result = returnToPreviousPlan(state, activities, new Date().toISOString(), crypto.randomUUID());
    if (result.ok) setBack(result); else setMessage(t(result.reason === "event_passed" ? "Return plan event passed" : "Return plan nothing open"));
  }
  async function confirmReturn() {
    if (!back) return;
    // Calculated again from the current runs: a run recorded since the preview is never planned a second time.
    const fresh = returnToPreviousPlan(state, activities, new Date().toISOString(), back.next.plan.planId!);
    if (!fresh.ok || fresh.from !== back.from || fresh.units !== back.units) { reset(); setMessage(t("Return plan changed")); return; }
    try { await onReturn(fresh.next); reset(); setMessage(t("Return plan done")); } catch { setBack(null); }
  }
  const waiting = loading || saving || locked;
  return <CpCard id="peki-personal-plan" aria-labelledby="peki-personal-title" className="peki-upgrade-card" data-testid="peki-personal-plan">
    <h3 id="peki-personal-title">{t("Personal plan title")}</h3>
    <p data-testid="peki-engine-mode" data-mode={dev ? "personal" : plan.scientific ? "scientific" : "previous"}>{t(dev ? "Engine mode personal" : plan.scientific ? "Engine mode scientific" : "Engine mode previous")}</p>
    {dev && !stages?.weekly.open && <p className="cp-muted">{t("Personal plan no weekly")}</p>}
    {stages && !open && <div data-testid="peki-personal-missing"><p>{t(stages.personal.missing.length ? "Personal plan not released" : "Personal plan not granted")}</p>
      {stages.personal.missing.length > 0 && <details><summary>{tFormat("Personal plan missing count", { count: stages.personal.missing.length })}</summary><p className="cp-muted">{stages.personal.missing.join(" · ")}</p></details>}</div>}
    {dev && reassessment?.required && <div role="alert" data-testid="peki-reassessment">
      <b>{t("Reassessment title")}</b><p>{t("Reassessment text")}</p>
      <p className="cp-muted">{tFormat("Reassessment reasons", { reasons: developmentReasonTexts(reassessment.reasons).join(", ") })}{reassessment.lastWeek ? " " + tFormat("Reassessment last week", { done: formatShortDuration(reassessment.lastWeek.done), planned: formatShortDuration(reassessment.lastWeek.planned) }) : ""}</p>
      <p className="cp-muted">{t("Reassessment check runs")}</p>
      {reassessmentNeedsReturn(reassessment) && <p>{t("Personal plan after break")}</p>}
    </div>}
    {open && !dev && <><p>{t("Personal plan intro")}</p><p className="cp-muted">{t("Personal plan pilot note")}</p></>}
    {canCalculate && !shown && !back && <>
      <PekiCheckInFields value={checkIn} onChange={(next) => { reset(); setMessage(""); setCheckIn(next); }} disabled={saving} scope={scope} />
      <div className="peki-form-actions"><CpButton loading={loading} disabled={waiting} onClick={() => void preview()} data-testid="peki-personal-open">{t(dev ? "Reassessment open" : "Personal plan open")}</CpButton></div></>}
    {shown && <div data-testid="peki-personal-preview">
      <p role="status"><b>{tFormat("Personal plan starts", { date: day(shown.plan.weeks.flatMap((w) => w.workouts).reduce((a, w) => w.date < a ? w.date : a, shown.plan.profile.eventDate)) })}</b></p>
      <p>{t("Personal plan archive note")}</p>
      {shown.data && <DataFacts data={shown.data} />}
      {developmentInfoOf(shown.plan.scientific!.development)}
      <details className="peki-preview-weeks"><summary>{t("Preview all weeks")}</summary>{renderWeeks(shown.plan)}</details>
      <div className="peki-form-actions"><CpButton loading={saving} disabled={waiting} onClick={() => void confirm()} data-testid="peki-personal-confirm">{t(dev ? "Reassessment confirm" : "Personal plan confirm")}</CpButton>
        <CpButton variant="secondary" disabled={waiting} onClick={reset}>{t("Cancel")}</CpButton></div></div>}
    {message && <p role="status" data-testid="peki-personal-message">{message}</p>}
    {refused && <DataFacts data={refused} />}
    {old && !shown && !back && <div className="peki-form-actions"><CpButton variant="secondary" disabled={waiting} onClick={previewReturn} data-testid="peki-return-open">{t("Return plan open")}</CpButton></div>}
    {back && <div data-testid="peki-return-preview">
      <p role="status"><b>{tFormat("Return plan preview", { name: tSafe(back.next.plan.profile.eventName), date: day(back.from), count: back.units })}</b></p>
      <p>{t("Return plan note")}</p>
      <details><summary>{t("Preview all weeks")}</summary><ul>{back.weeks.map((w) => <li key={w.startsOn}>{day(w.startsOn)}: {tFormat("Return plan week", { count: w.units, km: formatMeasure(w.km) })}</li>)}</ul></details>
      <PekiHealthGateNote gate={healthGate} onRetry={onHealthRetry} />
      <div className="peki-form-actions"><CpButton loading={saving} disabled={waiting || healthGate !== "clear"} onClick={() => void confirmReturn()} data-testid="peki-return-confirm">{t("Return plan confirm")}</CpButton>
        <CpButton variant="secondary" disabled={waiting} onClick={reset}>{t("Cancel")}</CpButton></div></div>}
  </CpCard>;
}
