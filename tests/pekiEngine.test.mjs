import assert from "node:assert/strict";
import test from "node:test";
import { coachAfterWorkout, estimatePeakWeeklyKm, formatPace, generatePekiPlan, goalPaceSecondsPerKm, normalizeExperience, raceReadiness, weekCalendar, weeklySummary } from "../shared/domain/peki/pekiEngine.ts";
import { decodePekiState } from "../shared/domain/peki/pekiState.ts";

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

test("calendar weeks run Monday to Sunday and mark partial start and race-week boundaries", () => {
  const plan = generatePekiPlan(reference);
  assert.ok(plan.weeks.every((week) => new Date(week.startsOn + "T00:00:00Z").getUTCDay() === 1));
  assert.ok(plan.weeks.every((week) => new Date(week.endsOn + "T00:00:00Z").getUTCDay() === 0));
  const first = weekCalendar(plan.weeks[0]);
  assert.equal(first.length, 7);
  assert.deepEqual(first.map((day) => new Date(day.date + "T00:00:00Z").getUTCDay()), [1, 2, 3, 4, 5, 6, 0]);
  assert.ok(first.slice(0, 6).every((day) => !day.inPlan && day.boundary === "before"));
  assert.equal(first[6].inPlan, true);
  assert.ok(first.some((day) => day.rest));
  for (const week of plan.weeks) {
    for (const workout of week.workouts) {
      assert.ok(weekCalendar(week).some((day) => day.date === workout.date && day.workouts.some((item) => item.id === workout.id)), "workout must remain visible: " + workout.id);
    }
  }
  const midweekRace = generatePekiPlan({ ...reference, eventDate: "2027-04-14" });
  const raceWeek = midweekRace.weeks.at(-1);
  assert.equal(raceWeek?.workouts[0]?.date, "2027-04-14");
  assert.equal(raceWeek?.planEndsOn, "2027-04-14");
  assert.deepEqual(weekCalendar(raceWeek).filter((day) => day.boundary === "after").map((day) => day.date), ["2027-04-15", "2027-04-16", "2027-04-17", "2027-04-18"]);
  assert.ok(weekCalendar(raceWeek).find((day) => day.date === "2027-04-14")?.workouts.some((item) => item.kind === "race"));
});

