import test from "node:test";
import assert from "node:assert/strict";
import { observePekiPaces } from "../src/pekiObservedPace.ts";
import { analyzePekiTraining } from "../src/pekiAnalysis.ts";
import { recommendPekiPaces } from "../src/pekiPace.ts";
import { workoutGuide } from "../src/pekiDisplay.ts";
import { buildPekiRaceForecastSnapshot, forecastPekiRace, forecastRequirements, provisionalMarathonEstimate } from "../src/pekiRaceForecast.ts";

// Phase 6.14 pace tiers and forecast prerequisites. Synthetic data only.
const NOW = "2026-12-09T12:00:00.000Z";
const run = (id, day, km, paceMin) => ({ id, type: "Running", date: day + "T07:00:00Z", distance: km, duration: km * paceMin, xp: 0, source: "manual", validationStatus: "user_confirmed" });
const dayBefore = (n) => new Date(Date.parse("2026-12-09T00:00:00Z") - n * 86_400_000).toISOString().slice(0, 10);
/** Six weeks: three easy runs (6.0–6.4 min/km) and one long run per week. */
function sixWeeks({ longKm = 14, easyCount = 3 } = {}) {
  const runs = [];
  for (let week = 0; week < 6; week++) {
    for (let i = 0; i < easyCount; i++) runs.push(run(`e${week}-${i}`, dayBefore(2 + week * 7 + i * 2), 7, 6 + i * 0.2));
    runs.push(run(`l${week}`, dayBefore(1 + week * 7), longKm, 6.6));
  }
  return runs;
}
function profile(extra = {}) {
  return { eventName: "R", eventDate: "2027-04-18", distanceKm: 42.195, currentWeeklyKm: 35, recentLongestKm: 14,
    experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [], performanceResults: [], ...extra };
}
const planWith = (workouts = [], extra = {}) => ({ engineVersion: "1.1.0", createdAt: "2026-10-01T00:00:00Z", profile: profile(extra),
  weeks: [{ number: 1, startsOn: "2026-11-30", endsOn: "2026-12-13", phase: "base", plannedKm: 30, objective: "", workouts }], warnings: [], adjustments: [] });

test("tier 1: little data gives no pace, only effort guidance", () => {
  const observed = observePekiPaces([run("a", dayBefore(3), 6, 6), run("b", dayBefore(5), 6, 6)], null, NOW);
  assert.equal(observed.status, "insufficient");
  assert.equal(observed.reason, "too_few_runs");
  assert.equal(observed.easy, null);
  const guide = workoutGuide({ kind: "easy", distanceKm: 7, effort: "RPE 3–4 conversational" }, recommendPekiPaces(profile(), [], null, NOW), observed);
  assert.equal(guide.pace, null);
  assert.equal(guide.rpe, "RPE 3–4");
});

test("tier 2: observed easy and long ranges are the interquartile range of suitable runs", () => {
  const observed = observePekiPaces(sixWeeks(), null, NOW);
  assert.equal(observed.status, "observed");
  assert.equal(observed.easy.runCount, 18);
  assert.equal(observed.long.runCount, 6);
  // Easy paces 6.0/6.2/6.4 min/km → 360/372/384 s; IQR 360–384 rounded outward to 5 s.
  assert.deepEqual(observed.easy.band, { minSecondsPerKm: 360, maxSecondsPerKm: 385 });
  assert.deepEqual(observed.long.band, { minSecondsPerKm: 395, maxSecondsPerKm: 400 });
});

test("tier 2 never assigns a long run by distance alone and never produces tempo or interval paces", () => {
  // Longest of the week but < 60 min and < 1.3 × median: stays an easy run.
  const shortLongs = sixWeeks({ longKm: 8 }).map((item) => item.id.startsWith("l") ? { ...item, duration: 8 * 6.2 } : item);
  const observed = observePekiPaces(shortLongs, null, NOW);
  assert.equal(observed.long, null);
  const paces = recommendPekiPaces(profile(), shortLongs, null, NOW);
  assert.equal(paces.status, "effort_fallback");
  const quality = workoutGuide({ kind: "quality", distanceKm: 8, effort: "RPE 7" }, paces, observed);
  assert.equal(quality.pace, null, "no tempo pace from observed runs");
  const easy = workoutGuide({ kind: "easy", distanceKm: 7, effort: "RPE 3" }, paces, observed);
  assert.equal(easy.paceSource, "observed");
  const long = workoutGuide({ kind: "long", distanceKm: 16, effort: "RPE 4" }, paces, observed);
  assert.equal(long.pace, null, "too few long runs → RPE only");
});

