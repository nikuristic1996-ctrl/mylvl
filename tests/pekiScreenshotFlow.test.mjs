// Order 83624: the whole way of a run, screenshot text → confirmed values → stored row → Edge Function read → weekly decision, for
// every app whose screens are read. The same training must give the same plan whatever recorded it. Synthetic data only.
import assert from "node:assert/strict";
import test from "node:test";
import { averageFromSplits, hardZoneShare } from "../shared/domain/activity/runDetails.ts";
import { TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { performanceReview, runFacts, TREND_ALL_APPROVALS } from "../shared/domain/peki/scientific/performanceTrend.ts";
import { pekiAddDays } from "../shared/domain/peki/pekiRunEligibility.ts";
import { importRunDetails, manualRunDetails } from "../src/features/import/importRunDetails.ts";
import { analyzeFiles } from "../src/features/import/screenshotBundle.ts";
import { parseActivityScreenshotDetailed } from "../src/features/import/screenshotOcr.ts";
import { saveRunDetails } from "../src/services/runDetails.ts";
import { scientificDeps } from "../supabase/functions/peki-scientific/handler.ts";
import { sourceCourse } from "./support/pekiSourceCourse.mjs";

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`, prime = (s) => clock(s).replace(":", "'") + '"';
/** Text of the screens of one run, arranged as the apps do (same labels as tests/ocr-real/appScenarios.mjs). `v`: km, seconds, hr, max, climb. */
const APPS = {
  // Screens with no maximum: it stays unknown unless the runner types it in.
  "Apple Fitness": (v) => [`Outdoor Run\nWorkout Details\nWorkout Time Distance\n${clock(v.seconds)} ${v.km}KM\nElevation Gain\n${v.climb}M\nAvg. Pace Avg. Heart Rate\n${prime(v.seconds / v.km)}/KM ${v.hr}BPM`,
    `Heart Rate\n${v.hr} BPM AVG\n` + v.zones.map((s, i) => `Zone ${i + 1} ${clock(s)} ${100 + i * 15}-${114 + i * 15}BPM`).join("\n")],
  Strava: (v) => [`Afternoon Run\nDistance ${v.km} km\nAvg Pace ${clock(v.seconds / v.km)} /km\nMoving Time ${clock(v.seconds)}\nElevation Gain ${v.climb} m\nAvg Heart Rate ${v.hr} bpm`,
    "Heart Rate Zones\n" + v.zones.map((s, i) => `Z${i + 1} ${clock(s)}`).join("\n")],
  "Garmin Connect": (v) => [`Running\nDistance ${v.km} km\nTotal Time ${clock(v.seconds)}\nAvg Pace ${clock(v.seconds / v.km)} /km\nAvg Heart Rate ${v.hr} bpm\nMax Heart Rate ${v.max} bpm\nTotal Ascent ${v.climb} m`,
    "Time in Heart Rate Zones\n" + v.zones.map((s, i) => `Zone ${i + 1} ${clock(s)}`).join("\n")],
  // Apple Health shows neither zones nor climb: what is missing stays missing.
  "Apple Health": (v) => [`Running\nDuration ${clock(v.seconds)}\nDistance ${v.km} km\nAvg. Heart Rate ${v.hr} BPM`],
};
const WITHOUT_MAXIMUM = ["Apple Fitness", "Strava", "Apple Health"];
/** What the import page hands over after the confirmation. */
async function confirmed(app, v) {
  const files = APPS[app](v).map((text, i) => new File([text], i + ".png"));
  const batch = await analyzeFiles(files, () => {}, new AbortController().signal, async (f) => { const rawText = await f.text(), report = parseActivityScreenshotDetailed(rawText); /* the maximum is read from the layout of the picture, not from the text */ const draft = { ...report.draft, ...(/Max Heart Rate/.test(rawText) ? { maxHeartRate: String(v.max) } : {}) }; return { rawText, report: { ...report, draft }, draft, confidence: 90 }; });
  assert.deepEqual(batch.conflicts, [], app);
  return importRunDetails(batch.result.draft, batch.lines, () => "recognized").runDetails;
}
/** The table of the proposal with its owner rule, for the browser (save) and the Edge Function (read). */
function table(rows = []) {
  const from = (user) => () => {
    const where = {}; let write;
    const q = { select: () => q, eq: (k, x) => { where[k] = x; return q; }, in: (k, x) => { where[k] = x; return q; }, gte: () => q, order: () => q, limit: () => q, setHeader: () => q,
      upsert: (body) => { write = body; return q; }, maybeSingle: () => Promise.resolve({ data: found()[0] ?? null, error: null }),
      then: (ok, no) => Promise.resolve(write ? (put(write), { data: null, error: null }) : { data: found(), error: null }).then(ok, no) };
    const found = () => rows.filter((r) => r.user_id === user && Object.entries(where).every(([k, x]) => Array.isArray(x) ? x.includes(r[k]) : r[k] === x));
    const put = (body) => { const known = rows.find((r) => r.activity_id === body.activity_id && r.origin === body.origin); if (known) Object.assign(known, body); else rows.push({ ...body }); };
    return q;
  };
  return { rows, as: (user) => ({ from: from(user) }) };
}
const serverRead = (client, user) => scientificDeps(client, () => client, user, () => new Date("2027-03-01T12:00:00Z"), () => "x").readRunDetails("2026-01-01T00:00:00.000Z");

const VALUES = { km: 8.4, seconds: 3024, hr: 148, max: 168, climb: 45, zones: [200, 1000, 1400, 300, 124] };
test("every app: the values the runner confirmed are the values the server reads", async () => {
  for (const app of Object.keys(APPS)) {
    const db = table(), rows = await confirmed(app, VALUES);
    assert.equal(await saveRunDetails(db.as("runner"), "runner", "run-1", rows, "Bearer t"), "saved", app);
    const [stored] = (await serverRead(db.as("runner"), "runner")).get("run-1");
    assert.deepEqual([stored.origin, stored.details.averageHeartRateBpm, stored.details.maximumHeartRateBpm], ["screenshot", 148, WITHOUT_MAXIMUM.includes(app) ? undefined : 168], app);
    assert.equal(stored.details.elevationGainMeters, app === "Apple Health" ? undefined : 45, app);
    assert.deepEqual(stored.details.zones?.map((z) => z.seconds), app === "Apple Health" ? undefined : VALUES.zones, app);
    assert.equal((await serverRead(db.as("somebody"), "somebody")).size, 0, "nobody else reads them");
  }
});
test("before the migration nobody has such values; any other failed read stops the review instead of looking like no data", async () => {
  const failing = (code) => { const q = new Proxy({}, { get: (_t, k) => k === "then" ? (ok) => Promise.resolve({ data: null, error: { code } }).then(ok) : () => q }); return { from: () => q }; };
  for (const code of ["42P01", "PGRST205"]) assert.equal((await serverRead(failing(code), "u")).size, 0);
  await assert.rejects(serverRead(failing("XX000"), "u"), /run_details_read_failed/);
});

const OPEN = { trendContext: () => ({ scientific: TEST_ONLY_CONTEXT, approvals: new Set(TREND_ALL_APPROVALS) }) };
/** Heart rate of week `w`; zones so that an easy run stays easy. */
const body = (w, up) => ({ hr: 150 + Math.round((up ? 1.5 : -1.5) * Math.max(0, w)), max: 172, climb: 40 });
const plain = (c) => c.rows.map(({ performance: _p, ...row }) => row), sessions = (c) => c.state.plan.weeks.flatMap((w) => w.workouts).map((u) => [u.date, u.kind, u.scientific?.durationSeconds, u.status]);
/** Every run of the course imported from `app`, stored, and read back by the handler. */
async function fromApp(app, behaviour, up, weeks) {
  const db = table(), cache = new Map();
  const read = async () => {
    const all = await serverRead(db.as("runner"), "runner");
    return { get: (id) => all.get(id) };
  };
  for (let w = 1; w <= weeks; w += 1) { const b = body(w, up); cache.set(w, await confirmed(app, { ...VALUES, ...b })); }
  // The course names its runs a<week>-<session>; the row is written when the run is imported.
  const course = await sourceCourse("screenshot", behaviour, { weeks, trend: { ...OPEN, readRunDetails: read }, imported: (w, id) => saveRunDetails(db.as("runner"), "runner", id, cache.get(w), "Bearer t") });
  return course;
}
for (const [behaviour, up] of [["full", true], ["more", false], ["more", true]]) test(`${behaviour}, heart rate ${up ? "rising" : "falling"}: watch, Apple Fitness, Strava, Garmin and Apple Health screenshots give the same decisions and the same plan`, async () => {
  const weeks = 7, same = async (maximum) => {
    const watch = await sourceCourse("garmin", behaviour, { weeks, trend: OPEN, summary: (w) => { const b = body(w, up); return { averageHeartRateBpm: b.hr, ...(maximum ? { maximumHeartRateBpm: b.max } : {}), elevationGainMeters: b.climb }; } });
    assert.deepEqual(watch.errors, []);
    return watch;
  }, full = await same(true), less = await same(false);
  assert.equal(less.rows.some((r) => r.reasons.includes("INTERNAL_LOAD_HIGH")), up, "the values reach the decision");
  for (const app of Object.keys(APPS)) {
    const watch = WITHOUT_MAXIMUM.includes(app) ? less : full;
    const shot = await fromApp(app, behaviour, up, weeks);
    assert.deepEqual(shot.errors, [], app); assert.deepEqual(plain(shot), plain(watch), app); assert.deepEqual(sessions(shot), sessions(watch), app);
  }
});

const TODAY = "2027-03-01";
test("the individual maximum and every other fact are the same for a watch, a screenshot and an own entry", () => {
  const workouts = [], plan = { weeks: [{ workouts }] }, days = [3, 6, 10, 13, 20, 27].map((d) => pekiAddDays(TODAY, -d));
  days.forEach((date, i) => workouts.push({ id: "w" + i, date, kind: i >= 4 ? "quality" : "easy", status: "completed", linkedActivityId: "r" + i }));
  const v = (i) => i >= 4 ? { averageHeartRateBpm: 165, maximumHeartRateBpm: 186 + i } : { averageHeartRateBpm: 166, maximumHeartRateBpm: 175 };
  const base = (i) => ({ id: "r" + i, type: "Running", date: days[i] + "T06:00:00.000Z", duration: 48, distance: 8, xp: 0 });
  const review = (origin) => {
    const activities = days.map((_, i) => origin === "recorded" ? { ...base(i), source: "provider", sourceKey: "garmin:" + i, validationStatus: "provider_verified", providerDetails: { dataQuality: "complete", ...v(i) } }
      : origin === "screenshot" ? { ...base(i), source: "screenshot", sourceKey: "screenshot:v2:" + i, validationStatus: "user_confirmed" } : { ...base(i), source: "manual", validationStatus: "unverified" });
    const details = origin === "recorded" ? undefined : new Map(days.map((_, i) => ["r" + i, [{ origin, details: { v: 1, ...v(i) } }]]));
    return performanceReview(runFacts({ plans: [plan], activities, details, from: "2027-01-01", today: TODAY }), TODAY);
  };
  const watch = review("recorded");
  assert.deepEqual(watch.reference, { maximum: 190, source: "observed" }); assert.equal(watch.easy.status, "repeated");
  for (const origin of ["screenshot", "entered"]) assert.deepEqual(review(origin), watch, origin);
});
test("zones and splits are read only where they say something for sure", () => {
  const zones = (...seconds) => ({ v: 1, zones: seconds.map((s, i) => ({ zone: i + 1, seconds: s })) });
  assert.equal(hardZoneShare(zones(100, 200, 300, 1500, 900), 3000, 0.5), 0.8);
  assert.equal(hardZoneShare(zones(100, 2000, 600, 200, 100), 3000, 0.5), 0.1);
  assert.equal(hardZoneShare(zones(100, 400, 600, 200, 100), 3000, 0.5), undefined, "half of the run is in no zone");
  assert.equal(hardZoneShare({ v: 1, zones: [{ zone: 4, seconds: 1600 }] }, 3000, 0.5) > 0.5, true, "enough time in zone 4 is enough");
  assert.equal(hardZoneShare(zones(3000, 3000, 0, 0, 0), 3000, 0.5), undefined, "more time than the run lasted");
  assert.equal(hardZoneShare({ v: 1, zones: [{ zone: 3, sharePercent: 40 }, { zone: 4, seconds: 1800 }] }, 3000, 0.5), 0.6, "one zone as a share, one as a time");
  const split = (index, seconds, averageHeartRateBpm) => ({ index, seconds, meters: 1000, ...(averageHeartRateBpm ? { averageHeartRateBpm } : {}) });
  assert.equal(averageFromSplits({ v: 1, splits: [split(1, 300, 140), split(2, 300, 150)] }, 610), 145);
  assert.equal(averageFromSplits({ v: 1, splits: [split(1, 300, 140), split(2, 300)] }, 610), undefined);
  assert.equal(averageFromSplits({ v: 1, splits: [split(1, 300, 140), split(3, 300, 150)] }, 610), undefined);
  assert.equal(averageFromSplits({ v: 1, splits: [split(1, 300, 140)] }, 610), undefined, "half of the run is unknown");
});
test("easy runs mostly in the own zones 4 and 5 count as too hard without a known maximum; one such run does not", () => {
  const easy = (n, details) => performanceReview(runFacts({ plans: [{ weeks: [{ workouts: Array.from({ length: n }, (_, i) => ({ id: "w" + i, date: pekiAddDays(TODAY, -2 - 4 * i), kind: "easy", status: "completed", linkedActivityId: "r" + i })) }] }],
    activities: Array.from({ length: n }, (_, i) => ({ id: "r" + i, type: "Running", date: pekiAddDays(TODAY, -2 - 4 * i) + "T06:00:00.000Z", duration: 50, distance: 8, xp: 0, source: "screenshot", sourceKey: "screenshot:v2:" + i, validationStatus: "user_confirmed" })),
    details: new Map(Array.from({ length: n }, (_, i) => ["r" + i, [{ origin: "screenshot", details }]])), from: "2027-01-01", today: TODAY }), TODAY).easy.status;
  const hard = { v: 1, zones: [{ zone: 3, seconds: 600 }, { zone: 4, seconds: 2000 }, { zone: 5, seconds: 400 }] };
  assert.deepEqual([easy(1, hard), easy(2, hard), easy(3, { v: 1, averageHeartRateBpm: 170 })], ["once", "repeated", "unknown"]);
});
test("own entry: everything is voluntary, contradictions are refused, other sports have no such values", () => {
  assert.deepEqual(manualRunDetails("Running", "", "", ""), {}); assert.deepEqual(manualRunDetails("Cycling", "140", "", "5"), {});
  assert.deepEqual(manualRunDetails("Running", "148", "", "4"), { runDetails: [{ origin: "entered", details: { v: 1, averageHeartRateBpm: 148, rpe: 4 } }] });
  assert.equal(manualRunDetails("Running", "170", "150", ""), null); assert.equal(manualRunDetails("Running", "20", "", ""), null);
});
test("past open sessions count as not done without a mark; a run imported later is offered and linked as usual", async () => {
  const { notDoneWorkouts, suggestWorkoutMatches, canLinkRun } = await import("../shared/domain/peki/pekiWorkoutMatching.ts");
  const unit = (id, back, extra = {}) => ({ id, date: pekiAddDays(TODAY, -back), kind: "easy", status: "planned", distanceKm: 8, ...extra });
  const plan = { engineVersion: "2.1.1", weeks: [{ workouts: [unit("old", 6), unit("sick", 4, { status: "missed" }), unit("yesterday", 1), unit("today", 0), unit("race", 8, { kind: "race" })] }] };
  const copy = JSON.stringify(plan), run = { id: "late", type: "Running", date: pekiAddDays(TODAY, -6) + "T06:00:00.000Z", duration: 48, distance: 8, xp: 0, source: "screenshot", sourceKey: "screenshot:v2:x", validationStatus: "user_confirmed" };
  assert.deepEqual([...notDoneWorkouts(plan, [], TODAY)], ["old"], "one day of tolerance, no race, nothing already marked");
  assert.deepEqual([...notDoneWorkouts(plan, [run], TODAY)], [], "the late import waits for its link");
  assert.equal(canLinkRun(plan, [run], "late", "old", TODAY), true);
  assert.ok(JSON.stringify(suggestWorkoutMatches(plan, [run], TODAY)).includes('"old"'));
  assert.deepEqual([...notDoneWorkouts({ ...plan, engineVersion: "1.1.0" }, [], TODAY)], [], "a plan of the old engine, the marathon plan included, looks as before");
  assert.equal(JSON.stringify(plan), copy);
});
