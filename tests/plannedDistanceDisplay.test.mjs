import assert from "node:assert/strict";
import test from "node:test";
import { generatePekiPlan, weeklySummary, normalizePlanCalendar } from "../shared/domain/peki/pekiEngine.ts";
import { previewPekiAdaptations } from "../shared/domain/peki/pekiAdaptation.ts";
import { displayPlannedKm, formatKm, formatPlannedKm, shownPlannedKm, shownWeekKm } from "../src/features/peki/pekiDisplay.ts";
import { setActiveLocale } from "../src/i18n/i18n.ts";

// Planned distances are rounded for display only. Synthetic data only.
const base = { eventName: "Synthetic", footballDays: [], today: "2026-12-07" };
const scenarios = [
  { eventDate: "2027-05-17", distanceKm: 42.195, experience: "experienced", currentWeeklyKm: 32, recentLongestKm: 16, recentConsistencyWeeks: 10, trainingDays: [1, 3, 5, 6] },
  { eventDate: "2027-04-18", distanceKm: 21.0975, experience: "beginner", currentWeeklyKm: 14, recentLongestKm: 7.3, recentConsistencyWeeks: 6, trainingDays: [2, 4, 6] },
];
// Weekly volume and long-run chain of engine 1.2.0 (Phase 9.5d.2). The 1.1.0 values changed on purpose: long runs now
// progress in at most 10 % steps under a distance/duration cap, recovery weeks shorten the long run, and no long run or
// quality session sits within the pre-race buffer. This snapshot guards display rounding, not training content.
const GOLDEN = [{"weeks":[31.9,33.4,34.7,29.2,37.5,39,40.3,34,43.1,44.4,45.9,38.5,48.7,50,51.3,43.1,54.2,55.6,56.9,47.9,59.8,46.5,28.9,42.2],"long":[16,16.7,17.4,16,17.6,19.4,20.2,16.9,18.6,20.5,22.6,19.3,21.2,23.3,25.6,21.5,23.7,26.1,27,23.9,26.3,21.6,null,null]},{"weeks":[14.1,14.3,14.7,12.3,15.6,16,16.2,13.6,17.1,17.4,17.8,14.9,18.6,18.9,19.3,16.2,15.1,12,27.1],"long":[7.3,7.3,7.3,6.7,7.4,7.6,7.8,7.2,7.9,8.4,8.5,7.3,8,8.8,9.3,7.8,7.3,5.6,null]}];

test("display rounding is half-up to the nearest 0.5 km at every boundary", () => {
  const cases = [[12, 12], [12.24, 12], [12.249, 12], [12.25, 12.5], [12.4, 12.5], [12.5, 12.5], [12.74, 12.5], [12.75, 13], [12.99, 13],
    [5.8, 6], [6.1, 6], [7.3, 7.5], [0.2, 0.5], [2, 2], [0.1 + 0.2 + 12, 12.5], [21.0975, 21]];
  for (const [input, expected] of cases) assert.equal(displayPlannedKm(input), expected, String(input));
  assert.equal(displayPlannedKm(0), 0, "time-based sessions keep distance 0");
  assert.ok(Number.isNaN(displayPlannedKm(Number.NaN)));
  setActiveLocale("de-CH");
  assert.equal(formatPlannedKm({ kind: "long", distanceKm: 12.24 }), "12 km");
  assert.equal(formatPlannedKm({ kind: "long", distanceKm: 12.25 }), formatKm(12.5));
  assert.match(formatKm(12.5), /^12[.,]5 km$/);
  assert.match(formatPlannedKm({ kind: "race", distanceKm: 21.0975 }), /^21[.,]1 km$/, "race distances are never rounded to 0.5");
  assert.match(formatKm(40.3), /^40[.,]3 km$/, "load values such as the peak volume stay unrounded");
  setActiveLocale("en");
  assert.equal(formatPlannedKm({ kind: "easy", distanceKm: 12.75 }), "13 km");
  assert.equal(formatPlannedKm({ kind: "easy", distanceKm: 12.4 }), "12.5 km");
  setActiveLocale("de-CH");
});

