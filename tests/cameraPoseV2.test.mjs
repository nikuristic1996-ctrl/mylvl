// Phase 6.22a regression tests for mylvl-pose-v2 (frozen copy in tests/legacy since 6.22b; the
// production recognizer is mylvl-pose-v3, see tests/cameraPoseV3.test.mjs).
// All poses are synthetic (tests/fixtures/syntheticPose.mjs). They prove rule behaviour on
// controlled geometry, NOT real-world accuracy. Every v2 expectation that fixes an audit finding
// is paired with the frozen v1 recognizer (tests/legacy) as a counter-check, so the test fails
// against the original bug.
import test from "node:test";
import assert from "node:assert/strict";
import * as G from "./fixtures/syntheticPose.mjs";
import { SCENARIOS } from "./fixtures/cameraScenarios.mjs";
import {
  ExerciseRepRecognizer as V2,
  SUPPORTED_PERSPECTIVES,
  cameraViewHint,
  POSE_RECOGNITION_VERSION,
} from "./legacy/poseRecognitionV2.ts";
import { ExerciseRepRecognizer as V1 } from "./legacy/poseRecognitionV1.ts";
import {
  PlankHoldRecognizer as PlankV2,
  plankIntervalCredit,
  adaptivePlankGap,
  MAX_PLANK_SAMPLE_GAP_MS,
  MAX_ADAPTIVE_PLANK_GAP_MS,
} from "./legacy/plankRecognitionV2.ts";
import { PlankHoldRecognizer as PlankV1 } from "./legacy/plankRecognitionV1.ts";
import { FrozenPoseDetector, TrackingStats } from "../src/features/camera/poseTracking.ts";
import {
  parseCameraExerciseSubmission,
  compareCameraEstimate,
  CAMERA_V2_VALIDATION_VERSION,
  CAMERA_LEGACY_VALIDATION_VERSION,
  CAMERA_MAX_DEVIATION_PERCENT,
  CAMERA_MIN_CONFIDENCE,
} from "../shared/domain/camera/cameraValidation.ts";
import { prepareAward } from "../shared/domain/exp/awardService.ts";

const R = (make, options) => G.repeatCycles(make, options);

function runBoth(kind, perspective, frames) {
  const v1 = new V1(kind, perspective);
  const v2 = new V2(kind, perspective);
  for (const f of frames) { v1.process(structuredClone(f)); v2.process(structuredClone(f)); }
  const seconds = (frames.at(-1).timestampMs - frames[0].timestampMs) / 1000;
  return { v1: v1.repetitions, v2: v2.repetitions, analysis: v2.finish(seconds) };
}

for (const [name, kind, perspective, frames, expectedV1, expectedV2] of SCENARIOS) {
  test(`v1→v2 ${name}: v1 ${expectedV1}, v2 ${expectedV2}`, () => {
    const { v1, v2 } = runBoth(kind, perspective, frames);
    assert.equal(v2, expectedV2, `v2 count for ${name}`);
    // Counter-check: v1 must still show the original behaviour on the same data.
    assert.equal(v1, expectedV1, `v1 counter-check for ${name}`);
  });
}

test("v2 never counts more than v1 on false-count scenarios and never loses valid reps", () => {
  let fixed = 0;
  for (const [, kind, perspective, frames, expectedV1, expectedV2] of SCENARIOS) {
    const { v1, v2 } = runBoth(kind, perspective, frames);
    if (expectedV2 === 0) assert.ok(v2 <= v1);
    if (expectedV1 > 0 && expectedV2 > 0) assert.equal(v2, v1);
    if (v1 !== v2) fixed++;
  }
  assert.ok(fixed >= 10, `expected at least 10 corrected scenarios, got ${fixed}`);
});

