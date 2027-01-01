// Universal Sync and the health preview: synthetic records and a fake native plugin, no health data and no device.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { prepareAward } from "../shared/domain/exp/awardService.ts";
import { createGarminImportAdapter, createStoredActivityAdapter } from "../shared/domain/sync/adapters.ts";
import { mayBeSameWorkout, possibleDuplicates } from "../shared/domain/sync/crossSource.ts";
import { syncExpDecision } from "../shared/domain/sync/expRelease.ts";
import { activityLocalDay, normalizeExternalActivity, SYNC_SOURCES } from "../shared/domain/sync/externalActivity.ts";
import { normalizeHealthSample } from "../shared/domain/sync/healthMetrics.ts";
import { createMemorySink, CursorExpiredError, runSync, SYNC_LIMITS, SyncError } from "../shared/domain/sync/syncEngine.ts";
import { createHealthAdapter, workoutToRecord } from "../src/native/health/healthAdapter.ts";
import { createHealthSession } from "../src/native/health/healthSession.ts";

const NOW = Date.parse("2026-12-30T12:00:00Z");
const record = (change = {}) => ({ source: "health_connect", externalId: "w1", originApp: "app.watch", type: "Running", sourceType: "running", startedAt: "2026-12-29T07:00:00Z", endedAt: "2026-12-29T07:40:00Z",
  utcOffsetMinutes: 60, durationSeconds: 2400, distanceMeters: 8000, activeCaloriesKcal: 500, averageHeartRateBpm: 150, maximumHeartRateBpm: 170, entry: "recorded", updatedAt: "2026-12-29T08:00:00Z", ...change });
const normal = (change) => { const result = normalizeExternalActivity(record(change), NOW); assert.ok(result.ok, JSON.stringify(result)); return result.activity; };
const reason = (change) => normalizeExternalActivity(record(change), NOW).reason;
const stateStore = (state = null) => ({ state, saves: 0, async load() { return this.state; }, async save(next) { this.state = next; this.saves += 1; } });
const page = (upserts, cursor, hasMore = false, deletedExternalIds = []) => ({ upserts, deletedExternalIds, cursor, hasMore });
/** Idempotent by identity, like a real table with a unique key. */
const durableSink = () => { const rows = new Map(); return { rows, writes: 0, async apply({ upserts, deletedExternalIds }) { this.writes += 1; for (const item of upserts) rows.set(item.externalId, item); for (const id of deletedExternalIds) rows.delete(id); return { durable: true }; } }; };
const options = (change) => ({ trigger: "manual", now: () => NOW, sleep: async () => {}, ...change });

test("mapping: validated values, missing stays null, nothing is guessed", () => {
  assert.equal(normal({ distanceMeters: null, activeCaloriesKcal: undefined }).distanceMeters, null);
  assert.equal(normal({ durationSeconds: null }).durationSeconds, 2400);
  assert.equal(normal({ entry: "?" }).entry, "unknown");
  assert.equal(reason({ type: "Quidditch" }), "unknown_type");
  assert.equal(reason({ externalId: "" }), "invalid_identity");
  assert.equal(reason({ source: "elsewhere" }), "invalid_identity");
  assert.equal(reason({ startedAt: "2026-12-29T07:00:00" }), "invalid_time", "a time without zone is refused");
  assert.equal(reason({ endedAt: "2026-12-29T06:00:00Z" }), "invalid_time");
  assert.equal(reason({ endedAt: "2026-12-30T12:30:00Z", startedAt: "2026-12-30T11:00:00Z" }), "future");
  assert.equal(reason({ distanceMeters: 80_000 }), "implausible");
  assert.equal(reason({ averageHeartRateBpm: 180 }), "implausible");
  assert.equal(normalizeExternalActivity(null, NOW).reason, "invalid_shape");
});

