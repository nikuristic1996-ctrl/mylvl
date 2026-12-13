// Prints the V2-vs-V3 comparison on identical synthetic data as Markdown tables.
// Usage: node --experimental-strip-types tests/tools/compare-pose-v2-v3.mjs
// Synthetic geometry only — the numbers describe rule behaviour, not real-world accuracy. For a
// real comparison, record landmark files in the app's diagnostic mode and run
// tests/tools/replay-pose-trace.mjs --compare on them.
import * as S from "../fixtures/syntheticPose3d.mjs";
import { SCENARIOS, classifyLegacyScenario } from "../fixtures/cameraScenarios.mjs";
import { ExerciseRepRecognizer as V3 } from "../../src/features/camera/poseRecognition.ts";
import { PlankHoldRecognizer as PlankV3 } from "../../src/features/camera/plankRecognition.ts";
import { ExerciseRepRecognizer as V2, SUPPORTED_PERSPECTIVES as V2_VIEWS } from "../legacy/poseRecognitionV2.ts";
import { PlankHoldRecognizer as PlankV2 } from "../legacy/plankRecognitionV2.ts";

const reps = (recognizer, frames) => {
  for (const f of frames) f.missing ? recognizer.missingFrame(f.timestampMs) : recognizer.process(structuredClone(f));
  return recognizer.repetitions;
};
const hold = (recognizer, frames, seconds) => {
  for (const f of frames) f.missing ? recognizer.missingFrame(f.timestampMs) : recognizer.process(structuredClone(f));
  return recognizer.finish(seconds).validSeconds.toFixed(1);
};
const V2_VIEW = (yaw) => (Math.abs(yaw) >= 60 ? "side" : yaw === 0 ? "front" : "diagonal-front");
// "*" marks a view the V2 app did not offer for that exercise (V2 ran it anyway on the same data).
const mark = (kind, view) => (V2_VIEWS[kind].includes(view) ? view : `${view}*`);
const pose = { squats: (o) => (d) => S.squatPose(d, o), pushups: (o) => (d) => S.pushupPose(d, o), situps: (o) => (d) => S.situpPose(d, o) };

console.log("Synthetic data only: rule behaviour, not real-world accuracy. * = view not offered by the V2 app.\n");
console.log("## 1. Views (5 performed repetitions; V2 with the matching manual view, V3 automatic)\n");
console.log("| Exercise | Yaw | Landmarks | V2 view | V2 | V3 | V3 detected view |\n|---|---:|---|---|---:|---:|---|");
for (const kind of ["pushups", "squats", "situps"]) {
  for (const yaw of [0, 30, 45, 60, 90]) {
    for (const no3d of [false, true]) {
      const frames = S.sequence(pose[kind]({}), { camera: { ...S.defaultCamera(kind), yaw, no3d }, repetitions: 5 });
      const view = V2_VIEW(yaw);
      let v2 = "n/a";
      try { v2 = reps(new V2(kind, view), frames); } catch { v2 = "unsupported"; }
      const v3 = new V3(kind);
      const count = reps(v3, frames);
      console.log(`| ${kind} | ${yaw}° | ${no3d ? "2D" : "2D+3D"} | ${mark(kind, view)} | ${v2} | ${count} | ${v3.finish(10).perspective.dominant ?? "–"} |`);
    }
  }
}

console.log("\n## 2. Tolerances and distractors (yaw 45°, 2D+3D)\n");
console.log("| Case | Exercise | Performed | V2 (diagonal-front*) | V3 |\n|---|---|---:|---:|---:|");
const cases = [
  ["squat to 105°", "squats", 5, pose.squats({ kneeMin: 105 })],
  ["squat to 120°", "squats", 5, pose.squats({ kneeMin: 120 })],
  ["crunch to 30°", "situps", 5, pose.situps({ to: 30 })],
  ["crunch to 22°", "situps", 5, pose.situps({ to: 22 })],
  ["push-up to 130° (shallow)", "pushups", 5, pose.pushups({ elbowMin: 130 })],
  ["standing curls", "pushups", 0, (d) => S.standingCurlPose(d), "squats"],
  ["standing forward bends", "situps", 0, (d) => S.standingBendPose(d), "squats"],
  ["head nodding", "pushups", 0, pose.pushups({ nod: true })],
  ["locked-arm shoulder shift", "pushups", 0, pose.pushups({ locked: true })],
  ["squat bob to 155°", "squats", 0, pose.squats({ kneeMin: 155 })],
];
for (const [name, kind, performed, make, cameraKind] of cases) {
  const frames = S.sequence(make, { camera: { ...S.defaultCamera(cameraKind ?? kind), yaw: 45 }, repetitions: 5 });
  let v2 = "unsupported";
  try { v2 = reps(new V2(kind, "diagonal-front"), frames); } catch { /* view not supported in V2 */ }
  console.log(`| ${name} | ${kind} | ${performed} | ${v2} | ${reps(new V3(kind), frames)} |`);
}

