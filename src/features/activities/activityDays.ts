import type { Activity, ActivityType } from "../../../shared/domain/activity/activity.ts";
import { activityOrigins, addCalendarDays, zurichDay } from "./activityWeek.ts";

/*
 * Activities page (Phase 9.4b): day selection inside a Zurich calendar week, the combined type/source filter
 * and a read-only description of the EXP state of an activity. Everything here only reads activity data;
 * no EXP is calculated, booked or changed.
 */

/** Filter of the activities page: an empty type list means "all activity types". */
export type ActivityFilter = { types: readonly ActivityType[]; source: string };
export const ALL_SOURCES = "all";

export function matchesActivityFilter(item: Activity, filter: ActivityFilter): boolean {
  if (filter.types.length && !filter.types.includes(item.type)) return false;
  if (filter.source !== ALL_SOURCES && !activityOrigins(item).includes(filter.source)) return false;
  return true;
}
export const filterActivities = (activities: readonly Activity[], filter: ActivityFilter) =>
  activities.filter((item) => matchesActivityFilter(item, filter));

/** The seven Zurich calendar days (Mon–Sun) of the week starting on `monday`. */
export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, index) => addCalendarDays(monday, index));

/** Activities whose timestamp falls on the Zurich calendar day `day`, newest first. */
export function activitiesOnZurichDay(activities: readonly Activity[], day: string): Activity[] {
  return activities
    .filter((item) => zurichDay(item.date) === day)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

/** Number of activities per day of the week (same order as `weekDays`). */
export function dayCounts(activities: readonly Activity[], monday: string): number[] {
  const days = weekDays(monday);
  const counts = days.map(() => 0);
  for (const item of activities) {
    const index = days.indexOf(zurichDay(item.date) ?? "");
    if (index >= 0) counts[index] += 1;
  }
  return counts;
}

/**
 * Day selected when a week is opened: today in the current week; in another week the latest day with an
 * activity that matches the filter, otherwise the latest day with any activity, otherwise Monday.
 */
export function defaultSelectedDay(monday: string, today: string, filtered: readonly Activity[], all: readonly Activity[] = filtered): string {
  const days = weekDays(monday);
  if (days.includes(today)) return today;
  for (const list of [filtered, all]) {
    const counts = dayCounts(list, monday);
    for (let index = 6; index >= 0; index -= 1) if (counts[index] > 0) return days[index];
  }
  return monday;
}

/** Timeline rows built from a Garmin import that has no MYLVL activity (they never carry a booking). */
export const isGarminImportOnly = (item: Activity) => item.id.startsWith("garmin-import:");

/**
 * EXP state shown for an activity (Phase 9.4b, PO): only what was really booked. Every MYLVL activity shows
 * the EXP of its own booking – including one created by a Garmin award (source "provider") and one linked to
 * a Garmin import (shown once). A Garmin import without a MYLVL activity never shows EXP.
 */
export type ExpState =
  | { kind: "booked"; xp: number; viaLink: boolean }
  | { kind: "none"; garmin: boolean; status: string | null };

export function activityExpState(item: Activity): ExpState {
  if (!isGarminImportOnly(item) && item.xp > 0) {
    return { kind: "booked", xp: item.xp, viaLink: item.source !== "provider" && activityOrigins(item).includes("Garmin") };
  }
  return { kind: "none", garmin: item.source === "provider" || Boolean(item.providerDetails), status: item.providerDetails?.awardStatus ?? null };
}

/** Link and duplicate information known for an activity (read-only). */
export function activityLinkState(item: Activity): "linked" | "possible_duplicate" | null {
  const details = item.providerDetails;
  if (!details) return null;
  if (details.linkConfirmed) return "linked";
  if (details.possibleDuplicateCount > 0) return "possible_duplicate";
  return null;
}

/** Compact Garmin booking status of an activity (Phase 9.4c.2); null for activities without Garmin data. */
export type GarminBookingStatus = {
  key: "auto_booked" | "confirmed_booked" | "screenshot_paid" | "pending" | "awaiting_data" | "review" | "no_exp";
  changed: boolean;
};

export function garminBookingStatus(item: Activity): GarminBookingStatus | null {
  const details = item.providerDetails;
  if (!details && item.source !== "provider") return null;
  const changed = Boolean(details?.providerChangedAt);
  const exp = activityExpState(item);
  if (exp.kind === "booked") {
    if (exp.viaLink) return { key: "screenshot_paid", changed };
    // Bookings made before Phase 9.4c.2 have no recorded mode; they could only be owner-confirmed.
    return { key: details?.awardMode === "automatic" ? "auto_booked" : "confirmed_booked", changed };
  }
  const status = details?.awardStatus ?? null;
  if (status === "pending") return { key: "pending", changed };
  if (status === "awaiting_data") return { key: "awaiting_data", changed };
  if (status === "requires_review" || status === "duplicate_review") return { key: "review", changed };
  return { key: "no_exp", changed };
}