test("mapping: native names become MYLVL types; unknown ones become Other", () => {
  const type = (kind) => workoutToRecord("apple_health", { id: "x", kind }).type;
  assert.deepEqual(["treadmill_running", "hiking", "indoor_cycling", "swimming_open_water", "calisthenics", "constructor", "rowing"].map(type), ["Running", "Walking", "Cycling", "Swimming", "Bodyweight", "Other", "Other"]);
  const names = (file, pattern) => new Set([...readFileSync(new URL(`../${file}`, import.meta.url), "utf8").matchAll(pattern)].map((match) => match[1]));
  const known = names("src/native/health/healthAdapter.ts", /(\w+): "[A-Z]\w+"/g);
  for (const name of names("android/app/src/health/java/ch/mylvl/app/HealthReader.kt", /-> "([a-z_]+)"$/gm)) if (!["manual", "recorded", "other", "unknown"].includes(name)) assert.ok(known.has(name), `Android ${name}`);
  const swift = readFileSync(new URL("../ios/App/App/HealthKitPlugin.swift", import.meta.url), "utf8").split("private static func kind")[1].split("default:")[0];
  for (const [, name] of swift.matchAll(/"([a-z_]+)"/g)) assert.ok(known.has(name), `iOS ${name}`);
});

test("health metrics: SDNN and RMSSD stay separate, implausible values are dropped", () => {
  const sample = (metric, value) => normalizeHealthSample({ metric, value, startedAt: "2026-12-29T07:00:00Z", endedAt: "2026-12-29T07:00:00Z", originApp: null });
  assert.equal(sample("hrv_sdnn", 40).metric, "hrv_sdnn");
  assert.equal(sample("hrv", 40), null);
  assert.equal(sample("body_weight", 0), null);
  assert.equal(sample("toString", 1), null);
});

test("time zones and day change", () => {
  assert.equal(activityLocalDay({ startedAt: "2026-12-29T23:30:00.000Z", utcOffsetMinutes: 60 }), "2026-12-30");
  assert.equal(activityLocalDay({ startedAt: "2026-12-29T23:30:00.000Z", utcOffsetMinutes: -300 }), "2026-12-29");
  assert.equal(activityLocalDay({ startedAt: "2026-07-01T22:30:00.000Z", utcOffsetMinutes: null }), "2026-07-02", "summer time in Zurich");
  assert.equal(normal({ startedAt: "2026-12-29T08:00:00+01:00", endedAt: "2026-12-29T08:40:00+01:00" }).startedAt, "2026-12-29T07:00:00.000Z");
});

test("cross-source duplicates are found as suggestions, separate workouts are not", () => {
  const garmin = normal({ source: "garmin", externalId: "g1", startedAt: "2026-12-29T07:03:00Z", endedAt: "2026-12-29T07:43:00Z", distanceMeters: 8100 });
  const store = normal({});
  const copy = normal({ externalId: "w2", originApp: "app.training", startedAt: "2026-12-29T07:00:30Z", endedAt: "2026-12-29T07:40:30Z" });
  const later = normal({ externalId: "w3", startedAt: "2026-12-29T18:00:00Z", endedAt: "2026-12-29T18:40:00Z" });
  const ride = normal({ externalId: "w4", type: "Cycling" });
  const found = possibleDuplicates([later, store, ride, garmin, copy]);
  assert.deepEqual([...found.keys()].sort(), ["garmin:g1", "health_connect:w1", "health_connect:w2"]);
  assert.deepEqual(found.get("garmin:g1").sort(), ["health_connect:w1", "health_connect:w2"]);
  // Around midnight in another zone: still the same instant.
  const night = normal({ externalId: "n1", startedAt: "2026-12-28T23:58:00Z", endedAt: "2026-12-29T00:38:00Z" });
  assert.equal(possibleDuplicates([night, normal({ source: "garmin", externalId: "n2", startedAt: "2026-12-29T01:02:00+01:00", endedAt: "2026-12-29T01:42:00+01:00" })]).size, 2);
  // Two intervals written by the same app are two workouts.
  assert.equal(possibleDuplicates([store, normal({ externalId: "w5", startedAt: "2026-12-29T07:10:00Z", endedAt: "2026-12-29T07:50:00Z" })]).size, 0);
});

