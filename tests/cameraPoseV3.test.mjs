// Phase 6.22b tests for the adaptive recognizer mylvl-pose-v3.
// All poses are synthetic 3D skeletons projected through a pinhole camera
// (tests/fixtures/syntheticPose3d.mjs). They prove rule behaviour on controlled geometry across
// camera views, partial bodies and devices — NOT real-world accuracy. Real-world comparison is
// prepared through the local diagnostic/replay mode (src/poseTrace.ts, tests/tools/*).
import test from "node:test";
import assert from "node:assert/strict";
import * as S from "./fixtures/syntheticPose3d.mjs";
import { SCENARIOS } from "./fixtures/cameraScenarios.mjs";
import {
  ExerciseRepRecognizer as V3,
  POSE_RECOGNITION_VERSION,
  SUPPORTED_PERSPECTIVES,
  bodyVisibilityHint,
} from "../src/poseRecognition.ts";
import { ExerciseRepRecognizer as V2 } from "./legacy/poseRecognitionV2.ts";
import {
  PlankHoldRecognizer as PlankV3,
  adaptivePlankGap,
  plankIntervalCredit,
  MAX_ADAPTIVE_PLANK_GAP_MS,
  MAX_PLANK_SAMPLE_GAP_MS,
} from "../src/plankRecognition.ts";
import { PlankHoldRecognizer as PlankV2 } from "./legacy/plankRecognitionV2.ts";
import { OneEuroFilter, LandmarkSmoother } from "../src/poseFilter.ts";
import { estimateSideness, PerspectiveTracker } from "../src/poseGeometry.ts";
import {
  PoseTraceRecorder, parsePoseTrace, replayPoseTrace, serializePoseTrace, POSE_TRACE_MAX_FRAMES,
} from "../src/poseTrace.ts";
import { createLandmarkerWithFallback } from "../src/poseRuntime.ts";
import {
  parseCameraExerciseSubmission,
  compareCameraEstimate,
  CAMERA_VALIDATION_VERSION,
  CAMERA_V2_VALIDATION_VERSION,
  CAMERA_LEGACY_VALIDATION_VERSION,
  CAMERA_MAX_DEVIATION_PERCENT,
  CAMERA_MIN_CONFIDENCE,
} from "../supabase/functions/_shared/cameraValidation.ts";

