// Package 4 (docs/scientific-training/CP_SCIENTIFIC_PACKAGE4_DECISIONS.md): training paces from performances, their
// development and race-specific quality – integrated into the authoritative server path, locked in production. Synthetic
// data only; every unlocked case injects the synthetic test_only context (package4Context), like Packages 2 and 3.
import test from "node:test";
import assert from "node:assert/strict";
import { PRODUCTION_CONTEXT, SCIENTIFIC_ENGINE_VERSION as V, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { handleScientificAction, sanitizePerformance, undoableRevisions } from "../shared/domain/peki/scientific/server.ts";
import { validateScientificRevision, workoutsOf } from "../shared/domain/peki/scientific/revision.ts";
import { P4_ALL_APPROVALS, PACKAGE4_DOCUMENTED_APPROVALS, PACKAGE4_DRAFT, classifyPerformances, paceReview, pausedAfter, selectReference } from "../shared/domain/peki/scientific/package4.ts";
import { P4_PACE_ENTRY, P4_REJECT_ENTRY, bandFor, indexOf, pacingOf, racePacing, same, zonesOf } from "../shared/domain/peki/scientific/package4Core.ts";
import { pekiAddDays, pekiMondayOf } from "../shared/domain/peki/pekiRunEligibility.ts";
import { FOUNDATIONS, serverFor, startOf, step } from "../docs/scientific-training/repro-package4/package4-sim.mjs";
import { createScientificDb } from "./support/scientificDbFake.mjs";
import { loadPackage4Renderer } from "./support/package4Render.mjs";

const HM = 21.0975, M = 42.195, START = "2026-12-23";
const at = (d, t = "07:00") => `${d}T${t}:00.000Z`;
const FRESH = { recovery: "fresh", complaints: "none" };
const ref = (distanceKm, timeMinutes, date, cls = "documented_race") => ({ distanceKm, timeMinutes, date, class: cls });
const entry = (distanceKm, timeMinutes, date, kind = "race_best") => ({ distanceKm, timeMinutes, date, kind, source: "self_reported" });
const CTX = { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P4_ALL_APPROVALS), foundations: FOUNDATIONS };
const units = (plan) => workoutsOf(plan).filter((w) => w.scientific && w.kind !== "race");
const recorded = (d, km, minutes) => ({ id: "race-" + d, type: "running", date: at(d, "05:00"), duration: minutes, distance: km, source: "screenshot", validationStatus: "user_confirmed" });

/** Plan created by the real server; `until`: the runner completes every unit before this Monday with tolerated feedback. */
async function created(key, change = (x) => x) {
  const x = change(startOf(key));
  const r = await step(x.sim, at(START, "18:00"), {}, "create", { profile: x.profile, readiness: FRESH });
  assert.ok(r.ok, JSON.stringify(r.body));
  return x;
}
function execute({ sim, p }, until, feedback = {}) {
  for (const u of units(sim.state.plan)) {
    if (u.status !== "planned" || u.date <= START || u.date >= until) continue;
    const m = u.scientific.durationSeconds / 60;
    sim.acts.push({ id: "a-" + u.id, type: "running", date: at(u.date, "05:00"), duration: m, distance: Math.round(m * 6000 / p.pace) / 100, source: "screenshot", validationStatus: "user_confirmed" });
    sim.links.push({ activity_id: "a-" + u.id, workout_id: u.id });
    Object.assign(u, { status: "completed", linkedActivityId: "a-" + u.id, feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: at(u.date, "08:00"), ...feedback } });
  }
}
const pace = (sim, monday, performance) => step(sim, at(monday), {}, "pace_update", performance ? { performance } : {});
const review = (sim, monday, ctx = CTX, extra = {}) => paceReview({ state: sim.state, activities: sim.acts, now: at(monday), readiness: { reportedAt: at(monday, "06:00"), ...FRESH }, ...extra }, ctx);

