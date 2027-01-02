import type { SupabaseClient } from "@supabase/supabase-js";
import type { Activity } from "../../shared/domain/activity/activity.ts";
import { mergeDetails, recordedSummary, runCharts, runDetailsOk, type RunCharts, type RunDetails, type StoredRunDetails } from "../../shared/domain/activity/runDetails.ts";

/**
 * Extended run values (docs/RUN_DETAILS.md). Ready since order 83624; the switch is the migration itself
 * (supabase/proposals/activity_run_details.sql, needs its own approval together with the privacy text). Without the table nothing
 * can be stored: the app notices it once per session and then neither sends nor reads anything.
 */
const withoutTable = new WeakSet<object>();
const noTable = (client: object, error: { code?: string } | null) => { const no = ["42P01", "PGRST205"].includes(String(error?.code)); if (no) withoutTable.add(client); return no; };
const TABLE = "activity_run_details";
type Row = { origin: StoredRunDetails["origin"]; details: unknown };
/** `unavailable`: no table yet. `failed`: the values are not stored and the runner should know it. */
export type SaveResult = "saved" | "nothing" | "unavailable" | "failed";

/** Never throws: the activity itself is already saved. */
export async function saveRunDetails(client: SupabaseClient, userId: string, activityId: string, rows: readonly StoredRunDetails[], authorization: string): Promise<SaveResult> {
  if (!rows.length) return "nothing";
  if (withoutTable.has(client)) return "unavailable";
  try {
    for (const { origin, details } of rows) {
      if (origin === "recorded" || !runDetailsOk(details, origin)) return "failed";
      const before = await client.from(TABLE).select("details").eq("activity_id", activityId).eq("origin", origin).setHeader("Authorization", authorization).maybeSingle();
      if (before.error) return noTable(client, before.error) ? "unavailable" : "failed";
      const old = before.data?.details as unknown, known: RunDetails | null = runDetailsOk(old, origin) ? old : null;
      const { error } = await client.from(TABLE).upsert({ user_id: userId, activity_id: activityId, origin, details: mergeDetails(known, details, origin) }, { onConflict: "activity_id,origin" }).setHeader("Authorization", authorization);
      if (error) return "failed";
    }
    return "saved";
  } catch { return "failed"; }
}

/** Everything known about one run, for the charts: stored rows and the summary of the Garmin import. */
export async function loadRunDetails(client: SupabaseClient, activity: Activity, authorization: string): Promise<{ rows: StoredRunDetails[]; charts: RunCharts }> {
  const summary = recordedSummary(activity), rows: StoredRunDetails[] = [];
  if (!withoutTable.has(client)) {
    const provider = /^garmin:([A-Za-z0-9_-]{1,120})$/.exec(activity.sourceKey ?? "")?.[1], saved = /^[0-9a-f-]{36}$/i.test(activity.id);
    const read = async (column: string, value: string) => {
      const { data, error } = await client.from(TABLE).select("origin, details").eq(column, value).setHeader("Authorization", authorization);
      if (noTable(client, error)) return;
      if (error) throw error;
      for (const r of (data ?? []) as Row[]) if (runDetailsOk(r.details, r.origin)) rows.push({ origin: r.origin, details: r.details });
    };
    if (saved) await read("activity_id", activity.id);
    if (provider) await read("provider_activity_id", provider);
  }
  const all = summary ? [...rows, summary] : rows;
  return { rows: all, charts: runCharts({ durationSeconds: activity.durationSeconds ?? activity.duration * 60, ...(activity.distance !== undefined ? { distanceKm: activity.distance } : {}) }, all) };
}