test("internal plan distances and weekly volumes match the engine 1.2.0 snapshot", () => {
  scenarios.forEach((scenario, index) => {
    const plan = generatePekiPlan({ ...base, ...scenario });
    assert.equal(plan.engineVersion, "1.2.0");
    assert.deepEqual(plan.weeks.map((w) => w.plannedKm), GOLDEN[index].weeks);
    assert.deepEqual(plan.weeks.map((w) => w.workouts.find((k) => k.kind === "long")?.distanceKm ?? null), GOLDEN[index].long);
  });
  const all = generatePekiPlan({ ...base, ...scenarios[0] }).weeks.flatMap((w) => w.workouts).filter((w) => w.distanceKm > 0 && w.kind !== "race");
  assert.ok(all.some((w) => Math.abs(w.distanceKm * 2 - Math.round(w.distanceKm * 2)) > 1e-9), "stored distances keep their calculated precision");
});

test("multi-week progression has no rounding loss because display values never feed back", () => {
  const plan = generatePekiPlan({ ...base, ...scenarios[0] });
  const snapshot = JSON.stringify(plan);
  for (const week of normalizePlanCalendar(plan.weeks)) {
    const summary = weeklySummary(week);
    const exact = week.workouts.reduce((sum, w) => sum + w.distanceKm, 0);
    assert.ok(Math.abs(summary.plannedKm - exact) < 0.051, "internal weekly volume is the exact sum");
    const shown = shownWeekKm(week.workouts, week);
    const sessions = week.workouts.filter((w) => w.distanceKm > 0 && w.kind !== "race").length;
    assert.ok(Math.abs(shown - exact) <= 0.25 * sessions + 1e-9, "the shown week differs only by per-session display rounding");
  }
  assert.deepEqual(plan.weeks.map((w) => w.workouts.find((k) => k.kind === "long")?.distanceKm ?? null), GOLDEN[0].long, "long-run chain keeps exact engine values");
  assert.equal(JSON.stringify(plan), snapshot, "formatting does not mutate the plan");
});

test("week overview, calendar and next session show consistent numbers", () => {
  const plan = generatePekiPlan({ ...base, ...scenarios[1] });
  for (const week of normalizePlanCalendar(plan.weeks)) {
    const fromCalendar = week.workouts.filter((w) => w.distanceKm > 0).reduce((sum, w) => sum + shownPlannedKm(w), 0);
    assert.equal(shownWeekKm(week.workouts, week), Math.round(fromCalendar * 1000) / 1000);
    for (const w of week.workouts.filter((item) => item.distanceKm > 0 && item.kind !== "race")) assert.equal(shownPlannedKm(w) * 2 % 1, 0);
  }
  const done = { ...plan.weeks[0], workouts: plan.weeks[0].workouts.map((w, i) => i === 0 ? { ...w, status: "completed" } : w) };
  assert.equal(shownWeekKm(done.workouts, done, true), shownPlannedKm(done.workouts[0]));
});

test("existing saved plans are displayed rounded without changing their stored values", () => {
  const legacy = { engineVersion: "1.0.0", weeks: [{ number: 1, startsOn: "2026-12-07", endsOn: "2026-12-13", phase: "base", plannedKm: 19.9, objective: "", workouts: [
    { id: "a", date: "2026-12-08", kind: "easy", distanceKm: 5.8, status: "completed" },
    { id: "b", date: "2026-12-10", kind: "easy", distanceKm: 6.1, status: "planned" },
    { id: "c", date: "2026-12-13", kind: "long", distanceKm: 8.0, status: "planned" },
  ] }] };
  const before = JSON.stringify(legacy);
  assert.deepEqual(legacy.weeks[0].workouts.map(shownPlannedKm), [6, 6, 8]);
  assert.equal(shownWeekKm(legacy.weeks[0].workouts, legacy.weeks[0]), 20);
  assert.equal(JSON.stringify(legacy), before);
});

