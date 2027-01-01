import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan, PekiReadiness, PlannedWorkout } from "../pekiEngine.ts";
import type { SavedPekiState } from "../pekiState.ts";
import { pekiAddDays, pekiLocalDay, pekiMondayOf, selectPekiRuns } from "../pekiRunEligibility.ts";
import { DEVELOPMENT_DRAFT, HISTORY_DAYS } from "./development.ts";
import { reviewDevelopment } from "./developmentReview.ts";
import { canonicalRuns, dayDiff, type CanonicalRun } from "./observation.ts";
import { workoutsOf } from "./revision.ts";

/**
 * Stage A, the personal development plan without the weekly development of stage B
 * (docs/scientific-training/CP_SCIENTIFIC_STAGE_A.md). Three pure answers, no plan is ever changed here:
 *  - `planReassessment`: may the plan still be followed, or has it to be calculated again first?
 *  - `recentBreak`, `dataCheck`: what the calculation knows about the runner.
 *  - `returnToPreviousPlan`: the way back to the plan that was followed before.
 */
const D = DEVELOPMENT_DRAFT;

export type RecentBreak = { kind: "break"; days: number; lastRun: string; back?: string } | { kind: "no_runs" } | null;
/**
 * The training break that still shapes the training: no run for `D.rebuild.gapDays` days, still going on or ended within the last
 * 28 days (the same rule as stage3.ts `relevantBreak`, but also for a runner without a scientific plan). Without a single
 * recorded run nobody can tell, so that is not treated as "no break".
 */
export function recentBreak(activities: Activity[], today: string): RecentBreak {
  const days = [...new Set(canonicalRuns(activities, pekiAddDays(today, -HISTORY_DAYS), today).runs.map((r) => r.day))].sort();
  if (!days.length) return { kind: "no_runs" };
  let found: RecentBreak = null;
  days.forEach((day, i) => {
    const back = days[i + 1], gap = dayDiff(day, back ?? today);
    if (gap >= D.rebuild.gapDays && (!back || back > pekiAddDays(today, -28))) found = { kind: "break", days: gap, lastRun: day, ...(back ? { back } : {}) };
  });
  return found;
}

export type PlanReassessment = {
  required: boolean;
  /** Reason codes of the weekly review (development.ts) plus DELOAD_INCOMPLETE and NO_RUNS_RECORDED. */
  reasons: string[];
  /** The last finished week of the plan: planned and really run minutes. */
  lastWeek?: { monday: string; planned: number; done: number };
  /** A break needs its own medical approval (MED-S4-2): calculating again is refused until then. */
  break?: { days: number; lastRun: string; back?: string };
};
const NONE: PlanReassessment = { required: false, reasons: [] };
/**
 * Whether the development plan has to be calculated again before its next weeks are used. The plan grows week by week on the
 * assumption that the weeks before were run; without a confirmed weekly review (stage B) nothing adjusts it. This only LOCKS: it decides no new load and
 * raises nothing. The limits are the ones the weekly review already uses (reviewDevelopment, D.review), none is new.
 */
export function planReassessment(input: { state: SavedPekiState; activities: Activity[]; now: string; readiness?: PekiReadiness; healthClosedOn?: string }): PlanReassessment {
  const { state, activities, now } = input, plan = state.plan, dev = plan.scientific?.development, today = pekiLocalDay(now);
  if (!dev || !today || today > plan.profile.eventDate) return NONE;
  // A weekly review confirmed this week (stage B) has already answered this.
  if (dev.decision.kind !== "start" && dev.decision.on >= pekiMondayOf(today)) return NONE;
  const review = reviewDevelopment({ state, activities, history: activities, now, ...(input.readiness ? { readiness: input.readiness } : {}), ...(input.healthClosedOn ? { healthClosedOn: input.healthClosedOn } : {}) });
  if (!review) return NONE;
  const start = plan.scientific!.today, monday = pekiMondayOf(today), runs = canonicalRuns(activities, start, today).runs;
  const reasons = new Set<string>(), { kind } = review.decision;
  // Going on or having run more is no reason to stop; everything else means that the plan no longer fits what was run.
  if (kind === "hold" || kind === "reduce" || kind === "rebuild") review.decision.reasons.forEach((r) => reasons.add(r));
  if (review.decision.reasons.includes("LONG_RUN_MISSED")) reasons.add("LONG_RUN_MISSED");
  // The review compares loading weeks only; the last finished week counts here whatever kind it was.
  const from = pekiAddDays(monday, -7), first = from < start ? start : from, to = pekiAddDays(monday, -1);
  const planned = workoutsOf(plan).filter((w) => w.scientific && w.kind !== "race" && w.date >= first && w.date <= to).reduce((s, w) => s + w.scientific!.durationSeconds / 60, 0);
  const done = runs.filter((r) => r.day >= first && r.day <= to).reduce((s, r) => s + r.minutes, 0);
  const lastWeek = planned > 0 ? { monday: from, planned: Math.round(planned), done: Math.round(done) } : undefined;
  if (planned > 0 && done / planned < D.review.counts && !reasons.size) reasons.add("DELOAD_INCOMPLETE");
  if (planned > 0 && done === 0) reasons.add("NO_RUNS_RECORDED");
  const gap = recentBreak(activities, today), pause = gap?.kind === "break" && (gap.back ?? today) > start ? gap : null;
  if (pause && !reasons.has("HEALTHY_BREAK")) reasons.add("CAREFUL_RETURN");
  return reasons.size ? { required: true, reasons: [...reasons], ...(lastWeek ? { lastWeek } : {}), ...(pause ? { break: { days: pause.days, lastRun: pause.lastRun, ...(pause.back ? { back: pause.back } : {}) } } : {}) }
    : { ...NONE, ...(lastWeek ? { lastWeek } : {}) };
}
/** Whether calculating again would plan a way back after a break (MED-S4-2). */
export const reassessmentNeedsReturn = (r: PlanReassessment) => Boolean(r.break) || r.reasons.includes("CAREFUL_RETURN") || r.reasons.includes("HEALTHY_BREAK");

