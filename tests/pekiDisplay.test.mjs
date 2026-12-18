import assert from "node:assert/strict";
import test from "node:test";
import { generatePekiPlan } from "../shared/domain/peki/pekiEngine.ts";
import { analyzePekiTraining } from "../shared/domain/peki/pekiAnalysis.ts";
import { recommendPekiPaces } from "../shared/domain/peki/pekiPace.ts";
import {
  forecastStandardDistances, paceRequirements, parseRaceTime, profileWithBenchmark, splitPlanWarnings, workoutGuide, workoutPaceSourceKey,
  formatDurationSeconds, formatPaceSeconds,
} from "../src/features/peki/pekiDisplay.ts";

// Synthetic data only.
const AS_OF = "2026-12-07T12:00:00+01:00";
const TODAY = "2026-12-07";
function run(id, date, distance, paceMinutes) {
  return {
    id, type: "Running", date, duration: distance * paceMinutes, distance, xp: 0, source: "provider", validationStatus: "provider_verified",
    providerDetails: { timerDurationSeconds: distance * paceMinutes * 60, elapsedDurationSeconds: distance * paceMinutes * 60, movingDurationSeconds: distance * paceMinutes * 60,
      paceSecondsPerKm: paceMinutes * 60, averageHeartRateBpm: 150, maximumHeartRateBpm: 170, caloriesKcal: 400, elevationGainMeters: 0,
      averageCadenceStepsPerMinute: 165, dataQuality: "complete", awardStatus: "not_eligible", awardReason: null, possibleDuplicateCount: 0 },
  };
}
const runs = [];
for (let week = 0; week < 8; week++) {
  const start = new Date(Date.UTC(2026, 9, 13) + week * 7 * 86_400_000);
  [5, 6, 9].forEach((km, i) => runs.push(run(`w${week}-${i}`, new Date(start.getTime() + i * 2 * 86_400_000 + 43_200_000).toISOString(), km, 6.2)));
}
const plan = generatePekiPlan({ eventName: "Synthetic", eventDate: "2027-04-18", distanceKm: 21.0975, currentWeeklyKm: 20, recentLongestKm: 9,
  recentConsistencyWeeks: 8, experience: "experienced", trainingDays: [1, 3, 6], footballDays: [], today: TODAY });

test("race times parse as mm:ss, h:mm:ss or minutes", () => {
  assert.equal(parseRaceTime("27:30"), 27.5);
  assert.equal(parseRaceTime("1:52:30"), 112.5);
  assert.equal(parseRaceTime("55"), 55);
  assert.equal(parseRaceTime("55,5"), 55.5);
  for (const bad of ["", "27:75", "1:61:00", "abc", "1:2:3:4", "-5"]) assert.equal(parseRaceTime(bad), null, bad);
  assert.equal(formatDurationSeconds(6750), "1:52:30");
  assert.equal(formatPaceSeconds(330), "5:30");
});

test("a saved benchmark changes only the profile and mirrors the most recent result", () => {
  const before = JSON.stringify(plan);
  const first = profileWithBenchmark(plan.profile, { distanceKm: 10, timeMinutes: 52, date: "2026-11-20", kind: "race_best" }, TODAY);
  assert.equal(first.error, null);
  assert.equal(first.profile.performanceDistanceKm, 10);
  assert.equal(first.profile.performanceDate, "2026-11-20");
  const second = profileWithBenchmark(first.profile, { distanceKm: 5, timeMinutes: 24.5, date: "2026-11-01", kind: "training_test" }, TODAY);
  assert.equal(second.profile.performanceResults.length, 2);
  assert.equal(second.profile.performanceDistanceKm, 10, "the most recent result stays the mirrored anchor");
  const replaced = profileWithBenchmark(second.profile, { distanceKm: 10, timeMinutes: 51, date: "2026-12-01", kind: "race_best" }, TODAY);
  assert.deepEqual(replaced.profile.performanceResults.map((r) => [r.distanceKm, r.timeMinutes]), [[5, 24.5], [10, 51]]);
  assert.equal(JSON.stringify(plan), before, "input plan and profile are not mutated");
  assert.equal(replaced.profile.eventDate, plan.profile.eventDate);
  assert.deepEqual(replaced.profile.trainingDays, plan.profile.trainingDays);
  const errors = [
    [{ distanceKm: 7, timeMinutes: 30, date: "2026-11-01", kind: "race_best" }, "distance"],
    [{ distanceKm: 5, timeMinutes: null, date: "2026-11-01", kind: "race_best" }, "time"],
    [{ distanceKm: 5, timeMinutes: 25, date: "2026-12-08", kind: "race_best" }, "date"],
    [{ distanceKm: 5, timeMinutes: 25, date: "2026-02-30", kind: "race_best" }, "date"],
    [{ distanceKm: 5, timeMinutes: 8, date: "2026-11-01", kind: "race_best" }, "implausible"],
  ];
  for (const [entry, error] of errors) assert.equal(profileWithBenchmark(plan.profile, entry, TODAY).error, error);
});

