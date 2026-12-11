import {
  CAMERA_MAX_RECORDING_SECONDS, CAMERA_MAX_REPETITIONS, CAMERA_MIN_CONFIDENCE, CAMERA_MIN_RECORDING_SECONDS,
  CAMERA_MIN_USABLE_FRAMES, CAMERA_MIN_USABLE_RATIO, CAMERA_VALIDATION_VERSION, meetsCameraRecordingMinimums,
} from "../supabase/functions/_shared/cameraValidation.ts";
import { FrozenPoseDetector, TrackingStats, type TrackingQuality } from "./poseTracking.ts";
import { LandmarkSmoother } from "./poseFilter.ts";
import {
  LM, PerspectiveTracker, wp, SIDES, angle2, angleFromHorizontal2, dist2, elevation3, estimateSideness, inclinationFromUp3,
  mid2, mid3, px, sideAngle2, sideAngle3, sideIndex, type GeometryFrame, type PerspectiveLabel,
} from "./poseGeometry.ts";
import { RepSignalCounter, type CueSample, type CueSpec, type SignalPhase } from "./repSignal.ts";

export type ExerciseKind = "pushups" | "squats" | "situps" | "plank";
export type RepExerciseKind = Exclude<ExerciseKind, "plank">;
/** Perspective detected automatically by mylvl-pose-v3 (no manual selection). */
export type CameraPerspective = PerspectiveLabel;
export type PoseLandmark = { x: number; y: number; visibility?: number; presence?: number };
export type PoseWorldLandmark = { x: number; y: number; z: number; visibility?: number; presence?: number };
/**
 * One analysed camera image. `worldLandmarks` are MediaPipe's metric 3D landmarks (optional; the
 * recognizer falls back to image geometry without them). `inferenceMs` is the measured model time.
 */
export type PoseFrame = {
  landmarks: PoseLandmark[];
  worldLandmarks?: PoseWorldLandmark[] | null;
  width: number;
  height: number;
  timestampMs: number;
  inferenceMs?: number;
};
export type RepPhase = SignalPhase;
export type PoseFrameResult = {
  usable: boolean;
  phase: RepPhase;
  repetitions: number;
  confidence: number;
  warning?: string;
  /** Smoothed perspective (0 front … 1 side) and its label; guidance/diagnostics only. */
  sideness?: number | null;
  perspective?: PerspectiveLabel | null;
  /** Fused movement progress (diagnostics only; never shown during a counted session). */
  signal?: number | null;
};
export type PerspectiveSummary = {
  dominant: PerspectiveLabel | "mixed" | null;
  shares: Record<PerspectiveLabel, number>;
};
export type PoseAnalysis = {
  repetitions: number;
  confidence: number;
  totalFrames: number;
  usableFrames: number;
  usableRatio: number;
  durationSeconds: number;
  partialRep: boolean;
  warnings: string[];
  validationReady: boolean;
  tracking: TrackingQuality;
  perspective: PerspectiveSummary;
  /** Share of usable frames that carried MediaPipe 3D world landmarks. */
  worldLandmarkRatio: number;
};

/** Every exercise is recognised from the front, diagonally and from the side (detected automatically). */
export const SUPPORTED_PERSPECTIVES: Record<ExerciseKind, CameraPerspective[]> = {
  pushups: ["front", "diagonal", "side"],
  squats: ["front", "diagonal", "side"],
  situps: ["front", "diagonal", "side"],
  plank: ["front", "diagonal", "side"],
};

const POSE_VERSION = CAMERA_VALIDATION_VERSION;
// Fastest accepted cycle; equals the v2 front push-up limit and the server plausibility (0.3 s per rep).
const MIN_REP_MS = 300;
const MAX_REP_MS = 12_000;
// Squats: start upright, tolerate a strong forward lean, reject only a folded torso.
const SQUAT_MAX_STANDING_INCLINATION = 40;
const SQUAT_MAX_STANDING_KNEE_FLEX = 35;
const SQUAT_MAX_LEAN = 75;
// Push-ups and planks: the torso must not be upright; elbows must bend in a push-up.
const UPRIGHT_MAX_INCLINATION = 45;
const PUSHUP_MIN_ELBOW_RANGE = 15;
// Independent confirmation of a repetition (see cycleCheck). Squats: the knee bends, or the hip
// really descends while at least one body length (shoulder width, hip width, torso) keeps its image
// size (a camera-distance change scales all of them). Push-ups: the elbows bend, or the shoulders
// stay above the hands (a straight-arm shift moves them forward instead).
const KEY_JOINT_MIN_SAMPLES = 3;
const SQUAT_MIN_KNEE_PEAK = 0.35;
const SQUAT_MIN_HIP_DROP = 0.35;
const SQUAT_SCALE_FACTOR = 2;
const SQUAT_DROP_MARGIN = 0.08;
const LENGTH_SMOOTHING = 0.3;
const PUSHUP_MAX_ARM_SHIFT = 0.15;
/**
 * Minimum shortening of the shoulder→hand distance with hidden elbows. The counter itself needs the
 * vertical shoulder–hand gap to shrink by ≥ 13.5 % (half of its 27 % range), so 12 % adds no stricter
 * depth requirement; a straight arm (0 %) or a shoulder shrug (~5–10 %) stays below it.
 */