test("rejection reasons are explained to the user", () => {
  const bends = runBoth("situps", "side", R((b, t) => G.standingBendFrame(b, t), { from: 0, to: 85, samplesPerCycle: 20, repetitions: 3 })).analysis;
  assert.ok(bends.warnings.some((w) => /Lie on your back/.test(w)), bends.warnings.join(" | "));
  const curls = runBoth("pushups", "side", R((e, t) => G.standingCurlFrame(e, t), { from: 172, to: 75, samplesPerCycle: 14, repetitions: 3 })).analysis;
  assert.ok(curls.warnings.some((w) => /horizontal push-up position/.test(w)), curls.warnings.join(" | "));
  const fold = runBoth("squats", "side", R((k, t) => G.squatFrame(k, t, { lean: 8 + (175 - k) * 0.8 }), { from: 175, to: 85, samplesPerCycle: 24, repetitions: 3 })).analysis;
  assert.ok(fold.warnings.some((w) => /chest up/.test(w)), fold.warnings.join(" | "));
});

test("sit-ups that lift the hips or slide the feet are not counted", () => {
  const hips = runBoth("situps", "side", R((e, t) => G.situpFrame(e, t, { hipLift: e > 30 ? 60 : 0 }), { from: 3, to: 75, samplesPerCycle: 24, repetitions: 5 }));
  assert.equal(hips.v2, 0);
});

test("partial squat followed by a full squat counts once and flags nothing as double", () => {
  const frames = [];
  let time = 1000;
  for (let i = 0; i < 4; i++) { frames.push(G.squatFrame(175, time)); time += 66; }
  for (const k of G.cycle(175, 125, 16)) { frames.push(G.squatFrame(k, time)); time += 66; }
  for (let i = 0; i < 4; i++) { frames.push(G.squatFrame(175, time)); time += 66; }
  for (const k of G.cycle(175, 85, 24)) { frames.push(G.squatFrame(k, time)); time += 66; }
  for (let i = 0; i < 4; i++) { frames.push(G.squatFrame(175, time)); time += 66; }
  const v2 = new V2("squats", "side");
  for (const f of frames) v2.process(f);
  assert.equal(v2.repetitions, 1);
});

test("squats and sit-ups are side-view only; push-ups support front and side", () => {
  assert.deepEqual(SUPPORTED_PERSPECTIVES.squats, ["side"]);
  assert.deepEqual(SUPPORTED_PERSPECTIVES.situps, ["side"]);
  assert.deepEqual(SUPPORTED_PERSPECTIVES.plank, ["side"]);
  assert.deepEqual([...SUPPORTED_PERSPECTIVES.pushups].sort(), ["front", "side"]);
  // A front-view request for squats is coerced to the supported side view.
  const forced = new V2("squats", "front");
  for (const f of R((k, t) => G.squatFrame(k, t), { from: 175, to: 85, samplesPerCycle: 24, repetitions: 2 })) forced.process(f);
  assert.equal(forced.repetitions, 2);
});

test("camera view hint flags a camera facing the person in side mode", () => {
  assert.match(cameraViewHint("squats", "side", G.squatFrontFrame(175, 1000).landmarks) ?? "", /Place it to your side/);
  assert.equal(cameraViewHint("squats", "side", G.squatFrame(175, 1000).landmarks), null);
  assert.equal(cameraViewHint("squats", "side", null), null);
});

// ---- Cross-exercise tracking quality ------------------------------------------------------

function squatFramesWithMissing(rate, seed = 3) {
  const rnd = G.seededRandom(seed);
  const v2 = new V2("squats", "side");
  const frames = R((k, t) => G.squatFrame(k, t), { from: 175, to: 85, samplesPerCycle: 24, repetitions: 5 });
  for (const f of frames) { if (rnd() < rate) v2.missingFrame(f.timestampMs); else v2.process(f); }
  return v2;
}

