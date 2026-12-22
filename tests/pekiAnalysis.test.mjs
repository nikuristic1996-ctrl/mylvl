import test from "node:test";
import assert from "node:assert/strict";
import { analyzePekiTraining } from "../shared/domain/peki/pekiAnalysis.ts";

const AS_OF = "2026-12-07T12:00:00+01:00";
const BASE_START = new Date("2026-10-13T12:00:00Z");

function run(id, date, distance, paceMinutes, overrides = {}) {
  return {
    id, type: "Running", date, duration: distance * paceMinutes, distance,
    xp: 0, source: "provider", validationStatus: "provider_verified",
    providerDetails: {
      timerDurationSeconds: distance * paceMinutes * 60,
      elapsedDurationSeconds: distance * paceMinutes * 60,
      movingDurationSeconds: distance * paceMinutes * 60,
      paceSecondsPerKm: paceMinutes * 60, averageHeartRateBpm: 150,
      maximumHeartRateBpm: 170, caloriesKcal: 500, elevationGainMeters: 0,
      averageCadenceStepsPerMinute: 165, dataQuality: "complete",
      awardStatus: "not_eligible", awardReason: null, possibleDuplicateCount: 0,
    },
    ...overrides,
  };
}

function activityFixture({ earlierPace = 6.5, recentPace = 6.5, earlierDistances = [4, 5, 8], recentDistances = [4, 5, 8] } = {}) {
  const activities = [];
  for (let week = 0; week < 8; week++) {
    const weekStart = new Date(BASE_START.getTime() + week * 7 * 86_400_000);
    const distances = week < 4 ? earlierDistances : recentDistances;
    const pace = week < 4 ? earlierPace : recentPace;
    distances.forEach((distance, index) => {
      const date = new Date(weekStart.getTime() + index * 2 * 86_400_000);
      activities.push(run(`w${week}-r${index}`, date.toISOString(), distance, pace));
    });
  }
  return activities;
}

const planFixture = () => ({
  profile: { eventDate: "2027-01-31", distanceKm: 21.1, goalTimeMinutes: 125, footballDays: [2], otherSportDays: [5] },
  weeks: [{ workouts: [
    { id: "done", date: "2026-11-30", status: "completed", feedback: { rpe: 6, recovery: "normal", pain: "none" } },
    { id: "missed", date: "2026-12-01", status: "missed", feedback: { rpe: 8, recovery: "very_tired", pain: "mild" } },
    { id: "planned", date: "2026-12-02", status: "planned" },
  ] }],
});

test("reports positive, negative and broadly stable comparable pace trends", () => {
  const positive = analyzePekiTraining(activityFixture({ earlierPace: 6.5, recentPace: 5.9 }), null, AS_OF);
  const negative = analyzePekiTraining(activityFixture({ earlierPace: 5.9, recentPace: 6.5 }), null, AS_OF);
  const stable = analyzePekiTraining(activityFixture({ earlierPace: 6.5, recentPace: 6.55 }), null, AS_OF);
  assert.equal(positive.calculatedPaceTrend.direction, "down");
  assert.equal(negative.calculatedPaceTrend.direction, "up");
  assert.equal(stable.calculatedPaceTrend.direction, "stable");
});

test("weekly volume and long-run trends use medians across multiple weeks", () => {
  const data = activityFixture({ earlierDistances: [3, 4, 8], recentDistances: [4, 5, 10] });
  const result = analyzePekiTraining(data, null, AS_OF);
  assert.equal(result.weeklyVolumeTrend.direction, "up");
  assert.equal(result.longRunTrend.direction, "up");
  assert.equal(result.weeks.length, 8);
  assert.equal(result.weeks[0].distanceKm, 15);
  assert.equal(result.weeks[7].longestRunKm, 10);
});

test("a single unusual pace does not determine the trend", () => {
  const data = activityFixture({ earlierPace: 6.3, recentPace: 6.3 });
  data[data.length - 1].duration = 8 * 5.0;
  const result = analyzePekiTraining(data, null, AS_OF);
  assert.equal(result.calculatedPaceTrend.direction, "stable");
});