const PUSHUP_MIN_ARM_SHORTENING = 0.12;
/** The hand must stay planted (image displacement relative to the shoulder–hand distance). */
const PUSHUP_MAX_WRIST_SHIFT = 0.15;
const PUSHUP_RELIABLE_2D_SIDENESS = 0.75;
// Sit-ups / crunches: lying start, torso rises relative to the individual start.
const SITUP_MAX_LYING_ELEVATION_3D = 35;
const SITUP_MAX_LYING_ELEVATION_2D = 30;

export const CUE_SPECS: Record<RepExerciseKind, CueSpec[]> = {
  squats: [
    // Thigh turns from vertical towards horizontal: its vertical image extent shrinks from any view.
    { id: "thigh-vertical", mode: "shrinkRatio", range: 0.38, primary: true, group: "vertical" },
    // Hip approaches the ankle line (needs visible feet; optional).
    { id: "hip-ankle", mode: "shrinkRatio", range: 0.27, primary: true, group: "vertical" },
    { id: "knee-flex-3d", mode: "grow", range: 85, primary: true },
    { id: "knee-flex-2d", mode: "grow", range: 85, primary: true },
    { id: "hip-drop", mode: "grow", range: 0.5, primary: false, group: "vertical" },
  ],
  pushups: [
    // Shoulder approaches the hands on the floor (front: in shoulder widths, side: in arm lengths).
    { id: "shoulder-hand-gap", mode: "shrinkRatio", range: 0.27, primary: true, group: "shoulder" },
    { id: "elbow-flex-3d", mode: "grow", range: 70, primary: true },
    { id: "elbow-flex-2d", mode: "grow", range: 70, primary: true },
  ],
  situps: [
    { id: "torso-elevation-3d", mode: "grow", range: 40, primary: true },
    { id: "torso-elevation-2d", mode: "grow", range: 40, primary: true },
    // Shoulders (or head when shoulders are hidden) rise in the image, in body-scale units.
    { id: "upper-body-rise", mode: "grow", range: 0.5, primary: true },
    { id: "head-rise", mode: "grow", range: 0.6, primary: false },
  ],
};

/** Share of frames a dropout / visibility hint must affect before it is reported for a recognised set. */
const FRAME_WARNING_SHARE = 0.1;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const MESSAGES = {
  squats: "Keep your hips and knees in the camera view.",
  pushups: "Keep a shoulder and the hand on the same side in the camera view.",
  situps: "Keep your shoulders or head and your hips in the camera view.",
  plank: "Keep a shoulder, an elbow and your hips in the camera view.",
  frozen: "The camera image froze. Keep MYLVL in the foreground and retry.",
  missing: "No reliable pose was detected.",
  order: "Camera frames arrived out of order.",
  incomplete: "Pose landmarks are incomplete.",
  pushupUpright: "Get into a push-up position; arm movements while standing are not counted.",
  pushupElbows: "Bend your elbows; a shoulder shift with straight arms is not counted.",
  squatFold: "Keep your chest up; the torso tipped too far forward.",
  squatKnee: "Keep a knee in the camera view, or your feet together with both hips or your shoulders, so squats can be confirmed.",
  squatKneeBend: "Bend your knees; moving towards or away from the camera is not counted.",
  pushupElbow: "Keep an elbow in the camera view so push-ups can be confirmed.",
  engineSwitch: "The pose engine switched to the CPU; the time during the switch was not monitored and a repetition in progress was not counted.",
  situpStanding: "Lie on your back for sit-ups; forward bends while standing are not counted.",
} as const;

function geometry(frame: { landmarks: PoseLandmark[]; world: PoseWorldLandmark[] | null; width: number; height: number }): GeometryFrame {
  return { landmarks: frame.landmarks, world: frame.world, width: frame.width, height: frame.height };
}

export function jointAngle(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) { return angle2(a, b, c); }

/** Torso inclination from vertical in degrees (3D world landmarks). */
function torsoInclination3(f: GeometryFrame) {
  const shoulders = mid3(f, LM.leftShoulder, LM.rightShoulder), hips = mid3(f, LM.leftHip, LM.rightHip);
  if (!shoulders || !hips) return null;
  const value = inclinationFromUp3(hips, shoulders);
  return Number.isFinite(value) ? value : null;
}

/**
 * Upright torso in the image: the shoulder→hip line is steep and long compared with the shoulder
 * width. From the front a lying torso is foreshortened (short), from the side it is flat.
 */
function upright2(f: GeometryFrame): boolean | null {
  const shoulders = mid2(f, LM.leftShoulder, LM.rightShoulder), hips = mid2(f, LM.leftHip, LM.rightHip);
  if (!shoulders || !hips) return null;
  const dy = hips.y - shoulders.y;
  if (dy <= 0) return false;
  const left = px(f, LM.leftShoulder), right = px(f, LM.rightShoulder);
  const width = left && right ? dist2(left, right) : 0;
  return angleFromHorizontal2(shoulders, hips) > 50 && dy > 0.9 * width;
}

/** True/false when the torso orientation can be judged, null when not enough is visible. */
export function torsoUpright(f: GeometryFrame): boolean | null {
  const inclination = torsoInclination3(f);
  if (inclination !== null) return inclination <= UPRIGHT_MAX_INCLINATION;
  return upright2(f);
}

/** Body scale in pixels that hardly depends on the view: shoulder width or 0.75 × torso length. */
function bodyScaleCandidate(f: GeometryFrame) {
  const left = px(f, LM.leftShoulder), right = px(f, LM.rightShoulder);
  const shoulders = mid2(f, LM.leftShoulder, LM.rightShoulder), hips = mid2(f, LM.leftHip, LM.rightHip);
  const width = left && right ? dist2(left, right) : 0;
  const torso = shoulders && hips ? dist2(shoulders, hips) * 0.75 : 0;
  const scale = Math.max(width, torso);
  return scale > 4 ? scale : null;
}

