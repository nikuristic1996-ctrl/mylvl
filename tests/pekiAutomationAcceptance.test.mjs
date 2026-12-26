import test from "node:test";
import { fakeBasisFingerprint, fakeReadActivityBasis } from "./fixtures/pekiBasisFake.mjs";
import assert from "node:assert/strict";
import { handlePekiAdaptiveRequest } from "../supabase/functions/peki-adaptive/handler.ts";

// Phase 6.17: technical acceptance of the automation request path (Edge handler) with
// recording fake clients. Synthetic data only; no network, no Supabase project.
// The database layer is covered by tests/fixtures/peki-automation-acceptance.sql.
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
      const result = () => { const entry = tables[table]; return (typeof entry === "function" ? entry() : entry) ?? { data: null, error: null }; };
      const builder = {
        select(columns) { log.push({ role, op: "select", table, columns }); return builder; },
        eq(column, value) { filters.push([column, value]); log.push({ role, op: "eq", table, column, value }); return builder; },
        gte() { return builder; }, order() { return builder; }, limit() { return builder; },
        maybeSingle() { return Promise.resolve(result()); },
        then(resolve, reject) { return Promise.resolve(result()).then(resolve, reject); },
      };
      return builder;
    },
    rpc(name, args) { log.push({ role, op: "rpc", name, args }); const entry = tables["rpc:" + name]; return Promise.resolve((typeof entry === "function" ? entry(args) : entry) ?? (name === "peki_health_status" ? { data: null, error: { code: "PGRST202" } } : name === "peki_read_activity_basis" ? fakeReadActivityBasis(tables, args) : { data: { status: "ok" }, error: null })); },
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

const tablesFor = (row, extra = {}) => ({
  peki_coach_state: { data: row, error: null },
  activities: { data: [], error: null }, garmin_activity_imports: { data: [], error: null },
  "rpc:peki_apply_adaptation": { data: { status: "applied" }, error: null },
  ...extra,
});
const rpcCalls = (log) => log.filter((entry) => entry.op === "rpc" && entry.name === "peki_apply_adaptation");

test("both automation switches: only server ON and personal setting ON reach the apply step", async () => {
  const cases = [
    { server: undefined, user: false, status: "disabled" },
    { server: undefined, user: true, status: "disabled" },
    { server: "false", user: true, status: "disabled" },
    { server: "true", user: false, status: "user_disabled" },
    { server: "true", user: true, status: "applied" },
  ];
  for (const item of cases) {
    const env = item.server === undefined ? {} : { PEKI_AUTO_APPLY_ENABLED: item.server };
    const result = await call({ action: "evaluate", trigger: "workout_feedback" }, { env, tables: tablesFor(savedRow({ auto: item.user })) });
    assert.equal(result.json.status, item.status, JSON.stringify(item));
    assert.equal(rpcCalls(result.log).length, item.status === "applied" ? 1 : 0, "no write unless both switches are on");
  }
});

test("pain in confirmed feedback takes precedence and only the future planned workout is targeted", async () => {
  const result = await call({ action: "evaluate", trigger: "workout_feedback" }, { env: { PEKI_AUTO_APPLY_ENABLED: "true" }, tables: tablesFor(savedRow()) });
  const [apply] = rpcCalls(result.log);
  assert.equal(apply.args.p_event.action, "rest_for_pain");
  assert.equal(apply.args.p_event.targetWorkoutId, "future-quality");
  const completed = apply.args.p_next_state.plan.weeks[0].workouts[0];
  assert.deepEqual(completed, plan().weeks[0].workouts[0], "the completed workout is untouched");
});

test("insufficient evidence: no feedback and no history means no proposal and no write", async () => {
  const row = savedRow();
  row.state.plan.weeks[0].workouts[0] = { ...row.state.plan.weeks[0].workouts[0], feedback: undefined, status: "planned", date: "2026-12-08" };
  delete row.state.plan.weeks[0].workouts[0].feedback;
  const result = await call({ action: "evaluate", trigger: "app_open" }, { env: { PEKI_AUTO_APPLY_ENABLED: "true" }, tables: tablesFor(row) });
  assert.notEqual(result.json.status, "applied");
  assert.equal(rpcCalls(result.log).length, 0);
});

test("a plan change between the first read and the re-read stops the request before any write", async () => {
  let reads = 0;
  const first = savedRow();
  const changed = savedRow();
  changed.updated_at = "2026-12-07T10:05:00.000Z";
  const result = await call({ action: "evaluate", trigger: "workout_feedback" }, {
    env: { PEKI_AUTO_APPLY_ENABLED: "true" },
    tables: tablesFor(null, { peki_coach_state: () => ({ data: reads++ === 0 ? first : changed, error: null }) }),
  });
  assert.equal(result.status, 409);
  assert.deepEqual(result.json, { status: "stale" });
  assert.equal(rpcCalls(result.log).length, 0);
});

test("activity data that changes between the two activity reads stops the request (idempotency key changes)", async () => {
  // A long run linked with manageable feedback twice → progress_long_run candidate depends on the runs.
  let reads = 0;
  const run = (id, day, km) => ({ id, activity_type: "running", activity_date: day + "T07:00:00.000Z", duration_minutes: km * 6, distance_km: km,
    source: "screenshot", source_key: "s:" + id, validation_status: "user_confirmed", metadata: {} });
  const base = [run("aaaaaaaa-0000-4000-8000-000000000001", "2026-11-20", 6), run("aaaaaaaa-0000-4000-8000-000000000002", "2026-11-27", 6),
    run("aaaaaaaa-0000-4000-8000-000000000003", "2026-12-01", 6), run("aaaaaaaa-0000-4000-8000-000000000004", "2026-12-03", 6)];
  const later = [...base, run("aaaaaaaa-0000-4000-8000-000000000005", "2026-12-06", 8)];
  const result = await call({ action: "evaluate", trigger: "activity_saved" }, {
    env: { PEKI_AUTO_APPLY_ENABLED: "true" },
    tables: tablesFor(savedRow(), { activities: () => ({ data: reads++ === 0 ? base : later, error: null }) }),
  });
  assert.equal(result.status, 409);
  assert.deepEqual(result.json, { status: "stale" });
  assert.equal(rpcCalls(result.log).length, 0);
});

