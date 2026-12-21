import type { PekiPlan, TrainingWeek } from "../pekiEngine.ts";
import { pekiAddDays } from "../pekiRunEligibility.ts";
import { additionalLoadsOnWeekday, knownAdditionalLoads, type AdditionalLoadSource } from "./additionalLoad.ts";
import { externalEventsOn, hardDayConflict, isHardLoad, weekday } from "./calendar.ts";

/**
 * Phase 9.5d.8b.1 (PO-D15 A): explanations for a scientific plan, derived only from what the stored plan already
 * contains (week and workout reason codes, plan reasons, profile, dates) and from the existing calendar rules of
 * layer B. Nothing here plans, scores or changes a workout, and no new threshold or load rule is introduced.
 *
 * Alternatives are hints that the existing calendar rules would allow; they are never applied here. The UI offers
 * them only as a way back to the profile form, which leads to a new preview that the user has to confirm.
 *
 * Output is language-neutral (codes and dates); the UI translates it.
 */
export type WorkoutWhy = { workoutId: string; date: string; kind: "easy" | "quality" | "long"; templateId: string; reasons: string[] };
export type MissingCause =
  | "calendar_conflict" // SAME_OR_ADJACENT_HARD_DAY: no conflict-free running day this week
  | "week_budget" // WEEK_BUDGET_REVIEW: the weekly time envelope (C04) left no room
  | "taper" | "deload"
  | "base_level" // quality only from base level E/X (S4 §4)
  | "quality_phase" // NO_QUALITY_PHASE / QUALITY_EVIDENCE_MISSING
  | "readiness" // no current check-in or fatigue caution inside the review horizon
  | "no_run_days"; // no available running day in this plan week
export type MissingItem = { item: "long" | "quality"; causes: MissingCause[] };
export type BlockedDay = { date: string; rule: "additional_load_day" | "next_to_additional_load" | "next_to_race"; sources: AdditionalLoadSource[] };
export type DataGap = "pace_reference" | "history_partial" | "self_reported_basis" | "readiness_unknown" | "baseline_required" | "preparation_gap" | "duplicates";
export type Alternative =
  | { kind: "add_run_day"; weekday: number; for: "long" | "quality" }
  | { kind: "data"; gap: DataGap };
export type WeekExplanation = {
  weekNumber: number;
  planned: WorkoutWhy[];
  missing: MissingItem[];
  blockedDays: BlockedDay[];
  dataGaps: DataGap[];
  alternatives: Alternative[];
};

const DEMANDING = new Set(["quality", "long", "race"]);
const isRaceWeek = (plan: PekiPlan, week: TrainingWeek) => week.startsOn <= plan.profile.eventDate && plan.profile.eventDate <= week.endsOn;
const weekDays = (week: TrainingWeek) => {
  const from = week.planStartsOn ?? week.startsOn;
  const to = week.planEndsOn ?? week.endsOn;
  const out: string[] = [];
  for (let day = from; day <= to; day = pekiAddDays(day, 1)) out.push(day);
  return out;
};

/** Data that would make the plan more reliable (from the plan's own reason codes, never guessed). */
export function planDataGaps(plan: PekiPlan): DataGap[] {
  const sci = plan.scientific;
  if (!sci) return [];
  const codes = new Set<string>([...sci.reasonCodes, ...sci.basis.reasons, ...sci.pace.reasons]);
  const out: DataGap[] = [];
  if (codes.has("PACE_REFERENCE_MISSING")) out.push("pace_reference");
  if (codes.has("HISTORY_PARTIAL")) out.push("history_partial");
  if (codes.has("BASIS_SELF_REPORTED") || sci.basis.source === "self_reported") out.push("self_reported_basis");
  if (sci.safety === "unknown" || codes.has("READINESS_UNKNOWN")) out.push("readiness_unknown");
  if (codes.has("BASELINE_REQUIRED")) out.push("baseline_required");
  if (sci.preparationGap || codes.has("RACE_PREPARATION_GAP")) out.push("preparation_gap");
  if (codes.has("DUPLICATE_UNRESOLVED")) out.push("duplicates");
  return out;
}

/** True when the plan schedules a long run in at least one week (so its absence in a week is worth explaining). */
const planHasKind = (plan: PekiPlan, kind: "long" | "quality") => plan.weeks.some((w) => w.workouts.some((x) => x.kind === kind));

