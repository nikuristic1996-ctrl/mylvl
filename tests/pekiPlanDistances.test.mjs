import assert from "node:assert/strict";
import test from "node:test";
import { generatePekiPlan, halfKmWithinCap, rebalanceWeekToHalfKm, roundToHalfKm, weeklySummary, PEKI_ENGINE_VERSION } from "../src/pekiEngine.ts";
import { previewHalfKmAlignment } from "../src/pekiPlanAlignment.ts";

const START = "2026-12-07";
const EVENT = "2027-05-17";
const isHalf = (km) => Math.abs(km * 2 - Math.round(km * 2)) < 1e-9;
const base = { eventName: "Synthetic plan", eventDate: EVENT, footballDays: [], today: START };
const scenarios = [
  { distanceKm: 10, experience: "experienced", currentWeeklyKm: 18, recentLongestKm: 8, recentConsistencyWeeks: 8, trainingDays: [1, 3, 6] },
  { distanceKm: 10, experience: "pro", currentWeeklyKm: 58, recentLongestKm: 22, recentConsistencyWeeks: 12, trainingDays: [0, 1, 3, 4, 6] },
  { distanceKm: 21.0975, experience: "experienced", currentWeeklyKm: 25, recentLongestKm: 13, recentConsistencyWeeks: 9, trainingDays: [1, 3, 5, 0] },
  { distanceKm: 42.195, experience: "experienced", currentWeeklyKm: 42, recentLongestKm: 18, recentConsistencyWeeks: 10, trainingDays: [0, 1, 2, 4, 5, 6], footballDays: [3], longRunDay: 0 },
  { distanceKm: 42.195, experience: "beginner", currentWeeklyKm: 30, recentLongestKm: 13.3, trainingDays: [1, 3, 6], longRunDay: 6 },
  { distanceKm: 42.195, experience: "experienced", currentWeeklyKm: 40, recentLongestKm: 3, recentConsistencyWeeks: 12, trainingDays: [1, 3, 5, 0], longRunDay: 0 },
  { distanceKm: 5, experience: "beginner", currentWeeklyKm: 7, recentLongestKm: 3.2, trainingDays: [2, 4, 6] },
];

test("examples from the request round to 0.5 km", () => {
  assert.equal(roundToHalfKm(5.8), 6);
  assert.equal(roundToHalfKm(6.1), 6);
  assert.equal(roundToHalfKm(7.3), 7.5);
  assert.equal(roundToHalfKm(7.25), 7.5);
  assert.equal(halfKmWithinCap(14.4, 14.36), 14, "rounding never crosses a cap");
  assert.equal(halfKmWithinCap(0.3, 0.3), 0.3, "tiny values are not invented upwards");
});

test("new plans use engine 1.2.0 and plan every non-race distance in 0.5 km steps", () => {
  assert.equal(PEKI_ENGINE_VERSION, "1.2.0");
  for (const scenario of scenarios) {
    const plan = generatePekiPlan({ ...base, ...scenario });
    for (const week of plan.weeks) {
      for (const workout of week.workouts) {
        if (workout.kind === "race") {
          assert.equal(workout.distanceKm, scenario.distanceKm, "race distances are never rounded");
          continue;
        }
        assert.ok(isHalf(workout.distanceKm), `${scenario.distanceKm} km plan: ${workout.kind} ${workout.distanceKm} km is not a 0.5 km step`);
        if (workout.kind === "easy") assert.ok(workout.distanceKm >= 2, "easy runs keep the 2 km planning minimum");
      }
      const sum = Math.round(week.workouts.reduce((total, item) => total + item.distanceKm, 0) * 10) / 10;
      assert.equal(week.plannedKm, sum, "weekly total equals the sum of the rounded sessions");
    }
  }
});

test("rounding never lifts a week above the calculated peak load or a long run above its progression ceiling", () => {
  for (const scenario of scenarios) {
    const plan = generatePekiPlan({ ...base, ...scenario });
    const peak = plan.loadAssessment.calculatedPeakKm;
    for (const week of plan.weeks.filter((item) => item.phase !== "race")) {
      // 0.1 km is the pre-existing one-decimal rounding of engine 1.1.0; the 0.5 km step itself never raises a week.
      assert.ok(week.plannedKm <= peak + 0.1 + 1e-9, `week ${week.number}: ${week.plannedKm} km exceeds peak ${peak} km`);
    }
    const longs = plan.weeks.flatMap((week) => week.workouts.filter((item) => item.kind === "long").map((workout) => ({ week, workout })));
    if (longs.length) assert.ok(longs[0].workout.distanceKm <= scenario.recentLongestKm * 1.1 + 1e-9, "first long run stays within the reported context");
    for (let index = 1; index < longs.length; index++) {
      const previous = longs[index - 1].workout.distanceKm, current = longs[index].workout.distanceKm;
      const { week } = longs[index];
      const canProgress = week.phase !== "taper" && week.number % 4 !== 0;
      assert.ok(current <= (canProgress ? previous * 1.1 + 0.55 : previous) + 1e-9,
        `long run ${previous} -> ${current} km in week ${week.number}`);
    }
  }
});

