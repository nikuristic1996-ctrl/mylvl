// Phase 8.4c: a local stand-in for the MediaPipe CDN module that replays synthetic side-view squats
// (tests/fixtures/syntheticPose.mjs). Geometry only, no recording, nothing leaves the machine. Until the page
// sets `window.__posePlay = 0` the person stands still; afterwards one synthetic frame is returned per analysed
// camera image, so a known number of repetitions is played back. The recognizer itself is the real one.
import { repeatCycles, squatFrame } from "../../fixtures/syntheticPose.mjs";

export const VISION_PATTERN = /^https:\/\/cdn\.jsdelivr\.net\/npm\/@mediapipe\/tasks-vision@[^/]+\/vision_bundle\.mjs/;

export function fakeSquatVision(repetitions = 5) {
  const frames = repeatCycles((knee, time) => squatFrame(knee, time), { from: 175, to: 85, samplesPerCycle: 24, repetitions, holdSamples: 6 })
    .map((frame) => frame.landmarks.map(({ x, y, visibility }) => ({ x: Number(x.toFixed(5)), y: Number(y.toFixed(5)), z: 0, visibility })));
  const standing = frames[0];
  return `
const frames = ${JSON.stringify(frames)};
const standing = ${JSON.stringify(standing)};
let tick = 0;
const jitter = (points) => { tick += 1; const offset = ((tick * 7919) % 13 - 6) * 0.00004; return points.map((p) => ({ ...p, x: p.x + offset, y: p.y - offset })); };
export const FilesetResolver = { forVisionTasks: async () => ({}) };
export const PoseLandmarker = { createFromOptions: async () => ({
  detectForVideo: () => {
    if (typeof window.__posePlay !== "number") return { landmarks: [jitter(standing)], worldLandmarks: [] };
    const index = Math.min(window.__posePlay, frames.length - 1);
    window.__posePlay += 1;
    return { landmarks: [jitter(frames[index])], worldLandmarks: [] };
  },
  close() {},
}) };`;
}

/** Number of analysed images needed to play every synthetic frame once (plus a safety margin). */
export function fakeSquatFrameCount(repetitions = 5) {
  return 6 + repetitions * (24 + 6);
}
