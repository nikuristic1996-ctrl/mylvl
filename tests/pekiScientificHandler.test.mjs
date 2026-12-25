// Phase 9.5d.5: offline tests of the peki-scientific Edge Function (request handling, JWT reads vs service-role
// writes, CORS, auth, payload limits, error mapping) with recording fake clients backed by the database mirror.
// No network, no Supabase project, no production data.
import test from "node:test";
import assert from "node:assert/strict";
import { handlePekiScientificRequest, commitErrorCode } from "../supabase/functions/peki-scientific/handler.ts";
import { handlePekiAdaptiveRequest } from "../supabase/functions/peki-adaptive/handler.ts";
import { activityFromDatabaseRow } from "../shared/domain/activity/activityRow.ts";
import { buildActivityTimeline } from "../shared/domain/activity/activityTimeline.ts";
import { SCIENTIFIC_ENGINE_VERSION } from "../shared/domain/peki/scientific/config.ts";
import { createScientificDb } from "./support/scientificDbFake.mjs";
import { NOW, day, profile } from "./support/scientificFixtures.mjs";

const USER = "aabbccdd-0000-4000-8000-0000000000a1";
const V = SCIENTIFIC_ENGINE_VERSION;
const rows = [];
for (let week = 0; week < 4; week += 1) for (let i = 0; i < 4; i += 1) {
  const offset = -(1 + week * 7 + i * 2);
  rows.push({ id: `syn-db-${week}-${i}`, activity_type: "running", activity_date: day(offset) + "T05:00:00.000Z", duration_minutes: i === 3 ? 100 : 50,
    distance_km: i === 3 ? 16 : 8.3, source: "screenshot", source_key: null, validation_status: "user_confirmed", metadata: {} });
}

function world({ mode = "pilot", grant = true, optIn = true } = {}) {
  const db = createScientificDb({ userId: USER, now: () => NOW });
  db.activities = buildActivityTimeline(rows.map((r) => activityFromDatabaseRow(r)), []);
  if (mode === "pilot") db.setMode("pilot");
  if (grant) db.setGrant(USER, true);
  if (grant && optIn) db.setOptIn(true);
  return db;
}

function client(role, db, log, overrides) {
  return {
    role,
    from(table) {
      log.push({ role, op: "from", table });
      const result = () => {
        if (overrides["from:" + table]) return overrides["from:" + table];
        if (table === "peki_coach_state") return { data: db.state ? { state: structuredClone(db.state) } : null, error: null };
        if (table === "peki_activity_links") return { data: db.links.map((l) => ({ workout_id: l.workout_id })), error: null };
        return { data: null, error: { code: "42501", message: "permission denied" } };
      };
      const builder = {
        select(columns) { log.push({ role, op: "select", table, columns }); return builder; },
        eq(column, value) { log.push({ role, op: "eq", table, column, value }); return builder; },
        maybeSingle: () => Promise.resolve(result()),
        then: (resolve, reject) => Promise.resolve(result()).then(resolve, reject),
      };
      return builder;
    },
    rpc(name, args) {
      log.push({ role, op: "rpc", name, args });
      if (overrides["rpc:" + name]) return Promise.resolve(overrides["rpc:" + name]);
      const deny = { data: null, error: { code: "42501", message: "permission denied for function " + name } };
      if (name === "peki_scientific_status") {
        if (role !== "user") return Promise.resolve(deny);
        const a = db.accessOf();
        return Promise.resolve({ data: { mode: a.mode, granted: a.granted, opted_in: a.optedIn }, error: null });
      }
      if (name === "peki_read_activity_basis") {
        if (role !== "user" || args.p_user_id !== USER) return Promise.resolve(deny);
        return Promise.resolve({ data: { since: args.p_since, fingerprint: db.fingerprint(), activities: rows, imports: [] }, error: null });
      }
      if (name === "peki_health_status") return Promise.resolve(role === "user" ? { data: db.healthStatus(), error: null } : deny);
      if (name === "peki_health_record") return Promise.resolve(role === "service_role" && args.p_user_id === USER ? { data: db.recordHealth(args.p_kinds), error: null } : deny);
      if (name === "peki_health_confirm") {
        if (role !== "service_role" || args.p_user_id !== USER) return Promise.resolve(deny);
        const r = db.confirmHealth(args.p_kind, args.p_reported_at);
        return Promise.resolve(r.ok ? { data: r.health, error: null } : { data: null, error: { code: r.code === "not_found" ? "MP404" : "MP409", message: r.code } });
      }
      if (name === "peki_scientific_store_preview") {
        if (role !== "service_role") return Promise.resolve(deny);
        if (db.stopOpen()) return Promise.resolve({ data: null, error: { code: "MP409", message: "medical_stop" } });
        return Promise.resolve({ data: db.storePreview({ requestId: args.p_request_id, kind: args.p_kind, expectedState: args.p_expected_state, nextState: args.p_next_state,
          basisSince: args.p_basis_since, basisFingerprint: args.p_basis_fingerprint, engineVersion: args.p_engine_version, previewDay: args.p_preview_day, expiresAt: args.p_expires_at }), error: null });
      }
      if (name === "peki_scientific_commit") {
        if (role !== "service_role") return Promise.resolve(deny);
        const r = db.commit(args.p_request_id, args.p_engine_version);
        return Promise.resolve(r.ok ? { data: { state: r.state, replayed: r.replayed }, error: null } : { data: null, error: { code: "MP409", message: r.code } });
      }
      return Promise.resolve(deny);
    },
    auth: { getUser: (token) => Promise.resolve(token === "valid-token" ? { data: { user: { id: USER } }, error: null } : { data: { user: null }, error: { message: "bad jwt" } }) },
  };
}

