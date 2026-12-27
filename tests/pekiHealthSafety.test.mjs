// Safety corrections E10–E12 (docs/scientific-training/CP_SCIENTIFIC_PILOT_MATRIX.md): warning signs, illness, the lasting
// medical stop, its only way out, and the easy-only phase afterwards. Real server core and planner, synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { H, SCIENTIFIC_ENGINE_VERSION as V } from "../shared/domain/peki/scientific/config.ts";
import { handleScientificAction, sanitizeReadiness, ScientificReadError } from "../shared/domain/peki/scientific/server.ts";
import { evaluateSafety, withReadiness } from "../shared/domain/peki/scientific/safety.ts";
import { guardedReadiness, healthGuard, NO_HEALTH, painReportedAfterRun, parseHealthStatus, reportedKinds, withoutGuard } from "../shared/domain/peki/scientific/health.ts";
import { workoutsOf } from "../shared/domain/peki/scientific/revision.ts";
import { readinessPayload } from "../src/features/peki/scientificProtocol.ts";
import { healthGateOf } from "../src/features/peki/healthGate.ts";
import { deCH, en } from "../src/i18n/catalogs.ts";
import { serverFor, startOf, step } from "../docs/scientific-training/repro-package4/package4-sim.mjs";
import { createScientificDb } from "./support/scientificDbFake.mjs";
import { day, freshCheckIn, NOW, observedBase, profile, TODAY } from "./support/scientificFixtures.mjs";

const USER = "aabbccdd-0000-4000-8000-0000000000b7";
const OK = { recovery: "fresh", complaints: "none", illness: "none" };
/** One active pilot account. `call` uses a clock that can be moved. */
function world({ active = true } = {}) {
  const clock = { now: NOW };
  const db = createScientificDb({ userId: USER, now: () => clock.now, activities: observedBase() });
  if (active) { db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true); }
  let n = 0;
  const call = (body, deps = {}) => handleScientificAction({ clientEngine: V, ...body }, { ...db.deps(), ...deps });
  const preview = (kind, extra = {}, deps) => { const requestId = "req-health-" + String(++n).padStart(4, "0"); return call({ action: "preview", kind, requestId, ...extra }, deps).then((r) => ({ ...r, requestId })); };
  const confirm = (requestId) => call({ action: "confirm", requestId });
  return { db, clock, call, preview, confirm };
}
const createProfile = () => { const { readiness: _r, footballMatchDays: _f, ...rest } = JSON.parse(JSON.stringify(profile({ goal: "10k", experience: "experienced" }))); return rest; };
async function withPlan() {
  const w = world();
  const p = await w.preview("create", { profile: createProfile(), readiness: OK });
  assert.equal(p.body.status, "preview", JSON.stringify(p.body));
  assert.equal((await w.confirm(p.requestId)).status, 200);
  return w;
}
const kinds = (db) => db.healthStatus().open.map((e) => e.kind);
const healthConfirm = (w, kind) => w.call({ action: "health_confirm", kind, reportedAt: w.db.healthStatus().open.find((e) => e.kind === kind).reportedAt, confirmed: true });
const demandingSoon = (state, from) => workoutsOf(state.plan).filter((u) => u.status === "planned" && u.date > from && u.date < day(7, from) && ["demanding", "high"].includes(u.scientific?.load));
const complete = (db, count, pain = "none", savedAt = NOW) => {
  let left = count;
  for (const u of workoutsOf(db.state.plan)) if (left > 0 && u.status === "planned" && u.date >= TODAY) { Object.assign(u, { status: "completed", feedback: { rpe: 4, recovery: "normal", pain, savedAt } }); left -= 1; }
};

test("E10 normal exertion is no warning sign: a tired check-in only reduces, a warning sign stops everything", () => {
  const state = (readiness) => evaluateSafety(profile({ readiness }), [], TODAY, NOW).state;
  assert.equal(state(freshCheckIn("very_tired")), "reduced");
  assert.equal(state(freshCheckIn("fresh", { warningSigns: true })), "stopEmergency");
  assert.match(en["Checkin warning signs normal"], /Not meant: fast breathing/);
});