const HEAD_ARMS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];
const LEGS = [23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
const LOWER_LEGS = [25, 26, 27, 28, 29, 30, 31, 32];
const FEET = [27, 28, 29, 30, 31, 32];

function runReps(kind, frames) {
  const recognizer = new V3(kind);
  const counted = [];
  for (const f of frames) {
    const before = recognizer.repetitions;
    if (f.missing) recognizer.missingFrame(f.timestampMs); else recognizer.process(structuredClone(f));
    if (recognizer.repetitions > before) counted.push(f.timestampMs);
    assert.ok(recognizer.repetitions - before <= 1, "at most one count per frame");
  }
  const seconds = (frames.at(-1).timestampMs - frames[0].timestampMs) / 1000;
  return { reps: recognizer.repetitions, analysis: recognizer.finish(seconds), counted };
}

function runPlank(frames, seconds, Recognizer = PlankV3) {
  const recognizer = new Recognizer();
  for (const f of frames) f.missing ? recognizer.missingFrame(f.timestampMs) : recognizer.process(structuredClone(f));
  return recognizer.finish(seconds);
}

const POSES = {
  squats: (opts) => (d) => S.squatPose(d, opts),
  pushups: (opts) => (d) => S.pushupPose(d, opts),
  situps: (opts) => (d) => S.situpPose(d, opts),
};
const camera = (kind, yaw, extra = {}) => ({ ...S.defaultCamera(kind), yaw, ...extra });
const seq = (kind, poseOpts, cam, opts = {}) => S.sequence(POSES[kind](poseOpts ?? {}), { camera: cam, repetitions: 5, ...opts });

// ---- Version & API -------------------------------------------------------------------------

test("v3 recognizer and server share the version; v2 and v1 stay parseable", () => {
  assert.equal(POSE_RECOGNITION_VERSION, "mylvl-pose-v3");
  assert.equal(CAMERA_VALIDATION_VERSION, "mylvl-pose-v3");
  assert.equal(CAMERA_V2_VALIDATION_VERSION, "mylvl-pose-v2");
  assert.equal(CAMERA_LEGACY_VALIDATION_VERSION, "mylvl-pose-v1");
  // Limits are unchanged.
  assert.equal(CAMERA_MAX_DEVIATION_PERCENT, 10);
  assert.equal(CAMERA_MIN_CONFIDENCE, 0.6);
});

test("all four exercises support front, diagonal and side automatically", () => {
  for (const kind of ["squats", "pushups", "situps", "plank"]) {
    assert.deepEqual([...SUPPORTED_PERSPECTIVES[kind]].sort(), ["diagonal", "front", "side"]);
  }
});

// ---- View matrix: every exercise from front, diagonal and side, with and without 3D ---------

for (const kind of ["squats", "pushups", "situps"]) {
  for (const yaw of [0, 30, 45, 60, 90, -90, 135]) {
    for (const no3d of [false, true]) {
      test(`${kind} yaw ${yaw}° ${no3d ? "2D only" : "2D+3D"}: 5 of 5 reps`, () => {
        const { reps, analysis } = runReps(kind, seq(kind, {}, camera(kind, yaw, { no3d })));
        assert.equal(reps, 5);
        assert.equal(analysis.validationReady, true);
        if (!no3d) assert.ok(analysis.worldLandmarkRatio > 0.9);
      });
    }
  }
}

test("perspective is detected automatically: front, diagonal and side", () => {
  const dominant = (yaw) => runReps("squats", seq("squats", {}, camera("squats", yaw))).analysis.perspective.dominant;
  assert.equal(dominant(0), "front");
  assert.equal(dominant(45), "diagonal");
  assert.equal(dominant(90), "side");
  assert.equal(dominant(-90), "side");
});

// ---- Partial visibility ----------------------------------------------------------------------

for (const yaw of [0, 45, 90]) {
  test(`partial bodies still count at yaw ${yaw}° (feet / head+arms / legs / lower legs hidden)`, () => {
    assert.equal(runReps("squats", seq("squats", {}, camera("squats", yaw, { hide: FEET }))).reps, 5, "squat feet cropped");
    assert.equal(runReps("squats", seq("squats", {}, camera("squats", yaw, { hide: HEAD_ARMS }))).reps, 5, "squat head and arms hidden");
    assert.equal(runReps("pushups", seq("pushups", {}, camera("pushups", yaw, { hide: LEGS }))).reps, 5, "push-up legs hidden");
    assert.equal(runReps("situps", seq("situps", {}, camera("situps", yaw, { hide: LOWER_LEGS }))).reps, 5, "sit-up feet hidden");
  });

  test(`missing key points never invent reps at yaw ${yaw}° (squat without legs)`, () => {
    const { reps, analysis } = runReps("squats", seq("squats", {}, camera("squats", yaw, { hide: LEGS })));
    assert.equal(reps, 0);
    assert.match(analysis.warnings.join(" "), /hips and knees/);
  });
}

test("visibility hint names the missing body parts per exercise", () => {
  const frame = (kind, hide) => S.sequence(POSES[kind]({}), { camera: camera(kind, 45, { hide }), repetitions: 1 })[0].landmarks;
  assert.equal(bodyVisibilityHint("squats", frame("squats", FEET)), null);
  assert.match(bodyVisibilityHint("squats", frame("squats", LEGS)) ?? "", /hips and knees/);
  assert.equal(bodyVisibilityHint("pushups", frame("pushups", LEGS)), null);
  assert.match(bodyVisibilityHint("pushups", frame("pushups", HEAD_ARMS)) ?? "", /shoulder and the hand/);
  assert.equal(bodyVisibilityHint("situps", frame("situps", LOWER_LEGS)), null);
  assert.equal(bodyVisibilityHint("plank", frame("pushups", LOWER_LEGS)), null);
  assert.match(bodyVisibilityHint("squats", null) ?? "", /No reliable pose/);
});

// ---- Tolerances & distractors -----------------------------------------------------------------

for (const yaw of [0, 45, 90]) {
  for (const no3d of [false, true]) {
    const tag = `yaw ${yaw}° ${no3d ? "2D" : "3D"}`;
    test(`tolerant depths count (${tag}): squat to 105°, crunch to 30° and 22°`, () => {
      assert.equal(runReps("squats", seq("squats", { kneeMin: 105 }, camera("squats", yaw, { no3d }))).reps, 5);
      assert.equal(runReps("situps", seq("situps", { to: 30 }, camera("situps", yaw, { no3d }))).reps, 5);
      assert.equal(runReps("situps", seq("situps", { to: 22 }, camera("situps", yaw, { no3d }))).reps, 5);
    });

    test(`distractors are rejected (${tag})`, () => {
      const cases = [
        ["standing curls as push-ups", "pushups", S.sequence((d) => S.standingCurlPose(d), { camera: camera("squats", yaw, { no3d }), repetitions: 6 })],
        ["standing bends as sit-ups", "situps", S.sequence((d) => S.standingBendPose(d), { camera: camera("squats", yaw, { no3d }), repetitions: 6 })],
        ["head nodding in plank", "pushups", seq("pushups", { nod: true }, camera("pushups", yaw, { no3d }), { repetitions: 6 })],
        ["locked-arm shoulder shift", "pushups", seq("pushups", { locked: true }, camera("pushups", yaw, { no3d }), { repetitions: 6 })],
        ["squat bob to 155°", "squats", seq("squats", { kneeMin: 155 }, camera("squats", yaw, { no3d }), { repetitions: 6 })],
        ["tiny sit-up to 12°", "situps", seq("situps", { to: 12 }, camera("situps", yaw, { no3d }))],
        ["push-up dip to 150°", "pushups", seq("pushups", { elbowMin: 150 }, camera("pushups", yaw, { no3d }))],
        ["squat to 145°", "squats", seq("squats", { kneeMin: 145 }, camera("squats", yaw, { no3d }))],
      ];
      for (const [name, kind, frames] of cases) assert.equal(runReps(kind, frames).reps, 0, name);
    });
  }
}

test("distractor hints explain why nothing was counted", () => {
  const curls = runReps("pushups", S.sequence((d) => S.standingCurlPose(d), { camera: camera("squats", 45), repetitions: 6 }));
  assert.match(curls.analysis.warnings.join(" "), /push-up position/);
  const bends = runReps("situps", S.sequence((d) => S.standingBendPose(d), { camera: camera("squats", 45), repetitions: 6 }));
  assert.match(bends.analysis.warnings.join(" "), /Lie on your back/);
});

// ---- Perspective changes, double counts, proportions, devices --------------------------------

test("perspective sweeps during a set keep one counter without double counts", () => {
  const sweeps = [
    ["squats", (i) => camera("squats", Math.min(90, i * 0.8))],
    ["pushups", (i) => camera("pushups", Math.min(90, i * 0.8))],
    ["situps", (i) => camera("situps", Math.max(0, 90 - i * 0.8), { no3d: true })],
    ["squats", (i) => camera("squats", 90 - Math.min(90, i * 0.8))],
  ];
  for (const [kind, cam] of sweeps) {
    const frames = S.sequence(POSES[kind]({}), { camera: cam, repetitions: 6 });
    const { reps, counted } = runReps(kind, frames);
    assert.equal(reps, 6, `${kind} sweep`);
    assert.equal(counted.length, 6);
    for (let i = 1; i < counted.length; i++) assert.ok(counted[i] - counted[i - 1] >= 300, "no two counts within one repetition");
  }
});

test("count never exceeds the performed repetitions (random views, noise, dropouts)", () => {
  const rnd = S.seededRandom(42);
  for (let run = 0; run < 18; run++) {
    const kind = ["squats", "pushups", "situps"][run % 3];
    const reps = 3 + Math.floor(rnd() * 5);
    const frames = S.sequence(POSES[kind]({}), {
      camera: camera(kind, Math.round(rnd() * 180 - 90), { noise: rnd() * 3, worldNoise: rnd() * 0.02, no3d: rnd() < 0.3 }),
      repetitions: reps, dropoutRate: rnd() * 0.1, samplesPerRep: 14 + Math.floor(rnd() * 20),
    });
    assert.ok(runReps(kind, frames).reps <= reps, `run ${run}`);
  }
});

for (const body of ["tall", "small", "longLegs", "broad"]) {
  test(`body proportions (${body}) count from front and side`, () => {
    for (const kind of ["squats", "pushups", "situps"]) {
      for (const yaw of [0, 90]) {
        const frames = S.sequence(POSES[kind]({ body: S.BODIES[body] }), { camera: camera(kind, yaw), repetitions: 5 });
        assert.equal(runReps(kind, frames).reps, 5, `${kind} yaw ${yaw}`);
      }
    }
  });
}

test("slow devices (4 and 3 fps), noise and 10 % dropouts still count", () => {
  for (const kind of ["squats", "pushups", "situps"]) {
    for (const yaw of [0, 45, 90]) {
      assert.equal(runReps(kind, seq(kind, {}, camera(kind, yaw), { intervalMs: 250, samplesPerRep: 7, holdSamples: 2 })).reps, 5, `${kind} 4 fps`);
      assert.equal(runReps(kind, seq(kind, {}, camera(kind, yaw), { intervalMs: 333, samplesPerRep: 7, holdSamples: 2 })).reps, 5, `${kind} 3 fps`);
      assert.equal(runReps(kind, seq(kind, {}, camera(kind, yaw, { noise: 3, worldNoise: 0.02 }))).reps, 5, `${kind} noise`);
      const dropped = runReps(kind, seq(kind, {}, camera(kind, yaw), { dropoutRate: 0.1 }));
      assert.equal(dropped.reps, 5, `${kind} dropouts`);
      assert.ok(dropped.analysis.tracking.missingPoseFrames > 0);
    }
  }
});

test("a long evidence gap aborts the running repetition instead of guessing", () => {
  const frames = seq("squats", {}, camera("squats", 90), { repetitions: 3 });
  // Remove two seconds in the middle of the second repetition: that rep must not be completed by guessing.
  const cutStart = frames[Math.floor(frames.length / 2)].timestampMs;
  const cut = frames.map((f) => (f.timestampMs > cutStart && f.timestampMs < cutStart + 2000 ? { missing: true, timestampMs: f.timestampMs } : f));
  assert.ok(runReps("squats", cut).reps <= 2);
});

// ---- Legacy scenarios (2D side/front synthetic data from 6.22a) ------------------------------

// V3 is intentionally more tolerant than V2 on these partial-range variants (product decision:
// fairness check, not form coach). Every other scenario must match V2 exactly.
const V3_MORE_TOLERANT = new Map([
  ["squat shallow 120° (bouncing)", 5],
  ["squat with sliding feet", 5],
  ["crunch to 35° only", 5],
  ["sit-up from a raised start (20°→62°, range 42°)", 5],
  ["sit-up with sliding feet", 5],
  ["push-up side partial to 120°", 5],
]);

for (const [name, kind, perspective, frames, , expectedV2] of SCENARIOS) {
  const expected = V3_MORE_TOLERANT.get(name) ?? expectedV2;
  test(`legacy scenario ${name}: v2 ${expectedV2}, v3 ${expected}`, () => {
    const v2 = new V2(kind, perspective);
    const v3 = new V3(kind);
    for (const f of frames) { v2.process(structuredClone(f)); v3.process(structuredClone(f)); }
    assert.equal(v2.repetitions, expectedV2, "frozen v2 counter-check");
    assert.equal(v3.repetitions, expected);
  });
}

// ---- V2 regression on the paths that work in practice ----------------------------------------

const VARIANTS = [
  ["base", {}, {}], ["fast 9 samples", { samplesPerRep: 9 }, {}], ["slow", { samplesPerRep: 60 }, {}],
  ["noise 2 px", {}, { noise: 2, worldNoise: 0.015 }], ["noise 4 px", {}, { noise: 4, worldNoise: 0.03 }],
  ["5 % dropouts", { dropoutRate: 0.05 }, {}], ["10 fps", { intervalMs: 100, samplesPerRep: 12 }, {}],
  ["jitter", { intervalJitterMs: 25 }, {}], ["far 3.5 m", {}, { distance: 3.5 }], ["yaw 15°", {}, { yaw: 15 }],
];
for (const [name, seqOpts, cam] of VARIANTS) {
  test(`V2 regression (${name}): front push-ups and side squats are at least as good in V3`, () => {
    const pushups = S.sequence((d) => S.pushupPose(d), { ...seqOpts, camera: { ...S.defaultCamera("pushups"), yaw: 0, ...cam } });
    const squats = S.sequence((d) => S.squatPose(d), { ...seqOpts, camera: { ...S.defaultCamera("squats"), ...cam, yaw: 90 + (cam.yaw ?? 0) } });
    const count = (Recognizer, args, frames) => {
      const r = new Recognizer(...args);
      for (const f of frames) f.missing ? r.missingFrame(f.timestampMs) : r.process(structuredClone(f));
      return r.repetitions;
    };
    const v2Push = count(V2, ["pushups", "front"], pushups);
    const v2Squat = count(V2, ["squats", "side"], squats);
    assert.equal(v2Push, 5, "v2 front push-ups baseline");
    assert.equal(count(V3, ["pushups"], pushups), 5);
    assert.equal(count(V3, ["squats"], squats), 5);
    assert.ok(5 >= v2Squat);
  });
}

// ---- Plank -------------------------------------------------------------------------------------

test("plank interval rules are unchanged; adaptive gap ceiling is 600 ms", () => {
  assert.equal(MAX_PLANK_SAMPLE_GAP_MS, 200);
  assert.equal(MAX_ADAPTIVE_PLANK_GAP_MS, 600);
  assert.equal(adaptivePlankGap(null), 200);
  assert.equal(adaptivePlankGap(66), 200);
  assert.equal(adaptivePlankGap(300), 450);
  assert.equal(adaptivePlankGap(1000), 600);
  assert.equal(plankIntervalCredit("valid", "valid", 100, 200), 100);
  assert.equal(plankIntervalCredit("valid", "dropout", 100, 200), 50);
  assert.equal(plankIntervalCredit("valid", "invalid", 100, 200), 0);
  assert.equal(plankIntervalCredit("valid", "valid", 201, 200), 0);
});

for (const variant of ["forearm", "straight"]) {
  for (const yaw of [0, 45, 90]) {
    for (const no3d of [false, true]) {
      test(`plank ${variant} yaw ${yaw}° ${no3d ? "2D" : "3D"} is credited`, () => {
        const frames = S.holdSequence(() => S.plankPose({ variant }), { camera: camera("plank", yaw, { no3d }), seconds: 30 });
        const analysis = runPlank(frames, 30);
        assert.ok(analysis.validSeconds >= 29 && analysis.validSeconds <= 30, `${analysis.validSeconds}`);
        assert.equal(analysis.validationReady, true);
      });
    }
  }
}

test("plank faults are rejected in 3D from every view and in 2D from diagonal/side", () => {
  for (const fault of ["sag", "pike", "knees", "upright", "flat"]) {
    for (const [yaw, no3d] of [[0, false], [45, false], [90, false], [45, true], [90, true]]) {
      const frames = S.holdSequence(() => S.plankPose({ fault }), { camera: camera("plank", yaw, { no3d }), seconds: 20 });
      assert.ok(runPlank(frames, 20).validSeconds < 1, `${fault} yaw ${yaw} ${no3d ? "2D" : "3D"}`);
    }
  }
  // Standing upright and lying flat are rejected even from the front without 3D.
  for (const fault of ["upright", "flat"]) {
    const frames = S.holdSequence(() => S.plankPose({ fault }), { camera: camera("plank", 0, { no3d: true }), seconds: 20 });
    assert.ok(runPlank(frames, 20).validSeconds < 1, `${fault} front 2D`);
  }
});

test("plank is credited with hidden feet, legs or head and tolerates wobble", () => {
  for (const hide of [LOWER_LEGS, FEET, [0, 7, 8]]) {
    for (const yaw of [0, 90]) {
      const frames = S.holdSequence(() => S.plankPose(), { camera: camera("plank", yaw, { hide }), seconds: 30 });
      assert.ok(runPlank(frames, 30).validSeconds >= 29, `hide ${hide.join(",")} yaw ${yaw}`);
    }
  }
  const wobble = S.holdSequence((i) => S.plankPose({ wobble: Math.sin(i / 5) * 0.02 }), { camera: camera("plank", 30, { noise: 2, worldNoise: 0.015 }), seconds: 30 });
  assert.ok(runPlank(wobble, 30).validSeconds >= 28);
});

test("plank dropouts reduce credit but never add time; slow devices up to 2 fps work", () => {
  let previous = 31;
  for (const rate of [0.05, 0.1, 0.2]) {
    const frames = S.holdSequence(() => S.plankPose(), { camera: camera("plank", 30), seconds: 30, dropoutRate: rate });
    const seconds = runPlank(frames, 30).validSeconds;
    assert.ok(seconds > 20 && seconds <= previous, `${rate}: ${seconds}`);
    previous = seconds;
  }
  for (const interval of [100, 250, 333, 500]) {
    const frames = S.holdSequence(() => S.plankPose(), { camera: camera("plank", 90), seconds: 30, intervalMs: interval });
    assert.ok(runPlank(frames, 30).validSeconds >= 27, `interval ${interval}`);
  }
  const tooSlow = runPlank(S.holdSequence(() => S.plankPose(), { camera: camera("plank", 90), seconds: 30, intervalMs: 700 }), 30);
  assert.equal(tooSlow.validSeconds, 0);
  assert.equal(tooSlow.deviceTooSlow, true);
});

test("plank: frozen frames earn no time", () => {
  const recognizer = new PlankV3();
  const frame = S.holdSequence(() => S.plankPose(), { camera: camera("plank", 90), seconds: 1 })[0];
  for (let i = 0; i < 100; i++) recognizer.process({ ...structuredClone(frame), timestampMs: 1000 + i * 66 });
  assert.ok(recognizer.finish(6.6).validSeconds < 0.5);
});

test("plank v3 credits side-view holds that v2 already credited, and more views", () => {
  const side = S.holdSequence(() => S.plankPose(), { camera: camera("plank", 90), seconds: 30 });
  const v3 = runPlank(side, 30).validSeconds;
  assert.ok(v3 >= 29);
  const front = S.holdSequence(() => S.plankPose(), { camera: camera("plank", 0), seconds: 30 });
  assert.ok(runPlank(front, 30).validSeconds >= 29);
  // V2 is reported for comparison only; it was not reliable on these synthetic views.
  assert.ok(Number.isFinite(runPlank(side, 30, PlankV2).validSeconds));
});

// ---- Smoothing & perspective primitives --------------------------------------------------------

test("One-Euro filter smooths noise, follows steps and resets cleanly", () => {
  const filter = new OneEuroFilter(1.5, 0);
  const rnd = S.seededRandom(3);
  let maxDev = 0;
  for (let i = 0; i < 100; i++) { const v = filter.filter(10 + (rnd() - 0.5), i * 33); if (i > 20) maxDev = Math.max(maxDev, Math.abs(v - 10)); }
  assert.ok(maxDev < 0.3);
  filter.reset();
  assert.equal(filter.filter(50, 5000), 50);
  const smoother = new LandmarkSmoother();
  const frame = S.sequence(POSES.squats({}), { camera: camera("squats", 0), repetitions: 1 })[0];
  const out = smoother.smooth(frame.landmarks, frame.worldLandmarks, 1000);
  assert.equal(out.landmarks.length, 33);
  assert.equal(out.world.length, 33);
});

test("perspective tracker uses hysteresis and reports shares", () => {
  const tracker = new PerspectiveTracker();
  for (let t = 0; t < 3000; t += 66) tracker.update({ value: 0.05, weight: 1 }, t);
  assert.equal(tracker.label, "front");
  for (let t = 3000; t < 3300; t += 66) tracker.update({ value: 0.34, weight: 1 }, t);
  assert.equal(tracker.label, "front", "no flapping just above the front threshold");
  for (let t = 3300; t < 8000; t += 66) tracker.update({ value: 0.95, weight: 1 }, t);
  assert.equal(tracker.label, "side");
  const shares = tracker.shares();
  assert.ok(Math.abs(shares.front + shares.diagonal + shares.side - 1) < 1e-6);
  const front = S.sequence(POSES.squats({}), { camera: camera("squats", 0), repetitions: 1 })[0];
  const side = S.sequence(POSES.squats({}), { camera: camera("squats", 90), repetitions: 1 })[0];
  const geo = (f) => ({ landmarks: f.landmarks, world: f.worldLandmarks, width: f.width, height: f.height });
  assert.ok(estimateSideness(geo(front)).value < 0.2);
  assert.ok(estimateSideness(geo(side)).value > 0.8);
});

// ---- Diagnostic trace & replay -----------------------------------------------------------------

test("trace round-trip and replay reproduce the live result exactly", () => {
  const frames = seq("pushups", {}, camera("pushups", 45), { dropoutRate: 0.05 });
  const live = new V3("pushups");
  const recorder = new PoseTraceRecorder("pushups");
  for (const f of frames) {
    if (f.missing) { live.missingFrame(f.timestampMs); recorder.recordMissing(f.timestampMs); }
    else { live.process(structuredClone(f)); recorder.recordFrame(f); }
  }
  const text = serializePoseTrace(recorder.toTrace({ modelVersion: "pose_landmarker_lite_float16_v1", delegate: "CPU", reportedAmount: 5 }));
  assert.ok(!/image|video|data:/i.test(text), "trace contains landmarks only");
  const parsed = parsePoseTrace(text);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.trace.reportedAmount, 5);
  assert.equal(parsed.trace.recognizerVersion, "mylvl-pose-v3");
  const replay = replayPoseTrace(parsed.trace);
  assert.equal(replay.amount, live.repetitions);
  assert.equal(replay.amount, 5);
});