async function call(db, body, { token = "valid-token", method = "POST", origin = "http://localhost:5173", env = {}, overrides = {}, raw } = {}) {
  const log = [];
  const clients = [];
  let n = 0;
  const deps = {
    env: (key) => ({ SUPABASE_URL: "https://example.invalid", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service", ...env })[key],
    createClient: (_url, key, options) => {
      const role = key === "service" ? "service_role" : "user";
      if (role === "user") assert.equal(options.global.headers.Authorization, "Bearer " + token);
      const c = client(role, db, log, overrides);
      clients.push(c);
      return c;
    },
    now: () => new Date(NOW),
    newPlanId: () => `cccccccc-dddd-4eee-8fff-${String(++n).padStart(12, "0")}`,
  };
  const headers = { Origin: origin, "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const response = await handlePekiScientificRequest(new Request("https://example.invalid/peki-scientific", {
    method, headers, body: method === "POST" ? raw ?? JSON.stringify(body) : undefined,
  }), deps);
  const json = response.status === 204 ? null : await response.json();
  return { status: response.status, json, log, clients };
}
const hmProfile = () => JSON.parse(JSON.stringify({ ...profile({ goal: "hm", experience: "experienced" }), footballMatchDays: undefined, readiness: undefined }));

test("authentication, origin, method and payload limits are checked before any data access", async () => {
  const db = world();
  const missing = await call(db, { action: "status" }, { token: "" });
  assert.equal(missing.status, 401);
  assert.equal(missing.clients.length, 0);
  const forged = await call(db, { action: "status" }, { token: "forged" });
  assert.equal(forged.status, 401);
  assert.equal(forged.log.filter((e) => e.op === "from" || e.op === "rpc").length, 0);
  assert.equal((await call(db, { action: "status" }, { origin: "https://evil.example" })).status, 403);
  assert.equal((await call(db, null, { method: "GET" })).status, 405);
  assert.equal((await call(db, null, { raw: "{" })).status, 400);
  assert.equal((await call(db, null, { raw: JSON.stringify({ action: "status", pad: "x".repeat(40_000) }) })).status, 413);
  assert.equal((await call(db, { action: "status" }, { env: { SUPABASE_SERVICE_ROLE_KEY: undefined } })).status, 503);
});

