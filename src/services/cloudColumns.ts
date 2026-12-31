import type { Activity } from "../../shared/domain/activity/activity.ts";
import { activityFromDatabaseRow, type DatabaseActivityRow } from "../../shared/domain/activity/activityRow.ts";

/**
 * Columns of the activity view (Phase 7.2d: no `select("*")`). Of the metadata document only `demo` is read,
 * as `demo` (PostgREST JSON path); camera/validation details stay on the server. Unused columns (owner,
 * request key, validation details, rule version, timestamps) are not transferred.
 */
export const ACTIVITY_VIEW_COLUMNS = "id,activity_type,activity_date,duration,duration_minutes,distance,distance_km,steps,calories,active_calories,"
  + "repetitions,hold_seconds,notes,source,source_key,validation_status,demo:metadata->demo,resting:metadata->resting_calories,seconds:metadata->duration_seconds";
/** EXP transaction columns of the cloud view; `metadata` (award calculation details) is not displayed. */
export const TRANSACTION_VIEW_COLUMNS = "id,activity_id,exp_amount,transaction_type,created_at";

/** One row of ACTIVITY_VIEW_COLUMNS: the activity columns plus `demo` (= `metadata->demo`, a JSON value). */
export type ActivityViewRow = Omit<DatabaseActivityRow, "metadata"> & { demo?: unknown; resting?: unknown; seconds?: unknown };

/**
 * Maps a view row exactly like a full row: `activityFromDatabaseRow` only reads `metadata.demo`, which the
 * view delivers as `demo` (PEKI excludes demo runs, so the flag must survive).
 */
export function activityFromViewRow({ demo, resting, seconds, ...row }: ActivityViewRow, xp = 0): Activity {
  const activity = activityFromDatabaseRow({ ...row, metadata: { demo: demo ?? undefined } }, xp);
  if (typeof resting === "number") activity.restingCalories = resting;
  if (typeof seconds === "number") activity.durationSeconds = seconds;
  return activity;
}
