import test from "node:test";
import { fakeReadActivityBasis } from "./fixtures/pekiBasisFake.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildActivityTimeline, GARMIN_TIMELINE_COLUMNS } from "../shared/domain/activity/activityTimeline.ts";
import { activityFromDatabaseRow } from "../shared/domain/activity/activityRow.ts";
import { analyzePekiTraining } from "../shared/domain/peki/pekiAnalysis.ts";
import { recommendPekiPaces } from "../shared/domain/peki/pekiPace.ts";
import { classifyPekiRun, pekiAnalysisWindow, selectPekiRuns } from "../shared/domain/peki/pekiRunEligibility.ts";
import { handlePekiAdaptiveRequest, activityReadCutoff, GARMIN_IMPORT_COLUMNS, loadActivities } from "../supabase/functions/peki-adaptive/handler.ts";

// Phase 6.14: one run classification for browser and Edge Function. Synthetic data only.
const NOW = "2026-12-09T12:00:00.000Z"; // Wednesday; completed window 2026-10-12 … 2026-12-06.
const USER = "aabbccdd-0000-4000-8000-0000000000a1";

function dbRun(id, day, km, minutes, extra = {}) {
  return { id, activity_type: "running", activity_date: day + "T07:00:00.000Z", duration_minutes: minutes, distance_km: km,
    source: "screenshot", source_key: "shot:" + id, validation_status: "user_confirmed", metadata: {}, ...extra };
}
function garmin(pid, day, km, seconds, extra = {}) {
  return {
    provider_activity_id: pid, activity_type: "running", started_at: day + "T06:30:00.000Z",
    duration_seconds: seconds, elapsed_duration_seconds: seconds + 30, moving_duration_seconds: seconds - 20,
    distance_meters: km * 1000, average_heart_rate_bpm: 145, maximum_heart_rate_bpm: 170, calories_kcal: 400,
    elevation_gain_meters: 20, average_cadence_steps_per_minute: 165, data_quality: "complete", linked_activity_id: null,
    exp_award_status: "history_only", exp_award_reason: null, possible_duplicate_count: 0, ...extra,
  };
}
/**
 * Synthetic structure that mirrors the reported production shape (no production values):
 * 4 confirmed screenshot runs, each linked to its Garmin import (duplicate flag kept at 1),
 * 16 unlinked complete Garmin history runs without EXP inside the window, plus one run before
 * the window and one in the current week. Expected: 20 usable runs in the 8 completed weeks.
 */
function referenceData() {
  const rows = [], imports = [];
  const linkedDays = ["2026-10-14", "2026-10-28", "2026-11-11", "2026-11-25"];
  linkedDays.forEach((day, index) => {
    rows.push(dbRun("shot-" + index, day, 8 + index * 0.5, 46 + index * 3));
    imports.push(garmin("g-linked-" + index, day, 8 + index * 0.5, (46 + index * 3) * 60, { linked_activity_id: "shot-" + index, possible_duplicate_count: 1, exp_award_status: "duplicate_suppressed" }));
  });
  const historyDays = ["2026-10-12", "2026-10-17", "2026-10-21", "2026-10-25", "2026-11-01", "2026-11-04", "2026-11-08",
    "2026-11-15", "2026-11-18", "2026-11-22", "2026-11-29", "2026-12-01", "2026-12-03", "2026-12-05", "2026-12-06", "2026-11-20"];
  historyDays.forEach((day, index) => imports.push(garmin("g-hist-" + index, day, 6 + (index % 5), (6 + (index % 5)) * 6.2 * 60)));
  imports.push(garmin("g-before", "2026-10-07", 7, 7 * 6.3 * 60));
  imports.push(garmin("g-current", "2026-12-08", 9, 9 * 6.1 * 60));
  return { rows, imports };
}
const frontendActivities = ({ rows, imports }) => buildActivityTimeline(rows.map((row) => activityFromDatabaseRow(row)), imports);