export type DataCheck = {
  lastRun?: string; daysSinceLastRun?: number;
  /** Recorded runs of the last 28 days. */
  runs28: number; weeklyKm28: number; longestKm: number;
  /** Own statements in the profile, never corrected. */
  profileWeeklyKm: number; profileLongestKm: number;
  /** Activities of the last 28 days with a distance that are filed as "Other": they do not count as runs. */
  unclassified: number;
  paceKnown: boolean;
};
const km1 = (v: number) => Math.round(v * 10) / 10;
/** What the calculation is based on, as facts next to the own statements. Nothing is reclassified or filled in. */
export function dataCheck(profile: PekiPlan["profile"], activities: Activity[], today: string, paceKnown = false): DataCheck {
  const { runs } = canonicalRuns(activities, pekiAddDays(today, -HISTORY_DAYS), today), from = pekiAddDays(today, -27);
  const last = runs.reduce((a, r) => r.day > a ? r.day : a, ""), recent = runs.filter((r) => r.day >= from), km = (list: CanonicalRun[]) => list.map((r) => r.km ?? 0);
  const unclassified = activities.filter((a) => { const day = pekiLocalDay(a.date); return String(a.type).toLowerCase() === "other" && !a.demo && (a.distance ?? 0) > 0 && day !== null && day >= from && day <= today; }).length;
  return { ...(last ? { lastRun: last, daysSinceLastRun: dayDiff(last, today) } : {}), runs28: recent.length, weeklyKm28: km1(km(recent).reduce((a, b) => a + b, 0) / 4), longestKm: km1(Math.max(0, ...km(runs))),
    profileWeeklyKm: profile.currentWeeklyKm, profileLongestKm: profile.recentLongestKm, unclassified, paceKnown };
}

// ---------------------------------------------------------------------------------------------------------------
// The way back
// ---------------------------------------------------------------------------------------------------------------
const isLegacy = (plan: PekiPlan) => !plan.scientific && !/^2\./.test(String(plan.engineVersion ?? ""));
/** The plan followed before the scientific one (the newest archived plan of the previous engine). */
export const previousPlan = (state: SavedPekiState | null | undefined): PekiPlan | null =>
  state?.plan.scientific ? [...(state.history ?? [])].reverse().find(isLegacy) ?? null : null;

export type ReturnPreview =
  | { ok: true; next: SavedPekiState; from: string; units: number; weeks: Array<{ startsOn: string; units: number; minutes: number; km: number }> }
  | { ok: false; reason: "no_previous_plan" | "event_passed" | "nothing_open" };
/**
 * The open sessions of the previous plan from today on, unchanged, as a new plan with its own identity. Both plans stay complete
 * in the history: the previous one as it was archived, the scientific one with everything that was run in it. Sessions of the
 * past are not brought back, and today's session only if nothing was run today, so no run can be assigned twice.
 * Saved through the normal save path of the previous engine: the database checks identity, archive and open health entries.
 */
export function returnToPreviousPlan(state: SavedPekiState, activities: Activity[], now: string, planId: string): ReturnPreview {
  const old = previousPlan(state), today = pekiLocalDay(now);
  if (!old || !today) return { ok: false, reason: "no_previous_plan" };
  if (old.profile.eventDate < today) return { ok: false, reason: "event_passed" };
  const ranToday = selectPekiRuns(activities, { from: today, to: today }).used.length > 0 || workoutsOf(state.plan).some((w) => w.date === today && w.status === "completed");
  const from = ranToday ? pekiAddDays(today, 1) : today;
  // Every id that was ever completed or linked stays with its plan.
  const used = new Set([state.plan, ...(state.history ?? [])].flatMap(workoutsOf).filter((w) => w.status === "completed" || w.linkedActivityId).map((w) => w.id));
  const open = (w: PlannedWorkout) => w.status === "planned" && !w.linkedActivityId && !w.feedback && w.date >= from && !used.has(w.id);
  const weeks = old.weeks.filter((w) => w.endsOn >= from || w.workouts.some(open)).map((w, i) => ({ ...w, number: i + 1, workouts: w.workouts.filter(open).map((x) => ({ ...x, week: i + 1 })) }));
  const units = weeks.flatMap((w) => w.workouts).filter((w) => w.kind !== "race");
  if (!units.length) return { ok: false, reason: "nothing_open" };
  const plan: PekiPlan = { ...old, planId, createdAt: new Date(Date.parse(now)).toISOString(), weeks, adjustments: [] };
  const sum = (list: PlannedWorkout[], f: (w: PlannedWorkout) => number) => list.filter((w) => w.kind !== "race").reduce((s, w) => s + f(w), 0);
  return { ok: true, next: { ...state, plan, history: [...(state.history ?? []), state.plan] }, from, units: units.length,
    weeks: weeks.map((w) => ({ startsOn: w.startsOn, units: w.workouts.filter((x) => x.kind !== "race").length, minutes: Math.round(sum(w.workouts, (x) => x.durationMinutes ?? 0)), km: km1(sum(w.workouts, (x) => x.distanceKm)) })) };
}