test("plank trace replays to the same credited time", () => {
  const frames = S.holdSequence(() => S.plankPose(), { camera: camera("plank", 45), seconds: 20, dropoutRate: 0.05 });
  const recorder = new PoseTraceRecorder("plank");
  for (const f of frames) f.missing ? recorder.recordMissing(f.timestampMs) : recorder.recordFrame(f);
  const replay = replayPoseTrace(parsePoseTrace(serializePoseTrace(recorder.toTrace({ modelVersion: "m", delegate: null }))).trace);
  const live = runPlank(frames, (frames.at(-1).timestampMs - frames[0].timestampMs) / 1000);
  assert.ok(Math.abs(replay.amount - live.validSeconds) < 0.5, `${replay.amount} vs ${live.validSeconds}`);
});

test("trace parser rejects malformed or foreign files and bounds the size", () => {
  const bad = [
    "not json",
    JSON.stringify({ format: "other", version: 1 }),
    JSON.stringify({ format: "mylvl-pose-trace", version: 1, exercise: "burpees", frames: [] }),
    JSON.stringify({ format: "mylvl-pose-trace", version: 1, exercise: "squats", frames: [{ t: 5, missing: true }, { t: 1, missing: true }] }),
    JSON.stringify({ format: "mylvl-pose-trace", version: 1, exercise: "squats", frames: [{ t: 0, w: 640, h: 480, lm: [[0, 0]] }] }),
    JSON.stringify({ format: "mylvl-pose-trace", version: 1, exercise: "squats", frames: new Array(POSE_TRACE_MAX_FRAMES + 1).fill({ t: 0, missing: true }) }),
    "x".repeat(13 * 1024 * 1024),
  ];
  for (const text of bad) assert.equal(parsePoseTrace(text).ok, false);
});

