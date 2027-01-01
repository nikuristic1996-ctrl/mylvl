import type { Activity } from "../activity/activity.ts";
import type { PekiObservedTraining } from "./pekiEngine.ts";
import { pekiAddDays, pekiMondayOf, selectPekiRuns } from "./pekiRunEligibility.ts";

/**
 * Recorded training used by plan generation (engine 1.2.0). Same eligibility and deduplication as the analysis
 * and the Edge Function. Volume comes from the last six weeks; `consistentWeeks` counts completed past calendar
 * weeks of the last twelve with at least two trusted runs, so the current and future weeks never count.
 */
export function deriveObservedTraining(activities: Activity[], today: string): PekiObservedTraining | undefined {
  const runs = selectPekiRuns(activities, { from: pekiAddDays(today, -42), to: today }).objective;
  const weeks = new Set(runs.map(({ day }) => pekiMondayOf(day)));
  if (runs.length < 4 || weeks.size < 3) return undefined;
  const thisMonday = pekiMondayOf(today);
  const history = selectPekiRuns(activities, { from: pekiAddDays(thisMonday, -84), to: pekiAddDays(thisMonday, -1) }).objective;
  const perWeek = new Map<string, number>();
  for (const { day } of history) perWeek.set(pekiMondayOf(day), (perWeek.get(pekiMondayOf(day)) ?? 0) + 1);
  const consistentWeeks = Math.min(12, [...perWeek.values()].filter((count) => count >= 2).length);
  return { weeklyKm: Math.round(runs.reduce((sum, run) => sum + (run.activity.distance ?? 0), 0) / 6 * 10) / 10,
    longestKm: Math.max(...runs.map((run) => run.activity.distance ?? 0)), runCount: runs.length, distinctWeeks: weeks.size, asOf: today, quality: "trusted",
    consistentWeeks };
}
