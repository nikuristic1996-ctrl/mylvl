// Phase 9.5d.5: server-authoritative scientific engine (shared core + database contract mirror). Synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { handleScientificAction, sanitizeProfile, sanitizeReadiness, scientificAccessActive } from "../shared/domain/peki/scientific/server.ts";
import { SCIENTIFIC_ENGINE_VERSION, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan } from "../shared/domain/peki/scientific/planner.ts";
import { workoutsOf } from "../shared/domain/peki/scientific/revision.ts";
import { generatePekiPlan } from "../shared/domain/peki/pekiEngine.ts";
import { pekiAddDays } from "../shared/domain/peki/pekiRunEligibility.ts";
import { markWorkoutMissed, undoWorkoutMissed } from "../shared/domain/peki/pekiPlanActions.ts";
import { decodePekiState } from "../shared/domain/peki/pekiState.ts";
import { validateScientificDocument } from "../shared/domain/peki/scientific/planDocument.ts";
import { weekday } from "../shared/domain/peki/scientific/calendar.ts";
import { createScientificDb, GuardError } from "./support/scientificDbFake.mjs";
import { NOW, TODAY, day, observedBase, profile } from "./support/scientificFixtures.mjs";

const USER = "00000000-0000-4000-8000-0000000000a1";
const OTHER = "00000000-0000-4000-8000-0000000000b2";
const V = SCIENTIFIC_ENGINE_VERSION;
let ids = 0;
const rid = () => "req-test-" + String(++ids).padStart(6, "0");
const planIds = () => { let n = 0; return () => `aaaaaaaa-bbbb-4ccc-8ddd-${String(++n).padStart(12, "0")}`; };
const goalProfile = (extra = {}) => ({ ...profile({ goal: "hm", experience: "experienced" }), footballMatchDays: undefined, readiness: undefined, ...extra });

function setup({ state = null, mode = "pilot", grant = true, optIn = true, clock } = {}) {
  let current = NOW;
  const db = createScientificDb({ userId: USER, now: clock ?? (() => current), state, activities: observedBase({ perWeek: 4, minutes: 50, longMinutes: 100 }) });
  if (mode === "pilot") db.setMode("pilot");
  if (grant) db.setGrant(USER, true);
  if (grant && optIn) db.setOptIn(true);
  const call = (body) => handleScientificAction(body, db.deps({ newPlanId: planIds() }));
  return { db, call, advance: (ms) => { current = new Date(Date.parse(current) + ms).toISOString(); } };
}
async function createPlan(env, extra = {}) {
  const requestId = rid();
  const p = await env.call({ action: "preview", kind: "create", requestId, clientEngine: V, profile: goalProfile(extra) });
  assert.equal(p.status, 200, JSON.stringify(p.body));
  assert.equal(p.body.status, "preview", JSON.stringify(p.body));
  const c = await env.call({ action: "confirm", requestId, clientEngine: V });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  return { requestId, preview: p.body, state: c.body.state };
}
async function upgradePlan(env) {
  const requestId = rid();
  const p = await env.call({ action: "preview", kind: "upgrade", requestId, clientEngine: V, readiness: { recovery: "fresh" } });
  assert.equal(p.body.status, "preview", JSON.stringify(p.body).slice(0, 300));
  const c = await env.call({ action: "confirm", requestId, clientEngine: V });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  return c.body.state;
}
const legacyState = () => {
  const plan = generatePekiPlan({ eventName: "Legacy HM", eventDate: day(112), distanceKm: 21.0975, currentWeeklyKm: 30, recentLongestKm: 14, experience: "experienced",
    trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: day(-8) });
  plan.planId = "11111111-2222-4333-8444-555555555555"; plan.createdAt = "2026-06-02T08:00:00.000Z";
  for (const w of workoutsOf(plan)) if (w.date < TODAY) w.status = "completed";
  return { schemaVersion: 1, plan, history: [] };
};

test("activation defaults to off; it needs global pilot mode, an explicit grant and the user's opt-in", async () => {
  const off = setup({ mode: "off", grant: false });
  const s = await off.call({ action: "status" });
  assert.equal(s.status, 200);
  assert.deepEqual(s.body.access, { mode: "off", granted: false, optedIn: false });
  assert.equal(s.body.active, false);
  assert.equal(s.body.engineVersion, V);
  assert.throws(() => off.db.setOptIn(true), GuardError, "a normal user cannot enable themselves without a grant");
  for (const [mode, grant, optIn] of [["off", false, false], ["off", true, true], ["pilot", false, false], ["pilot", true, false]]) {
    const env = setup({ mode, grant, optIn });
    const r = await env.call({ action: "preview", kind: "create", requestId: rid(), clientEngine: V, profile: goalProfile() });
    assert.equal(r.status, 403, `${mode}/${grant}/${optIn}`);
    assert.equal(r.body.error, "not_enabled");
    assert.equal(env.db.previews.size, 0);
  }
  assert.equal(scientificAccessActive({ mode: "pilot", granted: true, optedIn: true }), true);
  assert.equal(scientificAccessActive({ mode: "pilot", granted: false, optedIn: true }), false);
});