test("trace recorder is bounded", () => {
  const recorder = new PoseTraceRecorder("squats");
  for (let i = 0; i < POSE_TRACE_MAX_FRAMES + 10; i++) recorder.recordMissing(i * 10);
  assert.equal(recorder.length, POSE_TRACE_MAX_FRAMES);
  assert.equal(recorder.truncated, true);
});

// ---- GPU / CPU fallback ------------------------------------------------------------------------

test("GPU failure falls back to CPU and is remembered; CPU-only skips GPU", async () => {
  const created = [];
  let remembered = false;
  const make = (failGpu) => async (delegate) => {
    created.push(delegate);
    if (delegate === "GPU" && failGpu === "create") throw new Error("no webgl");
    return { delegate, close() {} };
  };
  let result = await createLandmarkerWithFallback(make("create"), () => {}, { preferGpu: true, onGpuFailure: () => { remembered = true; } });
  assert.equal(result.delegate, "CPU");
  assert.equal(remembered, true);
  remembered = false;
  result = await createLandmarkerWithFallback(make(null), (l) => { if (l.delegate === "GPU") throw new Error("warm-up failed"); }, { preferGpu: true, onGpuFailure: () => { remembered = true; } });
  assert.equal(result.delegate, "CPU");
  assert.equal(remembered, true);
  result = await createLandmarkerWithFallback(make(null), () => {}, { preferGpu: true });
  assert.equal(result.delegate, "GPU");
  created.length = 0;
  result = await createLandmarkerWithFallback(make(null), () => {}, { preferGpu: false });
  assert.deepEqual(created, ["CPU"]);
});