test("complete completion RPC response is parsed, shown immediately, and survives a state reload", () => {
  const historyPlan = { engineVersion: "1.0.0", createdAt: "2026-10-01T00:00:00.000Z", profile: {}, weeks: [], adjustments: [] };
  const serverResponse = {
    schemaVersion: 1,
    plan: {
      engineVersion: "1.1.0",
      createdAt: "2026-11-29T00:00:00.000Z",
      profile: { eventName: "Test race" },
      weeks: [{ number: 1, startsOn: "2026-11-23", endsOn: "2026-11-29", phase: "build", plannedKm: 7.5, objective: "Keep this", workouts: [
        { id: "w1", date: "2026-11-26", status: "completed", linkedActivityId: "activity-1", feedback: { rpe: 6, recovery: "normal", pain: "none", savedAt: "2026-11-29T00:00:00.000Z" }, title: "Preserve server completion" },
        { id: "w2", date: "2026-11-28", status: "planned", title: "Unchanged workout" },
      ] }],
      adjustments: [{ id: "server-adjustment", reason: "server-owned" }],
    },
    history: [historyPlan],
  };
  const immediatelyDisplayed = decodePekiState(serverResponse);
  assert.ok(immediatelyDisplayed);
  assert.equal(immediatelyDisplayed.schemaVersion, 1);
  assert.equal(immediatelyDisplayed.plan.weeks[0].workouts[0].status, "completed");
  assert.equal(immediatelyDisplayed.plan.weeks[0].workouts[0].linkedActivityId, "activity-1");
  assert.equal(immediatelyDisplayed.plan.weeks[0].workouts[1].status, "planned");
  assert.deepEqual(immediatelyDisplayed.plan.adjustments, serverResponse.plan.adjustments);
  assert.deepEqual(immediatelyDisplayed.history, serverResponse.history);

  const reloaded = decodePekiState(JSON.parse(JSON.stringify(immediatelyDisplayed)));
  assert.deepEqual(reloaded, immediatelyDisplayed);
  assert.equal(reloaded.plan.weeks[0].workouts.filter((item) => item.linkedActivityId === "activity-1").length, 1);
  assert.equal(reloaded.history.length, 1);
  assert.equal(decodePekiState({ schemaVersion: 1, plan: { weeks: [] }, history: "not-an-array" }), null);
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
  // Running Only (1.3.0): football on every training day is no longer refused ("Keep at least two training days clear
  // of football …" is removed); the historical fields are ignored and the plan equals the plan without them.
  const strip = (p) => ({ ...p, planId: "-", createdAt: "-" });
  assert.deepEqual(strip(generatePekiPlan({ ...reference, footballDays: reference.trainingDays, otherSportDays: [0], footballMatchDays: [2], otherSportLabel: "x" })), strip(generatePekiPlan(reference)));
  assert.throws(() => generatePekiPlan({ ...reference, trainingDays: [5] }), /two and six/);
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


test("new beginner receives a conservative time-based run-walk plan without invented pace or distance", () => {
  const plan = generatePekiPlan({
    eventName: "First 5k", eventDate: "2027-03-14", distanceKm: 5,
    currentWeeklyKm: 0, recentLongestKm: 0, experience: "beginner",
    trainingDays: [1, 3, 5], footballDays: [], today: "2026-12-07",
  });
  const sessions = plan.weeks.flatMap((week) => week.workouts).filter((workout) => workout.kind !== "race");
  assert.ok(sessions.length > 2);
  assert.ok(sessions.every((workout) => workout.distanceKm === 0));
  assert.ok(sessions.every((workout) => workout.durationMinutes >= 15 && workout.durationMinutes <= 30));
  assert.ok(sessions.every((workout) => workout.runWalkIntervals?.includes("1 minute")));
  assert.equal(plan.loadAssessment.calculatedPeakKm, 0);
  assert.equal(plan.loadAssessment.recentBaselineKm, 0);
  assert.ok(plan.warnings.some((warning) => warning.includes("No reliable current running base")));
  assert.equal(plan.racePaceSecondsPerKm, undefined);
});

test("experienced runner without a watch can use recent self-reported base without using goal time as fitness", () => {
  const profile = {
    eventName: "10k", eventDate: "2027-04-18", distanceKm: 10, goalTimeMinutes: 40,
    currentWeeklyKm: 18, recentLongestKm: 11, recentConsistencyWeeks: 10, experience: "experienced",
    trainingDays: [1, 3, 5], footballDays: [], today: "2026-12-07",
    performanceResults: [{ distanceKm: 5, timeMinutes: 24, date: "2026-11-20", kind: "training_test", source: "self_reported" }],
    easyPaceSecondsPerKm: 390, easyPaceDate: "2026-11-30",
  };
  const plan = generatePekiPlan(profile);
  assert.equal(plan.loadAssessment.recentBaselineKm, 18);
  assert.equal(plan.profile.performanceDistanceKm, 5);
  assert.equal(plan.profile.performanceTimeMinutes, 24);
  assert.equal(plan.profile.performanceResults[0].source, "self_reported");
  assert.equal(plan.profile.performanceResults[0].kind, "training_test");
  assert.ok(plan.warnings.some((warning) => warning.includes("self-reported")));
  assert.ok(!JSON.stringify(plan.weeks).includes("40 min/km"));
});

test("trusted recent activity history replaces reported load only after quality threshold", () => {
  const profile = {
    eventName: "10k", eventDate: "2027-04-18", distanceKm: 10,
    currentWeeklyKm: 12, recentLongestKm: 6, experience: "experienced",
    trainingDays: [1, 3, 5], footballDays: [], today: "2026-12-07",
    observedTraining: { weeklyKm: 20, longestKm: 14, runCount: 6, distinctWeeks: 4, asOf: "2026-12-07", quality: "trusted" },
  };
  const plan = generatePekiPlan(profile);
  assert.equal(plan.loadAssessment.recentBaselineKm, 20);
  assert.equal(plan.profile.observedTraining.runCount, 6);
  const stale = generatePekiPlan({ ...profile, observedTraining: { ...profile.observedTraining, asOf: "2026-10-01" } });
  assert.equal(stale.loadAssessment.recentBaselineKm, 12);
  assert.equal(stale.profile.observedTraining, undefined);
});

test("self-reported best times remain distinct, dated, and optional", () => {
  const base = { ...reference, eventDate: "2027-04-18", today: "2026-12-07", performanceResults: [
    { distanceKm: 5, timeMinutes: 24, date: "2026-11-20", kind: "race_best", source: "self_reported" },
    { distanceKm: 10, timeMinutes: 52, date: "2026-10-10", kind: "training_test", source: "self_reported" },
    { distanceKm: 21.0975, timeMinutes: 120, date: "2026-09-10", kind: "race_best", source: "self_reported" },
    { distanceKm: 42.195, timeMinutes: 250, date: "2026-08-10", kind: "race_best", source: "self_reported" },
  ] };
  const plan = generatePekiPlan(base);
  assert.equal(plan.profile.performanceDistanceKm, 5);
  assert.equal(plan.profile.performanceResults.length, 4);
  assert.equal(plan.profile.performanceResults[1].kind, "training_test");
  assert.throws(() => generatePekiPlan({ ...base, performanceResults: [{ ...base.performanceResults[0], date: "2028-01-01" }] }), /past date/);
  assert.throws(() => generatePekiPlan({ ...base, easyPaceSecondsPerKm: 30 }), /Known easy pace/);
});


test("recent self-reported easy pace is shown only as context on easy sessions", () => {
  const plan = generatePekiPlan({ ...reference, today: "2026-12-07", easyPaceSecondsPerKm: 390, easyPaceDate: "2026-11-10" });
  const easy = plan.weeks.flatMap((week) => week.workouts).filter((workout) => workout.kind === "easy" || workout.kind === "long");
  assert.ok(easy.some((workout) => workout.selfReportedEasyPaceSecondsPerKm === 390));
  const stale = generatePekiPlan({ ...reference, today: "2026-12-07", easyPaceSecondsPerKm: 390, easyPaceDate: "2026-06-01" });
  assert.ok(stale.weeks.flatMap((week) => week.workouts).every((workout) => workout.selfReportedEasyPaceSecondsPerKm === undefined));
});
