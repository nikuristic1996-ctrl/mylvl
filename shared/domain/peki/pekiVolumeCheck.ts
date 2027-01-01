import type { Activity } from "../activity/activity.ts";
import { PEKI_CLEARLY_LONGER_FACTOR, type PekiPlan, type PlannedWorkout } from "./pekiEngine.ts";
import { selectRunsOf } from "./pekiRunEligibility.ts";

/**
 * Phase 6.17: compares planned and recorded weekly running distance.
 *
 * Purely informational. It never changes the plan; it shows a compact note and, when the
 * week has no feedback yet, offers the existing reflection dialog to ask about fatigue and
 * pain. "Clearly over plan" reuses PEKI's existing per-session heuristic (more than 25 %
 * longer than planned, see coachAfterWorkout). It is a product heuristic, not a scientific
 * limit, and it is shown as such.
 */
export type WeekVolumeCheck = {
  weekNumber: number;
  startsOn: string;
  endsOn: string;
  state: "completed" | "current";
  plannedKm: number;
  /** Planned distance of sessions dated up to today (current week only; equals plannedKm for completed weeks). */
  plannedToDateKm: number;
  actualKm: number;
  runCount: number;
  clearlyOver: boolean;
  hasFeedback: boolean;
  /** An open planned workout of that week up to today, to ask for feedback; null if none. */
  askWorkoutId: string | null;
};

/**
 * What the note may say about the plan. Extra running never changes a plan by itself: the 1.x plan stays as it is, a 2.x plan
 * is looked at in the plan check, a development plan (stage 4, locked) in its weekly review – each only with a confirmation.
 */
export type VolumeNoteMode = "unchanged" | "plan_check" | "weekly_review";
export function volumeNoteMode(plan: Pick<PekiPlan, "scientific"> | null | undefined, scientificActive: boolean): VolumeNoteMode {
  if (!scientificActive || !plan?.scientific) return "unchanged";
  return plan.scientific.development ? "weekly_review" : "plan_check";
}

const round1 = (value: number) => Math.round(value * 10) / 10;
const sumKm = (workouts: PlannedWorkout[]) => workouts.reduce((sum, workout) => sum + Math.max(0, workout.distanceKm || 0), 0);

export function checkWeeklyVolume(plan: PekiPlan | null | undefined, activities: Activity[], today: string): WeekVolumeCheck[] {
  if (!plan) return [];
  const weeks = plan.weeks.filter((week) => /^\d{4}-\d{2}-\d{2}$/.test(week.startsOn) && /^\d{4}-\d{2}-\d{2}$/.test(week.endsOn));
  const current = weeks.find((week) => week.startsOn <= today && week.endsOn >= today);
  const lastCompleted = [...weeks].filter((week) => week.endsOn < today).sort((a, b) => b.endsOn.localeCompare(a.endsOn))[0];
  const result: WeekVolumeCheck[] = [];
  for (const [week, state] of [[lastCompleted, "completed"], [current, "current"]] as const) {
    if (!week) continue;
    const plannedKm = round1(sumKm(week.workouts.filter((workout) => workout.kind !== "race")));
    if (plannedKm <= 0) continue; // time-based plans have no distance to compare
    const to = state === "current" ? today : week.endsOn;
    const runs = selectRunsOf(plan)(activities, { from: week.startsOn, to }).used;
    const actualKm = round1(runs.reduce((sum, run) => sum + (run.activity.distance ?? 0), 0));
    const plannedToDateKm = state === "current" ? round1(sumKm(week.workouts.filter((workout) => workout.kind !== "race" && workout.date <= today))) : plannedKm;
    const ask = week.workouts.filter((workout) => workout.status === "planned" && !workout.feedback && workout.date <= today && workout.kind !== "race")
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    result.push({
      weekNumber: week.number, startsOn: week.startsOn, endsOn: week.endsOn, state, plannedKm, plannedToDateKm, actualKm,
      runCount: runs.length,
      clearlyOver: actualKm > plannedKm * PEKI_CLEARLY_LONGER_FACTOR,
      hasFeedback: week.workouts.some((workout) => Boolean(workout.feedback)),
      askWorkoutId: ask?.id ?? null,
    });
  }
  return result;
}
