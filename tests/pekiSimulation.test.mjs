import test from "node:test";
import { fakeReadActivityBasis } from "./fixtures/pekiBasisFake.mjs";
import assert from "node:assert/strict";
import { simulatePekiAdaptation } from "../shared/domain/peki/pekiSimulation.ts";
import { analyzePekiTraining } from "../shared/domain/peki/pekiAnalysis.ts";
import { recommendPekiPaces } from "../shared/domain/peki/pekiPace.ts";
import { previewPekiAdaptations, preparePekiAppliedState } from "../shared/domain/peki/pekiAdaptation.ts";
import { handlePekiAdaptiveRequest } from "../supabase/functions/peki-adaptive/handler.ts";

// Phase 6.14: read-only server simulation. Offline, synthetic data, recording fake clients.
const NOW = "2026-12-09T12:00:00.000Z";
const USER = "aabbccdd-0000-4000-8000-0000000000a1";
const OTHER = "aabbccdd-0000-4000-8000-0000000000b2";
const run = (id, day, km = 7, paceMin = 6.2) => ({ id, type: "Running", date: day + "T07:00:00Z", distance: km, duration: km * paceMin, xp: 0, source: "manual", validationStatus: "user_confirmed" });
const day = (n) => new Date(Date.parse("2026-12-09T00:00:00Z") - n * 86_400_000).toISOString().slice(0, 10);
/** Three runs per completed week across all eight weeks of the window. */
function history(extra = []) {
  const runs = [];
  for (let week = 0; week < 8; week++) for (const offset of [0, 2, 4]) runs.push(run(`h${week}-${offset}`, day(3 + week * 7 + offset)));
  return [...runs, ...extra];
}
const w = (id, date, kind = "easy", extra = {}) => ({ id, date, week: 1, kind, title: "Workout " + id, distanceKm: kind === "long" ? 14 : 8,
  structure: "", effort: "Conversational effort", purpose: "", status: "planned", ...extra });
function state(current = [w("q-next", "2026-12-11", "quality")], previous = [], extra = {}) {
  return { schemaVersion: 1, history: [], plan: {
    engineVersion: "1.1.0", createdAt: "2026-10-01T10:00:00.000Z",
    profile: { eventName: "Spring", eventDate: "2027-04-18", distanceKm: 42.195, currentWeeklyKm: 22, recentLongestKm: 14,
      experience: "experienced", trainingDays: [0, 1, 3, 4, 5, 6], footballDays: [], automaticAdaptationEnabled: false, ...extra },
    weeks: [
      { number: 5, startsOn: "2026-11-16", endsOn: "2026-11-29", phase: "build", plannedKm: 30, objective: "", workouts: previous },
      { number: 6, startsOn: "2026-11-30", endsOn: "2026-12-06", phase: "build", plannedKm: 30, objective: "", workouts: [] },
      { number: 7, startsOn: "2026-12-07", endsOn: "2026-12-13", phase: "build", plannedKm: 30, objective: "", workouts: current },
    ], warnings: [], adjustments: [] } };
}
const feedback = (rpe, recovery, pain, date) => ({ rpe, recovery, pain, savedAt: date + "T12:00:00Z" });
const clone = (value) => JSON.parse(JSON.stringify(value));

