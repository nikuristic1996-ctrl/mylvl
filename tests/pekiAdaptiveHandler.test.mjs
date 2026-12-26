import test from "node:test";
import { fakeReadActivityBasis } from "./fixtures/pekiBasisFake.mjs";
import assert from "node:assert/strict";
import { handlePekiAdaptiveRequest } from "../supabase/functions/peki-adaptive/handler.ts";

// Offline tests of the Edge Function request logic with recording fake clients.
// No network, no Supabase project, no production data.
const USER = "aabbccdd-0000-4000-8000-0000000000a1";
const NOW = new Date("2026-12-07T12:00:00.000Z");
const permissionDenied = { code: "42501", message: "permission denied for table" };

function plan({ auto = true } = {}) {
  const feedback = { rpe: 5, recovery: "normal", pain: "affects_workout", savedAt: "2026-12-06T12:00:00.000Z" };
  return {
    engineVersion: "1.1", createdAt: "2026-10-01T10:00:00.000Z",
    profile: { eventName: "Race", eventDate: "2027-04-01", distanceKm: 21.0975, currentWeeklyKm: 0,
      recentLongestKm: 0, experience: "beginner", trainingDays: [1,3,5], footballDays: [], automaticAdaptationEnabled: auto },
    weeks: [
      { number: 6, startsOn: "2026-11-30", endsOn: "2026-12-06", phase: "base", plannedKm: 5, objective: "Base", workouts: [
        { id: "completed-quality", date: "2026-12-04", week: 6, kind: "quality", title: "Completed", distanceKm: 5,
          structure: "Easy", effort: "Easy", purpose: "Training", status: "completed", feedback },
      ] },
      { number: 7, startsOn: "2026-12-07", endsOn: "2026-12-13", phase: "base", plannedKm: 8, objective: "Base", workouts: [
        { id: "future-quality", date: "2026-12-09", week: 7, kind: "quality", title: "Quality", distanceKm: 8, durationMinutes: 42,
          structure: "Intervals", effort: "Hard", purpose: "Training", status: "planned" },
      ] },
    ], warnings: [], adjustments: [],
  };
}
const savedRow = (options) => ({ state: { schemaVersion: 1, plan: plan(options), history: [] }, updated_at: "2026-12-07T10:00:00.000Z" });

function fakeClient(role, tables, log) {
  return {
    role,
    from(table) {
      log.push({ role, op: "from", table });
      const filters = [];
      const result = () => tables[table] ?? { data: null, error: null };
      const builder = {
        select(columns) { log.push({ role, op: "select", table, columns }); return builder; },
        eq(column, value) { filters.push([column, value]); log.push({ role, op: "eq", table, column, value }); return builder; },
        gte() { return builder; }, order() { return builder; }, limit() { return builder; },
        maybeSingle() { return Promise.resolve(result()); },
        then(resolve, reject) { return Promise.resolve(result()).then(resolve, reject); },
      };
      return builder;
    },
    rpc(name, args) { log.push({ role, op: "rpc", name, args }); return Promise.resolve(tables["rpc:" + name] ?? (name === "peki_health_status" ? { data: null, error: { code: "PGRST202" } } : name === "peki_read_activity_basis" ? fakeReadActivityBasis(tables, args) : { data: { status: "ok" }, error: null })); },
    auth: { getUser: (token) => Promise.resolve(tables.auth ?? (token === "valid-token" ? { data: { user: { id: USER } }, error: null } : { data: { user: null }, error: { message: "bad jwt" } })) },
  };
}

async function call(body, { tables = {}, env = {}, token = "valid-token", method = "POST" } = {}) {
  const log = [];
  const clients = [];
  const deps = {
    env: (key) => ({ SUPABASE_URL: "https://example.invalid", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service", ...env })[key],
    createClient: (url, key, options) => {
      const role = key === "service" ? "service_role" : "user";
      if (role === "user") assert.equal(options.global.headers.Authorization, "Bearer " + token, "user client must carry the caller JWT");
      const client = fakeClient(role, tables, log);
      clients.push(client);
      return client;
    },
    now: () => NOW,
  };
  const headers = { Origin: "http://localhost:5173", "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const response = await handlePekiAdaptiveRequest(new Request("https://example.invalid/peki-adaptive", {
    method, headers, body: method === "POST" ? JSON.stringify(body) : undefined,
  }), deps);
  const json = response.status === 204 ? null : await response.json();
  return { status: response.status, json, log, clients };
}
const serviceReads = (log) => log.filter((entry) => entry.role === "service_role" && entry.op === "from");