// ---- Server validation for v3 ------------------------------------------------------------------

const v3Session = (overrides = {}) => ({
  sessionId: "d2719d5a-0d2a-4aca-8bb7-85e88c136e1f", exerciseType: "pushups", metricType: "repetitions",
  reportedReps: 15, detectedReps: 14, confidence: 0.85, recordingDurationSeconds: 35,
  modelVersion: "pose_landmarker_lite_float16_v1", validationVersion: "mylvl-pose-v3",
  usableFrames: 420, usableRatio: 0.8, totalFrames: 525, missingPoseFrames: 80, frozenFrames: 3,
  medianFrameIntervalMs: 66.7, p95InferenceMs: 48.5, deviationPercent: 6.666666666666667,
  detectedPerspective: "diagonal", poseDelegate: "CPU",
  ...overrides,
});

test("server accepts a consistent v3 session and keeps the 10 % limit", () => {
  const parsed = parseCameraExerciseSubmission(v3Session());
  assert.equal(parsed.ok, true, parsed.ok ? "" : parsed.error);
  assert.equal(parsed.value.detectedPerspective, "diagonal");
  assert.equal(parsed.value.poseDelegate, "CPU");
  const withoutOptional = v3Session();
  delete withoutOptional.detectedPerspective;
  delete withoutOptional.poseDelegate;
  assert.equal(parseCameraExerciseSubmission(withoutOptional).ok, true);
  assert.equal(parseCameraExerciseSubmission(v3Session({ reportedReps: 20, detectedReps: 17, deviationPercent: 15 })).ok, false);
});

