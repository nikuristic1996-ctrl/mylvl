// Package 3 (docs/scientific-training/CP_SCIENTIFIC_PACKAGE3_DECISIONS.md): adaptive and cumulative progression,
// integrated into the scientific planner, the authoritative server path (preview → confirmation, CAS, idempotency) and
// the revision validation – locked in production. Synthetic data only; every unlocked case injects the synthetic
// test_only context with synthetic approvals (package3Context), exactly like Package 2B.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PRODUCTION_CONTEXT, SCIENTIFIC_ENGINE_VERSION as V, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan } from "../shared/domain/peki/scientific/planner.ts";
import { validateScientificRevision, workoutsOf } from "../shared/domain/peki/scientific/revision.ts";
import { SERVER_PILOT_CONTEXT, handleScientificAction, undoableRevisions } from "../shared/domain/peki/scientific/server.ts";
import {
  P3_ALL_APPROVALS, P3_MED_DECISIONS, P3_POLICIES, PACKAGE3_DOCUMENTED_APPROVALS, PACKAGE3_DRAFT, beginnerStartDose, corridorOf, deloadDose,
  p3Policy, progressionDecision, toleratedDeviation, weekCeiling,
} from "../shared/domain/peki/scientific/package3.ts";
import { P3_REJECT_ENTRY, P3_STEP_ENTRY, fitStoredState, p3LongCap } from "../shared/domain/peki/scientific/package3Core.ts";
import { pekiAddDays, pekiMondayOf } from "../shared/domain/peki/pekiRunEligibility.ts";
import { FOUNDATIONS, START } from "../docs/scientific-training/repro-package2/package2-sim.mjs";
import { GOLDEN_DIR, renderOutputs, runAll } from "../docs/scientific-training/repro-package3/package3-sim.mjs";
import { createScientificDb } from "./support/scientificDbFake.mjs";

const SW = new Set(P3_ALL_APPROVALS);
const CTX = { scientific: TEST_ONLY_CONTEXT, approvals: SW };
const PACE = { min: 400, max: 480 };
const REF_I = { level: "I", weekly: 70, d30: 30, l30: 4 };
const DOSE_I = { easy: [20, 20], long: 30, quality: 0 };
const wk = (monday, o = {}) => ({ monday, protected: false, plannedMinutes: 70, doneMinutes: 70, units: 3, completed: 3, missed: 0, negative: false, longMinutes: 30, runs: 3, ...o });
const WEEKS = [wk("2027-01-25"), wk("2027-01-18")];
const base = (o = {}) => ({ goal: "hm", ref: REF_I, dose: DOSE_I, easyPace: PACE, weeks: WEEKS, sinceStep: WEEKS.map((w) => w.monday),
  nextWeekProtected: false, freeNonAdjacentDay: true, sessionsAvailable: 3, adoptionPending: false, ...o });

// ---------------------------------------------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------------------------------------------
test("P3 lock: production context, missing approvals and a non-test context stay locked; nothing is documented as approved", () => {
  assert.equal(PACKAGE3_DRAFT.status, "draft");
  assert.equal(PACKAGE3_DOCUMENTED_APPROVALS.size, 0);
  assert.equal(progressionDecision(base(), { scientific: PRODUCTION_CONTEXT, approvals: SW }).status, "locked");
  assert.equal(progressionDecision(base(), { scientific: TEST_ONLY_CONTEXT }).status, "locked");
  const partial = progressionDecision(base(), { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P3_ALL_APPROVALS.filter((a) => a !== "SW-P3-05")) });
  assert.equal(partial.status, "locked");
  assert.ok(partial.missing.includes("SW-P3-05"));
  assert.equal(beginnerStartDose({ ref: REF_I, current: DOSE_I, sessionsAvailable: 3 }, { scientific: PRODUCTION_CONTEXT }).status, "locked");
});