function fakeUserClient(tables, log) {
  return {
    from(table) {
      log.push({ op: "from", table });
      const builder = {
        select(columns) { log.push({ op: "select", table, columns }); return builder; },
        eq(column, value) { log.push({ op: "eq", table, column, value }); return builder; },
        gte(column, value) { log.push({ op: "gte", table, column, value }); return builder; },
        order() { return builder; }, limit() { return builder; },
        insert() { log.push({ op: "insert", table }); return builder; },
        update() { log.push({ op: "update", table }); return builder; },
        upsert() { log.push({ op: "upsert", table }); return builder; },
        delete() { log.push({ op: "delete", table }); return builder; },
        maybeSingle() { return Promise.resolve(tables[table] ?? { data: null, error: null }); },
        then(resolve, reject) { return Promise.resolve(tables[table] ?? { data: [], error: null }).then(resolve, reject); },
      };
      return builder;
    },
    rpc(name, args) { log.push({ op: "rpc", name }); return Promise.resolve(name === "peki_health_status" ? { data: null, error: { code: "PGRST202" } } : name === "peki_read_activity_basis" ? fakeReadActivityBasis(tables, args) : { data: null, error: null }); },
    auth: { getUser: () => Promise.resolve({ data: { user: { id: USER } }, error: null }) },
  };
}

test("historical Garmin runs without EXP are usable when the record is complete; partial ones are context only", () => {
  const base = { id: "garmin-import:x", type: "Running", date: "2026-11-02T07:00:00Z", distance: 8, duration: 48, xp: 0, source: "provider", validationStatus: "unverified" };
  const details = (extra) => ({ timerDurationSeconds: 2880, elapsedDurationSeconds: null, movingDurationSeconds: null, paceSecondsPerKm: 360,
    averageHeartRateBpm: null, maximumHeartRateBpm: null, caloriesKcal: null, elevationGainMeters: null, averageCadenceStepsPerMinute: null,
    dataQuality: "complete", awardStatus: "history_only", awardReason: null, possibleDuplicateCount: 0, ...extra });
  for (const awardStatus of ["history_only", "pre_registration", "unsupported", "ineligible", "awarded"]) {
    assert.equal(classifyPekiRun({ ...base, providerDetails: details({ awardStatus }) }).quality, "trusted", awardStatus);
  }
  assert.deepEqual(classifyPekiRun({ ...base, providerDetails: details({ dataQuality: "partial" }) }), { quality: "context_only", reason: "partial_record" });
  assert.deepEqual(classifyPekiRun({ ...base, providerDetails: undefined }), { quality: "context_only", reason: "unconfirmed" });
  assert.deepEqual(classifyPekiRun({ ...base, validationStatus: "rejected", providerDetails: details() }), { quality: "unusable", reason: "rejected_or_demo" });
  // Stored validation status is read, never changed.
  const input = { ...base, providerDetails: details() };
  classifyPekiRun(input);
  assert.equal(input.validationStatus, "unverified");
});

