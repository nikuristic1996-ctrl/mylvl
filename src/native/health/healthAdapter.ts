import type { ActivityType } from "../../../shared/domain/activity/activity.ts";
import { CursorExpiredError, SyncError, type SyncAdapter } from "../../../shared/domain/sync/syncEngine.ts";
import type { MylvlHealthPlugin, NativeWorkout } from "./plugin.ts";

/** Names used by both native plugins → MYLVL activity types. An unknown name is "Other", never a guess. */
const KINDS: Record<string, ActivityType> = {
  running: "Running", treadmill_running: "Running", walking: "Walking", hiking: "Walking", cycling: "Cycling", indoor_cycling: "Cycling",
  swimming_pool: "Swimming", swimming_open_water: "Swimming", strength: "Strength", calisthenics: "Bodyweight", yoga: "Yoga", pilates: "Pilates",
};

export function workoutToRecord(source: "apple_health" | "health_connect", workout: NativeWorkout): Record<string, unknown> {
  const { id, kind, ...values } = workout;
  return { ...values, source, externalId: id, sourceType: kind, type: Object.hasOwn(KINDS, kind) ? KINDS[kind] : "Other" };
}

export const HEALTH_WINDOW_DAYS = 30;

export function createHealthAdapter(source: "apple_health" | "health_connect", plugin: Pick<MylvlHealthPlugin, "readWorkouts">): SyncAdapter {
  return {
    source,
    async readChanges(cursor) {
      try {
        const page = await plugin.readWorkouts({ cursor, sinceDays: HEALTH_WINDOW_DAYS });
        return { upserts: page.records.map((workout) => workoutToRecord(source, workout)), deletedExternalIds: page.deletedIds, cursor: page.cursor, hasMore: page.hasMore };
      } catch (error) {
        const code = (error as { code?: unknown } | null)?.code;
        if (code === "CURSOR_EXPIRED") throw new CursorExpiredError();
        if (code === "PERMISSION_MISSING") throw new SyncError("permission_missing");
        if (code === "UNAVAILABLE") throw new SyncError("unavailable");
        throw new SyncError("source_failed"); // native texts can name records; they are not passed on
      }
    },
  };
}
