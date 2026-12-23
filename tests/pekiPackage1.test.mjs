// Package 1 (decision template §5.1): informative checks short_history, goal_capacity_check, goal_time_check and the
// "possible today" corridor. Synthetic data only. Every check is disabled until its block is approved and enabled.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan } from "../shared/domain/peki/scientific/planner.ts";
import { RUNNING_FOUNDATIONS } from "../shared/domain/peki/scientific/runningFoundations.ts";
import { pekiAddDays, pekiMondayOf } from "../shared/domain/peki/pekiRunEligibility.ts";
import {
  shortHistory, goalCapacity, goalTime, todayCorridor, package1Summary, package1DisplayGate, vickersModel1Minutes, riegelMinutes, VICKERS_MODEL1, PACKAGE1_PROPOSALS,
} from "../shared/domain/peki/scientific/package1.ts";

const TODAY = "2026-12-23", MON = pekiMondayOf(TODAY), PLAN_ID = "11111111-2222-4333-8444-555555555555";
const DIST = { "5k": 5, "10k": 10, hm: 21.0975, m: 42.195 };
const at = (d, t = "18:00") => `${d}T${t}:00.000Z`;
const act = (id, day, min, pace) => ({ id, type: "running", date: at(day, "05:00"), duration: min, distance: Math.round(min * 60 / pace * 100) / 100, source: "screenshot", validationStatus: "user_confirmed" });
function hist(weeks, pattern, pace, current = []) {
  const a = [];
  for (let w = 1; w <= weeks; w++) for (const [d, m] of pattern) a.push(act(`h${w}-${d}`, pekiAddDays(MON, -7 * w + d), m, pace));
  for (const [d, m] of current) if (pekiAddDays(MON, d) <= TODAY) a.push(act(`c-${d}`, pekiAddDays(MON, d), m, pace));
  return a;
}
const ref = (km, min, date) => ({ distanceKm: km, timeMinutes: min, date, kind: "race_best" });
const PROFILES = {
  "B-5K": { goal: "5k", exp: "beginner", race: "2027-03-06", td: [2, 4, 6], acts: hist(3, [[1, 20], [3, 20], [5, 30]], 450), goalMin: 35, refs: [] },
  "R-10K": { goal: "10k", exp: "experienced", race: "2027-03-21", td: [2, 4, 0], acts: hist(4, [[1, 35], [3, 40], [6, 60]], 375, [[1, 35]]), goalMin: 55, refs: [ref(5, 26, "2026-12-05")] },
  "HM-2h": { goal: "hm", exp: "experienced", race: "2027-04-04", td: [1, 3, 4, 0], acts: hist(4, [[0, 40], [2, 45], [3, 40], [6, 80]], 360, [[0, 40], [2, 45]]), goalMin: 119, refs: [ref(10, 54.5, "2026-11-29")] },
  "M-4:20": { goal: "m", exp: "experienced", race: "2027-04-25", td: [1, 2, 4, 6], acts: hist(4, [[1, 45], [2, 50], [4, 45], [6, 105]], 370, [[1, 45], [2, 50]]), goalMin: 260, refs: [ref(21.0975, 122, "2026-11-15")] },
};
function planOf(key, extra = {}) {
  const p = { ...PROFILES[key], ...extra.base };
  const profile = { eventName: key, eventDate: p.race, distanceKm: DIST[p.goal], currentWeeklyKm: 0, recentLongestKm: 0, experience: p.exp, trainingDays: p.td,
    footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: p.refs, goalTimeMinutes: p.goalMin,
    readiness: { reportedAt: at(TODAY, "06:00"), recovery: "fresh", complaints: "none" }, ...extra.profile };
  const r = generateScientificPlan({ profile, activities: extra.acts ?? p.acts, now: at(TODAY), context: TEST_ONLY_CONTEXT, planId: PLAN_ID });
  assert.ok(r.plan, `${key}: plan generated`);
  return r.plan;
}
/** Synthetic approval context: placeholder parameter values only exercise the gate; the checks use PACKAGE1_PROPOSALS. */
const BLOCKS = ["short_history", "goal_capacity_check", "goal_time_check", "progression_corridor"];
const enabledCtx = (blocks = BLOCKS) => {
  const documented = new Set(blocks.flatMap((k) => RUNNING_FOUNDATIONS[k].approvals));
  const values = Object.fromEntries(blocks.map((k) => [k, Object.fromEntries(Object.keys(RUNNING_FOUNDATIONS[k].parameters).map((n) => [n, 1]))]));
  return { documented, values, enabled: new Map(blocks.map((k) => [k, "p1-test"])) };
};
const ON = enabledCtx();

