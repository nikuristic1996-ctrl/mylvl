// Synthetic 3D body model and camera for mylvl-pose-v3 tests (Phase 6.22b).
//
// Every pose is built once as a 3D skeleton in metres and then seen by a pinhole camera from any
// yaw angle (0° = front / head end, 90° = side, 45° = diagonal) and height. Each frame carries
// MediaPipe-style image landmarks (normalised, with a visibility model for self-occlusion and
// the frame border) and world landmarks (metres, hip-centred, camera-aligned axes, y down).
// Identical skeleton sequences can therefore be replayed through v2 (image only) and v3.
//
// These are geometric constructions, not recordings: they prove recognition logic on controlled
// geometry, never real-world accuracy.

const rad = (degrees) => degrees * Math.PI / 180;
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const mul = (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a) => { const l = Math.hypot(a.x, a.y, a.z) || 1; return mul(a, 1 / l); };
const v = (x, y, z) => ({ x, y, z });
const lerp3 = (a, b, t) => add(a, mul(sub(b, a), t));

export const BODIES = {
  average: { sw: 0.38, hw: 0.28, torso: 0.52, upperArm: 0.30, forearm: 0.27, thigh: 0.45, shin: 0.43, neck: 0.22 },
  tall: { sw: 0.44, hw: 0.31, torso: 0.60, upperArm: 0.35, forearm: 0.31, thigh: 0.52, shin: 0.50, neck: 0.25 },
  small: { sw: 0.30, hw: 0.24, torso: 0.40, upperArm: 0.23, forearm: 0.21, thigh: 0.34, shin: 0.33, neck: 0.17 },
  longLegs: { sw: 0.37, hw: 0.28, torso: 0.46, upperArm: 0.30, forearm: 0.27, thigh: 0.54, shin: 0.50, neck: 0.21 },
  broad: { sw: 0.48, hw: 0.34, torso: 0.50, upperArm: 0.31, forearm: 0.28, thigh: 0.44, shin: 0.42, neck: 0.22 },
};

// Person frame: x = person's LEFT, y = up (floor y = 0), z = the direction the person faces
// (standing/sitting) or the head direction (push-up, plank). The camera at yaw 0 stands on +z.
const LEFT = 1, RIGHT = -1;

function head(skeleton, shoulderMid, up, forward, P) {
  skeleton.nose = add(add(shoulderMid, mul(up, P.neck)), mul(forward, 0.09));
  for (const [name, s] of [["leftEar", LEFT], ["rightEar", RIGHT]]) {
    skeleton[name] = add(add(add(shoulderMid, mul(up, P.neck * 0.95)), mul(forward, -0.01)), v(s * 0.075, 0, 0));
  }
  for (const [name, s] of [["leftEye", LEFT], ["rightEye", RIGHT]]) skeleton[name] = add(skeleton.nose, add(mul(up, 0.03), v(s * 0.035, 0, 0)));
}

function feet(skeleton, forward = v(0, 0, 1)) {
  for (const s of ["left", "right"]) {
    const ankle = skeleton[`${s}Ankle`];
    skeleton[`${s}Heel`] = add(ankle, add(v(0, -0.05, 0), mul(forward, -0.05)));
    skeleton[`${s}Foot`] = add(ankle, add(v(0, -0.06, 0), mul(forward, 0.15)));
  }
}