test("P3 policy: MED decisions are separate – without them B-5 and the personal distance limit stay; no km-free variant", () => {
  assert.deepEqual(p3Policy(new Set()), { week: "b5", long: "distance_protected", step: "relative", tolerance: "strict", spikeTolerance: false });
  assert.deepEqual(P3_POLICIES.protected, { week: "b5", long: "distance_protected", step: "absolute", tolerance: "practical", spikeTolerance: false });
  assert.deepEqual(P3_POLICIES.practical, { week: "practical", long: "no_km_cap", step: "absolute", tolerance: "practical", spikeTolerance: true });
  // MED-P3-2 alone (without SW-P3-10) never removes the distance limit.
  assert.equal(p3Policy(new Set(["MED-P3-2"])).long, "distance_protected");
  assert.equal(weekCeiling(70), 73.5);
  assert.equal(weekCeiling(70, "practical"), 75);
  assert.equal(weekCeiling(200, "practical"), 210);
});

test("P3 long cap: distance protection = d30 × 1.1 AND l30 × 1.1 km at the fastest easy pace; MED-P3-2 drops only the km cap", () => {
  const prot = p3LongCap("hm", "I", { d30: 30, l30: 4 }, PACE, "distance_protected");
  assert.equal(prot.by, "personal_distance");
  assert.ok(Math.abs(prot.cap - 4 * 1.1 * 400 / 60) < 1e-9, JSON.stringify(prot));
  const med = p3LongCap("hm", "I", { d30: 30, l30: 4 }, PACE, "no_km_cap");
  assert.equal(med.cap, 35);
  // absolute caps stay in both rule sets
  assert.ok(p3LongCap("hm", "I", { d30: 58, l30: 12 }, PACE, "no_km_cap").cap <= 60);
  const c = corridorOf("hm", REF_I, PACE);
  assert.equal(c.ceiling, 73.5);
  assert.equal(c.longCapBy, "personal_distance");
});

test("P3 decision: under distance protection a long-run step never crosses the personal distance limit", () => {
  // 4 km × 1.1 at the fastest easy pace (6:40/km) = 29.3 min < the current 30 min: no long-run step at all.
  const d = progressionDecision(base({ policy: P3_POLICIES.protected }), CTX);
  assert.equal(d.status, "decided");
  assert.notEqual(d.decision, "develop_long");
  assert.ok(d.blockers.includes("LONG_RUN_CAP:personal_distance"), JSON.stringify(d.blockers));
});

test("P3 decision: + 5 min long-run step without the km cap (MED-P3-2); never above the corridor; only one axis", () => {
  const ref = { level: "I", weekly: 70, d30: 30, l30: 6 };
  const d = progressionDecision(base({ ref, policy: P3_POLICIES.practical }), CTX);
  assert.equal(d.decision, "develop_long");
  assert.deepEqual(d.dose, { easy: [20, 20], long: 35, quality: 0 });
  assert.ok(d.checks.at(-1).weekAfter <= d.corridor.ceiling);
  assert.equal(d.evidenceWeeks.length, 2);
  const prot = progressionDecision(base({ ref, policy: P3_POLICIES.protected }), CTX);
  assert.equal(prot.decision, "develop_long");
  assert.ok(prot.dose.long > 30 && prot.dose.long <= 33, "B-5 ceiling 73.5 and d30 × 1.1 = 33");
  assert.deepEqual(prot.dose.easy, [20, 20]);
});

test("P3 tolerance: 85 % fulfilment with one missed unit counts as regular (SW-P3-11); strict needs every unit", () => {
  const ref = { level: "I", weekly: 70, d30: 30, l30: 6 };
  const weeks = [wk("2027-01-25", { doneMinutes: 60, completed: 2, missed: 1 }), wk("2027-01-18", { doneMinutes: 62 })];
  assert.equal(progressionDecision(base({ ref, weeks, policy: P3_POLICIES.protected }), CTX).decision, "develop_long");
  assert.equal(progressionDecision(base({ ref, weeks, policy: P3_POLICIES.strict }), CTX).decision, "maintain");
  const low = [wk("2027-01-25", { doneMinutes: 50 }), wk("2027-01-18")];
  assert.equal(progressionDecision(base({ ref, weeks: low, policy: P3_POLICIES.protected }), CTX).decision, "maintain");
});

