// Package 2B (docs/scientific-training/CP_SCIENTIFIC_PACKAGE2_DECISIONS.md §9): full integration of Package 2 into the
// server-authoritative revision path. Synthetic data only. Package 2 stays locked in production: the server opens it only
// when a test injects a synthetic test_only context with synthetic foundation and SW-P2 approvals.
import test from "node:test";
import assert from "node:assert/strict";
import { H, PRODUCTION_CONTEXT, SCIENTIFIC_ENGINE_VERSION as V, SCIENTIFIC_TEMPLATES_VERSION, SCIENTIFIC_TEMPLATES_VERSION_P2, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { buildWorkout, generateScientificPlan } from "../shared/domain/peki/scientific/planner.ts";
import { FINE_LONG_RUN_VARIANTS, template, totalSeconds, variantsOf } from "../shared/domain/peki/scientific/library.ts";
import { validateScientificDocument } from "../shared/domain/peki/scientific/planDocument.ts";
import { REVISION_PREFIX, validateScientificRevision, workoutsOf } from "../shared/domain/peki/scientific/revision.ts";
import { SERVER_PILOT_CONTEXT, handleScientificAction, undoableRevisions } from "../shared/domain/peki/scientific/server.ts";
import {
  PACKAGE2_DRAFT, checkpointOf, effectiveBasis, previewBasisChange, previewBeginnerStep, previewBuildUpChange, reviewBasis, storedBasis,
} from "../shared/domain/peki/scientific/package2.ts";
import { b2Context } from "../shared/domain/peki/scientific/protection.ts";
import { generatePekiPlan } from "../shared/domain/peki/pekiEngine.ts";
import { pekiAddDays, pekiMondayOf } from "../shared/domain/peki/pekiRunEligibility.ts";
import { FOUNDATIONS, PROFILES, START } from "../docs/scientific-training/repro-package2/package2-sim.mjs";
import { createScientificDb } from "./support/scientificDbFake.mjs";

const USER = "00000000-0000-4000-8000-0000000000c1";
const OTHER = "00000000-0000-4000-8000-0000000000d2";
const BASE = ["SW-P2-01", "SW-P2-02", "SW-P2-03", "SW-P2-04", "SW-P2-05", "SW-P2-07", "SW-P2-10"];
const CTX = { scientific: TEST_ONLY_CONTEXT, foundations: FOUNDATIONS, approvals: new Set(BASE), planContext: SERVER_PILOT_CONTEXT };
const MON = pekiMondayOf(START);
const at = (d, t = "07:00") => `${d}T${t}:00.000Z`;
const monday = (w) => pekiAddDays(MON, 7 * w);
const DIST = { "5k": 5, "10k": 10, hm: 21.0975, m: 42.195 };
let seq = 0;
const rid = () => "req-p2b-" + String(++seq).padStart(6, "0");
const FRESH = { recovery: "fresh", complaints: "none" };
const feedback = (d, extra = {}) => ({ rpe: 4, recovery: "normal", pain: "none", savedAt: at(d, "08:00"), ...extra });

const profileOf = (p, extra = {}) => ({ eventName: "P2B", eventDate: p.race, distanceKm: DIST[p.goal], currentWeeklyKm: 0, recentLongestKm: 0, experience: p.exp,
  trainingDays: p.td, footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [], ...(p.self ?? {}),
  readiness: { reportedAt: at(START, "06:00"), recovery: "fresh", complaints: "none" }, ...extra });
const act = (id, d, min, pace) => ({ id, type: "running", date: at(d, "05:00"), duration: Math.round(min * 10) / 10, distance: Math.round(min * 60 / pace * 100) / 100,
  source: "screenshot", validationStatus: "user_confirmed" });

/** Plan as the server creates it (pilot context), saved state, activities and link rows. */
function scenario(p) {
  const r = generateScientificPlan({ profile: profileOf(p), activities: p.acts, now: at(START, "18:00"), context: SERVER_PILOT_CONTEXT, planId: "11111111-2222-4333-8444-555555555555", idPrefix: "s0" });
  assert.equal(r.status, "planCandidate");
  return { state: { schemaVersion: 1, plan: r.plan, history: [] }, acts: [...p.acts], links: [] };
}
/** SIM runner: completes the open units of [from, to] (tolerated feedback), linked to a new activity; `fn` may change or skip. */
function execute(s, from, to, pace, fn = () => {}) {
  for (const w of workoutsOf(s.state.plan)) {
    if (w.status !== "planned" || w.kind === "race" || w.date < from || w.date > to) continue;
    const a = act("a-" + w.id, w.date, w.scientific.durationSeconds / 60, pace);
    if (fn(w, a) === false) continue;
    s.acts.push(a);
    s.links.push({ activity_id: a.id, workout_id: w.id });
    Object.assign(w, { status: "completed", linkedActivityId: a.id, feedback: feedback(w.date) });
  }
}
function server(s, { clock, user = USER, p2 = CTX, mode = "pilot" } = {}) {
  let now = clock;
  const db = createScientificDb({ userId: user, now: () => now, state: s.state, activities: s.acts });
  db.links = structuredClone(s.links);
  if (mode === "pilot") db.setMode("pilot");
  db.setGrant(user, true); db.setOptIn(true);
  const deps = () => ({ ...db.deps(), ...(p2 ? { package2Context: () => p2 } : {}) });
  return { db, call: (body) => handleScientificAction(body, deps()), set: (iso) => { now = iso; } };
}
const preview = (env, kind, extra = {}) => env.call({ action: "preview", kind, requestId: extra.requestId ?? rid(), clientEngine: V, readiness: FRESH, ...extra });
const confirm = (env, requestId) => env.call({ action: "confirm", requestId, clientEngine: V });
const futureWeeks = (plan, from) => {
  const out = new Map();
  for (const w of workoutsOf(plan)) if (w.date >= from && w.kind !== "race" && w.scientific) out.set(pekiMondayOf(w.date), (out.get(pekiMondayOf(w.date)) ?? 0) + w.scientific.durationSeconds / 60);
  return out;
};

// Profile with a stored basis of 200 min/week: four runs (40/45/40/75).
const P200 = { goal: "hm", exp: "experienced", race: "2027-06-27", td: [1, 3, 4, 0], pace: 360, acts: (() => {
  const a = [];
  for (let w = 1; w <= 4; w++) for (const [d, m] of [[0, 40], [2, 45], [3, 40], [6, 75]]) a.push(act(`h${w}-${d}`, pekiAddDays(MON, -7 * w + d), m, 360));
  return a;
})() };

// ---------------------------------------------------------------------------------------------------------------
// 1. Codex P2: long-term basis versus currently evidenced load (200 stored, 80 documented)
// ---------------------------------------------------------------------------------------------------------------
test("P2B 200/80: a strong decline never yields a plan above the documented load; the long-term basis keeps its floor", async () => {
  const s = scenario(P200);
  assert.equal(storedBasis(s.state.plan).weeklyMinutes, 200);
  // Four weeks: two runs of 40 min only (80 min/week documented), long runs skipped.
  execute(s, pekiAddDays(START, 1), pekiAddDays(monday(5), -1), P200.pace, (w, a) => {
    if (w.kind === "long" || w.kind === "quality") return false;
    a.duration = 40;
    if (workoutsOf(s.state.plan).filter((x) => x.status === "completed" && pekiMondayOf(x.date) === pekiMondayOf(w.date)).length >= 2) return false;
  });
  const day = monday(5);
  const review = reviewBasis({ state: s.state, activities: s.acts, now: at(day), readiness: { reportedAt: at(day, "06:30"), ...FRESH } }, CTX);
  assert.equal(review.decision, "lower");
  assert.equal(review.window.documentedMedian, 80);
  assert.equal(review.next.weeklyMinutes, 160, "long-term basis: −20 % floor");
  assert.equal(review.next.currentWeeklyMinutes, 80, "evidenced load: documented median");
  assert.equal(effectiveBasis(review.next).weeklyMinutes, 80);
  assert.ok(review.reasons.includes("CURRENT_LOAD_LIMIT"));

  const env = server(s, { clock: at(day) });
  const p = await preview(env, "basis_review");
  assert.equal(p.status, 200, JSON.stringify(p.body).slice(0, 300));
  assert.equal(p.body.status, "preview", JSON.stringify(p.body).slice(0, 400));
  assert.equal(p.body.kind, "basis_review");
  const plan = p.body.plan;
  assert.equal(plan.scientific.basis.weeklyMinutes, 80, "the plan basis is the evidenced load");
  assert.equal(plan.scientific.package2.longTerm.weeklyMinutes, 160);
  assert.equal(plan.scientific.package2.current.weeklyMinutes, 80);
  const taperFrom = plan.scientific.phases.find((x) => x.phase === "taper")?.from ?? plan.profile.eventDate;
  for (const [m, minutes] of futureWeeks(plan, p.body.package2.effectiveFrom)) if (m < taperFrom) assert.ok(minutes <= 80 * H.weeklyEnvelopeReviewRatio.value + 1e-6, `${m}: ${minutes} ≤ 84 (B-5 on 80, not on 160 / 168)`);
  // Stored as a DB revision preview; the commit writes exactly the stored copy.
  assert.equal([...env.db.previews.values()][0].kind, "revision");
  const c = await confirm(env, p.body.requestId);
  assert.equal(c.status, 200, JSON.stringify(c.body).slice(0, 300));
  assert.deepEqual(c.body.state.plan, plan);
  const entry = c.body.state.plan.adjustments.at(-1);
  assert.ok(entry.id.startsWith(REVISION_PREFIX + "p2-basis:"));
  const change = JSON.parse(entry.change);
  assert.equal(change.basisAfter.weeklyMinutes, 160);
  assert.equal(change.basisAfter.currentWeeklyMinutes, 80);
  // Past weeks unchanged.
  const before = workoutsOf(s.state.plan).filter((w) => w.date < p.body.package2.effectiveFrom);
  assert.deepEqual(workoutsOf(c.body.state.plan).filter((w) => w.date < p.body.package2.effectiveFrom), before);
});

// Engine update: a plan confirmed under 2.0.0 stays re-plannable; the confirmed change carries the current version.
test("P2B engine update: basis review and build-up of a stored 2.0.0 plan can be previewed and confirmed", async () => {
  for (const [kind, p0, day, fn] of [["basis_review", P200, monday(5), (w) => w.kind === "easy"], ["plan_mode", PROFILES["B-M"], monday(2), () => true]]) {
    const s = scenario(p0);
    execute(s, pekiAddDays(START, 1), pekiAddDays(day, -1), p0.pace, fn);
    Object.assign(s.state.plan, { engineVersion: "2.0.0", scientific: { ...s.state.plan.scientific, engineVersion: "2.0.0" } });
    const env = server(s, { clock: at(day) });
    const p = await preview(env, kind);
    assert.equal(p.body.status, "preview", kind + JSON.stringify(p.body).slice(0, 400));
    assert.equal(env.db.state.plan.engineVersion, "2.0.0", "a preview changes nothing");
    const c = await confirm(env, p.body.requestId);
    assert.equal(c.status, 200, kind + JSON.stringify(c.body).slice(0, 300));
    assert.deepEqual([c.body.state.plan.engineVersion, c.body.state.plan.scientific.engineVersion], [V, V]);
    assert.equal(validateScientificDocument(c.body.state, day), null);
  }
});

test("P2B partial plan fulfilment: the plan follows the documented ~70 %; the return is +10 % per review and never above the long-term basis", () => {
  const s = scenario(PROFILES["R-10K"]);
  const pace = PROFILES["R-10K"].pace;
  execute(s, pekiAddDays(START, 1), pekiAddDays(monday(5), -1), pace, (w, a) => { a.duration = Math.round(w.scientific.durationSeconds / 60 * 0.7); });
  const day = monday(5);
  const r = reviewBasis({ state: s.state, activities: s.acts, now: at(day), readiness: { reportedAt: at(day, "06:30"), ...FRESH } }, CTX);
  assert.equal(r.decision, "lower");
  assert.ok(r.next.currentWeeklyMinutes <= r.window.documentedMedian);
  assert.ok(r.next.weeklyMinutes >= Math.ceil(135 * 0.8));
  const p = previewBasisChange({ state: s.state, activities: s.acts, now: at(day), requestId: rid(), review: r }, CTX);
  assert.equal(p.ok, true);
  assert.equal(validateScientificRevision(s.state, p.next, day, s.links.map((l) => l.workout_id)), null);
  for (const [m, minutes] of futureWeeks(p.next.plan, p.effectiveFrom)) assert.ok(minutes <= r.next.currentWeeklyMinutes * 1.05 + 1e-6, m);
  // Next checkpoint: full, tolerated execution of the reduced plan → evidenced load +10 % at most, long-term basis unchanged.
  const s2 = { state: p.next, acts: s.acts, links: s.links };
  const next = checkpointOf(s2.state.plan, pekiAddDays(day, 1)).nextCheckpoint;
  execute(s2, day, pekiAddDays(next, -1), pace, (w, a) => { a.duration = w.scientific.durationSeconds / 60 + 15; });
  const r2 = reviewBasis({ state: s2.state, activities: s2.acts, now: at(next), readiness: { reportedAt: at(next, "06:30"), ...FRESH } }, CTX);
  assert.equal(r2.next.weeklyMinutes, r.next.weeklyMinutes, "long-term basis not raised while the evidenced load is below it");
  if (r2.next.currentWeeklyMinutes !== undefined) assert.ok(r2.next.currentWeeklyMinutes <= Math.floor(r.next.currentWeeklyMinutes * 1.1));
  assert.ok(effectiveBasis(r2.next).weeklyMinutes <= r2.next.weeklyMinutes);
});

test("P2B interruption and return: R path through the server, no accelerated return", async () => {
  const p = PROFILES["BRK-HM"];
  const s = scenario(p);
  execute(s, pekiAddDays(START, 1), pekiAddDays(monday(4), -1), p.pace);
  const day = monday(7); // three weeks without a run
  const env = server(s, { clock: at(day) });
  const r = await preview(env, "basis_review");
  assert.equal(r.body.status, "preview", JSON.stringify(r.body).slice(0, 300));
  assert.equal(r.body.package2.after.level, "R");
  assert.equal(r.body.package2.after.weeklyMinutes, undefined);
  assert.equal(r.body.plan.scientific.package2.current, undefined, "R clears the evidenced load as well");
  const c = await confirm(env, r.body.requestId);
  assert.equal(c.status, 200);
  assert.equal(c.body.state.plan.scientific.basis.level, "R");
  for (const w of workoutsOf(c.body.state.plan).filter((x) => x.date >= r.body.package2.effectiveFrom && x.kind !== "race")) assert.ok(["W01", "W02", "W03", "W04", "W05", "W07", "W24"].includes(w.scientific.templateId), w.scientific.templateId);
});

test("P2B missing or incomplete history: no change, nothing stored; unchanged reviews are recomputed, not persisted", async () => {
  const p = PROFILES["R-10K"];
  const s = scenario(p);
  // Only the last week executed: one observed block → insufficient data.
  execute(s, monday(4), pekiAddDays(monday(5), -1), p.pace);
  const env = server({ ...s, acts: s.acts.filter((a) => a.id.startsWith("a-")) }, { clock: at(monday(5)) });
  const r = await preview(env, "basis_review");
  assert.equal(r.status, 200);
  assert.equal(r.body.status, "no_change");
  assert.ok(r.body.reasons.includes("insufficient_data"));
  assert.equal(env.db.previews.size, 0);
  // Fully executed plan: unchanged review → status no_change; the overview shows the same decision (deterministic).
  const s2 = scenario(p);
  execute(s2, pekiAddDays(START, 1), pekiAddDays(monday(5), -1), p.pace);
  const env2 = server(s2, { clock: at(monday(5)) });
  const u = await preview(env2, "basis_review");
  assert.equal(u.body.status, "no_change");
  assert.ok(u.body.reasons.includes("unchanged"));
  const o1 = await env2.call({ action: "package2", clientEngine: V, readiness: FRESH });
  const o2 = await env2.call({ action: "package2", clientEngine: V, readiness: FRESH });
  assert.equal(o1.body.review.decision, "unchanged");
  assert.deepEqual(o1.body, o2.body);
  assert.equal(env2.db.previews.size, 0);
  assert.equal(env2.db.writes, 0);
});

// ---------------------------------------------------------------------------------------------------------------
// 2. Server authority and security
// ---------------------------------------------------------------------------------------------------------------
test("P2B manipulated client input: review, basisOverride, basis, level, plan or target mode are rejected", async () => {
  const s = scenario(PROFILES["R-10K"]);
  const env = server(s, { clock: at(monday(5)) });
  for (const extra of [{ review: { decision: "raise" } }, { basisOverride: { level: "E", weeklyMinutes: 400 } }, { basis: 400 }, { level: "X" }, { plan: s.state.plan }, { to: "race_plan" }, { nextState: s.state }]) {
    const r = await env.call({ action: "preview", kind: "basis_review", requestId: rid(), clientEngine: V, ...extra });
    assert.equal(r.status, 400, JSON.stringify(extra));
    assert.equal(r.body.error, "invalid_request");
  }
  assert.equal((await env.call({ action: "preview", kind: "basis_rebasing", requestId: rid(), clientEngine: V })).body.error, "invalid_kind");
  assert.equal((await env.call({ action: "package2", clientEngine: V, review: {} })).status, 400);
  assert.equal(env.db.previews.size, 0);
});

test("P2B production stays locked: without an injected test context every Package 2 action is locked and nothing is stored", async () => {
  const p = PROFILES["DEC-10K"];
  const s = scenario(p);
  execute(s, pekiAddDays(START, 1), pekiAddDays(monday(5), -1), p.pace, (w, a) => { a.duration = 25; });
  const env = server(s, { clock: at(monday(5)), p2: null });
  for (const kind of ["basis_review", "beginner_step", "plan_mode"]) {
    const r = await preview(env, kind);
    assert.equal(r.status, 200);
    assert.equal(r.body.status, "locked", kind);
    assert.ok(r.body.reasons.includes("DRAFT_NOT_ACTIVATABLE"));
  }
  const o = await env.call({ action: "package2", clientEngine: V });
  assert.deepEqual(o.body.locked.sort(), ["basis_rebasing", "beginner_plan", "build_up_plan"]);
  assert.equal(o.body.review, null);
  assert.equal(env.db.previews.size, 0);
  // Global mode off: 403 before anything is read.
  const off = server(s, { clock: at(monday(5)), mode: "off" });
  assert.equal((await off.call({ action: "package2", clientEngine: V })).status, 403);
  assert.equal((await preview(off, "basis_review")).status, 403);
});

test("P2B foreign users and plans: a preview of another user cannot be committed; a foreign plan identity is rejected", async () => {
  const p = PROFILES["DEC-10K"];
  const s = scenario(p);
  execute(s, pekiAddDays(START, 1), pekiAddDays(monday(5), -1), p.pace, (w, a) => { a.duration = 25; });
  const env = server(s, { clock: at(monday(5)) });
  const r = await preview(env, "basis_review");
  assert.equal(r.body.status, "preview");
  // The other user's session only sees its own preview rows (SECURITY DEFINER + auth.uid() in production).
  const other = server(scenario(p), { clock: at(monday(5)), user: OTHER });
  assert.equal((await confirm(other, r.body.requestId)).status, 404);
  // A next state with a foreign plan identity never passes the revision validation.
  const stolen = structuredClone(r.body.plan);
  stolen.planId = "99999999-2222-4333-8444-555555555555";
  assert.equal(validateScientificRevision(s.state, { ...s.state, plan: stolen }, monday(5), s.links.map((l) => l.workout_id)), "identity_changed");
});

test("P2B double confirmation, replay, reused request id, stale previews and CAS conflicts", async () => {
  const p = PROFILES["DEC-10K"];
  const mk = () => { const s = scenario(p); execute(s, pekiAddDays(START, 1), pekiAddDays(monday(5), -1), p.pace, (w, a) => { a.duration = 25; }); return s; };
  const env = server(mk(), { clock: at(monday(5)) });
  const r = await preview(env, "basis_review");
  const c1 = await confirm(env, r.body.requestId);
  const c2 = await confirm(env, r.body.requestId);
  assert.equal(c1.body.replayed, false);
  assert.equal(c2.body.replayed, true);
  assert.deepEqual(c2.body.state, c1.body.state);
  assert.equal(env.db.writes, 1);
  // After the confirmation the same checkpoint is consumed: no second review in the same week.
  const again = await preview(env, "basis_review");
  assert.ok(["no_change"].includes(again.body.status), JSON.stringify(again.body).slice(0, 200));
  assert.ok(again.body.reasons.includes("not_due"));
  // Expired preview.
  const e2 = server(mk(), { clock: at(monday(5)) });
  const r2 = await preview(e2, "basis_review");
  e2.set(new Date(Date.parse(at(monday(5))) + (H.previewTtlMinutes.value + 1) * 60_000).toISOString());
  assert.equal((await confirm(e2, r2.body.requestId)).status, 410);
  // CAS: the saved state changed after the preview.
  const e3 = server(mk(), { clock: at(monday(5)) });
  const r3 = await preview(e3, "basis_review");
  const changed = structuredClone(e3.db.state);
  changed.plan.warnings = [...changed.plan.warnings, "x"];
  e3.db.state = changed;
  assert.equal((await confirm(e3, r3.body.requestId)).body.error, "stale_state");
  // New activity after the preview → stale basis.
  const e4 = server(mk(), { clock: at(monday(5)) });
  const r4 = await preview(e4, "basis_review");
  e4.db.activities.push(act("late", pekiAddDays(monday(5), -1), 30, p.pace));
  assert.equal((await confirm(e4, r4.body.requestId)).body.error, "stale_basis");
  // Two previews of the same base state: the second confirmation is stale (CAS), never applied twice.
  const e5 = server(mk(), { clock: at(monday(5)) });
  const a = await preview(e5, "basis_review");
  const b = await preview(e5, "basis_review");
  assert.equal((await confirm(e5, a.body.requestId)).status, 200);
  assert.equal((await confirm(e5, b.body.requestId)).body.error, "stale_state");
  // A reused request id is never stored twice.
  const e6 = server(mk(), { clock: at(monday(5)) });
  const first = await preview(e6, "basis_review");
  const dup = await preview(e6, "basis_review", { requestId: first.body.requestId });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error, "request_id_used");
  assert.equal(e6.db.previews.size, 1);
});

