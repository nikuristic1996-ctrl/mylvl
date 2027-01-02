import type { Activity } from "../../../shared/domain/activity/activity.ts";
import type { PlannedWorkout, TrainingWeek } from "../../../shared/domain/peki/pekiEngine.ts";
import type { PlanEstimate } from "../../../shared/domain/peki/scientific/trainingPace.ts";
import { shownWeekKm } from "./pekiDisplay.ts";
import { sessionType, workoutStructure, type SessionType } from "./workoutStructure.ts";

/** The run linked to a completed session, with its recorded time and distance (never the planned values). */
export function linkedRun(workout: PlannedWorkout, activities: readonly Activity[]): { minutes: number; km: number | null } | null {
  if (workout.status !== "completed" || !workout.linkedActivityId) return null;
  const run = activities.find((a) => a.id === workout.linkedActivityId);
  return run && run.duration > 0 ? { minutes: run.duration, km: run.distance && run.distance > 0 ? run.distance : null } : null;
}

export type WeekUnit = { id: string; date: string; title: string; type: SessionType; minutes: number | null; km: { value: number; estimated: boolean } | null };
export type WeekOverview = {
  units: number; completed: number; missed: number;
  /** Planned time; null when the plan gives distances only. */
  minutes: number | null;
  km: { value: number; max?: number; estimated: boolean; rough?: boolean } | null;
  actual: { runs: number; minutes: number; km: number | null } | null;
  /** Completed sessions without a linked run: their time and distance are unknown. */
  unlinked: number;
  long: WeekUnit | null; quality: WeekUnit[];
  /** Faster running of the week in minutes and its share (existing estimate only). */
  intensive: { minutes: number; share: number } | null;
  recovery: boolean; taper: boolean; raceDate: string | null;
};
const LONG = new Set<SessionType>(["long", "longFast"]), FASTER = new Set<SessionType>(["intervals", "fartlek", "threshold", "tempo", "racePace", "strides", "progression", "controlled"]);
/** Recovery week: stored flag of the scientific engine, or the fixed week text of the earlier one. */
export const isRecoveryWeek = (week: Pick<TrainingWeek, "scientific" | "objective">) => week.scientific ? week.scientific.deload : /^Recovery week\./.test(week.objective ?? "");

/** Everything a week shows, kept apart: planned, estimated and really run. Pure; a preview has no `activities`. */
export function weekOverview(week: TrainingWeek, options: { estimate?: PlanEstimate | null; activities?: readonly Activity[]; scientific?: boolean; /** Past open sessions without a run (notDoneWorkouts). */ notDone?: ReadonlySet<string> } = {}): WeekOverview {
  const { estimate, activities } = options, list = week.workouts.filter((w) => !(week.startsOn > w.date || w.date > week.endsOn));
  const runs = list.filter((w) => w.kind !== "race" && sessionType(w) !== "rest"), race = list.find((w) => w.kind === "race");
  const unit = (w: PlannedWorkout): WeekUnit => {
    const e = estimate?.unit(w), s = workoutStructure(w);
    return { id: w.id, date: w.date, title: w.title, type: s.type, minutes: e ? e.minutes : s.source === "text" ? null : s.duration?.minutes ?? null, km: e ? { value: e.km, estimated: true } : s.distance && !s.distance.maxKm ? { value: s.distance.km, estimated: s.distance.estimated } : null };
  };
  const units = runs.map(unit), done = list.filter((w) => w.status === "completed");
  const linked = activities ? done.flatMap((w) => linkedRun(w, activities) ?? []) : [];
  const scientific = options.scientific ?? runs.some((w) => w.scientific), e = estimate && runs.length ? estimate.week(week) : null;
  const bands = runs.map((w) => w.scientific?.distanceBandKm);
  const km = e ? { value: e.km, estimated: true, ...(estimate!.rough ? { rough: true } : {}) }
    : scientific ? runs.length && bands.every((b) => b) ? { value: sum(bands.map((b) => b!.min)), max: sum(bands.map((b) => b!.max)), estimated: true } : null
      : shownWeekKm(runs, week) > 0 ? { value: shownWeekKm(runs, week), estimated: false } : null;
  const long = units.filter((u) => LONG.has(u.type)).sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0) || (b.km?.value ?? 0) - (a.km?.value ?? 0))[0] ?? null;
  return {
    units: list.length, completed: done.length, missed: list.filter((w) => w.status === "missed" || options.notDone?.has(w.id)).length,
    minutes: runs.length && runs.every((w) => (w.durationMinutes ?? 0) > 0) ? sum(runs.map((w) => w.durationMinutes!)) : null, km,
    actual: linked.length ? { runs: linked.length, minutes: sum(linked.map((r) => r.minutes)), km: linked.every((r) => r.km === null) ? null : sum(linked.map((r) => r.km ?? 0)) } : null,
    unlinked: activities ? done.length - linked.length : 0,
    long, quality: units.filter((u) => FASTER.has(u.type)), intensive: e && e.workMinutes ? { minutes: e.workMinutes, share: e.workShare } : null,
    recovery: isRecoveryWeek(week), taper: week.phase === "taper", raceDate: race?.date ?? null,
  };
}
const sum = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0) * 100) / 100;
