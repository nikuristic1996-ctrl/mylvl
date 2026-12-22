import test from "node:test";
import assert from "node:assert/strict";
import { previewPekiAdaptations as enginePreview } from "../shared/domain/peki/pekiAdaptation.ts";
import { analyzePekiTraining } from "../shared/domain/peki/pekiAnalysis.ts";

const today = "2026-12-07";
function activity(id, date, distance = 8, duration = 42) {
  return {
    id, date, type: "running", distance, duration, source: "manual",
    validationStatus: "user_confirmed", demo: false,
  };
}
function workout(id, date, kind = "easy", extra = {}) {
  return {
    id, date, week: 5, kind, title: `Workout ${id}`, distanceKm: kind === "long" ? 14 : 8,
    structure: "", effort: "Conversational effort", purpose: "Maintain aerobic development",
    status: "planned", ...extra,
  };
}
function plan(workouts = [workout("quality-next", "2026-12-09", "quality")], extra = {}) {
  return {
    engineVersion: "1.1.0", createdAt: "2026-10-01T10:00:00.000Z",
    profile: {
      eventName: "Spring race", eventDate: "2027-04-01", distanceKm: 21.0975, currentWeeklyKm: 30,
      recentLongestKm: 13, experience: "experienced", trainingDays: [1, 2, 3, 5, 6],
      footballDays: [], longRunDay: 6, recoveryBaseline: "normal",
    },
    weeks: [
      { number: 4, startsOn: "2026-11-16", endsOn: "2026-11-22", phase: "build", plannedKm: 28, objective: "Build", workouts: [] },
      { number: 5, startsOn: "2026-11-23", endsOn: "2026-11-29", phase: "build", plannedKm: 30, objective: "Build", workouts: [] },
      { number: 6, startsOn: "2026-11-30", endsOn: "2026-12-06", phase: "build", plannedKm: 30, objective: "Build", workouts: [] },
      { number: 7, startsOn: "2026-12-07", endsOn: "2026-12-13", phase: "build", plannedKm: 32, objective: "Build", workouts },
    ],
    warnings: [], adjustments: [], ...extra,
  };
}
function analysis(overrides = {}) {
  return {
    generatedAt: "2026-12-07T12:00:00.000Z", windowStart: "2026-10-12", windowEnd: "2026-12-06",
    trustedRunCount: 4, contextOnlyRunCount: 0, unusableRunCount: 0, duplicateInputCount: 0,
    weeks: [], weeklyVolumeTrend: { direction: "stable", changePercent: 1, quality: "trusted" },
    calculatedPaceTrend: { direction: "stable", changePercent: 0, quality: "trusted" },
    longRunTrend: { direction: "stable", changePercent: 0, quality: "trusted" },
    observedRunsPerActiveWeek: 3, longestRecordedRun: { distanceKm: 13, date: "2026-11-28" },
    medianRecordedAverageHeartRateBpm: null, heartRateSampleCount: 0,
    planCheckIn: { completed: 8, missed: 0, stillPlanned: 2 },
    feedback: { sampleCount: 0, medianRpe: null, painReports: 0, veryTiredReports: 0 },
    scheduledAdditionalSportDaysPerWeek: 0, additionalSportSessionCount: 0,
    goal: { distanceKm: 21.0975, daysRemaining: 115 },
    dataQuality: { weeklyLoad: "trusted", weeklyLoadWarnings: [], latestRunDate: "2026-12-06" },
    evidence: [], limitations: [], ...overrides,
  };
}
const baselineRuns = () => [
  activity("baseline-1", "2026-10-14", 8, 42),
  activity("baseline-2", "2026-10-28", 8, 42),
  activity("baseline-3", "2026-11-11", 8, 42),
  activity("baseline-4", "2026-11-25", 8, 42),
];
function runPreview(extraActivities, inputAnalysis, paceInput, planInput, asOf) {
  const all = [...baselineRuns(), ...extraActivities];
  const count = all.filter((run) => {
    const day = String(run.date).slice(0, 10);
    return run.type === "running" && day >= inputAnalysis.windowStart && day <= inputAnalysis.windowEnd &&
      run.validationStatus === "user_confirmed" && run.source === "manual" &&
      Number.isFinite(run.distance) && run.distance >= 0.2 &&
      Number.isFinite(run.duration) && run.duration > 0;
  }).length;
  const consistentAnalysis = {
    ...inputAnalysis,
    trustedRunCount: inputAnalysis.trustedRunCount === 4 ? count : inputAnalysis.trustedRunCount,
  };
  return enginePreview(all, consistentAnalysis, paceInput, planInput, asOf);
}
const pace = (status = "estimated") => ({
  status, reason: status === "estimated" ? "ready" : "missing_performance",
  zones: [{ id: "tempo", pace: status === "estimated" ? { minSecondsPerKm: 300, maxSecondsPerKm: 315 } : null }],
});