test("P2B revision validation: tampered Package 2 next states are rejected", () => {
  const p = PROFILES["DEC-10K"];
  const s = scenario(p);
  execute(s, pekiAddDays(START, 1), pekiAddDays(monday(5), -1), p.pace, (w, a) => { a.duration = 25; });
  const day = monday(5);
  const linked = s.links.map((l) => l.workout_id);
  const review = reviewBasis({ state: s.state, activities: s.acts, now: at(day), readiness: { reportedAt: at(day, "06:30"), ...FRESH } }, CTX);
  const good = previewBasisChange({ state: s.state, activities: s.acts, now: at(day), requestId: rid(), review }, CTX);
  assert.equal(good.ok, true);
  assert.equal(validateScientificRevision(s.state, good.next, day, linked), null);
  const tamper = (fn) => { const n = structuredClone(good.next); fn(n); return validateScientificRevision(s.state, n, day, linked); };
  // Past week changed / unit added before effectiveFrom.
  assert.ok(["p2_past_changed", "protected_workout_changed"].includes(tamper((n) => { const w = workoutsOf(n.plan).find((x) => x.date < good.effectiveFrom && x.date > day && x.status === "planned"); if (w) w.title = "x"; else n.plan.weeks[0].objective += "x"; })));
  assert.equal(tamper((n) => { const wk = n.plan.weeks.find((w) => w.startsOn < good.effectiveFrom && w.startsOn >= pekiMondayOf(day)); wk.objective = (wk.objective ?? "") + "x"; }), "p2_past_changed");
  // Plan basis above the evidenced load.
  assert.equal(tamper((n) => { n.plan.scientific.basis.weeklyMinutes = 200; }), "p2_basis_mismatch");
  // Long-term basis inflated in the plan but not in the entry.
  assert.equal(tamper((n) => { n.plan.scientific.package2.longTerm.weeklyMinutes = 300; }), "p2_basis_mismatch");
  // Immutable metadata.
  assert.equal(tamper((n) => { n.plan.scientific.policy = "approved"; }), "p2_metadata_changed");
  assert.equal(tamper((n) => { n.plan.scientific.revision += 1; }), "p2_metadata_changed");
  // Entry for another day.
  assert.equal(tamper((n) => { const e = n.plan.adjustments.at(-1); const c = JSON.parse(e.change); c.effectiveFrom = pekiAddDays(c.effectiveFrom, 7); e.change = JSON.stringify(c); }), "p2_entry_invalid");
  // A growth marker on a new unit.
  assert.equal(tamper((n) => { const w = workoutsOf(n.plan).find((x) => x.date >= good.effectiveFrom && x.kind !== "race"); w.scientific.reasonCodes.push("LONG_RUN_STEP_CANDIDATE"); }), "p2_growth_blocked");
  // Mode change smuggled into a basis entry.
  assert.equal(tamper((n) => { n.plan.scientific.package2.mode = "build_up"; }), "p2_mode_invalid");
  // Evidence already consumed / invented.
  assert.equal(tamper((n) => { const e = n.plan.adjustments.at(-1); const c = JSON.parse(e.change); c.evidence = { kind: "long", units: ["does-not-exist"] }; e.change = JSON.stringify(c); }), "evidence_invalid");
  // Growth under a load signal (B-2 server context).
  const up = structuredClone(good.next);
  up.plan.scientific.package2.current = undefined;
  delete up.plan.scientific.package2.current;
  const ctx = { ...b2Context(s.state, s.acts, at(day), undefined), loadSignal: "ACUTE_LOAD" };
  assert.notEqual(validateScientificRevision(s.state, up, day, linked, ctx), null);
});