test("frames without a detected pose count as unusable", () => {
  const clean = squatFramesWithMissing(0).finish(10);
  const missing = squatFramesWithMissing(0.5).finish(10);
  assert.equal(clean.tracking.missingPoseFrames, 0);
  assert.ok(missing.tracking.missingPoseFrames > 0);
  assert.equal(missing.totalFrames, clean.totalFrames);
  assert.ok(missing.usableRatio < 0.65);
  assert.equal(missing.validationReady, false);
  // Counter-check: v1 has no missing-frame path for reps; the ratio ignored dropped frames.
  assert.equal(typeof new V1("squats", "side").missingFrame, "undefined");
});

for (const rate of [0.02, 0.05, 0.10]) {
  test(`squats with ${rate * 100}% pose dropouts keep all reps and lower the usable ratio`, () => {
    const analysis = squatFramesWithMissing(rate).finish(10);
    assert.equal(analysis.repetitions, 5);
    assert.ok(analysis.usableRatio < 1 && analysis.usableRatio > 0.8, String(analysis.usableRatio));
  });
}

test("bit-identical (frozen) landmark frames are detected and never counted", () => {
  const v2 = new V2("squats", "side");
  const still = G.squatFrame(175, 1000);
  for (let i = 0; i < 30; i++) v2.process({ ...still, landmarks: still.landmarks.map((p) => ({ ...p })), timestampMs: 1000 + i * 66 });
  const analysis = v2.finish(2);
  assert.ok(analysis.tracking.frozenFrames >= 28, String(analysis.tracking.frozenFrames));
  assert.ok(analysis.usableRatio < 0.1);
  assert.equal(analysis.validationReady, false);
  const detector = new FrozenPoseDetector();
  assert.equal(detector.isFrozen(still.landmarks), false);
  assert.equal(detector.isFrozen(still.landmarks.map((p) => ({ ...p }))), true);
  assert.equal(detector.isFrozen(G.squatFrame(175, 1066).landmarks), false);
});

test("frozen camera stalls reported by the UI are unusable frames", () => {
  const v2 = new V2("pushups", "side");
  for (let i = 0; i < 10; i++) v2.frozenFrame();
  const analysis = v2.finish(5);
  assert.equal(analysis.tracking.frozenFrames, 10);
  assert.equal(analysis.usableFrames, 0);
});

test("out-of-order timestamps are unusable", () => {
  const v2 = new V2("squats", "side");
  v2.process(G.squatFrame(175, 2000));
  const result = v2.process(G.squatFrame(174, 1500));
  assert.equal(result.usable, false);
});

test("tracking summary exposes frame rate and inference latency", () => {
  const v2 = new V2("squats", "side");
  const frames = R((k, t) => G.squatFrame(k, t), { from: 175, to: 85, samplesPerCycle: 24, repetitions: 2 });
  for (const f of frames) v2.process({ ...f, inferenceMs: 30 });
  const { tracking } = v2.finish(frames.length * 0.066);
  assert.equal(tracking.totalFrames, frames.length);
  assert.equal(tracking.medianFrameIntervalMs, 66);
  assert.ok(Math.abs(tracking.effectiveFps - 1000 / 66) < 0.5);
  assert.equal(tracking.medianInferenceMs, 30);
  assert.equal(tracking.p95InferenceMs, 30);
  const stats = new TrackingStats();
  assert.equal(stats.recentMedianInterval(), null);
});

test("confidence threshold is unchanged and low-visibility poses are not counted", () => {
  assert.equal(CAMERA_MIN_CONFIDENCE, 0.60);
  const frames = R((k, t) => G.squatFrame(k, t, { visibility: 0.3 }), { from: 175, to: 85, samplesPerCycle: 24, repetitions: 3 });
  const { v2, analysis } = runBoth("squats", "side", frames);
  assert.equal(v2, 0);
  assert.equal(analysis.validationReady, false);
});

test("recognizer reports the v2 validation version", () => {
  assert.equal(POSE_RECOGNITION_VERSION, "mylvl-pose-v2");
  assert.equal(CAMERA_V2_VALIDATION_VERSION, "mylvl-pose-v2");
});

