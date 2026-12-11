// Synthetic, kinematically plausible pose sequences for camera recognizer tests (mylvl-pose-v1/v2).
// These are geometric constructions, not recordings: they prove counting logic, never real accuracy.
export const WIDTH = 640;
export const HEIGHT = 480;
const rad = (degrees) => degrees * Math.PI / 180;

function blank(visibility) {
  return Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility }));
}
function put(points, index, pixel, visibility) {
  points[index] = { x: pixel.x / WIDTH, y: pixel.y / HEIGHT, visibility };
}
/** Same coordinates for left and right landmarks (a clean side view where both sides overlap). */
function mirrorSides(points) {
  for (const [left, right] of [[7, 8], [11, 12], [13, 14], [15, 16], [23, 24], [25, 26], [27, 28]]) points[right] = { ...points[left] };
  return points;
}
/**
 * A real camera never returns bit-identical landmarks for two images. Every synthetic frame gets a
 * deterministic sub-pixel offset (< 0.3 px) derived from its timestamp, so repeated poses are not
 * mistaken for a frozen image. Pass `{ exact: true }` to build a genuinely frozen frame.
 */
function frame(points, timestampMs, exact = false) {
  if (!exact) {
    const seed = Math.sin(timestampMs * 12.9898) * 43758.5453;
    const offset = (seed - Math.floor(seed) - 0.5) * 0.0008;
    for (const item of points) { item.x += offset; item.y -= offset; }
  }
  return { landmarks: points, width: WIDTH, height: HEIGHT, timestampMs };
}
function lerp(a, b, t) { return a + (b - a) * t; }

/**
 * Side-view bodyweight squat. Knee angle `knee` (180 = standing). The ankle stays on the floor,
 * the shin tilts forward, the thigh backward, and the torso leans forward as the squat deepens.
 */
export function squatFrame(knee, timestampMs, options = {}) {
  const { shin = 95, thigh = 95, torso = 120, scale = 1, facing = 1, x = 300, floor = 440, lean, visibility = 0.95, jitter = 0, rng = Math.random, footSlide = 0 } = options;
  const flex = 180 - knee;
  const shinTilt = flex * 0.4;
  const thighTilt = flex - shinTilt;
  const torsoLean = lean ?? Math.min(55, 8 + flex * 0.45);
  // footSlide: the feet slide forward with depth (pixels at 90° of knee flexion).
  const ankle = { x: x + facing * footSlide * flex / 90, y: floor };
  const kneePoint = { x: ankle.x + facing * shin * scale * Math.sin(rad(shinTilt)), y: ankle.y - shin * scale * Math.cos(rad(shinTilt)) };
  const hip = { x: kneePoint.x - facing * thigh * scale * Math.sin(rad(thighTilt)), y: kneePoint.y - thigh * scale * Math.cos(rad(thighTilt)) };
  const shoulder = { x: hip.x + facing * torso * scale * Math.sin(rad(torsoLean)), y: hip.y - torso * scale * Math.cos(rad(torsoLean)) };
  const points = blank(visibility);
  const j = () => (rng() - 0.5) * jitter;
  put(points, 27, { x: ankle.x + j(), y: ankle.y + j() }, visibility);
  put(points, 25, { x: kneePoint.x + j(), y: kneePoint.y + j() }, visibility);
  put(points, 23, { x: hip.x + j(), y: hip.y + j() }, visibility);
  put(points, 11, { x: shoulder.x + j(), y: shoulder.y + j() }, visibility);
  put(points, 13, { x: shoulder.x + facing * 20, y: shoulder.y + 40 }, visibility);
  put(points, 15, { x: shoulder.x + facing * 45, y: shoulder.y + 40 }, visibility);
  put(points, 7, { x: shoulder.x, y: shoulder.y - 30 }, visibility);
  points[0] = { x: (shoulder.x + facing * 10) / WIDTH, y: (shoulder.y - 35) / HEIGHT, visibility };
  return frame(mirrorSides(points), timestampMs);
}

/**
 * The same squat seen from the front: the knees travel towards the camera, so the projected
 * hip–knee–ankle line stays almost straight while the hip descends (audit finding H2).
 */