/** Standing squat; depth 0 = standing, 1 = knee angle `kneeMin` (default 85°). */
export function squatPose(depth, o = {}) {
  const P = o.body ?? BODIES.average;
  const kneeMin = o.kneeMin ?? 85;
  const knee = 178 - depth * (178 - kneeMin);
  const flex = 180 - knee;
  const shinTilt = flex * 0.4, thighTilt = flex - shinTilt;
  const lean = o.lean !== undefined ? (typeof o.lean === "function" ? o.lean(depth) : o.lean) : Math.min(55, 6 + flex * 0.45);
  const sk = {};
  for (const [s, sign] of [["left", LEFT], ["right", RIGHT]]) {
    const ankle = v(sign * P.hw * 0.55, 0.08, (o.footSlide ?? 0) * depth);
    const kneeP = add(ankle, v(0, P.shin * Math.cos(rad(shinTilt)), P.shin * Math.sin(rad(shinTilt))));
    const hip = add(kneeP, v(sign * -0.01, P.thigh * Math.cos(rad(thighTilt)), -P.thigh * Math.sin(rad(thighTilt))));
    sk[`${s}Ankle`] = ankle; sk[`${s}Knee`] = kneeP; sk[`${s}Hip`] = hip;
  }
  const hipMid = mul(add(sk.leftHip, sk.rightHip), 0.5);
  const up = v(0, Math.cos(rad(lean)), Math.sin(rad(lean)));
  const shoulderMid = add(hipMid, mul(up, P.torso));
  const forward = norm(cross(up, v(1, 0, 0)));
  const armRaise = (o.arms ?? "forward") === "forward" ? depth * 80 : 0;
  for (const [s, sign] of [["left", LEFT], ["right", RIGHT]]) {
    const shoulder = add(shoulderMid, v(sign * P.sw / 2, 0, 0));
    const dir = v(sign * 0.08, -Math.cos(rad(armRaise)), Math.sin(rad(armRaise)));
    const elbow = add(shoulder, mul(norm(dir), P.upperArm));
    sk[`${s}Shoulder`] = shoulder; sk[`${s}Elbow`] = elbow; sk[`${s}Wrist`] = add(elbow, mul(norm(dir), P.forearm));
  }
  head(sk, shoulderMid, up, mul(forward, -1), P);
  feet(sk);
  return sk;
}

/** Standing still; the arm curls (`depth` 1 = elbow at 60°). Not a push-up. */
export function standingCurlPose(depth, o = {}) {
  const sk = squatPose(0, { ...o, arms: "down" });
  const P = o.body ?? BODIES.average;
  const elbowAngle = 175 - depth * 115;
  for (const s of ["left", "right"]) {
    const elbow = sk[`${s}Elbow`];
    const a = rad(180 - elbowAngle);
    sk[`${s}Wrist`] = add(elbow, v(0, -P.forearm * Math.cos(a), P.forearm * Math.sin(a)));
  }
  return sk;
}

/** Standing forward bend (toe touch): torso tilts forward at the hips, legs straight. Not a sit-up. */
export function standingBendPose(depth, o = {}) {
  const P = o.body ?? BODIES.average;
  const sk = squatPose(0, { ...o, arms: "down", lean: 0 });
  const hipMid = mul(add(sk.leftHip, sk.rightHip), 0.5);
  const bend = depth * 85;
  const up = v(0, Math.cos(rad(bend)), Math.sin(rad(bend)));
  const shoulderMid = add(hipMid, mul(up, P.torso));
  for (const [s, sign] of [["left", LEFT], ["right", RIGHT]]) {
    const shoulder = add(shoulderMid, v(sign * P.sw / 2, 0, 0));
    sk[`${s}Shoulder`] = shoulder;
    sk[`${s}Elbow`] = add(shoulder, v(0, -P.upperArm, 0));
    sk[`${s}Wrist`] = add(shoulder, v(0, -P.upperArm - P.forearm, 0));
  }
  head(sk, shoulderMid, up, norm(cross(up, v(1, 0, 0))), P);
  return sk;
}

/**
 * Push-up; depth 0 = top (elbow `elbowTop`), 1 = bottom (elbow `elbowMin`, default 85°). Hands stay
 * on the floor under the shoulders, the body is a straight line to the toes on the floor.
 * `locked`: arms stay straight while the shoulders sink (not a push-up). `nod`: only the head moves.
 */