// ---- Plank timing --------------------------------------------------------------------------

test("plank interval credit rules", () => {
  assert.equal(plankIntervalCredit("valid", "valid", 100, 200), 100);
  assert.equal(plankIntervalCredit("valid", "valid", 200, 200), 200);
  assert.equal(plankIntervalCredit("valid", "valid", 201, 200), 0);
  assert.equal(plankIntervalCredit("valid", "valid", 0, 200), 0);
  assert.equal(plankIntervalCredit("valid", "valid", -5, 200), 0);
  assert.equal(plankIntervalCredit("valid", "dropout", 100, 200), 50);
  assert.equal(plankIntervalCredit("dropout", "valid", 100, 200), 50);
  for (const [a, b] of [["dropout", "dropout"], ["valid", "invalid"], ["invalid", "valid"], ["invalid", "dropout"], ["dropout", "invalid"], ["valid", "frozen"], ["frozen", "valid"]]) {
    assert.equal(plankIntervalCredit(a, b, 100, 200), 0, `${a}→${b}`);
  }
});

test("adaptive plank gap is bounded to 200..400 ms", () => {
  assert.equal(MAX_PLANK_SAMPLE_GAP_MS, 200);
  assert.equal(MAX_ADAPTIVE_PLANK_GAP_MS, 400);
  assert.equal(adaptivePlankGap(null), 200);
  assert.equal(adaptivePlankGap(66), 200);
  assert.equal(adaptivePlankGap(200), 300);
  assert.equal(adaptivePlankGap(266.67), 400);
  assert.equal(adaptivePlankGap(1000), 400);
});

function plankRun(intervalMs, seconds = 30, make = (t) => G.plankFrame(t)) {
  const v1 = new PlankV1();
  const v2 = new PlankV2();
  for (let t = 1000; t <= 1000 + seconds * 1000; t += intervalMs) { const f = make(t); v1.process(structuredClone(f)); v2.process(f); }
  return { v1: v1.validSeconds, v2: v2.validSeconds, analysis: v2.finish(seconds) };
}

for (const intervalMs of [66, 100, 150, 200]) {
  test(`plank at ${intervalMs} ms intervals is identical in v1 and v2`, () => {
    const { v1, v2, analysis } = plankRun(intervalMs);
    assert.ok(Math.abs(v2 - v1) < 1e-9);
    assert.ok(v2 > 29.5);
    assert.equal(analysis.deviceTooSlow, false);
  });
}

for (const intervalMs of [250, 300, 333, 400]) {
  test(`plank on a slower device (${intervalMs} ms) is credited by v2, not by v1`, () => {
    const { v1, v2, analysis } = plankRun(intervalMs);
    assert.equal(v1, 0); // counter-check: v1 rejected every interval above 200 ms
    assert.ok(v2 >= 28 && v2 <= 30, String(v2));
    assert.equal(analysis.deviceTooSlow, false);
  });
}

for (const intervalMs of [420, 500, 800]) {
  test(`plank on a too slow device (${intervalMs} ms) is not credited and shows a hint`, () => {
    const { v2, analysis } = plankRun(intervalMs);
    assert.equal(v2, 0);
    assert.equal(analysis.deviceTooSlow, true);
    assert.ok(analysis.warnings.some((w) => /too slowly/.test(w)), analysis.warnings.join(" | "));
  });
}

test("plank: frequent long stalls mark the device as too slow even with a fast median", () => {
  const v2 = new PlankV2();
  let t = 1000;
  for (let i = 0; i < 80; i++) { v2.process(G.plankFrame(t)); t += i % 4 === 3 ? 450 : 150; }
  const analysis = v2.finish((t - 1000) / 1000);
  assert.equal(analysis.deviceTooSlow, true);
  assert.equal(analysis.tracking.medianFrameIntervalMs, 150);
  // Credited time covers only the short intervals.
  assert.ok(Math.abs(analysis.validSeconds - 60 * 0.15) < 0.2, String(analysis.validSeconds));
});