// ---------------------------------------------------------------------------------------------------------------
// Lock
// ---------------------------------------------------------------------------------------------------------------
test("P4 lock: draft, no documented approval; production context, a missing approval or a disabled foundation keeps it locked", async () => {
  assert.equal(PACKAGE4_DRAFT.status, "draft");
  assert.equal(PACKAGE4_DOCUMENTED_APPROVALS.size, 0);
  const { sim } = await created("10K-experienced");
  const locked = (ctx) => { const r = review(sim, "2026-12-28", ctx); assert.equal(r.status, "locked"); return r.missing; };
  assert.ok(locked({ ...CTX, scientific: PRODUCTION_CONTEXT }).includes("DRAFT_NOT_ACTIVATABLE"));
  assert.ok(locked({ ...CTX, approvals: undefined }).includes("SW-P4-01"));
  assert.deepEqual(locked({ ...CTX, foundations: undefined }), ["FOUNDATION:pace_from_reference"]);
  assert.equal(review(sim, "2026-12-28").decision, "start");
});

test("P4 server lock: without an injected context the overview shows only the lock, previews are refused and nothing is written", async () => {
  const { sim } = await created("10K-experienced");
  const before = JSON.stringify(sim.state), env = serverFor(sim, at("2026-12-28"), { p4: false });
  const ov = await env.call({ action: "package2", readiness: FRESH });
  assert.equal(ov.status, 200);
  assert.equal(ov.body.pacing.review, null);
  assert.ok(ov.body.pacing.locked.includes("DRAFT_NOT_ACTIVATABLE") || ov.body.pacing.locked.includes("SCIENTIFIC_POLICY"));
  for (const kind of ["pace_update", "pace_reject"]) {
    const r = await env.call({ action: "preview", kind, requestId: "req-lock-" + kind, readiness: FRESH });
    assert.equal(r.body.status, "locked", kind);
  }
  assert.equal(JSON.stringify(env.db.state), before);
});

// ---------------------------------------------------------------------------------------------------------------
// References and zones
// ---------------------------------------------------------------------------------------------------------------
test("P4 hierarchy: recorded race > recorded test > own race entry; ordinary runs, unrecorded tests and old results are no reference", async () => {
  const { sim } = await created("10K-experienced", (x) => { x.profile.performanceResults = []; return x; });
  const runs = [{ day: "2026-12-06", minutes: 52.2, km: 10.1 }, { day: "2026-12-10", minutes: 25, km: 5 }, { day: "2026-12-20", minutes: 45, km: 7 }];
  const view = (e) => classifyPerformances(sim.state.plan, [e], runs, START)[0];
  assert.deepEqual([view(entry(10, 52, "2026-12-06")).class, view(entry(10, 52, "2026-12-06")).status], ["documented_race", "usable"]);
  assert.equal(view(entry(5, 25, "2026-12-10", "training_test")).class, "documented_test");
  assert.equal(view(entry(5, 25, "2026-12-11")).class, "self_reported_race");
  assert.deepEqual([view(entry(5, 25, "2026-12-11", "training_test")).class, view(entry(5, 25, "2026-12-11", "training_test")).status], [null, "test_not_recorded"]);
  assert.equal(view(entry(10, 52, "2026-10-28")).status, "usable"); // 56 days
  assert.equal(view(entry(10, 52, "2026-10-27")).status, "outdated");
  assert.deepEqual(classifyPerformances(sim.state.plan, [], runs, START), [], "recorded runs alone never become a performance");
});

test("P4 contradiction: the better documented performance wins, at equal class the slower one – also after it is outdated", () => {
  const v = (km, min, date, cls, status = "usable") => ({ distanceKm: km, timeMinutes: min, date, ageDays: 0, class: cls, status });
  const a = selectReference([v(10, 47, "2026-12-21", "self_reported_race"), v(10, 52, "2026-12-13", "documented_race")]);
  assert.deepEqual([a.reference.timeMinutes, a.contradictory], [52, true]);
  const b = selectReference([v(10, 47, "2026-12-21", "self_reported_race"), v(10, 52, "2026-12-13", "self_reported_race")]);
  assert.deepEqual([b.reference.timeMinutes, b.contradictory], [52, true]);
  assert.equal(selectReference([v(10, 47, "2026-12-21", "self_reported_race"), v(10, 52, "2026-12-13", "documented_race", "outdated")]), null);
  const c = selectReference([v(10, 51.5, "2026-12-21", "self_reported_race"), v(10, 52, "2026-12-13", "documented_race")]);
  assert.deepEqual([c.reference.timeMinutes, c.contradictory], [52, false]);
});