test("normal progression: two manageable linked long runs give one small, server-acceptable long-run step", () => {
  const previous = [
    w("long-a", "2026-11-21", "long", { status: "completed", linkedActivityId: "run-long-a", distanceKm: 12, feedback: feedback(5, "normal", "none", "2026-11-21") }),
    w("long-b", "2026-11-28", "long", { status: "completed", linkedActivityId: "run-long-b", distanceKm: 13, feedback: feedback(6, "fresh", "none", "2026-11-28") }),
  ];
  const input = state([w("long-next", "2026-12-12", "long")], previous);
  const activities = history([run("run-long-a", "2026-11-21", 12, 6.5), run("run-long-b", "2026-11-28", 13, 6.5)]);
  const before = clone(input);
  const result = simulatePekiAdaptation(input, activities, NOW, { enabled: false });
  assert.deepEqual(input, before, "the saved state is not mutated");
  assert.equal(result.readOnly, true);
  assert.equal(result.applied, false);
  assert.equal(result.outcome, "proposals");
  assert.equal(result.proposals[0].action, "progress_long_run");
  assert.equal(result.proposals[0].before.distanceKm, 14);
  assert.equal(result.proposals[0].after.distanceKm, 14.4);
  assert.equal(result.proposals[0].localGuardCheck, "passed");
  assert.deepEqual(result.blockers, ["server_release_off", "personal_setting_off"]);
  assert.ok(result.safetyLimits.includes("completed_sessions_unchanged"));
});

test("missed session: a crowded easy session may move; missed distance is never added", () => {
  const input = state([
    w("missed", "2026-12-07", "quality", { status: "missed" }),
    w("easy", "2026-12-10", "easy"), w("hard", "2026-12-11", "quality"),
  ]);
  const result = simulatePekiAdaptation(input, history(), NOW, { enabled: true });
  const move = result.proposals.find((item) => item.action === "redistribute_remaining");
  assert.ok(move, JSON.stringify(result.proposals.map((item) => item.action)));
  assert.equal(move.after.distanceKm, move.before.distanceKm);
  assert.notEqual(move.after.date, move.before.date);
});

test("overload and strong fatigue reduce the next hard session by at most 15 %", () => {
  for (const [first, second] of [[feedback(9, "tired", "none", day(9)), feedback(8, "normal", "none", day(5))],
    [feedback(5, "very_tired", "none", day(9)), feedback(5, "very_tired", "none", day(20))]]) {
    const input = state([w("q-next", "2026-12-11", "quality")], [
      w("done-1", "2026-11-29", "quality", { status: "completed", feedback: first }),
      w("done-2", "2026-11-27", "quality", { status: "completed", feedback: second }),
    ]);
    const result = simulatePekiAdaptation(input, history(), NOW, { enabled: true });
    assert.equal(result.proposals[0]?.action, "reduce_effort", JSON.stringify(result.reasonKey));
    assert.equal(result.proposals[0].after.distanceKm, 6.8);
    assert.equal(result.proposals[0].localGuardCheck, "passed");
  }
});

test("pain takes priority and leads to rest without diagnosis", () => {
  const input = state([w("q-next", "2026-12-11", "quality")], [
    w("painful", "2026-11-28", "easy", { status: "completed", feedback: feedback(4, "normal", "affects_workout", day(2)) }),
  ]);
  const result = simulatePekiAdaptation(input, history(), NOW, { enabled: true });
  assert.equal(result.proposals[0].action, "rest_for_pain");
  assert.equal(result.proposals[0].after.distanceKm, 0);
  assert.equal(result.proposals[0].localGuardCheck, "passed");
});

test("insufficient or contradictory data blocks progression and names the prerequisites", () => {
  const thin = simulatePekiAdaptation(state([w("long-next", "2026-12-12", "long")]), [run("a", day(4)), run("b", day(6))], NOW, { enabled: true });
  assert.equal(thin.outcome, "insufficient_data");
  assert.ok(thin.blockers.includes("too_few_runs"));
  assert.equal(thin.proposals.length, 0);
  // An unconfirmed Garmin duplicate of a recorded run blocks automatic progression.
  const duplicate = { id: "garmin-import:dup", type: "Running", date: day(3) + "T06:00:00Z", distance: 7, duration: 43, xp: 0, source: "provider", validationStatus: "unverified",
    providerDetails: { timerDurationSeconds: 2580, elapsedDurationSeconds: null, movingDurationSeconds: null, paceSecondsPerKm: null, averageHeartRateBpm: null, maximumHeartRateBpm: null,
      caloriesKcal: null, elevationGainMeters: null, averageCadenceStepsPerMinute: null, dataQuality: "complete", awardStatus: "duplicate_review", awardReason: null, possibleDuplicateCount: 1 } };
  const previous = [
    w("long-a", "2026-11-21", "long", { status: "completed", linkedActivityId: "run-long-a", distanceKm: 12, feedback: feedback(5, "normal", "none", "2026-11-21") }),
    w("long-b", "2026-11-28", "long", { status: "completed", linkedActivityId: "run-long-b", distanceKm: 13, feedback: feedback(6, "fresh", "none", "2026-11-28") }),
  ];
  const contradictory = simulatePekiAdaptation(state([w("long-next", "2026-12-12", "long")], previous),
    history([run("run-long-a", "2026-11-21", 12, 6.5), run("run-long-b", "2026-11-28", 13, 6.5), duplicate]), NOW, { enabled: true });
  assert.ok(contradictory.blockers.includes("unresolved_duplicates"));
  assert.equal(contradictory.dataBasis.exclusionCounts.unresolved_duplicate, 1);
  assert.ok(!contradictory.proposals.some((item) => item.action === "progress_long_run"));
});