for (const [rate, maxLossV2] of [[0.02, 3], [0.05, 5], [0.10, 10]]) {
  test(`plank with ${rate * 100}% tracking dropouts loses less time in v2 than v1`, () => {
    const rnd = G.seededRandom(7);
    const v1 = new PlankV1();
    const v2 = new PlankV2();
    for (let t = 1000; t <= 31000; t += 66) {
      if (rnd() < rate) { v1.missingFrame(); v2.missingFrame(t); } else { v1.process(G.plankFrame(t)); v2.process(G.plankFrame(t)); }
    }
    const lossV1 = 100 - v1.validSeconds / 30 * 100;
    const lossV2 = 100 - v2.validSeconds / 30 * 100;
    assert.ok(lossV2 < lossV1, `v2 ${lossV2} v1 ${lossV1}`);
    assert.ok(lossV2 <= maxLossV2, `v2 loss ${lossV2}`);
    assert.ok(v2.validSeconds <= 30);
  });
}

for (const rate of [0.02, 0.05, 0.10]) {
  test(`plank with ${rate * 100}% invalid posture frames is never bridged (v1 = v2)`, () => {
    const rnd = G.seededRandom(7);
    const make = (t) => (rnd() < rate ? G.plankFrame(t, { fault: "sag" }) : G.plankFrame(t));
    const { v1, v2 } = plankRun(66, 30, make);
    assert.ok(Math.abs(v1 - v2) < 1e-9, `v1 ${v1} v2 ${v2}`);
  });
}

for (const fault of ["sag", "pike", "knees", "upright"]) {
  test(`plank fault "${fault}" earns no time`, () => {
    const { v2 } = plankRun(66, 10, (t) => G.plankFrame(t, { fault }));
    assert.equal(v2, 0);
  });
}

test("plank interruption: invalid block in the middle is not credited", () => {
  const { v2 } = plankRun(66, 30, (t) => (t > 11000 && t < 21000 ? G.plankFrame(t, { fault: "sag" }) : G.plankFrame(t)));
  assert.ok(v2 > 19 && v2 < 20.5, String(v2));
});

test("plank: consecutive dropouts and frozen frames break continuity", () => {
  const v2 = new PlankV2();
  v2.process(G.plankFrame(1000));
  v2.missingFrame(1066);
  v2.missingFrame(1132);
  v2.process(G.plankFrame(1198));
  // valid→dropout 33 ms, dropout→dropout 0, dropout→valid 33 ms
  assert.ok(Math.abs(v2.validSeconds - 0.066) < 1e-9, String(v2.validSeconds));
  const frozen = new PlankV2();
  frozen.process(G.plankFrame(1000));
  frozen.missingFrame(); // UI stall without timestamp
  frozen.process(G.plankFrame(1066));
  assert.equal(frozen.validSeconds, 0);
});

test("plank: bit-identical frozen frames earn no time", () => {
  const v2 = new PlankV2();
  const still = G.plankFrame(1000);
  for (let i = 0; i < 100; i++) v2.process({ ...still, landmarks: still.landmarks.map((p) => ({ ...p })), timestampMs: 1000 + i * 66 });
  assert.ok(v2.validSeconds < 0.1, String(v2.validSeconds));
});

test("plank property: credited time never exceeds elapsed time for random sample streams", () => {
  for (let seed = 1; seed <= 25; seed++) {
    const rnd = G.seededRandom(seed);
    const v2 = new PlankV2();
    let t = 1000;
    const start = t;
    for (let i = 0; i < 400; i++) {
      t += 30 + Math.floor(rnd() * 500);
      const roll = rnd();
      if (roll < 0.15) v2.missingFrame(t);
      else if (roll < 0.2) v2.missingFrame();
      else if (roll < 0.3) v2.process(G.plankFrame(t, { fault: "pike" }));
      else v2.process(G.plankFrame(t));
    }
    assert.ok(v2.validSeconds * 1000 <= t - start + 1e-6, `seed ${seed}`);
    assert.ok(v2.validSeconds >= 0);
  }
});