test("insufficient data and invalid, conflicting, duplicate or unconfirmed entries are conservative", () => {
  const partialBase = run("partial", "2026-12-01T12:00:00Z", 5, 6);
  const unconfirmed = run("unconfirmed", "2026-12-02T12:00:00Z", 5, 6, { source: "manual", validationStatus: "unverified" });
  const duplicateBase = run("same-id", "2026-12-03T12:00:00Z", 5, 6, { source: "manual", validationStatus: "unverified" });
  const data = [
    { ...partialBase, providerDetails: { ...partialBase.providerDetails, dataQuality: "partial", averageHeartRateBpm: 260 } },
    unconfirmed,
    run("invalid", "2026-12-03T12:00:00Z", 150, 6),
    run("missing", "2026-12-04T12:00:00Z", undefined, 6),
    run("bad-date", "not-a-date", 5, 6),
    duplicateBase,
    { ...duplicateBase, date: "2026-12-05T12:00:00Z" },
    run("future", "2026-12-09T12:00:00Z", 5, 6),
  ];
  const result = analyzePekiTraining(data, null, AS_OF);
  assert.equal(result.calculatedPaceTrend.direction, "insufficient");
  assert.equal(result.calculatedPaceTrend.quality, "context_only");
  assert.equal(result.contextOnlyRunCount, 3);
  assert.equal(result.unusableRunCount, 3);
  assert.equal(result.duplicateInputCount, 1);
  assert.equal(result.medianRecordedAverageHeartRateBpm, null);
  assert.equal(result.weeks.length, 8);
  assert.ok(result.weeks.every((week) => week.distanceKm === null));
});

test("missing timestamps and timestamps outside the completed analysis window are not projected into history", () => {
  const data = [run("bad-date", "not-a-date", 5, 6), run("outside", "2026-10-01T12:00:00Z", 5, 6)];
  const result = analyzePekiTraining(data, null, AS_OF);
  assert.equal(result.trustedRunCount, 0);
  assert.equal(result.weeks.reduce((sum, week) => sum + week.runCount, 0), 0);
  assert.ok(result.weeks.every((week) => week.distanceKm === null));
});

test("plan statuses, feedback and goal are read without mutating saved plan; other sports are not counted (Running Only)", () => {
  const activities = activityFixture();
  activities.push({
    id: "cycle", type: "Cycling", date: "2026-12-02T12:00:00Z", duration: 50, distance: 15, xp: 0, source: "manual",
  });
  const plan = planFixture();
  const before = structuredClone(plan);
  const result = analyzePekiTraining(activities, plan, AS_OF);
  assert.deepEqual(result.planCheckIn, { completed: 1, missed: 1, stillPlanned: 1 });
  assert.equal(result.feedback.sampleCount, 2);
  assert.equal(result.feedback.medianRpe, 7);
  assert.equal(result.feedback.painReports, 1);
  assert.equal(result.feedback.veryTiredReports, 1);
  // Running Only (E-K1): no other-sport counts in the active analysis, neither scheduled days nor recorded sessions.
  assert.equal("scheduledAdditionalSportDaysPerWeek" in result, false);
  assert.equal("additionalSportSessionCount" in result, false);
  const withoutCycle = analyzePekiTraining(activityFixture(), plan, AS_OF);
  assert.deepEqual({ ...result, generatedAt: 0 }, { ...withoutCycle, generatedAt: 0 }, "a non-running activity does not change the analysis");
  assert.equal(result.goal.distanceKm, 21.1);
  assert.equal(result.goal.daysRemaining, 55);
  assert.deepEqual(plan, before);
});

test("relevant summaries cite existing evidence and expose explicit limitations", () => {
  const result = analyzePekiTraining(activityFixture(), planFixture(), AS_OF);
  assert.ok(result.evidence.some((entry) => entry.claimId === "progressive-load-individual" && entry.sources.length > 0));
  assert.equal(result.evidence.some((entry) => entry.claimId === "football-load"), false, "Running Only: no football evidence for stored football days");
  assert.ok(result.evidence.some((entry) => entry.claimId === "race-preparation-cautious"));
  assert.ok(result.limitations.some((entry) => entry.includes("diagnose fatigue")));
  assert.ok(result.limitations.some((entry) => entry.includes("Running Only")));
});