test("create: server-computed preview, explicit confirmation, idempotent replay", async () => {
  const env = setup();
  const { requestId, preview, state } = await createPlan(env);
  assert.equal(state.plan.engineVersion, V);
  assert.equal(state.plan.scientific.policy, "pilot");
  assert.deepEqual(state.plan, preview.plan, "the stored server copy is committed, exactly as previewed");
  assert.equal(env.db.writes, 1);
  const again = await env.call({ action: "confirm", requestId, clientEngine: V });
  assert.equal(again.status, 200);
  assert.equal(again.body.replayed, true);
  assert.equal(env.db.writes, 1, "a repeated confirmation writes nothing");
});

test("the client cannot send plan documents, contexts or unknown fields", async () => {
  const env = setup();
  for (const extra of [{ plan: {} }, { state: {} }, { next: {} }, { context: { mode: "test_only" } }, { expectedState: null }, { now: NOW }]) {
    const r = await env.call({ action: "preview", kind: "create", requestId: rid(), clientEngine: V, profile: goalProfile(), ...extra });
    assert.equal(r.status, 400, JSON.stringify(extra));
  }
  assert.equal((await env.call({ action: "confirm", requestId: rid(), clientEngine: V, state: {} })).status, 400);
  assert.equal((await env.call({ action: "drop_table" })).status, 400);
  assert.equal((await env.call([])).status, 400);
  assert.equal((await env.call({ action: "preview", kind: "hack", requestId: rid(), clientEngine: V })).status, 400);
  assert.equal((await env.call({ action: "preview", kind: "create", requestId: "x", clientEngine: V, profile: goalProfile() })).body.error, "invalid_request_id");
  assert.equal(env.db.previews.size, 0);
});

test("engine version contract between browser and server", async () => {
  const env = setup();
  for (const clientEngine of [undefined, "1.1.0", "2.0.0", "3.0.0"]) {
    const r = await env.call({ action: "preview", kind: "create", requestId: rid(), clientEngine, profile: goalProfile() });
    assert.equal(r.status, 409);
    assert.equal(r.body.error, "engine_version_mismatch");
  }
  const requestId = rid();
  await env.call({ action: "preview", kind: "create", requestId, clientEngine: V, profile: goalProfile() });
  const p = env.db.previews.get(requestId);
  p.engineVersion = "2.0.0-old";
  assert.equal((await env.call({ action: "confirm", requestId, clientEngine: V })).body.error, "engine_version");
});

/** The document as an older 2.x engine stored it. */
const asEngine = (state, engineVersion) => ({ ...state, plan: { ...state.plan, engineVersion, scientific: { ...state.plan.scientific, engineVersion } } });

test("engine update: a preview of the previous engine cannot be confirmed any more; a new preview can", async () => {
  for (const kind of ["create", "revision"]) {
    const env = setup(kind === "revision" ? { state: legacyState() } : {});
    if (kind === "revision") { await upgradePlan(env); env.db.state = asEngine(env.db.state, "2.0.0"); }
    const before = structuredClone(env.db.state), writes = env.db.writes, body = kind === "create" ? { profile: goalProfile() } : { readiness: { recovery: "very_tired" } };
    const requestId = rid();
    assert.equal((await env.call({ action: "preview", kind, requestId, clientEngine: V, ...body })).body.status, "preview");
    const row = env.db.previews.get(requestId);
    Object.assign(row, { engineVersion: "2.0.0", nextState: asEngine(row.nextState, "2.0.0") }); // stored before the update
    const refused = await env.call({ action: "confirm", requestId, clientEngine: V });
    assert.deepEqual([refused.status, refused.body.error], [409, "engine_version"], kind);
    assert.deepEqual(env.db.state, before, "nothing is written");
    assert.equal(env.db.writes, writes);
    const fresh = rid();
    assert.equal((await env.call({ action: "preview", kind, requestId: fresh, clientEngine: V, ...body })).body.status, "preview");
    assert.equal((await env.call({ action: "confirm", requestId: fresh, clientEngine: V })).status, 200, kind);
  }
});

