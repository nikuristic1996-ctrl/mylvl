import {
  calculateActivityXp,
  normalizeActivityType,
  type ActivityType,
  type ActivityXpResult,
} from "./gameEngine.ts";
import { activityPlausibility } from "./activityPlausibility.ts";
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

  if (source === "screenshot" || source === "provider") {
    const plausibility = activityPlausibility(type, row);
    if (!plausibility.ok) return { requestKey, status: "requires-review", xp: 0,
      validationStatus: "pending_review", ruleVersion: null, metadata: { reason: plausibility.reason } };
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

export type GarminAwardSwitchStatus = {
  expAwardsEnabled: boolean;
  automaticExpAwardsEnabled: boolean;
  automaticExpAwardsActivationPending: boolean;
};

/**
 * Effective state of the two Garmin EXP switches as the Edge Function applies them (only the exact string "true" turns a
 * switch on). The automatic switch is on exactly when one of automaticExpAwardsEnabled (activation time present) or
 * automaticExpAwardsActivationPending (activation time missing; set on the next manual sync) is true.
 */
export function garminAwardSwitchStatus(
  awardsFlag: string | undefined,
  automaticFlag: string | undefined,
  activatedAt: string | null | undefined,
): GarminAwardSwitchStatus {
  const automatic = automaticFlag === "true";
  return {
    expAwardsEnabled: awardsFlag === "true",
    automaticExpAwardsEnabled: automatic && Boolean(activatedAt),
    automaticExpAwardsActivationPending: automatic && !activatedAt,
  };
}

/**
 * Rollout gate before the Garmin EXP migration (docs/GARMIN_EXP_9_4C2_IMPLEMENTATION.md, section 6). Open only when a
 * status response verifiably reports all three switch fields as boolean false. Missing, non-boolean, unknown or
 * contradictory information blocks the rollout.
 */
export function evaluateGarminRolloutGate(status: unknown): { open: boolean; reason: string } {
  if (!status || typeof status !== "object" || Array.isArray(status)) return { open: false, reason: "status_missing" };
  const value = status as Record<string, unknown>;
  const fields = ["expAwardsEnabled", "automaticExpAwardsEnabled", "automaticExpAwardsActivationPending"] as const;
  for (const field of fields) {
    if (typeof value[field] !== "boolean") return { open: false, reason: `${field}_unverifiable` };
  }
  if (value.automaticExpAwardsEnabled === true && value.automaticExpAwardsActivationPending === true) {
    return { open: false, reason: "contradictory_automatic_state" };
  }
  if (value.automaticExpAwardsEnabled === true && !value.automaticExpAwardsActivatedAt) {
    return { open: false, reason: "contradictory_automatic_state" };
  }
  for (const field of fields) {
    if (value[field] !== false) return { open: false, reason: `${field}_on` };
  }
  return { open: true, reason: "all_garmin_exp_switches_off" };
}

/**
 * Parses the strict server-side auto-award gate. Missing, malformed, or disabled configuration fails closed.
 * PostgREST returns timestamptz with microseconds (e.g. "2026-12-15T21:41:23.157947+00:00"), so up to 6 fractional
 * digits are accepted (Phase 9.4f); Date.parse keeps millisecond precision, the database re-checks the boundary exactly.
 */
export function automaticAwardActivationEpoch(enabled: unknown, activatedAt: unknown): number | null {
  if (enabled !== "true" || typeof activatedAt !== "string"
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(activatedAt)) {
    return null;
  }
  const epoch = Date.parse(activatedAt);
  return Number.isFinite(epoch) ? epoch : null;
}

/**
 * Automatic award candidates at/after the immutable activation boundary (activity time, not import time):
 * - eligible rows and unfinished `pending` reservations are retried on every sync, also when an earlier
 *   sync imported them and its award step failed;
 * - `awaiting_data` rows are re-checked only when this sync delivered them again (fresh measurements).
 * The database re-checks the boundary and every eligibility rule again when reserving.
 */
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
    const retryable = row.reason === "eligible" || row.reason === "pending";
    const refreshed = row.reason === "awaiting_data" && currentSyncProviderIds.has(row.provider_activity_id);
    if (!retryable && !refreshed) return false;
    const startedAt = Date.parse(row.started_at);
    return Number.isFinite(startedAt) && startedAt >= activatedAtEpoch && startedAt <= nowEpoch;
  });
}

export const MAX_CONFIRMED_AWARDS_PER_REQUEST = 100;
const PROVIDER_ID = /^[A-Za-z0-9._:-]{1,128}$/;

/** Validates the owner's explicit selection. Unknown fields (e.g. client EXP values) are never read. */
export function parseConfirmedAwardSelection(value: unknown):
  { ok: true; ids: string[] } | { ok: false; code: "selection_required" | "selection_too_large" | "invalid_selection" } {
  if (!Array.isArray(value) || value.length === 0) return { ok: false, code: "selection_required" };
  if (value.length > MAX_CONFIRMED_AWARDS_PER_REQUEST) return { ok: false, code: "selection_too_large" };
  if (!value.every((id) => typeof id === "string" && PROVIDER_ID.test(id))) return { ok: false, code: "invalid_selection" };
  return { ok: true, ids: [...new Set(value as string[])] };
}