test("P4 interruption: 14 days without a run after the performance make it unusable; days before the first run do not count", () => {
  const runs = (...days) => days.map((day) => ({ day }));
  assert.equal(pausedAfter("2026-12-01", runs("2026-12-02", "2026-12-16"), "2026-12-18"), true);
  assert.equal(pausedAfter("2026-12-01", runs("2026-12-02", "2026-12-15"), "2026-12-18"), false);
  assert.equal(pausedAfter("2026-12-16", runs("2026-12-02", "2026-12-17"), "2026-12-18"), false, "pause before the performance");
  assert.equal(pausedAfter("2026-11-01", runs("2026-12-15"), "2026-12-18"), false, "unknown time before the first recorded run");
  assert.equal(pausedAfter("2026-12-01", runs("2026-12-02"), "2026-12-18"), true);
});

test("P4 zones: ordered ranges from the current performance; own entries are more cautious; faster easy runs are not adopted", () => {
  const i = indexOf(ref(10, 52, START));
  assert.ok(i > 312 && i < 318, String(i));
  assert.ok(indexOf(ref(10, 52, START, "self_reported_race")) > i);
  const z = zonesOf(i);
  const order = ["interval", "threshold", "tempo", "steady", "easy", "long", "recovery"];
  for (let k = 1; k < order.length; k++) assert.ok(z[order[k]].min > z[order[k - 1]].min, order[k]);
  for (const b of Object.values(z)) assert.ok(b.max - b.min >= 15 && b.min % 5 === 0 && b.max % 5 === 0, JSON.stringify(b));
  assert.ok(zonesOf(i, { min: 300, max: 320 }).easy.min >= i * 1.1, "fast easy runs do not make the easy range faster");
  assert.ok(zonesOf(i, { min: 440, max: 480 }).easy.max >= 480, "slower easy runs are respected");
});

test("P4 race pace: at most one distance step; 5 km never supports a marathon pace; the goal time has no influence", async () => {
  const i = indexOf(ref(5, 25, START));
  assert.ok(racePacing(i, 5, ref(5, 25, START)) && racePacing(i, 10, ref(5, 25, START)));
  assert.equal(racePacing(i, HM, ref(5, 25, START)), undefined);
  assert.equal(racePacing(i, M, ref(5, 25, START)), undefined);
  const hm = ref(HM, 122, START), m = pacingOf(indexOf(hm), hm, M, hm, undefined);
  assert.ok(m.race.band.min > 122 * 60 / HM, "marathon pace is slower than the half-marathon pace");
  const plans = [];
  for (const goalTimeMinutes of [300, 260, 225, undefined]) {
    const { sim } = await created("M-4:20", (x) => { if (goalTimeMinutes) x.profile.goalTimeMinutes = goalTimeMinutes; else delete x.profile.goalTimeMinutes; return x; });
    const r = await pace(sim, "2026-12-28");
    assert.equal(r.body.package4.decision, "start");
    plans.push(JSON.stringify(sim.state.plan.scientific.package4.pacing) + JSON.stringify(units(sim.state.plan).map((u) => u.scientific.paceBand)));
  }
  assert.equal(new Set(plans).size, 1);
  assert.ok(m.race.band.min > 225 * 60 / M, "3:45 h is not a training pace for a 2:02 h half marathon");
});