test("EXP: no health source is released, and the server rule refuses them", () => {
  for (const source of SYNC_SOURCES) assert.deepEqual(syncExpDecision(source, 0), { eligible: false, reason: "source_not_released" });
  assert.equal(syncExpDecision("apple_health", 1, new Set(["apple_health"])).reason, "possible_duplicate");
  const allowlist = readFileSync(new URL("../supabase/functions/award-activity/index.ts", import.meta.url), "utf8");
  assert.match(allowlist, /incoming\.source !== "manual" && incoming\.source !== "screenshot" && incoming\.source !== "camera" && !isNoseCounter/);
  const row = { id: "a", source: "manual", activity_type: "Running", duration_seconds: 1800, distance_meters: 5000, calories: 300, started_at: "2026-12-29T07:00:00Z" };
  for (const source of ["apple_health", "health_connect"]) {
    const result = prepareAward({ status: "pending", activity: { ...row, source } }, "key");
    assert.deepEqual([result.status, result.xp], ["ineligible", 0], source);
  }
});

test("health and sync code cannot reach activities, EXP or the coach plan", () => {
  for (const file of ["src/native/health/healthAdapter.ts", "src/native/health/healthSession.ts", ...readdirSync(new URL("../shared/domain/sync/", import.meta.url)).map((name) => `shared/domain/sync/${name}`)]) {
    const imports = [...readFileSync(new URL(`../${file}`, import.meta.url), "utf8").matchAll(/from "([^"]+)"/g)].map((match) => match[1]);
    for (const path of imports) assert.match(path, /^\.{1,2}\/(?:.*\/)?(syncEngine|externalActivity|healthMetrics|secureStorage|healthAdapter|plugin|activity|activityRow|activityTimeline)\.ts$/, `${file} imports ${path}`);
  }
});

test("repeated sync: continues from the saved position and stores nothing twice", async () => {
  const store = stateStore(), sink = durableSink(), seen = [];
  const adapter = { source: "health_connect", async readChanges(cursor) { seen.push(cursor); return cursor === null ? page([record(), record({ externalId: "w2" })], "c1") : page(cursor === "c1" ? [record({ distanceMeters: 8200 })] : [], "c2", false, cursor === "c1" ? ["w2"] : []); } };
  for (let run = 0; run < 3; run += 1) assert.equal((await runSync(options({ adapter, sink, store }))).status, "completed");
  assert.deepEqual(seen, [null, "c1", "c2"]);
  assert.deepEqual([...sink.rows.keys()], ["w1"], "the deletion arrived");
  assert.equal(sink.rows.get("w1").distanceMeters, 8200, "the update arrived");
});

test("concurrent sync: parallel starts share one run", async () => {
  const store = stateStore(), sink = durableSink();
  let reads = 0;
  const adapter = { source: "health_connect", async readChanges() { reads += 1; await new Promise((resolve) => { setTimeout(resolve, 5); }); return page([record()], "c1"); } };
  const results = await Promise.all([1, 2, 3].map(() => runSync(options({ adapter, sink, store }))));
  assert.deepEqual([reads, sink.writes, new Set(results).size], [1, 1, 1]);
});

test("interrupted sync: the unsaved page comes again, a finished one does not", async () => {
  const store = stateStore(), sink = durableSink(), seen = [];
  let broken = true;
  const adapter = { source: "health_connect", async readChanges(cursor) {
    seen.push(cursor);
    if (cursor === null) return page([record()], "c1", true);
    if (broken) throw new SyncError("network");
    return page([record({ externalId: "w2" })], "c2");
  } };
  const first = await runSync(options({ adapter, sink, store }));
  assert.deepEqual([first.status, first.error, store.state.cursor, store.state.failures], ["failed", "network", "c1", 1]);
  assert.equal(seen.length, 1 + SYNC_LIMITS.attemptsPerPage, "bounded retries");
  // Automatic runs wait, the user's own run does not.
  assert.equal((await runSync(options({ adapter, sink, store, trigger: "app_start" }))).status, "waiting");
  broken = false;
  assert.equal((await runSync(options({ adapter, sink, store }))).status, "completed");
  assert.deepEqual([[...sink.rows.keys()], store.state.failures, store.state.retryAfter], [["w1", "w2"], 0, null]);
  // Failing storage: the position must not move ahead of the data.
  const lost = stateStore();
  await runSync(options({ adapter: { source: "health_connect", readChanges: async () => page([record()], "c9") }, sink: { apply: async () => { throw new Error("disk"); } }, store: lost }));
  assert.deepEqual([lost.state.cursor, lost.state.lastError], [null, "storage_failed"]);
});