test("production default: every Package 1 check is disabled and names the missing approvals", () => {
  const plan = planOf("M-4:20");
  const s = package1Summary(plan);
  assert.deepEqual(s.shortHistory, { status: "disabled", block: "short_history", missingApprovals: ["SW-34"] });
  assert.deepEqual(s.capacity, { status: "disabled", block: "goal_capacity_check", missingApprovals: ["SW-30"] });
  assert.deepEqual(s.goalTime, { status: "disabled", block: "goal_time_check", missingApprovals: ["SW-30", "SW-31"] });
  assert.deepEqual(s.corridor, { status: "disabled", block: "progression_corridor", missingApprovals: ["SW-29"] });
  // Each block is gated on its own: enabling one does not enable another.
  const only = package1Summary(plan, enabledCtx(["short_history"]));
  assert.equal(only.shortHistory.status, "enabled");
  for (const k of ["capacity", "goalTime", "corridor"]) assert.equal(only[k].status, "disabled", k);
});

test("checks are read-only: the plan is not changed and the planner, adaptation and server do not import Package 1", () => {
  for (const key of Object.keys(PROFILES)) {
    const plan = planOf(key);
    const before = JSON.stringify(plan);
    package1Summary(plan, ON);
    assert.equal(JSON.stringify(plan), before, key);
  }
  for (const file of ["planner.ts", "adapt.ts", "revision.ts", "server.ts", "calendar.ts", "observation.ts", "config.ts", "library.ts", "safety.ts", "protection.ts", "evidence.ts"]) {
    const src = readFileSync(new URL(`../shared/domain/peki/scientific/${file}`, import.meta.url), "utf8");
    assert.equal(/package1/.test(src), false, `${file} must not use Package 1`);
  }
  const src = readFileSync(new URL("../shared/domain/peki/scientific/package1.ts", import.meta.url), "utf8");
  assert.equal(/potential/i.test(src.split("export function goalCapacity")[1].split("return {")[0]), false);
});

test("E-1 data classes: documented runner D, beginner A, experienced newcomer without import S", () => {
  for (const key of ["R-10K", "HM-2h", "M-4:20"]) {
    const r = shortHistory(planOf(key), ON);
    assert.equal(r.dataClass, "D", key);
    assert.equal(r.provisional, false);
  }
  const beginner = shortHistory(planOf("B-5K"), ON);
  assert.equal(beginner.dataClass, "A");
  assert.equal(beginner.reason, "BEGINNER");
  assert.equal(beginner.provisional, true);
  // Experienced newcomer: one week in the app, plausible self-report → S, not treated as a beginner, no goal time from history.
  const newcomer = shortHistory(planOf("HM-2h", { acts: hist(1, [[0, 40], [2, 45], [3, 40], [6, 80]], 360), profile: { currentWeeklyKm: 34, recentLongestKm: 13, recentConsistencyWeeks: 20 } }), ON);
  assert.equal(newcomer.dataClass, "S");
  assert.equal(newcomer.basedOnSelfReport, true);
  assert.equal(newcomer.allowsGoalTimeFromHistory, false);
  // Self-report clearly contradicted by the recorded runs → A.
  const contradicted = shortHistory(planOf("HM-2h", { acts: hist(1, [[0, 40], [2, 45], [3, 40], [6, 80]], 360), profile: { currentWeeklyKm: 90, recentLongestKm: 30 } }), ON);
  assert.equal(contradicted.dataClass, "A");
  assert.equal(contradicted.reason, "SELF_REPORT_CONTRADICTED");
  // No self-report and short history, not a beginner → A.
  const silent = shortHistory(planOf("R-10K", { acts: hist(2, [[1, 35], [3, 40], [6, 60]], 375) }), ON);
  assert.equal(silent.dataClass, "A");
  assert.equal(silent.reason, "SHORT_HISTORY_WITHOUT_SELF_REPORT");
});

