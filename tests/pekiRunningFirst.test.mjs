// Phase 9.5d.8b.1 (Running First), reduced to Running Only (E-K1, cp-ro-1): the layer-B adapter for additional loads,
// the D15 additional-load rules and the D19 C confirmation are removed (classification «obsolete multisport»). What stays
// here: compatibility of profiles without sport fields, the explanations, the architecture boundary and the prepared
// running-core blocks. The Running Only acceptance criteria RO-* live in tests/pekiRunningOnly.test.mjs.
// Synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { handleScientificAction, sanitizeProfile } from "../shared/domain/peki/scientific/server.ts";
import { SCIENTIFIC_ENGINE_VERSION, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan } from "../shared/domain/peki/scientific/planner.ts";
import { explainPlan, explainWeek } from "../shared/domain/peki/scientific/explain.ts";
import { validateScientificDocument } from "../shared/domain/peki/scientific/planDocument.ts";
import { generatePekiPlan } from "../shared/domain/peki/pekiEngine.ts";
import { createScientificDb } from "./support/scientificDbFake.mjs";
import { GOALS, NOW, TODAY, day, freshCheckIn, observedBase, profile } from "./support/scientificFixtures.mjs";

const V = SCIENTIFIC_ENGINE_VERSION;
const PLAN_ID = "11111111-2222-4333-8444-555555555555";
const plan = (p, activities = observedBase()) => generateScientificPlan({ profile: p, activities, now: NOW, context: TEST_ONLY_CONTEXT, planId: PLAN_ID, createdAt: NOW });
const runningOnly = (goal, extra = {}) => {
  const p = profile({ goal, experience: goal === "5k" ? "beginner" : "experienced", readiness: freshCheckIn(), ...extra });
  delete p.footballDays; delete p.footballMatchDays; delete p.otherSportDays;
  return p;
};
const allWorkouts = (p) => p.weeks.flatMap((w) => w.workouts);

test("server profile validation accepts a profile without sport fields and still rejects invalid running values", () => {
  for (const goal of Object.keys(GOALS)) {
    const p = runningOnly(goal, { readiness: undefined });
    const clean = sanitizeProfile(p, TODAY);
    assert.ok(clean, goal);
    assert.equal("footballDays" in clean, false, "a missing list is not invented");
    assert.ok(sanitizeProfile({ ...p, footballDays: [] }, TODAY));
    assert.ok(sanitizeProfile({ ...p, footballDays: null }, TODAY), "null is treated as missing");
  }
  const p = runningOnly("10k", { readiness: undefined });
  // Running Only: historical sport fields are no planning input any more, so even malformed values of older clients
  // never block a save; they are stored as empty lists (RO-S1).
  assert.deepEqual(sanitizeProfile({ ...p, footballDays: [9] }, TODAY).footballDays, []);
  assert.deepEqual(sanitizeProfile({ ...p, otherSportDays: ["Tue"] }, TODAY).otherSportDays, []);
  assert.equal(sanitizeProfile({ ...p, trainingDays: [] }, TODAY), null, "run days stay required");
  assert.equal(sanitizeProfile({ ...p, trainingDays: [9] }, TODAY), null, "run days stay validated");
  const { trainingDays, ...noDays } = p;
  assert.equal(sanitizeProfile(noDays, TODAY), null);
});

test("missing and empty sport lists plan identically for all four goals; no load block exists", () => {
  for (const goal of Object.keys(GOALS)) {
    const missing = plan(runningOnly(goal));
    const empty = plan({ ...runningOnly(goal), footballDays: [], footballMatchDays: [], otherSportDays: [] });
    assert.equal(missing.status, "planCandidate", `${goal}: ${JSON.stringify(missing).slice(0, 200)}`);
    assert.deepEqual(missing.plan.weeks, empty.plan.weeks, goal);
    assert.deepEqual(missing.plan.scientific, empty.plan.scientific, goal);
    assert.deepEqual(missing.plan.warnings, empty.plan.warnings, goal);
    const kinds = new Set(allWorkouts(missing.plan).map((w) => w.kind));
    assert.ok(kinds.has("easy") && kinds.has("race"), goal);
    assert.equal("additionalLoads" in explainPlan(missing.plan), false, `${goal}: the explanation has no additional-load part`);
    for (const w of missing.plan.weeks) {
      const e = explainWeek(missing.plan, w);
      assert.equal(e.blockedDays.filter((b) => b.rule !== "next_to_race").length, 0, `${goal}: only the race blocks days`);
    }
  }
});

