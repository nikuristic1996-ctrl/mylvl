import type { Activity, ActivityType, ActivityValidationStatus } from "./activity.ts";

/**
 * One mapping from an `activities` row to an Activity, shared by the browser data
 * loader and the peki-adaptive Edge Function so both see identical PEKI inputs.
 */
export type DatabaseActivityRow = {
  id: string;
  activity_type: string;
  activity_date: string;
  duration?: number | null;
  duration_minutes?: number | null;
  distance?: number | null;
  distance_km?: number | null;
  steps?: number | null;
  calories?: number | null;
  active_calories?: number | null;
  repetitions?: number | null;
  hold_seconds?: number | null;
  notes?: string | null;
  source: string | null;
  source_key: string | null;
  validation_status: ActivityValidationStatus | string | null;
  metadata: Record<string, unknown> | null;
};

export function displayActivityType(type: string): ActivityType {
  const map: Record<string, ActivityType> = {
    walking: "Walking", running: "Running", cycling: "Cycling", swimming: "Swimming",
    strength: "Strength", yoga: "Yoga", pilates: "Pilates", pushups: "Push-ups",
    squats: "Squats", situps: "Sit-ups", plank: "Plank", pullups: "Pull-ups",
  };
  return map[type] ?? type as ActivityType;
}

export function activityFromDatabaseRow(item: DatabaseActivityRow, xp = 0): Activity {
  return {
    id: item.id,
    type: displayActivityType(item.activity_type),
    date: item.activity_date,
    duration: Number(item.duration_minutes ?? item.duration),
    distance: item.distance_km == null ? item.distance ?? undefined : Number(item.distance_km),
    steps: item.steps ?? undefined,
    calories: item.active_calories == null ? item.calories ?? undefined : Number(item.active_calories),
    reps: item.repetitions ?? undefined,
    holdSeconds: item.hold_seconds == null ? undefined : Number(item.hold_seconds),
    notes: item.notes ?? undefined,
    xp,
    source: item.source === "camera" ? "camera" : item.source === "nose_counter" ? "nose_counter" : item.source === "screenshot" ? "screenshot" : item.source === "manual" ? "manual" : "provider",
    sourceKey: item.source_key ?? undefined,
    validationStatus: item.validation_status as ActivityValidationStatus,
    ...(typeof item.metadata?.peki_objective === "boolean" ? { pekiObjective: item.metadata.peki_objective } : {}),
    demo: Boolean(item.metadata?.demo),
  };
}
