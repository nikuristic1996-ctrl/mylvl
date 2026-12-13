import type { PekiPlan, PlannedWorkout } from "./pekiEngine.ts";
import type { SavedPekiState } from "./pekiState.ts";
import { pekiLocalDay } from "./pekiRunEligibility.ts";

/**
 * Phase 6.17: checked plan actions for the user's own save path.
 *
 * Every change of workout status in the browser goes through these functions, and
 * `checkStatusTransitions` re-checks a complete next state right before it is sent to
 * `peki_save_coach_state`. Dates are compared as calendar days in the PEKI time zone
 * (Europe/Zurich), the same day the server uses.
 */
export type PlanActionError = "not_found" | "not_planned" | "not_missed" | "future_workout" | "linked_or_reviewed" | "invalid_time" | "plan_identity_changed";
export class PekiPlanActionError extends Error {
  readonly code: PlanActionError;
  constructor(code: PlanActionError) { super(code); this.code = code; this.name = "PekiPlanActionError"; }
}

const allWorkouts = (plan: PekiPlan): PlannedWorkout[] => plan.weeks.flatMap((week) => week.workouts);
const todayOf = (now: string): string => {
  const day = pekiLocalDay(now);
  if (!day) throw new PekiPlanActionError("invalid_time");
  return day;
};
const find = (plan: PekiPlan, workoutId: string): PlannedWorkout => {
  const workout = allWorkouts(plan).find((item) => item.id === workoutId);
  if (!workout) throw new PekiPlanActionError("not_found");
  return workout;
};
function withWorkout(state: SavedPekiState, workoutId: string, update: (workout: PlannedWorkout) => PlannedWorkout,
  adjustment: { createdAt: string; reason: string; change: string }, id: string): SavedPekiState {
  return {
    ...state,
    plan: {
      ...state.plan,
      weeks: state.plan.weeks.map((week) => ({ ...week, workouts: week.workouts.map((item) => item.id === workoutId ? update(item) : item) })),
      adjustments: [...state.plan.adjustments, { id, ...adjustment }],
    },
  };
}

/** Whether a workout may be marked missed today (UI and save path use the same rule). */
export function canMarkMissed(workout: PlannedWorkout, today: string): boolean {
  return workout.status === "planned" && !workout.linkedActivityId && !workout.feedback && workout.date <= today;
}
/** Whether a missed workout may be restored to planned. */
export function canUndoMissed(workout: PlannedWorkout): boolean {
  return workout.status === "missed" && !workout.linkedActivityId && !workout.feedback;
}

export function markWorkoutMissed(state: SavedPekiState, workoutId: string, now: string, change: string, id: string): SavedPekiState {
  const today = todayOf(now);
  const workout = find(state.plan, workoutId);
  if (workout.status !== "planned") throw new PekiPlanActionError("not_planned");
  if (workout.linkedActivityId || workout.feedback) throw new PekiPlanActionError("linked_or_reviewed");
  if (workout.date > today) throw new PekiPlanActionError("future_workout");
  return withWorkout(state, workoutId, (item) => ({ ...item, status: "missed" }), { createdAt: now, reason: "missed", change }, id);
}

/** Restores an accidentally missed workout. Completed or linked workouts are never touched. */
export function undoWorkoutMissed(state: SavedPekiState, workoutId: string, now: string, id: string): SavedPekiState {
  todayOf(now);
  const workout = find(state.plan, workoutId);
  if (workout.status !== "missed") throw new PekiPlanActionError("not_missed");
  if (!canUndoMissed(workout)) throw new PekiPlanActionError("linked_or_reviewed");
  return withWorkout(state, workoutId, (item) => ({ ...item, status: "planned" }),
    { createdAt: now, reason: "missed_undone", change: "Missed mark removed by the user; the workout is planned again." }, id);
}

/**
 * Final check of a complete next state before it is saved: no workout may newly become
 * "missed" in the future, and no completed or linked workout may lose its status, link or
 * feedback. Existing entries (also an earlier wrong future "missed") stay saveable so the
 * user can repair them.
 */
export function checkStatusTransitions(previous: SavedPekiState | null, next: SavedPekiState, now: string): PlanActionError | null {
  if (!previous) return null;
  // Phase 6.18: the plan identity (planId, createdAt) changes only through an explicit plan
  // replacement; the database trigger peki_guard_plan_identity enforces the same rule.
  if (!samePekiPlanIdentityFields(previous.plan, next.plan)) return isPekiPlanReplacement(previous, next) ? null : "plan_identity_changed";
  const today = todayOf(now);
  const before = new Map(allWorkouts(previous.plan).map((workout) => [workout.id, workout]));
  for (const workout of allWorkouts(next.plan)) {
    const old = before.get(workout.id);
    if (!old) continue;
    if (workout.status === "missed" && old.status !== "missed" && workout.date > today) return "future_workout";
    if (old.status === "completed" && (workout.status !== "completed" || workout.linkedActivityId !== old.linkedActivityId ||
        JSON.stringify(workout.feedback) !== JSON.stringify(old.feedback))) return "linked_or_reviewed";
  }
  return null;
}

/** Plan identity as the database uses it: the immutable planId, or createdAt for plans saved before planId existed. */
export function pekiPlanIdentity(plan: PekiPlan): string {
  return plan.planId ? "id:" + plan.planId : "createdAt:" + plan.createdAt;
}

const samePekiPlanIdentityFields = (a: PekiPlan, b: PekiPlan): boolean =>
  (a.planId ?? null) === (b.planId ?? null) && a.createdAt === b.createdAt;

const canonical = (value: unknown): string => JSON.stringify(value, (_key, item) =>
  item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);

/**
 * An explicit plan replacement, as the database accepts it: the previous plan is archived
 * unchanged at the end of the history, the rest of the history is unchanged, the new plan has
 * a new identity (a planId of its own) and starts fresh (no adjustments, every workout planned
 * without feedback or link). A normal edit never has this shape.
 */
export function isPekiPlanReplacement(previous: SavedPekiState, next: SavedPekiState): boolean {
  const oldHistory = previous.history ?? [];
  const history = next.history ?? [];
  if (history.length !== oldHistory.length + 1 || canonical(history) !== canonical([...oldHistory, previous.plan])) return false;
  if (!next.plan.planId || pekiPlanIdentity(next.plan) === pekiPlanIdentity(previous.plan)) return false;
  if ((next.plan.adjustments ?? []).length !== 0) return false;
  return allWorkouts(next.plan).every((workout) => workout.status === "planned" && workout.feedback === undefined && workout.linkedActivityId === undefined);
}