test("expired position restarts once; a stuck source cannot loop", async () => {
  const seen = [];
  const adapter = { source: "health_connect", async readChanges(cursor) { seen.push(cursor); if (cursor === "old") throw new CursorExpiredError(); return page([record()], "new"); } };
  const store = stateStore({ version: 1, cursor: "old", lastAttemptAt: null, lastSuccessAt: null, failures: 0, lastError: null, retryAfter: null });
  assert.equal((await runSync(options({ adapter, sink: durableSink(), store }))).status, "completed");
  assert.deepEqual([seen, store.state.cursor], [["old", null], "new"]);
  const always = { source: "health_connect", async readChanges() { throw new CursorExpiredError(); } };
  assert.equal((await runSync(options({ adapter: always, sink: durableSink(), store: stateStore() }))).error, "source_failed");
  let reads = 0;
  const stuck = { source: "health_connect", async readChanges() { reads += 1; return page([], "same", true); } };
  await runSync(options({ adapter: stuck, sink: durableSink(), store: stateStore() }));
  assert.equal(reads, 2);
});

test("user switch: a running sync applies nothing for the old account", async () => {
  const store = stateStore(), sink = durableSink();
  let current = true;
  const adapter = { source: "health_connect", async readChanges() { current = false; return page([record()], "c1"); } };
  assert.equal((await runSync(options({ adapter, sink, store, isCurrent: () => current }))).error, "aborted");
  assert.deepEqual([sink.rows.size, store.saves], [0, 0]);
});

test("records of a foreign source or shape are counted, not stored", async () => {
  const sink = createMemorySink();
  const result = await runSync(options({ adapter: { source: "health_connect", readChanges: async () => page([record(), record({ source: "garmin" }), null], "c") }, sink, store: stateStore() }));
  assert.deepEqual([result.applied, result.rejected, sink.activities().length], [1, { invalid_identity: 1, invalid_shape: 1 }, 1]);
  await sink.apply({ source: "health_connect", upserts: [normal({ updatedAt: "2026-12-01T00:00:00Z", distanceMeters: 1 })], deletedExternalIds: [] });
  assert.equal(sink.activities()[0].distanceMeters, 8000, "an older version does not replace a newer one");
});

function fakePlugin(change = {}) {
  const recent = new Date(Date.now() - 7_200_000).toISOString(), end = new Date(Date.now() - 5_400_000).toISOString();
  const { source: _source, externalId: _id, type: _type, sourceType: _sourceType, ...values } = record({ startedAt: recent, endedAt: end, durationSeconds: 1800, distanceMeters: 5000, updatedAt: null });
  const plugin = { reads: 0, asked: 0, requestPermission: async () => { plugin.asked += 1; return { status: "granted" }; }, setBackgroundCheck: async () => ({ active: false }), permissionStatus: async () => ({ status: "granted" }),
    readWorkouts: async () => { plugin.reads += 1; return { records: [{ ...values, id: "w1", kind: "running" }], deletedIds: [], cursor: "c", hasMore: false }; }, ...change };
  return plugin;
}
function healthSession(plugin, values = new Map(), userId = "user-a") {
  const storage = { getItem: async (key) => values.get(key) ?? null, setItem: async (key, value) => { values.set(key, value); }, removeItem: async (key) => { values.delete(key); } };
  let view = null;
  const session = createHealthSession({ plugin, source: "health_connect", storage, userId, onChange: (next) => { view = next; } });
  return { session, values, view: () => view };
}

/**
 * The complete list of what the health preview may remember: the consent and the sync position. Every other entry,
 * field or value is reported, whatever it contains; a digit sequence inside a timestamp means nothing.
 */