test("tier 2 prefers plan links: linked quality sessions and hard-feeling runs are left out", () => {
  const runs = sixWeeks();
  const workouts = [
    { id: "q", date: dayBefore(2), week: 1, kind: "quality", title: "Q", distanceKm: 7, structure: "", effort: "", purpose: "", status: "completed", linkedActivityId: "e0-0" },
    { id: "h", date: dayBefore(4), week: 1, kind: "easy", title: "E", distanceKm: 7, structure: "", effort: "", purpose: "", status: "completed", linkedActivityId: "e0-1",
      feedback: { rpe: 8, recovery: "normal", pain: "none", savedAt: "2026-11-20T10:00:00Z" } },
  ];
  const observed = observePekiPaces(runs, planWith(workouts), NOW);
  assert.equal(observed.easy.runCount, 16);
  assert.equal(observed.excludedPossiblyHard, 2);
});

test("tier 2 falls back to effort after recent pain or very tired feedback", () => {
  const workouts = [{ id: "p", date: dayBefore(3), week: 1, kind: "easy", title: "E", distanceKm: 7, structure: "", effort: "", purpose: "", status: "completed",
    feedback: { rpe: 4, recovery: "normal", pain: "mild", savedAt: dayBefore(3) + "T10:00:00Z" } }];
  const observed = observePekiPaces(sixWeeks(), planWith(workouts), NOW);
  assert.equal(observed.status, "insufficient");
  assert.equal(observed.reason, "recovery_signal");
});

test("tier 3: a fresh benchmark keeps the existing pace model, which wins over observed ranges", () => {
  const runs = sixWeeks();
  const withResult = profile({ distanceKm: 21.0975, performanceDistanceKm: 10, performanceTimeMinutes: 55, performanceDate: dayBefore(10) });
  const paces = recommendPekiPaces(withResult, runs, null, NOW);
  assert.equal(paces.status, "estimated");
  const guide = workoutGuide({ kind: "easy", distanceKm: 7, effort: "RPE 3" }, paces, observePekiPaces(runs, null, NOW));
  assert.equal(guide.paceSource, "model");
});

test("forecast prerequisites are listed per distance from the engine's own gates", () => {
  const analysis = analyzePekiTraining(sixWeeks(), null, NOW);
  const none = forecastRequirements(profile(), 10, analysis);
  assert.deepEqual(none.map((item) => [item.key, item.met]), [["fresh_benchmark", false], ["consistent_training", true], ["recovery_ok", true]]);
  const marathon = forecastRequirements(profile(), 42.195, analysis);
  assert.deepEqual(marathon.map((item) => [item.key, item.met]),
    [["fresh_benchmark", false], ["marathon_runs", true], ["marathon_weeks", true], ["marathon_long_run", false], ["recovery_ok", true]]);
  assert.equal(marathon.find((item) => item.key === "marathon_long_run").current, 14);
});

test("provisional marathon extrapolation is separate, labelled, and never saved", () => {
  const runs = sixWeeks();
  const analysis = analyzePekiTraining(runs, null, NOW);
  const tenK = profile({ performanceResults: [{ distanceKm: 10, timeMinutes: 55, date: dayBefore(20), kind: "race_best", source: "self_reported" }] });
  const regular = forecastPekiRace(tenK, analysis);
  assert.equal(regular.status, "marathon_unready", "the 25 km gate of the regular forecast is unchanged");
  assert.equal(buildPekiRaceForecastSnapshot(regular), null);
  const provisional = provisionalMarathonEstimate(tenK, analysis);
  assert.equal(provisional.status, "available");
  assert.deepEqual(provisional.modelNames, ["vickers-vertosick-model-1"]);
  assert.ok(provisional.lowSeconds > 4 * 3600 && provisional.lowSeconds < 5.5 * 3600, String(provisional.lowSeconds));
  // A 5 km result alone is too short an anchor for a marathon.
  const fiveK = profile({ performanceResults: [{ distanceKm: 5, timeMinutes: 26, date: dayBefore(20), kind: "training_test", source: "self_reported" }] });
  assert.equal(provisionalMarathonEstimate(fiveK, analysis).reason, "needs_10k_or_half_result");
  // No result → nothing forced.
  assert.equal(provisionalMarathonEstimate(profile(), analysis).status, "unavailable");
  // With a 25 km long run the regular forecast takes over and no provisional value is shown.
  const prepared = analyzePekiTraining(sixWeeks({ longKm: 26 }), null, NOW);
  assert.equal(forecastPekiRace(tenK, prepared).status, "ready");
  assert.equal(provisionalMarathonEstimate(tenK, prepared).reason, "marathon_forecast_available");
  // Not a marathon target → not applicable.
  assert.equal(provisionalMarathonEstimate({ ...tenK, distanceKm: 21.0975 }, analysis).reason, "not_marathon");
});
