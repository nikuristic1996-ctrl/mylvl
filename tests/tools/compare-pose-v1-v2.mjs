// Prints the v1-vs-v2 comparison on identical synthetic data as a Markdown table.
// Usage: node --experimental-strip-types tests/tools/compare-pose-v1-v2.mjs
// Synthetic geometry only — the numbers describe rule behaviour, not real-world accuracy.
import * as G from "../fixtures/syntheticPose.mjs";
import { SCENARIOS } from "../fixtures/cameraScenarios.mjs";
import { ExerciseRepRecognizer as V2 } from "../legacy/poseRecognitionV2.ts";
import { ExerciseRepRecognizer as V1 } from "../legacy/poseRecognitionV1.ts";
import { PlankHoldRecognizer as PlankV2 } from "../legacy/plankRecognitionV2.ts";
import { PlankHoldRecognizer as PlankV1 } from "../legacy/plankRecognitionV1.ts";

console.log("| Scenario | Exercise | View | v1 reps | v2 reps |\n|---|---|---|---:|---:|");
for (const [name, kind, perspective, frames] of SCENARIOS) {
  const v1 = new V1(kind, perspective), v2 = new V2(kind, perspective);
  for (const f of frames) { v1.process(structuredClone(f)); v2.process(structuredClone(f)); }
  console.log(`| ${name} | ${kind} | ${perspective} | ${v1.repetitions} | ${v2.repetitions} |`);
}

console.log("\n| Plank 30 s, sample interval | v1 credited | v2 credited | v2 device too slow |\n|---|---:|---:|---|");
for (const dt of [66, 100, 200, 250, 300, 333, 400, 420, 500]) {
  const v1 = new PlankV1(), v2 = new PlankV2();
  for (let t = 1000; t <= 31000; t += dt) { v1.process(G.plankFrame(t)); v2.process(G.plankFrame(t)); }
  console.log(`| ${dt} ms | ${v1.validSeconds.toFixed(1)} s | ${v2.validSeconds.toFixed(1)} s | ${v2.finish(30).deviceTooSlow} |`);
}

console.log("\n| Plank 30 s @66 ms, disturbance | v1 credited | v2 credited |\n|---|---:|---:|");
for (const [label, rate, kind] of [["2 % dropouts", 0.02, "drop"], ["5 % dropouts", 0.05, "drop"], ["10 % dropouts", 0.10, "drop"], ["2 % sagging frames", 0.02, "sag"], ["5 % sagging frames", 0.05, "sag"], ["10 % sagging frames", 0.10, "sag"]]) {
  const rnd = G.seededRandom(7);
  const v1 = new PlankV1(), v2 = new PlankV2();
  for (let t = 1000; t <= 31000; t += 66) {
    const hit = rnd() < rate;
    if (hit && kind === "drop") { v1.missingFrame(); v2.missingFrame(t); continue; }
    const f = hit ? G.plankFrame(t, { fault: "sag" }) : G.plankFrame(t);
    v1.process(structuredClone(f)); v2.process(f);
  }
  console.log(`| ${label} | ${v1.validSeconds.toFixed(2)} s | ${v2.validSeconds.toFixed(2)} s |`);
}