function unexpectedInStorage(values, userId) {
  const time = (value) => value === null || (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Math.abs(Date.parse(value) - Date.now()) < 60_000);
  const position = { version: (value) => value === 1, cursor: (value) => value === null, lastAttemptAt: time, lastSuccessAt: time, failures: (value) => value === 0, lastError: (value) => value === null, retryAfter: (value) => value === null };
  return [...values].flatMap(([key, text]) => {
    if (key === `mylvl.health.consent.${userId}`) return text === "1" ? [] : [key];
    if (key !== `mylvl.sync.health_connect.${userId}`) return [key];
    let state;
    try { state = JSON.parse(text); } catch { return [key]; }
    if (!state || typeof state !== "object" || Array.isArray(state)) return [key];
    return Object.entries(state).filter(([field, value]) => !Object.hasOwn(position, field) || !position[field](value)).map(([field]) => `${key}.${field}`);
  });
}

test("the storage check itself: every health value is found, a timestamp with the same digits is not", () => {
  const sync = "mylvl.sync.health_connect.user-a", now = new Date();
  const state = (change = {}) => ({ version: 1, cursor: null, lastAttemptAt: now.toISOString(), lastSuccessAt: now.toISOString(), failures: 0, lastError: null, retryAfter: null, ...change });
  const check = (change, more = []) => unexpectedInStorage(new Map([["mylvl.health.consent.user-a", "1"], [sync, JSON.stringify(state(change))], ...more]), "user-a");
  assert.deepEqual(check(), []);
  now.setUTCMilliseconds(150);
  assert.deepEqual(check(), [], "150 in the time is no heart rate");
  for (const value of Object.values(record()).filter((entry) => entry !== null)) {
    assert.deepEqual(check({ extra: value }), [`${sync}.extra`]);
    assert.deepEqual(check({ failures: value }), [`${sync}.failures`]);
    assert.deepEqual(check({ cursor: value }), [`${sync}.cursor`]);
    assert.deepEqual(check({ lastSuccessAt: value }), [`${sync}.lastSuccessAt`]);
    assert.deepEqual(check({}, [["mylvl.cache", String(value)]]), ["mylvl.cache"]);
    assert.deepEqual(check({}, [["mylvl.health.consent.user-a", String(value)]]), ["mylvl.health.consent.user-a"]);
  }
});

test("health permission denied: nothing is read or remembered", async () => {
  const plugin = fakePlugin({ requestPermission: async () => ({ status: "denied" }) });
  const { session, values, view } = healthSession(plugin);
  await session.start();
  assert.equal(await session.consent(), "denied");
  await session.sync("manual");
  assert.deepEqual([plugin.reads, values.size, view().consented], [0, 0, false]);
});

test("health preview: only after consent, per account, and without health values in storage", async () => {
  const plugin = fakePlugin();
  const { session, values, view } = healthSession(plugin);
  await session.start();
  assert.equal(plugin.reads, 0, "no reading before consent");
  await session.consent();
  assert.deepEqual([view().activities.length, plugin.asked], [1, 1]);
  assert.deepEqual(unexpectedInStorage(values, "user-a"), []);
  const other = healthSession(plugin, values, "user-b");
  await other.session.start();
  assert.equal(other.view().consented, false, "consent belongs to one account");
  await session.withdraw();
  assert.deepEqual([view().activities.length, view().consented, values.size], [0, false, 0]);
});

test("health permission revoked in the system settings: shown values disappear", async () => {
  const plugin = fakePlugin();
  const { session, view } = healthSession(plugin);
  await session.start();
  await session.consent();
  plugin.readWorkouts = async () => { throw Object.assign(new Error("native text"), { code: "PERMISSION_MISSING" }); };
  await session.sync("manual");
  assert.deepEqual([view().result.error, view().activities.length], ["permission_missing", 0]);
});

test("health: withdrawal during a running sync wins", async () => {
  let release;
  const plugin = fakePlugin({ readWorkouts: () => new Promise((resolve) => { release = () => resolve({ records: [], deletedIds: [], cursor: "c", hasMore: false }); }) });
  const { session, values, view } = healthSession(plugin, new Map([["mylvl.health.consent.user-a", "1"]]));
  const started = session.start();
  while (!release) await new Promise((resolve) => { setTimeout(resolve, 1); });
  await session.withdraw();
  release();
  await started;
  assert.deepEqual([view().consented, view().activities.length, values.size], [false, 0, 0]);
});

