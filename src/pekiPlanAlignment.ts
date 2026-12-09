import { halfKmWithinCap, rebalanceWeekToHalfKm, type PekiPlan, type PlannedWorkout } from "./pekiEngine.ts";

export type HalfKmAlignmentChange = { workoutId: string; date: string; kind: PlannedWorkout["kind"]; beforeKm: number; afterKm: number };
export type HalfKmAlignmentPreview = { plan: PekiPlan; changes: HalfKmAlignmentChange[] };

/**
 * Preview-only helper for plans created before engine 1.2.0. It is deliberately not wired to the UI and never
 * persists anything: a future, explicitly confirmed action can show `changes` and save `plan` through the
 * existing compare-and-swap save. Rules:
 * - only future (`date > today`) planned easy/long/quality sessions with a distance are touched;
 * - completed, missed, past, race-day and time-based sessions stay exactly as stored;
 * - a long run is never lengthened, and a week's adjustable total never increases.
 */
export function previewHalfKmAlignment(plan: PekiPlan, today: string): HalfKmAlignmentPreview {
  const changes: HalfKmAlignmentChange[] = [];
  const weeks = plan.weeks.map((week) => {
    const adjustable = (workout: PlannedWorkout) => workout.status === "planned" && workout.date > today &&
      (workout.kind === "easy" || workout.kind === "long" || workout.kind === "quality") &&
      Number.isFinite(workout.distanceKm) && workout.distanceKm > 0;
    const candidates = week.workouts.filter(adjustable);
    if (!candidates.length) return week;
    const unroundedTotal = candidates.reduce((sum, workout) => sum + workout.distanceKm, 0);
    const next = new Map<string, number>();
    let fixedKm = 0;
    for (const workout of candidates.filter((item) => item.kind === "long")) {
      const rounded = halfKmWithinCap(workout.distanceKm, workout.distanceKm);
      next.set(workout.id, rounded);
      fixedKm += rounded;
    }
    const flexible = candidates.filter((item) => item.kind !== "long");
    const rounded = rebalanceWeekToHalfKm(flexible.map((item) => item.distanceKm), fixedKm, unroundedTotal);
    flexible.forEach((workout, index) => next.set(workout.id, rounded[index]));
    let delta = 0, changed = false;
    const workouts = week.workouts.map((workout) => {
      const afterKm = next.get(workout.id);
      if (afterKm === undefined || afterKm === workout.distanceKm) return workout;
      delta += afterKm - workout.distanceKm; changed = true;
      changes.push({ workoutId: workout.id, date: workout.date, kind: workout.kind, beforeKm: workout.distanceKm, afterKm });
      return { ...workout, distanceKm: afterKm };
    });
    return !changed ? week : { ...week, workouts, plannedKm: Math.round((week.plannedKm + delta) * 10) / 10 };
  });
  return { plan: changes.length ? { ...plan, weeks } : plan, changes };
}