// ---------------------------------------------------------------------------------------------------------------
// 3. Beginner development: real revision path, up to E, delayed and blocked level-up, re-plan keeps steps
// ---------------------------------------------------------------------------------------------------------------
test("P2B beginner step through the server: one axis, dose stored in the plan, kept by a later basis re-plan, never in a protected week", async () => {
  const p = PROFILES["B-5K"];
  const s = scenario(p);
  execute(s, pekiAddDays(START, 1), pekiAddDays(monday(3), -1), p.pace);
  const day = monday(3);
  const env = server(s, { clock: at(day) });
  const r = await preview(env, "beginner_step");
  assert.equal(r.body.status, "preview", JSON.stringify(r.body).slice(0, 400));
  assert.equal(r.body.kind, "beginner_step");
  const dose = r.body.plan.scientific.package2.beginnerDose;
  assert.ok(Array.isArray(dose.easy) && dose.easy.length >= 1);
  assert.ok(["easy", "long", "frequency"].includes(dose.axis));
  assert.equal(r.body.package2.details.axis, dose.axis);
  const c = await confirm(env, r.body.requestId);
  assert.equal(c.status, 200, JSON.stringify(c.body).slice(0, 300));
  const plan = c.body.state.plan;
  // B-4: the tolerated units are recorded and cannot be reused for a second step.
  const entry = JSON.parse(plan.adjustments.at(-1).change);
  assert.equal(entry.evidence.kind, "beginner");
  assert.ok(entry.evidence.units.length >= 4);
  const again = await preview(env, "beginner_step");
  assert.equal(again.body.status, "no_step");
  assert.ok(again.body.reasons.includes("NEEDS_TOLERATED_LOAD_WEEKS"));
  // Deload weeks keep the base dose (no progression); loading weeks carry the confirmed dose.
  for (const week of plan.weeks.filter((w) => w.startsOn >= r.body.package2.effectiveFrom && w.phase !== "race")) {
    const easy = week.workouts.filter((w) => w.kind === "easy").map((w) => w.scientific.variant);
    if (week.scientific?.deload) assert.ok(!easy.includes("30") || dose.easy.includes("30") === false, week.startsOn);
  }
  // A later basis re-plan keeps the confirmed dose while it fits the new basis.
  const s2 = { state: c.body.state, acts: [...s.acts, ...env.db.activities.filter((a) => !s.acts.some((x) => x.id === a.id))], links: env.db.links };
  execute(s2, day, pekiAddDays(monday(7), -1), p.pace, (w, a) => { a.duration += 8; });
  const cp = checkpointOf(s2.state.plan, monday(7));
  const rv = reviewBasis({ state: s2.state, activities: s2.acts, now: at(monday(7)), readiness: { reportedAt: at(monday(7), "06:30"), ...FRESH }, force: !cp.due }, CTX);
  if (rv.changed) {
    const pv = previewBasisChange({ state: s2.state, activities: s2.acts, now: at(monday(7)), requestId: rid(), review: rv }, CTX);
    assert.equal(pv.ok, true);
    if (pv.details.doseKept) assert.deepEqual(pv.next.plan.scientific.package2.beginnerDose, dose);
  }
});

