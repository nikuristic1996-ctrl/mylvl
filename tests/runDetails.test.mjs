// Order 83623: extended run values, the reading side for later charts and their storage switch. Synthetic data only.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { loadRunChartsView } from "./support/runChartsRender.mjs";
import { CASES } from "./fixtures/run-details-cases.mjs";
import { detailsFromRows, mergeDetails, recordedSummary, runCharts, runDetailsOk, thinSeries } from "../shared/domain/activity/runDetails.ts";
import { importRunDetails } from "../src/features/import/importRunDetails.ts";
import { details as readRows } from "../src/features/import/screenshotBundle.ts";
import { loadRunDetails, saveRunDetails } from "../src/services/runDetails.ts";
import { activityAwardBody } from "../src/services/activityAwardBody.ts";

test("the contract accepts and refuses the documents the database accepts and refuses", () => {
  for (const c of CASES) assert.equal(runDetailsOk(c.details, c.origin), c.valid, c.name);
});

test("screenshot rows of any app become splits and zones; what has no known unit or length stays out", () => {
  const rows = ["km 1 5:12 139 bpm", "km 2 5:05 146 bpm", "km 3 5:30", "Zone 2 12:30", "Zone 3 34%", "HR range 120-165 bpm", "Lap 1 0.4 km 4:10 160 bpm", "text"];
  const d = detailsFromRows(rows.filter((r) => !r.startsWith("Lap")), { distanceKm: 2.6, durationSeconds: 812 }, { averageHeartRateBpm: 143 });
  assert.deepEqual(d.splits, [{ index: 1, paceSecondsPerKm: 312, meters: 1000, seconds: 312, averageHeartRateBpm: 139 }, { index: 2, paceSecondsPerKm: 305, meters: 1000, seconds: 305, averageHeartRateBpm: 146 },
    { index: 3, paceSecondsPerKm: 330 }], "the rest behind the last whole kilometre has a pace but no length");
  assert.deepEqual(d.zones, [{ zone: 2, seconds: 750 }, { zone: 3, sharePercent: 34 }]);
  assert.equal(d.series, undefined);
  assert.equal(detailsFromRows(["Lap 3 5:12"], { distanceKm: 5 }), null, "a lap without a distance says nothing");
  assert.equal(detailsFromRows(["km 1 5:12", "Lap 1 0.4 km 4:10"], { distanceKm: 5 }), null, "two tables with the same numbers");
  assert.deepEqual(detailsFromRows(["Lap 1 0.4 km 4:10 160 bpm"], { distanceKm: 5 }).splits, [{ index: 1, paceSecondsPerKm: 250, meters: 400, seconds: 100, averageHeartRateBpm: 160 }]);
  const mile = detailsFromRows(["mi 1 8:00"], { distanceKm: 5 }).splits[0];
  assert.deepEqual([mile.paceSecondsPerKm, mile.meters], [298, 1609]);
  assert.deepEqual(detailsFromRows([], {}, { averageHeartRateBpm: 180, maximumHeartRateBpm: 150, elevationGainMeters: 40 }), { v: 1, elevationGainMeters: 40 }, "average above maximum: none of both is kept");
  assert.equal(detailsFromRows([], {}), null, "nothing known, nothing stored");
  // A drawn curve with its axis numbers gives no row at all, so nothing can be stored from it.
  const graph = [...readRows("Herzfrequenz\n180\n150\n120\n0:00 10:00 20:00 30:00")].map(([k, v]) => k + " " + [...v][0]);
  assert.equal(detailsFromRows(graph, { distanceKm: 5 }), null);
});

const draft = { type: "Running", date: "2027-01-01", time: "07:00", distance: "2.0", duration: "10", pace: "5:12 min/km", heartRate: "143", maxHeartRate: "161", elevation: "35", exertionScore: "6", sourceApp: "Strava", uncertain: [] };
test("import: read values stay a screenshot, typed or corrected ones are entered; no value is required", () => {
  const { runDetails } = importRunDetails(draft, ["km 1 5:12", "km 2 5:05"], (k) => k === "heartRate" ? "corrected" : k === "elevation" ? "manual" : "recognized");
  assert.deepEqual(runDetails.map((r) => r.origin), ["screenshot", "entered"]);
  assert.deepEqual(runDetails[1].details, { v: 1, averageHeartRateBpm: 143, elevationGainMeters: 35 });
  assert.deepEqual([runDetails[0].details.averageHeartRateBpm, runDetails[0].details.maximumHeartRateBpm, runDetails[0].details.averagePaceSecondsPerKm, runDetails[0].details.appEffortScore, runDetails[0].details.rpe], [undefined, 161, 312, 6, undefined], "the score of an app is no RPE");
  assert.deepEqual(importRunDetails({ ...draft, pace: "", heartRate: "", maxHeartRate: "", elevation: "", exertionScore: "" }, [], () => "missing"), {}, "a run without a heart rate is imported like before");
  assert.deepEqual(importRunDetails({ ...draft, type: "Cycling" }, ["km 1 5:12"], () => "recognized"), {});
  assert.equal(importRunDetails({ ...draft, pace: "5:12" }, [], () => "recognized").runDetails[0].details.averagePaceSecondsPerKm, undefined, "without a unit the pace may be per mile");
});