export function squatFrontFrame(knee, timestampMs, options = {}) {
  const { visibility = 0.95 } = options;
  const depth = Math.max(0, Math.min(1, (180 - knee) / 85));
  const points = blank(visibility);
  const ankleY = 440, shin = 95, thigh = 95;
  const kneeY = ankleY - shin * (1 - 0.25 * depth);
  const hipY = kneeY - thigh * (1 - 0.85 * depth);
  for (const [offset, sign] of [[0, -1], [1, 1]]) {
    const baseX = 320 + sign * 38;
    put(points, 27 + offset, { x: baseX, y: ankleY }, visibility);
    put(points, 25 + offset, { x: baseX, y: kneeY }, visibility);
    put(points, 23 + offset, { x: baseX, y: hipY }, visibility);
    put(points, 11 + offset, { x: baseX + sign * 20, y: hipY - 120 }, visibility);
    put(points, 13 + offset, { x: baseX + sign * 35, y: hipY - 70 }, visibility);
    put(points, 15 + offset, { x: baseX + sign * 40, y: hipY - 25 }, visibility);
  }
  points[0] = { x: 0.5, y: (hipY - 160) / HEIGHT, visibility };
  return frame(points, timestampMs);
}

function circleIntersection(a, ra, b, rb, preferPositiveX) {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const along = (ra * ra - rb * rb + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, ra * ra - along * along));
  const mx = a.x + along * (b.x - a.x) / d, my = a.y + along * (b.y - a.y) / d;
  const p1 = { x: mx + h * (b.y - a.y) / d, y: my - h * (b.x - a.x) / d };
  const p2 = { x: mx - h * (b.y - a.y) / d, y: my + h * (b.x - a.x) / d };
  return (p1.x > p2.x) === preferPositiveX ? p1 : p2;
}

/**
 * Side-view push-up. The hand stays on the floor under the shoulder; the elbow angle sets how far
 * the shoulder is above the hand; the straight body line runs to the toes on the floor.
 */
export function pushupSideFrame(elbow, timestampMs, options = {}) {
  const { upperArm = 70, forearm = 68, body = 300, scale = 1, facing = 1, x = 200, floor = 400, sag = 0, visibility = 0.95 } = options;
  const u = upperArm * scale, f = forearm * scale, length = body * scale;
  const wrist = { x, y: floor };
  const reach = Math.sqrt(u * u + f * f - 2 * u * f * Math.cos(rad(elbow)));
  const shoulder = { x, y: floor - reach };
  const elbowPoint = circleIntersection(shoulder, u, wrist, f, facing > 0);
  const toeRun = Math.sqrt(Math.max(1, length * length - reach * reach));
  const ankle = { x: x + facing * toeRun, y: floor - 6 * scale };
  const hip = { x: lerp(shoulder.x, ankle.x, 0.55), y: lerp(shoulder.y, ankle.y, 0.55) + sag * scale };
  const knee = { x: lerp(shoulder.x, ankle.x, 0.78), y: lerp(shoulder.y, ankle.y, 0.78) + sag * 0.4 * scale };
  const points = blank(visibility);
  put(points, 11, shoulder, visibility); put(points, 13, elbowPoint, visibility); put(points, 15, wrist, visibility);
  put(points, 23, hip, visibility); put(points, 25, knee, visibility); put(points, 27, ankle, visibility);
  put(points, 7, { x: shoulder.x - facing * 30, y: shoulder.y - 10 }, visibility);
  points[0] = { x: (shoulder.x - facing * 40) / WIDTH, y: (shoulder.y - 5) / HEIGHT, visibility };
  return frame(mirrorSides(points), timestampMs);
}

/** Standing upright, seen from the side, bending the elbow (arm curl) — not a push-up (audit H4). */
export function standingCurlFrame(elbow, timestampMs, visibility = 0.95) {
  const points = blank(visibility);
  const shoulder = { x: 320, y: 120 }, elbowPoint = { x: 320, y: 190 };
  const a = rad(180 - elbow);
  put(points, 11, shoulder, visibility); put(points, 13, elbowPoint, visibility);
  put(points, 15, { x: 320 + 62 * Math.sin(a), y: 190 + 62 * Math.cos(a) }, visibility);
  put(points, 23, { x: 320, y: 265 }, visibility); put(points, 25, { x: 322, y: 350 }, visibility); put(points, 27, { x: 320, y: 435 }, visibility);
  put(points, 7, { x: 315, y: 90 }, visibility);
  points[0] = { x: 330 / WIDTH, y: 90 / HEIGHT, visibility };
  return frame(mirrorSides(points), timestampMs);
}

/**
 * Side-view sit-up with the feet flat on the floor. `elevation` is the torso angle above the floor
 * (0 = lying), `thighAngle` the thigh angle above the floor (45° ≈ knees bent to about 90°).
 */
