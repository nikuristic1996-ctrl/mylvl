import type { SimulationGoal, SimulationResult, SimulationStep, SimulationWeek } from "../../../shared/domain/peki/scientific/simulation.ts";
import { formatLocaleDate, formatShortDuration, t, tFormat, type TranslationKey } from "../../i18n/i18n";

/** Answer of the server without the plan itself (server.ts, `simulated: true`). Types only: no engine code in the browser. */
export type SimulationView = Omit<Extract<SimulationResult, { ok: true }>, "ok" | "plan">;

const day = (d: string) => formatLocaleDate(d + "T00:00:00Z", { day: "numeric", month: "short" });
const assumption: Record<SimulationView["scenario"], TranslationKey> = {
  optimal: "Simulation assumption optimal", realistic: "Simulation assumption realistic", break: "Simulation assumption break",
};
const goalReason: Partial<Record<NonNullable<NonNullable<SimulationGoal["time"]>["reason"]>, TranslationKey>> = {
  NO_REFERENCE: "P1 reason NO_REFERENCE", NOT_A_RACE_RESULT: "P1 reason NOT_A_RACE_RESULT", REFERENCE_TOO_OLD: "P1 reason REFERENCE_TOO_OLD",
  REFERENCE_TOO_SHORT: "P1 reason REFERENCE_TOO_SHORT", NO_HM_REFERENCE: "P1 reason NO_HM_REFERENCE", NO_DOCUMENTED_HISTORY: "P1 reason NO_DOCUMENTED_HISTORY",
  NO_DOCUMENTED_VOLUME: "P1 reason NO_DOCUMENTED_VOLUME", CAPACITY_NOT_SUFFICIENT: "P1 reason CAPACITY_NOT_SUFFICIENT", UNSUPPORTED_DISTANCE: "P1 reason UNSUPPORTED_DISTANCE",
};
function goalText({ capacity, time }: SimulationGoal): string {
  const base = capacity === null || capacity === "not_assessed" ? null : t(capacity === "not_yet_sufficient" ? "Simulation capacity not yet" : capacity === "future_possible" ? "Simulation capacity future" : "Simulation capacity sufficient");
  const goal = !time || time.category === "not_given" ? null : time.category === "not_assessable"
    ? t("Simulation goal time") + " " + t("P1 goal not assessable") + (time.reason && goalReason[time.reason] ? " – " + t(goalReason[time.reason]!) : "")
    : t("Simulation goal time") + " " + t(time.category === "ambitious" ? "P1 goal ambitious" : "P1 goal plausible") + (time.estimateMinutes ? " (≈ " + formatShortDuration(time.estimateMinutes) + ")" : "");
  return [base, goal].filter(Boolean).join(" · ") || t("P1 goal not assessable");
}
function stepText(step: SimulationStep): string {
  const { from, to } = step, change = (key: TranslationKey, a?: number, b?: number) => a === undefined || b === undefined || a === b ? null : tFormat(key, { from: a, to: b });
  if (step.kind === "progression") return (step.decision === "develop_long" ? change("Simulation step long", from?.long, to?.long)
    : step.decision === "change_frequency" ? change("Simulation step runs", from?.runs, to?.runs) : change("Simulation step week", from?.week, to?.week)) ?? t("Simulation step other");
  if (step.kind === "basis") return change("Simulation step week", from?.week, to?.week) ?? t("Simulation step basis");
  if (step.kind === "pace") return t(step.decision === "suspend" ? "Simulation step effort" : step.decision === "race_specific" ? "Simulation step specific" : "Simulation step pace");
  return t("Simulation step units");
}
function heldText(codes: string[]): string | null {
  if (!codes.length) return null;
  const has = (...wanted: string[]) => codes.some((c) => wanted.some((w) => c.includes(w)));
  return t(has("REBUILD_RUNNING") ? "Simulation held rebuild" : has("PROTECTED_WEEK") ? "Simulation held protected" : has("TOLERATED_WEEKS") ? "Simulation held tolerated"
    : has("NO_AXIS_AVAILABLE") ? "Simulation held limits" : "Simulation held other");
}
const marks = (w: SimulationWeek) => [w.paused ? t("Simulation mark pause") : null, w.deload ? t("Simulation mark deload") : null, w.taper ? t("Simulation mark taper") : null].filter(Boolean).join(", ");

/** Compact result of a simulated preparation: key figures, the assumptions and every week with its change and its reason. */
export function PekiSimulationSummary({ view }: { view: SimulationView }) {
  const s = view.summary;
  const rows: Array<[TranslationKey, string]> = [
    ["Simulation weekly volume", tFormat("Simulation from to", { from: s.firstWeekMinutes, to: s.highestWeekMinutes })],
    ["Simulation long run", s.firstLongMinutes === null || s.longestLongMinutes === null ? t("Simulation no long run") : tFormat("Simulation from to", { from: s.firstLongMinutes, to: s.longestLongMinutes })],
    ["Simulation steps", String(s.progressionSteps)],
    ["Simulation quality", String(s.qualitySessions)],
    ["Simulation done", tFormat("Simulation done value", { done: s.doneSessions, planned: s.sessions })],
    ["Simulation goal start", goalText(s.goalStart)],
    ["Simulation goal end", goalText(s.goalEnd)],
  ];
  return <div className="peki-simulation" data-testid="peki-simulation" data-scenario={view.scenario}>
    <p className="cp-muted">{t(assumption[view.scenario])}{view.pause ? " " + tFormat("Simulation pause dates", { from: day(view.pause.from), to: day(view.pause.to) }) : ""}</p>
    <dl>{rows.map(([key, value]) => <div key={key}><dt>{t(key)}</dt><dd>{value}</dd></div>)}</dl>
    <details><summary>{t("Simulation course")}</summary>
      <ol data-testid="peki-simulation-weeks">{view.weeks.map((w) => {
        const mark = marks(w), held = heldText(w.held);
        return <li key={w.from}><b>{day(w.from)}</b>{mark ? " (" + mark + ")" : ""}: {tFormat("Simulation week", { minutes: w.minutes, km: w.km, done: w.doneMinutes })}
          {w.longMinutes > 0 ? " · " + tFormat("Simulation week long", { minutes: w.longMinutes, km: w.longKm }) : ""}
          {w.steps.length > 0 && <ul>{w.steps.map((step, i) => <li key={i}>{stepText(step)}</li>)}</ul>}
          {held && <small className="cp-muted"> {held}</small>}</li>;
      })}</ol></details>
    <p className="cp-muted">{t("Simulation weeks note")}</p>
  </div>;
}
