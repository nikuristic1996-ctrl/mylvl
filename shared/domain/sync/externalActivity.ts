import type { ActivityType } from "../activity/activity.ts";

/**
 * Universal Sync (preparation): one normalized shape for workouts from any source. Pure data rules, no storage,
 * no EXP and no network. The productive Garmin import and the EXP pathway do not use this module yet; how it is
 * meant to connect to them is described in docs/MOBILE_NATIVE.md.
 */
export const SYNC_SOURCES = ["garmin", "apple_health", "health_connect", "screenshot", "manual", "strava"] as const;
export type SyncSource = (typeof SYNC_SOURCES)[number];

export type ExternalActivity = {
  source: SyncSource;
  /** Id given by the source; stable across updates of the same workout. */
  externalId: string;
  /** App or device service that wrote the record into a health store, e.g. "com.garmin.connect.mobile". */
  originApp: string | null;
  type: ActivityType;
  /** The source's own type name, kept for traceability. */
  sourceType: string;
  /** Instants in UTC (ISO 8601). */
  startedAt: string;
  endedAt: string;
  /** Offset at the place of the workout; null when the source does not know it. */
  utcOffsetMinutes: number | null;
  /** Active time without pauses if the source reports pauses. */
  durationSeconds: number;
  /** Missing measurements stay null, never zero. */
  distanceMeters: number | null;
  activeCaloriesKcal: number | null;
  averageHeartRateBpm: number | null;
  maximumHeartRateBpm: number | null;
  /** "manual": typed in by the user in the source app; "unknown": the source does not tell. */
  entry: "recorded" | "manual" | "unknown";
  /** Last change at the source; null if it reports none. */
  updatedAt: string | null;
};

export const activityIdentity = (activity: Pick<ExternalActivity, "source" | "externalId">): string => `${activity.source}:${activity.externalId}`;

export type RejectReason = "invalid_shape" | "invalid_identity" | "unknown_type" | "invalid_time" | "future" | "implausible";
export type NormalizeResult = { ok: true; activity: ExternalActivity } | { ok: false; reason: RejectReason };

const TYPES: ReadonlySet<string> = new Set<ActivityType>(["Walking", "Running", "Strength", "Bodyweight", "Yoga", "Pilates", "Cycling", "Swimming", "Other"]);
const HOUR = 3_600_000;
/** Average speed in m/s above which a record is a vehicle, a unit error or manipulated. */
const MAX_SPEED: Partial<Record<ActivityType, number>> = { Walking: 4, Running: 8, Cycling: 22, Swimming: 2.6 };

const instant = (value: unknown): number | null => {
  // An instant needs an explicit zone; a bare local time would silently be read in the phone's zone.
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
};
/** undefined = present but outside the plausible range. */
const measurement = (value: unknown, min: number, max: number): number | null | undefined => {
  if (value === null || value === undefined) return null;
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : undefined;
};

/**
 * Validates one record from a source adapter. Records come from other apps on the phone and are untrusted: wrong
 * shapes, unknown types and impossible values are refused with a reason instead of being guessed or repaired.
 */
export function normalizeExternalActivity(raw: unknown, nowMs: number): NormalizeResult {
  const refuse = (reason: RejectReason): NormalizeResult => ({ ok: false, reason });
  if (typeof raw !== "object" || raw === null) return refuse("invalid_shape");
  const input = raw as Record<string, unknown>;
  if (!SYNC_SOURCES.includes(input.source as SyncSource) || typeof input.externalId !== "string" || !/^[\w.:@/-]{1,200}$/.test(input.externalId)) return refuse("invalid_identity");
  if (typeof input.type !== "string" || !TYPES.has(input.type)) return refuse("unknown_type");
  const start = instant(input.startedAt), end = instant(input.endedAt);
  if (start === null || end === null || end <= start || end - start > 48 * HOUR) return refuse("invalid_time");
  if (end > nowMs + 5 * 60_000) return refuse("future"); // small clock differences between watch and phone
  const elapsed = (end - start) / 1000;
  const duration = measurement(input.durationSeconds, 1, elapsed + 1);
  const offset = measurement(input.utcOffsetMinutes, -720, 840);
  const distance = measurement(input.distanceMeters, 0, 1_000_000);
  const calories = measurement(input.activeCaloriesKcal, 0, 20_000);
  const average = measurement(input.averageHeartRateBpm, 25, 250);
  const maximum = measurement(input.maximumHeartRateBpm, 25, 250);
  if (duration === undefined || offset === undefined || distance === undefined || calories === undefined || average === undefined || maximum === undefined) return refuse("implausible");
  const type = input.type as ActivityType;
  const durationSeconds = duration ?? elapsed;
  const limit = MAX_SPEED[type];
  if (distance !== null && limit !== undefined && distance / durationSeconds > limit) return refuse("implausible");
  if (average !== null && maximum !== null && average > maximum) return refuse("implausible");
  const updated = input.updatedAt === null || input.updatedAt === undefined ? null : instant(input.updatedAt);
  if (updated === null && input.updatedAt) return refuse("invalid_time");
  return { ok: true, activity: {
    source: input.source as SyncSource, externalId: input.externalId,
    originApp: typeof input.originApp === "string" && input.originApp ? input.originApp.slice(0, 200) : null,
    type, sourceType: typeof input.sourceType === "string" ? input.sourceType.slice(0, 80) : type,
    startedAt: new Date(start).toISOString(), endedAt: new Date(end).toISOString(), utcOffsetMinutes: offset,
    durationSeconds: Math.round(durationSeconds), distanceMeters: distance, activeCaloriesKcal: calories,
    averageHeartRateBpm: average, maximumHeartRateBpm: maximum,
    entry: input.entry === "recorded" || input.entry === "manual" ? input.entry : "unknown",
    updatedAt: updated === null ? null : new Date(updated).toISOString(),
  } };
}

/**
 * Calendar day of the start (YYYY-MM-DD): at the place of the workout if the source knows the offset, otherwise in
 * MYLVL's reference zone. A run at 23:50 belongs to that day even if it ends after midnight.
 */
export function activityLocalDay(activity: Pick<ExternalActivity, "startedAt" | "utcOffsetMinutes">, fallbackZone = "Europe/Zurich"): string {
  const start = Date.parse(activity.startedAt);
  if (activity.utcOffsetMinutes !== null) return new Date(start + activity.utcOffsetMinutes * 60_000).toISOString().slice(0, 10);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: fallbackZone, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(start).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
