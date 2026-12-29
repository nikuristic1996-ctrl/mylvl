import { useCallback, useEffect, useState } from "react";
import { CpButton, CpCard } from "../../components/cp/ui";
import type { SavedPekiState } from "../../../shared/domain/peki/pekiState.ts";
import type { SessionScope } from "../../state/sessionScope.ts";
import { formatShortDuration, t, tFormat, tSafe, type TranslationKey } from "../../i18n/i18n";
import { isCurrentSessionScope } from "../../state/sessionScope.ts";
import { checkInPayload, emptyCheckIn, PekiCheckInFields, usePreviewTicket, type CheckIn } from "./PekiCheckInFields";
import { parsePackage3Overview, requestPackage2Overview, requestPackage3Preview, scientificErrorText, type Package3View } from "./scientificServer";

type Dose = Package3View["doseBefore"];
type Preview = { requestId: string; kind: "progression" | "progression_reject"; effectiveFrom: string; weeks: { startsOn: string; beforeMinutes: number; afterMinutes: number }[] };

const RECOMMENDATION: Record<Package3View["recommendation"], TranslationKey> = {
  extend_long: "P3 rec extend_long", raise_volume: "P3 rec raise_volume", change_frequency: "P3 rec change_frequency", maintain: "P3 rec maintain", reduce: "P3 rec reduce",
};
/** Reason codes → neutral user text; unknown codes show a neutral text with the code (never a medical statement). */
const REASONS: Record<string, TranslationKey> = {
  NEEDS_TOLERATED_WEEKS: "P3 reason NEEDS_TOLERATED_WEEKS", PROTECTED_WEEK: "P3 reason PROTECTED_WEEK", RECENT_LOAD_LIMIT: "P3 reason RECENT_LOAD_LIMIT", CHECK_IN_MISSING: "P3 reason CHECK_IN_MISSING", PACE_STEP_RECENT: "P3 reason PACE_STEP_RECENT", PACE_STEP_FIRST: "P3 reason PACE_STEP_RECENT",
  BASIS_REVIEW_FIRST: "P3 reason BASIS_REVIEW_FIRST", REJECTED_THIS_WEEK: "P3 reason REJECTED_THIS_WEEK", B2_LOAD_SIGNAL: "P3 reason B2_LOAD_SIGNAL",
  REPEATED_NEGATIVE_FEEDBACK: "P3 reason NEGATIVE_FEEDBACK", NEGATIVE_FEEDBACK_RECENT: "P3 reason NEGATIVE_FEEDBACK", NO_AXIS_AVAILABLE: "P3 reason NO_AXIS_AVAILABLE",
  EVIDENCE_CONSUMED: "P3 reason EVIDENCE_CONSUMED", REDUCE_VIA_ADAPTATION: "P3 reason REDUCE_VIA_ADAPTATION", LOW_FULFILMENT_FREQUENCY_DOWN: "P3 reason LOW_FULFILMENT",
  CORRIDOR_RETURN: "P3 reason CORRIDOR_RETURN", R_PATH_ONLY: "P3 reason R_PATH_ONLY", STEP_LONG: "P3 reason STEP", STEP_VOLUME: "P3 reason STEP", STEP_FREQUENCY: "P3 reason STEP",
};
const reasonText = (code: string) => REASONS[code] ? t(REASONS[code]) : tFormat("P3 reason other", { code });
const doseText = (d: Dose) => tFormat("P3 dose", { minutes: formatShortDuration(d.weeklyMinutes), runs: d.runs, long: d.long !== null ? formatShortDuration(d.long) : "–" });
const statusText: Record<string, TranslationKey> = { no_change: "P3 status no_change", no_step: "P3 status no_change", locked: "P3 status locked", not_allowed: "P3 status no_change", not_scientific: "P3 status locked" };

type Props = { state: SavedPekiState; scope: SessionScope; saving: boolean; locked: boolean; onConfirm: (requestId: string) => Promise<string | null>; onAccessLost: () => void; onHealthChange?: () => void };