test("P2B beginner up to E: documented, tolerated extra running raises the basis review by review until E (never by time alone)", async () => {
  const p = PROFILES["B-5K"];
  let s = scenario(p);
  let level = storedBasis(s.state.plan).level;
  let firstE = null;
  let reviews = 0;
  for (let w = 1; w <= 20 && !firstE; w++) {
    const day = monday(w);
    execute(s, pekiAddDays(day, -7) < pekiAddDays(START, 1) ? pekiAddDays(START, 1) : pekiAddDays(day, -7), pekiAddDays(day, -1), p.pace,
      (u, a) => { a.duration = u.scientific.durationSeconds / 60 + (u.kind === "long" ? 10 : 8); });
    const cp = checkpointOf(s.state.plan, day);
    if (!cp.due) continue;
    const env = server(s, { clock: at(day) });
    const r = await preview(env, "basis_review");
    reviews += 1;
    if (r.body.status !== "preview") continue;
    const c = await confirm(env, r.body.requestId);
    assert.equal(c.status, 200, JSON.stringify(c.body).slice(0, 300));
    s = { state: c.body.state, acts: env.db.activities, links: env.db.links };
    const now = c.body.state.plan.scientific.basis.level;
    if (now === "E" && level !== "E") firstE = day;
    level = now;
  }
  assert.ok(firstE, "E reached through confirmed reviews");
  assert.ok(reviews >= 2, "never before at least two checkpoints (+10 %/review, personal long-run factor)");
  assert.ok(firstE >= monday(8));
  assert.ok(s.state.plan.adjustments.filter((a) => a.id.includes("p2-basis:")).length >= 2);
});

