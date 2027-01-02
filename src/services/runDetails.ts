import type { SupabaseClient } from "@supabase/supabase-js";
import type { Activity } from "../../shared/domain/activity/activity.ts";
import { mergeDetails, recordedSummary, runCharts, runDetailsOk, type RunCharts, type RunDetails, type StoredRunDetails } from "../../shared/domain/activity/runDetails.ts";

/**
 * Extended run values (docs/RUN_DETAILS.md). OFF: the table exists only as a proposal (supabase/proposals/activity_run_details.sql).
 * Storing health data needs the approved migration and the approved privacy text first; until then nothing is sent or read.
 */
export const RUN_DETAILS_ENABLED = false as boolean;
const TABLE = "activity_run_details";
type Row = { origin: StoredRunDetails["origin"]; details: unknown };
type Options = { enabled?: boolean };

/** Returns whether everything was stored. Never throws: the activity itself is already saved. */
export async function saveRunDetails(client: SupabaseClient, userId: string, activityId: string, rows: readonly StoredRunDetails[], authorization: string, { enabled = RUN_DETAILS_ENABLED }: Options = {}): Promise<boolean> {
  if (!enabled || !rows.length) return false;
  try {
    for (const { origin, details } of rows) {
      if (origin === "recorded" || !runDetailsOk(details, origin)) return false;
      const before = await client.from(TABLE).select("details").eq("activity_id", activityId).eq("origin", origin).setHeader("Authorization", authorization).maybeSingle();
      if (before.error) return false;
      const old = before.data?.details as unknown, known: RunDetails | null = runDetailsOk(old, origin) ? old : null;
      const { error } = await client.from(TABLE).upsert({ user_id: userId, activity_id: activityId, origin, details: mergeDetails(known, details, origin) }, { onConflict: "activity_id,origin" }).setHeader("Authorization", authorization);
      if (error) return false;
    }
    return true;
  } catch { return false; }
}

/** Everything known about one run, for the later charts: stored rows and the summary of the Garmin import. */
export async function loadRunDetails(client: SupabaseClient, activity: Activity, authorization: string, { enabled = RUN_DETAILS_ENABLED }: Options = {}): Promise<{ rows: StoredRunDetails[]; charts: RunCharts }> {
  const summary = recordedSummary(activity), rows: StoredRunDetails[] = [];
  if (enabled) {
    const provider = /^garmin:([A-Za-z0-9_-]{1,120})$/.exec(activity.sourceKey ?? "")?.[1], saved = /^[0-9a-f-]{36}$/i.test(activity.id);
    const read = async (column: string, value: string) => {
      const { data, error } = await client.from(TABLE).select("origin, details").eq(column, value).setHeader("Authorization", authorization);
      if (error) throw error;
      for (const r of (data ?? []) as Row[]) if (runDetailsOk(r.details, r.origin)) rows.push({ origin: r.origin, details: r.details });
    };
    if (saved) await read("activity_id", activity.id);
    if (provider) await read("provider_activity_id", provider);
  }
  const all = summary ? [...rows, summary] : rows;
  return { rows: all, charts: runCharts({ durationSeconds: activity.durationSeconds ?? activity.duration * 60, ...(activity.distance !== undefined ? { distanceKm: activity.distance } : {}) }, all) };
}
