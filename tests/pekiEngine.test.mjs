import assert from "node:assert/strict";
import test from "node:test";
import { coachAfterWorkout, estimatePeakWeeklyKm, formatPace, generatePekiPlan, goalPaceSecondsPerKm, normalizeExperience, raceReadiness, weekCalendar, weeklySummary } from "../src/pekiEngine.ts";

const reference = {
  eventName: "Belgrade Marathon",
  eventDate: "2027-04-18",
  distanceKm: 42.195,
  goalTimeMinutes: 260,
  currentWeeklyKm: 25,
  recentLongestKm: 22,
  experience: "experienced",
  trainingDays: [2, 4, 5, 0],
  footballDays: [3],
  longRunDay: 0,
  today: "2026-11-29",
};

test("Belgrade goal pace remains arithmetic and never drives workout pace", () => {
  assert.equal(goalPaceSecondsPerKm(42.195, 260), 370);
  assert.equal(formatPace(370), "6:10 min/km");
  const plan = generatePekiPlan(reference);
  assert.equal(plan.profile.eventName, reference.eventName);
  assert.ok(plan.warnings.some((warning) => warning.includes("Goal pace")));
  assert.equal(plan.weeks.at(-1)?.phase, "race");
  assert.equal(plan.weeks.at(-1)?.workouts[0]?.date, reference.eventDate);
  assert.ok(plan.weeks.length >= 20 && plan.weeks.length <= 21);
  assert.ok(!JSON.stringify(plan.weeks).includes("6:10 min/km"));
});

test("personalized peak calculation is not capped at the old 35 percent", () => {
  const plan = generatePekiPlan(reference);
  assert.ok(plan.loadAssessment);
  assert.equal(plan.loadAssessment?.recentBaselineKm, 25);
  assert.ok((plan.loadAssessment?.calculatedPeakKm ?? 0) > 25 * 1.35);
  assert.ok((plan.loadAssessment?.calculatedPeakKm ?? 0) < 45, "unknown consistency stays cautious in this scenario");
  assert.equal(plan.loadAssessment?.confidence, "limited");
  const supportedHistory = estimatePeakWeeklyKm({
    ...reference,
    recentConsistencyWeeks: 12,
    recoveryBaseline: "fresh",
  }, 4);
  assert.ok(supportedHistory.peakKm >= 45 && supportedHistory.peakKm <= 50);
});

test("experience options are beginner, experienced, pro and legacy saved values remain readable", () => {
  assert.deepEqual(["beginner", "experienced", "pro"].map((x) => normalizeExperience(x)), ["beginner", "experienced", "pro"]);
  assert.equal(normalizeExperience("new"), "beginner");
  assert.equal(normalizeExperience("returning"), "beginner");
});

test("schedule respects chosen days, other sport and preferred long-run day", () => {
  const plan = generatePekiPlan(reference);
  const workouts = plan.weeks.flatMap((week) => week.workouts);
  assert.ok(workouts.every((item) => item.date >= reference.today));
  assert.ok(workouts.filter((item) => item.kind !== "race").every((item) => {
    const weekday = new Date(item.date + "T00:00:00Z").getUTCDay();
    return !reference.footballDays.includes(weekday);
  }));
  const longRuns = workouts.filter((item) => item.kind === "long");
  assert.ok(longRuns.every((item) => new Date(item.date + "T00:00:00Z").getUTCDay() === 0));
  assert.ok(plan.weeks.every((week) => week.plannedKm >= 0));
});

test("all planned weeks include a seven-day calendar with derived rest days", () => {
  const plan = generatePekiPlan(reference);
  const calendar = weekCalendar(plan.weeks[0]);
  assert.equal(calendar.length, 7);
  assert.ok(calendar.some((day) => day.rest));
  assert.ok(calendar.every((day) => Array.isArray(day.workouts)));
});

