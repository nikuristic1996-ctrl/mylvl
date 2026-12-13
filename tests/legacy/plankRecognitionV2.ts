// Frozen copy of the mylvl-pose-v2 plank recognizer (Phase 6.22a). Comparison reference only.
import {
  CAMERA_MAX_RECORDING_SECONDS, CAMERA_MIN_CONFIDENCE, CAMERA_MIN_RECORDING_SECONDS,
  CAMERA_MIN_USABLE_FRAMES, CAMERA_MIN_USABLE_RATIO, meetsCameraRecordingMinimums,
} from "../../shared/domain/camera/cameraValidation.ts";
import { jointAngle, type PoseFrame } from "./poseRecognitionV2.ts";
import { FrozenPoseDetector, TrackingStats, insideFrame, landmarkVisibility, type TrackingQuality } from "../../src/features/camera/poseTracking.ts";

const MIN_VISIBILITY = 0.55;
/** Base limit for one credited sample interval (unchanged from v1 for fast devices). */
export const MAX_PLANK_SAMPLE_GAP_MS = 200;
/** Conservative absolute ceiling for the device-adaptive interval limit. */
export const MAX_ADAPTIVE_PLANK_GAP_MS = 400;
const ADAPTIVE_GAP_FACTOR = 1.5;
const MAX_BODY_TILT_DEGREES = 25;
const MIN_BODY_LINE_ANGLE = 155;
const MIN_KNEE_ANGLE = 145;
const FOREARM_ANGLE_RANGE: [number, number] = [45, 140];

export type PlankFrameResult = {
  valid: boolean;
  validSeconds: number;
  confidence: number;
  warning?: string;
  deviceTooSlow: boolean;
};
export type PlankAnalysis = {
  validSeconds: number;
  recordingSeconds: number;
  invalidSeconds: number;
  confidence: number;
  totalFrames: number;
  usableFrames: number;
  usableRatio: number;
  warnings: string[];
  validationReady: boolean;
  deviceTooSlow: boolean;
  tracking: TrackingQuality;
};

/**
 * Sample classes. "valid": posture checked and correct. "invalid": body visible but the
 * posture is wrong (evidence against the hold). "dropout": a fresh image in which the model
 * could not see the body reliably (no evidence either way). "frozen": no fresh image.
 */
type SampleKind = "valid" | "invalid" | "dropout" | "frozen";

const LEFT_SIDE = [11, 13, 15, 23, 25, 27];
const RIGHT_SIDE = [12, 14, 16, 24, 26, 28];
const SLOW_DEVICE_WARNING = "This device analyses the camera too slowly for a reliable plank time. Close other apps or use a faster device.";

function pixel(landmark: { x: number; y: number }, frame: PoseFrame) {
  return { x: landmark.x * frame.width, y: landmark.y * frame.height };
}

/**
 * Credit for the interval between two consecutive fresh samples (mylvl-pose-v2):
 *
 * - The interval is only considered when 0 < dt <= limit (device-adaptive, see below).
 * - valid → valid: the whole interval (identical to v1).
 * - valid ↔ dropout: half of the interval. Each valid sample represents the time up to the
 *   midpoint towards its neighbour; the dropout itself earns nothing.
 * - valid ↔ invalid, valid ↔ frozen, and every pair without a valid sample: nothing.
 *
 * Consequences: a session without dropouts is credited exactly as in v1; an isolated dropout
 * costs one interval instead of two; an observed wrong posture is never bridged; frozen or
 * missing camera images never earn time; and the credit can never exceed the recording.
 */
export function plankIntervalCredit(previous: SampleKind, current: SampleKind, dtMs: number, limitMs: number): number {
  if (!Number.isFinite(dtMs) || dtMs <= 0 || dtMs > limitMs) return 0;
  if (previous === "valid" && current === "valid") return dtMs;
  if ((previous === "valid" && current === "dropout") || (previous === "dropout" && current === "valid")) return dtMs / 2;
  return 0;
}

