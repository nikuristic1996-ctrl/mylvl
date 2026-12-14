import type { Activity } from "../../../shared/domain/activity/activity.ts";

const DAY = 86_400_000;
/** Monday 00:00 (device time) of the week containing `date`. Used by Home; the activities page uses the Zurich helpers below. */
export function weekStart(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}
/** Activities of the local calendar week (Mon–Sun) that starts at `start`. */
export function activitiesInWeek(activities: Activity[], start: Date): Activity[] {
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7).getTime();
  return activities.filter((item) => { const time = new Date(item.date).getTime(); return time >= start.getTime() && time < end; });
}
/*
 * Calendar weeks in Europe/Zurich (Phase 9.1a, Codex P2) for the activities page. The helpers above work in the
 * device time zone and stay for Home. Weeks here are identified by the Zurich calendar date of their Monday
 * ("YYYY-MM-DD"); an activity belongs to the week of the Zurich calendar day of its real timestamp. Days are
 * derived with Intl (which applies CET/CEST, including both daylight-saving switches), and calendar arithmetic
 * runs on UTC dates, so the device time zone never influences the result. Activity data is only read.
 */
export const ACTIVITY_WEEK_TIME_ZONE = "Europe/Zurich";
const zurichDayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: ACTIVITY_WEEK_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const dayUtc = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
const utcDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Zurich calendar day ("YYYY-MM-DD") of an instant, or null for an unreadable timestamp. */
export function zurichDay(value: string | number | Date): string | null {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return null;
  const parts = Object.fromEntries(zurichDayFormat.formatToParts(time).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
/** Calendar day plus `days` (pure date arithmetic, no time zone involved). */
export function addCalendarDays(day: string, days: number): string {
  return utcDay(dayUtc(day) + days * DAY);
}
/** Monday ("YYYY-MM-DD") of the Zurich calendar week (Mon–Sun) containing the instant. */
export function zurichWeekMonday(value: string | number | Date): string | null {
  const day = zurichDay(value);
  if (!day) return null;
  return addCalendarDays(day, -((new Date(dayUtc(day)).getUTCDay() + 6) % 7));
}
/** Activities whose timestamp falls into the Zurich calendar week starting on `monday`. */
export function activitiesInZurichWeek(activities: Activity[], monday: string): Activity[] {
  return activities.filter((item) => zurichWeekMonday(item.date) === monday);
}
/** ISO 8601 week number and week-based year of a calendar day (e.g. 2027-01-01 → week 53 of 2026). */
export function isoWeekOfDay(day: string): { week: number; year: number } {
  const d = new Date(dayUtc(day));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return { week: Math.ceil(((d.getTime() - yearStart) / DAY + 1) / 7), year: d.getUTCFullYear() };
}
/** An instant inside a Zurich calendar day (noon), for formatting that day with `timeZone: "Europe/Zurich"`. */
export const zurichNoon = (day: string) => new Date(dayUtc(day) + 11 * 3_600_000);

/** Display origins of an activity (Garmin, Screenshot, Camera, Manual). */
export const activityOrigins = (item: Activity) => item.sourceOrigins ?? [item.source === "provider" ? "Garmin" : item.source === "screenshot" ? "Screenshot" : item.source === "camera" || item.source === "nose_counter" ? "Camera" : "Manual"];