test("a confirmed screenshot↔Garmin link is a resolved duplicate; unresolved duplicates stay excluded", () => {
  const rows = [dbRun("shot-a", "2026-11-03", 8, 48)];
  const linked = buildActivityTimeline(rows.map((row) => activityFromDatabaseRow(row)), [garmin("g-a", "2026-11-03", 8, 2880, { linked_activity_id: "shot-a", possible_duplicate_count: 1, exp_award_status: "duplicate_suppressed" })]);
  assert.equal(linked.length, 1, "the link never materializes a second row");
  assert.equal(linked[0].providerDetails.linkConfirmed, true);
  assert.equal(linked[0].providerDetails.possibleDuplicateCount, 1, "the raw duplicate count stays visible");
  assert.equal(selectPekiRuns(linked, { from: "2026-11-01", to: "2026-11-07" }).used.length, 1);

  for (const extra of [{ possible_duplicate_count: 1 }, { exp_award_status: "duplicate_review" }, { exp_award_status: "duplicate_suppressed" }]) {
    const unresolved = buildActivityTimeline(rows.map((row) => activityFromDatabaseRow(row)), [garmin("g-b", "2026-11-03", 8, 2880, extra)]);
    const selection = selectPekiRuns(unresolved, { from: "2026-11-01", to: "2026-11-07" });
    assert.equal(selection.used.length, 1, JSON.stringify(extra));
    assert.equal(selection.used[0].activity.id, "shot-a");
    assert.equal(selection.decisions.find((item) => item.activity.id === "garmin-import:g-b").reason, "unresolved_duplicate");
  }
  // Not flagged by the database, but clearly the same run: counted once, the MYLVL record wins.
  const twin = buildActivityTimeline(rows.map((row) => activityFromDatabaseRow(row)), [garmin("g-c", "2026-11-03", 8.05, 2900)]);
  const twinSelection = selectPekiRuns(twin, { from: "2026-11-01", to: "2026-11-07" });
  assert.deepEqual(twinSelection.used.map((item) => item.activity.id), ["shot-a"]);
  const twinDecision = twinSelection.decisions.find((item) => item.activity.id === "garmin-import:g-c");
  assert.equal(twinDecision.reason, "possible_same_run", "labelled traceably, not silently merged");
  assert.equal(twinDecision.matchedWithId, "shot-a");
  // Two different runs on the same day both count.
  const double = buildActivityTimeline(rows.map((row) => activityFromDatabaseRow(row)), [garmin("g-d", "2026-11-03", 4, 1500)]);
  assert.equal(selectPekiRuns(double, { from: "2026-11-01", to: "2026-11-07" }).used.length, 2);
  // The same record twice is a repeated entry.
  const repeated = selectPekiRuns([...linked, ...linked], { from: "2026-11-01", to: "2026-11-07" });
  assert.equal(repeated.used.length, 1);
  assert.equal(repeated.decisions.filter((item) => item.reason === "repeated_entry").length, 1);
});

test("same-day dedupe never merges two real runs without reason (Codex 6.14)", () => {
  const range = { from: "2026-11-01", to: "2026-11-07" };
  const ids = (list) => selectPekiRuns(list, range).used.map((item) => item.activity.id).sort();
  // Two Garmin activities with similar distance and duration on one day: two real runs.
  const twoGarmin = buildActivityTimeline([], [garmin("g-1", "2026-11-03", 6, 2160), { ...garmin("g-2", "2026-11-03", 6.05, 2200), started_at: "2026-11-03T16:30:00.000Z" }]);
  assert.deepEqual(ids(twoGarmin), ["garmin-import:g-1", "garmin-import:g-2"]);
  // Two confirmed screenshot runs with similar values on one day: both count.
  const twoShots = [dbRun("s-1", "2026-11-03", 6, 36), dbRun("s-2", "2026-11-03", 6.1, 37)].map((row) => activityFromDatabaseRow(row));
  assert.deepEqual(ids(twoShots), ["s-1", "s-2"]);
  // A screenshot already confirmed-linked to Garmin run g-3 and a second similar Garmin run g-4: two runs.
  const linkedPlusOther = buildActivityTimeline([activityFromDatabaseRow(dbRun("s-3", "2026-11-03", 6, 36))],
    [garmin("g-3", "2026-11-03", 6, 2160, { linked_activity_id: "s-3" }), { ...garmin("g-4", "2026-11-03", 6.02, 2170), started_at: "2026-11-03T17:00:00.000Z" }]);
  assert.deepEqual(ids(linkedPlusOther), ["garmin-import:g-4", "s-3"]);
  // Unlinked, unflagged screenshot + Garmin copy of the same run: counted once, the other one labelled.
  const copy = buildActivityTimeline([activityFromDatabaseRow(dbRun("s-5", "2026-11-03", 6, 36))], [garmin("g-5", "2026-11-03", 6.03, 2170)]);
  const selection = selectPekiRuns(copy, range);
  assert.deepEqual(selection.used.map((item) => item.activity.id), ["s-5"]);
  assert.equal(selection.decisions.find((item) => item.activity.id === "garmin-import:g-5").reason, "possible_same_run");
  const analysis = analyzePekiTraining(copy, null, "2026-11-10T12:00:00.000Z");
  const logged = analysis.runLog.find((entry) => entry.id === "garmin-import:g-5");
  assert.equal(logged.used, false);
  assert.deepEqual(logged.matchedWith, { id: "s-5", distanceKm: 6, origin: "screenshot" });
  // Frontend and Edge use the same module, so the decision is identical by construction.
  assert.deepEqual(selectPekiRuns(copy, range), selectPekiRuns(structuredClone(copy), range));
});