const series = { seconds: [0, 60, 120, 180], meters: [0, 190, null, 560], heartRateBpm: [98, null, 140, 145], paceSecondsPerKm: [330, 320, 325, null] };
test("charts: series, splits, averages and missing values stay different things", () => {
  const run = { durationSeconds: 600, distanceKm: 2 }, shot = { origin: "screenshot", details: { v: 1, averageHeartRateBpm: 143, maximumHeartRateBpm: 161, zones: [{ zone: 1, seconds: 200 }, { zone: 2, seconds: 395 }], splits: [{ index: 1, paceSecondsPerKm: 300, meters: 1000, seconds: 300 }, { index: 2, paceSecondsPerKm: 295, meters: 1000, seconds: 295 }] } };
  const nothing = runCharts(run, []);
  assert.deepEqual(Object.values(nothing).map((v) => v.kind), Array(5).fill("missing"));
  const screenshot = runCharts(run, [shot]);
  assert.deepEqual(screenshot.heartRate, { kind: "average", origin: "screenshot", value: 143, maximum: 161 }, "one value, no line");
  assert.deepEqual(screenshot.pace, { kind: "splits", origin: "screenshot", rows: [{ index: 1, fromMeter: 0, toMeter: 1000, value: 300 }, { index: 2, fromMeter: 1000, toMeter: 2000, value: 295 }] });
  assert.equal(screenshot.elevation.kind, "missing");
  assert.equal(screenshot.zones.complete, true); assert.equal(screenshot.splits.complete, true);
  assert.equal(runCharts({ durationSeconds: 1800, distanceKm: 5 }, [shot]).zones.complete, false, "20 minutes outside the zones are unknown, not zero");
  const watch = runCharts(run, [shot, { origin: "recorded", details: { v: 1, series } }]);
  assert.equal(watch.heartRate.kind, "series");
  assert.deepEqual(watch.heartRate.points[1], { second: 60, meter: 190, value: null }, "a gap stays a gap");
  assert.deepEqual(watch.heartRate.points.map((p) => p.value), series.heartRateBpm);
  assert.equal(watch.zones.origin, "screenshot", "each chart uses the best origin that has it");
  const gap = runCharts(run, [{ origin: "screenshot", details: { v: 1, splits: [{ index: 1, paceSecondsPerKm: 300, meters: 1000, seconds: 300 }, { index: 3, paceSecondsPerKm: 295, meters: 1000, seconds: 295 }] } }]);
  assert.deepEqual(gap.pace.rows[1], { index: 3, value: 295 }, "behind a missing kilometre the position is unknown"); assert.equal(gap.splits.complete, false);
  assert.deepEqual(runCharts(run, [{ origin: "screenshot", details: { v: 1, series } }]).heartRate, { kind: "missing" }, "a series that claims to come from a screenshot is never shown");
});

test("a long recording is thinned to real samples, never to averages", () => {
  const long = { seconds: Array.from({ length: 5001 }, (_, i) => i), heartRateBpm: Array.from({ length: 5001 }, (_, i) => i === 3 ? null : 100 + (i * 7) % 61) }, thin = thinSeries(long);
  assert.equal(thin.everyNth, 3); assert.ok(thin.seconds.length <= 2000 && runDetailsOk({ v: 1, series: thin }, "recorded"));
  for (const [i, second] of thin.seconds.entries()) assert.equal(thin.heartRateBpm[i], long.heartRateBpm[second]);
  assert.equal(thinSeries(series), series);
});

test("a later screenshot adds what was missing and never replaces a confirmed value", () => {
  assert.deepEqual(mergeDetails({ v: 1, averageHeartRateBpm: 143 }, { v: 1, averageHeartRateBpm: 150, elevationGainMeters: 30 }, "screenshot"), { v: 1, averageHeartRateBpm: 143, elevationGainMeters: 30 });
  const before = { v: 1, averageHeartRateBpm: 170 };
  assert.equal(mergeDetails(before, { v: 1, maximumHeartRateBpm: 150 }, "screenshot"), before, "a contradiction changes nothing");
});