test("adaptive suggestions are calculated from the exact internal distance", () => {
  const workout = (id, date, kind, extra = {}) => ({ id, date, week: 5, kind, title: id, distanceKm: 8, structure: "", effort: "Conversational effort", purpose: "", status: "planned", ...extra });
  const plan = (longKm) => ({ engineVersion: "1.1.0", createdAt: "2026-10-01T10:00:00.000Z",
    profile: { eventName: "x", eventDate: "2027-04-01", distanceKm: 21.0975, currentWeeklyKm: 30, recentLongestKm: 13, experience: "experienced", trainingDays: [1, 2, 3, 5, 6], footballDays: [], longRunDay: 6, recoveryBaseline: "normal" },
    weeks: [
      { number: 4, startsOn: "2026-11-09", endsOn: "2026-11-15", phase: "build", plannedKm: 28, objective: "", workouts: [workout("l1", "2026-11-14", "long", { week: 4, status: "completed", linkedActivityId: "r1", distanceKm: 12, feedback: { rpe: 5, recovery: "normal", pain: "none", savedAt: "2026-11-14T12:00:00Z" } })] },
      { number: 5, startsOn: "2026-11-16", endsOn: "2026-11-22", phase: "build", plannedKm: 30, objective: "", workouts: [workout("l2", "2026-11-21", "long", { status: "completed", linkedActivityId: "r2", distanceKm: 12.2, feedback: { rpe: 6, recovery: "fresh", pain: "none", savedAt: "2026-11-21T12:00:00Z" } })] },
      { number: 7, startsOn: "2026-12-07", endsOn: "2026-12-13", phase: "build", plannedKm: 32, objective: "", workouts: [workout("next", "2026-12-12", "long", { week: 7, distanceKm: longKm })] },
    ], warnings: [], adjustments: [] });
  const run = (id, date, distance, duration) => ({ id, date, type: "running", distance, duration, source: "manual", validationStatus: "user_confirmed", demo: false });
  const activities = [run("b1", "2026-10-14", 8, 42), run("b2", "2026-10-28", 8, 42), run("b3", "2026-11-11", 8, 42), run("b4", "2026-11-25", 8, 42), run("r1", "2026-11-14", 12, 70), run("r2", "2026-11-21", 12.2, 72)];
  const analysis = { generatedAt: "2026-12-07T12:00:00.000Z", windowStart: "2026-10-12", windowEnd: "2026-12-06", trustedRunCount: 6, contextOnlyRunCount: 0, unusableRunCount: 0, duplicateInputCount: 0, weeks: [],
    weeklyVolumeTrend: { direction: "stable", changePercent: 1, quality: "trusted" }, calculatedPaceTrend: { direction: "stable", changePercent: 0, quality: "trusted" }, longRunTrend: { direction: "stable", changePercent: 0, quality: "trusted" },
    observedRunsPerActiveWeek: 3, longestRecordedRun: { distanceKm: 12.2, date: "2026-11-21" }, medianRecordedAverageHeartRateBpm: null, heartRateSampleCount: 0, planCheckIn: { completed: 8, missed: 0, stillPlanned: 2 },
    feedback: { sampleCount: 0, medianRpe: null, painReports: 0, veryTiredReports: 0 }, scheduledAdditionalSportDaysPerWeek: 0, additionalSportSessionCount: 0, goal: { distanceKm: 21.0975, daysRemaining: 115 },
    dataQuality: { weeklyLoad: "trusted", weeklyLoadWarnings: [], latestRunDate: "2026-12-06" }, evidence: [], limitations: [] };
  const pace = { status: "effort_fallback", reason: "missing_performance", zones: [{ id: "tempo", pace: null }] };
  const exact = previewPekiAdaptations(activities, analysis, pace, plan(12.24), "2026-12-07T12:00:00Z").proposals.find((p) => p.workoutId === "next" || p.action === "progress_long_run");
  const shown = previewPekiAdaptations(activities, analysis, pace, plan(displayPlannedKm(12.24)), "2026-12-07T12:00:00Z").proposals.find((p) => p.workoutId === "next" || p.action === "progress_long_run");
  assert.ok(exact, "a long-run proposal is produced");
  assert.equal(exact.before.distanceKm, 12.2, "the proposal starts from the stored value (adaptation snapshot precision), not the displayed 12 km");
  assert.notEqual(exact.after.distanceKm, shown.after.distanceKm, "a display-rounded input would give a different result");
});