// ---- Server validation ---------------------------------------------------------------------

const v2Session = (overrides = {}) => ({
  sessionId: "d2719d5a-0d2a-4aca-8bb7-85e88c136e1f", exerciseType: "squats", metricType: "repetitions",
  reportedReps: 20, detectedReps: 19, confidence: 0.9, recordingDurationSeconds: 40,
  modelVersion: "pose_landmarker_lite_float16_v1", validationVersion: "mylvl-pose-v2",
  usableFrames: 540, usableRatio: 0.9, totalFrames: 600, missingPoseFrames: 40, frozenFrames: 20,
  medianFrameIntervalMs: 66, p95InferenceMs: 45, deviationPercent: 5,
  ...overrides,
});

test("server accepts a consistent v2 session and keeps the 10 % limit", () => {
  assert.equal(CAMERA_MAX_DEVIATION_PERCENT, 10);
  const parsed = parseCameraExerciseSubmission(v2Session());
  assert.equal(parsed.ok, true, parsed.ok ? "" : parsed.error);
  assert.equal(parseCameraExerciseSubmission(v2Session({ reportedReps: 20, detectedReps: 18, deviationPercent: 10 })).ok, true);
  assert.equal(parseCameraExerciseSubmission(v2Session({ reportedReps: 20, detectedReps: 17, deviationPercent: 15 })).ok, false);
});

for (const [name, overrides] of [
  ["missing totalFrames", { totalFrames: undefined }],
  ["missing tracking interval", { medianFrameIntervalMs: undefined }],
  ["usable > total", { totalFrames: 500 }],
  ["ratio inconsistent with frames", { usableRatio: 0.8 }],
  ["missing + frozen exceed unusable", { missingPoseFrames: 70 }],
  ["fractional frame count", { frozenFrames: 1.5 }],
  ["zero frame interval", { medianFrameIntervalMs: 0 }],
  ["absurd frame interval", { medianFrameIntervalMs: 5000 }],
  ["negative inference", { p95InferenceMs: -1 }],
  ["reps faster than 0.3 s each", { reportedReps: 200, detectedReps: 200, deviationPercent: 0, recordingDurationSeconds: 40 }],
  ["plank hold longer than recording", { exerciseType: "plank", metricType: "hold_seconds", reportedReps: undefined, detectedReps: undefined, reportedHoldSeconds: 45, detectedHoldSeconds: 45, deviationPercent: 0 }],
  ["unknown version", { validationVersion: "mylvl-pose-v9" }],
]) {
  test(`server rejects v2 session: ${name}`, () => {
    const session = v2Session(overrides);
    for (const key of Object.keys(session)) if (session[key] === undefined) delete session[key];
    assert.equal(parseCameraExerciseSubmission(session).ok, false);
  });
}

test("server still parses legacy v1 sessions without tracking fields (transition window)", () => {
  assert.equal(CAMERA_LEGACY_VALIDATION_VERSION, "mylvl-pose-v1");
  const legacy = v2Session({ validationVersion: "mylvl-pose-v1" });
  for (const key of ["totalFrames", "missingPoseFrames", "frozenFrames", "medianFrameIntervalMs", "p95InferenceMs"]) delete legacy[key];
  assert.equal(parseCameraExerciseSubmission(legacy).ok, true);
});

