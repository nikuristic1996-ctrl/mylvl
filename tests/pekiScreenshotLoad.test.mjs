import test from "node:test";
import assert from "node:assert/strict";
import { checkWeeklyVolume } from "../shared/domain/peki/pekiVolumeCheck.ts";
import { analyzePekiTraining } from "../shared/domain/peki/pekiAnalysis.ts";
import { canLinkRun } from "../shared/domain/peki/pekiWorkoutMatching.ts";
import { observePekiPaces } from "../shared/domain/peki/pekiObservedPace.ts";
import { previewPekiAdaptations } from "../shared/domain/peki/pekiAdaptation.ts";
import { calendarWeekRuns, canonicalRuns } from "../shared/domain/peki/scientific/observation.ts";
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
  assert.equal(classifyPerformances(plan, [performance], runs, today)[0].status, providers ? "usable" : "test_not_recorded");
  assert.equal(provenLoad(canonicalRuns(rows, "2026-12-21", today).runs, [], today).long, providers ? 78 : 0);
});

test("zero EXP at cap, historic screenshot and unresolved copy", () => {
  const [a, b] = week(0);
  const rows = [{ ...a, xp: 0 }, { ...b, sourceKey: "screenshot:old" },
    { ...a, id: "copy", sourceKey: "screenshot:v2:copy", validationStatus: "pending_review", xp: 0 }];
  assert.equal(checkWeeklyVolume(plan, rows, today)[0].actualKm, 27);
  assert.equal(canLinkRun(plan, rows, a.id, "planned", today), true);
  assert.equal(canLinkRun(plan, rows, "copy", "planned", today), false);
});

test("linked local runs allow recovery proposals but cannot supply progression evidence", () => {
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
    const evidence = freshEvidence(linked, today, rows);
    assert.equal(evidence.freshLongs.length, providers ? 2 : 0);
    assert.equal(evidence.freshQuality.length, providers ? 1 : 0);
    const preview = () => previewPekiAdaptations(rows, analyzePekiTraining(rows, linked, now), {}, linked, now);
    for (const w of workouts) w.feedback.rpe = 9;
    assert.equal(preview().proposals[0].action, "reduce_effort");
    workouts[2].feedback.pain = "affects_workout";
    assert.equal(preview().proposals[0].action, "rest_for_pain");
  }
});