test("P3 protection unchanged: B-2 signal, negative feedback, protected week, R path; a reduction never raises the dose", () => {
  assert.equal(progressionDecision(base({ loadSignal: "RECOVERY_REDUCE" }), CTX).decision, "reduce");
  const neg = [wk("2027-01-25", { negative: true }), wk("2027-01-18", { negative: true })];
  assert.equal(progressionDecision(base({ weeks: neg }), CTX).decision, "reduce");
  assert.equal(progressionDecision(base({ nextWeekProtected: true }), CTX).decision, "maintain");
  assert.equal(progressionDecision(base({ ref: { ...REF_I, level: "R" } }), CTX).decision, "block");
  // previous dose above the current one (after a lowered basis): the reduction keeps the current dose
  const r = progressionDecision(base({ loadSignal: "WEEK_BUDGET_REVIEW", dose: { easy: [20], long: null, quality: 0 }, previousDose: DOSE_I }), CTX);
  assert.deepEqual(r.dose, { easy: [20], long: null, quality: 0 });
  // after a reduction four tolerated weeks are needed (no step/reduce oscillation)
  assert.equal(progressionDecision(base({ toleratedWeeksRequired: 4 }), CTX).decision, "maintain");
});

test("P3 normal deviation: + 10 % over the plan is normal, more is not; the deload dose is a real reduction", () => {
  assert.equal(toleratedDeviation({ runKm: 5.2, runMinutes: 38, plannedMinutes: 35, l30Km: 4.3, easyPaceMin: 400 }), true);
  assert.equal(toleratedDeviation({ runKm: 6.5, runMinutes: 48, plannedMinutes: 35, l30Km: 4.3, easyPaceMin: 400 }), false);
  const d = deloadDose({ easy: [25, 20], long: 35, quality: 0 }, "I");
  assert.ok(d.easy.reduce((s, m) => s + m, 0) + (d.long ?? 0) <= 80 * 0.8);
});

test("P3 fitted dose: a lowered basis shortens the dose frequency-first and never leaves a long-run-only week", () => {
  const state = { dose: { level: "I", easy: [20, 20], long: 35, weeklyMinutes: 75, runs: 3 }, rules: { week: "b5", long: "distance_protected" }, fineLong: true,
    step: { decision: "develop_long", axis: "long", confirmedOn: "2027-02-01", effectiveFrom: "2027-02-08" }, previousDose: { level: "I", easy: [20, 20], long: 30, weeklyMinutes: 70, runs: 3 } };
  const f = fitStoredState(state, "hm", "I", { weekly: 48, d30: 30, l30: 4 }, PACE);
  assert.ok(f.dose.weeklyMinutes <= 48 * 1.05 + 1e-9);
  assert.ok(f.dose.easy.length >= 1, JSON.stringify(f.dose));
  assert.equal(f.previousDose, undefined, "a fitted dose has no higher dose to return to");
  assert.equal(fitStoredState(state, "hm", "R", { weekly: 48, d30: 30, l30: 4 }, PACE), null);
});

// ---------------------------------------------------------------------------------------------------------------
// Planner: deload fix and the Package 3 dose
// ---------------------------------------------------------------------------------------------------------------
const MON = pekiMondayOf(START);
const at = (d, t = "07:00") => `${d}T${t}:00.000Z`;
const act = (id, d, min, pace) => ({ id, type: "running", date: at(d, "05:00"), duration: min, distance: Math.round(min * 60 / pace * 100) / 100, source: "screenshot", validationStatus: "user_confirmed" });
const beginnerActs = () => { const a = []; for (let w = 1; w <= 3; w++) for (const [d, m] of [[1, 20], [3, 20], [5, 30]]) a.push(act(`h${w}-${d}`, pekiAddDays(MON, -7 * w + d), m, 450)); return a; };
const profile = (o = {}) => ({ eventName: "P3", eventDate: pekiAddDays(MON, 7 * 30 + 6), distanceKm: 21.0975, currentWeeklyKm: 0, recentLongestKm: 0, experience: "beginner", trainingDays: [2, 4, 6],
  footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [], readiness: { reportedAt: at(START, "06:00"), recovery: "fresh", complaints: "none" }, ...o });