console.log("\n## 3. Plank (30 s hold; the V2 app offered only the side view and forearm planks)\n");
console.log("| Variant | Yaw | Landmarks | V2 s | V3 s |\n|---|---:|---|---:|---:|");
for (const variant of ["forearm", "straight"]) {
  for (const yaw of [0, 45, 90]) {
    for (const no3d of [false, true]) {
      const frames = S.holdSequence(() => S.plankPose({ variant }), { camera: { ...S.defaultCamera("plank"), yaw, no3d }, seconds: 30 });
      console.log(`| ${variant} | ${yaw}° | ${no3d ? "2D" : "2D+3D"} | ${hold(new PlankV2(), frames, 30)} | ${hold(new PlankV3(), frames, 30)} |`);
    }
  }
}

console.log("\n## 4. Legacy 6.22a scenarios (2D synthetic, V2 with its manual view)\n");
console.log("| Scenario | V2 | V3 | Classification |\n|---|---:|---:|---|");
const categories = new Map();
for (const [name, kind, perspective, frames, , expectedV2] of SCENARIOS) {
  const v2 = reps(new V2(kind, perspective), frames), v3 = reps(new V3(kind), frames);
  const category = classifyLegacyScenario(name, expectedV2, v2, v3);
  categories.set(category, (categories.get(category) ?? 0) + 1);
  console.log(`| ${name} | ${v2} | ${v3} | ${category} |`);
}
console.log(`\nSummary: ${[...categories].map(([category, count]) => `${count} ${category}`).join(", ")}.`);

console.log("\n## 5. Plank sampling and faults (side view, forearm; V3 = sample-based estimate, ±150 ms per checked frame)\n");
console.log("| Case | Interval | V2 s | V3 s | Allowed at most |\n|---|---:|---:|---:|---:|");
const side = { ...S.defaultCamera("plank"), yaw: 90 };
for (const intervalMs of [66, 200, 333, 500, 600, 700]) {
  const frames = S.holdSequence(() => S.plankPose(), { camera: side, seconds: 30, intervalMs });
  console.log(`| clean 30 s hold | ${intervalMs} ms | ${hold(new PlankV2(), frames, 30)} | ${hold(new PlankV3(), frames, 30)} | 30.0 |`);
}
for (const dropoutRate of [0.1, 0.4]) {
  const frames = S.holdSequence(() => S.plankPose(), { camera: side, seconds: 30, dropoutRate });
  console.log(`| ${dropoutRate * 100} % dropouts | 66 ms | ${hold(new PlankV2(), frames, 30)} | ${hold(new PlankV3(), frames, 30)} | 30.0 |`);
}
for (const intervalMs of [66, 500]) for (const fault of ["sag", "knees", "pike"]) {
  const frames = S.holdSequence((i) => S.plankPose(i * intervalMs > 10000 && i * intervalMs < 12000 ? { fault, pikeLift: 0.45 } : {}), { camera: side, seconds: 21, intervalMs });
  console.log(`| 2 s ${fault} inside a 21 s hold | ${intervalMs} ms | ${hold(new PlankV2(), frames, 21)} | ${hold(new PlankV3(), frames, 21)} | 19.3 |`);
}

console.log("\n## 6. Hidden key joints (V3 only; 5 performed, 0 = false movement; each cell 2D+3D / 2D)\n");
console.log("| Case | 0° | 45° | 90° |\n|---|---|---|---|");
const KNEES = [25, 26], ELBOWS = [13, 14];
const hidden = [
  ["squat, knees hidden", "squats", pose.squats({}), KNEES],
  ["stepping towards/away, knees hidden (false)", "squats", () => S.squatPose(0), KNEES, true],
  ["stepping towards/away, knees visible (false)", "squats", () => S.squatPose(0), [], true],
  ["squat bob to 155°, knees hidden (false)", "squats", pose.squats({ kneeMin: 155 }), KNEES],
  ["push-up, elbows hidden", "pushups", pose.pushups({}), ELBOWS],
  ["locked-arm shift, elbows hidden (false)", "pushups", pose.pushups({ locked: true }), ELBOWS],
  ["head nodding, elbows hidden (false)", "pushups", pose.pushups({ nod: true }), ELBOWS],
  ["hands lifted, straight arms, elbows hidden (false)", "pushups", pose.pushups({ liftHands: true }), ELBOWS],
  ["rocking towards the camera, straight arms, elbows hidden (false)", "pushups", pose.pushups({ rock: -0.8 }), ELBOWS],
  ["shoulder drift onto the hands, straight elbows visible (false)", "pushups", pose.pushups({ verticalShift: true }), []],
];
for (const [name, kind, make, hide, stepping] of hidden) {
  const cells = [0, 45, 90].map((yaw) => [false, true].map((no3d) => {
    const cameraAt = (i) => ({ ...S.defaultCamera(kind), yaw, no3d, hide, ...(stepping ? { distance: 2.6 + Math.abs(Math.sin(i * Math.PI / 24)) } : {}) });
    return reps(new V3(kind), S.sequence(make, { camera: cameraAt, repetitions: 5 }));
  }).join(" / "));
  console.log(`| ${name} | ${cells.join(" | ")} |`);
}
