// Frozen copy of the mylvl-pose-v2 recognizer (Phase 6.22a, production since 2026-12-11).
// Kept only as a regression and comparison reference for mylvl-pose-v3. Do not change.
import {
  CAMERA_MAX_RECORDING_SECONDS, CAMERA_MAX_REPETITIONS, CAMERA_MIN_CONFIDENCE, CAMERA_MIN_RECORDING_SECONDS,
  CAMERA_MIN_USABLE_FRAMES, CAMERA_MIN_USABLE_RATIO, meetsCameraRecordingMinimums,
} from "../../shared/domain/camera/cameraValidation.ts";
import {
  FrozenPoseDetector, TrackingStats, angleFromHorizontal, insideFrame, landmarkVisibility, type TrackingQuality,
} from "../../src/features/camera/poseTracking.ts";

export type ExerciseKind = "pushups" | "squats" | "situps" | "plank";
export type RepExerciseKind = Exclude<ExerciseKind, "plank">;
export type CameraPerspective = "side" | "front" | "diagonal-front";
export type PoseLandmark = { x: number; y: number; visibility?: number; presence?: number };
/** `inferenceMs` is the measured pose-model time for this frame (optional, for tracking quality only). */
export type PoseFrame = { landmarks: PoseLandmark[]; width: number; height: number; timestampMs: number; inferenceMs?: number };
export type RepPhase = "find-start" | "ready" | "lowering" | "bottom" | "rising";
export type PoseFrameResult = {
  usable: boolean;
  phase: RepPhase;
  repetitions: number;
  confidence: number;
  warning?: string;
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
};

/** Camera angles that the recognizer supports for each exercise; the first entry is recommended. */
export const SUPPORTED_PERSPECTIVES: Record<ExerciseKind, CameraPerspective[]> = {
  pushups: ["front", "side"],
  squats: ["side"],
  situps: ["side"],
  plank: ["side"],
};

const POSE_VERSION = "mylvl-pose-v2";
const INDEX = {
  nose: 0, leftEar: 7, rightEar: 8,
  leftShoulder: 11, rightShoulder: 12, leftElbow: 13, rightElbow: 14,
  leftWrist: 15, rightWrist: 16, leftHip: 23, rightHip: 24,
  leftKnee: 25, rightKnee: 26, leftAnkle: 27, rightAnkle: 28,
} as const;
const VISIBILITY_MIN = 0.55;
const MIN_REP_MS = 500;
const MAX_REP_MS = 12_000;
// Side push-ups: the body must lie roughly horizontal; standing arm curls fail this.
const PUSHUP_MAX_BODY_TILT = 40;
// Side push-ups: the shoulder must approach the hand by this share of the arm length.
const PUSHUP_MIN_SHOULDER_TRAVEL = 0.15;
// Front push-ups: shoulder travel relative to the hands, in shoulder widths.
const FRONT_PUSHUP_START_DROP = 0.05;
const FRONT_PUSHUP_BOTTOM_DROP = 0.12;
const FRONT_PUSHUP_MIN_ARM_RANGE = 15;
const FRONT_PUSHUP_MIN_REP_MS = 300;
// Squats: upright standing start/finish, real hip descent and a bounded torso lean.
const SQUAT_MAX_STANDING_LEAN = 35;
const SQUAT_MAX_LEAN = 70;
const SQUAT_MIN_HIP_DROP = 0.20;
const SQUAT_MAX_FOOT_SHIFT = 0.15;
// Sit-ups: lying start (feet and hip on one floor line), torso elevation from the measured start.
const SITUP_MAX_FLOOR_TILT = 30;
const SITUP_MAX_LYING_ELEVATION = 25;
const SITUP_START_MOVE = 15;
const SITUP_MIN_RANGE = 45;
const SITUP_MIN_TOP = 60;
const SITUP_MAX_HIP_SHIFT = 0.30;
const SITUP_MAX_FOOT_SHIFT = 0.35;

