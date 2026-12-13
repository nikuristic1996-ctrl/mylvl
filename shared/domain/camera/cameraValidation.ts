import { validateExerciseEstimate, type ExerciseValidation, type ExerciseValidationResult } from "../exp/gameEngine.ts";

export type CameraExerciseType = "pushups" | "squats" | "situps" | "plank";
export type CameraExerciseMetric = "repetitions" | "hold_seconds";
export type CameraExerciseSubmission = {
  sessionId: string;
  exerciseType: CameraExerciseType;
  metricType: CameraExerciseMetric;
  reportedAmount: number;
  detectedAmount: number;
  reportedReps?: number;
  detectedReps?: number;
  reportedHoldSeconds?: number;
  detectedHoldSeconds?: number;
  confidence: number;
  recordingDurationSeconds: number;
  modelVersion: string;
  validationVersion: string;
  usableFrames: number;
  usableRatio: number;
  deviationPercent: number | null;
  /** mylvl-pose-v2 only: tracking quality reported by the client recognizer. */
  totalFrames?: number;
  missingPoseFrames?: number;
  frozenFrames?: number;
  medianFrameIntervalMs?: number;
  p95InferenceMs?: number;
  /** mylvl-pose-v3 only (optional, diagnostic): automatically detected dominant camera view and pose engine delegate. */
  detectedPerspective?: CameraDetectedPerspective;
  poseDelegate?: CameraPoseDelegate;
};
export type CameraDetectedPerspective = "front" | "diagonal" | "side" | "mixed" | "unknown";
export type CameraPoseDelegate = "GPU" | "CPU";
export const CAMERA_DETECTED_PERSPECTIVES: readonly CameraDetectedPerspective[] = ["front", "diagonal", "side", "mixed", "unknown"];
export const CAMERA_POSE_DELEGATES: readonly CameraPoseDelegate[] = ["GPU", "CPU"];
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const CAMERA_MAX_RECORDING_SECONDS = 90;
export const CAMERA_MIN_CONFIDENCE = 0.60;
export const CAMERA_MIN_USABLE_FRAMES = 12;
export const CAMERA_MIN_USABLE_RATIO = 0.65;
export const CAMERA_MIN_RECORDING_SECONDS = 2;
export const CAMERA_MAX_REPETITIONS = 500;
export const CAMERA_MAX_DEVIATION_PERCENT = 10;
export const CAMERA_MODEL_VERSION = "pose_landmarker_lite_float16_v1";
/** Current recognizer version produced by the app (adaptive perspective, partial bodies, 3D landmarks). */
export const CAMERA_VALIDATION_VERSION = "mylvl-pose-v3";
/**
 * Previous recognizer version. Uses the same tracking-quality payload and consistency checks as v3.
 * Accepted while public.camera_validation_versions allows it (time-limited once v3 is rolled out).
 */
export const CAMERA_V2_VALIDATION_VERSION = "mylvl-pose-v2";
/**
 * Previous recognizer version. Still parsed so that clients with a cached v1 bundle keep working
 * during the rollout window and already reserved v1 sessions can be finalised. Whether a v1
 * session may still be reserved is decided by the database (public.camera_validation_versions,
 * time-limited), so v1 cannot be used as a permanent bypass.
 */
export const CAMERA_LEGACY_VALIDATION_VERSION = "mylvl-pose-v1";
export const CAMERA_PARSED_VALIDATION_VERSIONS = [CAMERA_VALIDATION_VERSION, CAMERA_V2_VALIDATION_VERSION, CAMERA_LEGACY_VALIDATION_VERSION] as const;
/** Versions that report tracking quality and are checked by {@link cameraV2ConsistencyError}. */
export const CAMERA_TRACKED_VALIDATION_VERSIONS: readonly string[] = [CAMERA_VALIDATION_VERSION, CAMERA_V2_VALIDATION_VERSION];
/** v2 plausibility: no counted repetition can be shorter than the fastest accepted cycle (front push-up, 300 ms). */
export const CAMERA_V2_MIN_SECONDS_PER_REPETITION = 0.3;
export const CAMERA_V2_MAX_FRAME_INTERVAL_MS = 2000;
export const CAMERA_V2_MAX_INFERENCE_MS = 10000;
export type CameraExerciseParseResult = { ok: true; value: CameraExerciseSubmission } | { ok: false; error: string };