/**
 * Which body parts are missing for a plausible recognition (setup guidance). Returns null when
 * the minimum information for the exercise is visible from the current camera position.
 */
export function bodyVisibilityHint(kind: ExerciseKind, landmarks: PoseLandmark[] | null): string | null {
  if (!landmarks || landmarks.length < 29) return MESSAGES.missing;
  const f: GeometryFrame = { landmarks, world: null, width: 1000, height: 1000 };
  const any = (indices: number[]) => indices.some((i) => px(f, i) !== null);
  const sameSide = (a: "shoulder" | "elbow" | "wrist" | "hip" | "knee" | "ear", b: "shoulder" | "elbow" | "wrist" | "hip" | "knee" | "ear") =>
    SIDES.some((side) => px(f, sideIndex(side, a)) && px(f, sideIndex(side, b)));
  if (kind === "squats") {
    if (!any([LM.leftHip, LM.rightHip])) return MESSAGES.squats;
    if (any([LM.leftKnee, LM.rightKnee])) return null;
    // Without a knee, a squat is only confirmed by the hip descent at a stable body length (see cycleCheck).
    const width = (a: number, b: number) => { const pa = px(f, a), pb = px(f, b); return pa && pb && dist2(pa, pb) > 30; };
    const length = width(LM.leftHip, LM.rightHip) || width(LM.leftShoulder, LM.rightShoulder) || any([LM.leftShoulder, LM.rightShoulder]);
    return any([LM.leftAnkle, LM.rightAnkle]) && length ? null : MESSAGES.squats;
  }
  if (kind === "pushups") return sameSide("shoulder", "wrist") ? null : MESSAGES.pushups;
  if (kind === "situps") {
    const upper = any([LM.leftShoulder, LM.rightShoulder, LM.leftEar, LM.rightEar, LM.nose]);
    const anchor = any([LM.leftHip, LM.rightHip]) || (px(f, LM.leftShoulder) !== null && px(f, LM.rightShoulder) !== null);
    return upper && anchor ? null : MESSAGES.situps;
  }
  return sameSide("shoulder", "elbow") && any([LM.leftHip, LM.rightHip]) ? null : MESSAGES.plank;
}

/**
 * Advisory setup hint once bodyVisibilityHint passes: the key joint (knee/elbow) is hidden, so a
 * repetition can only be confirmed by a secondary signal, and in some views not at all.
 */
export function confirmationHint(kind: ExerciseKind, landmarks: PoseLandmark[] | null): string | null {
  if (!landmarks || landmarks.length < 29) return null;
  const f: GeometryFrame = { landmarks, world: null, width: 1000, height: 1000 };
  const any = (indices: number[]) => indices.some((i) => px(f, i) !== null);
  if (kind === "squats") return any([LM.leftKnee, LM.rightKnee]) ? null : MESSAGES.squatKnee;
  if (kind === "pushups") return any([LM.leftElbow, LM.rightElbow]) ? null : MESSAGES.pushupElbow;
  return null;
}

/**
 * Push-ups: shoulder→wrist of one side. `dx`/`dz` horizontal offset and `length` in 3D metres
 * (or image pixels in a 2D side view); `wrist` the wrist's image position and `image` the image
 * shoulder–wrist distance (to check that the hand stays planted).
 */
type PushupArm = { dx: number; dz: number; length: number; wrist: { x: number; y: number } | null; image: number };

type Features = {
  samples: CueSample[]; visibilities: number[]; rest: boolean; start: boolean; posture: string | null; elbow?: number | null; missing: string;
  /** Push-ups: the elbow angle is measured in 3D or from the side, so a flat range really means straight arms. */
  elbowReliable?: boolean;
  /** The exercise's key joint (knee for squats, elbow for push-ups) was measurable in this frame. */
  keyJoint?: boolean;
  /**
   * Squats: independent image lengths (shoulder width, hip width, torso). A camera-distance change
   * scales all of them; a squat leaves at least one of them unchanged.
   */
  lengths?: Partial<Record<"shoulders" | "hips" | "torso" | "torsoUpright", number>>;
  /** Push-ups: horizontal shoulder→wrist offset and shoulder–wrist distance (3D, or 2D side view). */
  arm?: PushupArm | null;
};

/**
 * mylvl-pose-v3 repetition recognizer for push-ups, squats and sit-ups/crunches. The camera
 * perspective is detected continuously; all perspectives feed one fused signal and one counter.
 */
export class ExerciseRepRecognizer {
  readonly modelVersion = POSE_VERSION;
  private readonly kind: RepExerciseKind;
  private readonly counter: RepSignalCounter;
  private readonly smoother = new LandmarkSmoother();
  private readonly perspectiveTracker = new PerspectiveTracker();
  private readonly frozen = new FrozenPoseDetector();
  private readonly stats = new TrackingStats();
  private totalFrames = 0;
  private usableFrames = 0;
  private worldFrames = 0;
  private confidenceSum = 0;
  private warningCounts = new Map<string, number>();
  private lastTimestamp: number | null = null;
  private sawPartial = false;
  private lockedSideness: number | null = null;
  private bodyScale: number | null = null;
  private postureFaultFrames = 0;
  private postureFault: string | null = null;
  private elbowMin = Infinity;
  private elbowMax = -Infinity;
  private elbowSamples = 0;
  private keyJointSamples = 0;
  private lengthRange = new Map<string, { min: number; max: number; last: number }>();
  private restArm: PushupArm | null = null;
  private armShiftMax = -Infinity;
  private armShorteningMax = -Infinity;
  private reliableElbowSamples = 0;
  private wristShiftMax = -Infinity;
  private armSamples = 0;
  private lastSignal: number | null = null;