test("pace ranges appear once a fresh benchmark and enough history exist, and stay hidden otherwise", () => {
  const without = recommendPekiPaces(plan.profile, runs, plan, AS_OF);
  assert.equal(without.status, "effort_fallback");
  assert.equal(without.reason, "missing_performance");
  assert.deepEqual(paceRequirements(without).map((r) => [r.key, r.met]), [["benchmark", false], ["history", null]]);
  const easy = plan.weeks.flatMap((w) => w.workouts).find((w) => w.kind === "easy" && w.distanceKm > 0);
  assert.deepEqual(workoutGuide(easy, without), { rpe: "RPE 3–4", zone: "easy", pace: null, paceSource: null });

  const profile = profileWithBenchmark(plan.profile, { distanceKm: 10, timeMinutes: 55, date: "2026-11-22", kind: "race_best" }, TODAY).profile;
  const withResult = recommendPekiPaces(profile, runs, plan, AS_OF);
  assert.equal(withResult.status, "estimated", withResult.reason);
  const guide = workoutGuide(easy, withResult);
  assert.equal(guide.paceSource, "model");
  assert.ok(guide.pace.minSecondsPerKm < guide.pace.maxSecondsPerKm);
  const quality = plan.weeks.flatMap((w) => w.workouts).find((w) => w.kind === "quality");
  if (quality) {
    const { session: _session, segments: _segments, ...legacyQuality } = quality;
    assert.equal(workoutGuide(legacyQuality, withResult).zone, "tempo", "1.1.0 quality sessions keep the tempo zone");
    assert.equal(workoutGuide({ ...quality, session: "intervals" }, withResult).zone, "interval");
    assert.equal(workoutGuide({ ...quality, session: "race_pace" }, withResult).zone, "race");
    assert.equal(workoutGuide({ ...quality, session: "fartlek" }, withResult).zone, null, "fartlek stays effort-only");
    assert.equal(workoutGuide({ ...quality, session: "intervals", effort: "Easy conversational effort; defer quality work." }, withResult).zone, "easy", "an adapted session is guided as easy running");
  }
  const race = plan.weeks.flatMap((w) => w.workouts).find((w) => w.kind === "race");
  assert.equal(workoutGuide(race, withResult).pace, null, "no pace is prescribed for the race itself");
  assert.equal(workoutGuide({ ...easy, distanceKm: 0, durationMinutes: 30 }, withResult).pace, null, "time-based sessions stay effort-only");
  const adaptive = workoutGuide({ ...easy, paceSecondsPerKm: { min: 400, max: 430 } }, without);
  assert.deepEqual([adaptive.paceSource, adaptive.pace], ["adaptive", { minSecondsPerKm: 400, maxSecondsPerKm: 430 }]);

  const fewRuns = recommendPekiPaces(profile, runs.slice(-2), plan, AS_OF);
  assert.equal(fewRuns.status, "effort_fallback");
  assert.deepEqual(paceRequirements(fewRuns).map((r) => [r.key, r.met]), [["benchmark", true], ["history", false]]);
});

