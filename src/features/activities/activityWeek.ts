import type { Activity } from "../../../shared/domain/activity/activity.ts";

const DAY = 86_400_000;
/** Monday 00:00 (local time) of the week containing `date`. */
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
/** ISO 8601 week number. */
export function isoWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / DAY + 1) / 7);
}
/** Display origins of an activity (Garmin, Screenshot, Camera, Manual). */
export const activityOrigins = (item: Activity) => item.sourceOrigins ?? [item.source === "provider" ? "Garmin" : item.source === "screenshot" ? "Screenshot" : item.source === "camera" || item.source === "nose_counter" ? "Camera" : "Manual"];