test("E11 illness: fever pauses, a slight cold only reduces, 'no' changes nothing", () => {
  const safety = (illness) => evaluateSafety(profile({ readiness: freshCheckIn("fresh", { illness }) }), [], TODAY, NOW);
  assert.equal(safety("systemic").state, "hold");
  assert.equal(safety("systemic").cause, "illness");
  assert.equal(safety("mild").state, "reduced");
  assert.equal(safety("none").state, "normal");
});

test("E12 a check-in never lifts a stop saved in the plan profile; the server guard alone keeps the saved answers", () => {
  const p = profile({ readiness: freshCheckIn("tired", { medicalStop: true }) });
  assert.equal(evaluateSafety(withReadiness(p, freshCheckIn("fresh")), [], TODAY, NOW).state, "stopMedical");
  const kept = withReadiness(p, guardedReadiness(undefined, { returnPhase: true }, NOW));
  assert.equal(kept.readiness.recovery, "tired");
  assert.equal(kept.readiness.medicalStop, true);
  assert.equal(withoutGuard(kept).readiness.guard, undefined);
  assert.equal(withoutGuard({ readiness: { reportedAt: NOW, guard: { hold: "pain" } } }).readiness, undefined);
});

test("manipulated requests: no guard, no unknown answer, no way to close an entry through a check-in", async () => {
  for (const bad of [{ guard: {} }, { guard: { returnPhase: true } }, { illness: "cured" }, { cleared: true }, { medicalStop: "no" }]) assert.equal(sanitizeReadiness({ ...OK, ...bad }, NOW, TODAY), null, JSON.stringify(bad));
  const w = await withPlan();
  await w.call({ action: "checkin", readiness: { warningSigns: true } });
  const before = JSON.stringify([w.db.health, w.db.state, [...w.db.previews.keys()]]);
  const at = w.db.healthStatus().open[0].reportedAt;
  for (const [body, status] of [
    [{ action: "checkin", readiness: { ...OK, guard: {} } }, 400], [{ action: "checkin", readiness: { closed: ["warning_signs"] } }, 400], [{ action: "checkin" }, 400],
    [{ action: "health_confirm", kind: "warning_signs", reportedAt: at }, 400], [{ action: "health_confirm", kind: "warning_signs", reportedAt: at, confirmed: "true" }, 400],
    [{ action: "health_confirm", kind: "all", reportedAt: at, confirmed: true }, 400], [{ action: "health_confirm", kind: "warning_signs", reportedAt: "", confirmed: true }, 400],
    [{ action: "health_confirm", kind: "warning_signs", reportedAt: at, confirmed: true, userId: USER }, 400],
    [{ action: "health_confirm", kind: "warning_signs", reportedAt: "2020-01-01T00:00:00Z", confirmed: true }, 409], [{ action: "health_confirm", kind: "pain", reportedAt: at, confirmed: true }, 404],
    [{ action: "preview", kind: "revision", requestId: "req-forged-0001", readiness: { ...OK, guard: {} } }, 400],
    [{ action: "preview", kind: "create", requestId: "req-forged-0002", profile: { ...createProfile(), readiness: { ...OK, guard: {} } } }, 400],
  ]) assert.equal((await w.call(body)).status, status, JSON.stringify(body));
  assert.equal(JSON.stringify([w.db.health, w.db.state, [...w.db.previews.keys()]]), before, "nothing written");
});