// ---------------------------------------------------------------------------------------------------------------
// Server path
// ---------------------------------------------------------------------------------------------------------------
test("P4 start: preview → confirm (idempotent, CAS); only pace ranges of open units from next Monday change; not undoable via the old list", async () => {
  const x = await created("10K-experienced"), { sim } = x;
  execute(x, "2026-12-28");
  const before = structuredClone(sim.state), env = serverFor(sim, at("2026-12-28"));
  const id = "req-p4-start-01";
  const pv = await env.call({ action: "preview", kind: "pace_update", requestId: id, readiness: FRESH });
  assert.equal(pv.body.status, "preview", JSON.stringify(pv.body));
  assert.ok(same(env.db.state, before), "a preview writes no plan");
  assert.equal((await env.call({ action: "confirm", requestId: id })).status, 200);
  assert.equal((await env.call({ action: "confirm", requestId: id })).body.replayed, true);
  const a = before.plan, b = env.db.state.plan, from = "2027-01-04";
  const old = a.weeks.filter((w) => w.startsOn < from), kept = b.weeks.filter((w) => w.startsOn < from);
  assert.ok(same(old, kept), "past and running week identical");
  const shape = (p) => JSON.stringify(units(p).map((u) => [u.date, u.scientific.templateId, u.scientific.variant, u.scientific.durationSeconds, u.scientific.qualityWorkSeconds]));
  assert.equal(shape(a), shape(b));
  const banded = units(b).filter((u) => u.scientific.paceBand?.source === "performance_reference");
  assert.ok(banded.length > 5);
  const valid = b.scientific.package4.pacing.validUntil;
  assert.ok(banded.every((u) => u.date >= from && u.date <= valid), "no number after the performance is outdated");
  for (const u of banded) assert.ok(same(u.scientific.paceBand, bandFor(b.scientific.package4.pacing, u.scientific.templateId, u.date)));
  assert.equal(undoableRevisions(env.db.state).filter((r) => String(r.id ?? r).startsWith(P4_PACE_ENTRY)).length, 0);
  // Stale preview: the state changed after the preview was built.
  const s2 = await created("10K-experienced"), e2 = serverFor(s2.sim, at("2026-12-28"));
  await e2.call({ action: "preview", kind: "pace_update", requestId: "req-p4-stale-1", readiness: FRESH });
  e2.db.state = structuredClone(e2.db.state); e2.db.state.plan.adjustments.push({ id: "x", createdAt: at("2026-12-28"), reason: "x", change: "x" });
  const stale = await e2.call({ action: "confirm", requestId: "req-p4-stale-1" });
  assert.notEqual(stale.status, 200);
});

test("P4 engine update: a pace step of a stored 2.0.0 plan can be previewed and confirmed", async () => {
  const x = await created("10K-experienced"), { sim } = x;
  execute(x, "2026-12-28");
  Object.assign(sim.state.plan, { engineVersion: "2.0.0", scientific: { ...sim.state.plan.scientific, engineVersion: "2.0.0" } });
  const env = serverFor(sim, at("2026-12-28")), requestId = "req-p4-engine-1";
  const pv = await env.call({ action: "preview", kind: "pace_update", requestId, readiness: FRESH });
  assert.equal(pv.body.status, "preview", JSON.stringify(pv.body));
  assert.equal((await env.call({ action: "confirm", requestId })).status, 200);
  assert.deepEqual([env.db.state.plan.engineVersion, env.db.state.plan.scientific.engineVersion], [V, V]);
});

test("P4 improvement: capped step, spacing, no parallel load step; own entry smaller step; day form keeps the paces", async () => {
  const x = await created("10K-experienced"), { sim } = x;
  await pace(sim, "2026-12-28");
  const i0 = sim.state.plan.scientific.package4.pacing.index;
  // 1 % better: day form → the paces stay, only the newer performance is taken over.
  const better = (minutes, d, rec) => { if (rec) sim.acts.push(recorded(d, 10, minutes)); return entry(10, minutes, d); };
  const small = review(sim, "2026-12-28", CTX, { performance: entry(10, 51.6, "2026-12-27") });
  assert.ok(["refresh", "record", "maintain"].includes(small.decision), small.decision);
  execute(x, "2027-01-18");
  const own = review(sim, "2027-01-18", CTX, { performance: better(48, "2027-01-17", false) });
  assert.equal(own.decision, "faster", JSON.stringify(own.reasons));
  assert.ok(1 - own.proposed.index / i0 <= 0.0205 && own.reasons.includes("STEP_LIMITED"));
  const r = await pace(sim, "2027-01-18", better(48, "2027-01-17", true));
  assert.equal(r.body.package4.decision, "faster", JSON.stringify(r.body));
  const step1 = 1 - sim.state.plan.scientific.package4.pacing.index / i0;
  assert.ok(step1 > 0.02 && step1 <= 0.0305, String(step1));
  // Next week: no second faster step, and Package 3 does not raise the load at the same time.
  execute(x, "2027-01-25");
  sim.acts.push(recorded("2027-01-24", 10, 46));
  const again = review(sim, "2027-01-25", CTX, { performance: entry(10, 46, "2027-01-24") });
  assert.notEqual(again.decision, "faster");
  assert.ok(again.reasons.includes("FASTER_STEP_RECENT") || again.reasons.includes("CONTRADICTORY"), JSON.stringify(again.reasons));
  const p3 = await step(sim, at("2027-01-25"), {}, "progression");
  assert.ok(!p3.ok || p3.body.package3.details.decision === "reduce", JSON.stringify(p3.body).slice(0, 300));
});