test("health adapter: native errors become codes, their text is not passed on", async () => {
  const failing = (code) => createHealthAdapter("health_connect", { readWorkouts: async () => { throw Object.assign(new Error("private detail"), { code }); } }).readChanges(null);
  await assert.rejects(failing("CURSOR_EXPIRED"), CursorExpiredError);
  await assert.rejects(failing("UNAVAILABLE"), { code: "unavailable" });
  await assert.rejects(failing("X"), (error) => error.code === "source_failed" && !/private/.test(error.message));
});

const garminRow = (index, change = {}) => ({ provider_activity_id: `g${String(index).padStart(4, "0")}`, activity_type: "running", started_at: "2026-12-29T07:00:00+00:00", duration_seconds: 2400, elapsed_duration_seconds: 2500, moving_duration_seconds: 2390,
  distance_meters: 8000, average_heart_rate_bpm: 150, maximum_heart_rate_bpm: 170, calories_kcal: 500, elevation_gain_meters: null, average_cadence_steps_per_minute: null, data_quality: "complete", linked_activity_id: null,
  updated_at: new Date(Date.parse("2026-12-29T09:00:00Z") + Math.floor(index / 7) * 1000).toISOString(), ...change });
/** Same order and filter as the documented query on garmin_activity_imports. */
const garminTable = (rows) => ({ rows, reads: 0, async read(after, limit) {
  this.reads += 1;
  const key = (row) => `${row.updated_at}|${row.provider_activity_id}`;
  return [...this.rows].sort((a, b) => key(a).localeCompare(key(b))).filter((row) => !after || key(row) > `${after.at}|${after.id}`).slice(0, limit);
} });

test("Garmin adapter: stored imports only, page by page, changed and late rows arrive, repeats store nothing twice", async () => {
  const table = garminTable(Array.from({ length: 250 }, (_, index) => garminRow(index)));
  const adapter = createGarminImportAdapter((after, limit) => table.read(after, limit));
  const sink = durableSink(), store = stateStore();
  const first = await runSync(options({ adapter, sink, store }));
  assert.deepEqual([first.status, first.rejected, sink.rows.size], ["completed", {}, 250]);
  const one = sink.rows.get("g0001");
  assert.deepEqual([one.type, one.durationSeconds, one.endedAt, one.distanceMeters, one.utcOffsetMinutes], ["Running", 2400, "2026-12-29T07:41:40.000Z", 8000, null]);
  // Corrected at Garmin, and a row whose transaction finished after a later one was already read.
  table.rows[3] = garminRow(3, { distance_meters: 8100, updated_at: "2026-12-30T08:00:00.000Z" });
  table.rows.push(garminRow(900, { updated_at: "2026-12-29T09:00:20.000Z" }));
  await runSync(options({ adapter, sink, store }));
  assert.deepEqual([sink.rows.size, sink.rows.get("g0003").distanceMeters, sink.rows.has("g0900")], [251, 8100, true]);
  const again = await runSync(options({ adapter, sink, store }));
  assert.deepEqual([again.applied <= 1, sink.rows.size], [true, 251], "only the short overlap is read again");
  // Missing values: no guess; a row without any duration cannot be placed in time.
  table.rows.push(garminRow(901, { distance_meters: null, calories_kcal: null, activity_type: "kitesurfing", updated_at: "2026-12-30T09:00:00.000Z" }), garminRow(902, { duration_seconds: null, elapsed_duration_seconds: null, moving_duration_seconds: null, updated_at: "2026-12-30T09:00:00.000Z" }));
  const partial = await runSync(options({ adapter, sink, store }));
  assert.deepEqual([partial.rejected, sink.rows.get("g0901").type, sink.rows.get("g0901").distanceMeters], [{ invalid_time: 1 }, "Other", null]);
  assert.deepEqual((await createGarminImportAdapter((after, limit) => table.read(after, limit)).readChanges("damaged")).upserts.length, 100, "an unreadable position starts over");
});