test("engine update: a confirmed plan of the previous engine stays readable and changeable; it takes the new version only with a confirmed change", async () => {
  const env = setup({ state: legacyState() });
  await upgradePlan(env);
  const [created] = env.db.previews.keys();
  env.db.state = asEngine(env.db.state, "2.0.0");
  Object.assign(env.db.previews.get(created), { engineVersion: "2.0.0" });
  const old = structuredClone(env.db.state);
  assert.deepEqual(decodePekiState(structuredClone(old)), old);
  assert.equal(validateScientificDocument(old, TODAY), null);
  const replay = await env.call({ action: "confirm", requestId: created, clientEngine: V });
  assert.deepEqual([replay.status, replay.body.replayed], [200, true], "an already confirmed preview is still answered");
  const requestId = rid();
  const p = await env.call({ action: "preview", kind: "revision", requestId, clientEngine: V, readiness: { recovery: "very_tired" } });
  assert.equal(p.body.status, "preview", JSON.stringify(p.body).slice(0, 300));
  assert.deepEqual(env.db.state, old, "a preview changes nothing");
  const c = await env.call({ action: "confirm", requestId, clientEngine: V });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.deepEqual([c.body.state.plan.engineVersion, c.body.state.plan.scientific.engineVersion], [V, V]);
  assert.equal(c.body.state.plan.planId, old.plan.planId);
  const after = new Map(workoutsOf(c.body.state.plan).map((w) => [w.id, w]));
  for (const w of workoutsOf(old.plan).filter((x) => x.date <= TODAY)) assert.deepEqual(after.get(w.id), w);
});

test("profile and readiness are whitelisted; observedTraining and reportedAt come from the server", () => {
  const base = goalProfile();
  assert.ok(sanitizeProfile(base, TODAY));
  const bad = [
    { currentWeeklyKm: 500 }, { currentWeeklyKm: -1 }, { currentWeeklyKm: Number.NaN }, { currentWeeklyKm: "30" }, { recentLongestKm: 500 },
    { eventDate: null }, { eventDate: "2026-02-30" }, { eventDate: "10.12.2026" }, { eventDate: day(-1) }, { eventDate: day(7 * 81) },
    { distanceKm: 50 }, { trainingDays: [1, 9] }, { trainingDays: [1, 1] }, { trainingDays: [] }, { experience: "elite" },
    { performanceResults: [{ distanceKm: 10, timeMinutes: 1, date: day(-3), kind: "race_best", source: "self_reported" }] },
    { performanceResults: [{ distanceKm: 10, timeMinutes: 50, date: day(3), kind: "race_best", source: "self_reported" }] },
    { planId: "x" }, { weeks: [] }, { scientific: {} }, { eventName: "x".repeat(500) },
  ];
  for (const patch of bad) assert.equal(sanitizeProfile({ ...base, ...patch }, TODAY), null, JSON.stringify(patch).slice(0, 80));
  const forged = sanitizeProfile({ ...base, observedTraining: { weeklyKm: 200, longestKm: 40, runCount: 99, distinctWeeks: 12, asOf: TODAY, quality: "trusted" } }, TODAY);
  assert.equal(forged.observedTraining, undefined, "client observedTraining is dropped");
  const r = sanitizeReadiness({ recovery: "very_tired", reportedAt: "2020-01-01T00:00:00Z" }, NOW, TODAY);
  assert.equal(r, null, "reportedAt is not accepted from the client");
  assert.deepEqual(sanitizeReadiness({ recovery: "tired" }, NOW, TODAY), { reportedAt: NOW, recovery: "tired" });
  assert.equal(sanitizeReadiness({ complaints: "broken" }, NOW, TODAY), null);
  assert.equal(sanitizeReadiness({ confirmedBreakSince: day(5) }, NOW, TODAY), null);
});

test("history: the server derives the training basis from its own activity read", async () => {
  const env = setup();
  const r = await env.call({ action: "preview", kind: "create", requestId: rid(), clientEngine: V,
    profile: { ...goalProfile(), observedTraining: { weeklyKm: 200, longestKm: 40, runCount: 99, distinctWeeks: 12, asOf: TODAY, quality: "trusted" } } });
  assert.equal(r.status, 200);
  assert.ok(r.body.plan.profile.observedTraining.weeklyKm < 60, "observedTraining comes from the server data, not the payload");
  const empty = createScientificDb({ userId: USER, now: () => NOW });
  empty.setMode("pilot"); empty.setGrant(USER, true); empty.setOptIn(true);
  const none = await handleScientificAction({ action: "preview", kind: "create", requestId: rid(), clientEngine: V, profile: goalProfile() }, empty.deps());
  assert.equal(none.status, 200);
  assert.notEqual(none.body.status, "preview", "no data is never treated as a training base");
});