test("P4 decline: one weaker result keeps the paces (recorded), a second one makes them slower without a step limit", async () => {
  const x = await created("10K-experienced"), { sim } = x;
  await pace(sim, "2026-12-28");
  const i0 = sim.state.plan.scientific.package4.pacing.index;
  execute(x, "2027-01-11");
  sim.acts.push(recorded("2027-01-10", 10, 56));
  // Within three weeks of the first performance both count together: the slower one is a contradiction, not a new level.
  const one = await pace(sim, "2027-01-11", entry(10, 56, "2027-01-10"));
  assert.equal(one.body.package4?.decision, "record", JSON.stringify(one.body));
  assert.equal(sim.state.plan.scientific.package4.pacing.index, i0);
  execute(x, "2027-01-25");
  sim.acts.push(recorded("2027-01-24", 10, 56.2));
  const two = await pace(sim, "2027-01-25", entry(10, 56.2, "2027-01-24"));
  assert.equal(two.body.package4?.decision, "slower", JSON.stringify(two.body));
  assert.ok(sim.state.plan.scientific.package4.pacing.index > i0 * 1.05);
});

test("P4 holds: negative feedback, tired check-in and a protected week stop faster paces; pain or a stop never leads to more", async () => {
  const x = await created("10K-experienced"), { sim } = x;
  await pace(sim, "2026-12-28");
  execute(x, "2027-01-18");
  sim.acts.push(recorded("2027-01-17", 10, 49));
  const performance = entry(10, 49, "2027-01-17");
  assert.equal(review(sim, "2027-01-18", CTX, { performance }).decision, "faster");
  const tired = review(sim, "2027-01-18", CTX, { performance, readiness: { reportedAt: at("2027-01-18", "06:00"), recovery: "tired", complaints: "none" } });
  assert.notEqual(tired.decision, "faster");
  const bad = structuredClone(sim);
  const last = units(bad.state.plan).filter((u) => u.feedback).at(-1);
  last.feedback.pain = "mild"; last.feedback.rpe = 9;
  assert.notEqual(review(bad, "2027-01-18", CTX, { performance }).decision, "faster");
  assert.ok(!review(sim, "2027-01-18", { ...CTX, approvals: new Set(P4_ALL_APPROVALS.filter((a) => a !== "MED-P4-1")) }, { performance }).previewable
    || review(sim, "2027-01-18", { ...CTX, approvals: new Set(P4_ALL_APPROVALS.filter((a) => a !== "MED-P4-1")) }, { performance }).decision === "record", "more intensity needs the medical decision");
});

test("P4 race-specific: only after tolerated quality; one session per week, same days, no longer week; deload and taper untouched; beginners never", async () => {
  const x = await created("10K-experienced"), { sim } = x;
  await pace(sim, "2026-12-28");
  assert.ok(review(sim, "2026-12-28").reasons.includes("NEEDS_TOLERATED_QUALITY"));
  execute(x, "2027-01-11");
  const a = structuredClone(sim.state.plan);
  const r = await pace(sim, "2027-01-11");
  assert.equal(r.body.package4?.decision, "race_specific", JSON.stringify(r.body));
  const b = sim.state.plan;
  let exchanged = 0;
  for (const [i, w] of a.weeks.entries()) {
    const y = b.weeks[i], sum = (z) => z.workouts.reduce((s, u) => s + (u.scientific?.durationSeconds ?? 0), 0);
    assert.deepEqual(y.workouts.map((u) => u.date), w.workouts.map((u) => u.date));
    assert.ok(sum(y) <= sum(w));
    const race = y.workouts.filter((u) => u.scientific?.templateId === "W19");
    if (race.length) { exchanged++; assert.ok(!w.scientific.deload && !w.scientific.reasonCodes.includes("TAPER_PROTECT")); assert.ok(same(race[0].scientific.paceBand ?? null, bandFor(b.scientific.package4.pacing, "W19", race[0].date) ?? null)); assert.ok(race[0].scientific.qualityWorkSeconds <= 0.15 * sum(y)); }
    else assert.ok(same(w, y));
  }
  assert.ok(exchanged >= 1);
  const beginner = await created("5K-beginner");
  await pace(beginner.sim, "2026-12-28");
  assert.ok(review(beginner.sim, "2026-12-28").reasons.includes("BASE_FIRST"));
  assert.ok(!units(beginner.sim.state.plan).some((u) => u.scientific.qualityWorkSeconds > 0));
});