const garmin = { id: "garmin-1", type: "Running", date: "2027-01-01T06:00:00.000Z", duration: 10, distance: 2, xp: 0, source: "provider", sourceKey: "garmin:777", providerDetails: { averageHeartRateBpm: 143, maximumHeartRateBpm: 161, elevationGainMeters: 12, paceSecondsPerKm: 300 } };
function client(answer = {}) {
  const calls = [];
  const query = (call) => { const q = { eq: (k, v) => { call.where[k] = v; return q; }, setHeader: (_k, v) => { call.auth = v; return q; }, maybeSingle: () => q, then: (r, x) => Promise.resolve(answer[call.kind] ?? { data: call.kind === "select" ? null : undefined, error: null }).then(r, x) }; return q; };
  return { calls, from: (table) => { const start = (kind, body, options) => { const call = { table, kind, body, options, where: {} }; calls.push(call); return query(call); }; return { select: (c) => start("select", c), upsert: (b, o) => start("upsert", b, o) }; } };
}
test("before the migration there is no table: one answer is enough, nothing is stored and the import goes on", async () => {
  const c = client({ select: { data: null, error: { code: "PGRST205" } } }), rows = [{ origin: "screenshot", details: { v: 1, averageHeartRateBpm: 143 } }];
  assert.equal(await saveRunDetails(c, "u", "a", rows, "Bearer t"), "unavailable");
  assert.equal(await saveRunDetails(c, "u", "a", rows, "Bearer t"), "unavailable");
  const loaded = await loadRunDetails(c, garmin, "Bearer t");
  assert.equal(c.calls.length, 1);
  assert.deepEqual(loaded.charts.heartRate, { kind: "average", origin: "recorded", value: 143, maximum: 161 }, "the Garmin summary is there already");
  assert.deepEqual(recordedSummary({ ...garmin, providerDetails: undefined }), null);
});
test("own row per origin, pinned session, and no failure reaches the import", async () => {
  const rows = [{ origin: "screenshot", details: { v: 1, averageHeartRateBpm: 143 } }], c = client({ select: { data: { details: { v: 1, elevationGainMeters: 9 } }, error: null } });
  assert.equal(await saveRunDetails(c, "u", "a", rows, "Bearer t"), "saved");
  assert.deepEqual(c.calls[1].body, { user_id: "u", activity_id: "a", origin: "screenshot", details: { v: 1, averageHeartRateBpm: 143, elevationGainMeters: 9 } });
  assert.ok(c.calls.every((x) => x.auth === "Bearer t"));
  assert.equal(await saveRunDetails(client(), "u", "a", [{ origin: "recorded", details: { v: 1, averageHeartRateBpm: 143 } }], "Bearer t"), "failed", "a browser sends no recording");
  assert.equal(await saveRunDetails(client({ select: { data: null, error: { code: "XX000" } } }), "u", "a", rows, "Bearer t"), "failed");
  assert.equal(await saveRunDetails({ from() { throw new Error("offline"); } }, "u", "a", rows, "Bearer t"), "failed");
});
test("extended values never travel with the EXP request", () => {
  const activity = { ...garmin, source: "screenshot", sourceKey: "screenshot:v2:x", xp: 0, notes: "", validationStatus: "user_confirmed" };
  assert.deepEqual(activityAwardBody({ ...activity, runDetails: [{ origin: "screenshot", details: { v: 1, averageHeartRateBpm: 143 } }] }), activityAwardBody(activity));
});
test("run view: lines only for a recording, gaps stay open, zones as bars, splits as a table, averages nowhere else", async () => {
  const { chartsHtml, hasRunCharts } = await loadRunChartsView(), run = { durationSeconds: 180, distanceKm: 0.56 };
  const watch = runCharts(run, [{ origin: "recorded", details: { v: 1, series: { ...series, meters: [0, 190, 380, 560] } } }]), html = chartsHtml(watch);
  assert.equal(html.match(/<svg/g).length, 2);
  assert.match(html, /Herzfrequenz im Verlauf: von 98 bpm bis 145 bpm/);
  assert.equal(/d="([^"]+)" class="is-coral"/.exec(html)[1].match(/M/g).length, 2, "the line is interrupted where the recording is");
  const shot = runCharts(run, [{ origin: "screenshot", details: { v: 1, averageHeartRateBpm: 143, zones: [{ zone: 2, sharePercent: 34 }], splits: [{ index: 1, paceSecondsPerKm: 312, meters: 1000, seconds: 312, averageHeartRateBpm: 139 }, { index: 2, paceSecondsPerKm: 305 }] } }]), view = chartsHtml(shot);
  assert.doesNotMatch(view, /<svg/, "splits and averages give no line"); assert.match(view, /Kilometersplits/); assert.match(view, /34.%/); assert.match(view, /<td>–<\/td>/); assert.match(view, /keiner Zone zugeordnet/);
  assert.equal(hasRunCharts(runCharts(run, [{ origin: "recorded", details: { v: 1, averageHeartRateBpm: 143 } }])), false);
});
test("the storage is only a proposal and no production migration", () => {
  assert.match(readFileSync("supabase/proposals/activity_run_details.sql", "utf8"), /^-- PROPOSAL ONLY/);
  assert.doesNotMatch(readFileSync("supabase/production-migrations.json", "utf8"), /run_details/);
});