export type AwardPlanItem = { providerActivityId: string; action: "reserve" | "skip"; reason: string };

/** Only the owner's own imports that the fresh server preview marks eligible (or unfinished) are reserved. */
export function planConfirmedAwards(
  previewRows: ReadonlyArray<{ provider_activity_id: string; reason: string }>,
  ids: readonly string[],
): AwardPlanItem[] {
  const byId = new Map(previewRows.map((row) => [row.provider_activity_id, row]));
  return ids.map((providerActivityId) => {
    const row = byId.get(providerActivityId);
    if (!row) return { providerActivityId, action: "skip", reason: "not_found" };
    if (row.reason === "eligible" || row.reason === "pending") return { providerActivityId, action: "reserve", reason: row.reason };
    return { providerActivityId, action: "skip", reason: row.reason === "awarded" ? "already_awarded" : row.reason };
  });
}

export type AwardOutcome = "awarded" | "skipped" | "failed" | "not_attempted";
export type AwardItemResult = { providerActivityId: string; outcome: AwardOutcome; xp: number; reason: string | null };

type ReserveFn = (providerActivityId: string) => Promise<Record<string, unknown>>;
type FinalizeFn = (payload: FinalizePayload) => Promise<{ duplicate?: boolean; xp?: number; status?: string }>;

function errorReason(error: unknown): string {
  const code = error && typeof error === "object" ? (error as Record<string, unknown>).code : undefined;
  return code === "55P03" ? "sync_in_progress" : "storage_error";
}

/**
 * Books one item at a time: each item is reserved (database re-check, idempotent ledger) and finalized
 * once per request. A failure never retries inside the request (no loops on permanent conflicts); after
 * `maxConsecutiveFailures` the rest is reported as not attempted and can be retried safely later.
 */
export async function runAwardBatch(
  ids: readonly string[],
  reserve: ReserveFn,
  finalize: FinalizeFn,
  maxConsecutiveFailures = 3,
): Promise<AwardItemResult[]> {
  const results: AwardItemResult[] = [];
  let consecutiveFailures = 0;
  for (const providerActivityId of ids) {
    if (consecutiveFailures >= maxConsecutiveFailures) {
      results.push({ providerActivityId, outcome: "not_attempted", xp: 0, reason: "stopped_after_errors" });
      continue;
    }
    try {
      const reservation = await reserve(providerActivityId);
      const status = typeof reservation.status === "string" ? reservation.status : "unknown";
      if (status !== "pending" || typeof reservation.request_key !== "string" || !reservation.activity) {
        const reason = status === "awarded" ? "already_awarded"
          : status === "skipped" && typeof reservation.reason === "string" ? reservation.reason : status;
        results.push({ providerActivityId, outcome: "skipped", xp: 0, reason });
      } else {
        const payload = prepareAward(reservation as unknown as ReservedActivity, reservation.request_key);
        if (!payload) {
          results.push({ providerActivityId, outcome: "skipped", xp: 0, reason: "not_awardable" });
        } else {
          const finalized = await finalize(payload);
          if (finalized.duplicate) {
            results.push({ providerActivityId, outcome: "skipped", xp: 0, reason: "already_awarded" });
          } else if (finalized.status === "awarded") {
            results.push({ providerActivityId, outcome: "awarded", xp: Number(finalized.xp ?? 0), reason: null });
          } else {
            results.push({ providerActivityId, outcome: "skipped", xp: 0, reason: finalized.status ?? payload.status });
          }
        }
      }
      consecutiveFailures = 0;
    } catch (error) {
      consecutiveFailures++;
      results.push({ providerActivityId, outcome: "failed", xp: 0, reason: errorReason(error) });
    }
  }
  return results;
}

export function summarizeAwardResults(results: readonly AwardItemResult[]) {
  const count = (outcome: AwardOutcome) => results.filter((item) => item.outcome === outcome).length;
  const failed = count("failed") + count("not_attempted");
  const awarded = count("awarded");
  return {
    awarded,
    skipped: count("skipped"),
    failed: count("failed"),
    notAttempted: count("not_attempted"),
    expAwarded: results.reduce((sum, item) => sum + (item.outcome === "awarded" ? item.xp : 0), 0),
    status: failed === 0 ? "completed" : awarded > 0 || count("skipped") > 0 ? "partial" : "failed",
  } as const;
}

export async function finishAward(
  reservation: ReservedActivity,
  payload: FinalizePayload | null,
  finalize: (input: FinalizePayload) => Promise<unknown>,
) {
  if (!payload) return reservation;
  return await finalize(payload);
}