test("P4 reject: append-only entry, no other change, no new proposal this week; the next week it is offered again", async () => {
  const x = await created("10K-experienced"), { sim } = x;
  execute(x, "2026-12-28");
  const before = structuredClone(sim.state);
  const r = await step(sim, at("2026-12-28"), {}, "pace_reject");
  assert.ok(r.ok, JSON.stringify(r.body));
  assert.ok(sim.state.plan.adjustments.at(-1).id.startsWith(P4_REJECT_ENTRY));
  const rest = (s) => ({ ...s.plan, adjustments: 0 });
  assert.ok(same(rest(before), rest(sim.state)));
  assert.deepEqual([review(sim, "2026-12-30").decision, review(sim, "2026-12-30").reasons[0]], ["maintain", "REJECTED_THIS_WEEK"]);
  execute(x, "2027-01-04");
  assert.equal(review(sim, "2027-01-04").decision, "start");
});

test("P4 input: only a whitelisted performance with a plausible pace is accepted and only for a pace step", async () => {
  const ok = entry(10, 50, "2026-12-20");
  assert.deepEqual(sanitizePerformance(ok, START), ok);
  for (const bad of [{ ...ok, timeMinutes: 20 }, { ...ok, timeMinutes: 200 }, { ...ok, date: "2027-01-01" }, { ...ok, source: "verified" }, { ...ok, class: "documented_race" }, "x", { distanceKm: 10 }]) {
    const v = sanitizePerformance(bad, START);
    assert.ok(v === null || !("class" in v) && v.source === "self_reported", JSON.stringify(bad));
  }
  const { sim } = await created("10K-experienced"), env = serverFor(sim, at("2026-12-28"));
  const call = (extra) => env.call({ action: "preview", requestId: "req-p4-input-1", readiness: FRESH, ...extra });
  assert.equal((await call({ kind: "progression", performance: ok })).status, 400);
  assert.equal((await call({ kind: "pace_update", performance: { ...ok, timeMinutes: 20 } })).status, 400);
  assert.equal((await call({ kind: "pace_update", index: 200 })).status, 400);
  assert.equal((await handleScientificAction({ action: "preview", kind: "pace_apply", requestId: "req-p4-input-2", clientEngine: V }, createScientificDb({ userId: "u", now: () => at(START), state: sim.state, activities: [] }).deps())).status !== 200, true);
});

test("P4 validator: manipulated pace steps are rejected (dose, bands, index, past, hidden state, forged reference, foreign entries)", async () => {
  const x = await created("10K-experienced"), { sim } = x;
  execute(x, "2026-12-28");
  const prev = structuredClone(sim.state);
  await pace(sim, "2026-12-28");
  const next = structuredClone(sim.state), linked = sim.links.map((l) => l.activity_id);
  const check = (n, p = prev) => validateScientificRevision(p, n, "2026-12-28", linked);
  assert.equal(check(next), null);
  const forged = (fn) => { const n = structuredClone(next); fn(n.plan, n); const v = check(n); assert.notEqual(v, null, fn.toString()); return v; };
  const open = (p) => units(p).find((u) => u.date >= "2027-01-04" && u.scientific.paceBand);
  assert.equal(forged((p) => { open(p).scientific.paceBand.min -= 30; }), "p4_pace_invalid");
  forged((p) => { open(p).scientific.durationSeconds += 600; });
  forged((p) => { p.scientific.package4.pacing.zones.easy.min -= 20; });
  assert.equal(forged((p) => { p.scientific.package4.pacing.index -= 20; }), "p4_state_invalid");
  forged((p) => { p.scientific.package4.pacing.reference.timeMinutes = 40; });
  forged((p) => { p.scientific.package4.raceSpecific = true; });
  forged((p) => { p.scientific.basis.weeklyMinutes += 30; });
  forged((p) => { p.profile.goalTimeMinutes = 40; });
  forged((p) => { units(p)[0].scientific.durationSeconds += 60; });
  forged((p) => { p.adjustments.at(-1).id = p.adjustments.at(-1).id.replace(":start:", ":faster:"); });
  forged((p) => { p.adjustments.at(-1).id = "peki-revision:req-p4-hidden-1"; });
  // A later entry of another kind may not smuggle in a changed Package 4 state.
  const later = structuredClone(next);
  later.plan.adjustments.push({ ...next.plan.adjustments.at(-1), id: P4_REJECT_ENTRY + "req-x-0000001", change: JSON.stringify({ kind: "pace_reject", decision: "start", effectiveFrom: "2027-01-04", before: [], after: [] }) });
  assert.equal(check(later, next), null);
  later.plan.scientific.package4.raceSpecific = true;
  assert.notEqual(check(later, next), null);
});