export function pushupPose(depth, o = {}) {
  const P = o.body ?? BODIES.average;
  const elbowTop = o.elbowTop ?? 170, elbowMin = o.elbowMin ?? 85;
  const flare = o.flare ?? 0.55;
  const elbowAngle = o.nod || o.locked || o.liftHands || o.verticalShift || o.rock ? elbowTop : elbowTop - depth * (elbowTop - elbowMin);
  const u = P.upperArm, f = P.forearm;
  const reach = Math.sqrt(u * u + f * f - 2 * u * f * Math.cos(rad(elbowAngle)));
  const sk = {};
  // Locked arms: the straight arm pivots forward around the hand, the shoulder sinks a little.
  const tilt = o.locked ? rad(35 * depth) : 0;
  // Straight-arm vertical false movements (Codex counter-check; elbows straight throughout):
  // `liftHands` raises both hands towards the shoulders, `verticalShift` lowers the shoulder
  // landmarks straight down onto the planted hands (shrug or landmark drift; the observed
  // shoulder–hand distance shrinks although no elbow bends). Horizontal offsets stay constant.
  const liftY = o.liftHands ? depth * 0.35 * reach : 0;
  const shoulderY = 0.04 + reach * Math.cos(tilt) - (o.verticalShift ? depth * (o.verticalShift === true ? 0.35 : o.verticalShift) * reach : 0);
  const bodyLength = P.torso + P.thigh + P.shin + 0.05;
  const ankleY = 0.08;
  const run = Math.sqrt(Math.max(0.01, bodyLength * bodyLength - (shoulderY - ankleY) ** 2));
  for (const [s, sign] of [["left", LEFT], ["right", RIGHT]]) {
    const wrist = v(sign * (P.sw / 2 + 0.08), 0.04 + liftY, 0.02);
    const shoulder = add(v(sign * P.sw / 2, shoulderY, wrist.z), v(0, 0, reach * Math.sin(tilt)));
    const mid = mul(add(shoulder, wrist), 0.5);
    const along = sub(wrist, shoulder);
    const half = Math.hypot(along.x, along.y, along.z) / 2;
    const out = o.locked || o.liftHands || o.verticalShift || o.rock ? 0.01 : Math.sqrt(Math.max(0, u * u - half * half));
    const bendDir = norm(sub(v(sign * flare, 0, -(1 - flare)), mul(norm(along), dot(v(sign * flare, 0, -(1 - flare)), norm(along)))));
    sk[`${s}Shoulder`] = shoulder; sk[`${s}Wrist`] = wrist; sk[`${s}Elbow`] = add(mid, mul(bendDir, out));
    const ankle = v(sign * P.hw * 0.4, ankleY, shoulder.z - run);
    const t = (o.sag ?? 0);
    sk[`${s}Hip`] = add(lerp3(shoulder, ankle, P.torso / bodyLength), v(-sign * (P.sw - P.hw) / 2 * 0.6, -t, 0));
    sk[`${s}Knee`] = add(lerp3(shoulder, ankle, (P.torso + P.thigh) / bodyLength), v(0, -t * 0.4, 0));
    sk[`${s}Ankle`] = ankle;
  }
  const shoulderMid = mul(add(sk.leftShoulder, sk.rightShoulder), 0.5);
  const headDown = o.nod ? depth * 0.5 : 0;
  head(sk, shoulderMid, norm(v(0, 0.15 - headDown, 1)), norm(v(0, -1, 0.1)), P);
  feet(sk, v(0, -1, 0));
  // `rock`: the whole straight-armed body (hands included) slides along +z by up to `rock` metres;
  // the 3D arm stays identical, only image distances change (towards/away in a front view).
  if (o.rock) for (const key of Object.keys(sk)) sk[key] = add(sk[key], v(0, 0, depth * o.rock));
  return sk;
}

/**
 * Bent-leg sit-up / crunch lying on the back; depth 0 = lying (torso `from`°, default 3°),
 * 1 = top (torso `to`°, default 70°). Feet flat on the floor, arms crossed on the chest.
 */
export function situpPose(depth, o = {}) {
  const P = o.body ?? BODIES.average;
  const from = o.from ?? 3, to = o.to ?? 70;
  const elevation = from + depth * (to - from);
  const thighAngle = o.thighAngle ?? 45;
  const sk = {};
  for (const [s, sign] of [["left", LEFT], ["right", RIGHT]]) {
    const hip = v(sign * P.hw / 2, 0.1 + (o.hipLift ?? 0) * depth, 0);
    const knee = add(hip, v(0, P.thigh * Math.sin(rad(thighAngle)), P.thigh * Math.cos(rad(thighAngle))));
    const drop = Math.min(P.shin * 0.999, knee.y - 0.08);
    const ankle = v(sign * P.hw / 2, 0.08, knee.z + Math.sqrt(P.shin * P.shin - drop * drop));
    sk[`${s}Hip`] = hip; sk[`${s}Knee`] = knee; sk[`${s}Ankle`] = ankle;
  }
  const hipMid = mul(add(sk.leftHip, sk.rightHip), 0.5);
  const torsoDir = v(0, Math.sin(rad(elevation)), -Math.cos(rad(elevation)));
  const shoulderMid = add(hipMid, mul(torsoDir, P.torso));
  const face = v(0, Math.cos(rad(elevation)), Math.sin(rad(elevation)));
  for (const [s, sign] of [["left", LEFT], ["right", RIGHT]]) {
    const shoulder = add(shoulderMid, v(sign * P.sw / 2, 0, 0));
    sk[`${s}Shoulder`] = shoulder;
    sk[`${s}Elbow`] = add(add(shoulder, mul(face, 0.12)), add(mul(torsoDir, -0.18), v(-sign * 0.05, 0, 0)));
    sk[`${s}Wrist`] = add(add(shoulderMid, mul(face, 0.1)), v(-sign * P.sw * 0.35, 0, 0));
  }
  head(sk, shoulderMid, torsoDir, face, P);
  feet(sk, v(0, 0, 1));
  return sk;
}