export function compareCameraEstimate(input: {
  reportedAmount: number; detectedAmount: number; confidence: number; minimumConfidence?: number;
}): ExerciseValidationResult {
  const validation: ExerciseValidation = {
    detectedAmount: input.detectedAmount,
    userEstimate: input.reportedAmount,
    confidence: input.confidence,
    minimumConfidence: input.minimumConfidence ?? CAMERA_MIN_CONFIDENCE,
    maximumDeviationPercent: CAMERA_MAX_DEVIATION_PERCENT,
  };
  return validateExerciseEstimate(validation);
}

export function meetsCameraRecordingMinimums(recording: {
  usableFrames: number;
  usableRatio: number;
  confidence: number;
  recordingDurationSeconds: number;
}): boolean {
  const { usableFrames, usableRatio, confidence, recordingDurationSeconds } = recording;
  return Number.isSafeInteger(usableFrames) && usableFrames >= CAMERA_MIN_USABLE_FRAMES
    && Number.isFinite(usableRatio) && usableRatio >= CAMERA_MIN_USABLE_RATIO && usableRatio <= 1
    && Number.isFinite(confidence) && confidence >= CAMERA_MIN_CONFIDENCE && confidence <= 1
    && Number.isFinite(recordingDurationSeconds) && recordingDurationSeconds >= CAMERA_MIN_RECORDING_SECONDS
    && recordingDurationSeconds <= CAMERA_MAX_RECORDING_SECONDS;
}

/** Validates the user estimate while preserving the detected value as the only award metric. */
export function parseCameraExerciseSubmission(input: unknown, expectedType?: CameraExerciseType): CameraExerciseParseResult {
  if (!input || typeof input !== "object") return { ok: false, error: "Camera recognition details are required." };
  const item = input as Record<string, unknown>;
  const numeric = (key: string) => typeof item[key] === "number" ? item[key] as number : Number.NaN;
  const exerciseType = (item.exerciseType ?? expectedType) as CameraExerciseType;
  if (!["pushups", "squats", "situps", "plank"].includes(exerciseType) || (expectedType && exerciseType !== expectedType)) {
    return { ok: false, error: "Camera exercise type does not match the selected activity." };
  }
  const metricType: CameraExerciseMetric = exerciseType === "plank" ? "hold_seconds" : "repetitions";
  if (item.metricType !== undefined && item.metricType !== metricType) return { ok: false, error: "The camera metric does not match this exercise." };
  const reportedAmount = exerciseType === "plank" ? numeric("reportedHoldSeconds") : numeric("reportedReps");
  const detectedAmount = exerciseType === "plank" ? numeric("detectedHoldSeconds") : numeric("detectedReps");
  const value: CameraExerciseSubmission = {
    sessionId: typeof item.sessionId === "string" ? item.sessionId : "",
    exerciseType, metricType, reportedAmount, detectedAmount,
    ...(exerciseType === "plank" ? { reportedHoldSeconds: reportedAmount, detectedHoldSeconds: detectedAmount }
      : { reportedReps: reportedAmount, detectedReps: detectedAmount }),
    confidence: numeric("confidence"),
    recordingDurationSeconds: numeric("recordingDurationSeconds"),
    modelVersion: typeof item.modelVersion === "string" ? item.modelVersion : "",
    validationVersion: typeof item.validationVersion === "string" ? item.validationVersion : "",
    usableFrames: numeric("usableFrames"),
    usableRatio: numeric("usableRatio"),
    deviationPercent: typeof item.deviationPercent === "number" ? item.deviationPercent : null,
  };
  const isV2 = CAMERA_TRACKED_VALIDATION_VERSIONS.includes(value.validationVersion);
  if (isV2) {
    value.totalFrames = numeric("totalFrames");
    value.missingPoseFrames = numeric("missingPoseFrames");
    value.frozenFrames = numeric("frozenFrames");
    value.medianFrameIntervalMs = numeric("medianFrameIntervalMs");
    value.p95InferenceMs = numeric("p95InferenceMs");
  }
  if (!UUID_PATTERN.test(value.sessionId)) return { ok: false, error: "Camera session ID must be a valid UUID." };
  const amountIsValid = exerciseType === "plank"
    ? Number.isFinite(reportedAmount) && Number.isFinite(detectedAmount) && reportedAmount > 0 && detectedAmount > 0 && reportedAmount <= CAMERA_MAX_RECORDING_SECONDS && detectedAmount <= CAMERA_MAX_RECORDING_SECONDS
    : Number.isSafeInteger(reportedAmount) && Number.isSafeInteger(detectedAmount) && reportedAmount >= 1 && detectedAmount >= 1 && reportedAmount <= CAMERA_MAX_REPETITIONS && detectedAmount <= CAMERA_MAX_REPETITIONS;
  if (!amountIsValid || !Number.isSafeInteger(value.usableFrames) || value.usableFrames < CAMERA_MIN_USABLE_FRAMES) {
    return { ok: false, error: "The reported and detected values must be valid and enough usable frames are required." };
  }
  if (!meetsCameraRecordingMinimums(value)) {
    return { ok: false, error: "Camera confidence, usable frames, or recording duration did not meet the required limits." };
  }
  if (value.modelVersion !== CAMERA_MODEL_VERSION
    || !(CAMERA_PARSED_VALIDATION_VERSIONS as readonly string[]).includes(value.validationVersion)) {
    return { ok: false, error: "Camera model and validation versions are required." };
  }
  if (value.validationVersion === CAMERA_VALIDATION_VERSION) {
    if (item.detectedPerspective !== undefined) {
      if (!(CAMERA_DETECTED_PERSPECTIVES as readonly unknown[]).includes(item.detectedPerspective)) return { ok: false, error: "The detected camera view is invalid." };
      value.detectedPerspective = item.detectedPerspective as CameraDetectedPerspective;
    }
    if (item.poseDelegate !== undefined) {
      if (!(CAMERA_POSE_DELEGATES as readonly unknown[]).includes(item.poseDelegate)) return { ok: false, error: "The pose engine delegate is invalid." };
      value.poseDelegate = item.poseDelegate as CameraPoseDelegate;
    }
  }
  if (isV2) {
    const v2Error = cameraV2ConsistencyError(value);
    if (v2Error) return { ok: false, error: v2Error };
  }
  const result = compareCameraEstimate({ reportedAmount, detectedAmount, confidence: value.confidence });
  if (result.status !== "accepted") return { ok: false, error: `Camera estimate validation failed: ${result.status}; the maximum difference is 10%.` };
  if (value.deviationPercent !== null && (!Number.isFinite(value.deviationPercent) || Math.abs(value.deviationPercent - (result.deviationPercent ?? 0)) > 0.02)) {
    return { ok: false, error: "The submitted validation difference did not match the server calculation." };
  }
  value.deviationPercent = result.deviationPercent;
  return { ok: true, value };
}

