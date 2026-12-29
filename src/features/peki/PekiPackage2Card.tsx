import { useCallback, useEffect, useState } from "react";
import { usePreviewTicket } from "./PekiCheckInFields";
import { CpButton, CpCard } from "../../components/cp/ui";
import type { SavedPekiState } from "../../../shared/domain/peki/pekiState.ts";
import type { BreakReason } from "../../../shared/domain/peki/scientific/stage3.ts";
import type { SessionScope } from "../../state/sessionScope.ts";
import { formatShortDuration, t, tFormat, tSafe, type TranslationKey } from "../../i18n/i18n";
import { isCurrentSessionScope } from "../../state/sessionScope.ts";
import { package2Visible, parsePackage2Overview, requestPackage2Overview, requestPackage2Preview, scientificErrorText, type Package2View } from "./scientificServer";

type Kind = "basis_review" | "beginner_step" | "plan_mode";
type P2Preview = { requestId: string; kind: Kind; effectiveFrom: string; before?: Record<string, unknown>; after?: Record<string, unknown>; weeks: { startsOn: string; beforeMinutes: number; afterMinutes: number }[] };

/** Reason codes → user text. Unknown codes fall back to a neutral text with the code (never a medical statement). */
const REASONS: Record<string, TranslationKey> = {
  not_due: "P2 reason not_due", protected_phase: "P2 reason protected_phase", insufficient_data: "P2 reason insufficient_data", interruption: "P2 reason interruption",
  unchanged: "P2 reason unchanged", lower: "P2 reason lower", raise: "P2 reason raise", replace_self_report: "P2 reason replace_self_report",
  WINDOW_INCOMPLETE: "P2 reason WINDOW_INCOMPLETE", NEGATIVE_FEEDBACK: "P2 reason NEGATIVE_FEEDBACK", CURRENT_LOAD_LIMIT: "P2 reason CURRENT_LOAD_LIMIT",
  NEEDS_TOLERATED_LOAD_WEEKS: "P2 reason NEEDS_TOLERATED_LOAD_WEEKS", PROTECTED_WEEK: "P2 reason PROTECTED_WEEK", NOT_LEVEL_I: "P2 reason NOT_LEVEL_I", R_PATH_ONLY: "P2 reason R_PATH_ONLY",
  B5_WEEK_BUDGET: "P2 reason B5_WEEK_BUDGET", LONG_RUN_CAP_5MIN_GRID: "P2 reason LONG_RUN_CAP_5MIN_GRID", LONG_SHARE_REVIEW_PENDING: "P2 reason LONG_SHARE_REVIEW_PENDING",
  window_too_short: "P2 reason window_too_short", capacity_missing: "P2 reason capacity_missing", NOT_A_GUARANTEE: "P2 reason NOT_A_GUARANTEE",
  DRAFT_NOT_ACTIVATABLE: "P2 reason DRAFT_NOT_ACTIVATABLE", SAFETY_FIRST: "Reason safety first",
};
const reasonText = (code: string) => REASONS[code] ? t(REASONS[code]) : tFormat("P2 reason other", { code });
const minutes = (v: unknown) => typeof v === "number" ? formatShortDuration(v) : t("P2 unknown");
const statusText: Record<string, TranslationKey> = {
  blocked: "Reason safety first", no_change: "P2 status no_change", no_step: "P2 status no_step", not_allowed: "P2 status not_allowed", locked: "P2 status locked", not_scientific: "P2 status not_scientific",
};

type Props = { state: SavedPekiState; scope: SessionScope; saving: boolean; locked: boolean; onConfirm: (requestId: string) => Promise<string | null>; onAccessLost: () => void; /** Answer of the plan check after a break; absent without a break. */ breakReason?: BreakReason };

/**
 * Package 2B (draft, locked): Coach Peki shows the long-term training basis, the currently documented load, the next
 * checkpoint, the beginner development and the build-up status. Everything is computed by the server; the browser
 * sends a kind and a request id and confirms with the request id only. Nothing is rendered while every block is
 * locked (production: no approvals, Scientific mode off) and nothing for legacy plans (server: not_applicable).
 * MED-19 explanation texts stay hidden until approval: only neutral status texts are shown.
 */