/** Device-adaptive interval limit: 1.5 × recent median spacing, never below 200 ms nor above 400 ms. */
export function adaptivePlankGap(recentMedianIntervalMs: number | null): number {
  if (recentMedianIntervalMs === null || !Number.isFinite(recentMedianIntervalMs)) return MAX_PLANK_SAMPLE_GAP_MS;
  return Math.min(MAX_ADAPTIVE_PLANK_GAP_MS, Math.max(MAX_PLANK_SAMPLE_GAP_MS, recentMedianIntervalMs * ADAPTIVE_GAP_FACTOR));
}

/** Timestamp-based side-view forearm-plank detector. It never counts frame totals. */
export class PlankHoldRecognizer {
  private totalFrames = 0;
  private validFrames = 0;
  private confidenceSum = 0;
  private validMilliseconds = 0;
  private previous: { kind: SampleKind; at: number } | null = null;
  private lastFreshAt: number | null = null;
  private slowIntervals = 0;
  private freshIntervals = 0;
  private warningCounts = new Map<string, number>();
  private readonly frozen = new FrozenPoseDetector();
  private readonly stats = new TrackingStats();

  get validSeconds() { return this.validMilliseconds / 1000; }

  /** True when the device cannot sample often enough for the conservative interval ceiling. */
  get deviceTooSlow() {
    const median = this.stats.recentMedianInterval();
    // Slow means: typical samples are already beyond the ceiling, or more than a fifth of all
    // intervals exceeded the limit and therefore earned nothing.
    return (median !== null && median > MAX_ADAPTIVE_PLANK_GAP_MS)
      || (this.freshIntervals >= 10 && this.slowIntervals / this.freshIntervals > 0.2);
  }

  process(frame: PoseFrame): PlankFrameResult {
    this.totalFrames++;
    if (!Number.isFinite(frame.timestampMs) || (this.lastFreshAt !== null && frame.timestampMs <= this.lastFreshAt)) {
      // Out-of-order data breaks continuity completely.
      this.previous = null;
      return this.invalid("Camera frames arrived out of order.");
    }
    this.stats.recordSample(frame.timestampMs, frame.inferenceMs);
    if (!frame.width || !frame.height || frame.landmarks.length < 29) return this.sample("dropout", frame.timestampMs, "Keep the whole body in view from the side.");
    if (this.frozen.isFrozen(frame.landmarks)) {
      this.stats.frozenFrames++;
      return this.sample("frozen", frame.timestampMs, "The camera image froze. Keep MYLVL in the foreground and retry.");
    }
    const left = LEFT_SIDE.map((i) => frame.landmarks[i]);
    const right = RIGHT_SIDE.map((i) => frame.landmarks[i]);
    const leftScores = left.map(landmarkVisibility);
    const rightScores = right.map(landmarkVisibility);
    const useRight = Math.min(...rightScores) > Math.min(...leftScores);
    const required = useRight ? right : left;
    const scores = useRight ? rightScores : leftScores;
    if (scores.some((score) => score < MIN_VISIBILITY)) return this.sample("dropout", frame.timestampMs, "Keep shoulder, elbow, hip, knee and ankle visible.");
    if (required.some((item) => !insideFrame(item))) {
      return this.sample("dropout", frame.timestampMs, "Move the camera back until your full body fits in frame.");
    }
    const [shoulder, elbow, wrist, hip, knee, ankle] = required.map((item) => pixel(item, frame));
    const bodyLine = jointAngle(shoulder, hip, ankle);
    const kneeAngle = jointAngle(hip, knee, ankle);
    const forearmAngle = jointAngle(shoulder, elbow, wrist);
    const bodyTilt = Math.atan2(Math.abs(shoulder.y - ankle.y), Math.abs(shoulder.x - ankle.x)) * 180 / Math.PI;
    const valid = bodyTilt <= MAX_BODY_TILT_DEGREES && elbow.y > shoulder.y
      && bodyLine >= MIN_BODY_LINE_ANGLE && kneeAngle >= MIN_KNEE_ANGLE
      && forearmAngle >= FOREARM_ANGLE_RANGE[0] && forearmAngle <= FOREARM_ANGLE_RANGE[1];
    if (!valid) return this.sample("invalid", frame.timestampMs, "Align shoulder, hip, knee and ankle; keep your forearm under the shoulder.");
    this.validFrames++;
    this.confidenceSum += scores.reduce((sum, score) => sum + score, 0) / scores.length;
    return this.sample("valid", frame.timestampMs);
  }