  constructor(kind: RepExerciseKind) {
    this.kind = kind;
    this.counter = new RepSignalCounter(CUE_SPECS[kind], { minRepMs: MIN_REP_MS, maxRepMs: MAX_REP_MS });
  }

  get repetitions() { return this.counter.reps; }
  get currentPhase() { return this.counter.phase; }
  get perspective() { return this.perspectiveTracker.label; }

  process(frame: PoseFrame): PoseFrameResult {
    this.totalFrames++;
    this.stats.recordSample(frame.timestampMs, frame.inferenceMs);
    if (!Number.isFinite(frame.timestampMs) || (this.lastTimestamp !== null && frame.timestampMs <= this.lastTimestamp)) {
      return this.invalidFrame(MESSAGES.order);
    }
    this.lastTimestamp = frame.timestampMs;
    if (!frame.width || !frame.height || frame.landmarks.length < 29) return this.noEvidence(frame.timestampMs, MESSAGES.incomplete);
    if (this.frozen.isFrozen(frame.landmarks)) {
      this.stats.frozenFrames++;
      return this.noEvidence(frame.timestampMs, MESSAGES.frozen);
    }
    const world = frame.worldLandmarks && frame.worldLandmarks.length >= 29 ? frame.worldLandmarks : null;
    const smoothed = this.smoother.smooth(frame.landmarks, world, frame.timestampMs);
    const f = geometry({ landmarks: smoothed.landmarks, world: smoothed.world, width: frame.width, height: frame.height });
    const sidenessNow = this.perspectiveTracker.update(estimateSideness(f), frame.timestampMs);
    // Hysteresis: the perspective weighting is frozen for the duration of one repetition.
    const sideness = this.counter.active && this.lockedSideness !== null ? this.lockedSideness : (sidenessNow ?? 0.5);
    if (this.bodyScale === null) this.bodyScale = bodyScaleCandidate(f);
    const features = this.kind === "squats" ? this.squatFeatures(f, sideness)
      : this.kind === "pushups" ? this.pushupFeatures(f, sideness) : this.situpFeatures(f, sideness);
    if (!features.samples.some((s) => CUE_SPECS[this.kind].find((spec) => spec.id === s.id)?.primary && s.weight > 0)) {
      return this.noEvidence(frame.timestampMs, features.missing);
    }
    this.usableFrames++;
    if (world) this.worldFrames++;
    this.confidenceSum += features.visibilities.length ? features.visibilities.reduce((s, v) => s + v, 0) / features.visibilities.length : 0;
    if (features.rest && !this.counter.active) {
      const candidate = bodyScaleCandidate(f);
      if (candidate) this.bodyScale = this.bodyScale === null ? candidate : this.bodyScale + 0.2 * (candidate - this.bodyScale);
    }
    // Rest reference of the arm: only while the movement signal is at rest (not while lowering).
    if (!this.counter.active && features.rest && features.arm && (this.lastSignal ?? 0) < 0.15) {
      const ema = (a: number, b: number) => a + 0.3 * (b - a);
      const rest = this.restArm, arm = features.arm;
      this.restArm = rest ? {
        dx: ema(rest.dx, arm.dx), dz: ema(rest.dz, arm.dz), length: ema(rest.length, arm.length), image: ema(rest.image, arm.image),
        wrist: rest.wrist && arm.wrist ? { x: ema(rest.wrist.x, arm.wrist.x), y: ema(rest.wrist.y, arm.wrist.y) } : arm.wrist ?? rest.wrist,
      } : arm;
    }
    if (this.counter.active) {
      if (features.posture) { this.postureFaultFrames++; this.postureFault = features.posture; }
      if (features.elbow != null) this.trackElbow(features.elbow);
      this.trackCycleEvidence(features);
    }
    const update = this.counter.update(features.samples, frame.timestampMs, { rest: features.rest, start: features.start },
      () => this.cycleCheck());
    if (update.event === "partial" || update.event === "aborted") {
      this.sawPartial = true;
      if (update.fault) this.warn(update.fault);
    }
    if (update.event === "started" || update.restarted) {
      this.lockedSideness = sidenessNow ?? sideness;
      this.postureFaultFrames = features.posture ? 1 : 0;
      this.postureFault = features.posture;
      this.elbowMin = Infinity; this.elbowMax = -Infinity; this.elbowSamples = 0;
      this.keyJointSamples = 0; this.lengthRange = new Map();
      this.armShiftMax = -Infinity; this.armShorteningMax = -Infinity; this.wristShiftMax = -Infinity; this.armSamples = 0; this.reliableElbowSamples = 0;
      if (features.elbow != null) this.trackElbow(features.elbow);
      this.trackCycleEvidence(features);
    }
    if (!this.counter.active) this.lockedSideness = null;
    this.lastSignal = update.signal;
    if (features.posture && !this.counter.active) this.warn(features.posture);
    return this.result(true, undefined, update.signal);
  }

  /** A fresh camera image in which the model found no pose: unusable, never ignored. */
  missingFrame(timestampMs?: number): PoseFrameResult {
    this.totalFrames++;
    this.stats.recordSample(timestampMs);
    this.stats.missingPoseFrames++;
    return this.noEvidence(timestampMs, MESSAGES.missing);
  }