export function explainWeek(plan: PekiPlan, week: TrainingWeek): WeekExplanation | null {
  const sci = plan.scientific;
  if (!sci || !week.scientific) return null;
  const profile = plan.profile;
  const codes = new Set(week.scientific.reasonCodes);
  const raceWeek = isRaceWeek(plan, week);
  const days = weekDays(week);
  const runDays = days.filter((d) => d !== profile.eventDate && profile.trainingDays.includes(weekday(d)) && additionalLoadsOnWeekday(profile, weekday(d)).length === 0);
  const plannedHard = new Set(plan.weeks.flatMap((w) => w.workouts).filter((w) => DEMANDING.has(w.kind)).map((w) => w.date));

  const planned: WorkoutWhy[] = week.workouts.filter((w) => w.kind !== "race").map((w) => ({
    workoutId: w.id, date: w.date, kind: w.kind as WorkoutWhy["kind"], templateId: w.scientific?.templateId ?? "", reasons: w.scientific?.reasonCodes ?? [],
  }));

  // Causes are taken only from reason codes that can actually remove the item in the planner: the weekly envelope
  // (C04) trims easy runs and the long run but never a quality session; quality needs base level E or X.
  const calendar = (): MissingCause[] => [
    ...(!runDays.length ? ["no_run_days" as const] : []),
    ...(codes.has("SAME_OR_ADJACENT_HARD_DAY") ? ["calendar_conflict" as const] : []),
  ];
  const missing: MissingItem[] = [];
  const hasLong = week.workouts.some((w) => w.kind === "long");
  const hasQuality = week.workouts.some((w) => w.kind === "quality");
  const level = sci.basis.level;
  const established = level === "E" || level === "X";
  if (!raceWeek && !hasLong) {
    const causes: MissingCause[] = [...calendar(), ...(codes.has("WEEK_BUDGET_REVIEW") ? ["week_budget" as const] : []),
      ...(codes.has("TAPER_PROTECT") ? ["taper" as const] : []), ...(codes.has("DELOAD_WEEK") ? ["deload" as const] : [])];
    // A plan with long runs in other weeks always explains a gap; a plan without any long run only when the calendar
    // is the documented reason and the observed basis would otherwise allow one (E/X with a known longest run).
    const expected = planHasKind(plan, "long") || (established && sci.basis.d30Minutes !== undefined && causes.length > 0 && calendar().length > 0);
    if (expected) missing.push({ item: "long", causes });
  }
  if (!raceWeek && !hasQuality && !codes.has("TAPER_PROTECT")) {
    const causes: MissingCause[] = established ? [...calendar(),
      ...(codes.has("NO_QUALITY_PHASE") || codes.has("QUALITY_EVIDENCE_MISSING") ? ["quality_phase" as const] : []),
      ...((sci.safety === "unknown" || sci.safety === "reduced" || sci.reasonCodes.includes("FATIGUE_CAUTION")) && (week.planStartsOn ?? week.startsOn) <= sci.reviewHorizonEnd ? ["readiness" as const] : []),
    ] : ["base_level"];
    if (causes.length) missing.push({ item: "quality", causes });
  }

  const blockedDays: BlockedDay[] = [];
  for (const d of days) {
    if (!profile.trainingDays.includes(weekday(d)) || d === profile.eventDate) continue;
    const own = additionalLoadsOnWeekday(profile, weekday(d));
    if (own.length) { blockedDays.push({ date: d, rule: "additional_load_day", sources: own.map((l) => l.source) }); continue; }
    const hasDemanding = week.workouts.some((w) => w.date === d && DEMANDING.has(w.kind));
    if (hasDemanding) continue;
    const neighbours = [pekiAddDays(d, -1), pekiAddDays(d, 1)].flatMap((n) => externalEventsOn(profile, n).filter((e) => isHardLoad(e.load)));
    if (!neighbours.length) continue;
    const sources = [...new Set(neighbours.filter((e) => e.label !== "race").map((e) => e.label as AdditionalLoadSource))];
    blockedDays.push({ date: d, rule: sources.length ? "next_to_additional_load" : "next_to_race", sources });
  }

  const dataGaps = planDataGaps(plan);
  const alternatives: Alternative[] = [];
  const calendarMissing = missing.filter((m) => m.causes.includes("calendar_conflict") || m.causes.includes("no_run_days"));
  if (calendarMissing.length) {
    const free = days.filter((d) => !profile.trainingDays.includes(weekday(d)) && additionalLoadsOnWeekday(profile, weekday(d)).length === 0 &&
      d < pekiAddDays(profile.eventDate, -1) && hardDayConflict(profile, d, plannedHard) === null);
    const seen = new Set<number>();
    for (const d of free) {
      if (seen.has(weekday(d))) continue;
      seen.add(weekday(d));
      alternatives.push({ kind: "add_run_day", weekday: weekday(d), for: calendarMissing[0].item });
    }
  }
  for (const gap of dataGaps) if (gap === "pace_reference" || gap === "history_partial" || gap === "self_reported_basis" || gap === "readiness_unknown") alternatives.push({ kind: "data", gap });
  return { weekNumber: week.number, planned, missing, blockedDays, dataGaps, alternatives };
}

/** Plan-wide summary for the preview: which weeks lack a long run or quality, every known additional load and data gaps. */
export type PlanExplanation = {
  weeksWithoutLong: number[];
  weeksWithoutQuality: number[];
  calendarConflictWeeks: number[];
  additionalLoads: ReturnType<typeof knownAdditionalLoads>;
  runDaysWithAdditionalLoad: number[];
  dataGaps: DataGap[];
};
export function explainPlan(plan: PekiPlan): PlanExplanation | null {
  if (!plan.scientific) return null;
  const weeks = plan.weeks.map((week) => explainWeek(plan, week)).filter((x): x is WeekExplanation => x !== null);
  const loads = knownAdditionalLoads(plan.profile);
  return {
    weeksWithoutLong: weeks.filter((w) => w.missing.some((m) => m.item === "long")).map((w) => w.weekNumber),
    weeksWithoutQuality: weeks.filter((w) => w.missing.some((m) => m.item === "quality")).map((w) => w.weekNumber),
    calendarConflictWeeks: weeks.filter((w) => w.missing.some((m) => m.causes.includes("calendar_conflict"))).map((w) => w.weekNumber),
    additionalLoads: loads,
    runDaysWithAdditionalLoad: [...new Set(loads.map((l) => l.weekday).filter((d) => plan.profile.trainingDays.includes(d)))],
    dataGaps: planDataGaps(plan),
  };
}