/**
 * Plank. variant "forearm" (elbows on the floor) or "straight" (hands on the floor). `fault`:
 * "sag" | "pike" | "knees" (knees on the floor) | "upright" (standing) | "flat" (lying prone).
 */
export function plankPose(o = {}) {
  const P = o.body ?? BODIES.average;
  if (o.fault === "upright") return squatPose(0, { ...o, arms: "down" });
  const straight = o.variant === "straight";
  const flat = o.fault === "flat";
  const shoulderY = flat ? 0.12 : straight ? 0.04 + P.upperArm + P.forearm - 0.02 : 0.05 + P.upperArm;
  const bodyLength = P.torso + P.thigh + P.shin + 0.05;
  const ankleY = flat ? 0.1 : 0.08;
  const run = Math.sqrt(Math.max(0.01, bodyLength * bodyLength - (shoulderY - ankleY) ** 2));
  const sk = {};
  const wobble = o.wobble ?? 0;
  for (const [s, sign] of [["left", LEFT], ["right", RIGHT]]) {
    const shoulder = v(sign * P.sw / 2, shoulderY + wobble, 0);
    let elbow, wrist;
    if (flat) { elbow = v(sign * (P.sw / 2 + 0.2), 0.06, -0.12); wrist = v(sign * (P.sw / 2 + 0.25), 0.05, 0.12); }
    else if (straight) { elbow = v(sign * (P.sw / 2 + 0.01), 0.04 + P.forearm, 0.01); wrist = v(sign * (P.sw / 2 + 0.02), 0.04, 0.02); }
    else { elbow = v(sign * (P.sw / 2 - 0.02), 0.05, 0.02); wrist = v(sign * 0.08, 0.05, 0.02 + P.forearm); }
    const ankle = v(sign * P.hw * 0.4, ankleY, -run);
    let hip = lerp3(shoulder, ankle, P.torso / bodyLength);
    hip = add(hip, v(-sign * (P.sw - P.hw) / 2 * 0.6, 0, 0));
    // Sag: hips hang down to the floor.
    if (o.fault === "sag") hip = v(hip.x, 0.13, hip.z);
    if (o.fault === "pike") hip = add(hip, v(0, o.pikeLift ?? 0.3, 0));
    let knee = lerp3(shoulder, ankle, (P.torso + P.thigh) / bodyLength);
    if (o.fault === "sag") knee = v(knee.x, 0.1, knee.z);
    // Knees: kneeling support ("table top"), thighs down to the knees on the floor.
    if (o.fault === "knees") {
      hip = v(hip.x, shoulderY - 0.02, hip.z);
      knee = v(sign * P.hw * 0.45, 0.05, hip.z - 0.05);
    }
    sk[`${s}Shoulder`] = shoulder; sk[`${s}Elbow`] = elbow; sk[`${s}Wrist`] = wrist;
    sk[`${s}Hip`] = hip; sk[`${s}Knee`] = knee;
    sk[`${s}Ankle`] = o.fault === "knees" ? v(sign * P.hw * 0.45, 0.08, knee.z - P.shin) : ankle;
  }
  const shoulderMid = mul(add(sk.leftShoulder, sk.rightShoulder), 0.5);
  head(sk, shoulderMid, norm(v(0, 0.1, 1)), norm(v(0, -1, 0.15)), P);
  feet(sk, v(0, -1, 0));
  return sk;
}