  /**
   * A fresh image without a detected pose (pass its timestamp), or — without a timestamp —
   * a repeated/stalled camera image. Neither ever earns time.
   */
  missingFrame(timestampMs?: number): PlankFrameResult {
    this.totalFrames++;
    if (timestampMs === undefined || !Number.isFinite(timestampMs) || (this.lastFreshAt !== null && timestampMs <= this.lastFreshAt)) {
      this.stats.frozenFrames++;
      this.previous = null;
      return this.invalid("No reliable pose was detected.");
    }
    this.stats.recordSample(timestampMs);
    this.stats.missingPoseFrames++;
    return this.sample("dropout", timestampMs, "No reliable pose was detected.");
  }

  finish(recordingSeconds: number): PlankAnalysis {
    const total = Math.max(0, Math.min(CAMERA_MAX_RECORDING_SECONDS, Number.isFinite(recordingSeconds) ? recordingSeconds : 0));
    const validSeconds = Math.min(total, this.validSeconds);
    const usableRatio = this.totalFrames ? this.validFrames / this.totalFrames : 0;
    const confidence = this.currentConfidence();
    const warnings = [...this.warningCounts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([warning])=>warning);
    const deviceTooSlow = this.deviceTooSlow;
    if (deviceTooSlow && !warnings.includes(SLOW_DEVICE_WARNING)) warnings.unshift(SLOW_DEVICE_WARNING);
    if (validSeconds < 10) warnings.push("At least 10 validated seconds are needed for the first EXP interval.");
    if (usableRatio < CAMERA_MIN_USABLE_RATIO || confidence < CAMERA_MIN_CONFIDENCE) {
      warnings.push("Tracking was interrupted too often to validate this hold.");
    }
    if (this.validFrames < CAMERA_MIN_USABLE_FRAMES) warnings.push("Too few usable frames were captured.");
    if (recordingSeconds < CAMERA_MIN_RECORDING_SECONDS) warnings.push("Record for at least two seconds.");
    return {
      validSeconds, recordingSeconds: total, invalidSeconds: Math.max(0,total-validSeconds),
      confidence, totalFrames: this.totalFrames, usableFrames: this.validFrames, usableRatio, warnings, deviceTooSlow,
      validationReady: validSeconds > 0 && meetsCameraRecordingMinimums({
        usableFrames: this.validFrames, usableRatio, confidence, recordingDurationSeconds: recordingSeconds,
      }),
      tracking: this.stats.summary(this.totalFrames, this.validFrames),
    };
  }

  private sample(kind: SampleKind, at: number, warning?: string): PlankFrameResult {
    if (this.previous) {
      const dt = at - this.previous.at;
      const limit = adaptivePlankGap(this.stats.recentMedianInterval());
      this.freshIntervals++;
      if (dt > limit) this.slowIntervals++;
      this.validMilliseconds += plankIntervalCredit(this.previous.kind, kind, dt, limit);
    }
    this.previous = { kind, at };
    this.lastFreshAt = at;
    if (warning) this.warningCounts.set(warning, (this.warningCounts.get(warning) ?? 0) + 1);
    return { valid: kind === "valid", validSeconds: this.validSeconds, confidence: this.currentConfidence(), warning, deviceTooSlow: this.deviceTooSlow };
  }

  private invalid(warning: string): PlankFrameResult {
    this.warningCounts.set(warning,(this.warningCounts.get(warning)??0)+1);
    return { valid: false, validSeconds: this.validSeconds, confidence: this.currentConfidence(), warning, deviceTooSlow: this.deviceTooSlow };
  }
  private currentConfidence() {
    return this.validFrames ? Math.max(0,Math.min(1,this.confidenceSum/this.validFrames*(this.validFrames/Math.max(1,this.totalFrames)))) : 0;
  }
}