test("E12 warning signs: the stop lasts over days, check-ins, runs and device data; only the exact confirmation ends it", async () => {
  const w = await withPlan(), plan = JSON.stringify(w.db.state);
  const stopped = await w.preview("revision", { readiness: { warningSigns: true } });
  assert.notEqual(stopped.body.status, "preview");
  assert.deepEqual(kinds(w.db), ["warning_signs"]);
  for (const now of [NOW, day(3) + "T08:00:00.000Z", day(40) + "T08:00:00.000Z"]) {
    w.clock.now = now;
    w.db.activities = [...w.db.activities, { id: "device-" + now, type: "running", date: now.slice(0, 10) + "T05:00:00.000Z", duration: 40, distance: 7, source: "garmin", validationStatus: "verified" }];
    for (const readiness of [undefined, OK]) {
      for (const [kind, extra] of [["create", { profile: createProfile() }], ["revision", {}], ["upgrade", {}], ["basis_review", {}], ["beginner_step", {}], ["plan_mode", {}], ["progression", {}], ["progression_reject", {}], ["pace_update", {}], ["pace_reject", {}]]) {
        const r = await w.preview(kind, { ...extra, ...(readiness ? { readiness } : {}) });
        assert.notEqual(r.body.status, "preview", `${kind} at ${now}: ${JSON.stringify(r.body).slice(0, 200)}`);
      }
    }
  }
  const blocked = await w.preview("create", { profile: createProfile(), readiness: OK });
  assert.equal(blocked.body.status, "blocked");
  assert.equal(blocked.body.safety, "stopMedical");
  assert.equal(blocked.body.cause, "warning_signs");
  assert.deepEqual(kinds(w.db), ["warning_signs"]);
  assert.equal(JSON.stringify(w.db.state), plan, "the plan is untouched");
  const confirmed = await healthConfirm(w, "warning_signs");
  assert.equal(confirmed.body.status, "confirmed");
  assert.equal(JSON.stringify(confirmed.body).includes("clear"), false, "documents a statement, no clearance");
  assert.deepEqual(kinds(w.db), []);
});

test("E12 a doctor's advice stays next to closed warning signs; every kind needs its own confirmation", async () => {
  const w = await withPlan();
  await w.call({ action: "checkin", readiness: { warningSigns: true, medicalStop: true } });
  await healthConfirm(w, "warning_signs");
  assert.deepEqual(kinds(w.db), ["medical_advice"]);
  assert.notEqual((await w.preview("revision", { readiness: OK })).body.status, "preview");
});

test("a new report makes an older confirmation stale", async () => {
  const w = await withPlan();
  await w.call({ action: "checkin", readiness: { warningSigns: true } });
  const seen = w.db.healthStatus().open[0].reportedAt;
  w.clock.now = "2026-06-10T09:00:00.000Z";
  await w.call({ action: "checkin", readiness: { warningSigns: true } });
  const r = await w.call({ action: "health_confirm", kind: "warning_signs", reportedAt: seen, confirmed: true });
  assert.deepEqual([r.status, r.body.error], [409, "stale_health"]);
  assert.deepEqual(kinds(w.db), ["warning_signs"]);
});

test("outdated previews and parallel confirmations: a preview from before a report or a confirmation never becomes the plan", async () => {
  for (const readiness of [{ warningSigns: true }, { medicalStop: true }, { illness: "systemic" }, { complaints: "affects_running" }]) {
    const w = await withPlan(), before = JSON.stringify(w.db.state);
    const p = await w.preview("create", { profile: createProfile(), readiness: OK });
    assert.equal(p.body.status, "preview");
    const [, commit] = await Promise.all([w.call({ action: "checkin", readiness }), w.confirm(p.requestId)]);
    if (commit.status !== 200) assert.equal(commit.body.error, "medical_stop");
    const later = await w.confirm(p.requestId);
    if (commit.status !== 200) assert.equal(later.body.error, "medical_stop", JSON.stringify(readiness));
    for (const kind of kinds(w.db)) await healthConfirm(w, kind);
    if (commit.status !== 200) { assert.equal((await w.confirm(p.requestId)).body.error, "medical_stop", "also not after the confirmation"); assert.equal(JSON.stringify(w.db.state), before); }
  }
  // A report between reading the status and storing the preview.
  const w = await withPlan();
  const race = await w.preview("create", { profile: createProfile(), readiness: OK }, { readBasis: async () => { w.db.recordHealth(["illness"]); return w.db.deps().readBasis(); } });
  assert.deepEqual([race.status, race.body.error], [409, "stale_health"]);
  await healthConfirm(w, "illness");
  const stop = await w.preview("create", { profile: createProfile(), readiness: OK }, { readBasis: async () => { w.db.recordHealth(["medical_advice"]); return w.db.deps().readBasis(); } });
  assert.deepEqual([stop.status, stop.body.error], [409, "medical_stop"]);
});

