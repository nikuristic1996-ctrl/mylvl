// Phase 9.5d.5 (Codex review P1): strict structural validation of scientific state documents. Every case of the
// review brief §5 is rejected; valid generated, upgraded and revised documents pass. Synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { isCalendarDate, validateScientificDocument, workoutBounds } from "../shared/domain/peki/scientific/planDocument.ts";
import { generateScientificPlan } from "../shared/domain/peki/scientific/planner.ts";
import { previewScientificUpgrade, validatePlanInvariants, validateScientificRevision } from "../shared/domain/peki/scientific/revision.ts";
import { adaptScientificPlan } from "../shared/domain/peki/scientific/adapt.ts";
import { generatePekiPlan } from "../shared/domain/peki/pekiEngine.ts";
import { NOW, TODAY, allWorkouts, day, freshCheckIn, observedBase, profile } from "./support/scientificFixtures.mjs";

const PLAN_ID = "11111111-2222-4333-8444-555555555555";
const fresh = (goal = "m") => {
  const r = generateScientificPlan({ profile: profile({ goal, readiness: freshCheckIn() }), activities: observedBase({ perWeek: 4, minutes: 50, longMinutes: 100 }),
    now: NOW, context: TEST_ONLY_CONTEXT, planId: PLAN_ID });
  assert.equal(r.status, "planCandidate");
  return { schemaVersion: 1, plan: r.plan, history: [] };
};
const open = (s, pred = () => true) => allWorkouts(s.plan).find((w) => w.date > TODAY && w.kind !== "race" && w.status === "planned" && pred(w));
const legacy = () => {
  const p = generatePekiPlan({ eventName: "Legacy HM", eventDate: day(112), distanceKm: 21.0975, currentWeeklyKm: 30, recentLongestKm: 14, experience: "experienced",
    trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: day(-8) });
  p.planId = PLAN_ID; p.createdAt = "2026-06-02T08:00:00.000Z";
  return { schemaVersion: 1, plan: p, history: [] };
};

test("valid generated, upgraded and revised documents pass the strict validation", () => {
  for (const goal of ["5k", "10k", "hm", "m"]) assert.equal(validateScientificDocument(fresh(goal), TODAY), null, goal);
  const up = previewScientificUpgrade({ state: legacy(), activities: observedBase(), now: NOW, context: TEST_ONLY_CONTEXT, requestId: "req-doc-1", readiness: freshCheckIn() });
  assert.equal(up.ok, true);
  assert.equal(validateScientificDocument(up.next, TODAY), null, "upgrade keeps protected legacy history");
  const rev = adaptScientificPlan({ state: up.next, activities: observedBase(), now: NOW, context: TEST_ONLY_CONTEXT, requestId: "req-doc-2", readiness: freshCheckIn("very_tired") });
  assert.ok(rev.preview);
  assert.equal(validateScientificDocument(rev.preview.next, TODAY), null, "revision");
});

test("calendar dates are strict (missing, null, impossible, wrong format)", () => {
  for (const bad of [undefined, null, "", "2026-02-30", "2026-13-01", "2026-6-1", "2026/06/10", "2026-06-10T00:00:00Z", 20260610, "0000-00-00"]) assert.equal(isCalendarDate(bad), false, String(bad));
  assert.equal(isCalendarDate("2028-02-29"), true);
});

