import {
  CAMERA_MAX_RECORDING_SECONDS, CAMERA_MIN_CONFIDENCE, CAMERA_MIN_RECORDING_SECONDS,
  CAMERA_MIN_USABLE_FRAMES, CAMERA_MIN_USABLE_RATIO, meetsCameraRecordingMinimums,
} from "../supabase/functions/_shared/cameraValidation.ts";
import type { PoseFrame } from "./poseRecognition.ts";
import { FrozenPoseDetector, TrackingStats, type TrackingQuality } from "./poseTracking.ts";
import { LandmarkSmoother } from "./poseFilter.ts";
import {
  LM, PerspectiveTracker, SIDES, angle2, angle3, angleFromHorizontal2, dist2, estimateSideness, inclinationFromUp3,
  mid2, mid3, px, sideIndex, wp, type GeometryFrame, type PerspectiveLabel,
} from "./poseGeometry.ts";

/** Base limit for one credited sample interval (unchanged from v1/v2 for fast devices). */
export const MAX_PLANK_SAMPLE_GAP_MS = 200;
/**
 * Absolute ceiling of the device-adaptive interval limit. Intervals longer than this are never
 * credited, whatever their end points are; slower devices are reported as too slow.
 */
export const MAX_ADAPTIVE_PLANK_GAP_MS = 600;
/**
 * Sample-based estimate (mylvl-pose-v3): the camera only sees the body at discrete instants, so
 * the hold time is an estimate from samples. We make no assumption about how quickly a plank can
 * be left and resumed. Instead each checked, valid plank frame represents at most this much time
 * on either side of it. Time farther than this from every valid observation is unobserved and
 * never credited.
 *
 * Technical basis: 150 ms is half the frame spacing of a 3.3 fps analysis (300 ms), the slowest
 * rate at which typical phones still deliver usable pose frames for every movement phase in our
 * replay tests. At ≥ 3.3 fps (every phone that tracks reps reliably) a gap between two valid
 * frames is credited in full, exactly as in v2. On slower devices every gap is capped at 300 ms,
 * so the credited share drops with the observation density (2 fps → at most 60 %), and an
 * unobserved posture break inside one gap can add at most 300 ms.
 */
export const PLANK_SAMPLE_HALF_WINDOW_MS = 150;
const ADAPTIVE_GAP_FACTOR = 1.5;

// Posture thresholds with hysteresis: [enter valid, stay valid].
const TORSO_MIN_INCLINATION: [number, number] = [50, 42];
const UPPER_ARM_MAX_FROM_VERTICAL: [number, number] = [50, 60];
const KNEE_MIN: [number, number] = [125, 115];
const ELBOW_MIN = 45;
const SIDE_TORSO_MAX_TILT_2D: [number, number] = [35, 42];
// Hips may hang below / rise above the shoulder–ankle (or shoulder–knee) line by this share of
// that line's length. Lying on the belly propped on the forearms ("sphinx") exceeds the sag limit.
const HIP_SAG_MAX: [number, number] = [0.06, 0.08];
const HIP_PIKE_MAX: [number, number] = [0.2, 0.24];
// 2D support: the upper arm must reach down by this share of the larger of torso length / shoulder width.
const SUPPORT_MIN_DROP_2D = 0.3;

export type PlankFrameResult = {
  valid: boolean;
  validSeconds: number;
  confidence: number;
  warning?: string;
  deviceTooSlow: boolean;
  perspective?: PerspectiveLabel | null;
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
  perspective: { dominant: PerspectiveLabel | "mixed" | null; shares: Record<PerspectiveLabel, number> };
  worldLandmarkRatio: number;
  /**
   * The hold is a sample-based estimate: each valid frame covers at most ±halfWindowMs.
   * `reduced` = frames were too sparse for full credit (or the device is too slow).
   */
  sampling: { estimated: true; reduced: boolean; halfWindowMs: number };
};

/**
 * Sample classes. "valid": posture checked and plausible. "invalid": body visible but clearly not
 * in a plank (evidence against the hold). "dropout": a fresh image without enough posture evidence
 * (no evidence either way). "frozen": no fresh image.
 */
type SampleKind = "valid" | "invalid" | "dropout" | "frozen";