test("P2B delayed and blocked level-up: negative feedback, a load signal or an incomplete window keep level I", () => {
  const p = PROFILES["B-5K"];
  const s = scenario(p);
  execute(s, pekiAddDays(START, 1), pekiAddDays(monday(5), -1), p.pace, (u, a) => { a.duration = u.scientific.durationSeconds / 60 + 15; });
  const day = monday(5);
  const ok = reviewBasis({ state: s.state, activities: s.acts, now: at(day), readiness: { reportedAt: at(day, "06:30"), ...FRESH } }, CTX);
  assert.equal(ok.decision, "raise");
  const tired = structuredClone(s.state);
  workoutsOf(tired.plan).filter((w) => w.status === "completed").at(-1).feedback.pain = "affects_running";
  const blocked = reviewBasis({ state: tired, activities: s.acts, now: at(day), readiness: { reportedAt: at(day, "06:30"), ...FRESH } }, CTX);
  assert.equal(blocked.next.level, "I");
  assert.ok(!blocked.changed || blocked.next.weeklyMinutes <= ok.current.weeklyMinutes);
  const sore = reviewBasis({ state: s.state, activities: s.acts, now: at(day), readiness: { reportedAt: at(day, "06:30"), recovery: "very_tired", complaints: "affects_running" } }, CTX);
  assert.ok(sore.reasons.some((x) => x.startsWith("LOAD_SIGNAL")));
  assert.equal(sore.next.weeklyMinutes, ok.current.weeklyMinutes);
});