type Point = { x: number; y: number };
type Side = "left" | "right";

function point(landmarks: PoseLandmark[], index: number, width: number, height: number): Point {
  const item = landmarks[index];
  return { x: item.x * width, y: item.y * height };
}
function distance(a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y); }

export function jointAngle(a: {x:number;y:number}, b: {x:number;y:number}, c: {x:number;y:number}) {
  const first = Math.atan2(a.y - b.y, a.x - b.x);
  const second = Math.atan2(c.y - b.y, c.x - b.x);
  const delta = Math.abs(first - second);
  return Math.min(delta, Math.PI * 2 - delta) * 180 / Math.PI;
}

function sideIndices(side: Side) {
  return side === "left"
    ? { shoulder: INDEX.leftShoulder, elbow: INDEX.leftElbow, wrist: INDEX.leftWrist, hip: INDEX.leftHip, knee: INDEX.leftKnee, ankle: INDEX.leftAnkle, ear: INDEX.leftEar }
    : { shoulder: INDEX.rightShoulder, elbow: INDEX.rightElbow, wrist: INDEX.rightWrist, hip: INDEX.rightHip, knee: INDEX.rightKnee, ankle: INDEX.rightAnkle, ear: INDEX.rightEar };
}

function bestSide(landmarks: PoseLandmark[], keys: ("shoulder" | "elbow" | "wrist" | "hip" | "knee" | "ankle")[]): Side {
  const score = (side: Side) => {
    const indices = sideIndices(side);
    return keys.reduce((sum, key) => sum + landmarkVisibility(landmarks[indices[key]]), 0) / keys.length;
  };
  return score("left") >= score("right") ? "left" : "right";
}

function median(values: number[]) {
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.floor(ordered.length / 2)];
}

/**
 * Advisory only: a side-view exercise seen from the front shows both shoulders far apart
 * compared with the torso length. The hint never changes counting or validation.
 */
export function cameraViewHint(kind: ExerciseKind, perspective: CameraPerspective, landmarks: PoseLandmark[] | null): string | null {
  if (!landmarks || landmarks.length < 29 || perspective !== "side") return null;
  const left = landmarks[INDEX.leftShoulder];
  const right = landmarks[INDEX.rightShoulder];
  const leftHip = landmarks[INDEX.leftHip];
  const rightHip = landmarks[INDEX.rightHip];
  if ([left, right, leftHip, rightHip].some((item) => landmarkVisibility(item) < VISIBILITY_MIN || !insideFrame(item))) return null;
  const shoulderSpread = Math.abs(left.x - right.x);
  const torso = (Math.hypot(left.x - leftHip.x, left.y - leftHip.y) + Math.hypot(right.x - rightHip.x, right.y - rightHip.y)) / 2;
  if (torso <= 0) return null;
  // Lying exercises are seen along the body from the side, standing ones across it.
  return shoulderSpread > torso * 0.6
    ? (kind === "squats" ? "The camera seems to face you. Place it to your side for squats." : "The camera seems to face you. Place it to your side for this exercise.")
    : null;
}

export class ExerciseRepRecognizer {
  readonly modelVersion = POSE_VERSION;
  private readonly kind: RepExerciseKind;
  private readonly perspective: CameraPerspective;
  private phase: RepPhase = "find-start";
  private reps = 0;
  private totalFrames = 0;
  private usableFrames = 0;
  private confidenceSum = 0;
  private warningCounts = new Map<string, number>();
  private window: number[] = [];
  private cycleStartMs = 0;
  private cycleTopAngle = 0;
  private lowestAngle = 180;
  private cycleFault: string | null = null;
  private firstTimestamp = 0;
  private lastTimestamp: number | null = null;
  private sawPartial = false;
  private readonly frozen = new FrozenPoseDetector();
  private readonly stats = new TrackingStats();
  // Side push-up / squat references measured in the upright or top position.
  private topAngle = 0;
  private topGap = 0;
  private topArmLength = 1;
  private peakTravel = 0;
  private topHipY = 0;
  private topLegLength = 0;
  private topAnkle: Point | null = null;
  // Sit-up references measured in the lying start position.
  private startElevation = 0;
  private peakElevation = 0;
  private startHip: Point | null = null;
  private startAnkle: Point | null = null;
  private startTorso = 0;
  // Front push-up references.
  private frontTopGap = 0;
  private frontTopAngle = 0;
  private frontPeakDrop = 0;
  private frontHighestAngle = 0;