test("all four goals can be created and confirmed on the server without sport fields", async () => {
  for (const goal of Object.keys(GOALS)) {
    const db = createScientificDb({ userId: "00000000-0000-4000-8000-0000000000a1", now: () => NOW, state: null, activities: observedBase({ perWeek: 4, minutes: 50, longMinutes: 100 }) });
    db.setMode("pilot"); db.setGrant("00000000-0000-4000-8000-0000000000a1", true); db.setOptIn(true);
    let n = 0;
    const call = (body) => handleScientificAction(body, db.deps({ newPlanId: () => `aaaaaaaa-bbbb-4ccc-8ddd-${String(++n).padStart(12, "0")}` }));
    const requestId = `req-rf-${goal}-000001`;
    const p = await call({ action: "preview", kind: "create", requestId, clientEngine: V, profile: runningOnly(goal, { readiness: undefined }) });
    assert.equal(p.status, 200, `${goal}: ${JSON.stringify(p.body).slice(0, 300)}`);
    assert.equal(p.body.status, "preview", goal);
    const c = await call({ action: "confirm", requestId, clientEngine: V });
    assert.equal(c.status, 200, goal);
    assert.equal(c.body.state.plan.engineVersion, V);
    assert.equal(c.body.state.plan.profile.footballDays, undefined, `${goal}: nothing is invented in the stored profile`);
  }
});

test("explanations are pure, name only race and running rules and only offer alternatives that satisfy them", () => {
  const p = profile({ goal: "m", experience: "experienced", footballDays: [2, 4], footballMatchDays: [0], readiness: freshCheckIn() });
  const r = plan(p);
  assert.equal(r.status, "planCandidate");
  const before = structuredClone(r.plan);
  const whole = explainPlan(r.plan);
  const weeks = r.plan.weeks.map((w) => explainWeek(r.plan, w));
  assert.deepEqual(r.plan, before, "explanations do not mutate the plan");
  assert.equal("runDaysWithAdditionalLoad" in whole, false);
  for (const [i, e] of weeks.entries()) {
    assert.equal(e.blockedDays.some((b) => b.rule !== "next_to_race"), false, `week ${i + 1}: no sport-day block`);
    for (const a of e.alternatives) {
      if (a.kind !== "add_run_day") continue;
      assert.equal(p.trainingDays.includes(a.weekday), false, `alternative ${a.weekday} in week ${i + 1} is already a run day`);
    }
  }
  const beginner = plan(profile({ goal: "5k", experience: "beginner", readiness: freshCheckIn() }), observedBase({ perWeek: 2, minutes: 25, longMinutes: 0 }));
  if (beginner.status === "planCandidate") {
    for (const w of beginner.plan.weeks) {
      const e = explainWeek(beginner.plan, w);
      const q = e.missing.find((m) => m.item === "quality");
      if (q) assert.deepEqual(q.causes, ["base_level"]);
    }
  }
});

test("legacy engine and document validation work without sport fields", () => {
  const legacyInput = { eventName: "Legacy 10k", eventDate: day(84), distanceKm: 10, currentWeeklyKm: 20, recentLongestKm: 8, experience: "experienced",
    trainingDays: [1, 3, 5, 6], performanceResults: [], today: TODAY };
  const legacy = generatePekiPlan(legacyInput);
  const legacyEmpty = generatePekiPlan({ ...legacyInput, footballDays: [], otherSportDays: [] });
  assert.deepEqual(legacy.weeks, legacyEmpty.weeks);
  const r = plan(runningOnly("hm"));
  assert.equal(validateScientificDocument({ schemaVersion: 1, plan: r.plan, history: [] }, TODAY), null);
});