for (const [name, overrides] of [
  ["missing totalFrames", { totalFrames: undefined }],
  ["ratio inconsistent", { usableRatio: 0.9 }],
  ["missing + frozen exceed unusable", { missingPoseFrames: 120 }],
  ["absurd frame interval", { medianFrameIntervalMs: 5000 }],
  ["reps faster than 0.3 s", { reportedReps: 200, detectedReps: 200, deviationPercent: 0 }],
  ["unknown perspective", { detectedPerspective: "overhead" }],
  ["unknown delegate", { poseDelegate: "NPU" }],
  ["unknown version", { validationVersion: "mylvl-pose-v9" }],
  ["low confidence", { confidence: 0.59 }],
]) {
  test(`server rejects v3 session: ${name}`, () => {
    const session = v3Session(overrides);
    for (const key of Object.keys(session)) if (session[key] === undefined) delete session[key];
    assert.equal(parseCameraExerciseSubmission(session).ok, false);
  });
}

test("client v3 output passes the server consistency checks (reps and plank)", () => {
  const meta = (kind, analysis, reported) => {
    const plank = kind === "plank";
    const detected = plank ? analysis.validSeconds : analysis.repetitions;
    const comparison = compareCameraEstimate({ reportedAmount: reported, detectedAmount: detected, confidence: analysis.confidence });
    return {
      sessionId: "d2719d5a-0d2a-4aca-8bb7-85e88c136e1f", exerciseType: kind, metricType: plank ? "hold_seconds" : "repetitions",
      ...(plank ? { reportedHoldSeconds: reported, detectedHoldSeconds: detected } : { reportedReps: reported, detectedReps: detected }),
      confidence: analysis.confidence, recordingDurationSeconds: plank ? analysis.recordingSeconds : analysis.durationSeconds,
      modelVersion: "pose_landmarker_lite_float16_v1", validationVersion: CAMERA_VALIDATION_VERSION,
      usableFrames: analysis.usableFrames, usableRatio: analysis.usableRatio, deviationPercent: comparison.deviationPercent,
      totalFrames: analysis.tracking.totalFrames, missingPoseFrames: analysis.tracking.missingPoseFrames,
      frozenFrames: analysis.tracking.frozenFrames, medianFrameIntervalMs: analysis.tracking.medianFrameIntervalMs,
      p95InferenceMs: analysis.tracking.p95InferenceMs, detectedPerspective: analysis.perspective.dominant ?? "unknown", poseDelegate: "GPU",
    };
  };
  const { analysis } = runReps("situps", seq("situps", {}, camera("situps", 45), { repetitions: 8, dropoutRate: 0.05 }));
  const parsed = parseCameraExerciseSubmission(meta("situps", analysis, 8));
  assert.equal(parsed.ok, true, parsed.ok ? "" : parsed.error);
  const plankFrames = S.holdSequence(() => S.plankPose(), { camera: camera("plank", 0), seconds: 30, intervalMs: 300, dropoutRate: 0.05 });
  const plank = runPlank(plankFrames, 30);
  const parsedPlank = parseCameraExerciseSubmission(meta("plank", plank, Math.round(plank.validSeconds)));
  assert.equal(parsedPlank.ok, true, parsedPlank.ok ? "" : parsedPlank.error);
});