  constructor(kind: RepExerciseKind, perspective: CameraPerspective = "side") {
    this.kind = kind;
    this.perspective = kind === "pushups" ? perspective : "side";
  }

  get repetitions() { return this.reps; }
  get currentPhase() { return this.phase; }

  process(frame: PoseFrame): PoseFrameResult {
    this.totalFrames++;
    this.stats.recordSample(frame.timestampMs, frame.inferenceMs);
    if (!Number.isFinite(frame.timestampMs) || (this.lastTimestamp !== null && frame.timestampMs <= this.lastTimestamp)) {
      return this.invalidFrame("Camera frames arrived out of order.");
    }
    this.lastTimestamp = frame.timestampMs;
    if (!this.firstTimestamp) this.firstTimestamp = frame.timestampMs;
    const front = this.kind === "pushups" && this.perspective !== "side";
    if (!frame.width || !frame.height || frame.landmarks.length < 29) {
      return this.invalidFrame(front ? "Pose landmarks are incomplete for the front view." : "Keep your full body in the camera view.");
    }
    if (this.frozen.isFrozen(frame.landmarks)) {
      this.stats.frozenFrames++;
      return this.invalidFrame("The camera image froze. Keep MYLVL in the foreground and retry.");
    }
    if (front) return this.processFrontPushup(frame);
    if (this.kind === "situps") return this.processSitup(frame);
    if (this.kind === "squats") return this.processSquat(frame);
    return this.processSidePushup(frame);
  }

  /** A fresh camera image in which the model found no pose: unusable, never ignored. */
  missingFrame(timestampMs?: number): PoseFrameResult {
    this.totalFrames++;
    this.stats.recordSample(timestampMs);
    this.stats.missingPoseFrames++;
    return this.invalidFrame("No reliable pose was detected.");
  }

  /** The camera delivered no new image for longer than the sampling limit. */
  frozenFrame(): PoseFrameResult {
    this.totalFrames++;
    this.stats.frozenFrames++;
    return this.invalidFrame("The camera image froze. Keep MYLVL in the foreground and retry.");
  }

  finish(recordingDurationSeconds: number): PoseAnalysis {
    const usableRatio = this.totalFrames ? this.usableFrames / this.totalFrames : 0;
    const confidence = this.currentConfidence();
    const warnings = [...this.warningCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([warning]) => warning);
    if (this.sawPartial) warnings.push("A partial repetition was not counted.");
    if (this.reps === 0) warnings.push("No complete repetitions were detected. Check your camera angle and repeat the set.");
    if (usableRatio < CAMERA_MIN_USABLE_RATIO) warnings.push("Too many frames missed the required body landmarks.");
    if (this.usableFrames < CAMERA_MIN_USABLE_FRAMES) warnings.push("Too few usable frames were captured.");
    if (recordingDurationSeconds < CAMERA_MIN_RECORDING_SECONDS) warnings.push("Record for at least two seconds.");
    if (confidence < CAMERA_MIN_CONFIDENCE) warnings.push("Pose confidence was below the required threshold.");
    return {
      repetitions: this.reps, confidence, totalFrames: this.totalFrames, usableFrames: this.usableFrames,
      usableRatio, durationSeconds: Math.max(0, Math.min(CAMERA_MAX_RECORDING_SECONDS, recordingDurationSeconds)),
      partialRep: this.sawPartial, warnings,
      validationReady: this.reps > 0 && this.reps <= CAMERA_MAX_REPETITIONS && meetsCameraRecordingMinimums({
        usableFrames: this.usableFrames, usableRatio, confidence, recordingDurationSeconds,
      }),
      tracking: this.stats.summary(this.totalFrames, this.usableFrames),
    };
  }