export function situpFrame(elevation, timestampMs, options = {}) {
  const { thighAngle = 45, thigh = 90, shin = 88, torso = 115, hipX = 330, floor = 400, facing = 1, hipLift = 0, hideShoulder = false, visibility = 0.95, footSlide = 0 } = options;
  const hip = { x: hipX, y: floor - hipLift };
  const knee = { x: hip.x + facing * thigh * Math.cos(rad(thighAngle)), y: floor - thigh * Math.sin(rad(thighAngle)) };
  const drop = Math.min(shin * 0.999, floor - knee.y);
  // footSlide: the feet slide away as the torso rises (pixels at 75° elevation).
  const ankle = { x: knee.x + facing * Math.sqrt(shin * shin - drop * drop) + facing * footSlide * Math.max(0, elevation) / 75, y: floor };
  const direction = { x: -facing * Math.cos(rad(elevation)), y: -Math.sin(rad(elevation)) };
  const shoulder = { x: hip.x + direction.x * torso, y: hip.y + direction.y * torso };
  const ear = { x: hip.x + direction.x * torso * 1.28, y: hip.y + direction.y * torso * 1.28 };
  const points = blank(visibility);
  put(points, 23, hip, visibility); put(points, 25, knee, visibility); put(points, 27, ankle, visibility);
  put(points, 11, shoulder, hideShoulder ? 0.2 : visibility);
  put(points, 7, ear, visibility);
  put(points, 13, { x: shoulder.x + facing * 25, y: shoulder.y + 10 }, visibility);
  put(points, 15, { x: shoulder.x + facing * 50, y: shoulder.y + 5 }, visibility);
  points[0] = { x: ear.x / WIDTH, y: ear.y / HEIGHT, visibility };
  return frame(mirrorSides(points), timestampMs);
}

/**
 * Standing still while the tracked knee landmark drifts forward (tracking glitch): the knee angle
 * changes although hip and ankle do not move, i.e. there is no real hip descent.
 */
export function squatKneeGlitchFrame(knee, timestampMs, visibility = 0.95) {
  const base = squatFrame(175, timestampMs, { visibility });
  const hip = { x: base.landmarks[23].x * WIDTH, y: base.landmarks[23].y * HEIGHT };
  const ankle = { x: base.landmarks[27].x * WIDTH, y: base.landmarks[27].y * HEIGHT };
  const half = Math.hypot(ankle.x - hip.x, ankle.y - hip.y) / 2;
  const forward = half / Math.tan(rad(knee / 2));
  put(base.landmarks, 25, { x: (hip.x + ankle.x) / 2 + forward, y: (hip.y + ankle.y) / 2 }, visibility);
  base.landmarks[26] = { ...base.landmarks[25] };
  return base;
}

/**
 * Push-up top position held still while the tracked elbow landmark drifts sideways (tracking
 * glitch): the elbow angle changes although shoulder and hand do not move.
 */
export function pushupElbowGlitchFrame(elbow, timestampMs, visibility = 0.95) {
  const base = pushupSideFrame(172, timestampMs, { visibility });
  const shoulder = { x: base.landmarks[11].x * WIDTH, y: base.landmarks[11].y * HEIGHT };
  const wrist = { x: base.landmarks[15].x * WIDTH, y: base.landmarks[15].y * HEIGHT };
  const half = Math.hypot(wrist.x - shoulder.x, wrist.y - shoulder.y) / 2;
  const sideways = half / Math.tan(rad(elbow / 2));
  const mid = { x: (shoulder.x + wrist.x) / 2, y: (shoulder.y + wrist.y) / 2 };
  put(base.landmarks, 13, { x: mid.x + sideways, y: mid.y }, visibility);
  base.landmarks[14] = { ...base.landmarks[13] };
  return base;
}

/** Standing side view, bending forward at the hip (toe touch) — not a sit-up (audit H9). */
export function standingBendFrame(bend, timestampMs, visibility = 0.95) {
  const points = blank(visibility);
  const hip = { x: 320, y: 265 };
  const shoulder = { x: hip.x + 135 * Math.sin(rad(bend)), y: hip.y - 135 * Math.cos(rad(bend)) };
  put(points, 23, hip, visibility); put(points, 25, { x: 322, y: 350 }, visibility); put(points, 27, { x: 320, y: 435 }, visibility);
  put(points, 11, shoulder, visibility);
  put(points, 13, { x: shoulder.x, y: shoulder.y + 50 }, visibility); put(points, 15, { x: shoulder.x, y: shoulder.y + 100 }, visibility);
  put(points, 7, { x: shoulder.x + 25 * Math.sin(rad(bend)), y: shoulder.y - 30 * Math.cos(rad(bend)) }, visibility);
  points[0] = { x: points[7].x, y: points[7].y, visibility };
  return frame(mirrorSides(points), timestampMs);
}