test("stable training returns an explainable no-change result", () => {
  const result = runPreview([], analysis(), pace(), plan(), "2026-12-07T12:00:00Z");
  assert.equal(result.status, "no_change");
  assert.match(result.reasonKey, /stable/i);
  assert.equal(result.canApply, false);
});

test("repeated comparable pace improvement proposes estimated pace guidance, not plan mutation", () => {
  const p = plan();
  const before = structuredClone(p);
  const result = runPreview([], analysis({
    calculatedPaceTrend: { direction: "down", changePercent: -4, quality: "trusted" },
  }), pace(), p, "2026-12-07T12:00:00Z");
  assert.equal(result.status, "proposals");
  assert.equal(result.proposals[0].action, "refresh_pace");
  assert.deepEqual(result.proposals[0].after.paceSecondsPerKm, { min: 300, max: 315 });
  assert.ok(result.proposals[0].evidenceClaimIds.includes("pace-no-prescription"));
  assert.deepEqual(p, before);
});

test("two manageable, linked long runs support only a small base/build option without wearables", () => {
  const completed1 = workout("long-1", "2026-11-14", "long", {
    week: 4, status: "completed", linkedActivityId: "run-long-1", distanceKm: 12,
    feedback: { rpe: 5, recovery: "normal", pain: "none", savedAt: "2026-11-14T12:00:00Z" },
  });
  const completed2 = workout("long-2", "2026-11-21", "long", {
    week: 5, status: "completed", linkedActivityId: "run-long-2", distanceKm: 13,
    feedback: { rpe: 6, recovery: "fresh", pain: "none", savedAt: "2026-11-21T12:00:00Z" },
  });
  const next = workout("long-next", "2026-12-12", "long");
  next.week = 7;
  const p = plan([next]);
  p.weeks[0].workouts.push(completed1);
  p.weeks[1].workouts.push(completed2);
  const runs = [activity("run-long-1", "2026-11-14", 12, 70), activity("run-long-2", "2026-11-21", 13, 76)];
  const result = runPreview(runs, analysis(), pace("effort_fallback"), p, "2026-12-07T12:00:00Z");
  assert.equal(result.proposals[0]?.action, "progress_long_run");
  assert.equal(result.proposals[0]?.after.distanceKm, 14.4);
  assert.ok(result.proposals[0].heuristicKeys[0].includes("not a universal"));
});

test("taper or near-race weeks block volume progression", () => {
  const completed = (id, date, week, runId, distance) => workout(id, date, "long", {
    week, status: "completed", linkedActivityId: runId,
    feedback: { rpe: 5, recovery: "normal", pain: "none", savedAt: date + "T12:00:00Z" },
    distanceKm: distance,
  });
  const next = workout("long-next", "2026-12-12", "long");
  next.week = 7;
  const p = plan([next]);
  p.profile.eventDate = "2026-12-20";
  p.weeks[0].workouts.push(completed("long1", "2026-11-14", 4, "r1", 12));
  p.weeks[1].workouts.push(completed("long2", "2026-11-21", 5, "r2", 13));
  const result = runPreview([activity("r1", "2026-11-14", 12), activity("r2", "2026-11-21", 13)], analysis(), pace(), p);
  assert.equal(result.proposals.some((item) => item.action === "progress_long_run"), false);
});