test("E-7 shows only the plan value: no long-run step or theoretical cap is ever presented as released", () => {
  const expected = { "B-5K": [30, "no_step_at_this_level"], "R-10K": [60, "checked_in_plan_check"], "HM-2h": [80, "checked_in_plan_check"], "M-4:20": [105, "checked_in_plan_check"] };
  for (const [key, [plan, next]] of Object.entries(expected)) {
    const r = todayCorridor(planOf(key), ON);
    assert.deepEqual([r.planLongRunMinutes, r.nextStep], [plan, next], key);
    assert.deepEqual(Object.keys(r).sort(), ["nextStep", "planLongRunMinutes", "reason", "status"], `${key}: no step, cap or potential value`);
  }
  // The M-4:20 profile is exactly the case where a cap-based shortcut would have promised 110 min although the real
  // plan check also needs fresh tolerated evidence, an unprotected next long run and a normal check-in.
  assert.equal(JSON.stringify(todayCorridor(planOf("M-4:20"), ON)).includes("110"), false);
});

test("E-2 capacity: HM/M only, current basis only, future state without numbers, 5k/10k not assessed", () => {
  assert.equal(goalCapacity(planOf("B-5K"), ON).state, "not_assessed");
  assert.equal(goalCapacity(planOf("R-10K"), ON).state, "not_assessed");
  const hm = goalCapacity(planOf("HM-2h"), ON);
  assert.equal(hm.state, "future_possible");
  assert.deepEqual([hm.weeklyMet, hm.longRunMet, hm.planLongRunMinutes], [true, false, 80]);
  const m = goalCapacity(planOf("M-4:20"), ON);
  assert.equal(m.state, "future_possible", "single 110-min runs do not count: plan value 105 < 120");
  assert.equal(m.planLongRunMinutes, 105);
  for (const r of [hm, m]) assert.deepEqual(Object.keys(r).sort(), ["longRunMet", "planLongRunMinutes", "state", "status", "weeklyMet", "weeklyMinutes"]);
  // Beginner with a marathon goal: weekly basis far below 210 → not yet sufficient.
  const beginnerM = goalCapacity(planOf("B-5K", { base: { goal: "m", race: "2027-09-26" } }), ON);
  assert.equal(beginnerM.state, "not_yet_sufficient");
  // Experienced runner whose basis already meets the HM thresholds → sufficient.
  const strong = goalCapacity(planOf("HM-2h", { acts: hist(4, [[0, 45], [2, 50], [3, 45], [6, 95]], 330, [[0, 45]]) }), ON);
  assert.equal(strong.state, "sufficient");
});

