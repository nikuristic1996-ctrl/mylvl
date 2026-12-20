// Phase 9.5d.2: synthetic fixtures for the scientific engine tests (no production data). Reference time is fixed.
import { pekiAddDays } from "../../shared/domain/peki/pekiRunEligibility.ts";

export const NOW = "2026-06-10T08:00:00.000Z"; // Wednesday, 10:00 Europe/Zurich (summer time)
export const TODAY = "2026-06-10";
export const day = (offset, from = TODAY) => pekiAddDays(from, offset);

let seq = 0;
/** A trusted synthetic run `offset` days from today (negative = past) at 07:00 local. */
export function run(offset, minutes, km, extra = {}) {
  seq += 1;
  return { id: `syn-run-${seq}-${offset}`, type: "running", date: day(offset) + "T05:00:00.000Z", duration: minutes, distance: km,
    source: "screenshot", validationStatus: "user_confirmed", ...extra };
}
/** Four observed weeks: `perWeek` runs of `minutes` (≈ 6 min/km) plus one long run per week. */
export function observedBase({ perWeek = 3, minutes = 40, longMinutes = 75, weeks = 4, startOffset = 1 } = {}) {
  const rows = [];
  for (let week = 0; week < weeks; week += 1) {
    const base = -(startOffset + week * 7);
    for (let i = 0; i < perWeek; i += 1) rows.push(run(base - i * 2, minutes, Math.round(minutes / 6 * 10) / 10));
    if (longMinutes) rows.push(run(base - 6, longMinutes, Math.round(longMinutes / 6.2 * 10) / 10));
  }
  return rows;
}
export const freshCheckIn = (recovery = "fresh", extra = {}) => ({ reportedAt: "2026-06-10T07:30:00.000Z", recovery, complaints: "none", ...extra });

export const GOALS = { "5k": 5, "10k": 10, hm: 21.0975, m: 42.195 };
export const EVENT_WEEKS = { "5k": 10, "10k": 12, hm: 16, m: 20 };
export function profile({ goal = "10k", experience = "regular", trainingDays = [1, 3, 5, 6], footballDays = [], footballMatchDays = [], otherSportDays = [],
  readiness, weeks, ...rest } = {}) {
  return { eventName: "Synthetic " + goal, eventDate: day(7 * (weeks ?? EVENT_WEEKS[goal])), distanceKm: GOALS[goal], currentWeeklyKm: 0, recentLongestKm: 0,
    experience, trainingDays, footballDays, footballMatchDays, otherSportDays, performanceResults: [], readiness, ...rest };
}
export const allWorkouts = (plan) => plan.weeks.flatMap((week) => week.workouts);