test("repeated high RPE or very-tired feedback reduces a future hard session conservatively", () => {
  const p = plan();
  p.weeks[0].workouts.push(workout("hard1", "2026-11-28", "quality", {
    week: 4, status: "completed", feedback: { rpe: 9, recovery: "tired", pain: "none", savedAt: "2026-11-28T10:00:00Z" },
  }));
  p.weeks[1].workouts.push(workout("hard2", "2026-12-02", "quality", {
    week: 6, status: "completed", feedback: { rpe: 8, recovery: "normal", pain: "none", savedAt: "2026-12-02T10:00:00Z" },
  }));
  const result = runPreview([], analysis(), pace(), p, "2026-12-07T12:00:00Z");
  assert.equal(result.proposals[0]?.action, "reduce_effort");
  assert.equal(result.proposals[0]?.after.distanceKm, 6.8);
  assert.equal(result.proposals[0]?.after.date, "2026-12-09");
});

test("pain feedback takes priority over pace improvement and suggests rest without diagnosis", () => {
  const p = plan();
  p.weeks[1].workouts.push(workout("pain", "2026-12-04", "long", {
    week: 6, status: "completed",
    feedback: { rpe: 5, recovery: "normal", pain: "affects_workout", savedAt: "2026-12-06T10:00:00Z" },
  }));
  const result = runPreview([], analysis({
    calculatedPaceTrend: { direction: "down", changePercent: -5, quality: "trusted" },
  }), pace(), p, "2026-12-07T12:00:00Z");
  assert.equal(result.proposals[0]?.action, "rest_for_pain");
  assert.equal(result.proposals[0]?.after.distanceKm, 0);
  assert.ok(!result.proposals.some((item) => item.action === "refresh_pace"));
  assert.ok(result.proposals[0].heuristicKeys[0].includes("not a diagnosis"));
});

// Running Only (E-RO1, rule version 6.11.0): formerly "recent football near a hard workout lowers effort" (S-3). The
// 48-hour football/soccer/futsal signal is removed: a recorded non-running activity yields exactly the result of the
// same input without it; it only changes the input fingerprint (staleness of an open preview).
test("RO-E: a recent football, soccer or futsal activity no longer creates account_for_sport or a recovery signal", () => {
  const now = "2026-12-07T12:00:00Z";
  const without = runPreview([], analysis(), pace(), plan(), now);
  const shape = (result) => ({ status: result.status, reason: result.reason, proposals: result.proposals.map((p) => ({ action: p.action, target: p.targetWorkoutId, before: p.before, after: p.after })) });
  for (const type of ["football", "soccer", "futsal", "Fussball"]) {
    const sport = { id: "sport-" + type, date: "2026-12-07T10:00:00Z", type, source: "manual", validationStatus: "user_confirmed" };
    const result = runPreview([sport], analysis(), pace(), plan(), now);
    assert.deepEqual(shape(result), shape(without), type);
    assert.equal(result.proposals.some((p) => p.action === "account_for_sport"), false, type);
    assert.equal(result.proposals.every((p) => p.ruleVersion === "6.11.0"), true);
  }
});

test("missed workload is not caught up; crowded remaining sessions can move only an easy session", () => {
  const miss = workout("missed", "2026-11-30", "quality", { week: 6, status: "missed" });
  const easy = workout("easy", "2026-12-02", "easy", { week: 6 });
  const quality = workout("hard", "2026-12-03", "quality", { week: 6 });
  const p = plan([easy, quality]);
  p.profile.trainingDays = [1, 3, 5, 6];
  p.weeks[2].workouts.push(miss);
  const result = runPreview([], analysis(), pace(), p, "2026-12-01T12:00:00Z");
  assert.equal(result.proposals[0]?.action, "redistribute_remaining");
  assert.equal(result.proposals[0]?.after.distanceKm, easy.distanceKm);
  assert.equal(result.proposals[0]?.after.date, "2026-12-05");
  assert.equal(result.proposals[0]?.after.distanceKm, result.proposals[0]?.before.distanceKm);
});

