import assert from "node:assert/strict";
import test from "node:test";
import { coachAfterWorkout, formatPace, generatePekiPlan, goalPaceSecondsPerKm, raceReadiness, weeklySummary } from "../src/pekiEngine.ts";

const reference = {
  eventName: "Belgrade Marathon",
  eventDate: "2027-04-18",
  distanceKm: 42.195,
  goalTimeMinutes: 260,
  currentWeeklyKm: 25,
  recentLongestKm: 22,
  experience: "returning",
  trainingDays: [1, 3, 5, 0],
  footballDays: [5],
  today: "2026-11-29",
};

test("Belgrade goal pace is correct arithmetic and not a training pace", () => {
  const pace = goalPaceSecondsPerKm(42.195, 260);
  assert.equal(pace, 370);
  assert.equal(formatPace(pace), "6:10 min/km");
  const plan = generatePekiPlan(reference);
  assert.equal(plan.profile.eventName, reference.eventName);
  assert.ok(plan.warnings.some((warning) => warning.includes("Goal pace")));
  assert.ok(plan.weeks.length >= 19 && plan.weeks.length <= 21);
});

test("plan only schedules future selected days and does not put a run on football day", () => {
  const plan = generatePekiPlan(reference);
  const workoutDates = plan.weeks.flatMap((week) => week.workouts.map((item) => item.date));
  assert.ok(workoutDates.every((date) => date >= reference.today));
  assert.ok(plan.weeks.flatMap((week) => week.workouts).every((item) => new Date(item.date + "T00:00:00Z").getUTCDay() !== 5));
  assert.ok(plan.weeks.every((week) => week.plannedKm >= 0));
});

test("plan contains recovery weeks, a taper, easy effort, and no target-pace prescription", () => {
  const plan = generatePekiPlan(reference);
  assert.ok(plan.weeks.some((week) => week.objective.includes("Absorb")));
  assert.ok(plan.weeks.some((week) => week.phase === "taper"));
  assert.ok(plan.weeks.flatMap((week) => week.workouts).every((item) => item.effort.includes("RPE") || item.effort.includes("RPE")));
  assert.ok(!JSON.stringify(plan.weeks).includes("6:10 min/km"));
});

test("short preparation warns, poor history stays cautious, and no-data plans do not invent fitness", () => {
  const short = generatePekiPlan({ ...reference, eventDate: "2026-12-20", today: "2026-11-29" });
  assert.ok(short.warnings.some((warning) => warning.includes("short")));
  const noHistory = generatePekiPlan({ ...reference, currentWeeklyKm: 0, recentLongestKm: 0 });
  assert.ok(noHistory.warnings.some((warning) => warning.includes("limited")));
  assert.ok(noHistory.weeks.flatMap((week) => week.workouts).every((item) => item.effort.startsWith("Easy")));
});

test("validation rejects impossible dates, unsupported distances and unsafe availability", () => {
  assert.throws(() => generatePekiPlan({ ...reference, eventDate: "2026-11-30" }), /two weeks/);
  assert.throws(() => generatePekiPlan({ ...reference, distanceKm: 8 }), /supported/);
  assert.throws(() => generatePekiPlan({ ...reference, trainingDays: [5, 1], footballDays: [5, 1] }), /at least two/);
  assert.throws(() => generatePekiPlan({ ...reference, currentWeeklyKm: 500 }), /between/);
});

test("adaptation prioritizes pain, high fatigue, and missed workouts without stacking load", () => {
  const workout = generatePekiPlan(reference).weeks[0].workouts[0];
  assert.equal(coachAfterWorkout({ planned: workout, pain: "affects_workout" }).action, "stop_and_review");
  assert.equal(coachAfterWorkout({ planned: workout, recovery: "very_tired" }).action, "reduce_upcoming");
  assert.equal(coachAfterWorkout({ planned: workout, missed: true }).action, "keep_plan");
});

test("weekly report and race readiness state their limits without a score", () => {
  const plan = generatePekiPlan(reference);
  const week = plan.weeks[0];
  const summary = weeklySummary(week, week.workouts.map((item) => ({ ...item, status: "completed" })));
  assert.equal(summary.completedSessions, week.workouts.length);
  assert.equal(summary.completedKm, summary.plannedKm);
  assert.ok(!("score" in raceReadiness(plan, [], new Date("2026-11-29T12:00:00Z"))));
  assert.equal(raceReadiness(plan, [], new Date("2026-11-29T12:00:00Z")).category, "Noch nicht genug Daten");
});