const LOW_DENSITY_WARNING = "The camera analysed few frames per second, so only time close to a checked plank frame was counted. The validated hold may be shorter than your actual hold.";
const SLOW_DEVICE_WARNING = "This device analyses the camera too slowly for a reliable plank time. Close other apps or use a faster device.";
const MESSAGES = {
  visibility: "Keep a shoulder, an elbow and your hips in the camera view.",
  upright: "Get down into a plank: forearms or hands on the floor, body roughly horizontal.",
  support: "Support yourself on your forearms or hands below the shoulders.",
  line: "Lift your hips off the floor into a roughly straight line.",
  pike: "Lower your hips into a roughly straight line.",
  knees: "Lift your knees off the floor.",
  frozen: "The camera image froze. Keep MYLVL in the foreground and retry.",
  missing: "No reliable pose was detected.",
  order: "Camera frames arrived out of order.",
  engineSwitch: "The pose engine switched to the CPU; the time during the switch was not counted.",
} as const;

/**
 * Credit for the interval between two consecutive fresh samples:
 *
 * - The interval is only considered when 0 < dt <= limit (device-adaptive, see below).
 * - valid → valid: the interval, but at most 2 × {@link PLANK_SAMPLE_HALF_WINDOW_MS} (each valid
 *   sample covers at most 150 ms towards its neighbour).
 * - valid ↔ dropout: the valid sample's share up to the midpoint, at most 150 ms. The dropout
 *   (a fresh image without enough posture evidence) earns nothing itself.
 * - valid ↔ invalid, valid ↔ frozen, and every pair without a valid sample: nothing.
 *
 * Consequences: an observed wrong posture is never bridged; frozen or missing camera images never
 * earn time; a run of dropouts earns at most 150 ms at each end; the total credit never exceeds
 * (number of valid samples) × 300 ms nor the recording.
 */
export function plankIntervalCredit(previous: SampleKind, current: SampleKind, dtMs: number, limitMs: number): number {
  if (!Number.isFinite(dtMs) || dtMs <= 0 || dtMs > limitMs) return 0;
  if (previous === "valid" && current === "valid") return Math.min(dtMs, 2 * PLANK_SAMPLE_HALF_WINDOW_MS);
  if ((previous === "valid" && current === "dropout") || (previous === "dropout" && current === "valid")) return Math.min(dtMs / 2, PLANK_SAMPLE_HALF_WINDOW_MS);
  return 0;
}

/** Device-adaptive interval limit: 1.5 × recent median spacing, never below 200 ms nor above 600 ms. */
export function adaptivePlankGap(recentMedianIntervalMs: number | null): number {
  if (recentMedianIntervalMs === null || !Number.isFinite(recentMedianIntervalMs)) return MAX_PLANK_SAMPLE_GAP_MS;
  return Math.min(MAX_ADAPTIVE_PLANK_GAP_MS, Math.max(MAX_PLANK_SAMPLE_GAP_MS, recentMedianIntervalMs * ADAPTIVE_GAP_FACTOR));
}

type Posture = { kind: "valid" | "invalid" | "dropout"; warning?: string; visibilities: number[] };

/**
 * Plank posture from any perspective (mylvl-pose-v3). Required evidence: the torso orientation
 * (3D, or the image torso line) and one supporting arm (upper arm roughly vertical below the
 * shoulder: forearm and straight-arm planks). Optional evidence, used when visible: body line
 * shoulder–hip–ankle (or knee) and knee extension. Feet are never required.
 */