test("incomplete, duplicate, contradictory or stale analysis never yields an adjustment", () => {
  const variants = [
    { trustedRunCount: 2 },
    { contextOnlyRunCount: 1 },
    { unusableRunCount: 1 },
    { duplicateInputCount: 1 },
    { dataQuality: { weeklyLoad: "context_only", weeklyLoadWarnings: ["conflict"], latestRunDate: null } },
    { calculatedPaceTrend: { direction: "down", changePercent: -7, quality: "context_only" } },
  ];
  for (const override of variants) {
    const result = runPreview([], analysis(override), pace(), plan(), "2026-12-07T12:00:00Z");
    assert.ok(result.status === "insufficient_data" || result.status === "no_change");
    assert.equal(result.proposals.length, 0);
  }
});

test("analysis counts must match the supplied trusted activities and duplicate IDs block suggestions", () => {
  const one = activity("one-run", "2026-12-06", 8, 40);
  const mismatch = enginePreview([one], analysis(), pace(), plan(), "2026-12-07T12:00:00Z");
  assert.equal(mismatch.status, "insufficient_data");
  const duplicate = enginePreview([one, { ...one }], analysis({
    trustedRunCount: 2,
  }), pace(), plan(), "2026-12-07T12:00:00Z");
  assert.equal(duplicate.status, "insufficient_data");
  assert.equal(duplicate.proposals.length, 0);
});

test("missing wearable metrics are neutral and do not block a data-supported suggestion", () => {
  const runs = [
    activity("run-a", "2026-11-14", 12, 70),
    activity("run-b", "2026-11-21", 13, 76),
  ];
  assert.ok(runs.every((run) => run.providerDetails === undefined));
  const p = plan();
  p.weeks[0].workouts.push(workout("done-a", "2026-11-14", "long", {
    week: 4, status: "completed", linkedActivityId: "run-a", distanceKm: 12,
    feedback: { rpe: 5, recovery: "normal", pain: "none", savedAt: "2026-11-14T12:00:00Z" },
  }));
  p.weeks[1].workouts.push(workout("done-b", "2026-11-21", "long", {
    week: 5, status: "completed", linkedActivityId: "run-b", distanceKm: 13,
    feedback: { rpe: 6, recovery: "normal", pain: "none", savedAt: "2026-11-21T12:00:00Z" },
  }));
  const next = workout("long-next", "2026-12-12", "long");
  next.week = 7;
  p.weeks[3].workouts.push(next);
  const result = runPreview(runs, analysis(), pace("effort_fallback"), p, "2026-12-07T12:00:00Z");
  assert.equal(result.proposals[0]?.action, "progress_long_run");
});

test("reprocessing identical inputs returns the same idempotency key and a reviewed history draft", () => {
  const p = plan();
  const first = runPreview([], analysis({
    calculatedPaceTrend: { direction: "down", changePercent: -4, quality: "trusted" },
  }), pace(), p, "2026-12-07T12:00:00Z");
  const again = runPreview([], analysis({
    calculatedPaceTrend: { direction: "down", changePercent: -4, quality: "trusted" },
  }), pace(), p, "2026-12-07T12:00:00Z");
  assert.equal(first.proposals[0].idempotencyKey, again.proposals[0].idempotencyKey);
  assert.equal(first.proposals[0].historyDraft.id, first.proposals[0].idempotencyKey);
  assert.equal(first.proposals[0].basePlanVersion, p.createdAt);
  assert.equal(first.proposals[0].targetStatusAtPreview, "planned");
  p.adjustments.push(first.proposals[0].historyDraft);
  const alreadyApplied = runPreview([], analysis({
    calculatedPaceTrend: { direction: "down", changePercent: -4, quality: "trusted" },
  }), pace(), p, "2026-12-07T12:00:00Z");
  assert.equal(alreadyApplied.proposals.length, 0);
});