test("P4 validator: a race-specific exchange may not add minutes, touch a deload week, or repeat in other weeks", async () => {
  const x = await created("10K-experienced"), { sim } = x;
  await pace(sim, "2026-12-28");
  execute(x, "2027-01-11");
  const prev = structuredClone(sim.state);
  await pace(sim, "2027-01-11");
  const linked = sim.links.map((l) => l.activity_id), check = (n) => validateScientificRevision(prev, n, "2027-01-11", linked);
  assert.equal(check(structuredClone(sim.state)), null);
  const forged = (fn) => { const n = structuredClone(sim.state); fn(n.plan); assert.notEqual(check(n), null, fn.toString()); };
  const swap = (p) => p.weeks.find((w) => w.workouts.some((u) => u.scientific?.templateId === "W19"));
  forged((p) => { const w = swap(p), i = p.weeks.indexOf(w); w.workouts = w.workouts.map((u, k) => u.scientific.templateId === "W05" ? prev.plan.weeks[i].workouts[k] : u); });
  forged((p) => { const t = p.weeks.find((w) => w.startsOn > "2027-01-17" && w.scientific.deload), q = swap(p).workouts.find((u) => u.scientific.templateId === "W19"); const k = t.workouts.findIndex((u) => u.scientific.qualityWorkSeconds); t.workouts[k] = { ...q, id: "p4p9-x", date: t.workouts[k].date, week: t.number }; });
  forged((p) => { swap(p).workouts.pop(); });
});

// ---------------------------------------------------------------------------------------------------------------
// Overview and display
// ---------------------------------------------------------------------------------------------------------------
test("P4 display: goal, estimate and paces are separate; ranges with basis and validity in DE and EN; no numbers without a reference", async () => {
  const ui = await loadPackage4Renderer();
  const x = await created("M-ambitious"), { sim } = x;
  execute(x, "2026-12-28");
  await pace(sim, "2026-12-28");
  const reply = await serverFor(sim, at("2026-12-30")).call({ action: "package2", readiness: FRESH });
  const v = ui.parsePackage4Overview(reply);
  assert.ok(v && v.current && v.goal, JSON.stringify(reply.body.pacing).slice(0, 400));
  assert.equal(v.goal.category, "ambitious");
  assert.ok(v.goal.estimateMinutes > v.goal.goalTimeMinutes);
  assert.ok(v.intensity.demandingMinutes < v.intensity.totalMinutes * 0.2);
  assert.equal(ui.parsePackage4Overview({ ...reply, body: { ...reply.body, pacing: { locked: ["SW-P4-01"], review: null } } }), null);
  const today = "2026-12-30";
  const de = ui.table({ paces: v.current, today }, "de-CH"), en = ui.table({ paces: v.current, today }, "en");
  assert.match(de, /Lockerer Dauerlauf/); assert.match(de, /eigene Angabe/); assert.match(en, /Easy run/); assert.match(en, /min\/km/);
  assert.match(ui.table({ paces: v.current, today: "2027-12-30" }, "de-CH"), /Lauf nach Gefühl/);
  assert.match(ui.table({ paces: null, today }, "en"), /run by effort/);
  assert.equal(ui.reasons(["ENDURANCE_FIRST", "NO_SPECIFIC_WEEKS", "BASE_FIRST"], "de-CH").length, 1, "planning codes are hidden, equal texts merged");
  const unit = units(sim.state.plan).find((u) => u.scientific.paceBand?.source === "performance_reference");
  assert.match(ui.load(unit, "de-CH"), /min\/km/);
  assert.ok(pekiMondayOf(unit.date) >= pekiAddDays(pekiMondayOf("2026-12-28"), 7));
});