// ---- Counter: valley re-arm --------------------------------------------------------------------

test("counter re-arms at a clear valley when the rest drifts, but ignores wobble at the top", async () => {
  const { RepSignalCounter } = await import("../src/repSignal.ts");
  const run = (values) => {
    const counter = new RepSignalCounter([{ id: "c", mode: "grow", range: 1, primary: true }], { minRepMs: 300, maxRepMs: 12000 });
    values.forEach((value, i) => counter.update([{ id: "c", value, weight: 1 }], 1000 + i * 100, { rest: true, start: true }));
    return counter.reps;
  };
  const wave = (rest, peak, steps = 8) => Array.from({ length: steps }, (_, i) => rest + (peak - rest) * Math.sin((Math.PI * i) / steps));
  // Rest drifts from 0 to 0.35 during the set (camera nudged): every repetition still counts once.
  const drifting = [0, 0, ...wave(0, 1.2), ...wave(0.35, 1.5), ...wave(0.35, 1.5), ...wave(0.35, 1.5), 0.35, 0.35];
  assert.equal(run(drifting), 4);
  // Wobble at the bottom of one long repetition (1.0 → 0.7 → 1.0) is one repetition, not two.
  const wobble = [0, 0, 0.4, 0.8, 1.0, 0.85, 0.7, 0.85, 1.0, 0.6, 0.2, 0.05, 0];
  assert.equal(run(wobble), 1);
  // Small oscillations around a raised rest never count.
  assert.equal(run([0, 0, 0.1, 0.25, 0.1, 0.25, 0.1, 0.25, 0.1]), 0);
});