test("reference structure: 20 unique usable runs in the eight completed weeks, current week separate", () => {
  const analysis = analyzePekiTraining(frontendActivities(referenceData()), null, NOW);
  assert.equal(analysis.windowStart, "2026-10-12");
  assert.equal(analysis.windowEnd, "2026-12-06");
  assert.equal(analysis.trustedRunCount, 20);
  assert.equal(analysis.contextOnlyRunCount, 0);
  assert.equal(analysis.unusableRunCount, 0);
  assert.equal(analysis.duplicateInputCount, 0);
  assert.equal(analysis.activeWeekCount, 8);
  assert.equal(analysis.weeks.reduce((sum, week) => sum + week.runCount, 0), 20);
  assert.deepEqual({ startsOn: analysis.currentWeek.startsOn, endsOn: analysis.currentWeek.endsOn, runCount: analysis.currentWeek.runCount },
    { startsOn: "2026-12-07", endsOn: "2026-12-09", runCount: 1 });
  assert.equal(analysis.runLog.filter((entry) => entry.used).length, 21, "20 window runs + 1 current-week run");
  assert.ok(!analysis.runLog.some((entry) => entry.id === "garmin-import:g-before"), "runs before the window are not listed");
  assert.equal(analysis.dataQuality.weeklyLoad, "trusted");
});

test("frontend and Edge Function build identical PEKI inputs and identical analyses", async () => {
  const data = referenceData();
  const log = [];
  const client = fakeUserClient({ activities: { data: data.rows, error: null }, garmin_activity_imports: { data: data.imports, error: null } }, log);
  const server = await loadActivities(client, USER, new Date(NOW));
  const browser = frontendActivities(data);
  assert.deepEqual(server, browser);
  const a = analyzePekiTraining(browser, null, NOW), b = analyzePekiTraining(server, null, NOW);
  assert.deepEqual(b, a);
  assert.deepEqual(recommendPekiPaces(null, server, null, NOW), recommendPekiPaces(null, browser, null, NOW));
  // Same column list as the browser loader, including the duplicate and award columns.
  assert.equal(GARMIN_IMPORT_COLUMNS, GARMIN_TIMELINE_COLUMNS);
  assert.match(GARMIN_IMPORT_COLUMNS, /possible_duplicate_count/);
  assert.match(GARMIN_IMPORT_COLUMNS, /exp_award_status/);
  // Phase 6.18: one read-only RPC returns both tables; the database function returns exactly
  // these columns (checked against the migration in pekiAdaptationSafety.test.mjs).
  assert.deepEqual(log.filter((entry) => entry.op === "rpc").map((entry) => entry.name), ["peki_read_activity_basis"]);
  assert.ok(!log.some((entry) => ["insert", "update", "upsert", "delete"].includes(entry.op)));
});

test("the browser loader and the database fixture use the shared Garmin column list", async () => {
  const loader = await readFile(new URL("../src/services/supabaseData.ts", import.meta.url), "utf8");
  assert.match(loader, /\.select\(GARMIN_TIMELINE_COLUMNS\)/);
  const fixture = await readFile(new URL("./fixtures/peki-adaptive-read-path-assertions.sql", import.meta.url), "utf8");
  assert.ok(fixture.includes("SELECT " + GARMIN_TIMELINE_COLUMNS + " FROM public.garmin_activity_imports"));
});