  /**
   * The pose engine is being restarted (GPU→CPU): the frame is unmonitored and a repetition in
   * progress is dropped, so a movement that was not observed throughout is never counted.
   */
  engineInterruption(timestampMs?: number): PoseFrameResult {
    this.totalFrames++;
    this.stats.recordSample(timestampMs);
    this.stats.missingPoseFrames++;
    if (this.counter.interrupt()) this.sawPartial = true;
    this.lockedSideness = null;
    this.lastSignal = null;
    return this.invalidFrame(MESSAGES.engineSwitch);
  }

  /** The camera delivered no new image for longer than the sampling limit. */
  frozenFrame(): PoseFrameResult {
    this.totalFrames++;
    this.stats.frozenFrames++;
    return this.invalidFrame(MESSAGES.frozen);
  }

  finish(recordingDurationSeconds: number): PoseAnalysis {
    const usableRatio = this.totalFrames ? this.usableFrames / this.totalFrames : 0;
    const confidence = this.currentConfidence();
    // Occasional dropouts or briefly missing body parts are normal and not worth a hint when the
    // set was recognised; form hints are always kept.
    const frameQuality = new Set<string>([MESSAGES.missing, MESSAGES.frozen, MESSAGES[this.kind]]);
    const warnings = [...this.warningCounts.entries()]
      .filter(([warning, count]) => !frameQuality.has(warning) || this.counter.reps === 0 || count >= FRAME_WARNING_SHARE * Math.max(1, this.totalFrames))
      .sort((a, b) => b[1] - a[1]).slice(0, 3).map(([warning]) => warning);
    if (this.sawPartial) warnings.push("A partial repetition was not counted.");
    if (this.counter.reps === 0) warnings.push("No complete repetitions were detected. Check that the required body parts are visible and repeat the set.");
    if (usableRatio < CAMERA_MIN_USABLE_RATIO) warnings.push("Too many frames missed the required body landmarks.");
    if (this.usableFrames < CAMERA_MIN_USABLE_FRAMES) warnings.push("Too few usable frames were captured.");
    if (recordingDurationSeconds < CAMERA_MIN_RECORDING_SECONDS) warnings.push("Record for at least two seconds.");
    if (confidence < CAMERA_MIN_CONFIDENCE) warnings.push("Pose confidence was below the required threshold.");
    return {
      repetitions: this.counter.reps, confidence, totalFrames: this.totalFrames, usableFrames: this.usableFrames,
      usableRatio, durationSeconds: Math.max(0, Math.min(CAMERA_MAX_RECORDING_SECONDS, recordingDurationSeconds)),
      partialRep: this.sawPartial, warnings,
      validationReady: this.counter.reps > 0 && this.counter.reps <= CAMERA_MAX_REPETITIONS && meetsCameraRecordingMinimums({
        usableFrames: this.usableFrames, usableRatio, confidence, recordingDurationSeconds,
      }),
      tracking: this.stats.summary(this.totalFrames, this.usableFrames),
      perspective: { dominant: this.perspectiveTracker.dominant(), shares: this.perspectiveTracker.shares() },
      worldLandmarkRatio: this.usableFrames ? this.worldFrames / this.usableFrames : 0,
    };
  }

  /** Calibration and adaptive ranges, for the diagnostic mode. */
  diagnostics() {
    return {
      bodyScale: this.bodyScale,
      sideness: this.perspectiveTracker.value,
      perspective: this.perspectiveTracker.label,
      signal: this.lastSignal,
      cues: CUE_SPECS[this.kind].map((spec) => ({ id: spec.id, baseline: this.counter.baselineOf(spec.id) ?? null, range: this.counter.rangeOf(spec.id) ?? spec.range })),
    };
  }

  // ---- Exercise features --------------------------------------------------------------------

