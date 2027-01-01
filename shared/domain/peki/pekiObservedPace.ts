import type { Activity } from "../activity/activity.ts";
import type { PekiPlan, PlannedWorkout } from "./pekiEngine.ts";
import type { PaceBand } from "./pekiPace.ts";
import { pekiAddDays, pekiLocalDay, pekiMondayOf, selectPekiRuns } from "./pekiRunEligibility.ts";

/**
 * Tier 2 of the PEKI pace guidance (Phase 6.14): observed pace ranges.
 *
 * Tier 1 (little data) is RPE/talk test only. Tier 3 is the existing VDOT model in
 * pekiPace.ts, which needs a dated race or test result and stays unchanged. Tier 2
 * describes what the runner has actually run in suitable easy and long runs. It is an
 * orientation, never a prescription: no threshold, tempo or interval speed is derived,
 * and effort (RPE, talk test) keeps priority.
 *
 * Classification (Codex review 6.14: no intensity is inferred without evidence):
 *  1. Easy range: only runs linked to a planned easy workout whose feedback (if any) shows
 *     RPE ≤ 6 and no pain. Linked quality sessions, races and hard-feeling runs are left out.
 *  2. Long range: runs linked to a planned long workout (same feedback rule), or unlinked runs
 *     that are the longest of their week, ≥ 1.3 × the runner's own median distance and ≥ 60
 *     minutes. This describes the run type by duration, not its intensity.
 *  3. General running pace: all other unlinked runs. Their intensity is unknown, so they are
 *     shown neutrally and never used as an easy range or for any workout target. Unlinked runs
 *     clearly faster than the runner's own median pace (> 8 %) are left out of it.
 */
export type ObservedPaceReason = "ready" | "too_few_runs" | "too_few_weeks" | "no_recent_run" | "recovery_signal";
export type ObservedPaceRange = { band: PaceBand; runCount: number; linkedCount: number };
export type ObservedPaceResult = {
  status: "observed" | "insufficient";
  reason: ObservedPaceReason;
  windowDays: number;
  /** Linked easy workouts only. */
  easy: ObservedPaceRange | null;
  long: ObservedPaceRange | null;
  /** Unlinked runs of unknown intensity: neutral description, never a target. */
  general: ObservedPaceRange | null;
  suitableRunCount: number;
  weekCount: number;
  excludedPossiblyHard: number;
};

export const OBSERVED_PACE_WINDOW_DAYS = 42;
const MIN_RUNS = 6;
const MIN_WEEKS = 3;
const MIN_RANGE_RUNS = 3;
const MIN_GENERAL_RUNS = 6;
const RECENT_DAYS = 21;

const median = (values: number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
/** Linear-interpolated percentile of a sorted array. */
function percentile(sorted: number[], p: number): number {
  if (sorted.length === 1) return sorted[0];
  const rank = (sorted.length - 1) * p;
  const low = Math.floor(rank), high = Math.ceil(rank);
  return sorted[low] + (sorted[high] - sorted[low]) * (rank - low);
}
/** Interquartile range of the observed paces, rounded outward to 5 s. */
function band(paces: number[]): PaceBand {
  const sorted = [...paces].sort((a, b) => a - b);
  return {
    minSecondsPerKm: Math.floor(percentile(sorted, 0.25) / 5) * 5,
    maxSecondsPerKm: Math.ceil(percentile(sorted, 0.75) / 5) * 5,
  };
}

function recoverySignal(plan: PekiPlan | null | undefined, today: string): boolean {
  if (!plan) return false;
  const start = pekiAddDays(today, -14);
  return plan.weeks.flatMap((week) => week.workouts).some((workout) => {
    const feedback = workout.feedback;
    const day = feedback ? pekiLocalDay(feedback.savedAt) : null;
    return Boolean(feedback && day && day >= start && day <= today && (feedback.pain !== "none" || feedback.recovery === "very_tired"));
  });
}

export function observePekiPaces(activities: Activity[], plan: PekiPlan | null | undefined, asOf: string): ObservedPaceResult {
  const today = pekiLocalDay(asOf);
  if (!today) throw new Error("A valid timestamp is required.");
  const runs = selectPekiRuns(activities, { from: pekiAddDays(today, -OBSERVED_PACE_WINDOW_DAYS), to: today }).objective
    .map(({ activity, day }) => ({ id: activity.id, day, distanceKm: activity.distance!, durationMinutes: activity.duration,
      pace: activity.duration * 60 / activity.distance! }));
  const linkedWorkout = new Map<string, PlannedWorkout>();
  for (const workout of plan?.weeks.flatMap((week) => week.workouts) ?? []) {
    if (workout.linkedActivityId) linkedWorkout.set(workout.linkedActivityId, workout);
  }
  const medianDistance = median(runs.map((run) => run.distanceKm)) ?? 0;
  const medianPace = median(runs.map((run) => run.pace)) ?? 0;
  const longestByWeek = new Map<string, number>();
  for (const run of runs) {
    const week = pekiMondayOf(run.day);
    longestByWeek.set(week, Math.max(longestByWeek.get(week) ?? 0, run.distanceKm));
  }
  type Sample = { pace: number; linked: boolean; day: string };
  const easy: Sample[] = [], long: Sample[] = [], general: Sample[] = [];
  let excludedPossiblyHard = 0;
  for (const run of runs) {
    const workout = linkedWorkout.get(run.id);
    if (workout) {
      const hardFeedback = workout.feedback && (workout.feedback.rpe > 6 || workout.feedback.pain !== "none");
      if (hardFeedback || (workout.kind !== "easy" && workout.kind !== "long")) { excludedPossiblyHard++; continue; }
      (workout.kind === "long" ? long : easy).push({ pace: run.pace, linked: true, day: run.day });
      continue;
    }
    const isLong = run.distanceKm === longestByWeek.get(pekiMondayOf(run.day)) &&
      run.distanceKm >= medianDistance * 1.3 && run.durationMinutes >= 60;
    if (isLong) { long.push({ pace: run.pace, linked: false, day: run.day }); continue; }
    if (medianPace > 0 && run.pace < medianPace * 0.92) { excludedPossiblyHard++; continue; }
    general.push({ pace: run.pace, linked: false, day: run.day });
  }
  const weekCount = new Set(runs.map((run) => pekiMondayOf(run.day))).size;
  const base = { windowDays: OBSERVED_PACE_WINDOW_DAYS, suitableRunCount: runs.length, weekCount, excludedPossiblyHard };
  const insufficient = (reason: ObservedPaceReason): ObservedPaceResult => ({ status: "insufficient", reason, easy: null, long: null, general: null, ...base });
  const usable = [...easy, ...general, ...long];
  if (recoverySignal(plan, today)) return insufficient("recovery_signal");
  if (usable.length < MIN_RUNS) return insufficient("too_few_runs");
  if (new Set(usable.map((run) => pekiMondayOf(run.day))).size < MIN_WEEKS) return insufficient("too_few_weeks");
  if (!runs.some((run) => run.day >= pekiAddDays(today, -RECENT_DAYS))) return insufficient("no_recent_run");
  const range = (items: Sample[], minimum: number): ObservedPaceRange | null => items.length < minimum ? null : ({
    band: band(items.map((item) => item.pace)), runCount: items.length, linkedCount: items.filter((item) => item.linked).length,
  });
  const result = { easy: range(easy, MIN_RANGE_RUNS), long: range(long, MIN_RANGE_RUNS), general: range(general, MIN_GENERAL_RUNS) };
  if (!result.easy && !result.long && !result.general) return insufficient("too_few_runs");
  return { status: "observed", reason: "ready", ...result, ...base };
}
