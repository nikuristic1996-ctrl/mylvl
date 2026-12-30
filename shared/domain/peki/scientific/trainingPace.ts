import type { PekiPlan, PlannedWorkout, TrainingWeek } from "../pekiEngine.ts";
import { H, type GoalKey } from "./config.ts";
import { P4_RULES, racePaceOfIndex, riegelMinutes, zonesOf } from "./package4Core.ts";
import type { Package4Zones, PaceBand, SciSegment } from "./types.ts";

/**
 * Training paces and the time/distance estimate of every planned unit. Pure and free of planner imports, so the server
 * and the browser use the same calculation.
 *
 * Model: the index of package4Core.ts (pace a runner could race for about an hour). Development plans (development.ts)
 * may also derive it from weaker sources; the source and its confidence are always kept, wider ranges show uncertainty,
 * and an estimate is never called a proven performance. The goal time never enters the index.
 */
export type PaceSource = "performance" | "runs" | "easy_pace" | "effort";
export type PaceConfidence = "current" | "older" | "historic" | "estimated" | "rough";
export type TrainingPacing = {
  index: number; source: PaceSource; confidence: PaceConfidence;
  /** The performance behind the index (own entry or own run); never "verified". */
  reference?: { distanceKm: number; timeMinutes: number; date: string; recorded: boolean };
  zones: Package4Zones;
  /** Race effort used in training: the realistic estimate, or the goal pace when it is close enough or slower. */
  race: { band: PaceBand; from: "goal" | "estimate" };
  /** A voluntary test run would make the ranges more precise. */
  testSuggested: boolean;
};
export type PaceInput = {
  goalKm: number; goalMinutes?: number; today: string; observedEasy?: number;
  performances: ReadonlyArray<{ distanceKm: number; timeMinutes: number; date: string; recorded: boolean; race: boolean }>;
  /** Own runs (last 12 months): the average pace of a longer run is a floor of the ability, never a race result. */
  runs: ReadonlyArray<{ day: string; minutes: number; km?: number }>;
  weeklyKm?: number; category: "I" | "E" | "X";
  /** Regular running since this day: a performance ages, but somebody who kept training did not lose it by the calendar. */
  trainedSince?: (day: string) => boolean;
  /** Paces of the plan so far. */
  previous?: Pick<TrainingPacing, "zones" | "index">;
};
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const round5 = (x: number, up: boolean) => (up ? Math.ceil(x / 5) : Math.floor(x / 5)) * 5;
/** SW-S4-5 (draft): validity of a performance in days and how much slower / wider the ranges become with its age. */
export const PACE_RULES = Object.freeze({
  currentDays: 56, olderDays: 84, historicDays: 730,
  shift: { current: 0, older: 0.015, historic: 0.05, estimated: 0.02, rough: 0.04 } as Record<PaceConfidence, number>,
  widen: { current: 0, older: 0.02, historic: 0.05, estimated: 0.04, rough: 0.08 } as Record<PaceConfidence, number>,
  /** Part of the slow-down and of the wider range that remains when the runner has trained regularly since the performance. */
  trainedShare: 0.3,
  /** Easy pace relative to the index (middle of the easy zone). */
  easyFactor: 1.22,
  /** Index without any pace information, by planning category: only for the estimate of kilometres. */
  roughIndex: { I: 390, E: 335, X: 305 },
  /** The goal pace is trained when it is at most this much faster than the realistic estimate. */
  goalReach: 0.02,
  /** Runs shorter than this say nothing about endurance pace. */
  minRunMinutes: 25,
  /** Slower easy runs change the easy range only from this difference on: warm-ups and recoveries always make the average of a plan a little slower. */
  easySlower: 0.06,
});
/** Estimated race time from the index: Riegel; the marathon additionally depends on the weekly distance (Vickers & Vertosick 2016, model 1). */
export function estimateRaceMinutes(index: number, goalKm: number, weeklyKm = 30): number {
  if (goalKm < 42) return racePaceOfIndex(index, goalKm) * goalKm / 60;
  const tenK = racePaceOfIndex(index, 10) * 10 / 60, vRiegel = 42195 / (tenK * 60 * Math.pow(4.2195, 1.07));
  return 42195 / (0.16018617 + 0.83076202 * vRiegel + 0.06423826 * (weeklyKm / 1.609344 / 10)) / 60;
}
const indexFrom = (km: number, minutes: number) => { const km60 = km * Math.pow(60 / minutes, 1 / 1.06); return 3600 / km60; };