test("missing or invalid authentication is rejected before any data access", async () => {
  const missing = await call({ action: "status" }, { token: "" });
  assert.equal(missing.status, 401);
  assert.equal(missing.json.error, "authentication_required");
  assert.equal(missing.clients.length, 0);
  const invalid = await call({ action: "status" }, { token: "forged-token" });
  assert.equal(invalid.status, 401);
  assert.equal(invalid.json.error, "invalid_session");
  assert.equal(invalid.log.filter((entry) => entry.op === "from").length, 0);
});

test("status with the server switch off reads the plan through the caller's JWT only", async () => {
  const result = await call({ action: "status" }, { tables: { peki_coach_state: { data: savedRow(), error: null } } });
  assert.equal(result.status, 200);
  assert.deepEqual(result.json, { enabled: false, userEnabled: true, ruleVersion: "6.11.0" }); // Running Only rule version (E-RO3)
  assert.deepEqual(serviceReads(result.log), []);
  assert.ok(result.log.some((entry) => entry.role === "user" && entry.table === "peki_coach_state" && entry.op === "eq" && entry.value === USER));
});

test("a permission error on the plan is reported as an error, never as 'not enabled' or 'no plan'", async () => {
  const status = await call({ action: "status" }, { tables: { peki_coach_state: { data: null, error: permissionDenied } } });
  assert.equal(status.status, 503);
  assert.deepEqual(status.json, { error: "plan_read_failed" });
  const evaluate = await call({ action: "evaluate", trigger: "app_open" }, {
    env: { PEKI_AUTO_APPLY_ENABLED: "true" }, tables: { peki_coach_state: { data: null, error: permissionDenied } },
  });
  assert.equal(evaluate.status, 503);
  assert.deepEqual(evaluate.json, { error: "plan_read_failed" });
});

test("a permission error on activities or Garmin imports is reported as an error", async () => {
  for (const table of ["activities", "garmin_activity_imports"]) {
    const result = await call({ action: "evaluate", trigger: "app_open" }, {
      env: { PEKI_AUTO_APPLY_ENABLED: "true" },
      tables: { peki_coach_state: { data: savedRow(), error: null }, [table]: { data: null, error: permissionDenied } },
    });
    assert.equal(result.status, 503, table);
    assert.deepEqual(result.json, { error: "activity_read_failed" }, table);
    assert.equal(result.log.filter((entry) => entry.op === "rpc" && entry.name !== "peki_health_status" && entry.name !== "peki_read_activity_basis").length, 0, table);
  }
});

test("evaluate is a no-op while the server switch is off, and a genuinely missing plan stays 'no_plan'", async () => {
  const off = await call({ action: "evaluate", trigger: "app_open" }, { tables: { peki_coach_state: { data: savedRow(), error: null } } });
  assert.deepEqual(off.json, { status: "disabled" });
  assert.equal(off.log.filter((entry) => entry.op === "from" || entry.op === "rpc").length, 0);
  const none = await call({ action: "evaluate", trigger: "app_open" }, { env: { PEKI_AUTO_APPLY_ENABLED: "true" }, tables: { peki_coach_state: { data: null, error: null } } });
  assert.deepEqual(none.json, { status: "no_plan" });
  const userOff = await call({ action: "evaluate", trigger: "app_open" }, {
    env: { PEKI_AUTO_APPLY_ENABLED: "true" }, tables: { peki_coach_state: { data: savedRow({ auto: false }), error: null } },
  });
  assert.deepEqual(userOff.json, { status: "user_disabled" });
  assert.equal(userOff.log.filter((entry) => entry.op === "rpc").length, 0);
});

