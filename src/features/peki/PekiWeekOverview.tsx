import { formatLocaleDate, formatLocaleNumber, formatShortDuration, getActiveLocale, tFormat } from "../../i18n/i18n";
import { localizePekiWorkoutText } from "../../i18n/pekiCopy";
import { tt } from "../../i18n/pekiTrainingCopy";
import { formatKm } from "./pekiDisplay";
import { estimatedKm } from "./scientificDisplay";
import { runFigures } from "./PekiWorkoutStructure";
import type { WeekOverview, WeekUnit } from "./weekOverview";
import "./pekiTraining.css";

const day = (date: string) => formatLocaleDate(date + "T00:00:00Z", { weekday: "short", timeZone: "UTC" });
const title = (text: string) => localizePekiWorkoutText(text, getActiveLocale() === "de-CH" ? "de" : "en");
const unitText = (u: WeekUnit) => [`${day(u.date)}: ${title(u.title)}`, u.minutes ? formatShortDuration(u.minutes) : "", u.km ? u.km.estimated ? estimatedKm(u.km.value) : formatKm(u.km.value) : ""].filter(Boolean).join(" · ");

/** Recovery week, taper and race day of a week, as far as the plan stores them. */
export function PekiWeekTags({ week }: { week: WeekOverview }) {
  const tags = [week.recovery ? { key: "recovery", text: tt("recoveryWeek"), note: tt("recoveryWeekNote") } : null, week.taper ? { key: "taper", text: tt("taperWeek"), note: tt("taperWeekNote") } : null,
    week.raceDate ? { key: "race", text: tt("raceDayOn", { date: formatLocaleDate(week.raceDate + "T00:00:00Z", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) }), note: "" } : null].filter((x) => x !== null);
  if (!tags.length) return null;
  return <ul className="peki-week-tags" data-testid="peki-week-tags" aria-label={tt("weekKind")}>{tags.map((x) => <li key={x.key} className={"is-" + x.key}><b>{x.text}</b>{x.note ? <span> {x.note}</span> : null}</li>)}</ul>;
}

/**
 * Figures of a week, each named for what it is: planned (target of the plan), estimated (≈) and run (recorded runs linked
 * to a session). `preview`: a plan that is only shown has no results, so nothing about completed training appears.
 */
export function PekiWeekOverview({ week, preview = false }: { week: WeekOverview; preview?: boolean }) {
  const plannedKm = week.km && !week.km.estimated ? formatKm(week.km.value) : null;
  const estimated = week.km?.estimated ? week.km.max ? tFormat("≈ {min}–{max} km", { min: week.km.value.toFixed(1), max: week.km.max.toFixed(1) }) : estimatedKm(week.km.value) + (week.km.rough ? ` (${tt("distanceRough")})` : "") : null;
  const planned = [week.units === 1 ? tt("unit") : tt("units", { count: week.units }), week.minutes !== null ? formatShortDuration(week.minutes) : "", plannedKm].filter(Boolean).join(" · ");
  if (!week.units) return <PekiWeekTags week={week} />;
  // A week that holds only the race has no training figures to estimate.
  const training = week.units > (week.raceDate ? 1 : 0);
  return <div className="peki-week-overview" data-testid="peki-week-overview">
    <PekiWeekTags week={week} />
    <dl>
      <div data-kind="planned"><dt>{tt("planned")}</dt><dd>{planned}</dd></div>
      {plannedKm || !training ? null : <div data-kind="estimated"><dt>{tt("estimated")}</dt><dd>{estimated ?? (week.minutes === null ? "—" : tt("weekNoDistance"))}</dd></div>}
      {preview ? null : <>
        <div data-kind="done"><dt>{tt("done")}</dt><dd>{[tt("doneOf", { done: week.completed, planned: week.units }), week.missed ? tt("missed", { count: week.missed }) : ""].filter(Boolean).join(" · ")}</dd></div>
        <div data-kind="run"><dt>{tt("run")}</dt><dd>{[week.actual ? runFigures(week.actual.minutes, week.actual.km) : tt("weekNoActual"), week.unlinked ? tt("weekUnlinked", { count: week.unlinked }) : ""].filter(Boolean).join(" · ")}</dd></div>
      </>}
      {training ? <><div data-kind="long" className="is-wide"><dt>{tt("longRun")}</dt><dd>{week.long ? unitText(week.long) : tt("none")}</dd></div>
      <div data-kind="quality" className="is-wide"><dt>{tt("quality")}</dt><dd>{week.quality.length ? week.quality.map((u) => <span key={u.id}>{unitText(u)}</span>) : week.intensive ? null : tt("none")}
        {week.intensive ? <small>{tt("intensive", { minutes: formatLocaleNumber(Math.round(week.intensive.minutes)), percent: Math.round(week.intensive.share * 100) })}</small> : null}</dd></div></> : null}
    </dl>
  </div>;
}