test("E-5/E-6 goal time for all four distances, missing references and the first marathon", () => {
  // 5k beginner without reference → not assessable.
  assert.deepEqual(goalTime(planOf("B-5K"), ON), { status: "enabled", category: "not_assessable", uncertaintyNoteRequired: false, reason: "NO_REFERENCE" });
  // 10k: Riegel 54:12 vs 55:00 → plausible, always with the uncertainty note and the reference marked as own entry.
  const r10 = goalTime(planOf("R-10K"), ON);
  assert.deepEqual([r10.model, r10.estimateMinutes, r10.category, r10.uncertaintyNoteRequired, r10.referenceSource, r10.referenceVerified], ["riegel_1_06", 54, "plausible", true, "self_reported", false]);
  // HM: Riegel 2:00:15 vs 1:59 (−1 %) → plausible; a 1:50 goal (−8.5 %) → ambitious.
  const hm = goalTime(planOf("HM-2h"), ON);
  assert.deepEqual([hm.estimateMinutes, hm.category], [120, "plausible"]);
  assert.equal(goalTime(planOf("HM-2h", { profile: { goalTimeMinutes: 110 } }), ON).category, "ambitious");
  // 5k with a 5-km race result.
  const fiveK = goalTime(planOf("R-10K", { base: { goal: "5k", race: "2027-03-06", goalMin: 26 } }), ON);
  assert.deepEqual([fiveK.estimateMinutes, fiveK.category], [26, "plausible"]);
  // First marathon: Vickers model 1 with HM race result and documented volume → orientation value 4:30, mandatory note.
  const m = goalTime(planOf("M-4:20"), ON);
  assert.equal(m.model, "vickers_vertosick_model1");
  assert.equal(m.estimateMinutes, 270, "rounded to 5 min, no range");
  assert.equal(m.category, "plausible");
  assert.equal(m.uncertaintyNoteRequired, true);
  assert.equal(m.requiresLongRunGrowthNote, true);
  assert.equal(m.referenceVerified, false);
  assert.equal("range" in m || "lower" in m || "upper" in m, false);
  // Marathon without HM result (only a 10k) → not assessable, no flat Riegel+10 min.
  assert.equal(goalTime(planOf("M-4:20", { base: { refs: [ref(10, 52, "2026-12-01")] } }), ON).reason, "NO_HM_REFERENCE");
  // Marathon with a short history → no documented basis.
  assert.equal(goalTime(planOf("M-4:20", { acts: hist(2, [[1, 45], [2, 50], [4, 45], [6, 105]], 370), profile: { currentWeeklyKm: 40, recentLongestKm: 17 } }), ON).reason, "NO_DOCUMENTED_HISTORY");
  // Marathon: four observed weeks, but one week without distances → no documented volume.
  // (Runs without a distance are already excluded by the run selection, so the stored block is adjusted directly.)
  const noKm = planOf("M-4:20");
  noKm.scientific.basis.blocks[0].kmComplete = false;
  assert.equal(goalTime(noKm, ON).reason, "NO_DOCUMENTED_VOLUME");
  // Old reference (> 56 days) and missing goal time.
  assert.equal(goalTime(planOf("R-10K", { base: { refs: [ref(5, 26, "2026-09-01")] } }), ON).reason, "REFERENCE_TOO_OLD");
  assert.equal(goalTime(planOf("R-10K", { profile: { goalTimeMinutes: undefined } }), ON).category, "not_given");
});

test("self-entered references are never shown as verified; only entries marked as race results count", () => {
  // A training test and a legacy entry without a kind are self-entered and not race results → not assessable.
  const test10 = goalTime(planOf("R-10K", { base: { refs: [{ ...ref(5, 26, "2026-12-05"), kind: "training_test" }] } }), ON);
  assert.equal(test10.reason, "NOT_A_RACE_RESULT");
  const legacy = goalTime(planOf("R-10K", { base: { refs: [] }, profile: { performanceDistanceKm: 5, performanceTimeMinutes: 26, performanceDate: "2026-12-05" } }), ON);
  assert.equal(legacy.reason, "NOT_A_RACE_RESULT");
  // A race result entered by an experienced newcomer without documented history → not assessable (own entry alone).
  const newcomer = goalTime(planOf("HM-2h", { acts: hist(1, [[0, 40], [2, 45], [3, 40], [6, 80]], 360), profile: { currentWeeklyKm: 34, recentLongestKm: 13, recentConsistencyWeeks: 20 } }), ON);
  assert.equal(newcomer.reason, "NO_DOCUMENTED_HISTORY");
  // With documented history the race result is used, but always as "self_reported" and never verified.
  for (const key of ["R-10K", "HM-2h", "M-4:20"]) {
    const r = goalTime(planOf(key), ON);
    assert.equal(r.referenceSource, "self_reported", key);
    assert.equal(r.referenceVerified, false, key);
    assert.ok(r.reference && r.reference.ageDays >= 0, key);
  }
});