test("architecture: planning modules never read sport fields; the additional-load adapter and UI are gone", () => {
  const READ = /\.(footballDays|footballMatchDays|otherSportDays|otherSportLabel)\b|\[\s*["'](footballDays|footballMatchDays|otherSportDays)["']\s*\]/;
  for (const file of ["planner.ts", "calendar.ts", "adapt.ts", "revision.ts", "explain.ts", "observation.ts", "safety.ts"]) {
    const src = readFileSync(new URL(`../shared/domain/peki/scientific/${file}`, import.meta.url), "utf8");
    assert.equal(READ.test(src), false, `${file} must not read historical sport fields`);
    assert.equal(src.includes("additionalLoad"), false, `${file} must not use the removed adapter`);
  }
  for (const file of ["shared/domain/peki/scientific/additionalLoad.ts", "src/features/peki/extraLoads.ts", "src/features/peki/PekiExtraLoads.tsx"]) {
    assert.equal(existsSync(new URL(`../${file}`, import.meta.url)), false, `${file} is removed`);
  }
  const FORBIDDEN = /from\s+"[^"]*(\/(exp|Exp)(\/|\.|"|[A-Z])|[Gg]armin|[Aa]ward|supabase)|\.rpc\(/;
  for (const file of ["shared/domain/peki/scientific/explain.ts", "src/features/peki/PekiPlanExplanation.tsx"]) {
    const imports = readFileSync(new URL(`../${file}`, import.meta.url), "utf8").split("\n").filter((l) => /^\s*import\b/.test(l)).join("\n");
    assert.equal(FORBIDDEN.test(imports), false, `${file} imports: ${imports}`);
  }
});

test("prepared running-core blocks carry no thresholds, are not wired into planning and list their approvals", async () => {
  const { RUNNING_FOUNDATIONS, ENABLED_FOUNDATIONS, DOCUMENTED_APPROVALS, foundationStatus, foundationParameters, approvalMatrix } =
    await import("../shared/domain/peki/scientific/runningFoundations.ts");
  const keys = Object.keys(RUNNING_FOUNDATIONS);
  assert.deepEqual([...keys].sort(), ["basis_rebasing", "beginner_plan", "build_up_plan", "deload_and_taper", "frequency_adjustment", "goal_capacity_check",
    "goal_time_check", "long_run_progression", "pace_from_reference", "progression_corridor", "race_specific_quality", "short_history", "weekly_volume_progression"]);
  assert.equal(ENABLED_FOUNDATIONS.size, 0, "nothing enabled");
  assert.equal(DOCUMENTED_APPROVALS.size, 0, "no approval documented in code");
  for (const key of keys) {
    const spec = RUNNING_FOUNDATIONS[key];
    for (const p of Object.values(spec.parameters)) assert.equal(p.value, null, `${key}: no threshold before approval`);
    assert.equal(foundationStatus(key).status, "not_approved", key);
    assert.equal(foundationParameters(key), null, key);
    assert.equal(spec.version, null, `${key}: not implemented yet`);
    assert.ok(spec.approvals.length > 0 && spec.acceptanceTests.length > 0 && spec.current && spec.proposal && spec.basis.length > 0, key);
    for (const p of Object.values(spec.parameters)) assert.ok(spec.approvals.includes(p.approval), `${key}: parameter approval is listed`);
    assert.ok(Object.isFrozen(spec) && Object.isFrozen(spec.parameters), `${key}: contract is immutable`);
  }
  assert.ok(RUNNING_FOUNDATIONS.goal_time_check.invariants.some((i) => i.includes("D20 A")));
  assert.deepEqual(RUNNING_FOUNDATIONS.progression_corridor.decisions, ["D16 A"]);
  const approvals = approvalMatrix().map((row) => row.approval);
  for (const id of ["SW-05", "SW-08", "SW-10", "SW-12", "SW-29", "SW-30", "SW-31", "SW-32", "SW-33", "SW-34", "MED-19"]) assert.ok(approvals.includes(id), id);
  for (const file of ["planner.ts", "adapt.ts", "revision.ts", "server.ts", "calendar.ts", "observation.ts", "config.ts", "library.ts", "safety.ts"]) {
    const src = readFileSync(new URL(`../shared/domain/peki/scientific/${file}`, import.meta.url), "utf8");
    assert.equal(src.includes("runningFoundations"), false, `${file} must not use the prepared blocks yet`);
  }
});

test("each block can later be approved, enabled and versioned on its own without enabling another block", async () => {
  const { RUNNING_FOUNDATIONS, foundationStatus, foundationParameters } = await import("../shared/domain/peki/scientific/runningFoundations.ts");
  // Synthetic placeholder numbers (1, 2, …) only exercise the mechanism; they are not proposals for real values.
  for (const key of Object.keys(RUNNING_FOUNDATIONS)) {
    const spec = RUNNING_FOUNDATIONS[key];
    const values = { [key]: Object.fromEntries(Object.keys(spec.parameters).map((name, i) => [name, i + 1])) };
    const documented = new Set(spec.approvals);
    assert.equal(foundationStatus(key, { values }).status, "not_approved", `${key}: values without approval stay inactive`);
    if (Object.keys(spec.parameters).length) assert.equal(foundationStatus(key, { documented }).status, "not_approved", `${key}: approval without values stays inactive`);
    assert.equal(foundationStatus(key, { documented, values }).status, "approved_not_enabled", `${key}: approved but not enabled`);
    const enabled = new Map([[key, "2.1.0-test"]]);
    assert.deepEqual(foundationStatus(key, { documented, values, enabled }), { key, status: "enabled", version: "2.1.0-test" });
    assert.deepEqual(foundationParameters(key, { documented, values, enabled }), values[key]);
    for (const other of Object.keys(RUNNING_FOUNDATIONS)) {
      if (other === key) continue;
      assert.notEqual(foundationStatus(other, { documented, values, enabled }).status, "enabled", `${key} must not enable ${other}`);
    }
  }
});

test("the approval list in the 8b.2a document covers every building block with its approvals and acceptance tests", async () => {
  const { RUNNING_FOUNDATIONS } = await import("../shared/domain/peki/scientific/runningFoundations.ts");
  const doc = readFileSync(new URL("../docs/scientific-training/CP_SCIENTIFIC_9_5D8B2A_VALIDATION.md", import.meta.url), "utf8");
  for (const spec of Object.values(RUNNING_FOUNDATIONS)) {
    const row = doc.split("\n").find((line) => line.includes("`" + spec.key + "`"));
    assert.ok(row, `${spec.key} listed`);
    for (const a of spec.approvals) assert.ok(row.includes(a), `${spec.key}: ${a}`);
    for (const at of spec.acceptanceTests) assert.ok(row.includes(at), `${spec.key}: ${at}`);
  }
});