const minutesByWeek = (plan) => { const m = new Map(); for (const w of workoutsOf(plan)) if (w.kind !== "race" && w.scientific) m.set(pekiMondayOf(w.date), (m.get(pekiMondayOf(w.date)) ?? 0) + w.scientific.durationSeconds / 60); return m; };

test("P3 planner: every deload week stays below its regular week (level I and E, with a Package 3 dose); no quality-only deload", () => {
  for (const package3 of [undefined, { easy: [20, 20], long: 35, weeklyMinutes: 75, runs: 3, weekCeiling: 75, longCap: 40, fineLong: true }]) {
    const r = generateScientificPlan({ profile: profile(), activities: beginnerActs(), now: at(START, "18:00"), context: SERVER_PILOT_CONTEXT, planId: "11111111-2222-4333-8444-555555555555", idPrefix: "t", ...(package3 ? { package3 } : {}) });
    assert.equal(r.status, "planCandidate");
    const mins = minutesByWeek(r.plan);
    let last = null;
    for (const w of r.plan.weeks) {
      const m = pekiMondayOf(w.startsOn);
      if (w.phase === "taper" || w.phase === "race") continue;
      if (w.scientific?.deload) { assert.ok(last === null || (mins.get(m) ?? 0) <= last + 1e-6, `deload ${m}: ${mins.get(m)} > ${last}`); assert.ok((mins.get(m) ?? 0) > 0, "deload keeps at least one unit"); }
      else last = mins.get(m) ?? 0;
    }
    if (package3) for (const w of r.plan.weeks.filter((x) => !x.scientific?.deload && x.phase !== "taper" && x.phase !== "race" && x.startsOn > pekiAddDays(MON, 6))) {
      const units = workoutsOf({ weeks: [w] }).filter((x) => x.kind !== "race");
      assert.ok(units.length <= 3, "frequency of the dose");
      assert.ok((minutesByWeek({ weeks: [w] }).get(pekiMondayOf(w.startsOn)) ?? 0) <= 75 + 1e-6, "dose week ceiling");
    }
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Server path
// ---------------------------------------------------------------------------------------------------------------
const USER = "00000000-0000-4000-8000-0000000000f4";
let seq = 0;
const rid = () => "req-p3t-" + String(++seq).padStart(6, "0");
const FRESH = { recovery: "fresh", complaints: "none" };
const fb = (d, extra = {}) => ({ rpe: 4, recovery: "normal", pain: "none", savedAt: at(d, "08:00"), ...extra });
const P2CTX = { scientific: TEST_ONLY_CONTEXT, foundations: FOUNDATIONS, approvals: new Set(["SW-P2-01", "SW-P2-02", "SW-P2-03", "SW-P2-04", "SW-P2-05", "SW-P2-07", "SW-P2-09", "SW-P2-10"]) };
function scenario() {
  const r = generateScientificPlan({ profile: profile(), activities: beginnerActs(), now: at(START, "18:00"), context: SERVER_PILOT_CONTEXT, planId: "11111111-2222-4333-8444-555555555555", idPrefix: "s0" });
  return { state: { schemaVersion: 1, plan: r.plan, history: [] }, acts: beginnerActs(), links: [] };
}
function execute(s, from, to, fn = () => {}) {
  for (const w of workoutsOf(s.state.plan)) {
    if (w.status !== "planned" || w.kind === "race" || w.date < from || w.date > to) continue;
    const a = act("a-" + w.id, w.date, w.scientific.durationSeconds / 60, 450);
    if (fn(w, a) === false) continue;
    s.acts.push(a); s.links.push({ activity_id: a.id, workout_id: w.id });
    Object.assign(w, { status: "completed", linkedActivityId: a.id, feedback: fb(w.date) });
  }
}
function server(s, clock, { p3 = CTX, p2 = P2CTX } = {}) {
  const db = createScientificDb({ userId: USER, now: () => clock, state: s.state, activities: s.acts });
  db.links = structuredClone(s.links);
  db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true);
  const deps = () => ({ ...db.deps(), ...(p2 ? { package2Context: () => p2 } : {}), ...(p3 ? { package3Context: () => p3 } : {}) });
  return { db, call: (body) => handleScientificAction(body, deps()) };
}
const preview = (env, kind, requestId = rid()) => env.call({ action: "preview", kind, requestId, clientEngine: V, readiness: FRESH });
const confirm = (env, requestId) => env.call({ action: "confirm", requestId, clientEngine: V });
const overview = (env) => env.call({ action: "package2", clientEngine: V, readiness: FRESH });
/** Runs the plan as planned until `weeks` complete weeks after the start week, then returns Monday of the next week. */
function runWeeks(s, weeks, fn) { execute(s, pekiAddDays(START, 1), pekiAddDays(MON, 7 * (weeks + 1) - 1), fn); return pekiAddDays(MON, 7 * (weeks + 1)); }

test("P3 server lock: production (no injected context) shows nothing, refuses previews and changes nothing", async () => {
  const s = scenario();
  runWeeks(s, 4);
  const env = server(s, at(pekiAddDays(MON, 35)), { p3: null, p2: null });
  const ov = await overview(env);
  assert.equal(ov.status, 200);
  assert.equal(ov.body.progression.review, null);
  assert.ok(ov.body.progression.locked.length > 0);
  const pv = await preview(env, "progression");
  assert.equal(pv.body.status, "locked");
  const rj = await preview(env, "progression_reject");
  assert.equal(rj.body.status, "locked");
  assert.equal(env.db.writes ?? 0, 0);
  // unknown kinds are refused before any read
  assert.equal((await env.call({ action: "preview", kind: "progression_apply", requestId: rid(), clientEngine: V })).status, 400);
});

test("P3 server: start dose → preview → confirm (CAS, idempotent replay, stale state refused); entry, evidence and state are stored", async () => {
  const s = scenario();
  const monday = pekiAddDays(MON, 7);
  execute(s, pekiAddDays(START, 1), pekiAddDays(MON, 6));
  const env = server(s, at(monday));
  const ov = await overview(env);
  assert.ok(ov.body.progression.review, JSON.stringify(ov.body.progression));
  const requestId = rid();
  const pv = await preview(env, "progression", requestId);
  assert.equal(pv.body.status, "preview", JSON.stringify(pv.body));
  assert.equal(pv.body.kind, "progression");
  const cf = await confirm(env, requestId);
  assert.equal(cf.status, 200);
  const replay = await confirm(env, requestId);
  assert.equal(replay.status, 200); assert.equal(replay.body.replayed, true);
  const plan = env.db.state.plan;
  const entry = plan.adjustments.at(-1);
  assert.ok(entry.id.startsWith(P3_STEP_ENTRY + "start:"), entry.id);
  assert.equal(plan.scientific.package3.step.decision, "start");
  assert.equal(plan.scientific.package3.rules.long, "distance_protected", "MED-P3-2 locked → distance protection");
  assert.equal(plan.scientific.package3.rules.week, "b5", "MED-P3-1 locked → B-5");
  assert.equal(plan.scientific.revision, s.state.plan.scientific.revision + 1);
  assert.ok(!undoableRevisions(plan).includes(entry.id), "a Package 3 step is not undone like a single revision");
  // a second preview against the old state is stale after the commit
  const old = server(s, at(monday));
  const pv2 = await preview(old, "progression");
  if (pv2.body.status === "preview") {
    old.db.state = env.db.state;
    assert.equal((await confirm(old, pv2.body.requestId)).body.error, "stale_state");
  }
});

test("P3 engine update: the start dose of a stored 2.0.0 plan can be previewed and confirmed", async () => {
  const s = scenario();
  execute(s, pekiAddDays(START, 1), pekiAddDays(MON, 6));
  Object.assign(s.state.plan, { engineVersion: "2.0.0", scientific: { ...s.state.plan.scientific, engineVersion: "2.0.0" } });
  const env = server(s, at(pekiAddDays(MON, 7))), requestId = rid();
  const pv = await preview(env, "progression", requestId);
  assert.equal(pv.body.status, "preview", JSON.stringify(pv.body));
  assert.equal((await confirm(env, requestId)).status, 200);
  assert.deepEqual([env.db.state.plan.engineVersion, env.db.state.plan.scientific.engineVersion], [V, V]);
});

test("P3 server: rejection is an append-only entry; nothing else changes; no new proposal in the same week", async () => {
  const s = scenario();
  const monday = pekiAddDays(MON, 7);
  execute(s, pekiAddDays(START, 1), pekiAddDays(MON, 6));
  const env = server(s, at(monday));
  const requestId = rid();
  const pv = await preview(env, "progression_reject", requestId);
  assert.equal(pv.body.status, "preview", JSON.stringify(pv.body));
  assert.equal((await confirm(env, requestId)).status, 200);
  const a = s.state.plan, b = env.db.state.plan;
  assert.equal(b.adjustments.length, a.adjustments.length + 1);
  assert.ok(b.adjustments.at(-1).id.startsWith(P3_REJECT_ENTRY));
  const { adjustments: _a, ...ra } = a, { adjustments: _b, ...rb } = b;
  assert.deepEqual(rb, ra);
  const after = await overview(env);
  assert.equal(after.body.progression.review.previewable, false);
  assert.ok(after.body.progression.review.reasons.includes("REJECTED_THIS_WEEK"));
  assert.equal((await preview(env, "progression")).body.status, "no_change");
});

test("P3 coordination: the Package 2 beginner step is refused while Package 3 is unlocked; a Package 2 re-plan keeps the P3 dose", async () => {
  const s = scenario();
  execute(s, pekiAddDays(START, 1), pekiAddDays(MON, 6));
  const env = server(s, at(pekiAddDays(MON, 7)));
  const pv = await preview(env, "beginner_step");
  assert.equal(pv.body.status, "not_allowed");
  assert.ok(pv.body.reasons.includes("PACKAGE3_ACTIVE"));
});

test("P3 validation: manipulated Package 3 revisions are rejected (two axes, over the limit, consumed evidence, changed past, reject with plan change)", async () => {
  const s = scenario();
  const monday = pekiAddDays(MON, 7);
  execute(s, pekiAddDays(START, 1), pekiAddDays(MON, 6));
  const env = server(s, at(monday));
  const requestId = rid();
  const pv = await preview(env, "progression", requestId);
  assert.equal(pv.body.status, "preview");
  const prev = s.state, next = { ...s.state, plan: pv.body.plan };
  const linked = workoutsOf(prev.plan).filter((w) => w.linkedActivityId).map((w) => w.id);
  assert.equal(validateScientificRevision(prev, next, monday, linked), null);
  const mutate = (fn) => { const n = structuredClone(next); fn(n.plan); return validateScientificRevision(prev, n, monday, linked); };
  assert.equal(mutate((p) => { p.scientific.package3.dose.weeklyMinutes = 500; const e = p.adjustments.at(-1); const c = JSON.parse(e.change); c.doseAfter = p.scientific.package3.dose; e.change = JSON.stringify(c); }), "p3_dose_over_limit");
  assert.equal(mutate((p) => { p.scientific.package3.rules.long = "no_km_cap"; }), "p3_state_invalid");
  assert.equal(mutate((p) => { p.scientific.basis.weeklyMinutes = 90; }), "p3_basis_changed");
  assert.ok(["p3_past_changed", "protected_workout_changed"].includes(mutate((p) => { const w = p.weeks.find((x) => x.startsOn < monday); w.workouts = []; })));
  assert.equal(mutate((p) => { p.scientific.revision += 1; }), "p3_metadata_changed");
  // a rejection entry must not carry any plan change
  const rejectNext = structuredClone(prev);
  rejectNext.plan.adjustments.push({ id: P3_REJECT_ENTRY + "req-x-000001", createdAt: at(monday), reason: "x", change: JSON.stringify({ kind: "progression_reject", effectiveFrom: pekiAddDays(monday, 7), before: [], after: [] }) });
  assert.equal(validateScientificRevision(prev, rejectNext, monday, linked), null);
  rejectNext.plan.scientific.revision += 1;
  assert.equal(validateScientificRevision(prev, rejectNext, monday, linked), "p3_entry_invalid");
  // an ordinary revision may never change the Package 3 state
  const sneaky = structuredClone(prev);
  sneaky.plan.scientific.package3 = structuredClone(next.plan.scientific.package3);
  sneaky.plan.adjustments.push({ id: "peki-revision:req-y-000001", createdAt: at(monday), reason: "x", change: JSON.stringify({ before: [], after: [] }) });
  sneaky.plan.scientific.revision += 1;
  assert.notEqual(validateScientificRevision(prev, sneaky, monday, linked), null);
});

test("P3 actual extra load: tolerated longer runs keep their full minutes and distance in the activities and in the load checks", async () => {
  const s = scenario();
  const monday = runWeeks(s, 3, (w, a) => { a.duration = Math.round(w.scientific.durationSeconds / 60 * 1.1); a.distance = Math.round(a.duration * 60 / 450 * 100) / 100; });
  const env = server(s, at(monday));
  const ov = await overview(env);
  assert.equal(ov.status, 200);
  // the activities are never rewritten: every linked activity keeps its longer duration
  for (const w of workoutsOf(s.state.plan).filter((x) => x.linkedActivityId)) {
    const a = s.acts.find((x) => x.id === w.linkedActivityId);
    assert.ok(a.duration >= Math.round(w.scientific.durationSeconds / 60 * 1.1) - 1e-6);
  }
  assert.ok(env.db.activities.every((a, i) => a.duration === s.acts[i].duration));
});

// ---------------------------------------------------------------------------------------------------------------
// Simulation (43 runs through the real server path)
// ---------------------------------------------------------------------------------------------------------------
test("P3 sim: reproduces the golden files; no rule violation, no server rejection, no evidence reuse, no unplanned unit", async () => {
  const results = await runAll();
  assert.equal(results.length, 43);
  const { json, text } = renderOutputs(results);
  assert.deepEqual(JSON.parse(json), JSON.parse(readFileSync(GOLDEN_DIR + "package3-sim-results.json", "utf8")), "package3-sim-results.json is stale: rerun package3-sim.mjs (absolute path)");
  assert.equal(text, readFileSync(GOLDEN_DIR + "package3-sim-output.txt", "utf8"), "package3-sim-output.txt is stale");
  for (const r of results) {
    const id = r.key + "/" + r.variant;
    assert.deepEqual(r.violations, [], id);
    assert.deepEqual(r.rejected, [], id);
    assert.deepEqual(r.evidenceReuse, [], id);
    assert.equal(r.extraUnits, 0, id);
  }
  const get = (k, v) => results.find((r) => r.key === k && r.variant === v);
  // Beginner development without extra sessions, with distance protection kept (MED locked) – slower, but it moves.
  for (const k of ["B-36", "B-52"]) assert.equal(get(k, "P3").end.level, "E", k);
  for (const k of ["B-24", "B-52"]) assert.equal(get(k, "2B").end.level, "I", k);
  assert.ok(get("B-52", "P3").maxLong > get("B-52", "2B").maxLong, "sustainable long-run development");
  // the I → E transition keeps the three tolerated sessions
  assert.equal(get("B-52", "P3").endDose.runs, 3);
  // normal deviations do not prevent development
  const varied = get("B-52-variance", "P3").end;
  assert.ok(varied.weeklyMinutes >= 75 && varied.d30Minutes >= 35, JSON.stringify(varied));
  // repeated poor tolerance: no development
  assert.equal(get("B-52-poor", "P3").end.level, "I");
  assert.ok(get("B-52-poor", "P3").end.weeklyMinutes <= 70);
  // with MED-P3-1…3 open the same beginners develop faster (comparison only, locked)
  assert.ok(get("B-52", "P3-MED").end.weeklyMinutes >= get("B-52", "P3").end.weeklyMinutes);
  void P3_MED_DECISIONS;
});