test("display gate: hidden without scientific mode, without the block approvals or without MED-19", () => {
  // Production: scientific mode active, but nothing approved → hidden, with the exact missing approvals.
  assert.deepEqual(package1DisplayGate("short_history", true), { visible: false, missing: ["SW-34", "MED-19"] });
  assert.deepEqual(package1DisplayGate("goal_capacity_check", true), { visible: false, missing: ["SW-30", "MED-19"] });
  assert.deepEqual(package1DisplayGate("goal_time_check", true), { visible: false, missing: ["SW-30", "SW-31", "MED-19"] });
  assert.deepEqual(package1DisplayGate("progression_corridor", true), { visible: false, missing: ["SW-29", "MED-19"] });
  // Block approved and enabled, but no MED-19 → hidden.
  assert.deepEqual(package1DisplayGate("short_history", true, ON), { visible: false, missing: ["MED-19"] });
  // Everything approved, but the scientific mode is off → hidden.
  const all = { ...ON, documented: new Set([...ON.documented, "MED-19"]) };
  assert.deepEqual(package1DisplayGate("short_history", false, all), { visible: false, missing: ["SCIENTIFIC_MODE"] });
  // Approved but not enabled → hidden.
  assert.deepEqual(package1DisplayGate("short_history", true, { ...all, enabled: new Map() }), { visible: false, missing: ["BLOCK_NOT_ENABLED"] });
  for (const key of BLOCKS) assert.deepEqual(package1DisplayGate(key, true, all), { visible: true }, key);
});

test("marathon model uses the documented original coefficients and Riegel stays the 5k–HM model", () => {
  assert.deepEqual({ ...VICKERS_MODEL1 }, { intercept: 0.16018617, riegel: 0.83076202, milesPer10: 0.06423826, riegelExponent: 1.07 });
  const t = vickersModel1Minutes(21.0975, 122, 39.7);
  assert.ok(Math.abs(t - 270.5) < 0.2, `4:30:30 expected, got ${t}`);
  assert.ok(vickersModel1Minutes(21.0975, 122, 60) < t, "more documented volume → faster estimate (no flat correction)");
  assert.ok(Math.abs(riegelMinutes(5, 26, 10) - 54.2) < 0.05);
  assert.equal(PACKAGE1_PROPOSALS.plausibilityBand, 0.05);
});

test("Codex P2 regression: a confirmed one-off long-run step is no regular plan value and no raised basis", async () => {
  const { codexHmCase, confirmLongSteps } = await import("./support/package1Fixtures.mjs");
  const base = codexHmCase();
  const before = goalCapacity(base.plan, ON);
  assert.deepEqual([before.weeklyMinutes, before.planLongRunMinutes, before.state], [225, 85, "future_possible"]);
  const [step] = await confirmLongSteps(base, 1);
  assert.match(step.before, /85 min/);
  assert.match(step.after, /90 min/, "the real adaptation raised only the next long run to 90 min");
  const long90 = step.plan.weeks.flatMap((w) => w.workouts).filter((w) => w.kind === "long" && w.status === "planned" && w.scientific.durationSeconds === 5400);
  assert.equal(long90.length, 1, "exactly one one-off 90-min unit in the plan");
  assert.ok(long90[0].scientific.reasonCodes.includes("LONG_RUN_STEP_CANDIDATE"));
  const after = goalCapacity(step.plan, ON);
  assert.deepEqual([after.weeklyMinutes, after.planLongRunMinutes, after.longRunMet, after.state], [225, 85, false, "future_possible"], "was 90 / sufficient before the fix");
  assert.equal(todayCorridor(step.plan, ON).planLongRunMinutes, 85, "display shows the regular plan value, not the one-off 90");
});

test("several one-off long-run steps without a confirmed re-assessment keep the regular value", async () => {
  const { codexHmCase, confirmLongSteps } = await import("./support/package1Fixtures.mjs");
  const steps = await confirmLongSteps(codexHmCase(), 3);
  assert.equal(steps.length, 3, "three separate confirmed steps");
  for (const [i, s] of steps.entries()) {
    assert.match(s.after, /90 min/, `step ${i + 1}: still a single +5 min step (no carry-forward, B-4)`);
    const c = goalCapacity(s.plan, ON);
    assert.deepEqual([c.planLongRunMinutes, c.state], [85, "future_possible"], `after step ${i + 1}`);
    assert.equal(todayCorridor(s.plan, ON).planLongRunMinutes, 85);
  }
  // A growth unit whose origin is not traceable in the revision history is never counted as the regular value.
  const orphan = structuredClone(steps[0].plan);
  orphan.adjustments = [];
  assert.equal(goalCapacity(orphan, ON).planLongRunMinutes, 85);
});
