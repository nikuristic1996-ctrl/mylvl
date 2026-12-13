import type { SupabaseClient } from "@supabase/supabase-js";

export type PekiGarminActivity = {
  provider: "garmin-personal";
  providerActivityId: string;
  activityType: string;
  startedAt: string;
  durationSeconds: number | null;
  distanceMeters: number | null;
  averageHeartRateBpm: number | null;
  maximumHeartRateBpm: number | null;
  caloriesKcal: number | null;
  averageCadenceStepsPerMinute: number | null;
  dataQuality: "complete" | "partial";
  linkedActivityId: string | null;
};

type GarminRow = {
  provider_activity_id: string;
  activity_type: string;
  started_at: string;
  duration_seconds: number | null;
  distance_meters: number | null;
  average_heart_rate_bpm: number | null;
  maximum_heart_rate_bpm: number | null;
  calories_kcal: number | null;
  average_cadence_steps_per_minute: number | null;
  data_quality: "complete" | "partial";
  linked_activity_id: string | null;
};

/** PEKI adapter only; it does not create an Activity or calculate/award EXP. */
export function mapGarminActivityForPeki(row: GarminRow): PekiGarminActivity {
  return {
    provider: "garmin-personal",
    providerActivityId: row.provider_activity_id,
    activityType: row.activity_type,
    startedAt: row.started_at,
    durationSeconds: row.duration_seconds,
    distanceMeters: row.distance_meters,
    averageHeartRateBpm: row.average_heart_rate_bpm,
    maximumHeartRateBpm: row.maximum_heart_rate_bpm,
    caloriesKcal: row.calories_kcal,
    averageCadenceStepsPerMinute: row.average_cadence_steps_per_minute,
    dataQuality: row.data_quality,
    linkedActivityId: row.linked_activity_id,
  };
}

/**
 * RLS restricts this read to the signed-in owner; the service role is never used in the browser.
 * `authorization` is the pinned token of the sign-in the read is for (src/state/sessionScope.ts).
 */
export async function loadGarminTrainingHistory(
  client: SupabaseClient,
  userId: string,
  fromDate: string,
  untilDate: string,
  authorization: string,
): Promise<PekiGarminActivity[]> {
  if (!userId || !/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(untilDate) || fromDate > untilDate) {
    throw new Error("Choose a valid Garmin history range.");
  }
  const { data, error } = await client.from("garmin_activity_imports")
    .select("provider_activity_id,activity_type,started_at,duration_seconds,distance_meters,average_heart_rate_bpm,maximum_heart_rate_bpm,calories_kcal,average_cadence_steps_per_minute,data_quality,linked_activity_id")
    .eq("user_id", userId)
    .gte("started_at", fromDate + "T00:00:00.000Z")
    .lte("started_at", untilDate + "T23:59:59.999Z")
    .order("started_at", { ascending: true })
    .setHeader("Authorization", authorization);
  if (error) throw error;
  return (data ?? []).map((row) => mapGarminActivityForPeki(row as GarminRow));
}
