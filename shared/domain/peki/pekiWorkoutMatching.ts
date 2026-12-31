import type { Activity } from "../activity/activity.ts";
import type { PekiPlan, PlannedWorkout } from "./pekiEngine.ts";
import { pekiAddDays, pekiLocalDay, selectPekiRuns } from "./pekiRunEligibility.ts";

/**
 * Phase 6.16: suggestions for linking completed runs to planned PEKI workouts.
 *
 * Read-only helper. It never completes a workout; the user confirms each link and
 * gives feedback in the existing reflection dialog. Runs come from the shared
 * eligibility module (the same one used by analysis, paces and the server
 * adaptation), so unresolved or possible duplicates are never offered and a run
 * that appears in MYLVL and Garmin is offered once. Garmin history imports without
 * EXP are included; linking never creates an activity or EXP.
 *
 * Matching uses only the existing ±1 day convention of the adaptive logic. Distance
 * and duration only order the candidates and are shown to the user; no new
 * acceptance threshold is introduced.
 */
export const MATCH_WINDOW_DAYS = 14;
const DAY = 86_400_000;

export type WorkoutMatchCandidate = {
  workoutId: string;
  workoutDate: string;
  kind: PlannedWorkout["kind"];
  plannedKm: number;
  plannedMinutes: number | null;
  dayOffset: number;
};
export type WorkoutMatchSuggestion = {
  activityId: string;
  day: string;
  distanceKm: number;
  durationMinutes: number;
  origin: "garmin_history" | "mylvl";
  /** "single": one run, one workout, nothing competing. "choose": the user must pick. */
  status: "single" | "choose";
  candidates: WorkoutMatchCandidate[];
};
export type WorkoutMatchResult = {
  suggestions: WorkoutMatchSuggestion[];
  /** Runs in the window held back until a possible duplicate is resolved. */
  heldBackDuplicates: number;
};

const dayDiff = (a: string, b: string) => Math.round((Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) / DAY);
/** Relative distance (or duration for time-based sessions) deviation; only for ordering. */
function deviation(workout: PlannedWorkout, distanceKm: number, durationMinutes: number): number {
  if (workout.distanceKm > 0) return Math.abs(distanceKm - workout.distanceKm) / workout.distanceKm;
  if (workout.durationMinutes && workout.durationMinutes > 0) return Math.abs(durationMinutes - workout.durationMinutes) / workout.durationMinutes;
  return 1;
}

/** Ids already linked anywhere in the plan (MYLVL activity ids or "garmin-import:" ids). */
export function linkedActivityIds(plan: PekiPlan | null | undefined): Set<string> {
  return new Set((plan?.weeks ?? []).flatMap((week) => week.workouts.map((workout) => workout.linkedActivityId)
    .filter((id): id is string => Boolean(id))));
}
/** Also the runs linked to a replaced plan: after a plan switch or the way back no run counts for a second session. */
const usedActivityIds = (plan: PekiPlan, history: readonly PekiPlan[]) => new Set([plan, ...history].flatMap((p) => [...linkedActivityIds(p)]));

const isScientific = (plan: PekiPlan) => Boolean((plan as { scientific?: unknown }).scientific) || /^2\./.test(String(plan.engineVersion ?? ""));

/**
 * Phase 9.5d.6a: a scientific 2.x plan records a Garmin history link only after the server guard
 * (supabase/proposals/peki_scientific_server_9_5d5.sql, peki_guard_scientific_state) has checked the user's import row.
 * Besides the eligibility rules shared with `selectPekiRuns`, the guard is stricter in one point: ANY MYLVL run of the
 * same Europe/Zurich day that is not rejected/demo and not merged with a Garmin record, and that looks like the same
 * run (same tolerances as `probableSameRun`), holds the import back – also an unconfirmed one. Such imports are not
 * offered for 2.x plans, so the user never picks a link the server refuses; they still count as training history.
 */