export function classifyPlankPosture(f: GeometryFrame, sideness: number, wasValid: boolean): Posture {
  const pick = (limits: [number, number]) => limits[wasValid ? 1 : 0];
  const visibilities: number[] = [];
  // Torso orientation.
  let horizontal: boolean | null = null;
  const shoulders3 = mid3(f, LM.leftShoulder, LM.rightShoulder), hips3 = mid3(f, LM.leftHip, LM.rightHip);
  if (shoulders3 && hips3) {
    const inclination = inclinationFromUp3(hips3, shoulders3);
    if (Number.isFinite(inclination)) horizontal = inclination >= pick(TORSO_MIN_INCLINATION);
  }
  const shoulders = mid2(f, LM.leftShoulder, LM.rightShoulder), hips = mid2(f, LM.leftHip, LM.rightHip);
  if (shoulders && hips) visibilities.push(shoulders.v, hips.v);
  if (horizontal === null && shoulders && hips) {
    const dy = hips.y - shoulders.y;
    const left = px(f, LM.leftShoulder), right = px(f, LM.rightShoulder);
    const width = left && right ? dist2(left, right) : 0;
    const upright = dy > 0 && angleFromHorizontal2(shoulders, hips) > 50 && dy > 0.9 * width;
    horizontal = !upright && (sideness < 0.5 || angleFromHorizontal2(shoulders, hips) <= pick(SIDE_TORSO_MAX_TILT_2D));
  }
  // Arm support: an upper arm close to vertical below the shoulder, elbow not folded.
  let support: boolean | null = null;
  for (const side of SIDES) {
    const shoulder3 = wp(f, sideIndex(side, "shoulder")), elbow3 = wp(f, sideIndex(side, "elbow")), wrist3 = wp(f, sideIndex(side, "wrist"));
    let armOk: boolean | null = null;
    if (shoulder3 && elbow3) {
      const fromVertical = 180 - inclinationFromUp3(shoulder3, elbow3);
      armOk = Number.isFinite(fromVertical) && fromVertical <= pick(UPPER_ARM_MAX_FROM_VERTICAL);
      if (armOk && wrist3) armOk = angle3(shoulder3, elbow3, wrist3) >= ELBOW_MIN;
    } else {
      const shoulder = px(f, sideIndex(side, "shoulder")), elbow = px(f, sideIndex(side, "elbow"));
      if (shoulder && elbow) {
        const upperArm = dist2(shoulder, elbow);
        const left = px(f, LM.leftShoulder), right = px(f, LM.rightShoulder);
        const reference = Math.max(shoulders && hips ? dist2(shoulders, hips) : 0, left && right ? dist2(left, right) : 0);
        armOk = upperArm > 2 && elbow.y - shoulder.y >= Math.cos(pick(UPPER_ARM_MAX_FROM_VERTICAL) * Math.PI / 180) * upperArm
          && elbow.y - shoulder.y >= SUPPORT_MIN_DROP_2D * reference;
        const wrist = px(f, sideIndex(side, "wrist"));
        if (armOk && wrist) armOk = angle2(shoulder, elbow, wrist) >= ELBOW_MIN;
        visibilities.push(shoulder.v, elbow.v);
      }
    }
    if (armOk !== null) support = support === true || armOk;
  }
  if (horizontal === null || support === null) return { kind: "dropout", warning: MESSAGES.visibility, visibilities };
  if (!horizontal) return { kind: "invalid", warning: MESSAGES.upright, visibilities };
  if (!support) return { kind: "invalid", warning: MESSAGES.support, visibilities };
  // Optional: hip position relative to the body line and knee extension, only where they can be judged.
  for (const side of SIDES) {
    const s3 = wp(f, sideIndex(side, "shoulder")), h3 = wp(f, sideIndex(side, "hip"));
    const k3 = wp(f, sideIndex(side, "knee")), a3 = wp(f, sideIndex(side, "ankle"));
    if (s3 && h3 && (a3 || k3)) {
      const fault = hipLineFault(s3, h3, (a3 ?? k3)!, pick) ?? (k3 && a3 && angle3(h3, k3, a3) < pick(KNEE_MIN) ? MESSAGES.knees : null);
      if (fault) return { kind: "invalid", warning: fault, visibilities };
      break;
    }
    if (!f.world && sideness >= 0.6) {
      const s = px(f, sideIndex(side, "shoulder")), h = px(f, sideIndex(side, "hip"));
      const k = px(f, sideIndex(side, "knee")), a = px(f, sideIndex(side, "ankle"));
      if (s && h && (a || k)) {
        const end = (a ?? k)!;
        const fault = hipLineFault({ ...s, z: 0 }, { ...h, z: 0 }, { ...end, z: 0 }, pick)
          ?? (k && a && angle2(h, k, a) < pick(KNEE_MIN) ? MESSAGES.knees : null);
        if (fault) return { kind: "invalid", warning: fault, visibilities };
        break;
      }
    }
  }
  return { kind: "valid", visibilities };
}

/**
 * Vertical deviation of the hip from the straight shoulder→end line (end = ankle or knee), as a
 * share of the line length; y points down in image and world coordinates. Positive = sagging.
 */
function hipLineFault(shoulder: { x: number; y: number; z: number }, hip: { x: number; y: number; z: number }, end: { x: number; y: number; z: number }, pick: (limits: [number, number]) => number): string | null {
  const line = { x: end.x - shoulder.x, y: end.y - shoulder.y, z: end.z - shoulder.z };
  const length = Math.hypot(line.x, line.y, line.z);
  if (length <= 0) return null;
  const horizontal = Math.hypot(line.x, line.z);
  const hipHorizontal = Math.hypot(hip.x - shoulder.x, hip.z - shoulder.z);
  const t = horizontal > 1e-6 ? Math.max(0, Math.min(1, hipHorizontal / horizontal)) : 0.5;
  const deviation = (hip.y - (shoulder.y + t * line.y)) / length;
  if (deviation > pick(HIP_SAG_MAX)) return MESSAGES.line;
  if (-deviation > pick(HIP_PIKE_MAX)) return MESSAGES.pike;
  return null;
}

