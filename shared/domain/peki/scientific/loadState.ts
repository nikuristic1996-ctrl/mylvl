import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan, PlannedWorkout } from "../pekiEngine.ts";
import { pekiAddDays, pekiMondayOf } from "../pekiRunEligibility.ts";
import { H } from "./config.ts";
import { isProtectedWeek, reductionAnsweredUntil } from "./evidence.ts";
import { negativeFeedback } from "./protection.ts";
import { canonicalRuns } from "./observation.ts";
import { effectiveBasis, storedBasis, type StoredBasis } from "./package2Core.ts";

/**
 * Shared load model, stage 2 (docs/scientific-training/CP_SCIENTIFIC_LOAD_MODEL_STAGE2.md, rules R1–R3): the ONE sustained
 * training load of a plan. The basis review (Package 2), the progression (Package 3), the capacity check (Package 1), the
 * plan check and the server validation all read it from here.
 *
 * COMPUTED, never stored: it follows from the runs, the feedback and the confirmed changes of the plan. The basis in the
 * plan is this state at the last confirmed change, so reading an old plan needs no migration.
 *
 * R1  Sustained is what was reached and tolerated in at least two regular weeks. Deload, taper, race and partial weeks
 *     count neither way; a week with a missed or shortened unit counts only with the minutes really run and never lowers
 *     the state.
 * R2  The state falls only through a confirmed reduction (basis review `lower`/`interruption`, progression `reduce` or one
 *     run less). Weeks before that reduction are answered and no longer count.
 * R3  A confirmed step is part of the state as soon as it was run and tolerated twice – no separate adoption.
 */
export type LoadWeek = {
  monday: string; protected: boolean; plannedMinutes: number;
  /** Minutes run in the calendar week (every trusted, deduplicated run, linked or not). */
  doneMinutes: number;
  /** Minutes that count for the state (normal deviations up to +10 % count as planned). */
  countedMinutes: number;
  longMinutes?: number; longKm?: number; runs: number; qualityMinutes: number; tolerated: boolean;
};
export type LoadState = {
  /** Stored basis with every sustained increase taken over (at most +10 % per confirmed change, H.*Factor / SW-P2-02). */
  basis: StoredBasis;
  /** Effective values: what plan and corridor may use (never above the currently evidenced load after a reduction). */
  weeklyMinutes?: number; d30Minutes?: number; l30Km?: number;
  /** Runs per week and quality minutes sustained in the plan (information; undefined before two regular weeks). */
  runs?: number; qualityMinutes?: number;
  /** The load before a confirmed reduction while it has not been reached again (orientation, never a dose). */
  earlier?: { weeklyMinutes?: number; d30Minutes?: number };
  /** Regular weeks since the last confirmed reduction, most recent first. */
  weeks: LoadWeek[];
};

/** Same +10 % as the basis review (SW-P2-02) and the personal long-run factor. */
const MAX_TAKEOVER = 1.10;
/** Normal deviation of a planned week (SW-P3-11): counts as planned, more is an additional load. */
const NORMAL_DEVIATION = 1.10;
/** Weeks looked back for a repeated load [P]: two regular blocks with their deload weeks. */
const WINDOW_WEEKS = 8;
const REPEATS = H.longRunReferenceRepeats.value;

const workoutsOf = (plan: PekiPlan): PlannedWorkout[] => (plan.weeks ?? []).flatMap((week) => week.workouts ?? []);
const repeated = (values: Array<number | undefined>) => values.filter((v): v is number => v !== undefined).sort((a, b) => b - a)[REPEATS - 1];
const round1 = (v: number) => Math.round(v * 10) / 10;
const counted = (done: number, planned: number) => done > planned * NORMAL_DEVIATION + 1 ? done : Math.min(done, planned);