test("Edge read cutoff covers the first window day in Europe/Zurich, across DST", () => {
  for (const now of ["2026-12-09T12:00:00.000Z", "2026-03-30T00:30:00.000Z", "2026-10-26T23:30:00.000Z", "2027-01-04T00:10:00.000Z"]) {
    const { windowStart } = pekiAnalysisWindow(now);
    const firstLocalMoment = new Date(windowStart + "T00:00:00+02:00").toISOString(); // earliest possible UTC instant of that local day
    assert.ok(activityReadCutoff(new Date(now)) <= firstLocalMoment, now);
  }
  // Old behaviour (now − 56 days) would have cut off the first window day.
  assert.ok(new Date(Date.parse(NOW) - 56 * 86_400_000).toISOString() > "2026-10-12T00:00:00.000Z");
});

test("calendar weeks follow Europe/Zurich local days, including midnight and year boundaries", () => {
  const run = (id, iso) => ({ id, type: "Running", date: iso, distance: 6, duration: 36, xp: 0, source: "manual", validationStatus: "user_confirmed" });
  const activities = [
    run("sun-late", "2026-12-06T23:30:00.000Z"),   // Mon 07 Dec 00:30 local (UTC still Sunday) → current week
    run("sun-local", "2026-12-06T21:30:00.000Z"),  // Sun 06 Dec 22:30 local → last completed week
    run("first-day", "2026-10-11T22:30:00.000Z"),  // Mon 12 Oct 00:30 local (UTC still Sunday) → inside window
    run("before", "2026-10-11T21:30:00.000Z"),     // Sun 11 Oct 23:30 local → before window
  ];
  const analysis = analyzePekiTraining(activities, null, NOW);
  assert.equal(analysis.weeks.at(-1).runCount, 1);
  assert.equal(analysis.weeks[0].runCount, 1);
  assert.equal(analysis.currentWeek.runCount, 1);
  assert.equal(analysis.trustedRunCount, 2);
  // Year transition: a Monday-to-Sunday week spanning New Year stays one week.
  const year = analyzePekiTraining([run("dec31", "2026-12-31T10:00:00Z"), run("jan2", "2027-01-02T10:00:00Z")], null, "2027-01-05T10:00:00Z");
  assert.equal(year.weeks.at(-1).startsOn, "2026-12-28");
  assert.equal(year.weeks.at(-1).runCount, 2);
});

test("preview simulation and frontend analysis agree on the data basis", async () => {
  const data = referenceData();
  const plan = { engineVersion: "1.1.0", createdAt: "2026-10-01T10:00:00.000Z",
    profile: { eventName: "R", eventDate: "2027-04-18", distanceKm: 42.195, currentWeeklyKm: 30, recentLongestKm: 15, experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [], automaticAdaptationEnabled: false },
    weeks: [{ number: 1, startsOn: "2026-12-07", endsOn: "2026-12-13", phase: "base", plannedKm: 20, objective: "Base", workouts: [
      { id: "w1", date: "2026-12-12", week: 1, kind: "long", title: "Long", distanceKm: 14, structure: "", effort: "Easy", purpose: "", status: "planned" }] }],
    warnings: [], adjustments: [] };
  const log = [];
  const tables = {
    activities: { data: data.rows, error: null }, garmin_activity_imports: { data: data.imports, error: null },
    peki_coach_state: { data: { state: { schemaVersion: 1, plan, history: [] }, updated_at: "2026-12-09T10:00:00.000Z" }, error: null },
  };
  const response = await handlePekiAdaptiveRequest(new Request("https://example.invalid/peki-adaptive", {
    method: "POST", headers: { Origin: "http://localhost:5173", Authorization: "Bearer valid", "Content-Type": "application/json" },
    body: JSON.stringify({ action: "preview" }),
  }), {
    env: (key) => ({ SUPABASE_URL: "https://example.invalid", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service" })[key],
    createClient: (_url, key) => { assert.notEqual(key, "service", "preview must not create a service-role client"); return fakeUserClient(tables, log); },
    now: () => new Date(NOW),
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  const browser = analyzePekiTraining(frontendActivities(data), plan, NOW);
  assert.equal(body.dataBasis.trustedRunCount, browser.trustedRunCount);
  assert.equal(body.dataBasis.trustedRunCount, 20);
  assert.equal(body.dataBasis.activeWeekCount, browser.activeWeekCount);
  assert.deepEqual(body.dataBasis.exclusionCounts, browser.exclusionCounts);
});