export function scientificGarminLinkHeldBack(plan: PekiPlan | null | undefined, activities: Activity[], activityId: string): boolean {
  if (!plan || !isScientific(plan) || !activityId.startsWith("garmin-import:")) return false;
  const run = activities.find((item) => item.id === activityId);
  const day = run ? pekiLocalDay(run.date) : null;
  if (!run || !day || !Number.isFinite(run.distance) || !Number.isFinite(run.duration)) return true;
  const km = run.distance!, minutes = run.duration;
  return activities.some((other) => !other.id.startsWith("garmin-import:") && String(other.type).toLowerCase() === "running" &&
    !other.demo && other.validationStatus !== "rejected" && other.validationStatus !== "demo" &&
    other.providerDetails?.linkConfirmed !== true && pekiLocalDay(other.date) === day && Number.isFinite(other.distance) &&
    Math.abs(other.distance! - km) <= Math.max(0.15, 0.03 * Math.max(other.distance!, km)) &&
    Math.abs(other.duration - minutes) <= Math.max(2, 0.05 * Math.max(other.duration, minutes)));
}

export function suggestWorkoutMatches(plan: PekiPlan | null | undefined, activities: Activity[], today: string, history: readonly PekiPlan[] = []): WorkoutMatchResult {
  if (!plan) return { suggestions: [], heldBackDuplicates: 0 };
  const linked = usedActivityIds(plan, history);
  const selection = selectPekiRuns(activities, { from: pekiAddDays(today, -MATCH_WINDOW_DAYS), to: today });
  const heldBackDuplicates = selection.decisions.filter((item) =>
    item.reason === "possible_same_run" || item.reason === "unresolved_duplicate").length;
  const runs = selection.used.filter(({ activity }) => !linked.has(activity.id) && !scientificGarminLinkHeldBack(plan, activities, activity.id));
  const open = plan.weeks.flatMap((week) => week.workouts)
    .filter((workout) => workout.status === "planned" && !workout.linkedActivityId && /^\d{4}-\d{2}-\d{2}$/.test(workout.date) && workout.date <= pekiAddDays(today, 1));

  const byRun = runs.map(({ activity, day }) => {
    const distanceKm = activity.distance!, durationMinutes = activity.duration;
    const candidates = open
      .map((workout) => ({ workout, offset: dayDiff(day, workout.date) }))
      .filter(({ offset }) => Math.abs(offset) <= 1)
      .sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset) ||
        deviation(a.workout, distanceKm, durationMinutes) - deviation(b.workout, distanceKm, durationMinutes) ||
        a.workout.id.localeCompare(b.workout.id))
      .map(({ workout, offset }): WorkoutMatchCandidate => ({
        workoutId: workout.id, workoutDate: workout.date, kind: workout.kind, plannedKm: workout.distanceKm,
        plannedMinutes: workout.durationMinutes ?? null, dayOffset: offset,
      }));
    return { activity, day, distanceKm, durationMinutes, candidates };
  }).filter((item) => item.candidates.length > 0);

  const claims = new Map<string, number>();
  for (const item of byRun) for (const candidate of item.candidates) claims.set(candidate.workoutId, (claims.get(candidate.workoutId) ?? 0) + 1);
  const suggestions = byRun.map((item): WorkoutMatchSuggestion => ({
    activityId: item.activity.id, day: item.day, distanceKm: item.distanceKm, durationMinutes: item.durationMinutes,
    origin: item.activity.id.startsWith("garmin-import:") ? "garmin_history" : "mylvl",
    status: item.candidates.length === 1 && claims.get(item.candidates[0].workoutId) === 1 ? "single" : "choose",
    candidates: item.candidates,
  })).sort((a, b) => b.day.localeCompare(a.day) || a.activityId.localeCompare(b.activityId));
  return { suggestions, heldBackDuplicates };
}

/** A link may be saved only for an eligible, unlinked run and an open planned workout. */
export function canLinkRun(plan: PekiPlan | null | undefined, activities: Activity[], activityId: string, workoutId: string, today: string, history: readonly PekiPlan[] = []): boolean {
  if (!plan || !activityId || !workoutId) return false;
  if (usedActivityIds(plan, history).has(activityId) || scientificGarminLinkHeldBack(plan, activities, activityId)) return false;
  const workout = plan.weeks.flatMap((week) => week.workouts).find((item) => item.id === workoutId);
  if (!workout || workout.status !== "planned" || workout.linkedActivityId) return false;
  const used = selectPekiRuns(activities, { from: pekiAddDays(today, -366), to: today }).used;
  return used.some(({ activity }) => activity.id === activityId);
}
