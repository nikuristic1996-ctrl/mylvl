import type { HealthSample } from "../../../shared/domain/sync/healthMetrics.ts";

/**
 * Read access groups, requested one by one. "workouts" is what MYLVL's activity features need. The others are
 * technically supported by the native code but have no released MYLVL feature: the builds do not declare them
 * (AndroidManifest / usage text), so the app cannot even ask for them.
 */
export type HealthGroup = "workouts" | "steps" | "recovery" | "body";
export type HealthAvailability = "available" | "not_installed" | "update_required" | "unsupported";
/** "unknown": iOS never tells an app whether reading was refused. */
export type HealthPermission = "granted" | "denied" | "partial" | "unknown";

export type NativeWorkout = {
  id: string; originApp: string | null; kind: string; startedAt: string; endedAt: string; utcOffsetMinutes: number | null;
  durationSeconds: number | null; distanceMeters: number | null; activeCaloriesKcal: number | null;
  averageHeartRateBpm: number | null; maximumHeartRateBpm: number | null; entry: string; updatedAt: string | null;
};
/** Implemented by HealthConnectPlugin.kt and HealthKitPlugin.swift; missing in builds without the health preview. */
export interface MylvlHealthPlugin {
  getAvailability(): Promise<{ status: HealthAvailability }>;
  permissionStatus(options: { group: HealthGroup }): Promise<{ status: HealthPermission }>;
  requestPermission(options: { group: HealthGroup }): Promise<{ status: HealthPermission }>;
  /** Rejects with code CURSOR_EXPIRED, PERMISSION_MISSING or UNAVAILABLE. */
  readWorkouts(options: { cursor: string | null; sinceDays: number }): Promise<{ records: NativeWorkout[]; deletedIds: string[]; cursor: string; hasMore: boolean }>;
  readSamples(options: { group: HealthGroup; sinceDays: number }): Promise<{ samples: HealthSample[] }>;
  /** Opens the store (Android, missing Health Connect) or the system page where access is changed or revoked. */
  openSettings(): Promise<void>;
  /** Background check: only notes THAT something changed; it never reads or stores health values. */
  setBackgroundCheck(options: { enabled: boolean }): Promise<{ active: boolean }>;
  takeBackgroundChange(): Promise<{ changed: boolean }>;
}