  private requireLandmarks(frame: PoseFrame, indices: number[], visibilityWarning: string, frameWarning: string): number[] | string {
    const scores = indices.map((index) => landmarkVisibility(frame.landmarks[index]));
    if (scores.some((score) => score < VISIBILITY_MIN)) return visibilityWarning;
    if (indices.some((index) => !insideFrame(frame.landmarks[index]))) return frameWarning;
    return scores;
  }

  private acceptFrame(scores: number[]) {
    this.usableFrames++;
    this.confidenceSum += scores.reduce((sum, score) => sum + score, 0) / scores.length;
  }

  private smooth(value: number) {
    this.window.push(value);
    if (this.window.length > 3) this.window.shift();
    return median(this.window);
  }

  private timedOut(now: number) {
    if ((this.phase === "lowering" || this.phase === "bottom" || this.phase === "rising") && now - this.cycleStartMs > MAX_REP_MS) {
      this.phase = "find-start";
      this.sawPartial = true;
      return true;
    }
    return false;
  }

  private result(): PoseFrameResult {
    return { usable: true, phase: this.phase, repetitions: this.reps, confidence: this.currentConfidence() };
  }

  private processSidePushup(frame: PoseFrame): PoseFrameResult {
    const indices = sideIndices(bestSide(frame.landmarks, ["shoulder", "elbow", "wrist", "hip", "knee", "ankle"]));
    const scores = this.requireLandmarks(frame, [indices.shoulder, indices.elbow, indices.wrist, indices.hip, indices.knee, indices.ankle],
      "Improve lighting and keep your full body visible.", "Move farther back so your whole body fits in frame.");
    if (typeof scores === "string") return this.invalidFrame(scores);
    const [shoulder, elbow, wrist, hip, ankle] = [indices.shoulder, indices.elbow, indices.wrist, indices.hip, indices.ankle]
      .map((index) => point(frame.landmarks, index, frame.width, frame.height));
    if (this.perspective === "side" && jointAngle(shoulder, hip, ankle) < 135) return this.invalidFrame("Keep shoulders, hips and ankles in a steady line.");
    if (angleFromHorizontal(shoulder, ankle) > PUSHUP_MAX_BODY_TILT) {
      return this.invalidFrame("Get into a horizontal push-up position; arm movements while standing are not counted.");
    }
    const armLength = distance(shoulder, elbow) + distance(elbow, wrist);
    if (armLength <= 0) return this.invalidFrame("Keep shoulders, elbows and hands visible.");
    const angle = this.smooth(jointAngle(shoulder, elbow, wrist));
    // Vertical shoulder-to-hand gap; it shrinks as the chest lowers to the floor. Travel is measured
    // in arm lengths taken at the top position, so a drifting elbow landmark cannot fake depth.
    const gap = wrist.y - shoulder.y;
    this.acceptFrame(scores);
    this.updateAngleCycle(angle, frame.timestampMs, {
      atTop: () => { if (gap > this.topGap) { this.topGap = gap; this.topArmLength = armLength; } },
      startTop: () => { this.topGap = gap; this.topArmLength = armLength; },
      track: () => { this.peakTravel = Math.max(this.peakTravel, (this.topGap - gap) / Math.max(1, this.topArmLength)); },
      depthOk: () => this.peakTravel >= PUSHUP_MIN_SHOULDER_TRAVEL,
      bottomAngle: 95, risingAngle: 117, uprightOk: true,
    });
    return this.result();
  }