  private squatFeatures(f: GeometryFrame, side: number): Features {
    const samples: CueSample[] = [];
    const visibilities: number[] = [];
    const hips = mid2(f, LM.leftHip, LM.rightHip), knees = mid2(f, LM.leftKnee, LM.rightKnee), ankles = mid2(f, LM.leftAnkle, LM.rightAnkle);
    if (hips && knees && knees.y - hips.y > 2) {
      const v = Math.min(hips.v, knees.v);
      samples.push({ id: "thigh-vertical", value: knees.y - hips.y, weight: v }); visibilities.push(hips.v, knees.v);
    }
    if (hips && ankles && ankles.y - hips.y > 2) {
      const v = Math.min(hips.v, ankles.v);
      samples.push({ id: "hip-ankle", value: ankles.y - hips.y, weight: 0.8 * v }); visibilities.push(ankles.v);
    }
    const knee3 = sideAngle3(f, ["hip", "knee", "ankle"]);
    if (knee3) samples.push({ id: "knee-flex-3d", value: 180 - knee3.angle, weight: 0.8 * knee3.v });
    const knee2 = sideAngle2(f, ["hip", "knee", "ankle"]);
    if (knee2) samples.push({ id: "knee-flex-2d", value: 180 - knee2.angle, weight: 0.8 * knee2.v * side });
    if (hips && this.bodyScale) samples.push({ id: "hip-drop", value: hips.y / this.bodyScale, weight: 0.4 * hips.v });
    if (!visibilities.length && knee3) visibilities.push(knee3.v);
    const kneeFlex = knee3 ? 180 - knee3.angle : knee2 && side >= 0.5 ? 180 - knee2.angle : null;
    const inclination = torsoInclination3(f);
    const shoulders = mid2(f, LM.leftShoulder, LM.rightShoulder);
    const lean = inclination ?? (shoulders && hips && side >= 0.5 ? 90 - angleFromHorizontal2(hips, shoulders) : null);
    const upright = inclination !== null ? inclination <= SQUAT_MAX_STANDING_INCLINATION : upright2(f) ?? true;
    const legsStraight = kneeFlex === null || kneeFlex <= SQUAT_MAX_STANDING_KNEE_FLEX;
    const standing = !(hips && knees) || hips.y < knees.y;
    const folded = lean !== null && (lean > SQUAT_MAX_LEAN || (shoulders !== null && hips !== null && shoulders.y > hips.y));
    const lengths: Features["lengths"] = {};
    const minLength = 0.03 * Math.max(f.width, f.height);
    const pair = (a: number, b: number) => { const pa = px(f, a), pb = px(f, b); return pa && pb ? dist2(pa, pb) : 0; };
    if (pair(LM.leftShoulder, LM.rightShoulder) > minLength) lengths.shoulders = pair(LM.leftShoulder, LM.rightShoulder);
    if (pair(LM.leftHip, LM.rightHip) > minLength) lengths.hips = pair(LM.leftHip, LM.rightHip);
    if (shoulders && hips && dist2(shoulders, hips) > minLength) {
      lengths.torso = dist2(shoulders, hips);
      // With 3D points (camera-aligned axes) the foreshortening of a leaning torso is undone, so the
      // corrected length only changes with the camera distance (diagonal views, where both widths
      // are small and the plain torso length shrinks while leaning into the squat).
      const s3 = mid3(f, LM.leftShoulder, LM.rightShoulder), h3 = mid3(f, LM.leftHip, LM.rightHip);
      if (s3 && h3) {
        const full = Math.hypot(s3.x - h3.x, s3.y - h3.y, s3.z - h3.z);
        const inImage = full > 0 ? Math.hypot(s3.x - h3.x, s3.y - h3.y) / full : 0;
        if (inImage >= 0.6) lengths.torsoUpright = lengths.torso / inImage;
      }
    }
    return {
      samples, visibilities, rest: upright && legsStraight && standing, start: standing, posture: folded ? MESSAGES.squatFold : null, missing: MESSAGES.squats,
      keyJoint: knee3 !== null || knee2 !== null || knees !== null, lengths,
    };
  }

  private pushupFeatures(f: GeometryFrame, side: number): Features {
    const samples: CueSample[] = [];
    const visibilities: number[] = [];
    let gapSum = 0, gapWeight = 0, gapSides = 0;
    for (const s of SIDES) {
      const shoulder = px(f, sideIndex(s, "shoulder")), wrist = px(f, sideIndex(s, "wrist"));
      if (!shoulder || !wrist || wrist.y - shoulder.y <= 2) continue;
      const v = Math.min(shoulder.v, wrist.v);
      gapSum += (wrist.y - shoulder.y) * v; gapWeight += v; gapSides++; visibilities.push(shoulder.v, wrist.v);
    }
    if (gapWeight > 0) samples.push({ id: "shoulder-hand-gap", value: gapSum / gapWeight, weight: gapWeight / gapSides });
    const elbow3 = sideAngle3(f, ["shoulder", "elbow", "wrist"]);
    if (elbow3) samples.push({ id: "elbow-flex-3d", value: 180 - elbow3.angle, weight: 0.9 * elbow3.v });
    const elbow2 = sideAngle2(f, ["shoulder", "elbow", "wrist"]);
    if (elbow2) { samples.push({ id: "elbow-flex-2d", value: 180 - elbow2.angle, weight: elbow2.v * (0.3 + 0.7 * side) }); visibilities.push(elbow2.v); }
    if (!visibilities.length && elbow3) visibilities.push(elbow3.v);
    const upright = torsoUpright(f);
    // Horizontal shoulder→wrist offset: 3D (x, z), or the image x offset in a side view.
    let arm: Features["arm"] = null;
    for (const s of SIDES) {
      const shoulder3 = wp(f, sideIndex(s, "shoulder")), wrist3 = wp(f, sideIndex(s, "wrist"));
      const shoulder = px(f, sideIndex(s, "shoulder")), wrist = px(f, sideIndex(s, "wrist"));
      if (shoulder3 && wrist3 && shoulder && wrist) {
        const length = Math.hypot(shoulder3.x - wrist3.x, shoulder3.y - wrist3.y, shoulder3.z - wrist3.z);
        if (length > 0.05) {
          arm = { dx: shoulder3.x - wrist3.x, dz: shoulder3.z - wrist3.z, length, wrist: { x: wrist.x, y: wrist.y }, image: dist2(shoulder, wrist) };
          break;
        }
      }
    }
    if (!arm && side >= 0.5) {
      for (const s of SIDES) {
        const shoulder = px(f, sideIndex(s, "shoulder")), wrist = px(f, sideIndex(s, "wrist"));
        if (shoulder && wrist && dist2(shoulder, wrist) > 4) {
          arm = { dx: shoulder.x - wrist.x, dz: 0, length: dist2(shoulder, wrist), wrist: { x: wrist.x, y: wrist.y }, image: dist2(shoulder, wrist) };
          break;
        }
      }
    }
    return {
      keyJoint: elbow3 !== null || elbow2 !== null, arm,
      samples, visibilities, rest: upright !== true, start: upright !== true,
      posture: upright === true ? MESSAGES.pushupUpright : null,
      elbow: elbow3 ? elbow3.angle : elbow2 ? elbow2.angle : null,
      // A straight elbow proves straight arms only in 3D or in a clear side view: in a front or
      // diagonal 2D view a bend in depth (flared elbows, the far arm) can look straight.
      elbowReliable: elbow3 !== null || (elbow2 !== null && side >= PUSHUP_RELIABLE_2D_SIDENESS),
      missing: MESSAGES.pushups,
    };
  }

