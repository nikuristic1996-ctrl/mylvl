import type { Activity, ActivityType } from "./activity.ts";

export type GarminTimelineImport = {
  provider_activity_id: string;
  activity_type: string;
  started_at: string;
  duration_seconds: number | null;
  elapsed_duration_seconds: number | null;
  moving_duration_seconds: number | null;
  distance_meters: number | null;
  average_heart_rate_bpm: number | null;
  maximum_heart_rate_bpm: number | null;
  calories_kcal: number | null;
  elevation_gain_meters: number | null;
  average_cadence_steps_per_minute: number | null;
  data_quality: "complete" | "partial";
  linked_activity_id: string | null;
  exp_award_status?: string | null;
  exp_award_reason?: string | null;
  possible_duplicate_count?: number | null;
  /** Phase 9.4c.2 (optional until the migration is applied): booking mode and provider-side change markers. */
  exp_award_mode?: "automatic" | "confirmed" | null;
  provider_changed_at?: string | null;
  provider_change_fields?: string[] | null;
};

/** Booking-status columns read separately by the browser; PEKI keeps reading GARMIN_TIMELINE_COLUMNS only. */
export const GARMIN_BOOKING_STATUS_COLUMNS = "provider_activity_id,exp_award_mode,provider_changed_at,provider_change_fields";

/** Garmin import columns read for the timeline (browser and peki-adaptive Edge Function). */
export const GARMIN_TIMELINE_COLUMNS = "provider_activity_id,activity_type,started_at,duration_seconds,elapsed_duration_seconds,moving_duration_seconds,distance_meters,average_heart_rate_bpm,maximum_heart_rate_bpm,calories_kcal,elevation_gain_meters,average_cadence_steps_per_minute,data_quality,linked_activity_id,exp_award_status,exp_award_reason,possible_duplicate_count";

export type GarminActivityDetails = {
  timerDurationSeconds: number | null;
  elapsedDurationSeconds: number | null;
  movingDurationSeconds: number | null;
  paceSecondsPerKm: number | null;
  averageHeartRateBpm: number | null;
  maximumHeartRateBpm: number | null;
  caloriesKcal: number | null;
  elevationGainMeters: number | null;
  averageCadenceStepsPerMinute: number | null;
  dataQuality: "complete" | "partial";
  awardStatus: string;
  awardReason: string | null;
  possibleDuplicateCount: number;
  linkConfirmed?: boolean;
  /** How an awarded Garmin booking was made; null when unknown (no booking, or before Phase 9.4c.2). */
  awardMode?: "automatic" | "confirmed" | null;
  /** Set when Garmin later changed values the EXP were booked from (EXP stay unchanged). */
  providerChangedAt?: string | null;
  providerChangeFields?: string[];
};

const displayTypes: Record<string, ActivityType> = {
  running: "Running", walking: "Walking", cycling: "Cycling", swimming: "Swimming",
  strength: "Strength", yoga: "Yoga", pilates: "Pilates",
};

export function activityOrigin(source: Activity["source"]): string {
  if (source === "provider") return "Garmin";
  if (source === "screenshot") return "Screenshot";
  if (source === "camera" || source === "nose_counter") return "Camera";
  return "Manual";
}

export function buildActivityTimeline(
  activities: Activity[],
  imports: GarminTimelineImport[],
): Activity[] {
  const output = new Map(activities.map((item) => [item.id, {
    ...item,
    sourceOrigins: [...new Set([...(item.sourceOrigins ?? []), activityOrigin(item.source)])],
  }]));
  for (const item of imports) {
    if (item.linked_activity_id) {
      const current = output.get(item.linked_activity_id);
      if (current) {
        current.sourceOrigins = [...new Set([...(current.sourceOrigins ?? []), "Garmin"])];
        // A stored link is the user's explicit confirmation: the duplicate is resolved
        // (PEKI counts the run once). The raw duplicate count stays visible.
        current.providerDetails = { ...toDetails(item), linkConfirmed: true };
        current.source = current.source === "provider" ? "provider" : current.source;
      }
      // Never materialize a second row for a known link, even if the MYLVL
      // activity is outside the currently loaded activity page.
      continue;
    }
    const type = displayTypes[item.activity_type.toLowerCase()] ?? "Other";
    const durationSeconds = item.duration_seconds ?? item.moving_duration_seconds ?? item.elapsed_duration_seconds;
    const distanceKm = item.distance_meters == null ? undefined : item.distance_meters / 1000;
    const pace = item.duration_seconds && item.distance_meters && item.distance_meters > 0
      ? Math.round(item.duration_seconds / (item.distance_meters / 1000)) : null;
    output.set("garmin-import:" + item.provider_activity_id, {
      id: "garmin-import:" + item.provider_activity_id,
      type,
      date: item.started_at,
      duration: durationSeconds == null ? 0 : durationSeconds / 60,
      distance: distanceKm,
      calories: item.calories_kcal ?? undefined,
      xp: 0,
      source: "provider",
      sourceKey: "garmin:" + item.provider_activity_id,
      validationStatus: item.exp_award_status === "awarded" ? "provider_verified" : "unverified",
      sourceOrigins: ["Garmin"],
      providerDetails: { ...toDetails(item), paceSecondsPerKm: pace },
      notes: item.exp_award_status === "awarded" ? "Garmin activity" : "Garmin history · no EXP",
    });
  }
  return [...output.values()].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

function toDetails(item: GarminTimelineImport): GarminActivityDetails {
  const paceSecondsPerKm = item.duration_seconds && item.distance_meters && item.distance_meters > 0
    ? Math.round(item.duration_seconds / (item.distance_meters / 1000)) : null;
  return {
    timerDurationSeconds: item.duration_seconds,
    elapsedDurationSeconds: item.elapsed_duration_seconds,
    movingDurationSeconds: item.moving_duration_seconds,
    paceSecondsPerKm,
    averageHeartRateBpm: item.average_heart_rate_bpm,
    maximumHeartRateBpm: item.maximum_heart_rate_bpm,
    caloriesKcal: item.calories_kcal,
    elevationGainMeters: item.elevation_gain_meters,
    averageCadenceStepsPerMinute: item.average_cadence_steps_per_minute,
    dataQuality: item.data_quality,
    awardStatus: item.exp_award_status ?? "history_only",
    awardReason: item.exp_award_reason ?? null,
    possibleDuplicateCount: Math.max(0, Number(item.possible_duplicate_count ?? 0) || 0),
    ...(item.exp_award_mode === "automatic" || item.exp_award_mode === "confirmed" ? { awardMode: item.exp_award_mode } : {}),
    ...(typeof item.provider_changed_at === "string" ? {
      providerChangedAt: item.provider_changed_at,
      providerChangeFields: Array.isArray(item.provider_change_fields) ? item.provider_change_fields.filter((field) => typeof field === "string") : [],
    } : {}),
  };
}