  private processSquat(frame: PoseFrame): PoseFrameResult {
    const indices = sideIndices(bestSide(frame.landmarks, ["shoulder", "hip", "knee", "ankle"]));
    const scores = this.requireLandmarks(frame, [indices.shoulder, indices.hip, indices.knee, indices.ankle],
      "Improve lighting and keep your full body visible.", "Move farther back so your whole body fits in frame.");
    if (typeof scores === "string") return this.invalidFrame(scores);
    const [shoulder, hip, knee, ankle] = [indices.shoulder, indices.hip, indices.knee, indices.ankle]
      .map((index) => point(frame.landmarks, index, frame.width, frame.height));
    const legLength = distance(hip, knee) + distance(knee, ankle);
    if (legLength <= 0 || knee.y >= ankle.y) return this.invalidFrame("Stand side-on to the camera with your feet on the floor.");
    const angle = this.smooth(jointAngle(hip, knee, ankle));
    const lean = 90 - angleFromHorizontal(hip, shoulder);
    const upright = lean <= SQUAT_MAX_STANDING_LEAN && shoulder.y < hip.y && hip.y < knee.y;
    this.acceptFrame(scores);
    this.updateAngleCycle(angle, frame.timestampMs, {
      atTop: () => {
        if (!this.topLegLength || hip.y < this.topHipY) this.topHipY = hip.y;
        this.topLegLength = Math.max(this.topLegLength, legLength);
        this.topAnkle = ankle;
      },
      startTop: () => { this.topHipY = hip.y; this.topLegLength = legLength; this.topAnkle = ankle; },
      track: () => {
        this.peakTravel = Math.max(this.peakTravel, (hip.y - this.topHipY) / this.topLegLength);
        if (lean > SQUAT_MAX_LEAN) this.cycleFault = "Keep your chest up; the torso tipped too far forward.";
        if (this.topAnkle && distance(ankle, this.topAnkle) > SQUAT_MAX_FOOT_SHIFT * this.topLegLength) this.cycleFault = "Keep your feet in place during the squat.";
      },
      depthOk: () => this.peakTravel >= SQUAT_MIN_HIP_DROP,
      bottomAngle: 100, risingAngle: 122, uprightOk: upright,
    });
    return this.result();
  }

  /** Shared angle cycle for side push-ups (elbow) and squats (knee), with v2 posture and depth checks. */
  private updateAngleCycle(angle: number, now: number, checks: {
    atTop(): void; startTop(): void; track(): void; depthOk(): boolean;
    bottomAngle: number; risingAngle: number; uprightOk: boolean;
  }) {
    const startAngle = 155;
    if (this.timedOut(now)) return;
    switch (this.phase) {
      case "find-start":
        if (angle >= startAngle && checks.uprightOk) {
          this.phase = "ready"; this.topAngle = angle; checks.startTop();
        }
        break;
      case "ready":
        if (angle >= startAngle && checks.uprightOk) { this.topAngle = Math.max(this.topAngle, angle); checks.atTop(); }
        if (angle <= startAngle - 18) {
          this.phase = "lowering";
          this.cycleStartMs = now;
          this.cycleTopAngle = Math.max(startAngle, this.topAngle);
          this.lowestAngle = angle;
          this.peakTravel = 0;
          this.cycleFault = null;
          checks.track();
        }
        break;
      case "lowering":
        this.lowestAngle = Math.min(this.lowestAngle, angle);
        checks.track();
        if (angle <= checks.bottomAngle) this.phase = "bottom";
        else if (angle >= startAngle) { this.sawPartial = true; this.resetTop(angle, checks); }
        break;
      case "bottom":
        this.lowestAngle = Math.min(this.lowestAngle, angle);
        checks.track();
        if (angle >= checks.risingAngle) this.phase = "rising";
        break;
      case "rising":
        this.lowestAngle = Math.min(this.lowestAngle, angle);
        checks.track();
        if (angle <= checks.bottomAngle) this.phase = "bottom";
        else if (angle >= startAngle && checks.uprightOk) {
          const valid = now - this.cycleStartMs >= MIN_REP_MS && this.cycleTopAngle - this.lowestAngle >= 50
            && checks.depthOk() && !this.cycleFault;
          if (valid) this.reps++;
          else this.markPartial();
          this.resetTop(angle, checks);
        }
        break;
    }
  }