test("plan includes base, build, race-specific, peak, taper and race phases when preparation allows", () => {
  const plan = generatePekiPlan({ ...reference, recentConsistencyWeeks: 12 });
  const phases = new Set(plan.weeks.map((week) => week.phase));
  for (const phase of ["base", "build", "specific", "peak", "taper", "race"]) assert.ok(phases.has(phase), "missing phase " + phase);
  assert.ok(plan.weeks.some((week) => week.objective.includes("Recovery week")));
});

test("no performance data means effort guidance and no invented pace; supplied result is recorded", () => {
  const plan = generatePekiPlan(reference);
  assert.ok(plan.warnings.some((warning) => warning.includes("No recent performance")));
  assert.ok(plan.weeks.flatMap((week) => week.workouts).filter((workout) => workout.kind !== "race").every((workout) => workout.effort.includes("RPE")));
  const evidenced = generatePekiPlan({ ...reference, performanceDistanceKm: 10, performanceTimeMinutes: 52 });
  assert.ok(evidenced.loadAssessment?.explanation.includes("5:12 min/km"));
});

test("short preparation and sparse history are explicit and cautious", () => {
  const short = generatePekiPlan({ ...reference, eventDate: "2026-12-20" });
  assert.ok(short.warnings.some((warning) => warning.includes("short")));
  const noHistory = generatePekiPlan({ ...reference, currentWeeklyKm: 0, recentLongestKm: 0, experience: "beginner" });
  assert.ok(noHistory.warnings.some((warning) => warning.includes("limited")));
  assert.ok(noHistory.weeks.flatMap((week) => week.workouts).every((workout) => workout.kind !== "quality"));
});

test("validation rejects impossible dates, unsupported distances, incomplete performance and unavailable recovery schedule", () => {
  assert.throws(() => generatePekiPlan({ ...reference, eventDate: "2026-11-30" }), /two weeks/);
  assert.throws(() => generatePekiPlan({ ...reference, distanceKm: 8 }), /supported/);
  assert.throws(() => generatePekiPlan({ ...reference, trainingDays: [5, 1], footballDays: [5, 1] }), /at least two/);
  assert.throws(() => generatePekiPlan({ ...reference, currentWeeklyKm: 500 }), /between/);
  assert.throws(() => generatePekiPlan({ ...reference, performanceDistanceKm: 5 }), /both recent performance/);
  assert.throws(() => generatePekiPlan({ ...reference, longRunDay: 3 }), /available for running/);
});


test("other sport days and recovery change the estimate without converting to run distance", () => {
  const baseline = estimatePeakWeeklyKm({ ...reference, recentConsistencyWeeks: 10, recoveryBaseline: "normal" }, 4);
  const tired = estimatePeakWeeklyKm({ ...reference, recentConsistencyWeeks: 10, recoveryBaseline: "very_tired", otherSportDays: [1, 6] }, 3);
  assert.ok(tired.peakKm < baseline.peakKm);
  assert.equal(tired.baselineKm, baseline.baselineKm);
});

test("adaptation prioritizes pain, high fatigue, and missed workouts without stacking load", () => {
  const workout = generatePekiPlan(reference).weeks[0].workouts[0];
  assert.equal(coachAfterWorkout({ planned: workout, pain: "affects_workout" }).action, "stop_and_review");
  assert.equal(coachAfterWorkout({ planned: workout, recovery: "very_tired" }).action, "reduce_upcoming");
  assert.equal(coachAfterWorkout({ planned: workout, missed: true }).action, "keep_plan");
});

test("weekly report and race readiness avoid unsupported scores", () => {
  const plan = generatePekiPlan(reference);
  const week = plan.weeks[0];
  const summary = weeklySummary(week, week.workouts.map((item) => ({ ...item, status: "completed" })));
  assert.equal(summary.completedSessions, week.workouts.length);
  assert.equal(summary.completedKm, summary.plannedKm);
  assert.ok(!("score" in raceReadiness(plan, [], new Date("2026-11-29T12:00:00Z"))));
  assert.equal(raceReadiness(plan, [], new Date("2026-11-29T12:00:00Z")).category, "Noch nicht genug Daten");
});