test("standard-distance forecasts reuse the one forecast engine and keep the goal on the target distance", () => {
  const analysis = analyzePekiTraining(runs, plan, AS_OF);
  const none = forecastStandardDistances(plan.profile, analysis);
  assert.deepEqual(none.map((row) => row.distanceKm), [5, 10, 21.0975, 42.195]);
  assert.ok(none.every((row) => row.forecast.currentAbility === null && row.forecast.reason === "no_dated_benchmark"));
  const profile = { ...profileWithBenchmark(plan.profile, { distanceKm: 10, timeMinutes: 55, date: "2026-11-22", kind: "race_best" }, TODAY).profile, goalTimeMinutes: 125 };
  const rows = forecastStandardDistances(profile, analysis);
  assert.deepEqual(rows.map((row) => row.isTarget), [false, false, true, false]);
  for (const row of rows.slice(0, 3)) assert.ok(row.forecast.currentAbility, `numeric estimate for ${row.distanceKm}`);
  assert.equal(rows[2].forecast.goalTimeMinutes, 125);
  assert.equal(rows[0].forecast.goalTimeMinutes, null);
  const ten = rows[1].forecast.currentAbility;
  assert.ok(ten.lowSeconds <= 55 * 60 && ten.highSeconds >= 55 * 60 - 1, "the 10 km row contains the entered 10 km result");
  assert.ok(rows[0].forecast.currentAbility.highSeconds < ten.lowSeconds, "5 km is faster than 10 km");
});

test("load and safety warnings are separated from informational plan notes", () => {
  const cautious = generatePekiPlan({ eventName: "Synthetic", eventDate: "2027-01-10", distanceKm: 42.195, currentWeeklyKm: 12, recentLongestKm: 11,
    experience: "beginner", trainingDays: [1, 3, 6], footballDays: [2], goalTimeMinutes: 240, limitationNote: "knee", today: TODAY });
  const split = splitPlanWarnings(cautious.warnings);
  assert.deepEqual([...split.safety, ...split.other].sort(), [...cautious.warnings].sort());
  for (const prefix of ["Your longest recent run is high", "Preparation time is short", "Reported running volume is low", "Football and other demanding sports", "You entered a training limitation"]) {
    assert.ok(split.safety.some((w) => w.startsWith(prefix)), prefix);
  }
  assert.ok(split.other.some((w) => w.startsWith("Goal pace is arithmetic only")));
  assert.ok(!split.safety.some((w) => w.startsWith("Goal pace")));
});

test("workout pace lines name their source and keep model, adjustment and observation apart (6.15)", () => {
  const band = { minSecondsPerKm: 400, maxSecondsPerKm: 450 };
  assert.equal(workoutPaceSourceKey({ rpe: "RPE 3", zone: "easy", pace: null, paceSource: null }), null, "no pace, no source line");
  assert.match(workoutPaceSourceKey({ rpe: null, zone: "easy", pace: band, paceSource: "model" }), /^Calculated for you from your race or test result/);
  assert.match(workoutPaceSourceKey({ rpe: null, zone: "easy", pace: band, paceSource: "adaptive" }), /^Adjusted by PEKI/);
  assert.match(workoutPaceSourceKey({ rpe: null, zone: "easy", pace: band, paceSource: "observed" }), /linked easy runs · not a target$/);
  assert.match(workoutPaceSourceKey({ rpe: null, zone: "long", pace: band, paceSource: "observed" }), /long runs · not a target$/);
});

test("workout cards show the pace on its own line below RPE with a source label (6.15)", async () => {
  const { readFile } = await import("node:fs/promises");
  const page = await readFile(new URL("../src/features/peki/PekiPage.tsx", import.meta.url), "utf8");
  const view = page.slice(page.indexOf("const guideView"), page.indexOf("const trainingAnalysis"));
  assert.ok(view.indexOf("guide.rpe") < view.indexOf('data-testid="peki-workout-pace"'), "RPE first, pace below");
  assert.ok(view.includes("workoutPaceSourceKey(guide)"), "every pace carries its source label");
  assert.ok(!/general/.test(view), "the neutral general running pace never reaches a workout card");
  const { deCH, en } = await import("../src/i18n/catalogs.ts");
  for (const key of ["Calculated for you from your race or test result · estimate, effort comes first", "Adjusted by PEKI · effort comes first",
    "Observed in your long runs · not a target", "Observed in your linked easy runs · not a target"]) {
    assert.ok(deCH[key] && en[key], key);
  }
});