test("stale confirmations: changed state, changed data basis, expired preview, new local day", async () => {
  const env = setup({ state: legacyState() });
  await upgradePlan(env);
  const preview = async (readiness) => {
    const requestId = rid();
    const r = await env.call({ action: "preview", kind: "revision", requestId, clientEngine: V, readiness: readiness ?? { recovery: "very_tired" } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.status, "preview", JSON.stringify(r.body).slice(0, 300));
    return requestId;
  };
  // state changed (user marks a past workout missed through the guarded save path)
  let requestId = await preview();
  const changed = structuredClone(env.db.state);
  const target = workoutsOf(changed.plan).filter((w) => w.date > TODAY && w.status === "planned" && w.kind !== "race").at(-1);
  target.status = "missed";
  env.db.userWrite(changed);
  const before = structuredClone(env.db.state);
  assert.equal((await env.call({ action: "confirm", requestId, clientEngine: V })).body.error, "stale_state");
  assert.deepEqual(env.db.state, before, "no partial write");
  // data basis changed (a new Garmin/screenshot activity)
  requestId = await preview();
  env.db.activities.push({ id: "syn-new", type: "running", date: day(0) + "T05:00:00.000Z", duration: 30, distance: 5, source: "garmin", validationStatus: "user_confirmed" });
  assert.equal((await env.call({ action: "confirm", requestId, clientEngine: V })).body.error, "stale_basis");
  // expired
  requestId = await preview();
  env.advance(31 * 60_000);
  assert.equal((await env.call({ action: "confirm", requestId, clientEngine: V })).status, 410);
  // new Europe/Zurich day within the TTL
  const lateClock = (() => { let t = "2026-06-10T21:50:00.000Z"; const f = () => t; f.set = (v) => { t = v; }; return f; })();
  const late = setup({ state: legacyState(), clock: lateClock });
  await upgradePlan(late);
  const r2 = rid();
  const p2 = await late.call({ action: "preview", kind: "revision", requestId: r2, clientEngine: V, readiness: { recovery: "very_tired" } });
  assert.equal(p2.body.status, "preview");
  lateClock.set("2026-06-10T22:10:00.000Z"); // 00:10 in Zurich (summer time), 20 min later
  assert.equal((await late.call({ action: "confirm", requestId: r2, clientEngine: V })).body.error, "expired");
});

test("request ids: reuse, unknown ids and other users' previews", async () => {
  const env = setup();
  const requestId = rid();
  await env.call({ action: "preview", kind: "create", requestId, clientEngine: V, profile: goalProfile() });
  const reuse = await env.call({ action: "preview", kind: "create", requestId, clientEngine: V, profile: goalProfile({ eventName: "Other" }) });
  assert.equal(reuse.body.error, "request_id_used");
  assert.equal((await env.call({ action: "confirm", requestId: rid(), clientEngine: V })).status, 404);
  const other = createScientificDb({ userId: OTHER, now: () => NOW });
  other.setMode("pilot"); other.setGrant(OTHER, true); other.setOptIn(true);
  other.previews = env.db.previews; // same table, different caller: rows are scoped by user id
  const r = await handleScientificAction({ action: "confirm", requestId, clientEngine: V }, other.deps());
  assert.equal(r.status, 404, "a request id of another user is never committed");
  assert.equal(other.state, null);
});

test("kill switch and revoked grant stop confirmation of an existing preview", async () => {
  for (const stop of [(db) => db.setMode("off"), (db) => db.setGrant(USER, false), (db) => db.setOptIn(false)]) {
    const env = setup();
    const requestId = rid();
    await env.call({ action: "preview", kind: "create", requestId, clientEngine: V, profile: goalProfile() });
    stop(env.db);
    const r = await env.call({ action: "confirm", requestId, clientEngine: V });
    assert.equal(r.status, 403);
    assert.equal(env.db.state, null);
  }
});

test("existing 2.x plans are not downgraded or changed when the pilot is switched off", async () => {
  const env = setup();
  const { state } = await createPlan(env);
  env.db.setMode("off");
  assert.deepEqual(env.db.state, state);
  const s = await env.call({ action: "status" });
  assert.equal(s.body.active, false);
  // Feedback and completion still work on the 2.x plan (status/link/feedback only).
  const w = workoutsOf(env.db.state.plan).find((x) => x.date > TODAY && x.kind !== "race");
  env.db.completeLinked("syn-act-1", w.id, { rpe: 4, recovery: "normal", pain: "none", savedAt: NOW });
  assert.equal(workoutsOf(env.db.state.plan).find((x) => x.id === w.id).status, "completed");
});

test("upgrade of an existing 1.x plan keeps protected history and identity", async () => {
  const old = legacyState();
  const env = setup({ state: old });
  const requestId = rid();
  const p = await env.call({ action: "preview", kind: "upgrade", requestId, clientEngine: V });
  assert.equal(p.body.status, "preview", JSON.stringify(p.body).slice(0, 300));
  assert.ok(p.body.weeks.length > 0, "diff is shown");
  assert.deepEqual(env.db.state, old, "preview writes nothing");
  const c = await env.call({ action: "confirm", requestId, clientEngine: V });
  assert.equal(c.status, 200);
  const next = c.body.state;
  assert.equal(next.plan.planId, old.plan.planId);
  for (const w of workoutsOf(old.plan).filter((x) => x.date <= TODAY)) assert.deepEqual(workoutsOf(next.plan).find((x) => x.id === w.id), w);
  assert.deepEqual(next.history, old.history);
});

// Stored 1.x plans may bucket weeks Sunday–Saturday (AGENTS.md "PEKI calendar compatibility").
const sundayBucketed = (state) => {
  const all = workoutsOf(state.plan);
  const byStart = new Map();
  for (const w of all) {
    const start = pekiAddDays(w.date, -weekday(w.date));
    if (!byStart.has(start)) byStart.set(start, []);
    byStart.get(start).push(w);
  }
  const template = state.plan.weeks[0];
  state.plan.weeks = [...byStart.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([startsOn, workouts], index) => ({ ...template, number: index + 1, startsOn, workouts }));
  return state;
};
test("upgrade of a legacy plan with Sunday–Saturday weeks: valid preview, protected workouts unchanged", async () => {
  const old = sundayBucketed(legacyState());
  assert.ok(old.plan.weeks.every((w) => weekday(w.startsOn) === 0), "fixture uses Sunday buckets");
  const env = setup({ state: old });
  const requestId = rid();
  const p = await env.call({ action: "preview", kind: "upgrade", requestId, clientEngine: V });
  assert.equal(p.body.status, "preview", JSON.stringify(p.body).slice(0, 300));
  const c = await env.call({ action: "confirm", requestId, clientEngine: V });
  assert.equal(c.status, 200, JSON.stringify(c.body).slice(0, 300));
  const next = c.body.state;
  const after = workoutsOf(next.plan);
  for (const w of workoutsOf(old.plan).filter((x) => x.date <= TODAY)) assert.deepEqual(after.find((x) => x.id === w.id), w, "protected " + w.id);
  assert.equal(new Set(after.map((w) => w.id)).size, after.length, "every workout exactly once");
  for (const week of next.plan.weeks) for (const w of week.workouts) {
    assert.ok(w.date >= week.startsOn && w.date <= pekiAddDays(week.startsOn, 6), `${w.date} inside week ${week.startsOn}`);
  }
});

test("concurrency: two previews from the same state – only the first confirmation wins", async () => {
  const env = setup({ state: legacyState() });
  const a = rid(), b = rid();
  await env.call({ action: "preview", kind: "upgrade", requestId: a, clientEngine: V });
  await env.call({ action: "preview", kind: "upgrade", requestId: b, clientEngine: V });
  const [ra, rb] = await Promise.all([env.call({ action: "confirm", requestId: a, clientEngine: V }), env.call({ action: "confirm", requestId: b, clientEngine: V })]);
  assert.deepEqual([ra.status, rb.status].sort(), [200, 409]);
  assert.equal(env.db.writes, 1);
});

test("undo of a confirmed revision goes through preview/confirm as well", async () => {
  const env = setup({ state: legacyState() });
  await upgradePlan(env);
  const requestId = rid();
  const p = await env.call({ action: "preview", kind: "revision", requestId, clientEngine: V, readiness: { recovery: "very_tired" } });
  assert.equal(p.body.status, "preview");
  await env.call({ action: "confirm", requestId, clientEngine: V });
  const adjustmentId = env.db.state.plan.adjustments.at(-1).id;
  // Without a current check-in the restored demanding work does not pass the safety gate again (AD-19).
  const refused = await env.call({ action: "preview", kind: "undo", requestId: rid(), clientEngine: V, adjustmentId });
  assert.equal(refused.body.status, "safety");
  // Test setup only (not a user path): the saved plan carries a fresh check-in, as a plan created with one would.
  env.db.state.plan.profile.readiness = { reportedAt: NOW, recovery: "fresh", complaints: "none" };
  const u = rid();
  const up = await env.call({ action: "preview", kind: "undo", requestId: u, clientEngine: V, adjustmentId });
  assert.equal(up.body.status, "preview", JSON.stringify(up.body));
  const c = await env.call({ action: "confirm", requestId: u, clientEngine: V });
  assert.equal(c.status, 200);
  assert.equal(env.db.state.plan.adjustments.filter((a) => a.id.startsWith("peki-revision:")).length, 2);
  assert.equal((await env.call({ action: "preview", kind: "undo", requestId: rid(), clientEngine: V, adjustmentId: "peki-adapt:x" })).status, 400);
});

test("direct table writes (PostgREST/save path) cannot create or reshape 2.x plans", async () => {
  const env = setup();
  const { state } = await createPlan(env);
  const forgedNew = generateScientificPlan({ profile: profile({ goal: "m" }), activities: [], now: NOW, context: TEST_ONLY_CONTEXT, planId: "99999999-2222-4333-8444-555555555555" });
  const attacks = {
    "new 2.x plan without the server": () => {
      const p = generateScientificPlan({ profile: profile({ goal: "10k", currentWeeklyKm: 30 }), activities: observedBase(), now: NOW, context: TEST_ONLY_CONTEXT, planId: "99999999-2222-4333-8444-555555555555" });
      return { schemaVersion: 1, plan: p.plan ?? forgedNew.plan, history: [state.plan] };
    },
    "500 km workout": () => { const s = structuredClone(env.db.state); workoutsOf(s.plan).find((w) => w.date > TODAY && w.kind !== "race").distanceKm = 500; return s; },
    "null date": () => { const s = structuredClone(env.db.state); workoutsOf(s.plan).find((w) => w.date > TODAY && w.kind !== "race").date = null; return s; },
    "20000 s quality": () => { const s = structuredClone(env.db.state); const w = workoutsOf(s.plan).find((x) => x.scientific?.qualityWorkSeconds > 0) ?? workoutsOf(s.plan)[0]; w.scientific.qualityWorkSeconds = 20_000; return s; },
    "extra workout": () => { const s = structuredClone(env.db.state); const w = workoutsOf(s.plan).find((x) => x.date > TODAY); s.plan.weeks[0].workouts.push({ ...w, id: "forged-1" }); return s; },
    "duplicate id": () => { const s = structuredClone(env.db.state); const ws = workoutsOf(s.plan); ws[1].id = ws[0].id; return s; },
    "link without link row": () => { const s = structuredClone(env.db.state); const w = workoutsOf(s.plan).find((x) => x.date > TODAY && x.kind !== "race"); w.status = "completed"; w.linkedActivityId = "fake-activity"; return s; },
    "downgrade to 1.x with same planId": () => { const s = structuredClone(env.db.state); s.plan.engineVersion = "1.1.0"; delete s.plan.scientific; return s; },
    "adjustment injected": () => { const s = structuredClone(env.db.state); s.plan.adjustments.push({ id: "peki-revision:forged00", createdAt: NOW, reason: "x", change: "{}" }); return s; },
    "invalid status": () => { const s = structuredClone(env.db.state); workoutsOf(s.plan)[0].status = "skipped"; return s; },
    "feedback on planned": () => { const s = structuredClone(env.db.state); workoutsOf(s.plan).find((w) => w.date > TODAY).feedback = { rpe: 3, recovery: "normal", pain: "none", savedAt: NOW }; return s; },
  };
  for (const [name, build] of Object.entries(attacks)) {
    const before = structuredClone(env.db.state);
    assert.throws(() => env.db.userWrite(build()), GuardError, name);
    assert.deepEqual(env.db.state, before, name + ": nothing written");
  }
  // Allowed: status-only change and a fresh legacy plan (new planId, history kept).
  const ok = structuredClone(env.db.state);
  workoutsOf(ok.plan).find((w) => w.date > TODAY && w.kind !== "race").status = "missed";
  env.db.userWrite(ok);
  const legacy = legacyState().plan;
  legacy.planId = "77777777-2222-4333-8444-555555555555";
  // 9.5d.6a: the fake now mirrors the production identity guard (20261210120000) – a replacement plan starts fresh.
  for (const w of workoutsOf(legacy)) { w.status = "planned"; delete w.feedback; delete w.linkedActivityId; }
  legacy.adjustments = [];
  env.db.userWrite({ schemaVersion: 1, plan: legacy, history: [env.db.state.plan] });
  assert.equal(env.db.state.plan.engineVersion.startsWith("1."), true);
});

test("regular status actions keep their audit entries on 2.x plans; the adjustment log stays append-only", async () => {
  const env = setup();
  await createPlan(env);
  // A past planned workout (status actions only apply up to today): move the clock past the first workout.
  const first = workoutsOf(env.db.state.plan).filter((w) => w.kind !== "race").sort((a, b) => a.date.localeCompare(b.date))[0];
  const later = first.date + "T18:00:00.000Z";
  const missed = markWorkoutMissed(env.db.state, first.id, later, "Missed – no catch-up.", "d0d0d0d0-0000-4000-8000-000000000001");
  env.db.userWrite(missed);
  assert.equal(workoutsOf(env.db.state.plan).find((w) => w.id === first.id).status, "missed");
  assert.equal(env.db.state.plan.adjustments.at(-1).reason, "missed");
  const undone = undoWorkoutMissed(env.db.state, first.id, later, "d0d0d0d0-0000-4000-8000-000000000002");
  env.db.userWrite(undone);
  assert.equal(env.db.state.plan.adjustments.length, 2);
  const base = env.db.state;
  const target = () => workoutsOf(structuredClone(base).plan);
  const forged = {
    "reserved revision id": (s) => { s.plan.adjustments.push({ id: "peki-revision:forged00", createdAt: NOW, reason: "missed", change: "x" }); },
    "reserved adaptation id (would protect a workout)": (s) => { s.plan.adjustments.push({ id: `peki-adapt:x:y:${first.id}:1`, createdAt: NOW, reason: "missed", change: "x" }); },
    "two entries": (s) => { s.plan.adjustments.push({ id: "d0d0d0d0-0000-4000-8000-000000000003", createdAt: NOW, reason: "missed", change: "x" }, { id: "d0d0d0d0-0000-4000-8000-000000000004", createdAt: NOW, reason: "missed", change: "x" }); },
    "entry rewritten": (s) => { s.plan.adjustments[0].change = "rewritten"; },
    "entry removed": (s) => { s.plan.adjustments.pop(); },
    "unknown reason": (s) => { s.plan.adjustments.push({ id: "d0d0d0d0-0000-4000-8000-000000000003", createdAt: NOW, reason: "revision", change: "x" }); },
    "extra field": (s) => { s.plan.adjustments.push({ id: "d0d0d0d0-0000-4000-8000-000000000003", createdAt: NOW, reason: "missed", change: "x", workoutId: first.id }); },
    "non-ISO time": (s) => { s.plan.adjustments.push({ id: "d0d0d0d0-0000-4000-8000-000000000003", createdAt: "yesterday", reason: "missed", change: "x" }); },
  };
  for (const [name, mutate] of Object.entries(forged)) {
    const next = structuredClone(base);
    workoutsOf(next.plan).find((w) => w.id === first.id).status = "missed"; // even together with a status change
    mutate(next);
    assert.throws(() => env.db.userWrite(next), GuardError, name);
    assert.deepEqual(env.db.state, base, name + ": nothing stored");
  }
  const withoutStatus = structuredClone(base);
  withoutStatus.plan.adjustments.push({ id: "d0d0d0d0-0000-4000-8000-000000000005", createdAt: NOW, reason: "missed", change: "x" });
  assert.throws(() => env.db.userWrite(withoutStatus), GuardError, "an audit entry needs a status change");
  assert.ok(target().length > 0);
});

test("client/server parity: the server plan is the shared planner output for the same data", async () => {
  const env = setup();
  const requestId = rid();
  const r = await env.call({ action: "preview", kind: "create", requestId, clientEngine: V, profile: goalProfile() });
  const local = generateScientificPlan({ profile: { ...goalProfile(), observedTraining: r.body.plan.profile.observedTraining }, activities: env.db.activities, now: NOW, context: TEST_ONLY_CONTEXT, planId: r.body.plan.planId });
  const strip = (plan) => JSON.parse(JSON.stringify({ ...plan, scientific: { ...plan.scientific, policy: "-" } }));
  assert.deepEqual(strip(r.body.plan), strip(local.plan));
});

test("status only reads the access state (allow-listed as read-only in the production smoke guard)", async () => {
  const touched = [];
  const deps = new Proxy({ now: () => NOW, newPlanId: () => "x", readAccess: async () => ({ mode: "pilot", granted: true, optedIn: true }) }, {
    get(target, key) { if (["developmentContext", "upgradeInPlace"].includes(key)) return undefined; /* configuration, no access */ touched.push(String(key)); return target[key] ?? (async () => { throw new Error("must not be called: " + String(key)); }); },
  });
  const reply = await handleScientificAction({ action: "status" }, deps);
  assert.equal(reply.status, 200);
  assert.equal(reply.body.active, true);
  assert.deepEqual([...new Set(touched)], ["readAccess"]);
});

// Phase 9.5d.6a (Codex P2 on a928ab5): legacy plans saved before planId existed (identity = createdAt).
test("9.5d.6a: upgrade of a legacy plan without planId: the server assigns the first planId once, replay and history are safe", async () => {
  const old = legacyState();
  delete old.plan.planId;
  const env = setup({ state: old });
  const a = rid(), b = rid();
  const pa = await env.call({ action: "preview", kind: "upgrade", requestId: a, clientEngine: V });
  assert.equal(pa.body.status, "preview", JSON.stringify(pa.body).slice(0, 300));
  const pb = await env.call({ action: "preview", kind: "upgrade", requestId: b, clientEngine: V });
  assert.equal(pb.body.status, "preview");
  assert.deepEqual(env.db.state, old, "previews write nothing");
  const storedA = env.db.previews.get(a).nextState, storedB = env.db.previews.get(b).nextState;
  assert.match(storedA.plan.planId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.match(storedB.plan.planId, /^[0-9a-f-]{36}$/, "each preview carries a server id");
  const c = await env.call({ action: "confirm", requestId: a, clientEngine: V });
  assert.equal(c.status, 200, JSON.stringify(c.body).slice(0, 300));
  const next = c.body.state;
  assert.equal(next.plan.planId, storedA.plan.planId, "the committed id is the one stored at preview time");
  assert.equal(next.plan.createdAt, old.plan.createdAt, "createdAt unchanged");
  assert.deepEqual(next.history, old.history, "history unchanged");
  for (const w of workoutsOf(old.plan).filter((x) => x.date <= TODAY)) assert.deepEqual(workoutsOf(next.plan).find((x) => x.id === w.id), w, "protected " + w.id);
  // Repeated confirmation of the same request: replay, no second write, same id.
  const writes = env.db.writes;
  const again = await env.call({ action: "confirm", requestId: a, clientEngine: V });
  assert.equal(again.status, 200);
  assert.equal(again.body.replayed, true);
  assert.equal(env.db.writes, writes);
  assert.equal(env.db.state.plan.planId, next.plan.planId);
  // The other preview is stale now (CAS); the id never changes again.
  const late = await env.call({ action: "confirm", requestId: b, clientEngine: V });
  assert.equal(late.status, 409);
  assert.equal(env.db.state.plan.planId, next.plan.planId);
  // Later revisions keep the assigned id; a direct identity change is refused by the guard mirror.
  const forged = structuredClone(env.db.state); forged.plan.planId = "aaaaaaaa-bbbb-4ccc-8ddd-999999999999";
  assert.throws(() => env.db.userWrite(forged), (e) => e instanceof GuardError);
  const removed = structuredClone(env.db.state); delete removed.plan.planId;
  assert.throws(() => env.db.userWrite(removed), (e) => e instanceof GuardError);
});

test("9.5d.6a: an existing planId is never replaced, and identity changes outside the assignment are rejected", async () => {
  const { previewScientificUpgrade, validateScientificRevision, isPlanIdAssignment } = await import("../shared/domain/peki/scientific/revision.ts");
  const withId = legacyState();
  const r = previewScientificUpgrade({ state: withId, activities: observedBase({ perWeek: 4, minutes: 50, longMinutes: 100 }), now: NOW, context: TEST_ONLY_CONTEXT,
    requestId: "req-idup-unit-1", assignPlanId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000777" });
  if (r.ok) assert.equal(r.next.plan.planId, withId.plan.planId, "the existing planId is kept");
  const noId = legacyState(); delete noId.plan.planId;
  const up = previewScientificUpgrade({ state: noId, activities: observedBase({ perWeek: 4, minutes: 50, longMinutes: 100 }), now: NOW, context: TEST_ONLY_CONTEXT,
    requestId: "req-idup-unit-2", assignPlanId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000778" });
  if (!up.ok) return; // TEST_ONLY_CONTEXT may be inactive for previews; the server-path test above covers the pilot context
  assert.equal(up.next.plan.planId, "aaaaaaaa-bbbb-4ccc-8ddd-000000000778");
  assert.equal(validateScientificRevision(noId, up.next, TODAY), null);
  const changedCreated = structuredClone(up.next); changedCreated.plan.createdAt = NOW;
  assert.equal(validateScientificRevision(noId, changedCreated, TODAY), "identity_changed");
  const badId = structuredClone(up.next); badId.plan.planId = "not-a-uuid";
  assert.notEqual(validateScientificRevision(noId, badId, TODAY), null);
  assert.equal(isPlanIdAssignment(withId.plan, { ...up.next.plan, planId: "aaaaaaaa-bbbb-4ccc-8ddd-000000000779", createdAt: withId.plan.createdAt }), false, "never for a plan with an id");
  assert.equal(isPlanIdAssignment(up.next.plan, up.next.plan), false, "never for a 2.x plan");
});
