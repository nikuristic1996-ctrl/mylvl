// Order 83623, section 7: the binding comparison cases of the longer-term performance trend. Synthetic data, test-only context;
// in production and in the pilot the trend is closed and changes nothing.
import assert from "node:assert/strict";
import test from "node:test";
import { pekiAddDays } from "../shared/domain/peki/pekiRunEligibility.ts";
import { PRODUCTION_CONTEXT, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { chanceOfOrder, internalLoad, performanceReview, performanceTrend, runFacts, TREND_ALL_APPROVALS, TREND_DOCUMENTED_APPROVALS, TREND_DRAFT, trendOpen } from "../shared/domain/peki/scientific/performanceTrend.ts";
import { sourceCourse } from "./support/pekiSourceCourse.mjs";

const TODAY = "2027-03-01";
/** Easy runs every five days, the newest yesterday. `values`: [minutes per km, heart rate, rpe, extra]. */
const easy = (values, km = 8) => values.map(([pace, heartRate, rpe, extra = {}], i) => ({ id: "r" + i, day: pekiAddDays(TODAY, -1 - 5 * (values.length - 1 - i)), minutes: pace * km, km, kind: "easy", demanding: false, negative: false,
  ...(heartRate ? { heartRate } : { note: "HEART_RATE_MISSING" }), ...(rpe ? { rpe } : {}), ...extra }));
const trend = (values, km) => performanceTrend(easy(values, km), "easy", TODAY);

test("closed in production and in the pilot; opens only with every approval in a synthetic context", () => {
  const all = new Set(TREND_ALL_APPROVALS);
  assert.equal(TREND_DRAFT.status, "draft"); assert.equal(TREND_DOCUMENTED_APPROVALS.size, 0);
  for (const scientific of [PRODUCTION_CONTEXT, { mode: "server_pilot", reason: "test" }]) for (const approvals of [undefined, all]) assert.equal(trendOpen({ scientific, approvals }), false);
  assert.equal(trendOpen(undefined), false); assert.equal(trendOpen({ scientific: TEST_ONLY_CONTEXT }), false);
  for (const id of TREND_ALL_APPROVALS) assert.equal(trendOpen({ scientific: TEST_ONLY_CONTEXT, approvals: new Set([...all].filter((x) => x !== id)) }), false, id);
  assert.equal(trendOpen({ scientific: TEST_ONLY_CONTEXT, approvals: all }), true);
});

test("same pace and distance: the internal load makes the difference, and only within one runner", () => {
  const same = (hr, rpe) => trend([[6, 150, 4], [6, 149, 4], [6, 151, 4], ...hr.map((h) => [6, h, rpe])]);
  assert.equal(same([150, 149, 151], 4).status, "no_clear_change");
  assert.deepEqual([same([141, 142, 140], 4).status, same([141, 142, 140], 4).form], ["improved", "lower_heart_rate"]);
  assert.equal(same([159, 160, 158], 5).status, "more_strain");
  // Two runners, 130 and 165 bpm at the same pace: no absolute value puts one of them into a class.
  for (const level of [130, 165]) assert.equal(trend(Array.from({ length: 8 }, (_, i) => [6, level + (i % 2), 4])).status, "no_clear_change", String(level));
  assert.deepEqual(performanceReview(easy(Array.from({ length: 8 }, () => [6, 165])), TODAY).easy.status, "unknown", "without an own reference no easy run is called too hard");
});

test("better pace at a comparable internal load", () => {
  const t = trend([[6.1, 148, 4], [6.15, 149, 4], [6.1, 147, 4], [5.85, 148, 4], [5.8, 148, 4], [5.82, 147, 4]]);
  assert.deepEqual([t.basis, t.status, t.form], ["heart_rate", "improved", "faster"]); assert.ok(t.change.paceShare < -0.03);
  const pushed = trend([[6.1, 140, 4], [6.15, 141, 4], [6.1, 139, 4], [5.85, 150, 6], [5.8, 151, 6], [5.82, 150, 6]]);
  assert.notEqual(pushed.status, "improved", "faster only because of more effort is no improvement");
});

test("falling heart rate at a comparable performance, until the feedback says otherwise", () => {
  const values = [[6, 152, 4], [6.02, 151, 4], [5.98, 152, 4], [6, 151, 4], [6, 145, 4], [6.01, 144, 4], [5.99, 145, 4], [6, 143, 4]];
  assert.deepEqual([trend(values).status, trend(values).form], ["improved", "lower_heart_rate"]);
  // Lower heart rate, but it felt clearly harder: conflicting signals give no result in either direction.
  const felt = trend(values.map((v, i) => i < 4 ? v : [v[0], v[1], 7]));
  assert.equal(felt.status, "unclear"); assert.ok(felt.notes.includes("RPE_DISAGREES"));
  const tired = trend(values.map((v, i) => i < 6 ? v : [...v.slice(0, 3), { negative: true }]));
  assert.equal(tired.status, "unclear"); assert.ok(tired.notes.includes("FEEDBACK_NEGATIVE"));
});

test("one bad or one outstanding day decides nothing, however far it lies off", () => {
  const level = Array.from({ length: 7 }, (_, i) => [6, 148 + (i % 3), 4]);
  for (const outlier of [[6, 175, 9], [6, 120, 2], [6.4, 165, 8], [5.6, 130, 3]]) for (let at = 0; at < 8; at += 1) {
    const values = [...level]; values.splice(at, 0, outlier);
    assert.equal(trend(values).status, "no_clear_change", `${outlier} at ${at}`);
  }
  const review = performanceReview(easy([...level.slice(0, 6), [6, 175, 9]]), TODAY, { enteredMaximum: 190 });
  assert.equal(review.easy.status, "once"); assert.equal(internalLoad(review), "open");
});

test("repeated hard easy runs and bad answers speak against an extra step and never open one", () => {
  const review = performanceReview(easy([[6, 148, 4], [6, 149, 4], [6, 148, 4], [6, 147, 4], [6, 170, 8], [6, 171, 8]]), TODAY, { enteredMaximum: 190 });
  assert.equal(review.easy.status, "repeated"); assert.equal(internalLoad(review), "strained");
  const improved = performanceReview(easy([[6.1, 150], [6.1, 151], [6.1, 150], [5.8, 149], [5.8, 150], [5.8, 149]]), TODAY);
  assert.equal(internalLoad(improved), "improved");
  assert.equal(internalLoad({ ...improved, easy: review.easy }), "strained", "a good trend never outweighs easy runs that were too hard");
});

test("without a heart rate the same question is asked with RPE; without both nothing is said and nothing is required", () => {
  const t = trend([[6.1, 0, 4], [6.15, 0, 4], [6.1, 0, 5], [5.85, 0, 4], [5.8, 0, 4], [5.82, 0, 4]]);
  assert.deepEqual([t.basis, t.status, t.form], ["effort", "improved", "faster"]);
  assert.equal(trend([[6, 0, 3], [6, 0, 4], [6, 0, 3], [6, 0, 6], [6, 0, 5], [6, 0, 6]]).status, "more_strain");
  assert.deepEqual([trend([[6.1], [6.1], [6.1], [5.8], [5.8], [5.8]]).basis, trend([[6.1], [6.1], [6.1], [5.8], [5.8], [5.8]]).status], ["none", "too_few"], "pace alone is external load");
});

test("five runs are too few; ten of the same kind within eight weeks are enough", () => {
  const values = Array.from({ length: 12 }, (_, i) => [6, i < 7 ? 152 : 143, 4]);
  for (const n of [0, 1, 4, 5]) assert.equal(trend(values.slice(12 - n)).status, "too_few", String(n));
  assert.equal(trend(values).runs.length, 10);
  assert.ok(chanceOfOrder([1, 2, 3, 4, 5], 2) > 0.05 && chanceOfOrder([1, 2, 3, 4, 5, 6], 3) === 0.05 && chanceOfOrder([5, 5, 5, 5, 5, 5], 3) === 1);
});

test("only comparable runs count: no longer, hillier, demanding or much faster ones, and never across a break", () => {
  const base = easy([[6, 152, 4], [6, 151, 4], [6, 152, 4], [6, 143, 4], [6, 142, 4], [6, 143, 4]]);
  const change = (i, patch) => performanceTrend(base.map((f, j) => j === i ? { ...f, ...patch } : f), "easy", TODAY).status;
  assert.equal(performanceTrend(base, "easy", TODAY).status, "improved");
  assert.equal(change(0, { minutes: 120, km: 20 }), "too_few"); assert.equal(change(0, { demanding: true }), "too_few"); assert.equal(change(0, { km: 9.5 }), "too_few"); assert.equal(change(0, { kind: "long" }), "too_few");
  assert.equal(performanceTrend(base.map((f, i) => ({ ...f, climbPerKm: i ? 4 : 30 })), "easy", TODAY).status, "too_few");
  assert.ok(performanceTrend(base, "easy", TODAY).notes.includes("CLIMB_UNKNOWN"));
  const broken = base.map((f, i) => i < 3 ? { ...f, day: pekiAddDays(f.day, -14) } : f), t = performanceTrend(broken, "easy", TODAY);
  assert.equal(t.status, "too_few"); assert.ok(t.notes.includes("BREAK_IN_BETWEEN"));
});

test("contradicting or implausible measurements are left out and named", () => {
  const plan = { weeks: [] }, at = (i) => pekiAddDays(TODAY, -1 - 5 * (5 - i)) + "T06:00:00.000Z";
  const shot = (i) => ({ id: "s" + i, type: "Running", date: at(i), duration: 48, distance: 8, xp: 0, source: "screenshot", sourceKey: "screenshot:v2:" + i, validationStatus: "user_confirmed" });
  const facts = (rows) => runFacts({ plans: [plan], activities: Array.from({ length: 6 }, (_, i) => shot(i)), details: new Map(rows), from: "2027-01-01", today: TODAY });
  const hr = (v, origin = "screenshot", rest = {}) => ({ origin, details: { v: 1, averageHeartRateBpm: v, ...rest } });
  const f = facts([["s0", [hr(150), hr(166, "entered")]], ["s1", [hr(150), hr(152, "entered")]], ["s2", [hr(20)]], ["s3", [hr(150, "screenshot", { maximumHeartRateBpm: 140 })]], ["s4", [{ origin: "entered", details: { v: 1, rpe: 9 } }]]]);
  assert.deepEqual(f.map((x) => [x.heartRate, x.note]), [[undefined, "HEART_RATE_SOURCES_DIFFER"], [150, undefined], [undefined, "HEART_RATE_MISSING"], [undefined, "HEART_RATE_MISSING"], [undefined, "HEART_RATE_MISSING"], [undefined, "HEART_RATE_MISSING"]]);
  assert.deepEqual([f[4].rpe, f[4].negative], [9, true], "an effort named for a run without a planned session counts");
  // An easy run with a low heart rate and RPE 8, or the other way round, says nothing about that run.
  const mixed = performanceReview(easy([[6, 120, 8], [6, 172, 3]]), TODAY, { enteredMaximum: 190 });
  assert.deepEqual([mixed.easy.status, mixed.easy.disagree.length], ["none", 2]);
});

test("the own maximum needs two hard sessions; one peak or easy running gives none", () => {
  const hard = (i, maximumHeartRate) => ({ id: "h" + i, day: pekiAddDays(TODAY, -20 - 7 * i), minutes: 50, km: 9, kind: "quality", demanding: true, negative: false, maximumHeartRate });
  const runs = easy([[6, 165, 0], [6, 166, 0]]);
  assert.equal(performanceReview([...runs, hard(1, 205)], TODAY).reference, null);
  const review = performanceReview([...runs, hard(1, 205), hard(2, 186), hard(3, 184)], TODAY);
  assert.deepEqual(review.reference, { maximum: 186, source: "observed" }, "the single peak of 205 is not used"); assert.equal(review.easy.status, "repeated");
});

// --- The real server path: create, run, weekly review, plan check, for every source. --------------------------------------
const OPEN = { trendContext: () => ({ scientific: TEST_ONLY_CONTEXT, approvals: new Set(TREND_ALL_APPROVALS) }) };
/** Heart rate for every run of a course. The body adapts: about 1 % fewer beats a week; `up`: the other way round. */
const beats = (up) => ({ get: (id) => { const week = /^a(\d+)-/.exec(id)?.[1]; return [{ origin: "screenshot", details: { v: 1, averageHeartRateBpm: 150 + (up ? 1.5 : -1.5) * Number(week ?? 0) } }]; } });
const plain = (course) => course.rows.map(({ performance: _p, ...row }) => row);
const units = (c) => c.state.plan.weeks.flatMap((w) => w.workouts).map((w) => [w.date, w.kind, w.scientific?.durationSeconds, w.status]);
const withBeats = (source, behaviour, details, weeks = 8) => sourceCourse(source, behaviour, { weeks, trend: { ...OPEN, readRunDetails: async () => details } });
const kinds = (c) => c.rows.map((r) => r.decision === "–" ? r.reasons[0] : r.decision), total = (c) => c.rows.reduce((n, r) => n + r.planned, 0);

for (const source of ["garmin", "screenshot", "manual", "mixed", "all"]) test(`${source}: a rising internal load holds the planned increase, a falling one leaves the plan as it is; no heart rate changes nothing`, async () => {
  const closed = await sourceCourse(source, "full", { weeks: 8 }), none = await withBeats(source, "full", new Map()), falling = await withBeats(source, "full", beats(false)), rising = await withBeats(source, "full", beats(true));
  for (const c of [closed, none, falling, rising]) assert.deepEqual(c.errors, []);
  assert.ok(closed.rows.every((r) => r.performance === undefined), "closed: not even calculated");
  for (const c of [none, falling]) { assert.deepEqual(plain(c), plain(closed)); assert.deepEqual(units(c), units(closed)); }
  const held = rising.rows.filter((r) => r.decision === "hold" && r.reasons.includes("INTERNAL_LOAD_HIGH"));
  assert.ok(held.length > 0, JSON.stringify(kinds(rising))); assert.ok(total(rising) < total(closed), "the increase waits");
  assert.ok(rising.rows[0].decision !== "hold" && held.every((r) => r.week >= 3), "never from the first runs");
});
test("the heart rate of a watch alone, without a stored row, reaches the decision", async () => {
  const course = await sourceCourse("garmin", "full", { weeks: 8, trend: OPEN, summary: (week) => ({ averageHeartRateBpm: 150 + Math.round(1.5 * Math.max(0, week)) }) });
  assert.deepEqual(course.errors, []); assert.ok(course.rows.some((r) => r.reasons.includes("INTERNAL_LOAD_HIGH")), JSON.stringify(kinds(course)));
});
test("repeatedly more than planned: it raises the plan only with an improved internal load, never by distance alone", async () => {
  const flat = { get: () => [{ origin: "screenshot", details: { v: 1, averageHeartRateBpm: 148 } }] };
  const closed = await sourceCourse("screenshot", "more", { weeks: 8 }), same = await withBeats("screenshot", "more", flat), better = await withBeats("screenshot", "more", beats(false)), worse = await withBeats("screenshot", "more", beats(true));
  for (const c of [closed, same, better, worse]) assert.deepEqual(c.errors, []);
  assert.ok(kinds(closed).includes("more")); assert.ok(!kinds(same).includes("more"), JSON.stringify(kinds(same))); assert.ok(same.rows.some((r) => r.reasons.includes("MORE_NOT_CONFIRMED")));
  assert.ok(kinds(better).includes("more"), JSON.stringify(kinds(better))); assert.ok(!kinds(worse).includes("more")); assert.ok(worse.rows.some((r) => r.reasons.includes("INTERNAL_LOAD_HIGH")));
  assert.ok(total(same) <= total(closed) && total(worse) <= total(closed));
});
test("reductions and the way back come first and at the same time, whatever the heart rate says", async () => {
  for (const behaviour of ["tired", "pain", "pause", "incomplete", "missedOne"]) for (const up of [false, true]) {
    const closed = await sourceCourse("mixed", behaviour, { weeks: 8 }), open = await withBeats("mixed", behaviour, beats(up));
    assert.deepEqual(open.errors, [], behaviour);
    const first = closed.rows.findIndex((r) => ["reduce", "rebuild"].includes(r.decision) || ["reduce", "rebuild"].includes(r.reasons[0]));
    if (first < 0) continue;
    assert.equal(kinds(open)[first], kinds(closed)[first], `${behaviour}, ${up ? "rising" : "falling"}: week ${first + 1}`);
  }
});
