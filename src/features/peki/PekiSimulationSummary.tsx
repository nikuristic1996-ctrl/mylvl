import type { SimulationResult, SimulationWeek } from "../../../shared/domain/peki/scientific/simulation.ts";
import { formatLocaleDate, formatLocaleNumber, formatShortDuration, t, tFormat, type TranslationKey } from "../../i18n/i18n";
import { developmentStepText, goalViewText, PekiDevelopmentInfo } from "./PekiPlanFigures";
import { estimatedKm } from "./scientificDisplay";

/** Answer of the server without the plan itself (server.ts, `simulated: true`). Types only: no engine code in the browser. */
export type SimulationView = Omit<Extract<SimulationResult, { ok: true }>, "ok" | "plan">;

const day = (d: string) => formatLocaleDate(d + "T00:00:00Z", { day: "numeric", month: "short" });
const assumption: Record<SimulationView["scenario"], TranslationKey> = {
  optimal: "Simulation assumption optimal", realistic: "Simulation assumption realistic", break: "Simulation assumption break",
};
const heldText = (codes: string[]) => codes.some((c) => c.startsWith("SERVER_REFUSED")) ? t("Simulation held other") : null;
const marks = (w: SimulationWeek) => [w.paused ? t("Simulation mark pause") : null, w.deload ? t("Simulation mark deload") : null, w.taper ? t("Simulation mark taper") : null].filter(Boolean).join(", ");
const figures = (minutes: number, km: number | null) => formatShortDuration(minutes) + (km === null ? "" : " (" + estimatedKm(km) + ")");

/** Compact result of a simulated preparation: key figures, the assumptions and every week with its change and its reason. */
export function PekiSimulationSummary({ view }: { view: SimulationView }) {
  const s = view.summary;
  const rows: Array<[TranslationKey, string]> = [
    ["Simulation weekly volume", tFormat("Simulation from to", { from: formatShortDuration(s.firstWeekMinutes), to: figures(s.highestWeekMinutes, s.highestWeekKm) })],
    ["Simulation long run", s.firstLongMinutes === null || s.longestLongMinutes === null ? t("Simulation no long run") : tFormat("Simulation from to", { from: formatShortDuration(s.firstLongMinutes), to: figures(s.longestLongMinutes, s.longestLongKm) })],
    ["Simulation total", figures(s.totalMinutes, s.totalKm)],
    ["Simulation quality", String(s.qualitySessions)],
    ["Simulation done", tFormat("Simulation done value", { done: s.doneSessions, planned: s.sessions }) + " · " + figures(s.doneMinutes, s.doneKm)],
    ["Simulation goal start", goalViewText(s.goalStart)],
    ["Simulation goal end", goalViewText(s.goalEnd)],
  ];
  return <div className="peki-simulation" data-testid="peki-simulation" data-scenario={view.scenario}>
    <p className="cp-muted">{t(assumption[view.scenario])}{view.pause ? " " + tFormat("Simulation pause dates", { from: day(view.pause.from), to: day(view.pause.to) }) : ""}</p>
    <dl>{rows.map(([key, value]) => <div key={key}><dt>{t(key)}</dt><dd>{value}</dd></div>)}</dl>
    <PekiDevelopmentInfo ability={s.ability} goal={s.goalStart} pacing={s.pacing} />
    <details><summary>{t("Simulation course")}</summary>
      <ol data-testid="peki-simulation-weeks">{view.weeks.map((w) => {
        const mark = marks(w), held = heldText(w.held);
        return <li key={w.from}><b>{day(w.from)}</b>{mark ? " (" + mark + ")" : ""}: {tFormat("Simulation week", { planned: figures(w.minutes, w.km), done: figures(w.doneMinutes, w.doneKm) })}
          {w.longMinutes > 0 ? " · " + tFormat("Plan figures long run", { value: figures(w.longMinutes, w.longKm) }) : ""}
          {w.qualityMinutes > 0 ? " · " + tFormat("Simulation week quality", { minutes: formatLocaleNumber(Math.round(w.qualityMinutes)) }) : ""}
          {w.steps.length > 0 && <ul>{w.steps.map((step, i) => <li key={i}>{developmentStepText(step.decision, step.reasons)}</li>)}</ul>}
          {held && <small className="cp-muted"> {held}</small>}</li>;
      })}</ol></details>
    <p className="cp-muted">{t("Simulation weeks note")}</p>
  </div>;
}
