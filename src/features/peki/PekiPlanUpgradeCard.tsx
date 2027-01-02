import { useEffect, useState } from "react";
import { CpButton, CpCard } from "../../components/cp/ui";
import { checkInPayload, emptyCheckIn, PekiCheckInFields, usePreviewTicket, type CheckIn } from "./PekiCheckInFields";
import type { SavedPekiState } from "../../../shared/domain/peki/pekiState.ts";
import { SCIENTIFIC_ENGINE_VERSION } from "../../../shared/domain/peki/scientific/config.ts";
import { undoableRevisions } from "../../../shared/domain/peki/scientific/server.ts";
import { BREAK_REASONS, type BreakReason } from "../../../shared/domain/peki/scientific/stage3.ts";
import type { AdaptResult } from "../../../shared/domain/peki/scientific/adapt.ts";
import type { SessionScope } from "../../state/sessionScope.ts";
import { formatLocaleDate, formatShortDuration, t, tFormat, tSafe, type TranslationKey } from "../../i18n/i18n";
import { safetyText } from "./PekiHealthCard";
import { developmentStepText } from "./PekiPlanFigures";
import { reasonLabel, reasonLabels } from "./scientificDisplay";
import { checkInSafetyState, requestScientificPreview, scientificErrorText } from "./scientificServer";
import type { SafetyState } from "../../../shared/domain/peki/scientific/types.ts";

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
  locked: "The new training logic is not released yet.",
  safety: "To restore demanding sessions, Coach Peki needs a current check-in without complaints.",
  linked_or_reviewed: "This plan check can no longer be undone: a changed workout was completed, linked or is already due.",
  not_found: "This plan check can no longer be undone.",
};

const breakReasonText: Record<BreakReason, TranslationKey> = {
  everyday: "Break reason everyday", illness: "Break reason illness", injury: "Break reason injury", other: "Break reason other", unspecified: "Break reason unspecified",
};

/** Display summary of a server preview (the plan itself is never sent back). */
export type ServerPreview = {
  requestId: string; kind: string;
  kept?: { total: number; completed: number; linked: number; adapted: number };
  replaced?: number; added?: number; undoBecomesUnavailable?: boolean;
  development?: { decision?: { kind?: string; reasons?: string[] }; changedUnits?: number; weeks?: { startsOn: string; beforeMinutes: number; afterMinutes: number }[] };
  reasons?: string[]; weeks?: { number: number; beforeMinutes: number; afterMinutes: number }[]; undo?: string;
};

export { checkInToReadiness } from "./PekiCheckInFields";

type Props = {
  state: SavedPekiState;
  scope: SessionScope;
  saving: boolean;
  /** A ticked stop is not confirmed by the server yet: previews are dropped, nothing can be opened or confirmed. */
  locked: boolean;
  /** Confirms a server preview by its request id (Edge Function `peki-scientific`, never the save path). */
  onConfirm: (requestId: string) => Promise<string | null>;
  /** Called when the server reports that the pilot is no longer active (kill switch, revoked grant, opt-out). */
  onAccessLost: () => void;
  /** Today's safety state from a plan check-in, so the page can block training calls to action as well. */
  onSafetyCheck?: (state: SafetyState) => void;
  /** A check-in was saved on the server: the page reads the saved health status again. */
  onHealthChange?: () => void;
  /** After a running break of at least 14 days: the answer to "why" (kept by the page). Absent without a break. */
  breakReason?: BreakReason;
  onBreakReason?: (reason: BreakReason) => void;
};

type ReviewView = { safety?: Pick<AdaptResult["safety"], "state" | "cause">; todayBlocked?: boolean; proposals?: AdaptResult["proposals"] };

/**
 * Phase 9.5d.2/9.5d.5 (S6): controlled plan update (legacy → 2.0.0), plan check and undo of the scientific engine.
 * Only rendered while the server reports the pilot as active for this account. Everything is calculated, validated
 * and stored on the server: the browser asks for a preview (kind, request id, check-in) and confirms it with the
 * request id only. The server re-checks the plan version, the activity basis and the links on confirmation and
 * rejects stale or manipulated confirmations. Past, completed, missed, linked and adapted workouts, feedback and
 * history stay untouched.
 */