test("activity basis: the analysed rows and their fingerprint come from one read through the caller's JWT and travel with the event", async () => {
  const result = await call({ action: "evaluate", trigger: "workout_feedback" }, { env: { PEKI_AUTO_APPLY_ENABLED: "true" }, tables: tablesFor(savedRow()) });
  const order = result.log.filter((entry) => entry.op === "rpc").map((entry) => entry.role + ":" + entry.name);
  assert.deepEqual(order, ["user:peki_health_status", "user:peki_read_activity_basis", "user:peki_read_activity_basis", "service_role:peki_apply_adaptation"]);
  const reread = result.log.filter((entry) => entry.op === "rpc")[2];
  assert.deepEqual(Object.keys(reread.args).sort(), ["p_since", "p_user_id"]);
  assert.equal(reread.args.p_user_id, USER);
  const [apply] = rpcCalls(result.log);
  assert.deepEqual(apply.args.p_event.activityBasis, { since: reread.args.p_since, fingerprint: fakeBasisFingerprint([], []) });
});

test("activity basis: a changed basis reported by the database is passed on as stale; a failed read stops before apply", async () => {
  const stale = await call({ action: "evaluate", trigger: "workout_feedback" }, { env: { PEKI_AUTO_APPLY_ENABLED: "true" },
    tables: tablesFor(savedRow(), { "rpc:peki_apply_adaptation": { data: { status: "stale", reason: "activity_basis_changed" }, error: null } }) });
  assert.deepEqual(stale.json, { status: "stale", reason: "activity_basis_changed" });
  const failed = await call({ action: "evaluate", trigger: "workout_feedback" }, { env: { PEKI_AUTO_APPLY_ENABLED: "true" },
    tables: tablesFor(savedRow(), { "rpc:peki_read_activity_basis": { data: null, error: { code: "54000", message: "activity basis exceeds 1000 rows per table" } } }) });
  assert.equal(failed.status, 503);
  assert.deepEqual(failed.json, { error: "activity_read_failed" }, "too many rows is an explicit error, never a silently cut history");
  assert.equal(rpcCalls(failed.log).length, 0);
});

test("ABA regression: fingerprint A, data becomes B, B is analysed, data returns to A, apply → stale", async () => {
  // A model of the database over time. Everything the analysis reads (direct table reads of the
  // previous protocol, or the one-call basis read) sees B. Everything else (the previous protocol's
  // separate fingerprint call before the read, and the apply step) sees A. The apply step accepts
  // only if the fingerprint sent with the event equals the fingerprint of the data it sees.
  // With the previous protocol (fingerprint taken separately before the read) this applied an
  // adaptation computed from B although the database held A; it must be refused.
  const run = (id, day, km) => ({ id, activity_type: "running", activity_date: day + "T07:00:00.000Z", duration_minutes: km * 6, distance_km: km,
    source: "screenshot", source_key: "s:" + id, validation_status: "user_confirmed", metadata: {} });
  const A = { activities: [run("aaaaaaaa-0000-4000-8000-0000000000a1", "2026-12-03", 6)], imports: [] };
  const B = { activities: [...A.activities, run("aaaaaaaa-0000-4000-8000-0000000000b1", "2026-12-06", 9)], imports: [] };
  const fingerprintOf = (data) => fakeBasisFingerprint(data.activities, data.imports);
  const tables = tablesFor(savedRow(), {
    activities: { data: B.activities, error: null }, garmin_activity_imports: { data: B.imports, error: null },
    "rpc:peki_read_activity_basis": (args) => ({ data: { since: args.p_since, fingerprint: fingerprintOf(B), ...B }, error: null }),
    "rpc:peki_activity_basis_fingerprint": () => ({ data: fingerprintOf(A), error: null }),
    "rpc:peki_apply_adaptation": (args) => ({ data: { status: args.p_event.activityBasis?.fingerprint === fingerprintOf(A) ? "applied" : "stale" }, error: null }),
  });
  const result = await call({ action: "evaluate", trigger: "workout_feedback" }, { env: { PEKI_AUTO_APPLY_ENABLED: "true" }, tables });
  assert.equal(rpcCalls(result.log).length, 1, "the request reaches the database step");
  assert.equal(result.json.status, "stale");
  assert.equal(rpcCalls(result.log)[0].args.p_event.activityBasis.fingerprint, fingerprintOf(B), "the fingerprint is the analysed data's");
});

test("the same trigger twice sends the same idempotency key, so the database can answer 'duplicate'", async () => {
  const a = await call({ action: "evaluate", trigger: "workout_feedback" }, { env: { PEKI_AUTO_APPLY_ENABLED: "true" }, tables: tablesFor(savedRow()) });
  const b = await call({ action: "evaluate", trigger: "workout_feedback" }, { env: { PEKI_AUTO_APPLY_ENABLED: "true" }, tables: tablesFor(savedRow()) });
  assert.equal(rpcCalls(a.log)[0].args.p_idempotency_key, rpcCalls(b.log)[0].args.p_idempotency_key);
});