/** Complete calendar weeks of the plan before `today`, most recent first (the partial week of the plan start is left out). */
export function loadWeeks(plan: PekiPlan, activities: Activity[], today: string, from?: string): LoadWeek[] {
  const start = plan.scientific!.today;
  const first = pekiMondayOf(start) === start ? start : pekiAddDays(pekiMondayOf(start), 7);
  const since = [first, from ?? first, pekiAddDays(pekiMondayOf(today), -7 * WINDOW_WEEKS)].sort().pop()!;
  const { runs, byId } = canonicalRuns(activities, since, today);
  const minutesByWeek = new Map<string, number>();
  for (const run of runs) minutesByWeek.set(pekiMondayOf(run.day), (minutesByWeek.get(pekiMondayOf(run.day)) ?? 0) + run.minutes);
  const trainingWeeks = new Set(runs.filter((r) => r.trainingOnly).map((r) => pekiMondayOf(r.day)));
  const out: LoadWeek[] = [];
  for (let monday = pekiAddDays(pekiMondayOf(today), -7); monday >= since; monday = pekiAddDays(monday, -7)) {
    const units = workoutsOf(plan).filter((w) => w.scientific && w.kind !== "race" && pekiMondayOf(w.date) === monday);
    const done = units.filter((w) => w.status === "completed");
    const plannedMinutes = units.reduce((s, w) => s + w.scientific!.durationSeconds / 60, 0);
    const doneMinutes = minutesByWeek.get(monday) ?? 0;
    const long = done.filter((w) => w.kind === "long" && w.linkedActivityId && w.feedback && !negativeFeedback(w)).map((w) => {
      const a = byId.get(w.linkedActivityId!);
      if (!a || a.trainingOnly) return null;
      const minutes = counted(a.minutes, w.scientific!.durationSeconds / 60);
      return { minutes, km: a.km !== undefined ? a.km * minutes / a.minutes : undefined };
    }).filter((x): x is { minutes: number; km: number | undefined } => x !== null).sort((x, y) => y.minutes - x.minutes)[0];
    out.push({
      monday, protected: isProtectedWeek(plan, monday), plannedMinutes, doneMinutes, countedMinutes: counted(doneMinutes, plannedMinutes),
      ...(long ? { longMinutes: long.minutes, ...(long.km !== undefined ? { longKm: long.km } : {}) } : {}),
      runs: done.length, qualityMinutes: done.reduce((s, w) => s + (w.scientific!.qualityWorkSeconds ?? 0) / 60, 0),
      tolerated: !trainingWeeks.has(monday) && done.some((w) => w.feedback) && !units.some((w) => w.feedback && negativeFeedback(w)),
    });
  }
  return out;
}

/** Raises `value` to the sustained load, at most by the take-over cap; never lowers it. */
const takeOver = (value: number | undefined, sustained: number | undefined) => value === undefined || sustained === undefined || sustained <= value + 0.5 ? value
  : round1(Math.min(sustained, value * MAX_TAKEOVER));
/** Weekly minutes are stored whole and rounded down, so the +10 % is never exceeded by rounding. */
const wholeMinutes = (next: number | undefined, stored: number | undefined) => next === undefined || next === stored ? next : Math.max(stored ?? 0, Math.floor(next));

export function loadState(plan: PekiPlan, activities: Activity[], today: string): LoadState {
  const stored = storedBasis(plan);
  const weeks = loadWeeks(plan, activities, today, reductionAnsweredUntil(plan) ?? undefined).filter((w) => !w.protected && w.plannedMinutes > 0);
  const good = weeks.filter((w) => w.tolerated);
  const weekly = repeated(good.map((w) => w.countedMinutes)), long = repeated(good.map((w) => w.longMinutes)), km = repeated(good.map((w) => w.longKm));
  const basis: StoredBasis = { ...stored };
  if (stored.level !== "R") {
    // After a reduction the currently evidenced load rises first; it ends as soon as it reaches the earlier load again.
    if (stored.currentWeeklyMinutes !== undefined) {
      const next = wholeMinutes(takeOver(stored.currentWeeklyMinutes, weekly), stored.currentWeeklyMinutes)!;
      if (stored.weeklyMinutes !== undefined && next >= stored.weeklyMinutes) delete basis.currentWeeklyMinutes; else basis.currentWeeklyMinutes = next;
    } else basis.weeklyMinutes = wholeMinutes(takeOver(stored.weeklyMinutes, weekly), stored.weeklyMinutes);
    if (stored.currentD30Minutes !== undefined) {
      const next = takeOver(stored.currentD30Minutes, long)!;
      if (stored.d30Minutes !== undefined && next >= stored.d30Minutes) delete basis.currentD30Minutes; else basis.currentD30Minutes = next;
    } else basis.d30Minutes = takeOver(stored.d30Minutes, long);
    basis.l30Km = stored.l30Km === undefined || km === undefined || km <= stored.l30Km ? stored.l30Km : Math.round(Math.min(km, stored.l30Km * MAX_TAKEOVER) * 100) / 100;
  }
  const eff = effectiveBasis(basis);
  const runs = repeated(good.map((w) => w.runs)), quality = repeated(good.map((w) => w.qualityMinutes));
  const earlier = basis.currentWeeklyMinutes !== undefined || basis.currentD30Minutes !== undefined
    ? { ...(basis.weeklyMinutes !== undefined ? { weeklyMinutes: basis.weeklyMinutes } : {}), ...(basis.d30Minutes !== undefined ? { d30Minutes: basis.d30Minutes } : {}) } : undefined;
  return { basis, weeklyMinutes: eff.weeklyMinutes, d30Minutes: eff.d30Minutes, l30Km: eff.l30Km, ...(runs !== undefined ? { runs } : {}),
    ...(quality !== undefined ? { qualityMinutes: round1(quality) } : {}), ...(earlier ? { earlier } : {}), weeks };
}
/** Whether the state differs from what the plan stores (something sustained that is not yet part of the plan). */
export const loadStateChanged = (plan: PekiPlan, state: LoadState) => {
  const a = storedBasis(plan), b = state.basis;
  return a.weeklyMinutes !== b.weeklyMinutes || a.d30Minutes !== b.d30Minutes || a.l30Km !== b.l30Km || a.currentWeeklyMinutes !== b.currentWeeklyMinutes || a.currentD30Minutes !== b.currentD30Minutes;
};