const storedRow = (id, source, change = {}) => ({ id, activity_type: "running", activity_date: "2026-12-29T07:00:00+00:00", duration_minutes: 40, distance_km: 8, active_calories: 500, source, source_key: null, validation_status: "user_confirmed", metadata: null, ...change });
const activityAdapter = (source, rows, sink) => createStoredActivityAdapter(source, {
  readRows: async (after, limit) => rows.filter((row) => row.source === source && (!after || row.id > after)).sort((a, b) => a.id.localeCompare(b.id)).slice(0, limit),
  knownIds: async () => [...sink.rows.keys()], existingIds: async (ids) => ids.filter((id) => rows.some((row) => row.id === id && row.source === source)) });

test("screenshot and manual adapters: deleted entries disappear, an entry upgraded by the server moves once", async () => {
  const rows = [...Array.from({ length: 130 }, (_, index) => storedRow(`m${String(index).padStart(3, "0")}`, "manual")), storedRow("s1", "screenshot"), storedRow("c1", "camera"), storedRow("g1", "garmin")];
  const manual = durableSink(), screenshot = durableSink(), stores = [stateStore(), stateStore()];
  const run = async () => { await runSync(options({ adapter: activityAdapter("manual", rows, manual), sink: manual, store: stores[0] })); await runSync(options({ adapter: activityAdapter("screenshot", rows, screenshot), sink: screenshot, store: stores[1] })); };
  await run();
  assert.deepEqual([manual.rows.size, [...screenshot.rows.keys()]], [130, ["s1"]]);
  assert.deepEqual([screenshot.rows.get("s1").distanceMeters, screenshot.rows.get("s1").durationSeconds, screenshot.rows.get("s1").entry], [8000, 2400, "manual"]);
  rows.splice(5, 1);
  rows[0].source = "screenshot"; // PR #100: a screenshot takes over the manual entry of the same run
  rows[1].source = "garmin";
  await run(); await run();
  assert.deepEqual([manual.rows.size, manual.rows.has("m005"), manual.rows.has("m000"), manual.rows.has("m001"), [...screenshot.rows.keys()].sort()], [127, false, false, false, ["m000", "s1"]]);
});

test("cross-source suggestions never contradict the server rule for EXP (PR #100: 15 min, 5 min, 2 % or 50 m)", () => {
  const base = normal();
  for (const minutes of [-15, -3, 0, 15]) for (const seconds of [-300, 0, 300]) for (const metres of [-160, 0, 160]) for (const missing of [false, true]) {
    const started = Date.parse(base.startedAt) + minutes * 60_000;
    const other = { ...base, source: "garmin", externalId: "g", startedAt: new Date(started).toISOString(), durationSeconds: base.durationSeconds + seconds, distanceMeters: missing ? null : base.distanceMeters + metres };
    assert.equal(mayBeSameWorkout(base, other), true, JSON.stringify([minutes, seconds, metres, missing]));
  }
});

test("partial health access: workouts are shown with the missing values and the reason", async () => {
  const views = [], values = new Map([["mylvl.health.consent.u", "1"]]);
  const storage = { getItem: async (key) => values.get(key) ?? null, setItem: async (key, value) => { values.set(key, value); }, removeItem: async (key) => { values.delete(key); } };
  let access = "partial";
  const now = Date.now(), at = (ms) => new Date(now - ms).toISOString();
  const plugin = { permissionStatus: async () => ({ status: access }), readWorkouts: async () => ({ records: [{ id: "1", kind: "running", originApp: null, startedAt: at(7_200_000), endedAt: at(5_400_000), utcOffsetMinutes: null, durationSeconds: 1800,
    distanceMeters: null, activeCaloriesKcal: null, averageHeartRateBpm: null, maximumHeartRateBpm: null, entry: "recorded", updatedAt: null }], deletedIds: [], cursor: "1", hasMore: false }) };
  const health = createHealthSession({ plugin, source: "health_connect", storage, userId: "u", onChange: (view) => views.push(view) });
  await health.start();
  assert.deepEqual([views.at(-1).access, views.at(-1).activities.length, views.at(-1).activities[0].distanceMeters], ["partial", 1, null]);
  access = "granted";
  await health.sync("manual");
  assert.equal(views.at(-1).access, "granted");
  assert.doesNotMatch(JSON.stringify([...values]), /1800/);
});