test("fail-closed: without a readable health status no preview and no overview is computed", async () => {
  const w = await withPlan(), stored = w.db.previews.size;
  const broken = { readHealth: async () => { throw new ScientificReadError("health_read_failed"); }, recordHealth: async () => { throw new ScientificReadError("health_write_failed"); } };
  for (const body of [{ action: "package2" }, { action: "preview", kind: "revision", requestId: "req-broken-0001" }, { action: "checkin", readiness: { warningSigns: true } }]) assert.equal((await w.call(body, broken)).status, 503, body.action);
  assert.equal(w.db.previews.size, stored);
  for (const bad of [null, {}, { open: [], closed: null }, { open: [{ kind: "x", reportedAt: NOW }], closed: {} }, { open: [{ kind: "pain", reportedAt: "?" }], closed: {} }, { open: [], closed: { pain: 1 } }]) assert.equal(parseHealthStatus(bad), null);
});

test("E11 fever pauses the plan and offers no growth; feeling better in a check-in does not end the pause", async () => {
  const w = await withPlan();
  const r = await w.preview("create", { profile: createProfile(), readiness: { illness: "systemic" } });
  assert.equal(r.body.status, "blocked");
  assert.equal(r.body.cause, "illness");
  const next = await w.preview("create", { profile: createProfile(), readiness: OK });
  assert.equal(next.body.status, "blocked");
  assert.equal(next.body.safety, "hold");
  await healthConfirm(w, "illness");
  assert.deepEqual(kinds(w.db), []);
});

test("return: easy running only until the existing number of tolerated runs; new plans and history neither skip nor restart it", async () => {
  for (const [readiness, kind] of [[{ warningSigns: true }, "warning_signs"], [{ illness: "systemic" }, "illness"], [{ complaints: "affects_running" }, "pain"]]) {
    const w = await withPlan();
    await w.call({ action: "checkin", readiness });
    await healthConfirm(w, kind);
    assert.deepEqual(healthGuard(w.db.healthStatus(), w.db.state), { returnPhase: true });
    const p = await w.preview("revision", { readiness: OK });
    if (demandingSoon(w.db.state, TODAY).length) {
      assert.equal(p.body.status, "preview", JSON.stringify(p.body).slice(0, 300));
      assert.equal((await w.confirm(p.requestId)).status, 200);
    }
    assert.equal(demandingSoon(w.db.state, TODAY).length, 0, "no demanding unit within a week");
    assert.equal(JSON.stringify(w.db.state).includes("guard"), false);
    const change = w.db.state.plan.adjustments.at(-1);
    if (change) {
      const undo = await w.preview("undo", { adjustmentId: change.id, readiness: OK });
      if (undo.body.status === "preview") await w.confirm(undo.requestId);
      assert.equal(demandingSoon(w.db.state, TODAY).length, 0, "an undo brings no demanding unit back");
    }
    const after = "2026-06-10T18:00:00.000Z";
    complete(w.db, H.progressAfterToleratedOccurrences.value - 1, "none", after);
    assert.equal(healthGuard(w.db.healthStatus(), w.db.state)?.returnPhase, true);
    complete(w.db, 1, "none", after);
    assert.equal(healthGuard(w.db.healthStatus(), w.db.state), undefined);
    const replaced = { plan: { ...w.db.state.plan, weeks: [] }, history: [w.db.state.plan] };
    assert.equal(healthGuard(w.db.healthStatus(), replaced), undefined, "a new plan does not restart the phase");
  }
});

test("an ordinary break has no health entry and keeps the existing rules", async () => {
  const w = await withPlan();
  const r = await w.call({ action: "checkin", readiness: { ...OK, confirmedBreakSince: day(-10) } });
  assert.deepEqual(r.body.health, NO_HEALTH);
  assert.deepEqual(reportedKinds({ reportedAt: NOW, confirmedBreakSince: day(-10), recovery: "very_tired", complaints: "mild", illness: "mild" }), []);
});