  private resetTop(angle: number, checks: { startTop(): void }) {
    this.phase = "ready";
    this.topAngle = angle;
    this.cycleFault = null;
    checks.startTop();
  }

  private markPartial() {
    this.sawPartial = true;
    if (this.cycleFault) this.warningCounts.set(this.cycleFault, (this.warningCounts.get(this.cycleFault) ?? 0) + 1);
  }

  private processSitup(frame: PoseFrame): PoseFrameResult {
    const indices = sideIndices(bestSide(frame.landmarks, ["shoulder", "hip", "ankle"]));
    const base = this.requireLandmarks(frame, [indices.hip, indices.ankle],
      "Keep your hips and feet visible from the side.", "Move the camera back until your whole body fits in frame.");
    if (typeof base === "string") return this.invalidFrame(base);
    // The shoulder may be hidden by an arm; the ear lies on the same torso line and is an accepted substitute.
    const upperIndex = [indices.shoulder, indices.ear].find((index) =>
      landmarkVisibility(frame.landmarks[index]) >= VISIBILITY_MIN && insideFrame(frame.landmarks[index]));
    if (upperIndex === undefined) return this.invalidFrame("Keep your shoulder or head, hip and feet visible from the side.");
    const hip = point(frame.landmarks, indices.hip, frame.width, frame.height);
    const ankle = point(frame.landmarks, indices.ankle, frame.width, frame.height);
    const upper = point(frame.landmarks, upperIndex, frame.width, frame.height);
    if (angleFromHorizontal(hip, ankle) > SITUP_MAX_FLOOR_TILT) {
      return this.invalidFrame("Lie on your back side-on to the camera with your feet on the floor; forward bends while standing are not counted.");
    }
    const torso = distance(hip, upper);
    if (torso <= 0) return this.invalidFrame("Keep your shoulder or head, hip and feet visible from the side.");
    const lifted = angleFromHorizontal(hip, upper);
    const elevation = this.smooth(upper.y <= hip.y ? lifted : -lifted);
    // Lying means the head end and the feet are on opposite sides of the hip.
    const lying = elevation <= SITUP_MAX_LYING_ELEVATION && Math.sign(upper.x - hip.x) !== Math.sign(ankle.x - hip.x);
    this.acceptFrame([...base, landmarkVisibility(frame.landmarks[upperIndex])]);
    this.updateSitup(elevation, frame.timestampMs, lying, hip, ankle, torso);
    return this.result();
  }

  private updateSitup(elevation: number, now: number, lying: boolean, hip: Point, ankle: Point, torso: number) {
    if (this.timedOut(now)) return;
    const setStart = () => { this.startElevation = elevation; this.startHip = hip; this.startAnkle = ankle; this.startTorso = torso; };
    const top = Math.max(SITUP_MIN_TOP, this.startElevation + SITUP_MIN_RANGE);
    if (this.phase !== "find-start" && this.phase !== "ready" && this.startHip && this.startAnkle) {
      this.peakElevation = Math.max(this.peakElevation, elevation);
      if (distance(hip, this.startHip) > SITUP_MAX_HIP_SHIFT * this.startTorso) this.cycleFault = "Keep your hips on the floor during sit-ups.";
      if (distance(ankle, this.startAnkle) > SITUP_MAX_FOOT_SHIFT * this.startTorso) this.cycleFault = "Keep your feet on the floor during sit-ups.";
    }
    switch (this.phase) {
      case "find-start":
        if (lying) { this.phase = "ready"; setStart(); }
        break;
      case "ready":
        if (lying && elevation <= this.startElevation) setStart();
        if (elevation >= this.startElevation + SITUP_START_MOVE) {
          this.phase = "lowering";
          this.cycleStartMs = now;
          this.peakElevation = elevation;
          this.cycleFault = null;
        }
        break;
      case "lowering":
        if (elevation >= top) this.phase = "bottom";
        else if (elevation <= this.startElevation + SITUP_START_MOVE / 2) { this.sawPartial = true; this.phase = "ready"; }
        break;
      case "bottom":
        if (elevation <= top - 20) this.phase = "rising";
        break;
      case "rising":
        if (elevation >= top) this.phase = "bottom";
        else if (elevation <= this.startElevation + SITUP_START_MOVE) {
          const valid = now - this.cycleStartMs >= MIN_REP_MS && this.peakElevation - this.startElevation >= SITUP_MIN_RANGE && !this.cycleFault;
          if (valid) this.reps++;
          else this.markPartial();
          this.phase = "ready";
          this.cycleFault = null;
          if (lying) setStart();
        }
        break;
    }
  }