/**
 * Front (head-end) push-up. `lower` 0 = top, 1 = bottom. Hands stay on the floor; shoulders and head
 * move down in the image by `travel` shoulder widths; elbows flare outward as the body lowers.
 */
export function frontPushupFrame(lower, timestampMs, options = {}) {
  const { shoulderWidth = 150, travel = 0.45, flare = 0.35, handsMove = false, noseOnly = 0, lockedElbows = false, visibility = 0.95 } = options;
  const sw = shoulderWidth;
  const top = 200;
  const shoulderY = noseOnly ? top : top + lower * travel * sw;
  const wristY = top + 1.0 * sw + (handsMove ? lower * travel * sw : 0);
  const points = blank(visibility);
  for (const [sign, s, e, w] of [[-1, 11, 13, 15], [1, 12, 14, 16]]) {
    const shoulder = { x: 320 + sign * sw / 2, y: shoulderY };
    const wrist = { x: 320 + sign * (sw / 2 + 10), y: wristY };
    // lockedElbows: the arm angle stays constant (body shifts towards the camera, arms do not bend).
    const offset = lockedElbows ? 0.08 * Math.hypot(wrist.x - shoulder.x, wrist.y - shoulder.y) : 12 + lower * flare * sw;
    const elbow = { x: (shoulder.x + wrist.x) / 2 + sign * offset, y: (shoulder.y + wrist.y) / 2 };
    put(points, s, shoulder, visibility); put(points, e, elbow, visibility); put(points, w, wrist, visibility);
  }
  const noseY = shoulderY - 0.45 * sw + noseOnly * lower * sw;
  points[0] = { x: 0.5, y: noseY / HEIGHT, visibility };
  return frame(points, timestampMs);
}

/** Side-view forearm plank; `fault` = "sag" | "pike" | "knees" | "upright" produces an invalid posture. */
export function plankFrame(timestampMs, options = {}) {
  const { fault = null, visibility = 0.95, offset = 0 } = options;
  const points = blank(visibility);
  const shoulder = { x: 160 + offset, y: 260 }, elbow = { x: 160 + offset, y: 320 }, wrist = { x: 225 + offset, y: 320 };
  let hip = { x: 350 + offset, y: 262 }, knee = { x: 445 + offset, y: 264 }, ankle = { x: 530 + offset, y: 266 };
  if (fault === "sag") hip = { ...hip, y: 330 };
  if (fault === "pike") hip = { ...hip, y: 170 };
  if (fault === "knees") knee = { x: 445 + offset, y: 320 };
  if (fault === "upright") { hip = { x: 165 + offset, y: 330 }; knee = { x: 168 + offset, y: 390 }; ankle = { x: 170 + offset, y: 440 }; }
  put(points, 11, shoulder, visibility); put(points, 13, elbow, visibility); put(points, 15, wrist, visibility);
  put(points, 23, hip, visibility); put(points, 25, knee, visibility); put(points, 27, ankle, visibility);
  put(points, 7, { x: shoulder.x - 30, y: shoulder.y - 15 }, visibility);
  points[0] = { x: (shoulder.x - 40) / WIDTH, y: (shoulder.y - 10) / HEIGHT, visibility };
  return frame(mirrorSides(points), timestampMs);
}

/** Smooth movement profile from `from` to `to` and back over `samples` frames (cosine easing). */
export function cycle(from, to, samples) {
  return Array.from({ length: samples }, (_, index) => {
    const t = index / (samples - 1);
    return from + (to - from) * (1 - Math.cos(2 * Math.PI * t)) / 2;
  });
}

/** Runs `repetitions` cycles with `holdSamples` at the start position before each cycle. */
export function repeatCycles(makeFrame, { from, to, samplesPerCycle, repetitions, intervalMs = 66, holdSamples = 4, start = 1000 }) {
  const frames = [];
  let time = start;
  for (let index = 0; index < holdSamples; index++) { frames.push(makeFrame(from, time)); time += intervalMs; }
  for (let rep = 0; rep < repetitions; rep++) {
    for (const value of cycle(from, to, samplesPerCycle)) { frames.push(makeFrame(value, time)); time += intervalMs; }
    for (let index = 0; index < holdSamples; index++) { frames.push(makeFrame(from, time)); time += intervalMs; }
  }
  return frames;
}

/** Deterministic pseudo-random generator for reproducible dropout patterns. */
export function seededRandom(seed = 42) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return state / 4294967296;
  };
}