const top0 = <T extends { index: number; confidence: PaceConfidence }>(refs: T[], rank: Record<PaceConfidence, number>, best: number): T | undefined => refs.filter((r) => rank[r.confidence] === best).sort((a, b) => a.index - b.index)[0];
/** The paces of today. Uses the best information there is and says how good it is; missing data never stop the planning. */
export function trainingPacing(input: PaceInput): TrainingPacing {
  const R = PACE_RULES, half = H.observedEasyPaceBand.value, before = input.previous ? input.previous.zones.easy.min / (1 - half) : undefined;
  // Without a usable observation in the last weeks the own easy pace observed before stays (the zones of the index differ from it).
  const own = before && zonesOf(input.previous!.index).easy.min !== input.previous!.zones.easy.min ? before : undefined;
  const observedEasy = !input.observedEasy ? own : before && input.observedEasy > before && input.observedEasy <= before * (1 + R.easySlower) ? before : input.observedEasy;
  const refs = input.performances.filter((p) => p.date <= input.today && days(p.date, input.today) <= R.historicDays)
    .map((p) => { const age = days(p.date, input.today); return { ...p, age, confidence: (age <= R.currentDays ? "current" : age <= R.olderDays ? "older" : "historic") as PaceConfidence }; })
    // An own entry without a matching run and tests stay usable, one per cent more careful (as in Package 4).
    .map((p) => ({ ...p, index: indexFrom(p.distanceKm, p.timeMinutes) * (1 + (p.recorded ? 0 : P4_RULES.selfReportedShift) + R.shift[p.confidence] * (input.trainedSince?.(p.date) ? R.trainedShare : 1)) }))
    .filter((p) => p.index >= 150 && p.index <= 720);
  const rank: Record<PaceConfidence, number> = { current: 0, older: 1, historic: 2, estimated: 3, rough: 4 };
  const best = Math.min(9, ...refs.map((r) => rank[r.confidence]));
  const top = top0(refs, rank, best), trained = Boolean(top && input.trainedSince?.(top.date));
  let chosen: { index: number; source: PaceSource; confidence: PaceConfidence; reference?: TrainingPacing["reference"] } | null = null;
  if (top) chosen = { index: top.index, source: "performance", confidence: top.confidence, reference: { distanceKm: top.distanceKm, timeMinutes: top.timeMinutes, date: top.date, recorded: top.recorded } };
  // A run the runner has really done proves at least its own pace: it can only make an older or missing reference faster.
  const proof = input.runs.filter((r) => r.km && r.km >= 4 && r.minutes >= R.minRunMinutes && days(r.day, input.today) <= R.historicDays)
    .map((r) => ({ ...r, index: indexFrom(r.km!, r.minutes) * (days(r.day, input.today) <= R.olderDays ? 1 : 1 + R.shift.historic * (input.trainedSince?.(r.day) ? R.trainedShare : 1)) })).filter((r) => r.index >= 170).sort((a, b) => a.index - b.index);
  // One single unusually fast entry (GPS or typing error) does not set the paces: the second fastest supports it.
  const run = proof.length >= 2 ? { ...proof[0], index: Math.max(proof[0].index, proof[1].index * 0.95) } : undefined;
  if (run && (!chosen || run.index < chosen.index * 0.995)) chosen = { index: run.index, source: "runs", confidence: "estimated", reference: { distanceKm: Math.round(run.km! * 100) / 100, timeMinutes: Math.round(run.minutes * 10) / 10, date: run.day, recorded: true } };
  // The easy pace alone is the weakest sign: it never replaces a performance, also not one that is getting older.
  if (observedEasy && !top) {
    const index = observedEasy / R.easyFactor;
    if (!chosen || index < chosen.index) chosen = { index: index * (1 + R.shift.estimated), source: "easy_pace", confidence: "estimated" };
  }
  chosen ??= { index: R.roughIndex[input.category], source: "effort", confidence: "rough" };
  const index = Math.round(chosen.index * 10) / 10, widen = R.widen[chosen.confidence] * (chosen.source === "performance" && trained ? R.trainedShare : 1);
  const band = H.observedEasyPaceBand.value, easy = observedEasy ? { min: Math.round(observedEasy * (1 - band)), max: Math.round(observedEasy * (1 + band)) } : undefined;
  const base = zonesOf(index, easy);
  const zones = Object.fromEntries(Object.entries(base).map(([k, b]) => [k, { min: b.min, max: round5(b.max * (1 + widen), true) }])) as Package4Zones;
  const estimate = estimateRaceMinutes(index, input.goalKm, input.weeklyKm) * 60 / input.goalKm, goal = input.goalMinutes ? input.goalMinutes * 60 / input.goalKm : undefined;
  // Never faster than what is realistic, and never slower than the brisk end of the easy pace: that would be no stimulus.
  const pace = Math.min(goal === undefined ? estimate : Math.max(goal, estimate * (1 - R.goalReach)), Math.max(estimate * 1.08, zones.easy.min));
  const b = H.racePaceBand.value;
  return {
    ...chosen, index, zones,
    race: { band: { min: Math.round(pace * (1 - b)), max: Math.round(pace * (1 + b + widen)) }, from: goal !== undefined && pace === goal ? "goal" : "estimate" },
    testSuggested: chosen.confidence !== "current",
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Estimate of a unit: every segment with its own pace range (warm-up, work, recovery and cool-down all count)
// ---------------------------------------------------------------------------------------------------------------
export type PaceTable = { zones: Package4Zones; race: PaceBand };
const TEMPO = new Set(["W12", "W29"]);
/** Pace range (s/km) of one segment; undefined for rest and the race itself. */
export function segmentPace(table: PaceTable, templateId: string, s: SciSegment): PaceBand | undefined {
  const z = table.zones;
  if (s.part === "event" || s.part === "rest" || s.zone === "none" || s.zone === "race") return undefined;
  if (s.meters) { const p = Math.round(s.seconds * 1000 / s.meters); return { min: p, max: p }; }
  if (s.part === "walk" || s.zone === "walk") return { min: 570, max: 720 };
  if (s.part === "recover") return { min: z.recovery.min, max: z.recovery.max + 60 };
  if (s.part === "warmup" || s.part === "cooldown") return { min: Math.round((z.easy.min + z.easy.max) / 2), max: z.recovery.max };
  switch (s.zone) {
    case "moderate": return z.steady;
    case "threshold": return TEMPO.has(templateId) || s.rpe[1] <= 6 ? z.tempo : z.threshold;
    case "fastAerobic": return s.rpe[0] <= 6 ? { min: z.interval.min, max: z.threshold.max } : z.interval;
    case "racePace": return table.race;
    case "strides": return { min: Math.round(z.interval.min * 0.9), max: z.interval.max };
    default: return ["W07", "W08", "W09", "W10", "W32"].includes(templateId) ? z.long : templateId === "W06" ? z.recovery : ["W02", "W03"].includes(templateId) ? { min: z.recovery.min, max: z.recovery.max + 30 } : z.easy;
  }
}
export type UnitEstimate = {
  minutes: number; km: number; kmMin: number; kmMax: number;
  /** What the runner follows: the time (default) or the fixed distance of the repetitions. */
  primary: "time" | "distance";
};
const round1 = (x: number) => Math.round(x * 10) / 10;
export function estimateSegments(table: PaceTable, templateId: string, segments: readonly SciSegment[]): UnitEstimate {
  let seconds = 0, km = 0, min = 0, max = 0, fixed = 0;
  for (const s of segments) {
    const pace = segmentPace(table, templateId, s);
    seconds += s.seconds;
    if (!pace) continue;
    if (s.meters && s.part === "work") fixed += 1;
    km += s.meters ? s.meters / 1000 : s.seconds / ((pace.min + pace.max) / 2);
    min += s.meters ? s.meters / 1000 : s.seconds / pace.max; max += s.meters ? s.meters / 1000 : s.seconds / pace.min;
  }
  return { minutes: Math.round(seconds / 60), km: round1(km), kmMin: round1(min), kmMax: round1(max), primary: fixed ? "distance" : "time" };
}

/** Paces of a stored scientific plan for the estimate: development plan, confirmed Package 4 paces, own easy pace, or rough values. */
export function planPaceTable(plan: Pick<PekiPlan, "scientific" | "profile">): PaceTable & { rough: boolean } {
  const s = plan.scientific;
  if (s?.development) return { zones: s.development.pacing.zones, race: s.development.pacing.race.band, rough: s.development.pacing.confidence === "rough" };
  const easy = s?.pace.easyBand, p4 = s?.package4?.pacing, level = s?.basis.level === "X" ? "X" : s?.basis.level === "E" ? "E" : "I";
  const index = p4?.index ?? (easy ? (easy.min + easy.max) / 2 / PACE_RULES.easyFactor : PACE_RULES.roughIndex[level]);
  const goalKm = plan.profile.distanceKm, race = p4?.race?.band ?? s?.pace.racePaceBand;
  const pace = race ? undefined : riegelMinutes(60 * 60 / index, 60, goalKm) * 60 / goalKm;
  return { zones: p4?.zones ?? zonesOf(index, easy), race: race ?? { min: Math.round(pace! * 0.975), max: Math.round(pace! * 1.05) }, rough: !p4 && !easy };
}
export type PlanEstimate = {
  unit: (w: PlannedWorkout) => UnitEstimate | null;
  week: (week: Pick<TrainingWeek, "workouts">) => WeekEstimate;
  total: () => PlanTotals;
  rough: boolean;
};
export type WeekEstimate = { units: number; minutes: number; km: number; longMinutes: number; longKm: number; workMinutes: number; workShare: number };
export type PlanTotals = { units: number; minutes: number; km: number; peakWeek: { startsOn: string; minutes: number; km: number } | null; longest: { date: string; minutes: number; km: number } | null; first: WeekEstimate | null; workFirst: number; workPeak: number };
const isLongUnit = (w: PlannedWorkout) => w.kind === "long" || (w.scientific?.templateId === "W21" && String(w.scientific.variant).endsWith("in-long"));
/** Paces that held from this day on (simulated course: every week was planned with the paces of its time). */
export type DatedPaces = ReadonlyArray<{ from: string; paces?: PaceTable }>;
export const pacesAt = (dated: DatedPaces | undefined, date: string): PaceTable | undefined => dated?.filter((x) => x.from <= date).at(-1)?.paces;
/** Estimates of a scientific plan; null for plans of the earlier engine. The race itself is never part of a training sum. */
export function planEstimate(plan: PekiPlan, dated?: DatedPaces): PlanEstimate | null {
  if (!plan.scientific) return null;
  const table = planPaceTable(plan);
  const unit = (w: PlannedWorkout) => w.scientific && w.kind !== "race" ? estimateSegments(pacesAt(dated, w.date) ?? table, w.scientific.templateId, w.scientific.segments) : null;
  const week = ({ workouts }: Pick<TrainingWeek, "workouts">): WeekEstimate => {
    const list = workouts.flatMap((w) => { const e = unit(w); return e ? [{ w, e, exact: w.scientific!.durationSeconds / 60 }] : []; });
    const minutes = list.reduce((s, x) => s + x.exact, 0), longs = list.filter((x) => isLongUnit(x.w)).sort((a, b) => b.exact - a.exact), work = list.reduce((s, x) => s + x.w.scientific!.qualityWorkSeconds / 60, 0);
    return { units: list.length, minutes: Math.round(minutes), km: round1(list.reduce((s, x) => s + x.e.km, 0)), longMinutes: longs[0]?.e.minutes ?? 0, longKm: longs[0]?.e.km ?? 0, workMinutes: round1(work), workShare: minutes ? Math.round(work / minutes * 1000) / 1000 : 0 };
  };
  const total = (): PlanTotals => {
    const weeks = plan.weeks.map((w) => ({ startsOn: w.startsOn, e: week(w) })), peak = weeks.reduce<(typeof weeks)[number] | null>((a, b) => !a || b.e.minutes > a.e.minutes ? b : a, null);
    const longest = plan.weeks.flatMap((w) => w.workouts).flatMap((w) => { const e = unit(w); return e ? [{ date: w.date, minutes: e.minutes, km: e.km }] : []; }).reduce<PlanTotals["longest"]>((a, b) => !a || b.minutes > a.minutes ? b : a, null);
    return { units: weeks.reduce((s, w) => s + w.e.units, 0), minutes: weeks.reduce((s, w) => s + w.e.minutes, 0), km: Math.round(weeks.reduce((s, w) => s + w.e.km, 0)), peakWeek: peak ? { startsOn: peak.startsOn, minutes: peak.e.minutes, km: peak.e.km } : null, longest,
      first: weeks.find((w) => w.e.units > 0)?.e ?? null, workFirst: weeks.find((w) => w.e.workMinutes > 0)?.e.workMinutes ?? 0, workPeak: Math.max(0, ...weeks.map((w) => w.e.workMinutes)) };
  };
  return { unit, week, total, rough: table.rough };
}
export type { GoalKey };