test("concurrent plan changes, completed sessions and repeated application are rejected by the apply guard", () => {
  const input = state([w("q-next", "2026-12-11", "quality")], [
    w("painful", "2026-11-28", "easy", { status: "completed", feedback: feedback(4, "normal", "mild", day(2)) }),
  ], { automaticAdaptationEnabled: true });
  const activities = history();
  const analysis = analyzePekiTraining(activities, input.plan, NOW);
  const paces = recommendPekiPaces(input.plan.profile, activities, input.plan, NOW);
  const proposal = previewPekiAdaptations(activities, analysis, paces, input.plan, NOW).proposals[0];
  assert.equal(proposal.action, "hold_for_pain");
  const applied = preparePekiAppliedState(input, proposal, NOW);
  assert.ok(applied);
  // Idempotent: the same proposal cannot be applied twice.
  assert.equal(preparePekiAppliedState(applied, proposal, NOW), null);
  // Concurrent edit: the target changed after the preview → refused.
  const edited = clone(input); edited.plan.weeks[2].workouts[0].distanceKm = 9;
  assert.equal(preparePekiAppliedState(edited, proposal, NOW), null);
  // Completed in the meantime → refused; completed sessions are never targeted.
  const completed = clone(input); completed.plan.weeks[2].workouts[0].status = "completed";
  assert.equal(preparePekiAppliedState(completed, proposal, NOW), null);
  const sim = simulatePekiAdaptation(completed, activities, NOW, { enabled: true });
  assert.ok(!sim.proposals.some((item) => item.targetWorkoutId === "q-next"));
  // The applied state keeps an undo-compatible adjustment entry with before/after.
  assert.equal(applied.plan.adjustments.at(-1).id, proposal.idempotencyKey);
  assert.deepEqual(JSON.parse(applied.plan.adjustments.at(-1).change).before, proposal.before);
});

test("the simulation is deterministic and duplicates in the input do not change the result", () => {
  const input = state();
  const activities = history();
  const a = simulatePekiAdaptation(input, activities, NOW, { enabled: false });
  const b = simulatePekiAdaptation(input, [...activities, ...activities.slice(0, 3)], NOW, { enabled: false });
  assert.deepEqual(simulatePekiAdaptation(input, activities, NOW, { enabled: false }), a);
  assert.equal(b.dataBasis.trustedRunCount, a.dataBasis.trustedRunCount);
  assert.ok(b.blockers.includes("repeated_entries"));
});

