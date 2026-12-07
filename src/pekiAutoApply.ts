import type { PekiAdaptationProposal } from "./pekiAdaptation.ts";
import type { SavedPekiState } from "./pekiState.ts";

/** Server opt-in is exact-match only; absent, malformed or any other value means off. */
export function automaticAdaptationServerEnabled(value: string | undefined): boolean {
  return value === "true";
}

export type PekiAdaptationTrigger =
  | "app_open"
  | "activity_saved"
  | "workout_feedback"
  | "workout_missed"
  | "sport_saved"
  | "scheduled_review";

/** Build only a narrow, single-workout change from the fresh server-generated proposal. */
export function preparePekiAppliedState(
  current: SavedPekiState,
  proposal: PekiAdaptationProposal,
  nowIso: string,
): SavedPekiState | null {
  if (!current.plan.profile.automaticAdaptationEnabled) return null;
  if (proposal.ruleVersion !== "6.10.9.2" || proposal.targetStatusAtPreview !== "planned") return null;
  if (current.plan.createdAt !== proposal.basePlanVersion) return null;
  if (current.plan.adjustments.some((item) => item.id === proposal.idempotencyKey)) return null;

  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(nowIso));
  const weeks = structuredClone(current.plan.weeks);
  const matches = weeks.flatMap((week, weekIndex) => week.workouts.map((workout, workoutIndex) => ({ week, weekIndex, workout, workoutIndex })))
    .filter((item) => item.workout.id === proposal.targetWorkoutId);
  if (matches.length !== 1) return null;

  const { week, workout, weekIndex, workoutIndex } = matches[0];
  if (workout.status !== "planned" || workout.date <= today || workout.date !== proposal.before.date) return null;
  if (workout.distanceKm !== proposal.before.distanceKm || workout.effort !== proposal.before.effort) return null;
  if ((workout.durationMinutes ?? null) !== (proposal.before.durationMinutes ?? null)) return null;
  if (workout.kind === "race" || week.phase === "race") return null;

  const nextWorkout = { ...workout };
  const next = proposal.after;
  if (!Number.isFinite(next.distanceKm) || next.distanceKm < 0 || next.distanceKm > 100) return null;
  if (next.durationMinutes !== undefined && (!Number.isFinite(next.durationMinutes) || next.durationMinutes < 0 || next.durationMinutes > 600)) return null;
  if (workout.distanceKm > 0 && next.durationMinutes !== undefined && workout.durationMinutes !== undefined &&
      next.distanceKm > workout.distanceKm && next.durationMinutes < workout.durationMinutes) return null;
  if (workout.distanceKm === 0 && next.distanceKm !== 0) return null;

  nextWorkout.date = next.date;
  nextWorkout.distanceKm = next.distanceKm;
  nextWorkout.effort = next.effort;
  if (next.durationMinutes !== undefined) nextWorkout.durationMinutes = next.durationMinutes;
  if (next.runWalkIntervals !== undefined) {
    if (next.runWalkIntervals === null || next.runWalkIntervals === "") delete nextWorkout.runWalkIntervals;
    else nextWorkout.runWalkIntervals = next.runWalkIntervals;
  }
  if (next.paceSecondsPerKm !== undefined) nextWorkout.paceSecondsPerKm = next.paceSecondsPerKm;
  const deltaKm = Math.round((nextWorkout.distanceKm - workout.distanceKm) * 10) / 10;
  if (proposal.action === "progress_long_run" &&
      (deltaKm < 0 || deltaKm > 0.5 || !["base", "build"].includes(week.phase))) return null;
  if (proposal.action !== "progress_long_run" && deltaKm > 0) return null;
  if (proposal.action === "redistribute_remaining" && next.date.slice(0, 10) !== workout.date.slice(0, 10)) {
    const monday = (day: string) => {
      const date = new Date(day + "T00:00:00.000Z");
      date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
      return date.toISOString().slice(0, 10);
    };
    if (monday(next.date) !== monday(workout.date)) return null;
  }

  const target = weeks[weekIndex].workouts[workoutIndex];
  weeks[weekIndex] = {
    ...weeks[weekIndex],
    plannedKm: Math.round(Math.max(0, weeks[weekIndex].plannedKm + deltaKm) * 10) / 10,
    workouts: weeks[weekIndex].workouts.map((item, index) => index === workoutIndex ? nextWorkout : item),
  };

  const eventChange = JSON.stringify({
    targetWorkoutId: proposal.targetWorkoutId,
    action: proposal.action,
    before: proposal.before,
    after: proposal.after,
    ruleVersion: proposal.ruleVersion,
    dataBasisKeys: proposal.dataBasisKeys,
    heuristicKeys: proposal.heuristicKeys,
    evidenceClaimIds: proposal.evidenceClaimIds,
  });
  return {
    ...current,
    plan: {
      ...current.plan,
      weeks,
      adjustments: [...current.plan.adjustments, {
        id: proposal.idempotencyKey,
        createdAt: nowIso,
        reason: proposal.reasonKey,
        change: eventChange,
      }],
    },
  };
}
