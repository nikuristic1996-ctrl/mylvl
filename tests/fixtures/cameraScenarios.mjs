// Shared synthetic v1-vs-v2 comparison scenarios (Phase 6.22a). Synthetic geometry only:
// the counts document rule behaviour, never real-world accuracy.
import * as G from "./syntheticPose.mjs";

const R = (make, options) => G.repeatCycles(make, options);

// [name, kind, perspective, frames, expected v1, expected v2]
// Expected v1 values are the measured behaviour of the frozen v1 code on identical input.
export const SCENARIOS = [
  // Squats: valid reps across proportions, speeds and facing directions.
  ["squat side full depth", "squats", "side", R((k, t) => G.squatFrame(k, t), { from: 175, to: 85, samplesPerCycle: 24, repetitions: 5 }), 5, 5],
  ["squat side to 97°", "squats", "side", R((k, t) => G.squatFrame(k, t), { from: 175, to: 97, samplesPerCycle: 24, repetitions: 5 }), 5, 5],
  ["squat long femur", "squats", "side", R((k, t) => G.squatFrame(k, t, { thigh: 115, shin: 85, torso: 105 }), { from: 175, to: 85, samplesPerCycle: 24, repetitions: 5 }), 5, 5],
  ["squat small person facing left", "squats", "side", R((k, t) => G.squatFrame(k, t, { scale: 0.6, facing: -1, x: 400 }), { from: 175, to: 85, samplesPerCycle: 24, repetitions: 5 }), 5, 5],
  ["squat fast (~1 s per rep)", "squats", "side", R((k, t) => G.squatFrame(k, t), { from: 175, to: 85, samplesPerCycle: 16, repetitions: 5 }), 5, 5],
  ["squat slow (6 s per rep)", "squats", "side", R((k, t) => G.squatFrame(k, t), { from: 175, to: 85, samplesPerCycle: 90, repetitions: 3 }), 3, 3],
  // Squats: incomplete or invalid.
  ["squat shallow 120° (bouncing)", "squats", "side", R((k, t) => G.squatFrame(k, t), { from: 175, to: 120, samplesPerCycle: 18, repetitions: 5 }), 0, 0],
  ["standing still with knee tracking glitch (no hip descent)", "squats", "side", R((k, t) => G.squatKneeGlitchFrame(k, t), { from: 175, to: 85, samplesPerCycle: 18, repetitions: 5 }), 5, 0],
  ["squat with sliding feet", "squats", "side", R((k, t) => G.squatFrame(k, t, { footSlide: 60 }), { from: 175, to: 85, samplesPerCycle: 24, repetitions: 5 }), 5, 0],
  ["squat torso fold instead of squat", "squats", "side", R((k, t) => G.squatFrame(k, t, { lean: 8 + (175 - k) * 0.8 }), { from: 175, to: 85, samplesPerCycle: 24, repetitions: 5 }), 5, 0],
  // Sit-ups: normal bent-leg sit-ups, landmark fallbacks, both directions.
  ["sit-up bent legs, thigh 45°", "situps", "side", R((e, t) => G.situpFrame(e, t), { from: 3, to: 75, samplesPerCycle: 24, repetitions: 5 }), 0, 5],
  ["sit-up bent legs, thigh 60°", "situps", "side", R((e, t) => G.situpFrame(e, t, { thighAngle: 60 }), { from: 3, to: 75, samplesPerCycle: 24, repetitions: 5 }), 0, 5],
  ["sit-up nearly straight legs, thigh 20°", "situps", "side", R((e, t) => G.situpFrame(e, t, { thighAngle: 20 }), { from: 3, to: 75, samplesPerCycle: 24, repetitions: 5 }), 5, 5],
  ["sit-up with hidden shoulder (ear fallback)", "situps", "side", R((e, t) => G.situpFrame(e, t, { hideShoulder: true }), { from: 3, to: 75, samplesPerCycle: 24, repetitions: 5 }), 0, 5],
  ["sit-up facing left", "situps", "side", R((e, t) => G.situpFrame(e, t, { facing: -1, hipX: 330 }), { from: 3, to: 75, samplesPerCycle: 24, repetitions: 5 }), 0, 5],
  ["sit-up fast (~1 s per rep)", "situps", "side", R((e, t) => G.situpFrame(e, t), { from: 3, to: 75, samplesPerCycle: 16, repetitions: 5 }), 0, 5],
  ["sit-up slow (5 s per rep)", "situps", "side", R((e, t) => G.situpFrame(e, t), { from: 3, to: 75, samplesPerCycle: 76, repetitions: 3 }), 0, 3],
  // Sit-ups: incomplete or invalid.
  ["crunch to 35° only", "situps", "side", R((e, t) => G.situpFrame(e, t), { from: 3, to: 35, samplesPerCycle: 20, repetitions: 5 }), 0, 0],
  ["sit-up from a raised start (20°→62°, range 42°)", "situps", "side", R((e, t) => G.situpFrame(e, t), { from: 20, to: 62, samplesPerCycle: 20, repetitions: 5 }), 0, 0],
  ["sit-up with sliding feet", "situps", "side", R((e, t) => G.situpFrame(e, t, { footSlide: 70 }), { from: 3, to: 75, samplesPerCycle: 24, repetitions: 5 }), 0, 0],
  ["standing forward bends", "situps", "side", R((b, t) => G.standingBendFrame(b, t), { from: 0, to: 85, samplesPerCycle: 20, repetitions: 10 }), 10, 0],
  // Push-ups side view.
  ["push-up side", "pushups", "side", R((e, t) => G.pushupSideFrame(e, t), { from: 172, to: 80, samplesPerCycle: 18, repetitions: 5 }), 5, 5],
  ["push-up side fast", "pushups", "side", R((e, t) => G.pushupSideFrame(e, t), { from: 172, to: 80, samplesPerCycle: 14, repetitions: 5 }), 5, 5],
  ["push-up side slow (4 s)", "pushups", "side", R((e, t) => G.pushupSideFrame(e, t), { from: 172, to: 80, samplesPerCycle: 60, repetitions: 3 }), 3, 3],
  ["push-up side partial to 120°", "pushups", "side", R((e, t) => G.pushupSideFrame(e, t), { from: 172, to: 120, samplesPerCycle: 14, repetitions: 5 }), 0, 0],
  ["push-up top hold with elbow tracking glitch", "pushups", "side", R((e, t) => G.pushupElbowGlitchFrame(e, t), { from: 172, to: 80, samplesPerCycle: 18, repetitions: 5 }), 5, 0],
  ["standing arm curls", "pushups", "side", R((e, t) => G.standingCurlFrame(e, t), { from: 172, to: 75, samplesPerCycle: 14, repetitions: 10 }), 10, 0],
  // Push-ups front view.
  ["push-up front", "pushups", "front", R((l, t) => G.frontPushupFrame(l, t), { from: 0, to: 1, samplesPerCycle: 14, repetitions: 5 }), 5, 5],
  ["push-up front fast (0.6 s)", "pushups", "front", R((l, t) => G.frontPushupFrame(l, t), { from: 0, to: 1, samplesPerCycle: 9, repetitions: 5 }), 5, 5],
  ["front nodding", "pushups", "front", R((l, t) => G.frontPushupFrame(l, t, { noseOnly: 0.15, flare: 0.08 }), { from: 0, to: 1, samplesPerCycle: 10, repetitions: 10 }), 10, 0],
  ["front standing arm bob", "pushups", "front", R((l, t) => G.frontPushupFrame(l, t, { handsMove: true }), { from: 0, to: 1, samplesPerCycle: 12, repetitions: 10 }), 10, 0],
  ["front shoulder drop with locked elbows", "pushups", "front", R((l, t) => G.frontPushupFrame(l, t, { lockedElbows: true }), { from: 0, to: 1, samplesPerCycle: 14, repetitions: 5 }), 5, 0],
  ["front shallow dip", "pushups", "front", R((l, t) => G.frontPushupFrame(l, t, { travel: 0.08 }), { from: 0, to: 1, samplesPerCycle: 16, repetitions: 5 }), 5, 0],
];


/**
 * Legacy scenarios that V3 deliberately counts although V2 rejected them: plausible movements
 * (half-depth squat from the side, sliding feet, crunch, raised start, partial side push-up) that
 * V2's stricter limits missed. All other legacy scenarios must give the same result in V2 and V3.
 */
export const V3_NEWLY_SUPPORTED = new Map([
  ["squat shallow 120° (bouncing)", 5],
  ["squat with sliding feet", 5],
  ["crunch to 35° only", 5],
  ["sit-up from a raised start (20°→62°, range 42°)", 5],
  ["sit-up with sliding feet", 5],
  ["push-up side partial to 120°", 5],
]);

/** Classifies a legacy scenario result (shared by the tests and the comparison tool). */
export function classifyLegacyScenario(name, expectedV2, v2, v3) {
  if (V3_NEWLY_SUPPORTED.has(name)) return v3 === V3_NEWLY_SUPPORTED.get(name) && v2 === 0 ? "newly supported (plausible movement)" : "DIFFERENCE";
  if (v2 !== v3) return v3 < v2 ? "REGRESSION" : "DIFFERENCE";
  return expectedV2 === 0 ? "unchanged: correctly rejected" : "unchanged: counted";
}
