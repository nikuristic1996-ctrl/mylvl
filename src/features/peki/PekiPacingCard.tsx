import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CpButton, CpCard } from "../../components/cp/ui";
import type { PekiPerformanceResult } from "../../../shared/domain/peki/pekiEngine.ts";
import type { SavedPekiState } from "../../../shared/domain/peki/pekiState.ts";
import { isCurrentSessionScope, type SessionScope } from "../../state/sessionScope.ts";
import { checkInPayload, emptyCheckIn, PekiCheckInFields, usePreviewTicket, type CheckIn } from "./PekiCheckInFields";
import { formatLocaleDate, formatShortDuration, t, tFormat, tSafe, type TranslationKey } from "../../i18n/i18n";
import { FORECAST_DISTANCES, formatDurationSeconds, parseRaceTime } from "./pekiDisplay";
import { paceBandText } from "./scientificDisplay";
import { parsePackage4Overview, parsePackage4Paces, requestPackage2Overview, requestPackage4Preview, scientificErrorText, type Package4Paces, type Package4View } from "./scientificServer";

type Preview = { requestId: string; kind: "pace_update" | "pace_reject"; decision: Package4View["decision"]; effectiveFrom: string; reasons: string[]; before: Package4Paces | null; after: Package4Paces | null; changedUnits: number };
const DECISION: Record<Package4View["decision"], TranslationKey> = {
  start: "P4 rec start", record: "P4 rec record", refresh: "P4 rec refresh", faster: "P4 rec faster", slower: "P4 rec slower", suspend: "P4 rec suspend", race_specific: "P4 rec race_specific", maintain: "P4 rec maintain",
};
/** Reason codes → neutral user text; other codes are planning details and are not shown. */
const REASONS: Record<string, TranslationKey> = {
  REFERENCE_FOUND: "P4 reason REFERENCE_FOUND", OWN_ENTRY: "P4 reason OWN_ENTRY", EASY_RUNS_FAST: "P4 reason EASY_RUNS_FAST", REFERENCE_OUTDATED: "P4 reason REFERENCE_OUTDATED", OUTDATED: "P4 reason OUTDATED",
  NO_REFERENCE: "P4 reason NO_REFERENCE", AFTER_INTERRUPTION: "P4 reason AFTER_INTERRUPTION", BEFORE_INTERRUPTION: "P4 reason AFTER_INTERRUPTION", CONTRADICTORY: "P4 reason CONTRADICTORY", BETTER_RESULT: "P4 reason BETTER_RESULT",
  STEP_LIMITED: "P4 reason STEP_LIMITED", SINGLE_WORSE_RESULT: "P4 reason SINGLE_WORSE_RESULT", WORSE_RESULTS: "P4 reason WORSE_RESULTS", WORSE_RESULT_NEWER: "P4 reason WORSE_RESULTS",
  CONFIRMED_BY_RESULT: "P4 reason CONFIRMED_BY_RESULT", SPECIFIC_READY: "P4 reason SPECIFIC_READY", TEST_NOT_RECORDED: "P4 reason TEST_NOT_RECORDED", KIND_UNKNOWN: "P4 reason NO_REFERENCE",
  CHECK_IN_NEEDED: "P4 reason CHECK_IN_NEEDED", LOAD_SIGNAL: "P4 reason LOAD_FIRST", LOAD_STEP_RECENT: "P4 reason LOAD_FIRST", BASIS_REVIEW_FIRST: "P4 reason LOAD_FIRST", NEGATIVE_FEEDBACK: "P4 reason NEGATIVE_FEEDBACK",
  PROTECTED_WEEK: "P4 reason PROTECTED_WEEK", FASTER_STEP_RECENT: "P4 reason FASTER_STEP_RECENT", REJECTED_THIS_WEEK: "P4 reason REJECTED_THIS_WEEK", DECLINED_BY_RUNNER: "P4 reason DECLINED_BY_RUNNER", APPROACHING_REFERENCE: "P4 reason APPROACHING_REFERENCE",
  BASE_FIRST: "P4 reason BASE_FIRST", BUILD_UP_FIRST: "P4 reason BASE_FIRST", ENDURANCE_FIRST: "P4 reason BASE_FIRST", UP_TO_DATE: "P4 reason UP_TO_DATE",
};
export const pacingReasons = (codes: string[]) => [...new Set(codes.filter((c) => REASONS[c]).map((c) => t(REASONS[c])))].slice(0, 4);
const ZONES: [keyof Package4Paces["zones"], TranslationKey][] = [["recovery", "P4 zone recovery"], ["easy", "P4 zone easy"], ["long", "P4 zone long"], ["steady", "P4 zone steady"], ["tempo", "P4 zone tempo"], ["threshold", "P4 zone threshold"], ["interval", "P4 zone interval"]];
const CLASS: Record<Package4Paces["reference"]["class"], TranslationKey> = { documented_race: "P4 class documented_race", documented_test: "P4 class documented_test", self_reported_race: "P4 class self_reported_race" };
const GOAL: Record<string, TranslationKey> = { plausible: "P4 goal plausible", ambitious: "P4 goal ambitious", not_assessable: "P4 goal not_assessable" };
const distanceLabel = (km: number) => km === 21.0975 ? t("Half marathon") : km === 42.195 ? t("Marathon") : km === 10 ? t("10 km") : km === 5 ? t("5 km") : km + " km";
const dateText = (date: string) => formatLocaleDate(date + "T12:00:00Z", { day: "numeric", month: "short", year: "numeric" });