test("completed workouts are never selected and preview does not mutate any input", () => {
  const done = workout("done-quality", "2026-12-05", "quality", { week: 6, status: "completed" });
  const next = workout("next-quality", "2026-12-09", "quality");
  const p = plan([done, next]);
  const beforePlan = structuredClone(p);
  const data = [activity("one", "2026-12-06", 8, 36)];
  const beforeData = structuredClone(data);
  const result = runPreview(data, analysis({
    calculatedPaceTrend: { direction: "down", changePercent: -5, quality: "trusted" },
  }), pace(), p, "2026-12-07T12:00:00Z");
  assert.ok(result.proposals.every((item) => item.targetWorkoutId !== "done-quality"));
  assert.deepEqual(p, beforePlan);
  assert.deepEqual(data, beforeData);
  assert.equal(result.canApply, false);
});


test("existing analysis can drive the preview without any wearable metrics", () => {
  const activities = [];
  const start = new Date("2026-10-12T00:00:00.000Z");
  for (let week = 0; week < 8; week++) {
    for (const weekday of [1, 3, 5]) {
      const date = new Date(start.getTime() + (week * 7 + weekday) * 86_400_000);
      activities.push(activity(`manual-${week}-${weekday}`, date.toISOString().replace("00:00:00.000Z", "12:00:00.000Z"), 8 + (weekday === 5 ? 2 : 0), 42 + (weekday === 5 ? 10 : 0)));
    }
  }
  const actualAnalysis = analyzePekiTraining(activities, plan(), "2026-12-07T12:00:00.000Z");
  assert.equal(actualAnalysis.trustedRunCount, 24);
  assert.equal(actualAnalysis.contextOnlyRunCount, 0);
  assert.equal(actualAnalysis.dataQuality.weeklyLoad, "trusted");
  assert.ok(activities.every((run) => run.providerDetails === undefined));
  const result = enginePreview(activities, actualAnalysis, pace("effort_fallback"), plan(), "2026-12-07T12:00:00.000Z");
  assert.equal(result.status, "no_change");
  assert.equal(result.canApply, false);
});

test("beginner time-based run-walk plans can progress by bounded time without invented pace", () => {
  const completedLong = (id, date) => workout(id, date, "long", {
    week: date === "2026-11-14" ? 4 : 5, status: "completed", distanceKm: 0, durationMinutes: 30,
    runWalkIntervals: "2 min run / 1 min walk",
    feedback: { rpe: 5, recovery: "normal", pain: "none", savedAt: date + "T12:00:00Z" },
  });
  const next = workout("time-long-next", "2026-12-12", "long", {
    distanceKm: 0, durationMinutes: 30, runWalkIntervals: "2 min run / 1 min walk",
  });
  const p = plan([next]);
  p.profile.experience = "beginner";
  p.profile.currentWeeklyKm = 0;
  p.weeks[0].workouts.push(completedLong("time-long-1","2026-11-14"));
  p.weeks[1].workouts.push(completedLong("time-long-2","2026-11-21"));
  const result = runPreview([], analysis({ trustedRunCount: 0, dataQuality: { weeklyLoad: "unusable", weeklyLoadWarnings: [], latestRunDate: null } }), pace("effort_fallback"), p, "2026-12-07T12:00:00Z");
  assert.equal(result.proposals[0]?.action, "progress_long_run");
  assert.equal(result.proposals[0]?.after.distanceKm, 0);
  assert.equal(result.proposals[0]?.after.durationMinutes, 33);
  assert.equal(result.proposals[0]?.after.runWalkIntervals, "2 min run / 1 min walk");
  assert.equal(result.proposals[0]?.after.paceSecondsPerKm, undefined);
});