test("pain that affected the last run holds further runs until the user says it is gone; mild pain does not", async () => {
  const w = await withPlan();
  complete(w.db, 1, "mild");
  assert.equal(healthGuard(w.db.healthStatus(), w.db.state), undefined);
  complete(w.db, 1, "affects_workout", "2026-06-10T08:30:00.000Z");
  assert.equal(painReportedAfterRun(w.db.state, NO_HEALTH), true);
  assert.deepEqual(healthGuard(NO_HEALTH, w.db.state), { hold: "pain" });
  w.clock.now = "2026-06-10T09:00:00.000Z";
  const r = await w.preview("create", { profile: createProfile(), readiness: OK });
  assert.equal(r.body.status, "blocked");
  assert.equal(r.body.safety, "hold");
  assert.deepEqual(kinds(w.db), ["pain"], "becomes a saved entry");
  await healthConfirm(w, "pain");
  assert.equal(painReportedAfterRun(w.db.state, w.db.healthStatus()), false);
});

test("access: reports need the pilot or a scientific plan; the confirmation also works after leaving the pilot", async () => {
  const outside = world({ active: false });
  assert.equal((await outside.call({ action: "checkin", readiness: { warningSigns: true } })).status, 403);
  // A legacy user who left the pilot (grant kept) can still deliver a stop that was not confirmed yet.
  const left = world(); left.db.setOptIn(false);
  assert.equal((await left.call({ action: "checkin", readiness: { warningSigns: true } })).status, 200);
  const w = await withPlan();
  w.db.setOptIn(false);
  assert.equal((await w.call({ action: "checkin", readiness: { warningSigns: true } })).status, 200);
  assert.equal((await w.preview("revision", { readiness: OK })).status, 403);
  assert.equal((await healthConfirm(w, "warning_signs")).status, 200);
});

test("packages 2–4 (unlocked synthetic context): no recommendation and no step under a stop, no growth or race-specific work under a hold or on return", async () => {
  const START = "2026-12-23", MONDAY = "2026-12-28T07:00:00.000Z";
  const x = startOf("10K-experienced");
  assert.ok((await step(x.sim, START + "T18:00:00.000Z", {}, "create", { profile: x.profile, readiness: { recovery: "fresh", complaints: "none" } })).ok);
  const env = serverFor(x.sim, MONDAY), fresh = { recovery: "fresh", complaints: "none" };
  const pace = (id, readiness = fresh) => env.call({ action: "preview", kind: "pace_update", requestId: id, readiness });
  assert.equal((await pace("req-pack-0001")).body.status, "preview", "offered without an entry");
  await env.call({ action: "checkin", readiness: { medicalStop: true } });
  for (const kind of ["pace_update", "pace_reject", "progression", "progression_reject", "basis_review", "beginner_step", "plan_mode"]) {
    const r = await env.call({ action: "preview", kind, requestId: "req-stop-" + kind, readiness: fresh });
    assert.equal(r.body.status, "blocked", kind + JSON.stringify(r.body).slice(0, 200));
  }
  const confirm = async (kind) => env.call({ action: "health_confirm", kind, reportedAt: env.db.healthStatus().open.find((e) => e.kind === kind).reportedAt, confirmed: true });
  await confirm("medical_advice");
  const growth = async (id) => {
    const ov = (await env.call({ action: "package2", readiness: fresh })).body, p = await pace(id);
    return { decision: ov.pacing.review?.decision, preview: p.body.package4?.decision ?? p.body.status, step: ov.progression?.recommendation };
  };
  const back = await growth("req-back-0001");
  await env.call({ action: "checkin", readiness: { illness: "systemic" } });
  const held = await growth("req-held-0001");
  for (const g of [back, held]) {
    assert.ok(!["raise", "race_specific"].includes(g.decision), JSON.stringify(g));
    assert.ok(!["raise", "race_specific"].includes(g.preview), JSON.stringify(g));
    assert.ok(!/extend|raise|increase/.test(String(g.step)), JSON.stringify(g));
  }
});