/** The pace ranges with their basis; without a suitable performance no numbers, only effort. */
export function PekiPaceTable({ paces, before, today }: { paces: Package4Paces | null; before?: Package4Paces | null; today: string }) {
  if (!paces || paces.validUntil < today) return <p data-testid="peki-pacing-effort">{t("P4 by effort")}</p>;
  const old = before && before.validUntil >= today ? before : null;
  const row = (key: string, label: string, now?: { min: number; max: number }, was?: { min: number; max: number }) => now
    ? <div key={key}><dt>{label}</dt><dd>{was && (was.min !== now.min || was.max !== now.max) ? paceBandText(was) + " → " : ""}{paceBandText(now)}</dd></div> : null;
  const r = paces.reference;
  return <>
    <dl className="peki-pace-list" data-testid="peki-pacing-zones">
      {ZONES.map(([k, label]) => row(k, t(label), paces.zones[k], old?.zones[k]))}
      {row("race", t("P4 zone race"), paces.race, old?.race)}
    </dl>
    <p className="cp-muted" data-testid="peki-pacing-basis">{tFormat("P4 basis", { distance: distanceLabel(r.distanceKm), time: formatDurationSeconds(r.timeMinutes * 60), date: dateText(r.date), kind: t(CLASS[r.class]) })} {tFormat("P4 valid until", { date: dateText(paces.validUntil) })}</p>
  </>;
}

type Props = { state: SavedPekiState; scope: SessionScope; saving: boolean; locked: boolean; today: string; onConfirm: (requestId: string) => Promise<string | null>; onAccessLost: () => void; onHealthChange?: () => void };

/**
 * Package 4 (integrated, locked): Coach Peki's training paces. The server rates the performances, computes the ranges and
 * the next plan; the browser sends only the kind and – if the user enters one – a new result, and confirms with the request
 * id. Nothing is shown while Package 4 is locked (production). No finish time is promised.
 */
