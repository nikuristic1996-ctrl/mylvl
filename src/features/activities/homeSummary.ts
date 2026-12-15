import type { Activity } from "../../../shared/domain/activity/activity.ts";
import { activitiesInZurichWeek, addCalendarDays, zurichDay, zurichWeekMonday } from "./activityWeek.ts";

/*
 * Home summaries (Phase 9.4a). Read-only views of existing activities; no EXP, level or goal rule changes here.
 *
 * Week: Home used the device time zone for its week strip, the activities page Europe/Zurich (Phase 9.1a). Both now
 * use the Zurich calendar week (Mon–Sun) and Zurich calendar days, so an activity at 00:30 on a Monday in Zurich counts
 * for the same week and the same day on both pages, whatever time zone the device is set to. The weekly goal keeps its
 * rule: the number of distinct days with at least one activity, out of five.
 *
 * Latest run: only a real run — type "Running" with a distance, not a demo entry and not rejected. Home passes the
 * same deduplicated timeline the activities page shows (MYLVL activities plus unlinked Garmin runs), so a run linked
 * to a Garmin activity is never shown twice. Nothing is invented: without such a run Home shows no run card.
 */
export const WEEKLY_GOAL_DAYS = 5;

export type HomeWeekDay = { day: string; done: boolean; isToday: boolean };
export type HomeWeek = {
  monday: string;
  today: string;
  days: HomeWeekDay[];
  activities: Activity[];
  todayActivities: Activity[];
  activeDays: number;
};

/** The Zurich calendar week containing `now`, with its seven days, its activities and today's activities. */
export function homeWeek(activities: Activity[], now: Date | number | string = Date.now()): HomeWeek {
  const today = zurichDay(now) ?? zurichDay(Date.now())!;
  const monday = zurichWeekMonday(now) ?? addCalendarDays(today, 0);
  const week = activitiesInZurichWeek(activities, monday);
  const activeDaySet = new Set(week.map((item) => zurichDay(item.date)).filter((day): day is string => Boolean(day)));
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = addCalendarDays(monday, index);
    return { day, done: activeDaySet.has(day), isToday: day === today };
  });
  return {
    monday,
    today,
    days,
    activities: week,
    todayActivities: activities.filter((item) => zurichDay(item.date) === today),
    activeDays: activeDaySet.size,
  };
}

/** True for a real, recorded run (not a demo entry, not rejected, with a distance). */
export const isRealRun = (item: Activity) =>
  item.type === "Running" && !item.demo && item.validationStatus !== "demo" && item.validationStatus !== "rejected" && (item.distance ?? 0) > 0;

/** The most recent real run, or null. Ties on the timestamp keep the first entry of the list. */
export function latestRun(activities: Activity[]): Activity | null {
  let latest: Activity | null = null;
  let latestTime = -Infinity;
  for (const item of activities) {
    if (!isRealRun(item)) continue;
    const time = new Date(item.date).getTime();
    if (Number.isFinite(time) && time > latestTime) { latest = item; latestTime = time; }
  }
  return latest;
}

/** Average pace in seconds per km: the provider's moving pace when known, else duration / distance. */
export function runPaceSecondsPerKm(run: Activity): number | null {
  const provider = run.providerDetails?.paceSecondsPerKm;
  if (provider && provider > 0) return provider;
  if (!run.distance || run.distance <= 0 || !run.duration || run.duration <= 0) return null;
  return Math.round((run.duration * 60) / run.distance);
}
