import type { PekiPlan, TrainingWeek } from "../../../shared/domain/peki/pekiEngine.ts";
import type { Ability, DevelopmentState, GoalView } from "../../../shared/domain/peki/scientific/development.ts";
import { planEstimate, type DatedPaces, type PlanEstimate, type TrainingPacing, type WeekEstimate } from "../../../shared/domain/peki/scientific/trainingPace.ts";
import { formatLocaleDate, formatLocaleNumber, formatShortDuration, t, tFormat, type TranslationKey } from "../../i18n/i18n";
import { formatDurationSeconds } from "./pekiDisplay";
import { estimatedKm, paceBandText } from "./scientificDisplay";

const day = (d: string) => formatLocaleDate(d + "T00:00:00Z", { day: "numeric", month: "short", year: "numeric" });
const timeAndKm = (minutes: number, km: number) => formatShortDuration(minutes) + " (" + estimatedKm(km) + ")";
const percent = (share: number) => Math.round(share * 100);
/** Time of a whole race or a long total: "4 h 15 min". */
const span = (from: number, to: number) => formatShortDuration(from) + " – " + formatShortDuration(to);

/** One line per week: units, time, distance, long run and share of faster running. */
export function weekFiguresText(week: WeekEstimate): string {
  if (!week.units) return t("Plan figures no units");
  return [tFormat("Plan figures units", { count: week.units }), formatShortDuration(week.minutes), estimatedKm(week.km),
    week.longMinutes ? tFormat("Plan figures long run", { value: timeAndKm(week.longMinutes, week.longKm) }) : null,
    week.workMinutes ? tFormat("Plan figures intensive", { percent: percent(week.workShare), minutes: formatLocaleNumber(Math.round(week.workMinutes)) }) : null].filter(Boolean).join(" · ");
}

/** Time and distance of the whole plan and how both develop. The race itself is not part of any sum. */
export function PekiPlanTotals({ plan, estimate: whole, pause, dated }: { plan: PekiPlan; estimate: PlanEstimate; pause?: { from: string; to: string }; dated?: DatedPaces }) {
  // Weeks of a simulated break are shown in the list but count in no sum.
  const estimate = pause ? planEstimate({ ...plan, weeks: plan.weeks.filter((w) => w.startsOn < pause.from || w.startsOn > pause.to) }, dated) ?? whole : whole;
  const total = estimate.total(), first = total.first, race = plan.profile.eventDate;
  if (!first || !total.peakWeek) return null;
  const rows: Array<[TranslationKey, string]> = [
    ["Plan figures total", [tFormat("Plan figures units", { count: total.units }), timeAndKm(total.minutes, total.km)].join(" · ")],
    ["Plan figures peak week", timeAndKm(total.peakWeek.minutes, total.peakWeek.km) + " · " + tFormat("Plan figures week from", { date: day(total.peakWeek.startsOn) })],
    ...(total.longest ? [["Plan figures longest", timeAndKm(total.longest.minutes, total.longest.km) + " · " + day(total.longest.date)] as [TranslationKey, string]] : []),
    ["Plan figures development", tFormat("Plan figures development value", { fromMinutes: formatShortDuration(first.minutes), fromKm: estimatedKm(first.km), toMinutes: formatShortDuration(total.peakWeek.minutes), toKm: estimatedKm(total.peakWeek.km) })],
    ...(total.workPeak ? [["Plan figures quality", tFormat("Plan figures quality value", { from: Math.round(total.workFirst), to: Math.round(total.workPeak) })] as [TranslationKey, string]] : []),
  ];
  return <div className="peki-figures" data-testid="peki-plan-totals">
    <dl>{rows.map(([key, value]) => <div key={key}><dt>{t(key)}</dt><dd>{value}</dd></div>)}</dl>
    <p className="cp-muted">{t(estimate.rough ? "Plan figures note rough" : "Plan figures note")} {tFormat("Plan figures note race", { date: day(race) })}{pause ? " " + t("Plan figures note pause") : ""}</p>
  </div>;
}

/** Weeks of a displayed plan with their figures. */
export const weekEstimateOf = (estimate: PlanEstimate | null, week: Pick<TrainingWeek, "workouts">) => estimate ? weekFiguresText(estimate.week(week)) : null;

