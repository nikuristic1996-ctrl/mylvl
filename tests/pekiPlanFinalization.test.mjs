import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildActivityTimeline } from "../shared/domain/activity/activityTimeline.ts";
import { canMarkMissed, canUndoMissed, checkStatusTransitions, markWorkoutMissed, undoWorkoutMissed, PekiPlanActionError } from "../shared/domain/peki/pekiPlanActions.ts";
import { checkWeeklyVolume } from "../shared/domain/peki/pekiVolumeCheck.ts";
import { canLinkRun, suggestWorkoutMatches } from "../shared/domain/peki/pekiWorkoutMatching.ts";
import { coachAfterWorkout, PEKI_CLEARLY_LONGER_FACTOR } from "../shared/domain/peki/pekiEngine.ts";

// Phase 6.17: missed workouts, link protection, volume check. Synthetic data only.
const workout = (id, date, kind = "easy", km = 5, extra = {}) => ({ id, date, week: 1, kind, title: kind, distanceKm: km, structure: "", effort: "RPE 3–4", purpose: "", status: "planned", ...extra });
const state = (workouts, extra = {}) => ({ schemaVersion: 1, history: [], plan: {
  engineVersion: "1.1.0", createdAt: "2026-11-30T00:00:00Z",
  profile: { eventName: "Test", eventDate: "2027-04-18", distanceKm: 42.195, currentWeeklyKm: 30, recentLongestKm: 15, experience: "experienced", trainingDays: [0, 1, 2, 4] },
  weeks: [{ number: 1, startsOn: "2026-12-21", endsOn: "2026-12-27", phase: "base", plannedKm: 30, objective: "", workouts: workouts.filter((w) => w.date <= "2026-12-27") },
    { number: 2, startsOn: "2026-12-28", endsOn: "2027-01-03", phase: "build", plannedKm: 30, objective: "", workouts: workouts.filter((w) => w.date > "2026-12-27") }],
  warnings: [], adjustments: [], ...extra } });
const codeOf = (fn) => { try { fn(); return null; } catch (error) { assert.ok(error instanceof PekiPlanActionError); return error.code; } };

test("a future workout cannot be marked missed; the boundary is the calendar day in Zurich", () => {
  const s = state([workout("w28", "2026-12-28")]);
  // 22:30 UTC on 27.12. is 23:30 in Zurich → still 27.12. → 28.12. is in the future
  assert.equal(codeOf(() => markWorkoutMissed(s, "w28", "2026-12-27T22:30:00Z", "x", "a1")), "future_workout");
  // 23:30 UTC on 27.12. is 00:30 on 28.12. in Zurich → allowed
  const next = markWorkoutMissed(s, "w28", "2026-12-27T23:30:00Z", "x", "a1");
  assert.equal(next.plan.weeks[1].workouts[0].status, "missed");
  assert.equal(next.plan.adjustments.at(-1).reason, "missed");
  assert.equal(canMarkMissed(s.plan.weeks[1].workouts[0], "2026-12-27"), false);
  assert.equal(canMarkMissed(s.plan.weeks[1].workouts[0], "2026-12-28"), true);
});

test("undo restores a wrongly missed future workout (the 28.12. case) and leaves everything else as it was", () => {
  const done = workout("done", "2026-12-22", "easy", 5, { status: "completed", linkedActivityId: "garmin-import:g1", feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: "2026-12-22T18:00:00Z" } });
  const s = state([done, workout("w28", "2026-12-28", "easy", 6.6, { status: "missed" })]);
  const next = undoWorkoutMissed(s, "w28", "2026-12-23T08:00:00Z", "u1");
  assert.equal(next.plan.weeks[1].workouts[0].status, "planned");
  assert.deepEqual(next.plan.weeks[0].workouts[0], done, "completed and linked workout untouched");
  assert.equal(next.plan.adjustments.at(-1).reason, "missed_undone");
  assert.equal(s.plan.weeks[1].workouts[0].status, "missed", "input not mutated");
  assert.equal(codeOf(() => undoWorkoutMissed(s, "done", "2026-12-23T08:00:00Z", "u2")), "not_missed");
  assert.equal(codeOf(() => markWorkoutMissed(s, "done", "2026-12-23T08:00:00Z", "x", "u3")), "not_planned");
  assert.equal(canUndoMissed({ ...done, status: "missed" }), false, "a missed entry with a link or feedback is not reset");
  assert.equal(checkStatusTransitions(s, next, "2026-12-23T08:00:00Z"), null, "the undo passes the save-path guard");
});