test("a controlled adaptation reads via the JWT client and applies via the service-only RPC for the verified user", async () => {
  const result = await call({ action: "evaluate", trigger: "workout_feedback" }, {
    env: { PEKI_AUTO_APPLY_ENABLED: "true" },
    tables: {
      peki_coach_state: { data: savedRow(), error: null },
      activities: { data: [], error: null }, garmin_activity_imports: { data: [], error: null },
      "rpc:peki_apply_adaptation": { data: { status: "applied" }, error: null },
    },
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.json, { status: "applied" });
  assert.deepEqual(serviceReads(result.log), [], "the service role must not read tables");
  const reads = result.log.filter((entry) => entry.op === "rpc" && entry.name === "peki_read_activity_basis");
  assert.equal(reads.length, 2, "first read and re-read before apply");
  for (const read of reads) { assert.equal(read.role, "user"); assert.equal(read.args.p_user_id, USER); }
  const rpcs = result.log.filter((entry) => entry.op === "rpc" && entry.name !== "peki_health_status" && entry.name !== "peki_read_activity_basis");
  assert.equal(rpcs.length, 1);
  assert.equal(rpcs[0].role, "service_role");
  assert.equal(rpcs[0].name, "peki_apply_adaptation");
  assert.equal(rpcs[0].args.p_user_id, USER);
  assert.equal(rpcs[0].args.p_event.targetWorkoutId, "future-quality");
  const userTables = new Set(result.log.filter((entry) => entry.role === "user" && entry.op === "from").map((entry) => entry.table));
  assert.deepEqual([...userTables].sort(), ["peki_coach_state"]);
  for (const entry of result.log.filter((item) => item.role === "user" && item.op === "eq")) assert.equal(entry.value, USER);
});

test("a failed apply RPC is reported and nothing else is written", async () => {
  const result = await call({ action: "evaluate", trigger: "workout_feedback" }, {
    env: { PEKI_AUTO_APPLY_ENABLED: "true" },
    tables: {
      peki_coach_state: { data: savedRow(), error: null },
      activities: { data: [], error: null }, garmin_activity_imports: { data: [], error: null },
      "rpc:peki_apply_adaptation": { data: null, error: { code: "40001" } },
    },
  });
  assert.equal(result.status, 409);
  assert.deepEqual(result.json, { error: "apply_failed" });
});

test("revert uses the verified user id and the service-only RPC; foreign ids in the body are rejected", async () => {
  const eventId = "11111111-2222-4333-8444-555555555555";
  const ok = await call({ action: "revert", eventId }, { tables: { "rpc:peki_revert_adaptation": { data: { status: "reverted" }, error: null } } });
  assert.equal(ok.status, 200);
  const rpc = ok.log.find((entry) => entry.op === "rpc" && entry.name !== "peki_health_status");
  assert.deepEqual(rpc.args, { p_user_id: USER, p_event_id: eventId });
  assert.equal(rpc.role, "service_role");
  const failed = await call({ action: "revert", eventId }, { tables: { "rpc:peki_revert_adaptation": { data: null, error: { code: "42501" } } } });
  assert.equal(failed.status, 409);
  const spoof = await call({ action: "revert", eventId, userId: "aabbccdd-0000-4000-8000-0000000000b2" });
  assert.equal(spoof.status, 400);
  assert.equal(spoof.log.filter((entry) => entry.op === "rpc" && entry.name !== "peki_health_status").length, 0);
});

test("9.5d.5: a legacy undo is not applicable to a scientific 2.x plan and never reaches the service-role RPC", async () => {
  const eventId = "11111111-2222-4333-8444-555555555555";
  const scientific = savedRow();
  scientific.state.plan = { ...scientific.state.plan, engineVersion: "2.0.0", scientific: { policy: "pilot" } };
  const result = await call({ action: "revert", eventId }, { tables: {
    peki_coach_state: { data: scientific, error: null },
    "rpc:peki_revert_adaptation": { data: { status: "reverted", state: scientific.state }, error: null },
  } });
  assert.equal(result.status, 200);
  assert.deepEqual(result.json, { status: "not_applicable", reason: "scientific_plan" });
  assert.equal(result.log.filter((entry) => entry.op === "rpc").length, 0, "no revert RPC");
  assert.equal(result.log.filter((entry) => entry.role === "service_role").length, 0, "no service-role client used");
  // A plan read error fails closed (no RPC), a legacy plan still reaches the RPC.
  const readError = await call({ action: "revert", eventId }, { tables: { peki_coach_state: { data: null, error: { code: "42501" } } } });
  assert.equal(readError.status, 503);
  assert.equal(readError.log.filter((entry) => entry.op === "rpc").length, 0);
  const legacy = await call({ action: "revert", eventId }, { tables: { peki_coach_state: { data: savedRow(), error: null },
    "rpc:peki_revert_adaptation": { data: { status: "reverted" }, error: null } } });
  assert.deepEqual(legacy.json, { status: "reverted" });
});

const healthRow = (...kinds) => ({ data: { open: kinds.map((kind) => ({ kind, reportedAt: "2026-12-07T08:00:00.000Z" })), closed: {} }, error: null });
const adaptable = (extra = {}) => ({ peki_coach_state: { data: savedRow(), error: null }, activities: { data: [], error: null }, garmin_activity_imports: { data: [], error: null },
  "rpc:peki_apply_adaptation": { data: { status: "applied" }, error: null }, "rpc:peki_revert_adaptation": { data: { status: "reverted" }, error: null }, ...extra });
const EVENT = "11111111-2222-4333-8444-555555555555";
const actions = [{ action: "evaluate", trigger: "workout_feedback" }, { action: "preview" }, { action: "revert", eventId: EVENT }];
const on = { PEKI_AUTO_APPLY_ENABLED: "true" };

test("health: any open entry stops evaluate, preview and revert before training data is read or a service client exists", async () => {
  for (const kind of ["warning_signs", "medical_advice", "illness", "pain"]) for (const body of actions) {
    const r = await call(body, { env: on, tables: adaptable({ "rpc:peki_health_status": healthRow(kind) }) });
    assert.deepEqual([r.status, r.json], [200, { status: "health_stop" }], kind + body.action);
    assert.ok(r.clients.every((c) => c.role === "user"), "no service client");
    assert.deepEqual(r.log.filter((e) => e.op === "rpc").map((e) => [e.role, e.name]), [["user", "peki_health_status"]]);
  }
});

test("health: an unreadable or malformed status changes nothing (fail-closed), never reported as 'no change'", async () => {
  for (const answer of [{ data: null, error: { code: "XX000" } }, { data: null, error: permissionDenied }, { data: null, error: null }, { data: { open: "x", closed: {} }, error: null }]) for (const body of actions) {
    const r = await call(body, { env: on, tables: adaptable({ "rpc:peki_health_status": answer }) });
    assert.deepEqual([r.status, r.json], [503, { error: "health_read_failed" }], body.action);
    assert.ok(r.clients.every((c) => c.role === "user"));
  }
});

test("health: without an open entry, or without the health function in the database, the legacy path is unchanged", async () => {
  const applied = async (answer) => {
    const r = await call(actions[0], { env: on, tables: adaptable(answer ? { "rpc:peki_health_status": answer } : {}) });
    assert.deepEqual(r.json, { status: "applied" });
    return r.log.find((e) => e.name === "peki_apply_adaptation").args;
  };
  const closed = { data: { open: [], closed: { warning_signs: "2026-12-06T08:00:00.000Z" } }, error: null };
  const before = await applied(null);
  assert.deepEqual(await applied(healthRow()), before);
  assert.deepEqual(await applied(closed), before);
  assert.deepEqual((await call(actions[2], { env: on, tables: adaptable({ "rpc:peki_health_status": healthRow() }) })).json, { status: "reverted" });
});

test("health: a report that arrives after the check is refused by the database and shown as a stop; a manipulated request has no override", async () => {
  const refused = { data: null, error: { code: "MP409", message: "medical_stop" } };
  const tables = adaptable({ "rpc:peki_health_status": healthRow(), "rpc:peki_apply_adaptation": refused, "rpc:peki_revert_adaptation": refused });
  assert.deepEqual((await call(actions[0], { env: on, tables })).json, { status: "health_stop" });
  assert.deepEqual((await call(actions[2], { env: on, tables })).json, { status: "health_stop" });
  for (const extra of [{ health: { open: [] } }, { guard: null }, { force: true }]) {
    assert.equal((await call({ ...actions[0], ...extra }, { env: on, tables: adaptable({ "rpc:peki_health_status": healthRow("warning_signs") }) })).status, 400);
  }
});