  private processFrontPushup(frame: PoseFrame): PoseFrameResult {
    const nose = frame.landmarks[INDEX.nose];
    if (landmarkVisibility(nose) < VISIBILITY_MIN || !insideFrame(nose)) {
      return this.invalidFrame("Keep your head and shoulders visible in the front view.");
    }
    const arms = [
      { shoulder: INDEX.leftShoulder, elbow: INDEX.leftElbow, wrist: INDEX.leftWrist },
      { shoulder: INDEX.rightShoulder, elbow: INDEX.rightElbow, wrist: INDEX.rightWrist },
    ].map((arm) => {
      const indices = [arm.shoulder, arm.elbow, arm.wrist];
      const scores = indices.map((index) => landmarkVisibility(frame.landmarks[index]));
      const usable = indices.every((index) => insideFrame(frame.landmarks[index])) && scores.every((score) => score >= VISIBILITY_MIN);
      const angle = usable ? jointAngle(
        point(frame.landmarks, arm.shoulder, frame.width, frame.height),
        point(frame.landmarks, arm.elbow, frame.width, frame.height),
        point(frame.landmarks, arm.wrist, frame.width, frame.height),
      ) : 0;
      return { ...arm, indices, scores, usable, angle, score: scores.reduce((sum, value) => sum + value, 0) / scores.length };
    }).filter((arm) => arm.usable);
    if (!arms.length) return this.invalidFrame("Keep at least one complete arm, from shoulder to hand, in the camera view.");
    const ordered = [...arms].sort((a, b) => b.score - a.score);
    const selected = ordered.length > 1 && Math.abs(ordered[0].angle - ordered[1].angle) <= 40 ? ordered : [ordered[0]];
    const rawAngle = selected.reduce((sum, arm) => sum + arm.angle, 0) / selected.length;
    const leftShoulder = frame.landmarks[INDEX.leftShoulder];
    const rightShoulder = frame.landmarks[INDEX.rightShoulder];
    if (landmarkVisibility(leftShoulder) < VISIBILITY_MIN || landmarkVisibility(rightShoulder) < VISIBILITY_MIN
      || !insideFrame(leftShoulder) || !insideFrame(rightShoulder)) {
      // v2 measures the shoulder line itself; head movement alone can never drive a repetition.
      return this.invalidFrame("Keep both shoulders visible in the front view.");
    }
    const shoulderWidth = Math.hypot((leftShoulder.x - rightShoulder.x) * frame.width, (leftShoulder.y - rightShoulder.y) * frame.height);
    if (shoulderWidth < 1) return this.invalidFrame("Keep your face and shoulders centered in the frame.");
    const shoulderY = (leftShoulder.y + rightShoulder.y) / 2 * frame.height;
    const wristY = selected.reduce((sum, arm) => sum + frame.landmarks[arm.wrist].y * frame.height, 0) / selected.length;
    // Hands stay on the floor in a push-up, so the shoulder-to-hand gap shrinks as the body lowers.
    // A nod or a standing bob with hanging arms leaves this gap unchanged.
    const gap = (wristY - shoulderY) / shoulderWidth;
    const indices = [...new Set([INDEX.nose, INDEX.leftShoulder, INDEX.rightShoulder, ...selected.flatMap((arm) => arm.indices)])];
    const scores = indices.map((index) => landmarkVisibility(frame.landmarks[index]));
    const smoothed = this.smooth(rawAngle);
    // Fast phases can fall between inference frames; keep a strong real change instead of the median.
    const angle = Math.abs(rawAngle - smoothed) >= 14 ? rawAngle : smoothed;
    this.acceptFrame(scores);
    this.updateFrontPushup(angle, gap, frame.timestampMs);
    return this.result();
  }