test("save-path guard: no new future 'missed', no damage to completed workouts, old wrong entries stay repairable", () => {
  const done = workout("done", "2026-12-22", "easy", 5, { status: "completed", feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: "2026-12-22T18:00:00Z" } });
  const prev = state([done, workout("w24", "2026-12-24"), workout("w28", "2026-12-28", "easy", 6.6, { status: "missed" })]);
  const now = "2026-12-23T08:00:00Z";
  const futureMissed = structuredClone(prev); futureMissed.plan.weeks[0].workouts[1].status = "missed";
  assert.equal(checkStatusTransitions(prev, futureMissed, now), "future_workout");
  const damaged = structuredClone(prev); damaged.plan.weeks[0].workouts[0].status = "planned";
  assert.equal(checkStatusTransitions(prev, damaged, now), "linked_or_reviewed");
  const unlinked = structuredClone(prev); delete unlinked.plan.weeks[0].workouts[0].feedback;
  assert.equal(checkStatusTransitions(prev, unlinked, now), "linked_or_reviewed");
  const otherEdit = structuredClone(prev); otherEdit.plan.profile.goalTimeMinutes = 250;
  assert.equal(checkStatusTransitions(prev, otherEdit, now), null, "an existing wrong future 'missed' does not block other saves");
  // Phase 6.18: changing createdAt is no longer a way around the checks; only an explicit replacement
  // (old plan archived, fresh plan with its own planId) is a new plan.
  const relabelled = structuredClone(futureMissed); relabelled.plan.createdAt = "2026-12-23T08:00:00Z";
  assert.equal(checkStatusTransitions(prev, relabelled, now), "plan_identity_changed");
  const replacement = { schemaVersion: 1, history: [prev.plan], plan: { ...structuredClone(prev.plan), planId: "33333333-3333-4333-8333-333333333333",
    createdAt: "2026-12-23T08:00:00Z", adjustments: [], weeks: [{ ...prev.plan.weeks[0], workouts: [workout("n1", "2026-12-24")] }] } };
  assert.equal(checkStatusTransitions(prev, replacement, now), null, "a confirmed replacement plan is a new plan");
});

test("Garmin link protection: no second link, no completed workout, no repeated confirmation", () => {
  const activities = buildActivityTimeline([], [{ provider_activity_id: "g1", activity_type: "running", started_at: "2026-12-22T06:30:00Z",
    duration_seconds: 2400, elapsed_duration_seconds: 2400, moving_duration_seconds: 2400, distance_meters: 6000, average_heart_rate_bpm: 140,
    maximum_heart_rate_bpm: 160, calories_kcal: 300, elevation_gain_meters: 10, average_cadence_steps_per_minute: 165, data_quality: "complete",
    linked_activity_id: null, exp_award_status: "history_only", exp_award_reason: null, possible_duplicate_count: 0 }]);
  const before = state([workout("w22", "2026-12-22"), workout("w23", "2026-12-23")]);
  assert.equal(canLinkRun(before.plan, activities, "garmin-import:g1", "w22", "2026-12-23"), true);
  // After the first confirmation the same run cannot be linked again, the workout cannot be completed again,
  // and the suggestion disappears.
  const after = structuredClone(before);
  Object.assign(after.plan.weeks[0].workouts[0], { status: "completed", linkedActivityId: "garmin-import:g1",
    feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: "2026-12-22T18:00:00Z" } });
  assert.equal(canLinkRun(after.plan, activities, "garmin-import:g1", "w23", "2026-12-23"), false, "same run, second workout");
  assert.equal(canLinkRun(after.plan, activities, "garmin-import:g1", "w22", "2026-12-23"), false, "repeated confirmation");
  assert.equal(suggestWorkoutMatches(after.plan, activities, "2026-12-23").suggestions.length, 0);
  // A different device holding the old version: the database rejects the stale expected state
  // (tests/fixtures/peki-automation-acceptance.sql, scenario 1); the save-path guard also refuses
  // to turn the completed workout back.
  assert.equal(checkStatusTransitions(after, before, "2026-12-23T08:00:00Z"), "linked_or_reviewed");
});

function weekRuns(days, kmEach) {
  return buildActivityTimeline([], days.map((day, i) => ({ provider_activity_id: "v" + day + i, activity_type: "running", started_at: day + "T06:30:00Z",
    duration_seconds: Math.round(kmEach * 400), elapsed_duration_seconds: Math.round(kmEach * 400), moving_duration_seconds: Math.round(kmEach * 400),
    distance_meters: kmEach * 1000, average_heart_rate_bpm: 140, maximum_heart_rate_bpm: 160, calories_kcal: 300, elevation_gain_meters: 10,
    average_cadence_steps_per_minute: 165, data_quality: "complete", linked_activity_id: null, exp_award_status: "history_only",
    exp_award_reason: null, possible_duplicate_count: 0 })));
}

