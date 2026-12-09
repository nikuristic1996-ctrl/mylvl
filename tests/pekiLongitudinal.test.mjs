import assert from "node:assert/strict";
import test from "node:test";
import { generatePekiPlan } from "../src/pekiEngine.ts";
import { analyzePekiTraining } from "../src/pekiAnalysis.ts";
import { recommendPekiPaces } from "../src/pekiPace.ts";
import { forecastPekiRace } from "../src/pekiRaceForecast.ts";
import { previewPekiAdaptations } from "../src/pekiAdaptation.ts";

const DAY = 86_400_000;
const START = "2026-12-07";
const EVENT = "2027-05-17"; // 24 Monday-to-Sunday calendar weeks from START.
const iso = (date) => date.toISOString().slice(0, 10);
const shift = (day, count) => iso(new Date(Date.parse(day + "T00:00:00.000Z") + count * DAY));
const weekday = (day) => new Date(day + "T00:00:00.000Z").getUTCDay();

const cases = [
  { id: "cold-start-no-watch", distanceKm: 5, experience: "beginner", currentWeeklyKm: 0, recentLongestKm: 0, trainingDays: [1, 3, 6], footballDays: [], expectedEffortFallback: true },
  { id: "beginner-run-walk", distanceKm: 5, experience: "beginner", currentWeeklyKm: 0, recentLongestKm: 0, trainingDays: [1, 4, 6], footballDays: [], runWalk: true },
  { id: "recreational-three-runs", distanceKm: 10, experience: "experienced", currentWeeklyKm: 18, recentLongestKm: 8, recentConsistencyWeeks: 8, trainingDays: [1, 3, 6], footballDays: [] },
  { id: "advanced-five-runs", distanceKm: 10, experience: "pro", currentWeeklyKm: 58, recentLongestKm: 22, recentConsistencyWeeks: 12, trainingDays: [0, 1, 3, 4, 6], footballDays: [], performanceResults: [{ distanceKm: 10, timeMinutes: 39, date: START, kind: "race_best", source: "self_reported" }] },
  { id: "ambitious-half-goal", distanceKm: 21.0975, experience: "experienced", currentWeeklyKm: 25, recentLongestKm: 13, recentConsistencyWeeks: 9, trainingDays: [1, 3, 5, 0], footballDays: [], goalTimeMinutes: 80, performanceResults: [{ distanceKm: 10, timeMinutes: 52, date: START, kind: "race_best", source: "self_reported" }] },
  { id: "marathon-with-football", distanceKm: 42.195, experience: "experienced", currentWeeklyKm: 42, recentLongestKm: 18, recentConsistencyWeeks: 10, trainingDays: [0, 1, 2, 4, 5, 6], footballDays: [3], longRunDay: 0 },
  { id: "irregular-training", distanceKm: 10, experience: "beginner", currentWeeklyKm: 12, recentLongestKm: 9, recentConsistencyWeeks: 1, trainingDays: [1, 4, 6], footballDays: [] },
  { id: "missed-sessions", distanceKm: 10, experience: "experienced", currentWeeklyKm: 24, recentLongestKm: 12, recentConsistencyWeeks: 8, trainingDays: [1, 3, 5, 0], footballDays: [], missOnePerBlock: true },
  { id: "repeated-pain-feedback", distanceKm: 10, experience: "experienced", currentWeeklyKm: 24, recentLongestKm: 12, recentConsistencyWeeks: 8, trainingDays: [1, 3, 5, 0], footballDays: [], pain: true },
  { id: "interruption-return", distanceKm: 5, experience: "returning", currentWeeklyKm: 0, recentLongestKm: 0, trainingDays: [2, 4, 6], footballDays: [], expectedEffortFallback: true },
  { id: "inconsistent-imports", distanceKm: 10, experience: "experienced", currentWeeklyKm: 20, recentLongestKm: 10, recentConsistencyWeeks: 6, trainingDays: [1, 3, 6], footballDays: [], partialImport: true, expectedEffortFallback: true },
  { id: "conflicting-improvement-and-pain", distanceKm: 21.0975, experience: "experienced", currentWeeklyKm: 30, recentLongestKm: 16, recentConsistencyWeeks: 12, trainingDays: [1, 3, 5, 0], footballDays: [], pain: true, performanceResults: [{ distanceKm: 10, timeMinutes: 48, date: START, kind: "training_test", source: "self_reported" }] },
];

function profileFor(scenario) {
  return {
    eventName: "Synthetic validation event", eventDate: EVENT, distanceKm: scenario.distanceKm,
    ...(scenario.goalTimeMinutes ? { goalTimeMinutes: scenario.goalTimeMinutes } : {}),
    currentWeeklyKm: scenario.currentWeeklyKm, recentLongestKm: scenario.recentLongestKm,
    experience: scenario.experience, trainingDays: scenario.trainingDays, footballDays: scenario.footballDays,
    recentConsistencyWeeks: scenario.recentConsistencyWeeks, longRunDay: scenario.longRunDay,
    performanceResults: scenario.performanceResults,
    today: START,
  };
}