test("safety texts: both languages, emergency numbers, no clearance claim, no waiting period", () => {
  const keys = Object.keys(en).filter((k) => /^(Safety text|Health |Checkin )/.test(k));
  assert.ok(keys.length >= 20);
  for (const key of keys) {
    assert.ok(deCH[key] && en[key], key);
    assert.doesNotMatch(deCH[key] + en[key], /ß|\b(Tage|Wochen|Stunden|days|weeks|hours)\b/, key);
  }
  for (const key of ["Safety text emergency", "Safety text assessment"]) for (const text of [deCH[key], en[key]]) { assert.match(text, /144/); assert.match(text, /112/); }
  assert.match(deCH["Health confirm note medical"], /keine medizinische Freigabe/);
  assert.match(en["Health confirm note medical"], /no medical clearance/);
  for (const sign of [/Brustkorb/, /Atemnot/, /Schwindel/, /Ohnmacht/, /Herzrasen/, /Herzstolpern/]) assert.match(deCH["Checkin warning signs"], sign);
  for (const sign of [/chest pain or pressure/, /shortness of breath/, /dizziness/, /fainting/, /racing or irregular heartbeat/]) assert.match(en["Checkin warning signs"], sign);
});

test("client check-in: illness is sent only when reported (an older server accepts ordinary check-ins), never a guard", () => {
  assert.equal(readinessPayload({ illness: "none" }), undefined);
  assert.deepEqual(readinessPayload({ recovery: "fresh", illness: "none" }), { recovery: "fresh" });
  assert.deepEqual(readinessPayload({ illness: "systemic", guard: { stop: "warning_signs" } }), { illness: "systemic" });
});

test("SQL migration: only new objects, no retryable SQLSTATE, no client write", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261227210000_peki_health_events.sql", import.meta.url), "utf8"), code = sql.replace(/--.*$/gm, "");
  const names = (pattern) => [...code.matchAll(pattern)].map((match) => match[1]);
  const functions = names(/create or replace function public\.(\w+)/g), triggers = names(/create trigger (\w+)/g);
  assert.deepEqual([functions.length, triggers.length, names(/create table if not exists public\.(\w+)/g).length], [6, 2, 1]);
  for (const name of [...functions, ...triggers]) assert.match(name, /^peki_health_/);
  assert.doesNotMatch(code, /drop (table|function|policy)|alter table public\.(?!peki_health_events)|alter policy|create policy/i);
  assert.doesNotMatch(code, /'40[0-9A-Z]{3}'|serialization_failure/);
  assert.doesNotMatch(code, /grant (select|insert|update|delete|all)/i);
});

test("a repeated report is harmless: the same id neither renews nor reopens an entry, a new id does", async () => {
  const w = await withPlan(), id = "0b0b0b0b-0000-4000-8000-000000000001";
  const report = (reportId) => w.call({ action: "checkin", readiness: { warningSigns: true }, reportId });
  const first = await report(id);
  w.clock.now = new Date(Date.parse(NOW) + 60_000).toISOString();
  assert.deepEqual((await report(id)).body, first.body);
  assert.equal((await healthConfirm(w, "warning_signs")).status, 200, "the entry on screen stays confirmable");
  assert.deepEqual((await report(id)).body.health.open, [], "a late repetition does not reopen it");
  assert.equal((await report("0b0b0b0b-0000-4000-8000-000000000002")).body.health.open.length, 1);
  for (const bad of ["x", 1, null, "0b0b0b0b-0000-4000-8000-00000000000Z"]) assert.equal((await report(bad)).status, 400);
});

test("health gate of the legacy engine: loading, unknown, stopped and clear are four different states", () => {
  const open = (kind) => ({ open: [{ kind, reportedAt: NOW }], closed: {} });
  assert.equal(healthGateOf(true, undefined, false), "loading");
  assert.equal(healthGateOf(true, null, false), "unknown");
  assert.equal(healthGateOf(true, NO_HEALTH, false), "clear");
  for (const kind of ["warning_signs", "medical_advice", "illness", "pain"]) assert.equal(healthGateOf(true, open(kind), false), "stopped");
  assert.equal(healthGateOf(true, NO_HEALTH, true), "stopped", "ticked, not confirmed by the server yet");
  assert.equal(healthGateOf(false, undefined, false), "clear", "no health function for this user");
});

test("no artificial delay: the check-in reports in the change handler and has no timer", () => {
  const source = readFileSync(new URL("../src/features/peki/PekiCheckInFields.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /setTimeout|DELAY|useEffect|pagehide/);
});