/**
 * Server-checkable consistency of a mylvl-pose-v2 or mylvl-pose-v3 submission. These checks cannot prove that a
 * movement happened (the pose analysis runs on the device); they reject internally inconsistent
 * or physically implausible reports.
 */
export function cameraV2ConsistencyError(value: CameraExerciseSubmission): string | null {
  const { totalFrames, missingPoseFrames, frozenFrames, medianFrameIntervalMs, p95InferenceMs } = value;
  if (!Number.isSafeInteger(totalFrames) || !Number.isSafeInteger(missingPoseFrames) || !Number.isSafeInteger(frozenFrames)
    || (totalFrames as number) < value.usableFrames || (missingPoseFrames as number) < 0 || (frozenFrames as number) < 0
    || (missingPoseFrames as number) + (frozenFrames as number) > (totalFrames as number) - value.usableFrames) {
    return "Camera frame counts are inconsistent.";
  }
  if (Math.abs(value.usableFrames / (totalFrames as number) - value.usableRatio) > 0.001) {
    return "The usable frame ratio does not match the reported frame counts.";
  }
  if (!Number.isFinite(medianFrameIntervalMs) || (medianFrameIntervalMs as number) <= 0 || (medianFrameIntervalMs as number) > CAMERA_V2_MAX_FRAME_INTERVAL_MS
    || !Number.isFinite(p95InferenceMs) || (p95InferenceMs as number) < 0 || (p95InferenceMs as number) > CAMERA_V2_MAX_INFERENCE_MS) {
    return "Camera tracking quality values are missing or out of range.";
  }
  if (value.exerciseType === "plank") {
    if (value.detectedAmount > value.recordingDurationSeconds + 0.05) return "The validated hold cannot be longer than the recording.";
  } else if (value.detectedAmount > Math.floor(value.recordingDurationSeconds / CAMERA_V2_MIN_SECONDS_PER_REPETITION) + 1) {
    return "Too many repetitions were reported for the recording duration.";
  }
  return null;
}
