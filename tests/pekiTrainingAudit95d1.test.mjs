// Phase 9.5d.1 – characterization tests (analysis only). They pin the behaviour of PEKI engine 1.1.0 that the
// training audit (docs/PEKI_TRAINING_AUDIT_9_5D1.md) found, using synthetic profiles only. They are skipped
// automatically once the engine version changes, because Phase 9.5d.2 is expected to change this behaviour.
import test from "node:test";
import assert from "node:assert/strict";
import { PEKI_ENGINE_VERSION, generatePekiPlan } from "../shared/domain/peki/pekiEngine.ts";
import { AUDIT_SCENARIOS, summarizePlan } from "./tools/peki-plan-audit.mjs";

// Running Only (1.3.0) only removed the multisport deduction; profiles without sport fields plan byte-identically to
// 1.1.0 (running-core matrix), so the characterization still applies and keeps running.
const skip = !["1.1.0", "1.3.0"].includes(PEKI_ENGINE_VERSION) ? "engine changed; audit characterization applies to 1.1.0 (and 1.3.0, identical without sport fields) only" : false;
const scenario = (id) => AUDIT_SCENARIOS.find((entry) => entry.id === id).input;
const summary = (id) => summarizePlan(generatePekiPlan(scenario(id)));

test("9.5d.1 root cause: PO-like marathon profile without consistency input has limited confidence and zero quality sessions", { skip }, () => {
  const s = summary("po-marathon");
  assert.equal(s.confidence, "limited");
  assert.equal(s.kinds.quality, 0);
  assert.equal(s.kinds.long, 17);
  assert.ok(s.kinds.easy >= 50);
  assert.equal(s.calculatedPeakKm, 41.2);
});

test("9.5d.1 root cause: the same profile with six consistent weeks entered unlocks one quality session per week", { skip }, () => {
  const s = summary("po-marathon-consistency-6");
  assert.equal(s.confidence, "moderate");
  assert.equal(s.kinds.quality, 17);
});

test("9.5d.1: observed trusted weeks do not influence confidence (only the optional form field does)", { skip }, () => {
  const input = scenario("po-marathon");
  const richer = { ...input, observedTraining: { ...input.observedTraining, runCount: 40, distinctWeeks: 6 } };
  assert.equal(generatePekiPlan(richer).loadAssessment.confidence, "limited");
});

test("9.5d.1: benchmarks and goal time do not change workout structure", { skip }, () => {
  const input = scenario("experienced-hm");
  const without = summarizePlan(generatePekiPlan({ ...input, performanceResults: [], goalTimeMinutes: undefined }));
  const withRefs = summarizePlan(generatePekiPlan({ ...input, goalTimeMinutes: 105 }));
  assert.deepEqual(withRefs.kinds, without.kinds);
  assert.deepEqual(withRefs.weeklyKm, without.weeklyKm);
});

test("9.5d.1: only one fixed quality template exists in every phase", { skip }, () => {
  const plan = generatePekiPlan(scenario("advanced-marathon"));
  const structures = new Set(plan.weeks.flatMap((week) => week.workouts).filter((workout) => workout.kind === "quality").map((workout) => workout.structure));
  assert.equal(structures.size, 1);
});

test("9.5d.1 finding: pain note and very_tired recovery do not block quality sessions", { skip }, () => {
  assert.ok(summary("tired-pain").kinds.quality > 0);
});

test("9.5d.1 finding: no absolute long-run ceiling for high-volume profiles", { skip }, () => {
  assert.ok(summary("advanced-marathon").longRunKm.max > 42.195);
});

test("9.5d.1 finding: with Saturday long run and Sunday available, quality lands directly after the long run", { skip }, () => {
  const plan = generatePekiPlan(scenario("po-marathon-consistency-6"));
  const all = plan.weeks.flatMap((week) => week.workouts).sort((a, b) => a.date.localeCompare(b.date));
  const backToBack = all.filter((workout, index) => index > 0 && workout.kind === "quality" && all[index - 1].kind === "long" &&
    (Date.parse(workout.date) - Date.parse(all[index - 1].date)) / 86_400_000 === 1);
  assert.equal(backToBack.length, all.filter((workout) => workout.kind === "quality").length);
});

test("9.5d.1 finding: at most four runs are scheduled even when six days are available", { skip }, () => {
  const plan = generatePekiPlan(scenario("advanced-marathon"));
  assert.ok(plan.weeks.slice(1, -1).every((week) => week.workouts.length <= 4));
});