function makeActivity(id, date, distance, minutesPerKm, extra = {}) {
  return {
    id, date: date + "T12:00:00.000Z", type: "Running", distance, duration: distance * minutesPerKm,
    xp: 0, source: "manual", validationStatus: "user_confirmed", demo: false, ...extra,
  };
}

function buildActivities(plan, scenario) {
  const runs = plan.weeks.flatMap((week) => week.workouts)
    .filter((workout) => workout.kind !== "race" && workout.distanceKm > 0)
    .filter((workout) => !(scenario.missOnePerBlock && workout.kind === "easy" && workout.week % 6 === 0))
    .map((workout) => makeActivity("sim-" + scenario.id + "-" + workout.id, workout.date, workout.distanceKm,
      scenario.id === "conflicting-improvement-and-pain" ? 5.3 : scenario.id === "advanced-five-runs" ? 5.1 : 6.2));
  if (scenario.partialImport && runs.length) {
    runs.push(makeActivity("partial-import", runs.at(-1).date.slice(0, 10), 8, 6.2, {
      source: "provider", validationStatus: "provider_verified",
      providerDetails: { dataQuality: "partial" },
    }));
    runs.push({ ...runs[0], id: runs[0].id }); // duplicate provider/activity identity
    runs.push(makeActivity("invalid-import", "2027-04-01", 8, 0));
  }
  return runs;
}

function planAt(asOfDay, initialPlan, scenario) {
  const snapshot = structuredClone(initialPlan);
  for (const week of snapshot.weeks) for (const workout of week.workouts) {
    if (workout.date >= asOfDay || workout.kind === "race") continue;
    const missed = scenario.missOnePerBlock && workout.kind === "easy" && workout.week % 6 === 0;
    workout.status = missed ? "missed" : "completed";
    if (scenario.pain && workout.status === "completed" && workout.week >= 18 && workout.week <= 20) {
      workout.feedback = { rpe: 6, recovery: "normal", pain: "affects_workout", savedAt: workout.date + "T18:00:00.000Z" };
    }
  }
  return snapshot;
}

test("PEKI 24-week deterministic scenario matrix preserves conservative and data-quality invariants", () => {
  assert.equal(cases.length, 12);
  const summary = [];

  for (const scenario of cases) {
    const profile = profileFor(scenario);
    const plan = generatePekiPlan(profile);
    assert.equal(plan.weeks.length, 24, scenario.id + ": expected a 24-week horizon");
    assert.equal(plan.weeks.at(-1).phase, "race", scenario.id);
    assert.ok(plan.weeks.some((week) => week.phase === "taper"), scenario.id + ": taper phase missing");
    assert.ok(plan.weeks.every((week) => Number.isFinite(week.plannedKm) && week.plannedKm >= 0), scenario.id);
    assert.ok(plan.weeks.every((week) => week.workouts.every((workout) =>
      Number.isFinite(workout.distanceKm) && workout.distanceKm >= 0 &&
      (!workout.durationMinutes || (Number.isFinite(workout.durationMinutes) && workout.durationMinutes > 0)))),
    scenario.id + ": invalid planned value");

    const calendarWorkoutIds = plan.weeks.flatMap((week) => week.workouts.map((workout) => workout.id));
    assert.equal(new Set(calendarWorkoutIds).size, calendarWorkoutIds.length, scenario.id + ": duplicate workout ID");
    assert.ok(plan.weeks.flatMap((week) => week.workouts).every((workout) =>
      workout.date >= weekStart(plan, workout.week) && workout.date <= weekEnd(plan, workout.week)), scenario.id + ": workout escaped its scheduled week");
    assert.ok(plan.weeks.slice(0, -1).every((week) => week.workouts.every((workout) =>
      !scenario.footballDays.includes(weekday(workout.date)))), scenario.id + ": run scheduled on a football day");

    if (scenario.currentWeeklyKm === 0 && scenario.recentLongestKm === 0) {
      const sessions = plan.weeks.flatMap((week) => week.workouts).filter((workout) => workout.kind !== "race");
      assert.ok(sessions.every((workout) => workout.distanceKm === 0 && workout.durationMinutes > 0 && workout.runWalkIntervals),
        scenario.id + ": cold start must remain time-based run-walk");
      assert.ok(!sessions.some((workout) => workout.paceSecondsPerKm || workout.selfReportedEasyPaceSecondsPerKm),
        scenario.id + ": cold start must not invent pace");
    }

    const activities = buildActivities(plan, scenario);
    let checkpoints = 0;
    for (let index = 0; index < plan.weeks.length; index++) {
      const asOf = shift(plan.weeks[index].startsOn, 7) + "T12:00:00.000Z";
      const today = asOf.slice(0, 10);
      const currentPlan = planAt(today, plan, scenario);
      const before = JSON.stringify(currentPlan);
      const analysis = analyzePekiTraining(activities, currentPlan, asOf);
      const pace = recommendPekiPaces(currentPlan.profile, activities, currentPlan, asOf);
      const forecast = forecastPekiRace(currentPlan.profile, analysis, asOf);
      const adaptation = previewPekiAdaptations(activities, analysis, pace, currentPlan, asOf);

      assert.ok(analysis.trustedRunCount >= 0 && analysis.unusableRunCount >= 0, scenario.id + ": invalid analysis counts");
      assert.ok(["trusted", "context_only", "unusable"].includes(analysis.dataQuality.weeklyLoad), scenario.id);
      assert.equal(adaptation.canApply, false, scenario.id + ": preview must never apply a plan");
      assert.equal(JSON.stringify(currentPlan), before, scenario.id + ": analysis mutated saved plan state");
      assert.ok(["ready", "unavailable", "conflicting", "marathon_unready"].includes(forecast.status), scenario.id);

      if (scenario.expectedEffortFallback) {
        assert.equal(pace.status, "effort_fallback", scenario.id + ": missing/untrusted performance must not yield pace numbers");
        assert.ok(pace.zones.every((zone) => zone.pace === null), scenario.id + ": fallback contains unsupported pace");
      }
      if (scenario.pain && analysis.feedback.painReports > 0) {
        assert.equal(forecast.raceDayReference, null, scenario.id + ": pain signal must suppress race-day reference");
        assert.ok(adaptation.proposals.every((proposal) => proposal.action !== "progress_long_run"),
          scenario.id + ": positive progression must not outrank repeated pain");
      }
      checkpoints++;
    }
    assert.equal(checkpoints, 24, scenario.id);
    if (scenario.missOnePerBlock) {
      const finalSnapshot = planAt(shift(EVENT, 1), plan, scenario);
      assert.ok(finalSnapshot.weeks.flatMap((week) => week.workouts).some((workout) => workout.status === "missed"),
        "missed-session fixture must remain present after its scheduled date");
    }
    summary.push({ scenario: scenario.id, weeklyCheckpoints: checkpoints, runs: activities.length });
  }
  assert.equal(summary.reduce((sum, row) => sum + row.weeklyCheckpoints, 0), 288);
});