test("status reads only through the caller's JWT and never creates a service-role client", async () => {
  const db = world({ mode: "off", grant: false });
  const r = await call(db, { action: "status" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.access, { mode: "off", granted: false, optedIn: false });
  assert.equal(r.json.active, false);
  assert.deepEqual(r.clients.map((c) => c.role), ["user"]);
});

test("preview: reads via JWT, the only write is the service-role preview RPC; confirm commits atomically", async () => {
  const db = world();
  const requestId = "req-handler-0001";
  const p = await call(db, { action: "preview", kind: "create", requestId, clientEngine: V, profile: hmProfile() });
  assert.equal(p.status, 200, JSON.stringify(p.json));
  assert.equal(p.json.status, "preview");
  assert.deepEqual(p.log.filter((e) => e.role === "service_role").map((e) => e.name ?? e.table), ["peki_scientific_store_preview"]);
  assert.ok(p.log.filter((e) => e.role === "service_role").every((e) => e.op === "rpc" && e.args.p_user_id === USER), "service role: user id from auth.getUser only");
  assert.equal(db.state, null, "preview writes no plan");
  const c = await call(db, { action: "confirm", requestId, clientEngine: V });
  assert.equal(c.status, 200);
  assert.equal(c.json.replayed, false);
  assert.equal(db.state.plan.engineVersion, V);
  assert.deepEqual(c.log.filter((e) => e.role === "service_role").map((e) => e.name), ["peki_scientific_commit"]);
  assert.equal(c.log.filter((e) => e.role === "service_role" && e.op === "from").length, 0, "the service role reads no table");
  const again = await call(db, { action: "confirm", requestId, clientEngine: V });
  assert.equal(again.json.replayed, true);
});

test("inactive accounts, forged bodies and version mismatches never reach a write", async () => {
  for (const [db, body, status] of [
    [world({ mode: "off" }), { action: "preview", kind: "create", requestId: "req-handler-0002", clientEngine: V, profile: hmProfile() }, 403],
    [world({ optIn: false }), { action: "preview", kind: "create", requestId: "req-handler-0003", clientEngine: V, profile: hmProfile() }, 403],
    [world(), { action: "preview", kind: "create", requestId: "req-handler-0004", clientEngine: "1.1.0", profile: hmProfile() }, 409],
    [world(), { action: "preview", kind: "create", requestId: "req-handler-0005", clientEngine: V, profile: hmProfile(), plan: { weeks: [] } }, 400],
    [world(), { action: "preview", kind: "create", requestId: "req-handler-0006", clientEngine: V, profile: { ...hmProfile(), currentWeeklyKm: 500 } }, 400],
    [world(), { action: "preview", kind: "create", requestId: "req-handler-0007", clientEngine: V, profile: { ...hmProfile(), eventDate: null } }, 400],
  ]) {
    const r = await call(db, body);
    assert.equal(r.status, status, JSON.stringify(r.json));
    assert.equal(r.log.filter((e) => e.role === "service_role").length, 0);
    assert.equal(db.previews.size, 0);
  }
});

test("read failures are errors (503), never 'not enabled' or 'no plan'", async () => {
  const denied = { data: null, error: { code: "42501", message: "permission denied" } };
  const body = { action: "preview", kind: "upgrade", requestId: "req-handler-0010", clientEngine: V };
  assert.deepEqual((await call(world(), { action: "status" }, { overrides: { "rpc:peki_scientific_status": denied } })).json, { error: "access_read_failed" });
  assert.equal((await call(world(), body, { overrides: { "from:peki_coach_state": denied } })).json.error, "plan_read_failed");
  const db = world();
  db.state = { schemaVersion: 1, plan: { profile: {}, weeks: [], adjustments: [], engineVersion: "1.1.0" }, history: [] };
  assert.equal((await call(db, body, { overrides: { "rpc:peki_read_activity_basis": denied } })).json.error, "activity_read_failed");
  assert.equal((await call(db, body, { overrides: { "from:peki_activity_links": denied } })).json.error, "link_read_failed");
});

test("commit errors map only documented codes; anything else is a generic failure", () => {
  assert.equal(commitErrorCode({ code: "MP409", message: "stale_state" }), "stale_state");
  assert.equal(commitErrorCode({ code: "MP403", message: "not_enabled" }), "not_enabled");
  assert.equal(commitErrorCode({ code: "MP409", message: "something else" }), "failed");
  assert.equal(commitErrorCode({ code: "40001", message: "stale_state" }), "failed");
  assert.equal(commitErrorCode(null), "failed");
});

test("peki-adaptive never evaluates a scientific 2.x plan, even with automatic adaptation switched on", async () => {
  const db = world();
  await call(db, { action: "preview", kind: "create", requestId: "req-handler-0020", clientEngine: V, profile: { ...hmProfile(), automaticAdaptationEnabled: true } });
  await call(db, { action: "confirm", requestId: "req-handler-0020", clientEngine: V });
  assert.equal(db.state.plan.profile.automaticAdaptationEnabled, true);
  const log = [];
  const response = await handlePekiAdaptiveRequest(new Request("https://example.invalid/peki-adaptive", {
    method: "POST", headers: { Origin: "http://localhost:5173", Authorization: "Bearer valid-token", "Content-Type": "application/json" },
    body: JSON.stringify({ action: "evaluate", trigger: "app_open" }),
  }), {
    env: (key) => ({ SUPABASE_URL: "https://example.invalid", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service", PEKI_AUTO_APPLY_ENABLED: "true" })[key],
    createClient: (_u, key) => {
      const c = client(key === "service" ? "service_role" : "user", db, log, { "from:peki_coach_state": { data: { state: db.state, updated_at: NOW }, error: null } });
      return c;
    },
    now: () => new Date(NOW),
  });
  const json = await response.json();
  assert.deepEqual(json, { status: "not_applicable", reason: "scientific_plan" });
  assert.equal(log.filter((e) => e.role === "service_role").length, 0, "no apply RPC");
});
