import { displayActivityType, type DatabaseActivityRow } from "../activity/activityRow.ts";
import type { GarminTimelineImport } from "../activity/activityTimeline.ts";
import type { SyncAdapter } from "./syncEngine.ts";

/**
 * Sources MYLVL already stores: Garmin imports, screenshot imports and manual entries as Universal Sync records.
 * The adapters only read through an injected function. They never contact Garmin, write nothing and give no EXP; the
 * productive import, its deduplication (PR #100) and the EXP rule stay the only authority. Not connected to the app yet.
 * Strava has a reserved name and no adapter.
 */
const PAGE = 100;
/** A row can become visible after a later one was read (parallel transactions), so every run looks back a little. */
const OVERLAP_MS = 5 * 60_000;

export type GarminImportRow = GarminTimelineImport & { updated_at: string };
type Position = { at: string; id: string; done?: true };

const readPosition = (cursor: string | null): Position | null => {
  if (cursor === null) return null;
  try {
    const value = JSON.parse(cursor) as Position;
    return typeof value.at === "string" && Number.isFinite(Date.parse(value.at)) && typeof value.id === "string" ? value : null;
  } catch { return null; } // unreadable: read everything again, the sink is idempotent
};
const endOf = (start: string, seconds: number): string | null => {
  const end = Date.parse(start) + seconds * 1000;
  return Number.isFinite(end) ? new Date(end).toISOString() : null;
};
const utc = (value: string): string | null => (Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null);
const GARMIN_TYPES = new Set(["Running", "Walking", "Cycling", "Swimming", "Strength", "Yoga", "Pilates"]);

export function garminImportToRecord(row: GarminImportRow): Record<string, unknown> {
  const active = row.duration_seconds ?? row.moving_duration_seconds ?? row.elapsed_duration_seconds;
  const type = displayActivityType(row.activity_type);
  return {
    source: "garmin", externalId: row.provider_activity_id, originApp: null, type: GARMIN_TYPES.has(type) ? type : "Other", sourceType: row.activity_type,
    startedAt: utc(row.started_at), endedAt: active === null ? null : endOf(row.started_at, Math.max(active, row.elapsed_duration_seconds ?? 0)), utcOffsetMinutes: null,
    durationSeconds: active, distanceMeters: row.distance_meters,
    // Same reading of this column as the productive award (supabase/functions/garmin-personal).
    activeCaloriesKcal: row.calories_kcal, averageHeartRateBpm: row.average_heart_rate_bpm, maximumHeartRateBpm: row.maximum_heart_rate_bpm,
    entry: "recorded", updatedAt: utc(row.updated_at),
  };
}

/**
 * `readRows` returns the account's rows of `garmin_activity_imports` after (updated_at, provider_activity_id), in that
 * order. MYLVL keeps imported Garmin activities, so there are no deletions to report.
 */
export function createGarminImportAdapter(readRows: (after: { at: string; id: string } | null, limit: number) => Promise<GarminImportRow[]>): SyncAdapter {
  return {
    source: "garmin",
    async readChanges(cursor) {
      const saved = readPosition(cursor);
      const after = saved?.done ? { at: new Date(Date.parse(saved.at) - OVERLAP_MS).toISOString(), id: "" } : saved && { at: saved.at, id: saved.id };
      const rows = await readRows(after, PAGE);
      const hasMore = rows.length === PAGE;
      const last = rows.at(-1);
      const position: Position = last ? { at: last.updated_at, id: last.provider_activity_id } : { at: saved?.at ?? new Date(0).toISOString(), id: saved?.id ?? "" };
      return { upserts: rows.map(garminImportToRecord), deletedExternalIds: [], cursor: JSON.stringify(hasMore ? position : { ...position, done: true }), hasMore };
    },
  };
}

export function storedActivityToRecord(source: "screenshot" | "manual", row: DatabaseActivityRow): Record<string, unknown> {
  const seconds = Math.round(Number(row.duration_minutes ?? row.duration) * 60);
  const kilometres = row.distance_km ?? row.distance;
  return {
    source, externalId: row.id, originApp: null, type: displayActivityType(row.activity_type), sourceType: row.activity_type,
    startedAt: utc(row.activity_date), endedAt: endOf(row.activity_date, seconds), utcOffsetMinutes: null,
    durationSeconds: seconds, distanceMeters: kilometres == null ? null : Number(kilometres) * 1000,
    // The older "calories" column does not say whether resting energy is included.
    activeCaloriesKcal: row.active_calories == null ? null : Number(row.active_calories), averageHeartRateBpm: null, maximumHeartRateBpm: null,
    entry: "manual", updatedAt: null,
  };
}

export type StoredActivityReader = {
  /** Activities of the account with exactly this source, ordered by id, after `afterId`. */
  readRows(afterId: string | null, limit: number): Promise<DatabaseActivityRow[]>;
  /** Ids the receiving side holds for this source. */
  knownIds(): Promise<string[]>;
  /** Which of these ids still exist with exactly this source. */
  existingIds(ids: string[]): Promise<string[]>;
};

/**
 * `activities` has no change time, and a row can change its source (PR #100 upgrades a manual entry to a screenshot or
 * Garmin activity). Every run therefore reads all rows and compares the ids at the end: a deleted or upgraded entry
 * disappears from its old source and appears once in the new one.
 */
export function createStoredActivityAdapter(source: "screenshot" | "manual", reader: StoredActivityReader): SyncAdapter {
  const START = "start";
  return {
    source,
    async readChanges(cursor) {
      const read = await reader.readRows(cursor === null || cursor === START ? null : cursor, PAGE);
      const rows = read.filter((row) => row.source === source), last = read.at(-1);
      if (read.length === PAGE && last) return { upserts: rows.map((row) => storedActivityToRecord(source, row)), deletedExternalIds: [], cursor: last.id, hasMore: true };
      const known = await reader.knownIds();
      const present = new Set(known.length ? await reader.existingIds(known) : []);
      return { upserts: rows.map((row) => storedActivityToRecord(source, row)), deletedExternalIds: known.filter((id) => !present.has(id)), cursor: START, hasMore: false };
    },
  };
}
