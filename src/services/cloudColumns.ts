import type { Activity } from "../../shared/domain/activity/activity.ts";
import { activityFromDatabaseRow, type DatabaseActivityRow } from "../../shared/domain/activity/activityRow.ts";

/** Only project the required JSON fields. Camera and validation details stay on the server. */
export const ACTIVITY_VIEW_COLUMNS = "id,activity_type,activity_date,duration,duration_minutes,distance,distance_km,steps,calories,active_calories,"
  + "repetitions,hold_seconds,notes,source,source_key,validation_status,demo:metadata->demo,resting:metadata->resting_calories,seconds:metadata->duration_seconds,peki_objective:metadata->peki_objective";
/** EXP transaction columns of the cloud view; `metadata` (award calculation details) is not displayed. */
export const TRANSACTION_VIEW_COLUMNS = "id,activity_id,exp_amount,transaction_type,created_at";

export type ActivityViewRow = Omit<DatabaseActivityRow, "metadata"> & { demo?: unknown; resting?: unknown; seconds?: unknown; peki_objective?: unknown };

/** Pass eligibility flags through the same mapper as both Peki Edge Functions. */
export function activityFromViewRow({ demo, resting, seconds, peki_objective, ...row }: ActivityViewRow, xp = 0): Activity {
  const activity = activityFromDatabaseRow({ ...row, metadata: { demo, peki_objective } }, xp);
  if (typeof resting === "number") activity.restingCalories = resting;
  if (typeof seconds === "number") activity.durationSeconds = seconds;
  return activity;
}