/** Timestamp-based plank detector for every camera perspective. It never counts frame totals. */
export class PlankHoldRecognizer {
  private totalFrames = 0;
  private validFrames = 0;
  private worldFrames = 0;
  private confidenceSum = 0;
  private validMilliseconds = 0;
  private previous: { kind: SampleKind; at: number } | null = null;
  private lastFreshAt: number | null = null;
  private slowIntervals = 0;
  private freshIntervals = 0;
  private creditedIntervals = 0;
  private cappedIntervals = 0;
  private wasValid = false;
  private warningCounts = new Map<string, number>();
  private readonly frozen = new FrozenPoseDetector();
  private readonly stats = new TrackingStats();
  private readonly smoother = new LandmarkSmoother();
  private readonly perspectiveTracker = new PerspectiveTracker();

  get validSeconds() { return this.validMilliseconds / 1000; }
  get perspective() { return this.perspectiveTracker.label; }

  /** True when the device cannot sample often enough for the conservative interval ceiling. */
  get deviceTooSlow() {
    const median = this.stats.recentMedianInterval();
    return (median !== null && median > MAX_ADAPTIVE_PLANK_GAP_MS)
      || (this.freshIntervals >= 10 && this.slowIntervals / this.freshIntervals > 0.2);
  }

  process(frame: PoseFrame): PlankFrameResult {
    this.totalFrames++;
    if (!Number.isFinite(frame.timestampMs) || (this.lastFreshAt !== null && frame.timestampMs <= this.lastFreshAt)) {
      this.previous = null;
      return this.invalid(MESSAGES.order);
    }
    this.stats.recordSample(frame.timestampMs, frame.inferenceMs);
    if (!frame.width || !frame.height || frame.landmarks.length < 29) return this.sample("dropout", frame.timestampMs, MESSAGES.visibility);
    if (this.frozen.isFrozen(frame.landmarks)) {
      this.stats.frozenFrames++;
      return this.sample("frozen", frame.timestampMs, MESSAGES.frozen);
    }
    const world = frame.worldLandmarks && frame.worldLandmarks.length >= 29 ? frame.worldLandmarks : null;
    const smoothed = this.smoother.smooth(frame.landmarks, world, frame.timestampMs);
    const f: GeometryFrame = { landmarks: smoothed.landmarks, world: smoothed.world, width: frame.width, height: frame.height };
    const sideness = this.perspectiveTracker.update(estimateSideness(f), frame.timestampMs) ?? 0.5;
    let posture = classifyPlankPosture(f, sideness, this.wasValid);
    if (posture.kind === "valid") {
      // Smoothing must never hide an observed fault: the unsmoothed frame is checked as well
      // (with the tolerant "stay" thresholds) and a clear fault there invalidates the sample.
      const raw = classifyPlankPosture({ landmarks: frame.landmarks, world, width: frame.width, height: frame.height }, sideness, true);
      if (raw.kind === "invalid") posture = raw;
    }
    this.wasValid = posture.kind === "valid";
    if (posture.kind !== "valid") return this.sample(posture.kind, frame.timestampMs, posture.warning);
    this.validFrames++;
    if (world) this.worldFrames++;
    const v = posture.visibilities.length ? posture.visibilities.reduce((s, x) => s + x, 0) / posture.visibilities.length : 0.8;
    this.confidenceSum += v;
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
      return this.invalid(MESSAGES.missing);
    }
    this.stats.recordSample(timestampMs);
    this.stats.missingPoseFrames++;
    return this.sample("dropout", timestampMs, MESSAGES.missing);
  }

  /**
   * The pose engine is being restarted (GPU→CPU): unmonitored time. The sample chain is cut, so
   * neither the time before the failure nor the switch itself is bridged by interpolation.
   */
  engineInterruption(): PlankFrameResult {
    this.totalFrames++;
    this.stats.missingPoseFrames++;
    this.previous = null;
    this.wasValid = false;
    return this.invalid(MESSAGES.engineSwitch);
  }

  finish(recordingSeconds: number): PlankAnalysis {
    const total = Math.max(0, Math.min(CAMERA_MAX_RECORDING_SECONDS, Number.isFinite(recordingSeconds) ? recordingSeconds : 0));
    const validSeconds = Math.min(total, this.validSeconds);
    const usableRatio = this.totalFrames ? this.validFrames / this.totalFrames : 0;
    const confidence = this.currentConfidence();
    // Occasional dropouts are normal; they are only reported when they mattered.
    const frameQuality = new Set<string>([MESSAGES.missing, MESSAGES.frozen, MESSAGES.visibility]);
    const warnings = [...this.warningCounts.entries()]
      .filter(([warning, count]) => !frameQuality.has(warning) || validSeconds < 10 || count >= 0.1 * Math.max(1, this.totalFrames))
      .sort((a, b) => b[1] - a[1]).slice(0, 3).map(([warning]) => warning);
    const deviceTooSlow = this.deviceTooSlow;
    if (deviceTooSlow && !warnings.includes(SLOW_DEVICE_WARNING)) warnings.unshift(SLOW_DEVICE_WARNING);
    else if (this.sparseSampling()) warnings.unshift(LOW_DENSITY_WARNING);
    if (validSeconds < 10) warnings.push("At least 10 validated seconds are needed for the first EXP interval.");
    if (usableRatio < CAMERA_MIN_USABLE_RATIO || confidence < CAMERA_MIN_CONFIDENCE) warnings.push("Tracking was interrupted too often to validate this hold.");
    if (this.validFrames < CAMERA_MIN_USABLE_FRAMES) warnings.push("Too few usable frames were captured.");
    if (recordingSeconds < CAMERA_MIN_RECORDING_SECONDS) warnings.push("Record for at least two seconds.");
    return {
      validSeconds, recordingSeconds: total, invalidSeconds: Math.max(0, total - validSeconds),
      confidence, totalFrames: this.totalFrames, usableFrames: this.validFrames, usableRatio, warnings, deviceTooSlow,
      validationReady: validSeconds > 0 && meetsCameraRecordingMinimums({
        usableFrames: this.validFrames, usableRatio, confidence, recordingDurationSeconds: recordingSeconds,
      }),
      tracking: this.stats.summary(this.totalFrames, this.validFrames),
      perspective: { dominant: this.perspectiveTracker.dominant(), shares: this.perspectiveTracker.shares() },
      worldLandmarkRatio: this.validFrames ? this.worldFrames / this.validFrames : 0,
      sampling: { estimated: true, reduced: deviceTooSlow || this.sparseSampling(), halfWindowMs: PLANK_SAMPLE_HALF_WINDOW_MS },
    };
  }

  /** More than 10 % of the credited gaps were longer than the sample window and were capped. */
  private sparseSampling() {
    return this.creditedIntervals > 0 && this.cappedIntervals / this.creditedIntervals > 0.1;
  }

  private sample(kind: SampleKind, at: number, warning?: string): PlankFrameResult {
    if (kind !== "valid") this.wasValid = false;
    if (this.previous) {
      const dt = at - this.previous.at;
      const limit = adaptivePlankGap(this.stats.recentMedianInterval());
      this.freshIntervals++;
      if (dt > limit) this.slowIntervals++;
      const credit = plankIntervalCredit(this.previous.kind, kind, dt, limit);
      if (credit > 0) {
        this.creditedIntervals++;
        const uncapped = this.previous.kind === "valid" && kind === "valid" ? dt : dt / 2;
        if (credit < uncapped) this.cappedIntervals++;
      }
      this.validMilliseconds += credit;
    }
    this.previous = { kind, at };
    this.lastFreshAt = at;
    if (warning) this.warningCounts.set(warning, (this.warningCounts.get(warning) ?? 0) + 1);
    return { valid: kind === "valid", validSeconds: this.validSeconds, confidence: this.currentConfidence(), warning, deviceTooSlow: this.deviceTooSlow, perspective: this.perspectiveTracker.label };
  }

  private invalid(warning: string): PlankFrameResult {
    this.warningCounts.set(warning, (this.warningCounts.get(warning) ?? 0) + 1);
    return { valid: false, validSeconds: this.validSeconds, confidence: this.currentConfidence(), warning, deviceTooSlow: this.deviceTooSlow, perspective: this.perspectiveTracker.label };
  }

  private currentConfidence() {
    return this.validFrames ? Math.max(0, Math.min(1, this.confidenceSum / this.validFrames * (this.validFrames / Math.max(1, this.totalFrames)))) : 0;
  }
}