const categoryKey: Record<Ability["category"], TranslationKey> = { I: "Development category I", E: "Development category E", X: "Development category X" };
const evidenceKey: Record<Ability["evidence"], TranslationKey> = { recorded: "Development evidence recorded", history: "Development evidence history", self_reported: "Development evidence self_reported", none: "Development evidence none" };
const realismKey: Record<GoalView["realism"], TranslationKey> = {
  realistic: "Development goal realistic", ambitious: "Development goal ambitious", very_ambitious: "Development goal very_ambitious", not_realistic_now: "Development goal not_realistic_now",
  not_assessable: "Development goal not_assessable", no_goal: "Development goal no_goal",
};
const baseKey: Record<GoalView["baseNow"], TranslationKey> = { solid: "Development base solid", building: "Development base building", thin: "Development base thin", not_recorded: "Development base not_recorded" };
const confidenceKey: Record<TrainingPacing["confidence"], TranslationKey> = {
  current: "Development pace current", older: "Development pace older", historic: "Development pace historic", estimated: "Development pace estimated", rough: "Development pace rough",
};
const noteKey: Record<Ability["notes"][number], TranslationKey> = {
  LONGEST_ABOVE_WEEK: "Development note LONGEST_ABOVE_WEEK", EXPERIENCE_VS_VOLUME: "Development note EXPERIENCE_VS_VOLUME", RESULT_VS_LONGEST: "Development note RESULT_VS_LONGEST", CONSISTENCY_VS_VOLUME: "Development note CONSISTENCY_VS_VOLUME",
  YEARS_VS_RACES: "Development note YEARS_VS_RACES", RESULT_IMPLAUSIBLE: "Development note RESULT_IMPLAUSIBLE", SELF_ABOVE_RECORDS: "Development note SELF_ABOVE_RECORDS",
};
export function goalViewText(goal: GoalView): string {
  const time = goal.goalMinutes ? formatDurationSeconds(goal.goalMinutes * 60) + ": " : "";
  return time + t(realismKey[goal.realism]) + (goal.estimate ? " · " + tFormat("Development estimate", { range: span(goal.estimate.from, goal.estimate.to) }) : "");
}
const km = (value: number) => formatLocaleNumber(value, { maximumFractionDigits: 1 });

/** What the plan is based on: recorded ability, own statements, present load, pace basis and goal stay separate. */
export function PekiDevelopmentInfo({ ability, goal, pacing }: { ability: Ability; goal: GoalView; pacing: Pick<TrainingPacing, "confidence" | "testSuggested" | "race" | "source"> & { reference?: TrainingPacing["reference"] } }) {
  const E = ability.endurance, ref = pacing.reference;
  const rows: Array<[TranslationKey, string]> = [
    ["Development category", t(categoryKey[ability.category]) + " – " + t(evidenceKey[ability.evidence])],
    ["Development endurance", E.runs ? tFormat("Development endurance value", { runs: E.runs, minutes: formatShortDuration(E.longestMinutes), km: km(E.longestKm), over120: E.over120, over20: E.over20km }) : t("Development endurance none")],
    ...(ability.stated ? [["Development stated", tFormat("Development stated value", { week: km(ability.stated.weekKm), long: km(ability.stated.longestKm) })] as [TranslationKey, string]] : []),
    ["Development load", tFormat("Development load value", { week: formatShortDuration(ability.load.weekMinutes), long: formatShortDuration(ability.load.longMinutes) })],
    ...(ability.proven?.week && ability.proven.long ? [["Development proven", tFormat("Development load value", { week: formatShortDuration(ability.proven.week), long: formatShortDuration(ability.proven.long) }) + " – " + t(ability.proven.confirmed ? "Development proven confirmed" : "Development proven repeated")] as [TranslationKey, string]] : []),
    ["Development pace", (ref ? km(ref.distanceKm) + " km, " + formatDurationSeconds(ref.timeMinutes * 60) + ", " + day(ref.date) + " – " : "") + t(confidenceKey[pacing.confidence])],
    ...(pacing.confidence === "rough" ? [] : [["Development race pace", paceBandText(pacing.race.band) + " – " + t(pacing.race.from === "goal" ? "Development race pace goal" : "Development race pace estimate")] as [TranslationKey, string]]),
    ["Development goal", goalViewText(goal)],
    ...(goal.expected ? [["Development expected", span(goal.expected.from, goal.expected.to)] as [TranslationKey, string]] : []),
    ["Development base", tFormat("Development base value", { now: t(baseKey[goal.baseNow]), planned: t(baseKey[goal.basePlanned]) })],
  ];
  return <details className="peki-explain" data-testid="peki-development-info"><summary>{t("Development basis title")}</summary>
    <div className="peki-figures"><dl>{rows.map(([key, value]) => <div key={key}><dt>{t(key)}</dt><dd>{value}</dd></div>)}</dl></div>
    {goal.timeShort && <p role="note" data-testid="peki-development-short">{tFormat("Development time short", { weeks: goal.weeksToRace })}</p>}
    {ability.notes.length > 0 && <div data-testid="peki-development-notes"><h4>{t("Development notes title")}</h4><ul>{ability.notes.map((note) => <li key={note}>{t(noteKey[note])}</li>)}</ul></div>}
    {pacing.testSuggested && <p data-testid="peki-development-test">{t("Development test offer")}</p>}
    <p className="cp-muted">{t("Development disclaimer")}</p>
  </details>;
}
export const developmentInfoOf = (dev: DevelopmentState | undefined) => dev ? <PekiDevelopmentInfo ability={dev.ability} goal={dev.goal} pacing={dev.pacing} /> : null;