test("week rebalancing keeps the total at the nearest 0.5 km without ever raising it", () => {
  assert.deepEqual(rebalanceWeekToHalfKm([5.8, 6.1], 12, 5.8 + 6.1 + 12.3), [6, 6]);
  const capped = rebalanceWeekToHalfKm([6.3, 6.3], 14, 6.3 + 6.3 + 14);
  assert.ok(capped.reduce((a, b) => a + b, 0) + 14 <= 26.6, "rounding never raises the weekly total");
  for (let trial = 0; trial < 500; trial++) {
    const flexible = Array.from({ length: 1 + (trial % 4) }, (_, index) => 2 + ((trial * 7 + index * 13) % 70) / 10);
    const longRaw = 6 + (trial % 90) / 10;
    const longRounded = halfKmWithinCap(longRaw, longRaw);
    const total = flexible.reduce((a, b) => a + b, 0) + longRaw;
    const rounded = rebalanceWeekToHalfKm(flexible, longRounded, total);
    const after = rounded.reduce((a, b) => a + b, 0) + longRounded;
    assert.ok(rounded.every(isHalf) && rounded.every((km) => km >= 2));
    assert.ok(after <= total + 1e-9 && after >= total - 0.5 - 1e-9, `total ${total} -> ${after}`);
  }
});

test("existing plans are not rewritten; the alignment helper is a conservative preview only", () => {
  const legacy = {
    engineVersion: "1.1.0", createdAt: "2026-11-30T00:00:00.000Z", profile: { distanceKm: 42.195 }, warnings: [], adjustments: [],
    weeks: [{ number: 2, startsOn: "2026-12-07", endsOn: "2026-12-13", phase: "base", plannedKm: 25.1, objective: "", workouts: [
      { id: "done", date: "2026-12-08", week: 2, kind: "easy", title: "", distanceKm: 5.8, structure: "", effort: "", purpose: "", status: "completed" },
      { id: "missed", date: "2026-12-09", week: 2, kind: "easy", title: "", distanceKm: 5.8, structure: "", effort: "", purpose: "", status: "missed" },
      { id: "easy", date: "2026-12-11", week: 2, kind: "easy", title: "", distanceKm: 6.1, structure: "", effort: "", purpose: "", status: "planned" },
      { id: "long", date: "2026-12-13", week: 2, kind: "long", title: "", distanceKm: 7.4, structure: "", effort: "", purpose: "", status: "planned" },
    ] }, { number: 3, startsOn: "2026-12-14", endsOn: "2026-12-20", phase: "race", plannedKm: 42.2, objective: "", workouts: [
      { id: "race", date: "2026-12-20", week: 3, kind: "race", title: "", distanceKm: 42.195, structure: "", effort: "", purpose: "", status: "planned" },
    ] }],
  };
  const snapshot = JSON.stringify(legacy);
  assert.equal(weeklySummary(legacy.weeks[0]).plannedKm, 25.1, "stored legacy distances are shown unchanged");
  const preview = previewHalfKmAlignment(legacy, "2026-12-10");
  assert.equal(JSON.stringify(legacy), snapshot, "input plan is never mutated");
  const byId = Object.fromEntries(preview.plan.weeks.flatMap((week) => week.workouts).map((item) => [item.id, item.distanceKm]));
  assert.equal(byId.done, 5.8); assert.equal(byId.missed, 5.8); assert.equal(byId.race, 42.195);
  assert.equal(byId.long, 7, "a long run is never lengthened by alignment");
  assert.ok(isHalf(byId.easy));
  assert.ok(byId.easy + byId.long <= 6.1 + 7.4 + 1e-9, "the adjustable weekly total never increases");
  assert.ok(preview.changes.every((change) => change.workoutId === "easy" || change.workoutId === "long"));
  assert.equal(previewHalfKmAlignment(legacy, "2026-12-31").changes.length, 0, "past sessions are never aligned");
});