const ORDER = {
  nose: 0, leftEye: 2, rightEye: 5, leftEar: 7, rightEar: 8,
  leftShoulder: 11, rightShoulder: 12, leftElbow: 13, rightElbow: 14, leftWrist: 15, rightWrist: 16,
  leftHip: 23, rightHip: 24, leftKnee: 25, rightKnee: 26, leftAnkle: 27, rightAnkle: 28,
  leftHeel: 29, rightHeel: 30, leftFoot: 31, rightFoot: 32,
};
const LATERAL = (name) => name.startsWith("left") ? LEFT : name.startsWith("right") ? RIGHT : 0;
// Index pairs used to fill hands (17–22) and the face (1–10) from nearby joints.
const FILL = { 1: 2, 3: 2, 4: 5, 6: 5, 9: 0, 10: 0, 17: 15, 19: 15, 21: 15, 18: 16, 20: 16, 22: 16 };

/** Deterministic pseudo-random generator. */
export function seededRandom(seed = 42) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1103515245) + 12345) >>> 0; return state / 4294967296; };
}

/**
 * Camera defaults per exercise: distance (m), height (m) and the aim point height.
 */
export function defaultCamera(kind) {
  if (kind === "squats") return { distance: 2.6, height: 1.0, aimHeight: 0.85 };
  return { distance: 2.4, height: 0.4, aimHeight: 0.2 };
}

/**
 * Projects a skeleton. Camera options: `yaw` (degrees around the body; 0 = on +z), `distance`,
 * `height`, `aimHeight`, `pitchBias` (extra camera pitch in degrees), `width`/`height` of the
 * image, `fov` (horizontal, degrees). Landmark options: `noise` (px), `worldNoise` (m), `hide`
 * (indices forced invisible), `cropBottom` / `cropTop` (normalised image y beyond which landmarks
 * are invisible), `no3d` (omit world landmarks), `rng`.
 */
export function project(skeleton, timestampMs, o = {}) {
  const W = o.imageWidth ?? 640, H = o.imageHeight ?? 480;
  const fov = o.fov ?? 66;
  const focal = (W / 2) / Math.tan(rad(fov / 2));
  const yaw = rad(o.yaw ?? 0);
  const centre = o.centre ?? mul(add(skeleton.leftHip, skeleton.rightHip), 0.5);
  const target = v(centre.x, o.aimHeight ?? 0.5, centre.z + (o.aimOffsetZ ?? 0));
  const camera = v(target.x + Math.sin(yaw) * (o.distance ?? 2.5), o.height ?? 1.0, target.z + Math.cos(yaw) * (o.distance ?? 2.5));
  let forward = norm(sub(target, camera));
  if (o.pitchBias) {
    const right0 = norm(cross(forward, v(0, 1, 0)));
    const p = rad(o.pitchBias);
    const up0 = cross(right0, forward);
    forward = norm(add(mul(forward, Math.cos(p)), mul(up0, Math.sin(p))));
  }
  const right = norm(cross(forward, v(0, 1, 0)));
  const upCam = cross(right, forward);
  const rng = o.rng ?? seededRandom(Math.floor(timestampMs) + 7);
  const gauss = () => (rng() + rng() + rng() - 1.5) / 1.5;
  // A real camera never yields bit-identical landmarks for two images: sub-pixel offset per frame.
  const seed = Math.sin(timestampMs * 12.9898) * 43758.5453;
  const micro = (seed - Math.floor(seed) - 0.5) * 0.0008;
  const toCamera = norm(v(camera.x - centre.x, 0, camera.z - centre.z));
  const hipMid = mul(add(skeleton.leftHip, skeleton.rightHip), 0.5);
  const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.05 }));
  const world = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0.05 }));
  for (const [name, index] of Object.entries(ORDER)) {
    const P = skeleton[name];
    if (!P) continue;
    const d = sub(P, camera);
    const xc = dot(d, right), yc = -dot(d, upCam), zc = dot(d, forward);
    const noise = o.noise ?? 0;
    const u = (focal * xc / zc + W / 2 + gauss() * noise) / W;
    const w = (focal * yc / zc + H / 2 + gauss() * noise) / H;
    // Self-occlusion: the body half that faces away from the camera is less visible.
    const lateral = LATERAL(name);
    const facing = lateral * toCamera.x;
    let visibility = (o.baseVisibility ?? 0.95) - 0.6 * Math.max(0, (-facing - 0.2) / 0.8);
    if (zc <= 0.05 || u < 0 || u > 1 || w < 0 || w > 1) visibility = 0.08;
    if (o.cropBottom !== undefined && w > o.cropBottom) visibility = 0.1;
    if (o.cropTop !== undefined && w < o.cropTop) visibility = 0.1;
    if (o.hide?.includes(index)) visibility = 0.1;
    if (o.visibilityOverride?.[index] !== undefined) visibility = o.visibilityOverride[index];
    landmarks[index] = { x: u + micro, y: w - micro, visibility };
    const local = sub(P, hipMid);
    const wn = o.worldNoise ?? 0;
    world[index] = {
      x: dot(local, right) + gauss() * wn,
      y: -dot(local, upCam) + gauss() * wn,
      z: dot(local, forward) + gauss() * wn,
      visibility,
    };
  }
  for (const [index, source] of Object.entries(FILL)) {
    landmarks[index] = { ...landmarks[source] };
    world[index] = { ...world[source] };
  }
  const frame = { landmarks, width: W, height: H, timestampMs };
  if (!o.no3d) frame.worldLandmarks = world;
  return frame;
}

