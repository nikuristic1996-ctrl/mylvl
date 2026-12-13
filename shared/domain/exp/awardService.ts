import {
  calculateActivityXp,
  normalizeActivityType,
  type ActivityType,
  type ActivityXpResult,
} from "./gameEngine.ts";
import { parseCameraExerciseSubmission } from "../camera/cameraValidation.ts";

export type ReservedActivity = {
  duplicate: boolean;
  attempt_id?: string;
  activity_id: string;
  status: string;
  xp: number;
  daily_metric_before?: number;
  activity?: Record<string, unknown>;
};

export type FinalizePayload = {
  requestKey: string;
  status: ActivityXpResult["status"];
  xp: number;
  validationStatus: "user_confirmed" | "provider_verified" | "pose_validated" | "pending_review" | "rejected" | "demo" | "unverified";
  ruleVersion: string | null;
  metadata: Record<string, unknown>;
};

function numeric(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Recomputes EXP from the server-reserved activity snapshot; ignores any client XP value. */
export function prepareAward(
  reservation: ReservedActivity,
  requestKey: string,
): FinalizePayload | null {
  // A retry may receive an existing pending reservation after the Edge Function
  // failed between reserve and finalize. Recompute it so the transaction can finish.
  if (reservation.status !== "pending" || !reservation.activity) return null;
  const row = reservation.activity;
  const type: ActivityType | null = normalizeActivityType(row.activity_type);
  const source = row.source === "screenshot" ? "screenshot"
    : row.source === "manual" ? "manual"
    : row.source === "camera" ? "camera"
    : row.source === "nose_counter" ? "nose_counter"
    : row.source === "garmin" ? "provider" : null;
  const demo = Boolean((row.metadata as Record<string, unknown> | undefined)?.demo);
  if (!type || !source) {
    return {
      requestKey, status: "ineligible", xp: 0, validationStatus: "rejected",
      ruleVersion: null, metadata: { reason: "unsupported_activity_or_source" },
    };
  }

  const cameraMeta = (row.metadata as Record<string, unknown> | undefined)?.exercise_validation;
  const cameraSubmission = source === "camera" ? parseCameraExerciseSubmission(cameraMeta, type as "pushups" | "squats" | "situps" | "plank") : null;
  if (source === "camera" && (!["pushups", "squats", "situps", "plank"].includes(type)
    || !cameraSubmission || !cameraSubmission.ok || cameraSubmission.value.sessionId !== requestKey
    || row.source_key !== requestKey || row.validation_status !== "pose_validated"
    || (cameraSubmission.ok && (cameraSubmission.value.exerciseType === "plank"
      ? numeric(row.hold_seconds) !== cameraSubmission.value.detectedAmount
      : numeric(row.repetitions) !== cameraSubmission.value.detectedAmount)))) {
    return { requestKey, status: "ineligible", xp: 0, validationStatus: "rejected", ruleVersion: null,
      metadata: { reason: "invalid_camera_validation_metadata" } };
  }
  const camera = source === "camera" && cameraSubmission?.ok ? cameraSubmission.value : null;

  const result = calculateActivityXp({
    type,
    source,
    demo,
    screenshotConfirmed: row.validation_status === "user_confirmed",
    recordedSession: source === "camera" || source === "nose_counter" || source === "provider",
    noseCounterConfirmed: source === "nose_counter"
      && row.validation_status === "user_confirmed"
      && (row.metadata as Record<string, unknown> | undefined)?.nose_counter_confirmed === true,
    exerciseValidation: camera ? { detectedAmount: camera.detectedAmount, userEstimate: camera.reportedAmount,
      confidence: camera.confidence, minimumConfidence: 0.60, maximumDeviationPercent: 10 } : undefined,
    dailyMetricBefore: numeric(reservation.daily_metric_before) ?? 0,
    dailyStepsReconciled: false,
    metrics: {
      distanceKm: numeric(row.distance_km),
      steps: numeric(row.steps),
      distanceMeters: numeric(row.distance_meters),
      durationMinutes: numeric(row.duration_minutes),
      repetitions: numeric(row.repetitions),
      holdSeconds: numeric(row.hold_seconds),
      activeCalories: numeric(row.active_calories),
    },
  });
  const status = result.xp > 0 ? result.status : result.status === "requires-review" ? result.status : "ineligible";
  const validationStatus = demo
    ? "demo"
    : status === "eligible"
      ? result.validation === "user-confirmed" ? "user_confirmed" : result.validation === "pose-validated" ? "pose_validated" : "provider_verified"
      : status === "requires-review" ? "pending_review" : "rejected";
  return {
    requestKey,
    status,
    xp: result.xp,
    validationStatus,
    ruleVersion: result.xp > 0 ? result.ruleVersion : null,
    metadata: {
      metric: result.metric,
      measured_amount: result.measuredAmount,
      validation: result.validation,
      reason: result.reason ?? null,
      warnings: result.warnings,
      validation_method: demo ? "demo_extraction" : source === "provider" ? "garmin_personal_api" : source === "nose_counter" && result.validation === "user-confirmed"
        ? "nose_touch_self_report" : result.validation === "user-confirmed"
          ? "screenshot_user_confirmation" : result.validation === "pose-validated" ? "local_pose_landmarks" : "not_verified",
      ...(camera ? { exercise_validation: camera } : {}),
    },
  };
}

/** Parses the strict server-side auto-award gate. Missing, malformed, or disabled configuration fails closed. */
export function automaticAwardActivationEpoch(enabled: unknown, activatedAt: unknown): number | null {
  if (enabled !== "true" || typeof activatedAt !== "string"
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(activatedAt)) {
    return null;
  }
  const epoch = Date.parse(activatedAt);
  return Number.isFinite(epoch) ? epoch : null;
}

/** Auto-award only current-sync IDs whose activity time is at/after the immutable server activation boundary. */
export function selectAutomaticGarminAwardCandidates<T extends {
  provider_activity_id: string;
  started_at: string;
  reason: string;
}>(
  rows: T[],
  currentSyncProviderIds: ReadonlySet<string>,
  activatedAtEpoch: number | null,
  nowEpoch = Date.now(),
): T[] {
  if (activatedAtEpoch === null || !Number.isFinite(activatedAtEpoch)) return [];
  return rows.filter((row) => {
    if (!currentSyncProviderIds.has(row.provider_activity_id)
      || (row.reason !== "eligible" && row.reason !== "awaiting_data")) return false;
    const startedAt = Date.parse(row.started_at);
    return Number.isFinite(startedAt) && startedAt >= activatedAtEpoch && startedAt <= nowEpoch;
  });
}

export async function finishAward(
  reservation: ReservedActivity,
  payload: FinalizePayload | null,
  finalize: (input: FinalizePayload) => Promise<unknown>,
) {
  if (!payload) return reservation;
  return await finalize(payload);
}