export function PekiPacingCard({ state, scope, saving, locked, today, onConfirm, onAccessLost, onHealthChange }: Props) {
  const [view, setView] = useState<Package4View | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  // The server offers faster paces only with a current check-in (sent with the overview and the preview).
  const [checkIn, setCheckIn] = useState<CheckIn>(emptyCheckIn);
  const ticket = usePreviewTicket();
  const readiness = checkInPayload(checkIn);
  const readinessKey = JSON.stringify(readiness ?? null);
  const [distanceKm, setDistanceKm] = useState<number>(5);
  const [time, setTime] = useState("");
  const [date, setDate] = useState("");
  const [kind, setKind] = useState<PekiPerformanceResult["kind"]>("race_best");
  const scientific = Boolean(state.plan.scientific);
  const load = useCallback(async () => {
    const owner = scope;
    if (!scientific) { setView(null); return; }
    try {
      const reply = await requestPackage2Overview(owner, readinessKey === "null" ? undefined : JSON.parse(readinessKey));
      if (isCurrentSessionScope(owner)) setView(parsePackage4Overview(reply));
    } catch { if (isCurrentSessionScope(owner)) setView(null); }
  }, [scope, scientific, readinessKey]);
  useEffect(() => { if (locked) { ticket.invalidate(); setPreview(null); setLoading(false); } }, [locked]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load, state.plan.planId, state.plan.adjustments?.length]);
  if (!scientific || !view) return null;

  async function open(previewKind: Preview["kind"], performance?: Record<string, unknown>) {
    const wanted = ticket.begin();
    setMessage(""); setPreview(null); setLoading(true);
    try {
      const reply = await requestPackage4Preview(scope, previewKind, performance, readiness);
      const body = reply.body;
      if (readiness) onHealthChange?.();
      if (!wanted()) { if (body.error === "not_enabled") onAccessLost(); return; }
      if (reply.status !== 200) {
        const code = typeof body.error === "string" ? body.error : "";
        if (code === "not_enabled") onAccessLost();
        setMessage(code === "invalid_performance" ? t("P4 invalid result") : tSafe(scientificErrorText[code] ?? "Could not load the preview. Please try again.")); return;
      }
      const list = (v: unknown) => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
      const p4 = body.package4 as Record<string, unknown> | undefined;
      if (body.status === "preview" && typeof body.requestId === "string" && p4 && String(p4.decision) in DECISION) {
        setPreview({ requestId: body.requestId, kind: previewKind, decision: p4.decision as Preview["decision"], effectiveFrom: String(p4.effectiveFrom ?? ""), reasons: list(p4.reasons),
          before: parsePackage4Paces(p4.before), after: parsePackage4Paces(p4.after), changedUnits: typeof p4.changedUnits === "number" ? p4.changedUnits : 0 });
        return;
      }
      setMessage([t(body.status === "locked" ? "P3 status locked" : "P4 no change"), ...pacingReasons(list(body.reasons))].join(" "));
    } catch { if (wanted()) setMessage(t("Could not load the preview. Please try again.")); }
    finally { if (wanted()) setLoading(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    const timeMinutes = parseRaceTime(time);
    if (!timeMinutes || !date || date > today) { setMessage(t("P4 invalid result")); return; }
    await open("pace_update", { distanceKm, timeMinutes, date, kind, source: "self_reported" });
  }
  async function confirm() {
    if (!preview) return;
    const code = await onConfirm(preview.requestId), rejected = preview.kind === "pace_reject";
    setPreview(null);
    if (!code) { setTime(""); setDate(""); setMessage(t(rejected ? "P4 rejected" : "P4 confirmed")); void load(); return; }
    if (code === "not_enabled") onAccessLost();
    setMessage(tSafe(scientificErrorText[code] ?? "Could not load the preview. Please try again."));
  }

  const v = view, reasons = pacingReasons(v.reasons), g = v.goal;
  return <CpCard id="peki-pacing" aria-labelledby="peki-pacing-title" className="peki-upgrade-card" data-testid="peki-pacing">
    <h3 id="peki-pacing-title">{t("P4 title")}</h3>
    <p className="cp-muted" data-testid="peki-pacing-draft">{t("P4 draft note")}</p>
    <p data-testid="peki-pacing-recommendation"><strong>{t(DECISION[v.decision])}</strong></p>
    {reasons.length > 0 && <p className="cp-muted" data-testid="peki-pacing-reasons">{reasons.join(" ")}</p>}
    {(readiness || v.reasons.includes("CHECK_IN_NEEDED")) && <PekiCheckInFields value={checkIn} onChange={(next) => { ticket.invalidate(); setPreview(null); setLoading(false); setCheckIn(next); }} disabled={saving} scope={scope} />}
    <PekiPaceTable paces={v.current} today={today} />
    {g && GOAL[g.category] && <p data-testid="peki-pacing-goal">{[g.goalTimeMinutes ? tFormat("P4 goal time", { time: formatDurationSeconds(g.goalTimeMinutes * 60) }) : "", g.estimateMinutes ? tFormat("P4 goal estimate", { time: formatDurationSeconds(g.estimateMinutes * 60) }) : "", t(GOAL[g.category])].filter(Boolean).join(" ")}</p>}
    {v.intensity && <p className="cp-muted" data-testid="peki-pacing-intensity">{tFormat("P4 intensity", { total: formatShortDuration(v.intensity.totalMinutes), demanding: v.intensity.demandingMinutes })}</p>}
    {!preview && v.previewable && <div className="peki-form-actions">
      <CpButton disabled={loading || saving || locked} onClick={() => void open("pace_update")} data-testid="peki-pacing-open">{t("P4 open preview")}</CpButton>
      <CpButton variant="secondary" disabled={loading || saving || locked} onClick={() => void open("pace_reject")} data-testid="peki-pacing-reject-open">{t("P3 reject recommendation")}</CpButton>
    </div>}
    {message && <p role="status" data-testid="peki-pacing-message">{message}</p>}
    {preview && <div data-testid="peki-pacing-preview">
      <p><strong>{preview.kind === "pace_reject" ? t("P4 reject preview") : t(DECISION[preview.decision])}</strong></p>
      {preview.kind === "pace_update" && <>
        <p className="cp-muted">{pacingReasons(preview.reasons).join(" ")}</p>
        {preview.decision !== "record" && <PekiPaceTable paces={preview.after} before={preview.before} today={today} />}
        <p data-testid="peki-pacing-effect">{preview.decision === "record" ? t("P4 effect record") : tFormat(preview.decision === "race_specific" ? "P4 effect specific" : "P4 effect paces", { count: preview.changedUnits, date: dateText(preview.effectiveFrom) })}</p>
      </>}
      <p className="cp-muted">{t("Nothing changes until you confirm. Past, completed, missed and linked workouts, your feedback and your history are kept.")}</p>
      <div className="peki-form-actions">
        <CpButton disabled={saving || locked} onClick={() => void confirm()} data-testid="peki-pacing-confirm">{t(preview.kind === "pace_reject" ? "P3 confirm reject" : "Confirm update")}</CpButton>
        <CpButton variant="secondary" disabled={saving || locked} onClick={() => setPreview(null)} data-testid="peki-pacing-cancel">{t("P3 cancel")}</CpButton>
      </div>
    </div>}
    <details className="peki-benchmark-form"><summary>{t("P4 add result")}</summary>
      <form onSubmit={(event) => void submit(event)}>
        <div className="peki-benchmark-fields">
          <label>{t("Distance")}<select value={distanceKm} onChange={(e) => setDistanceKm(Number(e.target.value))}>{FORECAST_DISTANCES.map((km) => <option key={km} value={km}>{distanceLabel(km)}</option>)}</select></label>
          <label>{t("Time (h:mm:ss)")}<input required placeholder={t("e.g. 27:30")} value={time} onChange={(e) => setTime(e.target.value)} /></label>
          <label>{t("Date")}<input required type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label>{t("Type")}<select value={kind} onChange={(e) => setKind(e.target.value as PekiPerformanceResult["kind"])}><option value="race_best">{t("P4 type race")}</option><option value="training_test">{t("Training test")}</option></select></label>
        </div>
        <small className="peki-muted">{t("P4 add result note")}</small>
        <CpButton type="submit" variant="secondary" disabled={loading || saving || locked} data-testid="peki-pacing-check">{t("P4 check result")}</CpButton>
      </form>
    </details>
    {v.history.length > 0 && <details data-testid="peki-pacing-history"><summary>{t("P4 history")}</summary><ul>{v.history.map((h) => <li key={h.id}>{dateText(h.createdAt.slice(0, 10))} · {h.kind === "pace_reject" ? t("P4 rejected") : h.decision && h.decision in DECISION ? t(DECISION[h.decision as Package4View["decision"]]) : t("P4 confirmed")}</li>)}</ul></details>}
  </CpCard>;
}