  private situpFeatures(f: GeometryFrame, side: number): Features {
    const samples: CueSample[] = [];
    const visibilities: number[] = [];
    const hips3 = mid3(f, LM.leftHip, LM.rightHip), shoulders3 = mid3(f, LM.leftShoulder, LM.rightShoulder);
    let elevation3d: number | null = null;
    if (hips3 && shoulders3) {
      elevation3d = elevation3(hips3, shoulders3);
      if (Number.isFinite(elevation3d)) samples.push({ id: "torso-elevation-3d", value: elevation3d, weight: 0.9 * Math.min(hips3.v, shoulders3.v) });
      else elevation3d = null;
    }
    // 2D side elevation: hip → shoulder (or ear, which lies on the same line) of the clearer side.
    let elevation2d: number | null = null;
    let best: { hip: { x: number; y: number; v: number }; upper: { x: number; y: number; v: number } } | null = null;
    for (const s of SIDES) {
      const hip = px(f, sideIndex(s, "hip"));
      const upper = px(f, sideIndex(s, "shoulder")) ?? px(f, sideIndex(s, "ear"));
      if (hip && upper && (!best || Math.min(hip.v, upper.v) > Math.min(best.hip.v, best.upper.v))) best = { hip, upper };
    }
    if (best && dist2(best.hip, best.upper) > 4) {
      const lifted = angleFromHorizontal2(best.hip, best.upper);
      elevation2d = best.upper.y <= best.hip.y ? lifted : -lifted;
      // The image angle of the torso is only meaningful when the camera looks at the body from the
      // side; seen from the head or feet a lying torso appears vertical. Gate it off below ~35 %.
      const sideGate = clamp((side - 0.35) / 0.45, 0, 1);
      if (sideGate > 0) samples.push({ id: "torso-elevation-2d", value: elevation2d, weight: Math.min(best.hip.v, best.upper.v) * sideGate });
      visibilities.push(best.hip.v, best.upper.v);
    }
    const shoulders = mid2(f, LM.leftShoulder, LM.rightShoulder);
    const head = mid2(f, LM.leftEar, LM.rightEar) ?? px(f, LM.nose);
    const upper = shoulders ?? head;
    if (upper && this.bodyScale) {
      samples.push({ id: "upper-body-rise", value: -upper.y / this.bodyScale, weight: 0.8 * upper.v * (shoulders ? 1 : 0.7) });
      visibilities.push(upper.v);
    }
    const nose = px(f, LM.nose);
    if (nose && this.bodyScale) samples.push({ id: "head-rise", value: -nose.y / this.bodyScale, weight: 0.3 * nose.v });
    // Lying start: torso low, legs not hanging below the hips (that would be standing).
    const hips = mid2(f, LM.leftHip, LM.rightHip), knees = mid2(f, LM.leftKnee, LM.rightKnee), ankles = mid2(f, LM.leftAnkle, LM.rightAnkle);
    const knees3 = mid3(f, LM.leftKnee, LM.rightKnee);
    let standing = false;
    if (hips3 && knees3) standing = knees3.y - hips3.y > 0.2;
    else if (hips && knees && this.bodyScale) standing = knees.y - hips.y > 0.6 * this.bodyScale;
    else if (hips && knees && shoulders) standing = knees.y - hips.y > 0.6 * Math.max(4, dist2(shoulders, hips));
    let lowTorso: boolean;
    if (elevation3d !== null) lowTorso = elevation3d <= SITUP_MAX_LYING_ELEVATION_3D;
    else if (elevation2d !== null && side >= 0.5) {
      lowTorso = elevation2d <= SITUP_MAX_LYING_ELEVATION_2D;
      if (hips && ankles && best) lowTorso &&= angleFromHorizontal2(hips, ankles) <= 35 && Math.sign(best.upper.x - hips.x) !== Math.sign(ankles.x - hips.x);
    } else lowTorso = upright2(f) !== true;
    return {
      samples, visibilities, rest: lowTorso && !standing, start: !standing,
      posture: standing ? MESSAGES.situpStanding : null, missing: MESSAGES.situps,
    };
  }

  // ---- Cycle checks -------------------------------------------------------------------------

  private trackElbow(angle: number) {
    this.elbowMin = Math.min(this.elbowMin, angle);
    this.elbowMax = Math.max(this.elbowMax, angle);
    this.elbowSamples++;
  }

  private trackCycleEvidence(features: Features) {
    if (features.keyJoint) this.keyJointSamples++;
    if (features.elbowReliable) this.reliableElbowSamples++;
    // Lengths are short image distances, so landmark jitter is smoothed (EMA) before the range is
    // taken; a real distance change persists over many frames and still shows in full.
    for (const [key, length] of Object.entries(features.lengths ?? {})) {
      const range = this.lengthRange.get(key);
      const value = range ? range.last + LENGTH_SMOOTHING * (length - range.last) : length;
      this.lengthRange.set(key, range ? { min: Math.min(range.min, value), max: Math.max(range.max, value), last: value } : { min: value, max: value, last: value });
    }
    if (features.arm && this.restArm && this.restArm.length > 0) {
      const arm = features.arm, rest = this.restArm;
      const shift = Math.hypot(arm.dx - rest.dx, arm.dz - rest.dz) / rest.length;
      this.armShiftMax = Math.max(this.armShiftMax, shift);
      this.armShorteningMax = Math.max(this.armShorteningMax, 1 - arm.length / rest.length);
      if (arm.wrist && rest.wrist && rest.image > 0) {
        this.wristShiftMax = Math.max(this.wristShiftMax, Math.hypot(arm.wrist.x - rest.wrist.x, arm.wrist.y - rest.wrist.y) / rest.image);
      }
      this.armSamples++;
    }
  }

