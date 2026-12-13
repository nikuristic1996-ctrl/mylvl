import test from "node:test";
import assert from "node:assert/strict";
import { previewPekiAdaptations, preparePekiAppliedState } from "../shared/domain/peki/pekiAdaptation.ts";

const now = "2026-12-07T12:00:00.000Z";
const feedback = (date, pain = "affects_workout") => ({
  rpe: 5, recovery: "normal", pain, savedAt: date + "T12:00:00.000Z",
});
function plan({ timeBased = false, auto = true } = {}) {
  const target = {
    id: "future-quality", date: "2026-12-09", week: 7, kind: "quality", title: "Quality",
    distanceKm: timeBased ? 0 : 8, ...(timeBased ? { durationMinutes: 30, runWalkIntervals: "2 min run / 1 min walk" } : { durationMinutes: 42 }),
    structure: "Intervals", effort: "Hard", purpose: "Training", status: "planned",
  };
  const past = {
    id: "completed-quality", date: "2026-12-04", week: 6, kind: "quality", title: "Completed",
    distanceKm: 5, structure: "Easy", effort: "Easy", purpose: "Training", status: "completed",
    feedback: feedback("2026-12-06"),
  };
  return {
    engineVersion: "1.1", createdAt: "2026-10-01T10:00:00.000Z",
    profile: { eventName: "Race", eventDate: "2027-04-01", distanceKm: 21.0975, currentWeeklyKm: 0,
      recentLongestKm: 0, experience: "beginner", trainingDays: [1,3,5], footballDays: [],
      automaticAdaptationEnabled: auto },
    weeks: [
      { number: 6, startsOn: "2026-11-30", endsOn: "2026-12-06", phase: "base", plannedKm: 5, objective: "Base", workouts: [past] },
      { number: 7, startsOn: "2026-12-07", endsOn: "2026-12-13", phase: "base", plannedKm: timeBased ? 0 : 8, objective: "Base", workouts: [target] },
    ], warnings: [], adjustments: [],
  };
}
function analysis() {
  return {
    generatedAt: now, windowStart: "2026-10-12", windowEnd: "2026-12-06", trustedRunCount: 0,
    contextOnlyRunCount: 0, unusableRunCount: 0, duplicateInputCount: 0, weeks: [],
    weeklyVolumeTrend: { direction: "insufficient", changePercent: null, quality: "unusable" },
    calculatedPaceTrend: { direction: "insufficient", changePercent: null, quality: "unusable" },
    longRunTrend: { direction: "insufficient", changePercent: null, quality: "unusable" },
    observedRunsPerActiveWeek: null, longestRecordedRun: null, medianRecordedAverageHeartRateBpm: null,
    heartRateSampleCount: 0, planCheckIn: null,
    feedback: { sampleCount: 1, medianRpe: 5, painReports: 1, veryTiredReports: 0 },
    scheduledAdditionalSportDaysPerWeek: null, additionalSportSessionCount: 0, goal: null,
    dataQuality: { weeklyLoad: "unusable", weeklyLoadWarnings: [], latestRunDate: null }, evidence: [], limitations: [],
  };
}
const pace = { status: "effort_fallback", reason: "missing_performance", zones: [] };
function preview(p) {
  return previewPekiAdaptations([], analysis(), pace, p, now);
}

test("automatic apply prepares only the selected future workout and preserves completed/history data", () => {
  const p = plan();
  const state = { schemaVersion: 1, plan: p, history: [{ engineVersion: "old-plan" }] };
  const proposal = preview(p).proposals[0];
  assert.equal(proposal.action, "rest_for_pain");
  const applied = preparePekiAppliedState(state, proposal, now);
  assert.ok(applied);
  assert.equal(applied.plan.weeks[0].workouts[0].status, "completed");
  assert.equal(applied.plan.weeks[1].workouts[0].distanceKm, 0);
  assert.equal(applied.plan.weeks[1].plannedKm, 0);
  assert.equal(applied.history.length, 1);
  assert.equal(applied.plan.adjustments.length, 1);
  assert.deepEqual(state.plan.weeks[1].workouts[0].distanceKm, 8);
});

test("automatic application is blocked when user preference is off or plan snapshot is stale", () => {
  const disabled = plan({ auto: false });
  const disabledProposal = preview({ ...disabled, profile: { ...disabled.profile, automaticAdaptationEnabled: true } }).proposals[0];
  assert.equal(preparePekiAppliedState({ schemaVersion: 1, plan: disabled, history: [] }, disabledProposal, now), null);

  const p = plan();
  const item = preview(p).proposals[0];
  const changed = structuredClone(p);
  changed.weeks[1].objective = "changed elsewhere";
  assert.equal(preparePekiAppliedState({ schemaVersion: 1, plan: changed, history: [] }, item, now), null);
});

test("time-based pain adjustment preserves run-walk structure and does not invent distance or pace", () => {
  const p = plan({ timeBased: true });
  const proposal = preview(p).proposals[0];
  assert.equal(proposal.before.distanceKm, 0);
  assert.equal(proposal.after.distanceKm, 0);
  assert.equal(proposal.after.durationMinutes, 0);
  assert.equal(proposal.after.runWalkIntervals, "2 min run / 1 min walk");
  const applied = preparePekiAppliedState({ schemaVersion: 1, plan: p, history: [] }, proposal, now);
  assert.equal(applied.plan.weeks[1].workouts[0].distanceKm, 0);
  assert.equal(applied.plan.weeks[1].workouts[0].runWalkIntervals, "2 min run / 1 min walk");
  assert.equal(applied.plan.weeks[1].workouts[0].paceSecondsPerKm, undefined);
});