const decisionKey: Record<string, TranslationKey> = {
  continue: "Development step continue", start: "Development step continue", hold: "Development step hold", reduce: "Development step reduce", rebuild: "Development step rebuild", more: "Development step more", pace: "Development step pace", plan_check: "Development step check",
};
const decisionReason: Record<string, TranslationKey> = {
  WEEK_INCOMPLETE: "Development reason WEEK_INCOMPLETE", LONG_RUN_MISSED: "Development reason LONG_RUN_MISSED", REPEATED_INCOMPLETE: "Development reason REPEATED_INCOMPLETE", NEGATIVE_FEEDBACK: "Development reason NEGATIVE_FEEDBACK",
  ONE_NEGATIVE_FEEDBACK: "Development reason ONE_NEGATIVE_FEEDBACK", HEALTHY_BREAK: "Development reason HEALTHY_BREAK", CAREFUL_RETURN: "Development reason CAREFUL_RETURN", MORE_THAN_PLANNED: "Development reason MORE_THAN_PLANNED",
  INTERNAL_LOAD_HIGH: "Development reason INTERNAL_LOAD_HIGH", MORE_NOT_CONFIRMED: "Development reason MORE_NOT_CONFIRMED",
  REPEATED_EXTRA_WEEK: "Development reason REPEATED_EXTRA_WEEK", EXTRA_LONG_RUN: "Development reason EXTRA_LONG_RUN",
  DELOAD_INCOMPLETE: "Development reason WEEK_INCOMPLETE", NO_RUNS_RECORDED: "Development reason NO_RUNS_RECORDED",
  NEW_PERFORMANCE: "Development reason NEW_PERFORMANCE", SAFETY_FIRST: "Development reason SAFETY_FIRST", NO_RUNS_YET: "Development reason NO_RUNS_YET",
  QUALITY_MORE_ONCE: "Development reason QUALITY_MORE_ONCE", QUALITY_MORE_PROTECTED: "Development reason QUALITY_MORE_PROTECTED", QUALITY_NEGATIVE: "Development reason QUALITY_NEGATIVE",
  QUALITY_INCOMPLETE: "Development reason QUALITY_INCOMPLETE", QUALITY_INCOMPLETE_REPEATED: "Development reason QUALITY_INCOMPLETE_REPEATED", QUALITY_SLOWER: "Development reason QUALITY_SLOWER",
  QUALITY_FASTER: "Development reason QUALITY_FASTER", QUALITY_UNCLEAR: "Development reason QUALITY_UNCLEAR", QUALITY_LONGER_REST: "Development reason QUALITY_LONGER_REST",
  QUALITY_NOT_KNOWN: "Development reason QUALITY_NOT_KNOWN", QUALITY_PROVEN: "Development reason QUALITY_PROVEN",
};
/** Known reasons in words, each once. */
export const developmentReasonTexts = (reasons: readonly string[]) => [...new Set(reasons.flatMap((r) => decisionReason[r] ? [t(decisionReason[r])] : []))];
/** Decision of a weekly review with its known reasons. */
export function developmentStepText(decision: string, reasons: readonly string[] = []): string {
  const why = developmentReasonTexts(reasons);
  return t(decisionKey[decision] ?? "Development step check") + (why.length ? " – " + why.join(", ") : "");
}