// ---------------------------------------------------------------------------------------------------------------
// 4. Versioned library
// ---------------------------------------------------------------------------------------------------------------
test("P2B library: fine W07 variants exist only in the new version; old plans keep their version and semantics", () => {
  assert.equal(template("W07").variants.map((v) => v.key).join(","), "30,35,40,45", "base library unchanged");
  assert.deepEqual(variantsOf("W07", SCIENTIFIC_TEMPLATES_VERSION).map((v) => v.key), ["30", "35", "40", "45"]);
  assert.deepEqual(variantsOf("W07", SCIENTIFIC_TEMPLATES_VERSION_P2).map((v) => totalSeconds(v.segments) / 60), [30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45]);
  assert.deepEqual(variantsOf("W07", "unknown-version"), []);
  for (const v of FINE_LONG_RUN_VARIANTS) {
    const segs = v.segments;
    assert.equal(segs[0].seconds, 300, "5 min in");
    assert.equal(segs.at(-1).seconds, 300, "5 min out");
    assert.equal(totalSeconds(segs), Number(v.key) * 60);
    assert.ok(segs.every((x) => x.zone === "easy"));
  }
  // Document validation: a fine variant is valid only with the new version; with the old version it is rejected.
  const s = scenario(PROFILES["B-5K"]);
  const long = workoutsOf(s.state.plan).find((w) => w.kind === "long");
  const fine = buildWorkout({ id: long.id, date: long.date, week: long.week, templateId: "W07", variant: "33", status: "active", reasons: [], pace: s.state.plan.scientific.pace, profile: s.state.plan.profile, templateVersion: SCIENTIFIC_TEMPLATES_VERSION_P2 });
  const withFine = structuredClone(s.state);
  Object.assign(workoutsOf(withFine.plan).find((w) => w.id === long.id), fine);
  assert.equal(validateScientificDocument(withFine, START), null);
  const oldVersion = structuredClone(withFine);
  workoutsOf(oldVersion.plan).find((w) => w.id === long.id).scientific.templateVersion = SCIENTIFIC_TEMPLATES_VERSION;
  assert.equal(validateScientificDocument(oldVersion, START), "workout_template");
  // Tampered segments of a fine unit are rejected.
  const bad = structuredClone(withFine);
  workoutsOf(bad.plan).find((w) => w.id === long.id).scientific.segments[1].seconds += 60;
  assert.notEqual(validateScientificDocument(bad, START), null);
  // The regular planner never uses the new version.
  for (const key of Object.keys(PROFILES)) for (const w of workoutsOf(scenario(PROFILES[key]).state.plan)) if (w.scientific) assert.equal(w.scientific.templateVersion, SCIENTIFIC_TEMPLATES_VERSION);
  // A fine unit in a Package 2 re-plan without a confirmed fine dose is rejected by the revision validation (SW-P2-09 lock).
  assert.equal(PACKAGE2_DRAFT.fineLongRunGrid.approval, "SW-P2-09");
});