  private updateFrontPushup(angle: number, gap: number, now: number) {
    if (this.timedOut(now)) { this.frontTopGap = gap; this.frontTopAngle = angle; return; }
    if (this.phase === "find-start") {
      this.frontTopGap = Math.max(this.frontTopGap, gap);
      this.frontTopAngle = Math.max(this.frontTopAngle, angle);
      if (angle >= 65) this.phase = "ready";
      return;
    }
    if (this.phase === "ready") {
      this.frontTopGap = Math.max(this.frontTopGap, gap);
      this.frontTopAngle = Math.max(this.frontTopAngle, angle);
      if (this.frontTopGap - gap >= FRONT_PUSHUP_START_DROP) {
        this.phase = "lowering";
        this.cycleStartMs = now;
        this.frontPeakDrop = this.frontTopGap - gap;
        this.lowestAngle = angle;
        this.frontHighestAngle = Math.max(this.frontTopAngle, angle);
      }
      return;
    }
    const drop = this.frontTopGap - gap;
    this.frontPeakDrop = Math.max(this.frontPeakDrop, drop);
    this.lowestAngle = Math.min(this.lowestAngle, angle);
    this.frontHighestAngle = Math.max(this.frontHighestAngle, angle);
    const returningFromPeak = drop <= this.frontPeakDrop - FRONT_PUSHUP_START_DROP;
    const backAtTop = drop <= FRONT_PUSHUP_START_DROP;
    if (this.phase === "lowering") {
      if (backAtTop && this.frontPeakDrop >= FRONT_PUSHUP_BOTTOM_DROP) this.completeFrontPushup(now, gap, angle);
      else if (this.frontPeakDrop >= FRONT_PUSHUP_BOTTOM_DROP) this.phase = "bottom";
      else if (backAtTop) this.completeFrontPushup(now, gap, angle);
      else if (returningFromPeak) this.phase = "rising";
    } else if (this.phase === "bottom") {
      if (backAtTop) this.completeFrontPushup(now, gap, angle);
      else if (returningFromPeak) this.phase = "rising";
    } else if (this.phase === "rising") {
      if (drop >= this.frontPeakDrop - FRONT_PUSHUP_START_DROP / 2) this.phase = "bottom";
      else if (backAtTop) this.completeFrontPushup(now, gap, angle);
    }
  }

  private completeFrontPushup(now: number, gap: number, angle: number) {
    const valid = now - this.cycleStartMs >= FRONT_PUSHUP_MIN_REP_MS
      && this.frontPeakDrop >= FRONT_PUSHUP_BOTTOM_DROP
      && this.frontHighestAngle - this.lowestAngle >= FRONT_PUSHUP_MIN_ARM_RANGE;
    if (valid) this.reps++;
    else this.sawPartial = true;
    this.phase = "ready";
    this.frontTopGap = gap;
    this.frontTopAngle = angle;
    this.frontPeakDrop = 0;
  }

  private invalidFrame(warning: string): PoseFrameResult {
    this.warningCounts.set(warning, (this.warningCounts.get(warning) ?? 0) + 1);
    if (this.phase !== "find-start" && this.phase !== "ready") this.sawPartial = true;
    return { usable: false, phase: this.phase, repetitions: this.reps, confidence: this.currentConfidence(), warning };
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
