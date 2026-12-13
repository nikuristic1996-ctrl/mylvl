// Replays landmark files exported from the app's diagnostic mode (local files only; nothing is
// uploaded). Prints the V3 result and, with --compare, the frozen V2 result on the same frames.
// Usage:
//   node --experimental-strip-types tests/tools/replay-pose-trace.mjs [--compare] file.json [...]
// Landmark files are personal data: keep them on your device and never commit them.
import { readFile } from "node:fs/promises";
import { parsePoseTrace, replayPoseTrace, traceFrameToPoseFrame } from "../../src/features/camera/poseTrace.ts";
import { ExerciseRepRecognizer as V2, SUPPORTED_PERSPECTIVES as V2_VIEWS } from "../legacy/poseRecognitionV2.ts";
import { PlankHoldRecognizer as PlankV2 } from "../legacy/plankRecognitionV2.ts";

const args = process.argv.slice(2);
const compare = args.includes("--compare");
const files = args.filter((arg) => arg !== "--compare");
if (!files.length) {
  console.error("Usage: replay-pose-trace.mjs [--compare] file.json [...]");
  process.exit(2);
}

function replayV2(trace, view) {
  const seconds = Math.max(0, ((trace.frames.at(-1)?.t ?? 0) - (trace.frames[0]?.t ?? 0)) / 1000);
  const recognizer = trace.exercise === "plank" ? new PlankV2() : new V2(trace.exercise, view);
  for (const frame of trace.frames) {
    const pose = traceFrameToPoseFrame(frame);
    if (pose) recognizer.process({ ...pose, worldLandmarks: undefined });
    else if ("missing" in frame) recognizer.missingFrame(frame.t + 1000);
    else recognizer.missingFrame();
  }
  const analysis = recognizer.finish(seconds);
  return trace.exercise === "plank" ? Number(analysis.validSeconds.toFixed(1)) : analysis.repetitions;
}

console.log("| File | Exercise | Frames | Reported | V3 | V3 view (front/diag/side %) | 3D % | Delegate |" + (compare ? " V2 per manual view |" : ""));
console.log("|---|---|---:|---:|---:|---|---:|---|" + (compare ? "---|" : ""));
let failed = false;
for (const file of files) {
  const parsed = parsePoseTrace(await readFile(file, "utf8"));
  if (!parsed.ok) { console.log(`| ${file} | error: ${parsed.error} |`); failed = true; continue; }
  const { trace } = parsed;
  const result = replayPoseTrace(trace);
  const shares = result.analysis.perspective.shares;
  const pct = (v) => Math.round(v * 100);
  const amount = result.exercise === "plank" ? result.amount.toFixed(1) : result.amount;
  let row = `| ${file.split("/").at(-1)} | ${trace.exercise} | ${trace.frames.length} | ${trace.reportedAmount ?? "–"} | ${amount} | `
    + `${result.analysis.perspective.dominant ?? "–"} (${pct(shares.front)}/${pct(shares.diagonal)}/${pct(shares.side)}) | `
    + `${pct(result.analysis.worldLandmarkRatio)} | ${trace.delegate ?? "–"} |`;
  if (compare) {
    const views = V2_VIEWS[trace.exercise] ?? ["side"];
    row += ` ${views.map((view) => `${view}: ${replayV2(trace, view)}`).join(", ")} |`;
  }
  console.log(row);
  for (const warning of result.analysis.warnings) console.log(`|  | ↳ ${warning} |`);
}
process.exit(failed ? 1 : 0);