const cases = [
  ["workout with 500 km", (s) => { open(s).distanceKm = 500; }, "workout_number"],
  ["training workout over the goal's distance cap", (s) => { open(s).distanceKm = 45; }, "workout_dose"],
  ["workout with 500 minutes (segments and duration forged)", (s) => {
    const w = open(s); w.scientific.durationSeconds = 30_000; w.scientific.segments = [{ part: "easy", seconds: 14_400, zone: "easy", rpe: [1, 3] }, { part: "easy", seconds: 14_400, zone: "easy", rpe: [1, 3] }, { part: "easy", seconds: 1_200, zone: "easy", rpe: [1, 3] }];
  }, ["workout_segments", "workout_dose"]],
  ["duration that does not match the segments", (s) => { open(s).scientific.durationSeconds = 30_000; }, "workout_dose"],
  ["durationMinutes over the generic bound", (s) => { open(s).durationMinutes = 500; }, "workout_number"],
  ["20'000 s quality work", (s) => { open(s, (w) => w.scientific.qualityWorkSeconds > 0).scientific.qualityWorkSeconds = 20_000; }, "workout_dose"],
  ["missing date", (s) => { delete open(s).date; }, "workout_date"],
  ["null date", (s) => { open(s).date = null; }, "workout_date"],
  ["impossible calendar date", (s) => { open(s).date = "2026-02-30"; }, "workout_date"],
  ["unsupported date format", (s) => { open(s).date = "10.06.2026"; }, "workout_date"],
  ["timestamp instead of a date", (s) => { open(s).date = "2026-06-12T08:00:00Z"; }, "workout_date"],
  ["workout after the event", (s) => { const w = open(s); s.plan.weeks.at(-1).workouts.push({ ...structuredClone(w), id: "late-1", date: day(1, s.plan.profile.eventDate) }); }, "workout_outside_plan_window"],
  ["workout moved outside its week", (s) => { open(s).date = day(30); }, "workout_outside_plan_window"],
  ["scientific workout long before the plan", (s) => {
    const w = open(s); s.plan.weeks.unshift({ ...s.plan.weeks[0], number: 99, startsOn: "2026-01-05", workouts: [{ ...structuredClone(w), id: "old-1", date: "2026-01-06" }] });
  }, "workout_outside_plan_window"],
  ["duplicate workout id", (s) => { const ws = allWorkouts(s.plan).filter((w) => w.date > TODAY); ws[1].id = ws[0].id; }, "duplicate_workout_id"],
  ["manipulated workout id", (s) => { open(s).id = "x'; drop table"; }, "workout_id"],
  ["negative distance", (s) => { open(s).distanceKm = -1; }, "workout_number"],
  ["infinite distance", (s) => { open(s).distanceKm = Infinity; }, "workout_number"],
  ["NaN duration", (s) => { open(s).durationMinutes = Number.NaN; }, "workout_number"],
  ["string number", (s) => { open(s).distanceKm = "8"; }, "workout_number"],
  ["contradictory distance band", (s) => { const w = open(s, (x) => x.scientific.distanceBandKm); w.scientific.distanceBandKm = { min: 9, max: 5 }; }, "workout_dose"],
  ["distance outside its own band", (s) => { const w = open(s, (x) => x.scientific.distanceBandKm); w.distanceKm = w.scientific.distanceBandKm.max + 3; }, "workout_dose"],
  ["invalid workout kind", (s) => { open(s).kind = "tempo"; }, "workout_kind"],
  ["unknown template", (s) => { open(s).scientific.templateId = "W99"; }, "workout_template"],
  ["unknown variant", (s) => { open(s).scientific.variant = "999"; }, "workout_template"],
  ["forged segments of the current template version", (s) => { const w = open(s); w.scientific.segments = w.scientific.segments.map((x) => ({ ...x, rpe: [9, 10] })); }, "workout_segments"],
  ["recovery interval removed", (s) => {
    const w = open(s, (x) => x.scientific.segments.some((g) => g.part === "recover")); w.scientific.segments = w.scientific.segments.filter((g) => g.part !== "recover");
  }, "workout_segments"],
  ["manipulated status", (s) => { open(s).status = "skipped"; }, "workout_status"],
  ["link on a planned workout", (s) => { open(s).linkedActivityId = "11111111-0000-4000-8000-000000000001"; }, "workout_link"],
  ["feedback on a planned workout", (s) => { open(s).feedback = { rpe: 5, recovery: "normal", pain: "none", savedAt: NOW }; }, "workout_feedback"],
  ["invalid feedback", (s) => { const w = open(s); w.status = "completed"; w.feedback = { rpe: 50, recovery: "normal", pain: "none", savedAt: NOW }; }, "workout_feedback"],
  ["second race", (s) => { const race = allWorkouts(s.plan).find((w) => w.kind === "race"); s.plan.weeks.at(-1).workouts.push({ ...structuredClone(race), id: "race-2" }); }, "race_invalid"],
  ["race moved before the event", (s) => { const race = allWorkouts(s.plan).find((w) => w.kind === "race"); race.date = day(-1, race.date); }, "race_invalid"],
  ["open legacy workout inside a 2.x plan", (s) => { const w = open(s); delete w.scientific; }, "legacy_workout_open"],
  ["engine version forged", (s) => { s.plan.engineVersion = "2.0"; }, "engine_version"],
  ["scientific block removed", (s) => { delete s.plan.scientific; }, "engine_version"],
  ["invalid planId", (s) => { s.plan.planId = "not-a-uuid"; }, "plan_identity"],
  ["invalid event date", (s) => { s.plan.profile.eventDate = "2026-02-30"; }, "profile_invalid"],
  ["unsupported goal distance", (s) => { s.plan.profile.distanceKm = 50; }, "profile_invalid"],
  ["invalid training days", (s) => { s.plan.profile.trainingDays = [1, 9]; }, "profile_invalid"],
  ["weeks missing", (s) => { s.plan.weeks = null; }, "document_shape"],
  ["schema version", (s) => { s.schemaVersion = 2; }, "document_shape"],
];
for (const [name, mutate, expected] of cases) {
  test(`rejects: ${name}`, () => {
    const s = fresh();
    mutate(s);
    const got = validateScientificDocument(s, TODAY);
    if (Array.isArray(expected)) assert.ok(expected.includes(got), `${name}: ${got}`);
    else assert.equal(got, expected);
  });
}

test("the revision validator and the invariant check can no longer be skipped by a missing or null date", () => {
  const up = previewScientificUpgrade({ state: legacy(), activities: observedBase(), now: NOW, context: TEST_ONLY_CONTEXT, requestId: "req-doc-3", readiness: freshCheckIn() });
  for (const date of [undefined, null, "2026-02-30"]) {
    const next = structuredClone(up.next);
    const w = open(next);
    w.date = date;
    w.scientific.qualityWorkSeconds = 20_000;
    assert.notEqual(validateScientificRevision(legacy(), next, TODAY), null, String(date));
  }
  assert.equal(validatePlanInvariants(fresh().plan, TODAY), null);
});

test("bounds come from the framework configuration", () => {
  assert.deepEqual(workoutBounds("m"), { maxSeconds: 180 * 60, maxKm: 32, maxQualitySeconds: 30 * 60 });
  assert.equal(workoutBounds("5k").maxSeconds, 90 * 60);
});