export function PekiPackage2Card({ state, scope, saving, locked, onConfirm, onAccessLost, breakReason }: Props) {
  const [view, setView] = useState<Package2View | null>(null);
  const [preview, setPreview] = useState<P2Preview | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const ticket = usePreviewTicket();
  const scientific = Boolean(state.plan.scientific);
  const load = useCallback(async () => {
    const owner = scope;
    if (!scientific) { setView(null); return; }
    try {
      const reply = await requestPackage2Overview(owner);
      if (isCurrentSessionScope(owner)) setView(parsePackage2Overview(reply));
    } catch { if (isCurrentSessionScope(owner)) setView(null); }
  }, [scope, scientific]);
  useEffect(() => { if (locked) { ticket.invalidate(); setPreview(null); setLoading(false); } }, [locked]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { ticket.invalidate(); setPreview(null); setLoading(false); }, [scope.generation, state.plan.planId, breakReason]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load, state.plan.planId, state.plan.adjustments?.length]);
  if (!scientific || !package2Visible(view)) return null;

  async function open(kind: Kind) {
    const wanted = ticket.begin();
    setMessage(""); setPreview(null); setLoading(true);
    try {
      const reply = await requestPackage2Preview(scope, kind, undefined, breakReason);
      const body = reply.body;
      if (!wanted()) { if (body.error === "not_enabled") onAccessLost(); return; }
      if (reply.status !== 200) {
        const code = typeof body.error === "string" ? body.error : "";
        if (code === "not_enabled") onAccessLost();
        setMessage(tSafe(scientificErrorText[code] ?? "Could not load the preview. Please try again.")); return;
      }
      const p2 = body.package2 as Record<string, unknown> | undefined;
      if (body.status === "preview" && typeof body.requestId === "string" && p2) {
        setPreview({ requestId: body.requestId, kind, effectiveFrom: String(p2.effectiveFrom ?? ""), before: p2.before as Record<string, unknown>, after: p2.after as Record<string, unknown>,
          weeks: Array.isArray(p2.weeks) ? p2.weeks as P2Preview["weeks"] : [] });
        return;
      }
      const reasons = Array.isArray(body.reasons) ? (body.reasons as unknown[]).filter((x): x is string => typeof x === "string") : [];
      setMessage([t(statusText[String(body.status)] ?? "P2 status no_change"), ...reasons.slice(0, 4).map(reasonText)].join(" · "));
    } catch { if (wanted()) setMessage(t("Could not load the preview. Please try again.")); }
    finally { if (wanted()) setLoading(false); }
  }
  async function decide(confirm: boolean) {
    if (!preview) return;
    if (!confirm) { setPreview(null); setMessage(t("P2 rejected")); return; }
    const code = await onConfirm(preview.requestId);
    setPreview(null);
    if (!code) { setMessage(t("P2 confirmed")); void load(); return; }
    if (code === "not_enabled") onAccessLost();
    setMessage(tSafe(scientificErrorText[code] ?? "Could not load the preview. Please try again."));
  }

  const v = view;
  const open2 = (block: string) => !v.locked.includes(block);
  const current = v.basis.currentWeeklyMinutes;
  return <CpCard id="peki-package2" aria-labelledby="peki-package2-title" className="peki-upgrade-card" data-testid="peki-package2">
    <h3 id="peki-package2-title">{t("P2 title")}</h3>
    <p className="cp-muted" data-testid="peki-package2-draft">{t("P2 draft note")}</p>
    <dl className="peki-package2-facts">
      <div><dt>{t("P2 level")}</dt><dd data-testid="peki-package2-level">{v.basis.level}</dd></div>
      <div><dt>{t("P2 long-term basis")}</dt><dd data-testid="peki-package2-longterm">{minutes(v.basis.weeklyMinutes)}</dd></div>
      <div><dt>{t("P2 current load")}</dt><dd data-testid="peki-package2-current">{current !== undefined ? minutes(current) : t("P2 same as basis")}</dd></div>
      <div><dt>{t("P2 data quality")}</dt><dd>{v.review ? (v.review.window.complete ? t("P2 window complete") : t("P2 window incomplete")) : t("P2 unknown")}</dd></div>
      {v.review?.window.documentedMedian !== undefined && <div><dt>{t("P2 documented")}</dt><dd>{tFormat("P2 documented value", { documented: minutes(v.review.window.documentedMedian), planned: minutes(v.review.window.plannedMedian) })}</dd></div>}
      <div><dt>{t("P2 checkpoint")}</dt><dd data-testid="peki-package2-checkpoint">{v.checkpoint?.due ? t("P2 checkpoint due") : v.checkpoint?.nextCheckpoint ? tFormat("P2 checkpoint next", { date: v.checkpoint.nextCheckpoint }) : t("P2 unknown")}</dd></div>
      <div><dt>{t("P2 plan mode")}</dt><dd data-testid="peki-package2-mode">{v.mode === "build_up" ? t("P2 mode build_up") : t("P2 mode race_plan")}</dd></div>
    </dl>
    {v.review && <p data-testid="peki-package2-review">{reasonText(v.review.decision)}{v.review.reasons.length ? " · " + v.review.reasons.slice(0, 3).map(reasonText).join(" · ") : ""}</p>}
    {v.beginner && !v.beginner.possible && <p className="cp-muted" data-testid="peki-package2-beginner">{tFormat("P2 beginner blocked", { weeks: v.beginner.toleratedWeeks })} {v.beginner.reasons.slice(0, 3).map(reasonText).join(" · ")}</p>}
    {v.buildUp && <p className="cp-muted" data-testid="peki-package2-buildup">{reasonText(v.buildUp.transition)}{v.buildUp.transition === "window_too_short" ? " " + tFormat("P2 weeks", { remaining: v.buildUp.remainingWeeks, required: v.buildUp.requiredWeeks }) : ""}</p>}
    {!preview && <div className="peki-form-actions">
      {open2("basis_rebasing") && <CpButton disabled={loading || saving || locked || !v.review?.changed} onClick={() => void open("basis_review")} data-testid="peki-package2-basis">{t("P2 open basis")}</CpButton>}
      {open2("beginner_plan") && v.beginner?.possible && <CpButton variant="secondary" disabled={loading || saving || locked} onClick={() => void open("beginner_step")} data-testid="peki-package2-step">{t("P2 open step")}</CpButton>}
      {open2("build_up_plan") && v.buildUp?.transition === "preview_possible" && <CpButton variant="secondary" disabled={loading || saving || locked} onClick={() => void open("plan_mode")} data-testid="peki-package2-mode-open">{v.mode === "build_up" ? t("P2 open race plan") : t("P2 open build-up")}</CpButton>}
    </div>}
    {message && <p role="status" data-testid="peki-package2-message">{message}</p>}
    {preview && <div data-testid="peki-package2-preview">
      <p>{tFormat("P2 preview from", { date: preview.effectiveFrom })}</p>
      {preview.before && preview.after && <p>{tFormat("P2 preview basis", { before: minutes(preview.before.currentWeeklyMinutes ?? preview.before.weeklyMinutes), after: minutes(preview.after.currentWeeklyMinutes ?? preview.after.weeklyMinutes) })}</p>}
      {preview.weeks.length > 0 && <details><summary>{t("Weekly time before and after")}</summary>
        <ul>{preview.weeks.slice(0, 30).map((w) => <li key={w.startsOn}>{w.startsOn}: {formatShortDuration(w.beforeMinutes)} → {formatShortDuration(w.afterMinutes)}</li>)}</ul></details>}
      <p className="cp-muted">{t("Nothing changes until you confirm. Past, completed, missed and linked workouts, your feedback and your history are kept.")}</p>
      <div className="peki-form-actions">
        <CpButton disabled={saving || locked} onClick={() => void decide(true)} data-testid="peki-package2-confirm">{t("Confirm update")}</CpButton>
        <CpButton variant="secondary" disabled={saving || locked} onClick={() => void decide(false)} data-testid="peki-package2-reject">{t("P2 reject")}</CpButton>
      </div>
    </div>}
    {v.history.length > 0 && <details data-testid="peki-package2-history"><summary>{t("P2 history")}</summary><ul>{v.history.map((h) => <li key={h.id}>{h.createdAt.slice(0, 10)} · {h.kind}
      {h.before && h.after ? " · " + minutes(h.before.currentWeeklyMinutes ?? h.before.weeklyMinutes) + " → " + minutes(h.after.currentWeeklyMinutes ?? h.after.weeklyMinutes) : ""}{h.modeAfter ? " · " + (h.modeAfter === "build_up" ? t("P2 mode build_up") : t("P2 mode race_plan")) : ""}</li>)}</ul></details>}
  </CpCard>;
}