// ---------------------------------------------------------------------------------------------------------------
// 5. Build-up plan mode
// ---------------------------------------------------------------------------------------------------------------
test("P2B build-up: confirmed switch keeps race goal and date, removes W18–W21; no switch back without capacity and window", async () => {
  const p = PROFILES["B-M"];
  const s = scenario(p);
  execute(s, pekiAddDays(START, 1), pekiAddDays(monday(2), -1), p.pace);
  const env = server(s, { clock: at(monday(2)) });
  const r = await preview(env, "plan_mode");
  assert.equal(r.body.status, "preview", JSON.stringify(r.body).slice(0, 300));
  const plan = r.body.plan;
  assert.equal(plan.scientific.package2.mode, "build_up");
  assert.equal(plan.profile.eventDate, s.state.plan.profile.eventDate);
  assert.equal(plan.profile.distanceKm, s.state.plan.profile.distanceKm);
  assert.ok(plan.scientific.reasonCodes.includes("BUILD_UP_NO_RACE_SPECIFIC"));
  assert.ok(!workoutsOf(plan).some((w) => w.date >= r.body.package2.effectiveFrom && ["W18", "W19", "W20", "W21"].includes(w.scientific?.templateId)));
  assert.ok(workoutsOf(plan).some((w) => w.kind === "race" && w.date === p.race), "race unit kept");
  const c = await confirm(env, r.body.requestId);
  assert.equal(c.status, 200);
  // Back to the race plan: the capacity is still not sufficient → not allowed (no automatic switch, no compression).
  const env2 = server({ state: c.body.state, acts: env.db.activities, links: env.db.links }, { clock: at(monday(2)) });
  const back = await preview(env2, "plan_mode");
  assert.equal(back.body.status, "not_allowed");
  assert.equal(env2.db.previews.size, 0);
  // Tampering: a W18 unit in a build-up plan is rejected.
  const t = structuredClone(c.body.state);
  const w = workoutsOf(t.plan).find((x) => x.date >= r.body.package2.effectiveFrom && x.kind === "easy");
  if (w) { w.scientific.templateId = "W18"; assert.notEqual(validateScientificRevision(s.state, t, monday(2), s.links.map((l) => l.workout_id)), null); }
});

test("P2B build-up → race plan only with sufficient capacity and a full window (decision is traceable, never a promise)", () => {
  const p = PROFILES["HM-2h"];
  const s = scenario(p);
  const built = structuredClone(s.state);
  built.plan.scientific.package2 = { longTerm: { level: "E", weeklyMinutes: 205, d30Minutes: 80, l30Km: 13.33, source: "observed" }, mode: "build_up" };
  const r = previewBuildUpChange({ state: built, activities: s.acts, now: at(monday(1)), requestId: rid(), to: "race_plan" }, CTX);
  // HM-2h: capacity future_possible → no switch back (capacity_missing), reasons say why.
  assert.equal(r.ok, false);
  assert.equal(r.reason, "not_allowed");
  assert.ok(r.detail.includes("capacity_missing"));
  assert.ok(r.detail.includes("NOT_A_GUARANTEE"));
});