/* ---------- Edge Function `preview`: authentication, isolation, no writes ---------- */
function recorder(tables, log, role) {
  return {
    from(table) {
      log.push({ role, op: "from", table });
      const builder = {};
      for (const op of ["insert", "update", "upsert", "delete"]) builder[op] = () => { log.push({ role, op, table }); return builder; };
      builder.select = (columns) => { log.push({ role, op: "select", table, columns }); return builder; };
      builder.eq = (column, value) => { log.push({ role, op: "eq", table, column, value }); return builder; };
      builder.gte = () => builder; builder.order = () => builder; builder.limit = () => builder;
      builder.maybeSingle = () => Promise.resolve(tables[table] ?? { data: null, error: null });
      builder.then = (resolve, reject) => Promise.resolve(tables[table] ?? { data: [], error: null }).then(resolve, reject);
      return builder;
    },
    rpc(name, args) { log.push({ role, op: "rpc", name, args }); return Promise.resolve(name === "peki_health_status" ? { data: null, error: { code: "PGRST202" } } : name === "peki_read_activity_basis" ? fakeReadActivityBasis(tables, args) : { data: { status: "applied" }, error: null }); },
    auth: { getUser: (token) => Promise.resolve(token === "token-a" ? { data: { user: { id: USER } }, error: null }
      : token === "token-b" ? { data: { user: { id: OTHER } }, error: null } : { data: { user: null }, error: { message: "invalid" } }) },
  };
}
async function preview(body, { token = "token-a", tables = {}, env = {} } = {}) {
  const log = [], roles = [];
  const headers = { Origin: "http://localhost:5173", "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const response = await handlePekiAdaptiveRequest(new Request("https://example.invalid/peki-adaptive", { method: "POST", headers, body: JSON.stringify(body) }), {
    env: (key) => ({ SUPABASE_URL: "https://example.invalid", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service", ...env })[key],
    createClient: (_url, key) => { const role = key === "service" ? "service_role" : "user"; roles.push(role); return recorder(tables, log, role); },
    now: () => new Date(NOW),
  });
  return { status: response.status, json: await response.json(), log, roles };
}
const savedTables = (s = state()) => ({
  peki_coach_state: { data: { state: s, updated_at: "2026-12-09T10:00:00.000Z" }, error: null },
  activities: { data: [], error: null }, garmin_activity_imports: { data: [], error: null },
});
// The read-only basis RPC (SECURITY INVOKER, STABLE) is a read, not a write.
const writes = (log) => log.filter((entry) => ["insert", "update", "upsert", "delete"].includes(entry.op) ||
  (entry.op === "rpc" && entry.name !== "peki_health_status" && entry.name !== "peki_read_activity_basis"));

test("preview requires authentication and creates no client without a valid session", async () => {
  const missing = await preview({ action: "preview" }, { token: "" });
  assert.equal(missing.status, 401);
  assert.deepEqual(missing.roles, []);
  const invalid = await preview({ action: "preview" }, { token: "forged" });
  assert.equal(invalid.status, 401);
  assert.equal(invalid.log.filter((entry) => entry.op === "from").length, 0);
});

test("preview works while automation is off, reads only the caller's rows and never writes", async () => {
  for (const env of [{}, { PEKI_AUTO_APPLY_ENABLED: "true" }]) {
    const result = await preview({ action: "preview" }, { tables: savedTables(), env });
    assert.equal(result.status, 200);
    assert.equal(result.json.status, "simulated");
    assert.equal(result.json.readOnly, true);
    assert.equal(result.json.enabled, env.PEKI_AUTO_APPLY_ENABLED === "true");
    assert.equal(result.json.userEnabled, false);
    assert.deepEqual(result.roles, ["user"], "no service-role client is created for preview");
    assert.deepEqual(writes(result.log), [], "no RPC, insert, update, upsert or delete");
    const eqs = result.log.filter((entry) => entry.op === "eq");
    assert.ok(eqs.length >= 1);
    for (const entry of eqs) assert.deepEqual([entry.column, entry.value], ["user_id", USER]);
    assert.deepEqual([...new Set(result.log.filter((entry) => entry.op === "from").map((entry) => entry.table))].sort(), ["peki_coach_state"]);
    const reads = result.log.filter((entry) => entry.op === "rpc" && entry.name !== "peki_health_status");
    assert.equal(reads.length, 1);
    assert.deepEqual([reads[0].role, reads[0].name, reads[0].args.p_user_id], ["user", "peki_read_activity_basis", USER]);
  }
});

test("preview identity comes only from the JWT; body ids and extra keys are rejected", async () => {
  const other = await preview({ action: "preview" }, { token: "token-b", tables: savedTables() });
  assert.ok(other.log.filter((entry) => entry.op === "eq").every((entry) => entry.value === OTHER));
  assert.ok(other.log.filter((entry) => entry.op === "rpc" && entry.name !== "peki_health_status").every((entry) => entry.args.p_user_id === OTHER));
  for (const body of [{ action: "preview", userId: USER }, { action: "preview", trigger: "app_open" }, { action: "preview", eventId: "11111111-2222-4333-8444-555555555555" }]) {
    const result = await preview(body, { tables: savedTables() });
    assert.equal(result.status, 400, JSON.stringify(body));
    assert.equal(result.log.filter((entry) => entry.op === "from").length, 0);
  }
});

test("preview reports read errors and missing plans honestly", async () => {
  const denied = await preview({ action: "preview" }, { tables: { peki_coach_state: { data: null, error: { code: "42501" } } } });
  assert.equal(denied.status, 503);
  assert.deepEqual(denied.json, { error: "plan_read_failed" });
  const activityDenied = await preview({ action: "preview" }, { tables: { ...savedTables(), activities: { data: null, error: { code: "42501" } } } });
  assert.equal(activityDenied.status, 503);
  const none = await preview({ action: "preview" }, { tables: { peki_coach_state: { data: null, error: null } } });
  assert.equal(none.json.outcome, "no_plan");
  assert.deepEqual(writes(none.log), []);
});

test("evaluate still refuses a plan changed between its two reads (stale)", async () => {
  const first = state([w("q-next", "2026-12-11", "quality")], [
    w("painful", "2026-11-28", "easy", { status: "completed", feedback: feedback(4, "normal", "affects_workout", day(2)) }),
  ], { automaticAdaptationEnabled: true });
  const second = clone(first); second.plan.weeks[2].workouts[0].distanceKm = 10;
  let reads = 0;
  const log = [];
  const response = await handlePekiAdaptiveRequest(new Request("https://example.invalid/peki-adaptive", {
    method: "POST", headers: { Origin: "http://localhost:5173", Authorization: "Bearer token-a", "Content-Type": "application/json" },
    body: JSON.stringify({ action: "evaluate", trigger: "app_open" }),
  }), {
    env: (key) => ({ SUPABASE_URL: "https://example.invalid", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service", PEKI_AUTO_APPLY_ENABLED: "true" })[key],
    createClient: (_url, key) => {
      const client = recorder({ activities: { data: [], error: null }, garmin_activity_imports: { data: [], error: null } }, log, key === "service" ? "service_role" : "user");
      const from = client.from.bind(client);
      client.from = (table) => {
        const builder = from(table);
        if (table === "peki_coach_state") builder.maybeSingle = () => Promise.resolve({ data: { state: reads++ === 0 ? first : second, updated_at: "2026-12-09T10:00:00.000Z" }, error: null });
        return builder;
      };
      return client;
    },
    now: () => new Date(NOW),
  });
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { status: "stale" });
  assert.deepEqual(writes(log), []);
});

test("simulation UI separates in-memory simulation, local guard, live switch and database (Codex 6.14)", async () => {
  const { readFile } = await import("node:fs/promises");
  const ui = await readFile(new URL("../src/features/peki/PekiServerSimulation.tsx", import.meta.url), "utf8");
  for (const text of ["In-memory simulation: nothing was saved", "Server release (live switch)", "Your setting", "Database: no change applied",
    "Local safety check passed", "live switch, re-check and database step not run"]) assert.ok(ui.includes(text), text);
  assert.doesNotMatch(ui, /Passes the server checks|would be applied/i, "no wording that suggests an application");
  assert.match(ui, /applied !== false/, "a response claiming an application is treated as an error");
});