test("finalize re-validates stored v2 metadata and awards detected reps", () => {
  const meta = v2Session();
  const reservation = { status: "pending", activity_id: "activity-1", xp: 0, daily_metric_before: 0, activity: {
    activity_type: "squats", source: "camera", source_key: meta.sessionId, validation_status: "pose_validated",
    repetitions: 19, duration_minutes: 1, metadata: { exercise_validation: meta },
  } };
  const award = prepareAward(reservation, meta.sessionId);
  assert.ok(award.xp > 0);
  assert.equal(award.metadata.measured_amount, 19);
  const tampered = { ...reservation, activity: { ...reservation.activity, metadata: { exercise_validation: { ...meta, usableRatio: 0.5 } } } };
  assert.equal(prepareAward(tampered, meta.sessionId).xp, 0);
});

function clientMetadata(kind, analysis, reported) {
  // Mirrors ExerciseCamera.confirmActivity(): values are sent unrounded.
  const plank = kind === "plank";
  const detected = plank ? analysis.validSeconds : analysis.repetitions;
  const comparison = compareCameraEstimate({ reportedAmount: reported, detectedAmount: detected, confidence: analysis.confidence });
  return {
    sessionId: "d2719d5a-0d2a-4aca-8bb7-85e88c136e1f", exerciseType: kind, metricType: plank ? "hold_seconds" : "repetitions",
    ...(plank ? { reportedHoldSeconds: reported, detectedHoldSeconds: detected } : { reportedReps: reported, detectedReps: detected }),
    confidence: analysis.confidence, recordingDurationSeconds: plank ? analysis.recordingSeconds : analysis.durationSeconds,
    modelVersion: "pose_landmarker_lite_float16_v1", validationVersion: CAMERA_V2_VALIDATION_VERSION,
    usableFrames: analysis.usableFrames, usableRatio: analysis.usableRatio, deviationPercent: comparison.deviationPercent,
    totalFrames: analysis.tracking.totalFrames, missingPoseFrames: analysis.tracking.missingPoseFrames,
    frozenFrames: analysis.tracking.frozenFrames, medianFrameIntervalMs: analysis.tracking.medianFrameIntervalMs,
    p95InferenceMs: analysis.tracking.p95InferenceMs,
  };
}

test("client v2 tracking output passes server consistency checks (reps with dropouts and stalls)", () => {
  const rnd = G.seededRandom(11);
  const v2 = new V2("squats", "side");
  const frames = R((k, t) => G.squatFrame(k, t), { from: 175, to: 85, samplesPerCycle: 24, repetitions: 6 });
  frames.forEach((f, i) => {
    if (i % 40 === 39) v2.frozenFrame();
    if (rnd() < 0.05) v2.missingFrame(f.timestampMs); else v2.process({ ...f, inferenceMs: 20 + (i % 7) });
  });
  const analysis = v2.finish((frames.at(-1).timestampMs - frames[0].timestampMs) / 1000);
  assert.equal(analysis.tracking.totalFrames, analysis.totalFrames);
  assert.ok(analysis.tracking.frozenFrames > 0 && analysis.tracking.missingPoseFrames > 0);
  const parsed = parseCameraExerciseSubmission(clientMetadata("squats", analysis, 6));
  assert.equal(parsed.ok, true, parsed.ok ? "" : parsed.error);
});

test("client v2 tracking output passes server consistency checks (plank on a slow device)", () => {
  const rnd = G.seededRandom(5);
  const v2 = new PlankV2();
  let t = 1000;
  for (let i = 0; i < 100; i++) {
    t += 300;
    if (i % 30 === 29) v2.missingFrame();
    else if (rnd() < 0.05) v2.missingFrame(t);
    else v2.process({ ...G.plankFrame(t), inferenceMs: 250 });
  }
  const analysis = v2.finish((t - 1000) / 1000);
  assert.equal(analysis.tracking.totalFrames, analysis.totalFrames);
  const parsed = parseCameraExerciseSubmission(clientMetadata("plank", analysis, Math.round(analysis.validSeconds)));
  assert.equal(parsed.ok, true, parsed.ok ? "" : parsed.error);
});