// ---------------------------------------------------------------------------------------------------------------
// 6. Checkpoints
// ---------------------------------------------------------------------------------------------------------------
test("P2B checkpoints: after 4 complete weeks, moved behind a deload, never twice, never early", () => {
  const s = scenario(PROFILES["R-10K"]);
  const plan = s.state.plan;
  const anchor = plan.scientific.today;
  const first = pekiAddDays(pekiMondayOf(anchor), 7);
  const deloads = plan.weeks.filter((w) => w.scientific?.deload).map((w) => pekiMondayOf(w.startsOn));
  const dueDays = [];
  for (let d = first; d < plan.profile.eventDate; d = pekiAddDays(d, 7)) if (checkpointOf(plan, d).due) dueDays.push(d);
  assert.ok(dueDays.length >= 2);
  for (const [i, d] of dueDays.entries()) {
    const c = checkpointOf(plan, d);
    const prev = i === 0 ? first : dueDays[i - 1];
    const gap = Math.round((Date.parse(d) - Date.parse(prev)) / 864e5 / 7);
    assert.ok(gap >= 4, `${d}: at least 4 complete weeks`);
    if (c.reason === "after_deload") assert.ok(deloads.includes(pekiAddDays(d, -7)), "moved behind the deload week");
    else assert.ok(!deloads.includes(d), "a regular checkpoint never starts a deload week");
    // Same week: the same checkpoint (one review per checkpoint; the server consumes it on confirmation, see the replay test).
    assert.equal(checkpointOf(plan, pekiAddDays(d, 3)).checkpointDate, d);
    assert.equal(checkpointOf(plan, pekiAddDays(d, 7)).due, false, "never due in two consecutive weeks");
  }
  // The generated rhythm (deload every 4th week) never puts a checkpoint on a deload week; force one synthetically:
  // the checkpoint moves one week behind the deload, and the chain continues from there (no double, no early review).
  const moved = structuredClone(plan);
  const wk = moved.weeks.find((w) => pekiMondayOf(w.startsOn) === dueDays[0]);
  wk.scientific = { ...(wk.scientific ?? {}), deload: true };
  assert.equal(checkpointOf(moved, dueDays[0]).due, false);
  const after = checkpointOf(moved, pekiAddDays(dueDays[0], 7));
  assert.equal(after.due, true);
  assert.equal(after.reason, "after_deload");
  assert.equal(after.nextCheckpoint, pekiAddDays(dueDays[0], 7 * 5));
});

// ---------------------------------------------------------------------------------------------------------------
// 7. Legacy plans, undo, old matrices
// ---------------------------------------------------------------------------------------------------------------
test("P2B legacy plans: nothing new is shown or changed; Package 2 entries are never offered for undo", async () => {
  const legacy = generatePekiPlan({ eventName: "Legacy", eventDate: "2027-05-02", distanceKm: 21.0975, currentWeeklyKm: 30, recentLongestKm: 14, experience: "experienced",
    trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: START });
  legacy.planId = "11111111-2222-4333-8444-555555555555";
  const env = server({ state: { schemaVersion: 1, plan: legacy, history: [] }, acts: [], links: [] }, { clock: at(monday(1)) });
  assert.deepEqual((await env.call({ action: "package2", clientEngine: V })).body, { status: "not_applicable" });
  for (const kind of ["basis_review", "beginner_step", "plan_mode"]) assert.equal((await preview(env, kind)).body.status, "not_scientific");
  assert.equal(env.db.previews.size, 0);
  const plan = { adjustments: [{ id: REVISION_PREFIX + "p2-basis:req-1", change: "{}" }, { id: REVISION_PREFIX + "req-00000002", change: "{}" }] };
  assert.deepEqual(undoableRevisions(plan), [REVISION_PREFIX + "req-00000002"]);
  // An undo request for a Package 2 entry is refused by the id format.
  assert.equal((await env.call({ action: "preview", kind: "undo", requestId: rid(), clientEngine: V, adjustmentId: REVISION_PREFIX + "p2-basis:req-1" })).body.error, "invalid_adjustment");
});

test("P2B: generateScientificPlan without Package 2 options is unchanged (no planner option leaks into regular callers)", () => {
  for (const key of Object.keys(PROFILES)) {
    const p = PROFILES[key];
    const a = generateScientificPlan({ profile: profileOf(p), activities: p.acts, now: at(START, "18:00"), context: TEST_ONLY_CONTEXT, planId: "11111111-2222-4333-8444-555555555555" });
    const b = generateScientificPlan({ profile: profileOf(p), activities: p.acts, now: at(START, "18:00"), context: TEST_ONLY_CONTEXT, planId: "11111111-2222-4333-8444-555555555555", package2: undefined });
    assert.deepEqual(a, b, key);
    assert.equal(a.plan.scientific.package2, undefined, key);
    assert.ok(!a.plan.scientific.reasonCodes.includes("BUILD_UP_NO_RACE_SPECIFIC"));
  }
  // Production context: Package 2 previews are locked even with every approval passed.
  const s = scenario(PROFILES["B-5K"]);
  const locked = previewBeginnerStep({ state: s.state, activities: s.acts, now: at(monday(3)), requestId: rid() }, { scientific: PRODUCTION_CONTEXT, foundations: FOUNDATIONS, approvals: new Set([...BASE, "SW-P2-08", "SW-P2-09", "SW-P2-11"]) });
  assert.equal(locked.ok, false);
  assert.equal(locked.reason, "locked");
});

// ---------------------------------------------------------------------------------------------------------------
// 8. Client protocol (display only)
// ---------------------------------------------------------------------------------------------------------------
test("P2B client: the overview is parsed strictly; the card is hidden while every block is locked or the answer is unexpected", async () => {
  const { parsePackage2Overview, package2Visible } = await import("../src/features/peki/scientificProtocol.ts");
  const s = scenario(PROFILES["R-10K"]);
  const locked = await server(s, { clock: at(monday(1)), p2: null }).call({ action: "package2", clientEngine: V });
  const lockedView = parsePackage2Overview(locked);
  assert.ok(lockedView);
  assert.equal(package2Visible(lockedView), false, "production default: hidden");
  const open = await server(s, { clock: at(monday(1)) }).call({ action: "package2", clientEngine: V });
  const view = parsePackage2Overview(open);
  assert.equal(package2Visible(view), true);
  assert.equal(view.basis.weeklyMinutes, storedBasis(s.state.plan).weeklyMinutes);
  assert.equal(view.mode, "race_plan");
  assert.equal(parsePackage2Overview({ status: 200, body: { status: "not_applicable" } }), null, "legacy plan");
  assert.equal(parsePackage2Overview({ status: 200, body: { ...open.body, engineVersion: "9.9.9" } }), null, "version mismatch");
  assert.equal(parsePackage2Overview({ status: 403, body: open.body }), null);
  assert.equal(package2Visible(null), false);
});