/**
 * Package 3 (integrated, locked): Coach Peki's progression recommendation – extend the long run, raise the weekly volume,
 * change the frequency, maintain or reduce. The server computes the recommendation, the preview and the next plan; the
 * browser names only the kind and confirms (or rejects) with the request id. Nothing is shown while Package 3 is locked
 * (production: no approvals, Scientific off). Not a medical or scientific approval: neutral texts only.
 */
export function PekiProgressionCard({ state, scope, saving, locked, onConfirm, onAccessLost, onHealthChange }: Props) {
  const [view, setView] = useState<Package3View | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  // The server offers more load or faster paces only with a current check-in (sent with the overview and the preview).
  const [checkIn, setCheckIn] = useState<CheckIn>(emptyCheckIn);
  const ticket = usePreviewTicket();
  const readiness = checkInPayload(checkIn);
  const readinessKey = JSON.stringify(readiness ?? null);
  const scientific = Boolean(state.plan.scientific);
  const load = useCallback(async () => {
    const owner = scope;
    if (!scientific) { setView(null); return; }
    try {
      const reply = await requestPackage2Overview(owner, readinessKey === "null" ? undefined : JSON.parse(readinessKey));
      if (isCurrentSessionScope(owner)) setView(parsePackage3Overview(reply));
    } catch { if (isCurrentSessionScope(owner)) setView(null); }
  }, [scope, scientific, readinessKey]);
  useEffect(() => { if (locked) { ticket.invalidate(); setPreview(null); setLoading(false); } }, [locked]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load, state.plan.planId, state.plan.adjustments?.length]);
  if (!scientific || !view) return null;

  async function open(kind: Preview["kind"]) {
    const wanted = ticket.begin();
    setMessage(""); setPreview(null); setLoading(true);
    try {
      const reply = await requestPackage3Preview(scope, kind, readiness);
      const body = reply.body;
      if (readiness) onHealthChange?.();
      if (!wanted()) { if (body.error === "not_enabled") onAccessLost(); return; }
      if (reply.status !== 200) {
        const code = typeof body.error === "string" ? body.error : "";
        if (code === "not_enabled") onAccessLost();
        setMessage(tSafe(scientificErrorText[code] ?? "Could not load the preview. Please try again.")); return;
      }
      const p3 = body.package3 as Record<string, unknown> | undefined;
      if (body.status === "preview" && typeof body.requestId === "string" && p3) {
        setPreview({ requestId: body.requestId, kind, effectiveFrom: String(p3.effectiveFrom ?? ""), weeks: Array.isArray(p3.weeks) ? p3.weeks as Preview["weeks"] : [] });
        return;
      }
      const reasons = Array.isArray(body.reasons) ? (body.reasons as unknown[]).filter((x): x is string => typeof x === "string") : [];
      setMessage([t(statusText[String(body.status)] ?? "P3 status no_change"), ...reasons.slice(0, 3).map(reasonText)].join(" · "));
    } catch { if (wanted()) setMessage(t("Could not load the preview. Please try again.")); }
    finally { if (wanted()) setLoading(false); }
  }
  async function decide(confirm: boolean) {
    if (!preview) return;
    // Closing a preview without confirming changes nothing; "reject" is recorded through its own server preview.
    if (!confirm) { setPreview(null); return; }
    const code = await onConfirm(preview.requestId);
    const kind = preview.kind;
    setPreview(null);
    if (!code) { setMessage(t(kind === "progression" ? "P3 confirmed" : "P3 rejected")); void load(); return; }
    if (code === "not_enabled") onAccessLost();
    setMessage(tSafe(scientificErrorText[code] ?? "Could not load the preview. Please try again."));
  }

  const v = view;
  const changes = v.previewable;
  return <CpCard id="peki-progression" aria-labelledby="peki-progression-title" className="peki-upgrade-card" data-testid="peki-progression">
    <h3 id="peki-progression-title">{t("P3 title")}</h3>
    <p className="cp-muted" data-testid="peki-progression-draft">{t("P3 draft note")}</p>
    <p data-testid="peki-progression-recommendation"><strong>{t(RECOMMENDATION[v.recommendation])}</strong></p>
    <dl className="peki-package2-facts">
      <div><dt>{t("P3 current dose")}</dt><dd data-testid="peki-progression-before">{doseText(v.doseBefore)}</dd></div>
      {changes && <div><dt>{t("P3 proposed dose")}</dt><dd data-testid="peki-progression-after">{doseText(v.doseAfter)}</dd></div>}
      <div><dt>{t("P3 adoption")}</dt><dd data-testid="peki-progression-adoption">{t(v.adoption === "pending" ? "P3 adoption pending" : v.adoption === "adopted" ? "P3 adoption adopted" : "P3 adoption none")}</dd></div>
      {v.corridor && <div><dt>{t("P3 limits")}</dt><dd>{tFormat("P3 limits value", { week: formatShortDuration(v.corridor.ceiling), long: formatShortDuration(v.corridor.longCap) })}{v.rules.long === "distance_protected" ? " · " + t("P3 distance protected") : ""}</dd></div>}
    </dl>
    {(readiness || v.blockers.some((b) => b.startsWith("B-2:SAFETY"))) && <>
      <p className="cp-muted" data-testid="peki-progression-checkin-note">{t("P3 check-in note")}</p>
      <PekiCheckInFields value={checkIn} onChange={(next) => { ticket.invalidate(); setPreview(null); setLoading(false); setCheckIn(next); }} disabled={saving} scope={scope} />
    </>}
    {(v.reasons.length > 0 || v.blockers.length > 0) && <p className="cp-muted" data-testid="peki-progression-reasons">{[...v.reasons].slice(0, 3).map(reasonText).join(" · ")}</p>}
    {!preview && changes && <div className="peki-form-actions">
      <CpButton disabled={loading || saving || locked} onClick={() => void open("progression")} data-testid="peki-progression-open">{t("P3 open preview")}</CpButton>
      <CpButton variant="secondary" disabled={loading || saving || locked} onClick={() => void open("progression_reject")} data-testid="peki-progression-reject-open">{t("P3 reject recommendation")}</CpButton>
    </div>}
    {message && <p role="status" data-testid="peki-progression-message">{message}</p>}
    {preview && <div data-testid="peki-progression-preview">
      <p>{preview.kind === "progression" ? tFormat("P3 preview from", { date: preview.effectiveFrom }) : t("P3 reject preview")}</p>
      {preview.weeks.length > 0 && <details><summary>{t("Weekly time before and after")}</summary>
        <ul>{preview.weeks.slice(0, 30).map((w) => <li key={w.startsOn}>{w.startsOn}: {formatShortDuration(w.beforeMinutes)} → {formatShortDuration(w.afterMinutes)}</li>)}</ul></details>}
      <p className="cp-muted">{t("Nothing changes until you confirm. Past, completed, missed and linked workouts, your feedback and your history are kept.")}</p>
      <div className="peki-form-actions">
        <CpButton disabled={saving || locked} onClick={() => void decide(true)} data-testid="peki-progression-confirm">{preview.kind === "progression" ? t("Confirm update") : t("P3 confirm reject")}</CpButton>
        <CpButton variant="secondary" disabled={saving || locked} onClick={() => void decide(false)} data-testid="peki-progression-cancel">{t("P3 cancel")}</CpButton>
      </div>
    </div>}
    {v.history.length > 0 && <details data-testid="peki-progression-history"><summary>{t("P3 history")}</summary><ul>{v.history.map((h) => <li key={h.id}>{h.createdAt.slice(0, 10)} · {h.kind === "progression_reject" ? t("P3 history rejected") : t("P3 history confirmed")}
      {h.doseBefore && h.doseAfter ? " · " + doseText(h.doseBefore) + " → " + doseText(h.doseAfter) : ""}</li>)}</ul></details>}
  </CpCard>;
}