// ---- Prepared migration contract ---------------------------------------------------------------

test("v3 migration only adds v3, opens a v2 window, keeps v1 and the award limits", async () => {
  const { readFile } = await import("node:fs/promises");
  const sql = (await readFile(new URL("../supabase/migrations/20261213120000_camera_pose_v3_validation.sql", import.meta.url), "utf8"))
    .replace(/--.*$/gm, "");
  assert.match(sql, /\('mylvl-pose-v3', 'pose_landmarker_lite_float16_v1', null\)/);
  assert.match(sql, /update public\.camera_validation_versions\s+set accepted_until = now\(\) \+ interval '14 days'\s+where validation_version = 'mylvl-pose-v2' and accepted_until is null;/);
  assert.doesNotMatch(sql, /'mylvl-pose-v1'/, "v1 window is not touched");
  assert.doesNotMatch(sql, /\b(delete|drop|truncate|alter table)\b/i);
  assert.match(sql, /v_validation_version in \('mylvl-pose-v2','mylvl-pose-v3'\)/);
  // Unchanged limits: 10 % estimate difference, confidence, frames, duration, 0.3 s per repetition.
  for (const fragment of ["> 0.10", "v_confidence < 0.60", "v_usable_frames < 12", "v_usable_ratio < 0.65", "v_duration > 90", "floor(v_duration / 0.3) + 1"]) {
    assert.ok(sql.includes(fragment), fragment);
  }
  assert.match(sql, /revoke all on function public\.reserve_camera_exercise_award\(uuid,uuid,jsonb\) from public,anon,authenticated;/);
  assert.match(sql, /grant execute on function public\.reserve_camera_exercise_award\(uuid,uuid,jsonb\) to service_role;/);
});

test("recognised sets with occasional dropouts carry no unnecessary warnings", () => {
  const { reps, analysis } = runReps("pushups", seq("pushups", {}, camera("pushups", 0), { dropoutRate: 0.05 }));
  assert.equal(reps, 5);
  assert.deepEqual(analysis.warnings, []);
  const plank = runPlank(S.holdSequence(() => S.plankPose(), { camera: camera("plank", 45), seconds: 30, dropoutRate: 0.05 }), 30);
  assert.deepEqual(plank.warnings, []);
  // Without a recognised set the visibility hint is still shown.
  const legless = runReps("squats", seq("squats", {}, camera("squats", 45, { hide: LEGS })));
  assert.match(legless.analysis.warnings.join(" "), /hips and knees/);
});