test("partial, invalid, and duplicate imported runs retain explicit data-quality classifications", () => {
  const analysis = analyzePekiTraining([
    makeActivity("trusted-run", "2027-01-20", 8, 6),
    makeActivity("partial-run", "2027-01-21", 8, 6, {
      source: "provider", validationStatus: "provider_verified", providerDetails: { dataQuality: "partial" },
    }),
    makeActivity("invalid-run", "2027-01-22", 8, 0),
    makeActivity("trusted-run", "2027-01-23", 8, 6),
  ], null, "2027-02-01T12:00:00.000Z");

  assert.equal(analysis.trustedRunCount, 1);
  assert.equal(analysis.contextOnlyRunCount, 1);
  assert.equal(analysis.unusableRunCount, 1);
  assert.equal(analysis.duplicateInputCount, 1);
});

function weekStart(plan, weekNumber) { return plan.weeks.find((week) => week.number === weekNumber).startsOn; }
function weekEnd(plan, weekNumber) { return plan.weeks.find((week) => week.number === weekNumber).endsOn; }

test("first planned long run respects recent context and avoids a sudden jump", () => {
  const plan = generatePekiPlan({
    eventName: "Mismatch stress case", eventDate: EVENT, distanceKm: 42.195,
    currentWeeklyKm: 40, recentLongestKm: 3, experience: "experienced",
    recentConsistencyWeeks: 12, trainingDays: [1, 3, 5, 0], footballDays: [],
    longRunDay: 0, today: START,
  });
  const longRuns = plan.weeks.filter((week) => week.phase !== "race")
    .map((week) => ({ week, workout: week.workouts.find((item) => item.kind === "long") }))
    .filter((entry) => entry.workout);
  assert.ok(longRuns.length > 4);
  assert.ok(longRuns[0].workout.distanceKm <= 3.3,
    "the opening long run must not jump from the reported 3 km context to the weekly-share target");
  for (let index = 1; index < longRuns.length; index++) {
    const previous = longRuns[index - 1].workout.distanceKm;
    const current = longRuns[index].workout.distanceKm;
    const week = longRuns[index].week;
    const isRecoveryWeek = week.number % 4 === 0;
    const canProgress = !isRecoveryWeek && week.phase !== "taper";
    // Engine 1.2.0 plans in 0.5 km steps and never rounds above the unrounded 10 % chain: compared with the previous
    // rounded long run, a progression week may therefore add 10 % plus at most one 0.5 km step; recovery and taper
    // weeks never increase.
    const ceiling = canProgress ? previous * 1.1 + 0.55 : previous;
    assert.ok(current <= ceiling + 1e-9, "long-run planning heuristic must avoid abrupt week-over-week jumps");
    assert.equal(current * 2, Math.round(current * 2), "long runs are planned in 0.5 km steps");
  }
});
