/**
 * View-independent pose geometry for mylvl-pose-v3: landmark access with confidence, 2D and 3D
 * joint angles, torso orientation relative to gravity and a continuous estimate of the camera
 * perspective (front ↔ diagonal ↔ side).
 *
 * Coordinates: image landmarks are normalised (x right, y down) and converted to pixels; MediaPipe
 * world landmarks are metres around the hip centre with camera-aligned axes (x right, y down,
 * z away from the camera). With an upright phone, world "down" is close to gravity, so torso
 * inclination from the world y axis does not depend on where the camera stands around the body.
 */
import { insideFrame, landmarkVisibility } from "./poseTracking.ts";

export type Point2 = { x: number; y: number };
export type Point3 = { x: number; y: number; z: number };
export type ImageLandmark = { x: number; y: number; visibility?: number; presence?: number };
export type WorldLandmark = { x: number; y: number; z: number; visibility?: number; presence?: number };
export type GeometryFrame = { landmarks: ImageLandmark[]; world: WorldLandmark[] | null; width: number; height: number };

export const LM = {
  nose: 0, leftEar: 7, rightEar: 8,
  leftShoulder: 11, rightShoulder: 12, leftElbow: 13, rightElbow: 14, leftWrist: 15, rightWrist: 16,
  leftHip: 23, rightHip: 24, leftKnee: 25, rightKnee: 26, leftAnkle: 27, rightAnkle: 28,
} as const;
export type Side = "left" | "right";
export const SIDES: Side[] = ["left", "right"];
export function sideIndex(side: Side, joint: "shoulder" | "elbow" | "wrist" | "hip" | "knee" | "ankle" | "ear"): number {
  const left = { shoulder: LM.leftShoulder, elbow: LM.leftElbow, wrist: LM.leftWrist, hip: LM.leftHip, knee: LM.leftKnee, ankle: LM.leftAnkle, ear: LM.leftEar };
  const right = { shoulder: LM.rightShoulder, elbow: LM.rightElbow, wrist: LM.rightWrist, hip: LM.rightHip, knee: LM.rightKnee, ankle: LM.rightAnkle, ear: LM.rightEar };
  return (side === "left" ? left : right)[joint];
}

/** Minimum visibility for an image landmark to carry measurements. */
export const IMAGE_VISIBILITY_MIN = 0.5;
/** Minimum visibility for a world landmark (the model still estimates occluded joints in 3D). */
export const WORLD_VISIBILITY_MIN = 0.3;

const DEG = 180 / Math.PI;

export function visibility(frame: GeometryFrame, index: number) { return landmarkVisibility(frame.landmarks[index]); }

/** Pixel position of a visible, in-frame image landmark, else null. */
export function px(frame: GeometryFrame, index: number): (Point2 & { v: number }) | null {
  const item = frame.landmarks[index];
  const v = landmarkVisibility(item);
  if (!item || v < IMAGE_VISIBILITY_MIN || !insideFrame(item)) return null;
  return { x: item.x * frame.width, y: item.y * frame.height, v };
}

/** World position (metres) of a landmark the model estimated with at least minimal confidence. */
export function wp(frame: GeometryFrame, index: number): (Point3 & { v: number }) | null {
  const item = frame.world?.[index];
  if (!item || ![item.x, item.y, item.z].every(Number.isFinite)) return null;
  const v = landmarkVisibility(frame.landmarks[index]);
  if (v < WORLD_VISIBILITY_MIN) return null;
  return { x: item.x, y: item.y, z: item.z, v };
}

/** Visibility-weighted mean of the available left/right image landmarks. */
export function mid2(frame: GeometryFrame, left: number, right: number): (Point2 & { v: number; count: number }) | null {
  const points = [px(frame, left), px(frame, right)].filter((p): p is Point2 & { v: number } => p !== null);
  if (!points.length) return null;
  const total = points.reduce((s, p) => s + p.v, 0);
  return { x: points.reduce((s, p) => s + p.x * p.v, 0) / total, y: points.reduce((s, p) => s + p.y * p.v, 0) / total, v: total / points.length, count: points.length };
}

export function mid3(frame: GeometryFrame, left: number, right: number): (Point3 & { v: number; count: number }) | null {
  const points = [wp(frame, left), wp(frame, right)].filter((p): p is Point3 & { v: number } => p !== null);
  if (!points.length) return null;
  // World positions of both sides are estimated together; a plain mean keeps the midpoint stable.
  return {
    x: points.reduce((s, p) => s + p.x, 0) / points.length,
    y: points.reduce((s, p) => s + p.y, 0) / points.length,
    z: points.reduce((s, p) => s + p.z, 0) / points.length,
    v: points.reduce((s, p) => s + p.v, 0) / points.length,
    count: points.length,
  };
}