/** Smooth 0→1→0 profile over `samples` frames (cosine easing). */
export function cycle(samples) {
  return Array.from({ length: samples }, (_, i) => (1 - Math.cos(2 * Math.PI * i / (samples - 1))) / 2);
}

/**
 * Builds a repetition sequence. `pose(depth, index)` returns a skeleton; `camera` are projection
 * options (may be a function of the frame index for perspective changes). `repetitions`,
 * `samplesPerRep`, `holdSamples` (rest frames before/between reps), `intervalMs`, `intervalJitterMs`,
 * `dropoutRate` (fresh images without a pose → `null` entries), `seed`.
 */
export function sequence(pose, o = {}) {
  const rng = seededRandom(o.seed ?? 11);
  const frames = [];
  const interval = o.intervalMs ?? 66;
  let t = o.start ?? 1000;
  let index = 0;
  const rest = pose(0, 0);
  const centre = mul(add(rest.leftHip, rest.rightHip), 0.5);
  const camera = (i) => ({ centre, ...(typeof o.camera === "function" ? o.camera(i) : (o.camera ?? {})) });
  const emit = (depth) => {
    const dropped = o.dropoutRate && rng() < o.dropoutRate;
    frames.push(dropped ? { missing: true, timestampMs: t } : project(pose(depth, index), t, { ...camera(index), rng: seededRandom(Math.floor(t) * 31 + (o.seed ?? 11)) }));
    index++;
    t += interval + (o.intervalJitterMs ? Math.round((rng() - 0.5) * 2 * o.intervalJitterMs) : 0);
  };
  const hold = o.holdSamples ?? 5;
  for (let i = 0; i < hold; i++) emit(0);
  for (let r = 0; r < (o.repetitions ?? 5); r++) {
    const depths = o.depthProfile ? o.depthProfile(r) : 1;
    for (const d of cycle(o.samplesPerRep ?? 18)) emit(d * depths);
    for (let i = 0; i < hold; i++) emit(0);
  }
  return frames;
}

/** Static hold sequence (plank) for `seconds` with optional per-frame skeleton options. */
export function holdSequence(poseAt, o = {}) {
  const rng = seededRandom(o.seed ?? 5);
  const frames = [];
  const interval = o.intervalMs ?? 66;
  let i = 0;
  const rest = poseAt(0, o.start ?? 1000);
  const centre = mul(add(rest.leftHip, rest.rightHip), 0.5);
  for (let t = o.start ?? 1000; t <= (o.start ?? 1000) + (o.seconds ?? 30) * 1000; i++) {
    const dropped = o.dropoutRate && rng() < o.dropoutRate;
    const camera = { centre, ...(typeof o.camera === "function" ? o.camera(i) : (o.camera ?? {})) };
    frames.push(dropped ? { missing: true, timestampMs: t } : project(poseAt(i, t), t, { ...camera, rng: seededRandom(Math.floor(t) * 17 + (o.seed ?? 5)) }));
    t += interval + (o.intervalJitterMs ? Math.round((rng() - 0.5) * 2 * o.intervalJitterMs) : 0);
  }
  return frames;
}
