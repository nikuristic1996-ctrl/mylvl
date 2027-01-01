import { deriveObservedTraining } from "../shared/domain/peki/pekiObservedTraining.ts";
import { generatePekiPlan } from "../shared/domain/peki/pekiEngine.ts";
import { pekiAddDays } from "../shared/domain/peki/pekiRunEligibility.ts";
import { generateScientificPlan } from "../shared/domain/peki/scientific/planner.ts";
import { TEST_ONLY_CONTEXT, PRODUCTION_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { activityFromDatabaseRow } from "../shared/domain/activity/activityRow.ts";
import { activityFromViewRow } from "../src/services/cloudColumns.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { checkWeeklyVolume } from "../shared/domain/peki/pekiVolumeCheck.ts";
import { analyzePekiTraining } from "../shared/domain/peki/pekiAnalysis.ts";
import { canLinkRun } from "../shared/domain/peki/pekiWorkoutMatching.ts";
import { recommendPekiPaces } from "../shared/domain/peki/pekiPace.ts";
import { observePekiPaces } from "../shared/domain/peki/pekiObservedPace.ts";
import { previewPekiAdaptations } from "../shared/domain/peki/pekiAdaptation.ts";
import { assessBasis, calendarWeekRuns, canonicalRuns } from "../shared/domain/peki/scientific/observation.ts";
import { classifyPerformances } from "../shared/domain/peki/scientific/package4.ts";
import { freshEvidence } from "../shared/domain/peki/scientific/evidence.ts";
import { provenLoad } from "../shared/domain/peki/scientific/development.ts";

const today = "2026-12-27", now = today + "T20:00:00Z";
const plan = { profile: { distanceKm: 42.195 }, adjustments: [], weeks: [
  { number: 1, startsOn: "2026-12-21", endsOn: today, workouts: [
    { id: "planned", date: "2026-12-21", status: "planned", kind: "long", distanceKm: 26 },
  ] },
] };
const week = (providers) => [13, 14, 12].map((distance, i) => ({
  id: String(i), date: "2026-12-2" + (1 + 2 * i) + "T09:00:00Z", distance, duration: distance * 6,
  type: "Running", source: i < providers ? "provider" : "screenshot",
  sourceKey: i < providers ? "garmin:" + i : "screenshot:v2:" + i,
  validationStatus: i < providers ? "provider_verified" : "user_confirmed",
  providerDetails: i < providers ? { dataQuality: "complete" } : undefined,
}));

for (const providers of [0, 2, 3]) test("39 km against 26 planned, Garmin count " + providers, () => {
  const rows = week(providers);
  const check = checkWeeklyVolume(plan, rows, today)[0];
  assert.equal(check.actualKm, 39);
  assert.equal(check.plannedKm, 26);
  assert.equal(check.clearlyOver, true);
  assert.equal(analyzePekiTraining(rows, plan, now).currentWeek.distanceKm, 39);
  const runs = calendarWeekRuns(rows, today, now);
  assert.equal(runs.reduce((sum, r) => sum + r.minutes, 0), 234);
  assert.equal(observePekiPaces(rows, null, now).suitableRunCount, providers);
  const performance = { kind: "training_test", distanceKm: 13, timeMinutes: 78, date: "2026-12-21" };
  // Order 83606: the scientific plan uses every confirmed run alike; the pace analysis of the former plan does not.
  assert.equal(classifyPerformances(plan, [performance], runs, today)[0].status, "usable");
  assert.equal(provenLoad(canonicalRuns(rows, "2026-12-21", today).runs, [], today).long, 78);
});

test("zero EXP at cap, historic screenshot and unresolved copy", () => {
  const [a, b] = week(0);
  const rows = [{ ...a, xp: 0 }, { ...b, sourceKey: "screenshot:old" },
    { ...a, id: "copy", sourceKey: "screenshot:v2:copy", validationStatus: "pending_review", xp: 0 }];
  assert.equal(checkWeeklyVolume(plan, rows, today)[0].actualKm, 27);
  assert.equal(canLinkRun(plan, rows, a.id, "planned", today), true);
  assert.equal(canLinkRun(plan, rows, "copy", "planned", today), false);
});

test("corrected local distance counts once, a matching complete Garmin takes precedence", () => {
  const corrected = { ...week(0)[0], distance: 10, duration: 60 };
  const garmin = { ...week(3)[0], id: "garmin-import:1", distance: 10, duration: 60 };
  const performance = { kind: "training_test", distanceKm: 10, timeMinutes: 60, date: "2026-12-21" };
  for (const rows of [[corrected], [corrected, garmin]]) {
    const runs = calendarWeekRuns(rows, today, now);
    assert.equal(runs.length, 1);
    assert.equal(runs[0].km, 10);
    assert.equal(runs[0].id, rows.at(-1).id);
    assert.equal(classifyPerformances(plan, [performance], runs, today)[0].status, "usable");
  }
});

test("linked local runs allow recovery proposals and are evidence for the scientific plan", () => {
  for (const providers of [0, 3]) {
    const rows = week(providers);
    const workouts = rows.map((row, i) => ({
      id: "done" + i, date: row.date.slice(0, 10), status: "completed", kind: i ? "long" : "quality",
      linkedActivityId: row.id, distanceKm: row.distance,
      feedback: { rpe: 5, recovery: "normal", pain: "none", savedAt: row.date },
    }));
    const linked = { ...plan, weeks: [{ ...plan.weeks[0], workouts }, { startsOn: "2026-12-28", workouts: [
      { id: "next", date: "2026-12-30", status: "planned", kind: "long", distanceKm: 10 },
    ] }] };
    const evidence = freshEvidence(linked, today);
    assert.equal(evidence.freshLongs.length, 2);
    assert.equal(evidence.freshQuality.length, 1);
    const preview = () => previewPekiAdaptations(rows, analyzePekiTraining(rows, linked, now), {}, linked, now);
    for (const w of workouts) w.feedback.rpe = 9;
    assert.equal(preview().proposals[0].action, "reduce_effort");
    workouts[2].feedback.pain = "affects_workout";
    assert.equal(preview().proposals[0].action, "rest_for_pain");
  }
});

test("four complete weeks count for recovery and history, only Garmin supports a longer run in the former plan", () => {
  for (const providers of [0, 3]) {
    const history = [], weeks = [];
    for (let i = 1; i <= 4; i++) {
      const startsOn = new Date(Date.parse("2026-12-21") - i * 7 * 86400000).toISOString().slice(0, 10);
      const workouts = week(providers).map((row, j) => {
        const date = new Date(Date.parse(startsOn) + 2 * j * 86400000).toISOString();
        const id = i + "-" + j;
        history.push({ ...row, id, date, sourceKey: row.sourceKey + "-" + i });
        return { id, date: date.slice(0, 10), kind: j ? "easy" : "long", distanceKm: row.distance,
          linkedActivityId: id, status: "completed", feedback: { savedAt: date, pain: "none", recovery: "normal", rpe: 5 } };
      });
      weeks.push({ startsOn, workouts, phase: "base" });
    }
    weeks.push({ phase: "base", startsOn: "2026-12-28", workouts: [
      { id: "next", date: "2026-12-30", status: "planned", kind: "long", distanceKm: 12 },
    ] });
    const linked = { ...plan, weeks };
    const analysis = analyzePekiTraining(history, linked, now);
    assert.equal(analysis.trustedRunCount, 12);
    assert.equal(analysis.contextOnlyRunCount, 0);
    const basis = assessBasis({ profile: plan.profile, activities: history, today, now });
    assert.equal(basis.blocks[0].minutes, 234);
    assert.equal(basis.lastRunDay, "2026-12-18");
    assert.equal(basis.easyPaceSecondsPerKm, 360);
    const pace = recommendPekiPaces(plan.profile, history, linked, now);
    assert.equal(pace.recentRunCount, providers ? 12 : 0);
    const preview = previewPekiAdaptations(history, analysis, pace, linked, now);
    assert.equal(preview.proposals.some(p => p.action === "progress_long_run"), !!providers);
  }
});

test("five repaired historical long runs count for completion but cannot justify progress_long_run", () => {
  for (const mapper of [activityFromViewRow, activityFromDatabaseRow]) {
    for (const excluded of [false, true]) {
      const flag = excluded ? { peki_objective: false } : {};
      const rows = Array.from({ length: 5 }, (_, i) => mapper({
        id: "repaired-" + i, activity_type: "running", source: "screenshot", source_key: "screenshot:old-" + i,
        validation_status: "user_confirmed", activity_date: pekiAddDays(today, -7 * (i + 1)) + "T12:20:00Z",
        distance_km: 6.1, duration_minutes: 45.83, ...(mapper === activityFromViewRow ? flag : { metadata: flag }),
      }, 610));
      const weeks = rows.map(row => ({ phase: "base", startsOn: pekiAddDays(row.date.slice(0, 10), -6), workouts: [{
        id: row.id, linkedActivityId: row.id, kind: "long", distanceKm: 6.1, date: row.date.slice(0, 10),
        status: "completed", feedback: { rpe: 5, recovery: "normal", pain: "none", savedAt: row.date },
      }] })).reverse();
      weeks.push({ phase: "base", startsOn: "2026-12-28", workouts: [
        { id: "next", kind: "long", distanceKm: 6, date: "2026-12-30", status: "planned" },
      ] });
      const linked = { ...plan, weeks };
      const analysis = analyzePekiTraining(rows, linked, now);
      assert.equal(analysis.trustedRunCount, 5);
      const preview = previewPekiAdaptations(rows, analysis, recommendPekiPaces(plan.profile, rows, linked, now), linked, now);
      assert.equal(preview.proposals.some(p => p.action === "progress_long_run"), !excluded);
    }
  }
});

for (const mixed of [false, true]) test("new plans count the whole 39 km week, screenshot long run: " + mixed, () => {
  const day = "2027-01-03", at = day + "T20:00:00Z";
  const activities = Array.from({ length: 6 }, (_, i) => [7, 7, 8, 17].map((distance, j) => {
    const local = mixed && j === 3, id = i + "-" + j;
    return { id, date: pekiAddDays(day, -i * 7 - 6 + j * 2) + "T09:00:00Z", type: "Running", distance,
      duration: distance * 6, source: local ? "screenshot" : "provider", sourceKey: (local ? "screenshot:v2:" : "garmin:") + id,
      validationStatus: local ? "user_confirmed" : "provider_verified", providerDetails: local ? undefined : { dataQuality: "complete" } };
  })).flat();
  const observedTraining = deriveObservedTraining(activities, day);
  assert.deepEqual([observedTraining.weeklyKm, observedTraining.longestKm, observedTraining.runCount], [39, 17, 24]);
  const copies = ["pending_review", "unverified"].map(status => ({ ...activities[3], id: status, source: "screenshot",
    sourceKey: "screenshot:v2:" + status, providerDetails: undefined, validationStatus: status }));
  assert.deepEqual(deriveObservedTraining([...activities, ...copies], day), observedTraining);
  const profile = { eventName: "Test", distanceKm: 42.195, eventDate: "2027-04-18", trainingDays: [1, 3, 5, 0],
    longRunDay: 0, currentWeeklyKm: 39, recentLongestKm: 17, experience: "experienced", recentConsistencyWeeks: 12, observedTraining };
  const legacy = generatePekiPlan({ ...profile, today: day });
  assert.equal(legacy.weeks[1].workouts.reduce((sum, w) => sum + w.distanceKm, 0), 42);
  const input = { profile, activities, now: at, planId: "test" };
  assert.equal(generateScientificPlan({ ...input, context: PRODUCTION_CONTEXT }).status, "policyUnapproved");
  const scientific = generateScientificPlan({ ...input, context: TEST_ONLY_CONTEXT });
  assert.equal(scientific.status, "planCandidate");
  const basis = scientific.plan.scientific.basis;
  assert.deepEqual([basis.weeklyMinutes, basis.l30Km, basis.d30Minutes], [234, 17, 102]);
  assert.equal(recommendPekiPaces(profile, activities, null, at).recentRunCount, mixed ? 18 : 24);
});