export function dist2(a: Point2, b: Point2) { return Math.hypot(a.x - b.x, a.y - b.y); }
export function dist3(a: Point3, b: Point3) { return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); }

/** Interior angle at b (degrees). */
export function angle2(a: Point2, b: Point2, c: Point2) {
  const first = Math.atan2(a.y - b.y, a.x - b.x);
  const second = Math.atan2(c.y - b.y, c.x - b.x);
  const delta = Math.abs(first - second);
  return Math.min(delta, Math.PI * 2 - delta) * DEG;
}

export function angle3(a: Point3, b: Point3, c: Point3) {
  const u = { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
  const w = { x: c.x - b.x, y: c.y - b.y, z: c.z - b.z };
  const lengths = Math.hypot(u.x, u.y, u.z) * Math.hypot(w.x, w.y, w.z);
  if (lengths <= 0) return Number.NaN;
  const cos = Math.max(-1, Math.min(1, (u.x * w.x + u.y * w.y + u.z * w.z) / lengths));
  return Math.acos(cos) * DEG;
}

/** Acute angle (0–90°) between the image line a→b and the image horizontal. */
export function angleFromHorizontal2(a: Point2, b: Point2) {
  return Math.atan2(Math.abs(b.y - a.y), Math.abs(b.x - a.x)) * DEG;
}

/** Angle (0–180°) between the world vector from→to and straight up (world y points down). */
export function inclinationFromUp3(from: Point3, to: Point3) {
  const v = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  const length = Math.hypot(v.x, v.y, v.z);
  if (length <= 0) return Number.NaN;
  return Math.acos(Math.max(-1, Math.min(1, -v.y / length))) * DEG;
}

/** Elevation (−90…90°) of the world vector from→to above the horizontal plane. */
export function elevation3(from: Point3, to: Point3) { return 90 - inclinationFromUp3(from, to); }

/** Per-side joint angle in 2D, averaged over visible sides (weighted by visibility). */
export function sideAngle2(frame: GeometryFrame, joints: ["shoulder" | "elbow" | "wrist" | "hip" | "knee" | "ankle", "shoulder" | "elbow" | "wrist" | "hip" | "knee" | "ankle", "shoulder" | "elbow" | "wrist" | "hip" | "knee" | "ankle"]) {
  let sum = 0, weight = 0;
  for (const side of SIDES) {
    const [a, b, c] = joints.map((joint) => px(frame, sideIndex(side, joint)));
    if (!a || !b || !c) continue;
    const v = Math.min(a.v, b.v, c.v);
    sum += angle2(a, b, c) * v; weight += v;
  }
  return weight ? { angle: sum / weight, v: weight / (weight > 1 ? 2 : 1) } : null;
}

export function sideAngle3(frame: GeometryFrame, joints: ["shoulder" | "elbow" | "wrist" | "hip" | "knee" | "ankle", "shoulder" | "elbow" | "wrist" | "hip" | "knee" | "ankle", "shoulder" | "elbow" | "wrist" | "hip" | "knee" | "ankle"]) {
  let sum = 0, weight = 0, count = 0;
  for (const side of SIDES) {
    const [a, b, c] = joints.map((joint) => wp(frame, sideIndex(side, joint)));
    if (!a || !b || !c) continue;
    const angle = angle3(a, b, c);
    if (!Number.isFinite(angle)) continue;
    const v = Math.min(a.v, b.v, c.v);
    sum += angle * v; weight += v; count++;
  }
  return weight ? { angle: sum / weight, v: weight / count } : null;
}

// ---- Perspective ---------------------------------------------------------------------------

/** Typical adult shoulder width relative to the shoulder–hip distance, seen straight from the front. */
const FRONT_SHOULDER_TO_TORSO = 0.75;

/**
 * Instantaneous perspective estimate. 0 = the camera faces the body's front (or the head end of
 * a lying body), 1 = the camera looks at the body from the side. Combines three cues:
 *
 * - 3D: the shoulder (and hip) line runs across the image from the front and towards the camera
 *   from the side; its yaw is atan2(|Δz|, |Δx|) in world coordinates.
 * - 2D: the projected shoulder width shrinks with cos(yaw) relative to the torso length.
 * - Visibility: from the side the far body half is partly hidden, so left/right visibility differs.
 */
export function estimateSideness(frame: GeometryFrame): { value: number; weight: number } | null {
  let sum = 0, weight = 0;
  for (const [left, right] of [[LM.leftShoulder, LM.rightShoulder], [LM.leftHip, LM.rightHip]] as const) {
    const a = wp(frame, left), b = wp(frame, right);
    if (!a || !b) continue;
    const width = Math.hypot(a.x - b.x, a.z - b.z);
    if (width < 0.05) continue;
    const yaw = Math.atan2(Math.abs(a.z - b.z), Math.abs(a.x - b.x)) * DEG;
    const w = Math.min(a.v, b.v);
    sum += (yaw / 90) * w; weight += w;
  }
  const ls = px(frame, LM.leftShoulder), rs = px(frame, LM.rightShoulder);
  const hips = mid2(frame, LM.leftHip, LM.rightHip);
  if (ls && rs && hips) {
    const shoulders = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
    const torso = dist2(shoulders, hips);
    if (torso > 1) {
      const ratio = Math.min(1, dist2(ls, rs) / (torso * FRONT_SHOULDER_TO_TORSO));
      const w = 0.6 * Math.min(ls.v, rs.v, hips.v);
      sum += (Math.acos(ratio) * DEG / 90) * w; weight += w;
    }
  } else if ((ls || rs) && hips && !(ls && rs)) {
    // Only one shoulder is visible: the other is hidden behind the body, which happens from the side.
    sum += 0.85 * 0.4; weight += 0.4;
  }
  const pairs = [[LM.leftShoulder, LM.rightShoulder], [LM.leftHip, LM.rightHip], [LM.leftElbow, LM.rightElbow], [LM.leftKnee, LM.rightKnee]] as const;
  const asymmetry = pairs.reduce((s, [l, r]) => s + Math.abs(visibility(frame, l) - visibility(frame, r)), 0) / pairs.length;
  if (weight > 0 || ls || rs) {
    const w = 0.3;
    sum += Math.min(1, asymmetry / 0.45) * w; weight += w;
  }
  return weight > 0 ? { value: Math.max(0, Math.min(1, sum / weight)), weight } : null;
}

export type PerspectiveLabel = "front" | "diagonal" | "side";

const PERSPECTIVE_TIME_CONSTANT_MS = 600;
const LABEL_BOUNDS = { frontMax: 0.3, sideMin: 0.7, hysteresis: 0.08 };

/**
 * Temporally smoothed perspective with a hysteresis label. The smoothed value weights the
 * view-dependent measurements continuously; the label is only used for guidance and reporting.
 */
export class PerspectiveTracker {
  private smoothed: number | null = null;
  private lastMs: number | null = null;
  private currentLabel: PerspectiveLabel | null = null;
  private readonly durations: Record<PerspectiveLabel, number> = { front: 0, diagonal: 0, side: 0 };

  update(estimate: { value: number; weight: number } | null, timestampMs: number): number | null {
    if (estimate) {
      if (this.smoothed === null || this.lastMs === null) this.smoothed = estimate.value;
      else {
        const dt = Math.max(0, timestampMs - this.lastMs);
        const alpha = 1 - Math.exp(-dt / PERSPECTIVE_TIME_CONSTANT_MS);
        this.smoothed += alpha * Math.min(1, estimate.weight) * (estimate.value - this.smoothed);
      }
    }
    if (this.smoothed !== null) {
      if (this.currentLabel && this.lastMs !== null) this.durations[this.currentLabel] += Math.max(0, Math.min(1000, timestampMs - this.lastMs));
      this.currentLabel = nextLabel(this.currentLabel, this.smoothed);
    }
    this.lastMs = timestampMs;
    return this.smoothed;
  }

  get value() { return this.smoothed; }
  get label() { return this.currentLabel; }

  /** Share of the observed time per perspective label (0–1). */
  shares(): Record<PerspectiveLabel, number> {
    const total = this.durations.front + this.durations.diagonal + this.durations.side;
    if (!total) return { front: 0, diagonal: 0, side: 0 };
    return { front: this.durations.front / total, diagonal: this.durations.diagonal / total, side: this.durations.side / total };
  }

  dominant(): PerspectiveLabel | "mixed" | null {
    const shares = this.shares();
    const entries = Object.entries(shares) as [PerspectiveLabel, number][];
    if (entries.every(([, share]) => share === 0)) return this.currentLabel;
    const [label, share] = entries.sort((a, b) => b[1] - a[1])[0];
    return share >= 0.6 ? label : "mixed";
  }
}

function nextLabel(current: PerspectiveLabel | null, value: number): PerspectiveLabel {
  const { frontMax, sideMin, hysteresis } = LABEL_BOUNDS;
  if (current === "front" && value < frontMax + hysteresis) return "front";
  if (current === "side" && value > sideMin - hysteresis) return "side";
  if (current === "diagonal" && value > frontMax - hysteresis && value < sideMin + hysteresis) return "diagonal";
  return value <= frontMax ? "front" : value >= sideMin ? "side" : "diagonal";
}