  /**
   * Exercise-specific confirmation, run just before a repetition is counted. A single geometric
   * signal can also come from moving towards/away from the camera (squats) or from a straight-arm
   * shift (push-ups), so an independent signal must confirm the movement. When none is
   * measurable, the user is asked for a better view (no repetition is invented).
   */
  private cycleCheck(): string | null {
    if (this.postureFaultFrames >= 2 && this.postureFault) return this.postureFault;
    if (this.kind === "squats") {
      const knee = Math.max(this.counter.cyclePeakOf("knee-flex-3d") ?? -Infinity, this.counter.cyclePeakOf("knee-flex-2d") ?? -Infinity);
      if (knee >= SQUAT_MIN_KNEE_PEAK) return null;
      // Otherwise the hips must descend clearly more than a camera-distance change could explain.
      // Moving towards/away scales every body length (shoulder width, hip width, torso, 3D-corrected
      // torso) and shrinks the hip→knee/ankle distance by about the same factor — up to twice that
      // with an elevated camera (perspective). So the relative shrink must exceed twice the change
      // of the most stable body length plus a margin.
      const hipDrop = Math.max(...["hip-drop", "thigh-vertical", "hip-ankle"].map((id) => this.counter.cyclePeakOf(id) ?? -Infinity));
      const changes = [...this.lengthRange.values()].filter((range) => range.min > 0).map((range) => range.max / range.min - 1);
      const scaleChange = changes.length ? Math.min(...changes) : Infinity;
      const ratioDrop = Math.max(...(["thigh-vertical", "hip-ankle"] as const).map((id) =>
        (this.counter.cyclePeakOf(id) ?? -Infinity) * (this.counter.rangeOf(id) ?? 0)));
      if (hipDrop >= SQUAT_MIN_HIP_DROP && ratioDrop >= SQUAT_SCALE_FACTOR * scaleChange + SQUAT_DROP_MARGIN) return null;
      return this.keyJointSamples >= KEY_JOINT_MIN_SAMPLES ? MESSAGES.squatKneeBend : MESSAGES.squatKnee;
    }
    if (this.kind === "pushups") {
      const elbowBent = this.elbowSamples >= KEY_JOINT_MIN_SAMPLES && this.elbowMax - this.elbowMin >= PUSHUP_MIN_ELBOW_RANGE;
      if (elbowBent) return null;
      // A reliably measured straight elbow (3D or clear side view) decides: whatever the
      // shoulders do, straight arms never count.
      if (this.reliableElbowSamples >= KEY_JOINT_MIN_SAMPLES) return MESSAGES.pushupElbows;
      // Elbows hidden: the shoulder→hand distance must really shorten (a straight arm keeps its
      // length — e.g. rocking towards the camera only changes image distances), with the hand
      // planted (lifting the hands also shortens it) and the shoulder above the hand (no
      // straight-arm pivot). Only then is the shoulder–hand approach a bent arm.
      const armOk = this.armSamples >= KEY_JOINT_MIN_SAMPLES
        && this.armShiftMax <= PUSHUP_MAX_ARM_SHIFT
        && this.armShorteningMax >= PUSHUP_MIN_ARM_SHORTENING
        && this.wristShiftMax <= PUSHUP_MAX_WRIST_SHIFT;
      if (armOk) return null;
      return this.elbowSamples >= KEY_JOINT_MIN_SAMPLES ? MESSAGES.pushupElbows : MESSAGES.pushupElbow;
    }
    return null;
  }

  private warn(warning: string) { this.warningCounts.set(warning, (this.warningCounts.get(warning) ?? 0) + 1); }

  private noEvidence(timestampMs: number | undefined, warning: string): PoseFrameResult {
    const update = timestampMs !== undefined && Number.isFinite(timestampMs) ? this.counter.noEvidence(timestampMs) : null;
    if (update?.event === "aborted") this.sawPartial = true;
    return this.invalidFrame(warning);
  }

  private invalidFrame(warning: string): PoseFrameResult {
    this.warn(warning);
    return this.result(false, warning, null);
  }

  private result(usable: boolean, warning: string | undefined, signal: number | null): PoseFrameResult {
    return {
      usable, phase: this.counter.phase, repetitions: this.counter.reps, confidence: this.currentConfidence(),
      ...(warning ? { warning } : {}),
      sideness: this.perspectiveTracker.value, perspective: this.perspectiveTracker.label, signal,
    };
  }

  private currentConfidence() {
    if (!this.totalFrames || !this.usableFrames) return 0;
    const meanVisibility = this.confidenceSum / this.usableFrames;
    return Math.max(0, Math.min(1, meanVisibility * (this.usableFrames / this.totalFrames)));
  }
}

export const poseModelVersion = "pose_landmarker_lite_float16_v1";
export const POSE_RECOGNITION_VERSION = POSE_VERSION;
export const MIN_POSE_CONFIDENCE = CAMERA_MIN_CONFIDENCE;