export function PekiPlanUpgradeCard({ state, scope, saving, locked, onConfirm, onAccessLost, onSafetyCheck, onHealthChange, breakReason, onBreakReason }: Props) {
  const scientificPlan = Boolean(state.plan.scientific);
  const [checkIn, setCheckIn] = useState<CheckIn>(emptyCheckIn);
  const [preview, setPreview] = useState<ServerPreview | null>(null);
  const [review, setReview] = useState<ReviewView | null>(null);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const ticket = usePreviewTicket();
  const reset = () => { setPreview(null); setReview(null); };
  useEffect(() => { if (locked) { ticket.invalidate(); reset(); setLoading(false); } }, [locked]); // eslint-disable-line react-hooks/exhaustive-deps
  // A preview belongs to this sign-in, this plan and this answer to the break question.
  useEffect(() => { ticket.invalidate(); reset(); setLoading(false); }, [scope.generation, state.plan.planId, breakReason]); // eslint-disable-line react-hooks/exhaustive-deps
  // Any change of the check-in drops the preview (and its request id), the review and an answer still on its way: only a
  // new preview, calculated by the server with the current check-in, can be confirmed. While a confirmation is running
  // the check-in is locked (that request can no longer be withdrawn).
  function changeCheckIn(next: CheckIn) {
    ticket.invalidate();
    setCheckIn(next); reset(); setMessage(""); setLoading(false);
  }
  const undoable = scientificPlan ? undoableRevisions(state.plan) : [];

  async function open(kind: "upgrade" | "revision" | "undo" | "development", adjustmentId?: string) {
    const wanted = ticket.begin();
    setMessage(""); setDone(false); reset(); setLoading(true);
    try {
      const check = checkInPayload(checkIn);
      const reply = await requestScientificPreview(scope, kind, {
        ...(check ? { readiness: check } : {}),
        ...(adjustmentId ? { adjustmentId } : {}),
        ...((kind === "revision" || kind === "development") && breakReason ? { breakReason } : {}),
      });
      const body = reply.body;
      if (check) onHealthChange?.();
      if (!wanted()) { if (body.error === "not_enabled") onAccessLost(); return; }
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
      // Today's session comes too early after the break, but the check only changes units from tomorrow on: that is no fitting plan.
      if (kind === "revision" && status === "noChange" && Array.isArray(body.proposals) && body.proposals.some((p) => p?.action === "info" && p.reason === "INTERRUPTION_REVIEW")) {
        setMessage(t("Return check today fixed")); return;
      }
      setMessage(t(blockedText[status] ?? blockedText.no_change));
    } catch { if (wanted()) setMessage(t("Could not load the preview. Please try again.")); }
    finally { if (wanted()) setLoading(false); }
  }
  // An undo restores earlier workouts and computes nothing new from the profile, so it needs no answer.
  async function confirm() {
    if (!preview) return;
    const code = await onConfirm(preview.requestId);
    reset();
    if (!code) { setDone(true); return; }
    if (code === "not_enabled") onAccessLost();
  }

  const overlay = review && review.safety && (review.todayBlocked || !preview) && !["normal", "unknown", "reduced"].includes(review.safety.state) ? review.safety : null;
  const proposals = (review?.proposals ?? []).filter((p) => p.action !== "safety_overlay");
  return <CpCard id="peki-plan-upgrade" aria-labelledby="peki-upgrade-title" className="peki-upgrade-card" data-testid="peki-plan-upgrade">
    <h3 id="peki-upgrade-title">{scientificPlan ? t("Plan check") : t("Plan update available")}</h3>
    {!scientificPlan && <p>{tFormat("Your plan was created with PEKI {from}. Version {to} adds structured sessions, safer spacing of hard days and clearer long-run limits.", { from: state.plan.engineVersion, to: SCIENTIFIC_ENGINE_VERSION })}</p>}
    <p className="cp-muted">{t("Nothing changes until you confirm. Past, completed, missed and linked workouts, your feedback and your history are kept.")}</p>
    <p className="cp-muted" data-testid="peki-pilot-note">{t("Pilot: the new training logic is not generally released and not clinically validated. You can leave at any time; your saved plan stays as it is.")}</p>
    {scientificPlan && breakReason && <div className="peki-checkin" data-testid="peki-break-reason">
      <label>{t("Break reason question")}<select data-testid="peki-break-reason-select" value={breakReason} disabled={saving}
        onChange={(event) => { ticket.invalidate(); reset(); setMessage(""); setLoading(false); onBreakReason?.(event.target.value as BreakReason); }}>
        {BREAK_REASONS.map((reason) => <option key={reason} value={reason}>{t(breakReasonText[reason])}</option>)}</select></label>
      <p className="cp-muted peki-checkin-note">{t("Break reason note")}</p>
      {(breakReason === "illness" || breakReason === "injury") && <p role="status" data-testid="peki-break-reason-health">{t("Break reason health")}</p>}
    </div>}
    <PekiCheckInFields value={checkIn} onChange={changeCheckIn} disabled={saving} scope={scope} />
    {!preview && <div className="peki-form-actions">
      <CpButton disabled={loading || saving || locked} onClick={() => void open(scientificPlan ? "revision" : "upgrade")} data-testid="peki-upgrade-open">{scientificPlan ? t("Check plan") : t("Preview update")}</CpButton>
      {state.plan.scientific?.development && <CpButton disabled={loading || saving || locked} onClick={() => void open("development")} data-testid="peki-development-open">{t("Development review open")}</CpButton>}
      {undoable.length > 0 && <CpButton variant="secondary" disabled={loading || saving || locked} onClick={() => void open("undo", undoable[0])} data-testid="peki-undo-open">{t("Undo last plan check")}</CpButton>}
    </div>}
    {message && <p role="status" data-testid="peki-upgrade-message">{message}</p>}
    {done && <p role="status" data-testid="peki-upgrade-done">{t("Your plan was updated. Past and completed workouts were kept.")}</p>}
    {overlay && <p role="alert" data-testid="peki-safety-overlay">{safetyText(overlay.state, overlay.cause)}</p>}
    {proposals.length > 0 && <ul data-testid="peki-review-proposals">{proposals.map((p, index) => <li key={index}>
      {reasonLabel(p.reason) ?? tSafe(p.reason)}{p.date ? " · " + p.date : ""}{p.before ? " · " + p.before + " → " + (p.after ?? t("removed")) : ""}</li>)}</ul>}
    {preview && <div data-testid="peki-plan-upgrade-preview">
      {preview.development ? <><p data-testid="peki-development-decision">{developmentStepText(preview.development.decision?.kind ?? "continue", preview.development.decision?.reasons)}</p>
        {(preview.development.weeks ?? []).length > 0 && <details><summary>{t("Weekly time before and after")}</summary><ul>{preview.development.weeks!.map((week) => <li key={week.startsOn}>{formatLocaleDate(week.startsOn + "T00:00:00Z", { day: "numeric", month: "short" })}: {formatShortDuration(week.beforeMinutes)} → {formatShortDuration(week.afterMinutes)}</li>)}</ul></details>}</> : preview.undo ? <p>{t("The last plan check is undone; the workouts it changed return to their earlier version.")}</p> : <ul>
        {preview.kept && <li>{tFormat("{count} workouts kept unchanged ({completed} completed, {linked} linked, {adapted} adapted)", { count: preview.kept.total, completed: preview.kept.completed, linked: preview.kept.linked, adapted: preview.kept.adapted })}</li>}
        <li>{tFormat("{replaced} open future workouts replaced by {added} new ones", { replaced: preview.replaced ?? 0, added: preview.added ?? 0 })}</li>
        {preview.undoBecomesUnavailable && <li>{t("Earlier automatic adjustments can no longer be undone after the update.")}</li>}
      </ul>}
      {reasonLabels(preview.reasons).length > 0 && <p className="cp-muted" data-testid="peki-upgrade-reasons">{reasonLabels(preview.reasons).join(" · ")}</p>}
      {(preview.weeks ?? []).length > 0 && <details><summary>{t("Weekly time before and after")}</summary>
        <ul>{(preview.weeks ?? []).map((week) => <li key={week.number}>{tFormat("Plan week {number}", { number: week.number })}: {formatShortDuration(week.beforeMinutes)} → {formatShortDuration(week.afterMinutes)}</li>)}</ul>
      </details>}
      <div className="peki-form-actions">
        <CpButton disabled={saving || locked} onClick={() => void confirm()} data-testid="peki-upgrade-confirm">{preview.undo ? t("Confirm undo") : t("Confirm update")}</CpButton>
        <CpButton variant="secondary" disabled={saving || locked} onClick={reset}>{t("Cancel")}</CpButton>
      </div>
    </div>}
  </CpCard>;
}