test("volume check: 44.6 km run against 30 km planned is shown; nothing in the plan changes", () => {
  const s = state([workout("a", "2026-12-21", "easy", 5), workout("b", "2026-12-22", "easy", 5), workout("c", "2026-12-24", "easy", 5),
    workout("d", "2026-12-27", "long", 15), workout("e", "2026-12-28", "easy", 6.6), workout("f", "2026-12-29", "easy", 6.6)]);
  const snapshot = structuredClone(s);
  const runs = weekRuns(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-27"], 44.6 / 6);
  const [last] = checkWeeklyVolume(s.plan, runs, "2026-12-29");
  assert.equal(last.state, "completed");
  assert.equal(last.plannedKm, 30);
  assert.equal(last.actualKm, 44.6);
  assert.equal(last.clearlyOver, true);
  assert.equal(last.hasFeedback, false);
  assert.equal(last.askWorkoutId, "d", "the latest open workout of that week is offered for feedback");
  assert.deepEqual(s, snapshot, "the check never changes the plan");
  assert.equal(PEKI_CLEARLY_LONGER_FACTOR, 1.25, "existing per-session heuristic reused, not a new limit");
  assert.equal(coachAfterWorkout({ planned: { kind: "easy", distanceKm: 5 }, activity: { id: "x", date: "2026-12-21", distanceKm: 6.3, durationMinutes: 40, type: "Running" }, rpe: 4, recovery: "normal", pain: "none" }).action,
    "reduce_upcoming", "the per-session rule is unchanged");
});

test("volume check: running and finished weeks are told apart; within plan or time-based weeks give no note", () => {
  const s = state([workout("a", "2026-12-21", "easy", 5), workout("b", "2026-12-22", "easy", 5), workout("c", "2026-12-24", "easy", 5),
    workout("d", "2026-12-27", "long", 15), workout("e", "2026-12-28", "easy", 6.6), workout("f", "2026-12-29", "easy", 6.6),
    workout("g", "2026-12-31", "easy", 6.6), workout("h", "2027-01-03", "long", 15)]);
  const within = weekRuns(["2026-12-21", "2026-12-23", "2026-12-25", "2026-12-27"], 8);
  const current = weekRuns(["2026-12-28", "2026-12-29"], 22);
  const checks = checkWeeklyVolume(s.plan, [...within, ...current], "2026-12-30");
  const byState = Object.fromEntries(checks.map((item) => [item.state, item]));
  assert.equal(byState.completed.actualKm, 32);
  assert.equal(byState.completed.clearlyOver, false, "32 km against 30 km planned is not flagged");
  assert.equal(byState.current.plannedKm, 34.8);
  assert.equal(byState.current.plannedToDateKm, 13.2);
  assert.equal(byState.current.actualKm, 44);
  assert.equal(byState.current.clearlyOver, true, "the whole week's plan is already clearly exceeded");
  const timeBased = state([workout("t", "2026-12-22", "easy", 0, { durationMinutes: 25 })]);
  assert.deepEqual(checkWeeklyVolume(timeBased.plan, within, "2026-12-30"), []);
});

test("UI wiring: missed only up to today, undo button, volume note and forecast labels", async () => {
  // Since Phase 7.2b loading/saving of the plan document lives in usePekiCoachState (same feature).
  const page = (await readFile(new URL("../src/features/peki/PekiPage.tsx", import.meta.url), "utf8"))
    + (await readFile(new URL("../src/features/peki/usePekiCoachState.ts", import.meta.url), "utf8"));
  assert.match(page, /canMarkMissed\(workout, today\)/);
  assert.match(page, /data-testid="peki-undo-missed"/);
  assert.match(page, /checkStatusTransitions\(saved, next,/, "every save goes through the guard");
  assert.match(page, /data-testid="peki-volume-check"/);
  const panel = await readFile(new URL("../src/features/peki/PekiRaceForecastPanel.tsx", import.meta.url), "utf8");
  assert.match(panel, /anyNumeric \? tFormat\("Estimates available · \{distance\}: no race forecast yet"/);
  assert.match(panel, /data-testid="peki-forecast-legend"/);
  const { deCH, en } = await import("../src/i18n/catalogs.ts");
  for (const key of ["Undo missed", "A future workout cannot be marked as missed.", "More running than planned", "Report fatigue or pain",
    "Estimates available · {distance}: no race forecast yet", "Only for your race", "Not yet; see missing prerequisites"]) {
    assert.ok(deCH[key] && en[key], key);
  }
});
