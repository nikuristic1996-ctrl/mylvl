// Preview simulation: hypothetical course of a whole preparation for preview-only accounts (shared/domain/peki/scientific/simulation.ts).
// Synthetic data only: no network, no Supabase project, no production data.
import { planEstimate } from "../shared/domain/peki/scientific/trainingPace.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { handleScientificAction } from "../shared/domain/peki/scientific/server.ts";
import * as simulation from "../shared/domain/peki/scientific/simulation.ts";
import { SCIENTIFIC_ENGINE_VERSION } from "../shared/domain/peki/scientific/config.ts";
import { pekiAddDays, pekiLocalDay, pekiMondayOf } from "../shared/domain/peki/pekiRunEligibility.ts";
import { createScientificDb } from "./support/scientificDbFake.mjs";

const USER = "00000000-0000-4000-8000-0000000000c7", NOW = "2027-01-04T18:00:00.000Z", TODAY = "2027-01-04", RACE = "2027-05-02";
const SCENARIOS = ["optimal", "realistic", "break"];
/** Six regular weeks (4 runs: 45/45/40/80 min at 6:30 min/km). */
const runs = Array.from({ length: 6 }, (_, w) => [[1, 45], [2, 45], [4, 40], [6, 80]].map(([d, minutes]) => ({ id: `r${w}-${d}`, type: "running", date: pekiAddDays(TODAY, -7 * (w + 1) + d) + "T05:00:00.000Z",
  duration: minutes, distance: Math.round(minutes * 6000 / 390) / 100, source: "screenshot", validationStatus: "user_confirmed" }))).flat();
const profile = (o = {}) => ({ eventName: "Synthetic", eventDate: RACE, distanceKm: 42.195, experience: "experienced", trainingDays: [0, 2, 3, 5], longRunDay: 0, currentWeeklyKm: 0, recentLongestKm: 0, goalTimeMinutes: 260,
  performanceResults: [{ distanceKm: 21.0975, timeMinutes: 125, date: "2026-12-20", kind: "race_best", source: "self_reported" }], ...o });
function world() { return createScientificDb({ userId: USER, now: () => NOW, activities: runs }); }
const snapshot = (db) => JSON.stringify([db.state, db.activities, db.links, [...db.previews], db.health, db.writes, db.settings, [...db.access]]);
/** Every write path throws, so a single attempt would be noticed. */
const readOnly = (db, access = { mode: "off", granted: false, optedIn: false, previewOnly: true }) => {
  const never = (name) => async () => { throw new Error("write attempted: " + name); };
  return { ...db.deps(), readAccess: async () => access, storePreview: never("storePreview"), commit: never("commit"), recordHealth: never("recordHealth"), confirmHealth: never("confirmHealth") };
};
const ask = (scenario, o = {}) => ({ action: "preview", kind: "create", requestId: "req-simulate-1", clientEngine: SCIENTIFIC_ENGINE_VERSION, profile: profile(), ...(scenario ? { simulation: scenario } : {}), ...o });
const results = {};
const course = async (scenario) => results[scenario] ??= (await handleScientificAction(ask(scenario), readOnly(world()))).body;

test("simulation: every scenario runs through without a single write and comes back as a marked display copy", async () => {
  const db = world(), before = snapshot(db);
  for (const scenario of SCENARIOS) {
    const { status, body } = await handleScientificAction(ask(scenario), readOnly(db));
    assert.equal(status, 200, JSON.stringify(body).slice(0, 300));
    assert.deepEqual([body.status, body.readOnly, body.simulated, body.simulation.scenario, body.requestId], ["preview", true, true, scenario, undefined]);
    // Nothing that could be mistaken for a plan of the runner: no id, no history, no links, no completed units, no feedback.
    assert.deepEqual([body.plan.planId, body.plan.adjustments], [undefined, []]);
    assert.ok(body.plan.weeks.flatMap((w) => w.workouts).every((w) => w.status === "planned" && !("linkedActivityId" in w) && !("feedback" in w)));
    assert.ok(!JSON.stringify(body).includes("simulated-"), "no invented run leaves the server");
    assert.deepEqual(body.simulation.weeks.flatMap((w) => w.held).filter((x) => x.startsWith("SERVER_REFUSED")), [], "no change of the engine was refused by its own validator");
  }
  assert.equal(snapshot(db), before);
});

test("simulation: develops the plan week by week; the base plan keeps the rules of today", async () => {
  const base = (await handleScientificAction(ask(), readOnly(world()))).body, optimal = await course("optimal");
  assert.equal(base.simulated, undefined);
  const first = (plan) => plan.weeks[0].workouts.map((w) => [w.date, w.scientific?.templateId, w.scientific?.durationSeconds]);
  assert.deepEqual(first(optimal.plan).map((x) => x[0]), first(base.plan).map((x) => x[0]), "same training days");
  assert.equal(base.plan.scientific.development, undefined, "the development plan is open in the simulation only");
  const { weeks, summary } = optimal.simulation;
  assert.equal(weeks.length, optimal.plan.weeks.length);
  // The invented runs count as evidence for the engine: otherwise it would see an interruption after four weeks.
  assert.ok(weeks.slice(1, -1).every((w) => w.load >= summary.firstWeekMinutes * 0.9), JSON.stringify(weeks.map((w) => w.load)));
  assert.equal(summary.doneSessions, summary.sessions);
  assert.ok(summary.adjustments >= 2 && summary.reductions === 0 && summary.highestWeekMinutes > summary.firstWeekMinutes && summary.longestLongMinutes > summary.firstLongMinutes, JSON.stringify(summary));
  assert.ok(new Set(weeks.flatMap((w) => w.quality.map((q) => q.template))).size >= 5, "different kinds of quality");
  // Every week has a time and a distance, and they belong together (walking to fast running).
  assert.ok(weeks.every((w) => w.km > 0 && w.minutes / w.km > 4 && w.minutes / w.km < 12));
  // No better result is invented: the old performance only ages.
  assert.equal(optimal.plan.scientific.development.performances.length, 0);
  assert.equal(optimal.plan.scientific.development.pacing.confidence, "historic");
});

test("simulation: realistic course – about 90 % of the units, misses wander over the week, no lasting reduction", async () => {
  const { weeks, summary } = (await course("realistic")).simulation;
  const share = summary.doneSessions / summary.sessions;
  assert.ok(share >= 0.86 && share <= 0.94, String(share));
  assert.ok(weeks.some((w) => w.longMinutes > 0 && w.doneLongMinutes === 0) && weeks.some((w) => w.doneSessions < w.sessions && w.doneLongMinutes > 0), "long runs and other units");
  assert.equal(summary.reductions, 0);
});

test("simulation: break – three whole weeks without a run, no check during it, careful return below the earlier load", async () => {
  const { simulation: { weeks, pause, summary }, plan } = await course("break"), off = weeks.filter((w) => w.paused);
  assert.equal(off.length, 3);
  assert.deepEqual([pause.from, pause.to], [off[0].from, pekiAddDays(off[2].from, 6)]);
  assert.ok(off.every((w) => w.doneSessions === 0 && w.doneMinutes === 0) && off.slice(0, 2).every((w) => w.steps.length === 0));
  const i = weeks.indexOf(off[2]), earlier = weeks[i - 3].minutes;
  assert.ok(off[2].steps.some((s) => s.decision === "rebuild" && s.reasons.includes("HEALTHY_BREAK")), "first check on the Monday of the return");
  assert.ok(weeks[i + 1].minutes <= 0.6 * earlier && weeks[i + 1].quality.length === 0, "start of the rebuild");
  assert.ok(Math.max(...weeks.slice(i + 2).map((w) => w.minutes)) > weeks[i + 2].minutes, "and it grows again");
  // Planned but never run: the weeks of the break count in no total and in no peak.
  const run = weeks.filter((w) => !w.paused), sum = (f) => run.reduce((s, w) => s + f(w), 0);
  assert.equal(summary.totalMinutes, sum((w) => w.minutes)); assert.equal(summary.doneMinutes, sum((w) => w.doneMinutes));
  // The page adds up the same kilometres as the summary (each week with the paces it was planned with).
  const shown = planEstimate({ ...plan, weeks: plan.weeks.filter((w) => w.startsOn < pause.from || w.startsOn > pause.to) }, weeks).total();
  assert.ok(Math.abs(shown.km - summary.totalKm) <= 0.02 * summary.totalKm, `${shown.km} / ${summary.totalKm}`);
  // Three weeks off make the estimate more careful, not a different runner.
  assert.ok(summary.goalEnd.estimate.minutes <= summary.goalStart.estimate.minutes * 1.08, `${summary.goalStart.estimate.minutes} → ${summary.goalEnd.estimate.minutes}`);
  assert.equal(summary.highestWeekMinutes, Math.max(...run.map((w) => w.minutes))); assert.equal(summary.longestLongMinutes, Math.max(...run.map((w) => w.longMinutes)));
});

test("simulation: the same data always give the same course", async () => {
  assert.deepEqual((await handleScientificAction(ask("realistic"), readOnly(world()))).body.simulation, (await course("realistic")).simulation);
});

test("simulation: only for preview-only access; the synthetic approvals never reach a request of the pilot", async () => {
  const off = await handleScientificAction(ask("optimal"), readOnly(world(), { mode: "off", granted: false, optedIn: false }));
  assert.deepEqual([off.status, off.body.error], [403, "not_enabled"]);
  const db = world(); db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true);
  const pilot = await handleScientificAction(ask("optimal"), db.deps());
  assert.deepEqual([pilot.status, pilot.body.error, db.previews.size], [400, "invalid_request", 0]);
  for (const value of ["", "all", true, null, { scenario: "optimal" }]) assert.equal((await handleScientificAction(ask(undefined, { simulation: value }), readOnly(world()))).body.error, "invalid_simulation");
  for (const kind of ["progression", "basis_review", "pace_update", "revision"]) assert.equal((await handleScientificAction({ ...ask("optimal"), kind }, readOnly(world()))).body.error, "preview_only");
  // Directly after a simulation in the same process, a real pilot account is as locked as before.
  await course("optimal");
  const call = (body) => handleScientificAction({ clientEngine: SCIENTIFIC_ENGINE_VERSION, requestId: "req-pilot-0001", ...body }, db.deps());
  assert.equal((await call({ action: "preview", kind: "create", profile: profile() })).body.status, "preview");
  assert.equal((await call({ action: "confirm" })).status, 200);
  for (const kind of ["basis_review", "progression", "pace_update"]) assert.equal((await call({ action: "preview", kind, requestId: "req-pilot-" + kind })).body.status, "locked", kind);
});

test("simulation: a saved stop blocks it like every plan, a hold allows no simulated growth", async () => {
  const stop = world(); stop.recordHealth(["medical_advice"]);
  const blocked = await handleScientificAction(ask("optimal"), readOnly(stop));
  assert.deepEqual([blocked.body.status, blocked.body.simulation, blocked.body.plan], ["blocked", undefined, undefined]);
  const hold = world(); hold.recordHealth(["illness"]);
  const held = (await handleScientificAction(ask("optimal"), readOnly(hold))).body;
  assert.ok(!held.simulation || held.simulation.weeks.every((w) => w.minutes <= held.simulation.weeks[0].minutes * 1.2), JSON.stringify(held).slice(0, 200));
});

test("simulation: too few weeks for a break are said openly, the other scenarios still work", async () => {
  const near = { profile: profile({ eventDate: "2027-02-14", distanceKm: 10, performanceResults: [] }) };
  const short = await handleScientificAction(ask("break", near), readOnly(world()));
  assert.deepEqual([short.status, short.body.error], [422, "simulation_too_short"]);
  assert.equal((await handleScientificAction(ask("optimal", near), readOnly(world()))).body.simulated, true);
});

test("simulation: the first long run of the summary is the first one planned, and none is said as none", async () => {
  const { weeks, summary } = (await course("optimal")).simulation;
  assert.deepEqual([weeks[0].longMinutes, weeks[1].longMinutes], [85, 90]);
  assert.deepEqual([summary.firstWeekMinutes, summary.firstLongMinutes, summary.longestLongMinutes], [weeks[0].minutes, 85, Math.max(...weeks.map((w) => w.longMinutes))]);
  assert.ok(summary.longestLongMinutes >= 120 && summary.longestLongMinutes <= 180);
  for (const scenario of ["realistic", "break"]) assert.equal((await course(scenario)).simulation.summary.firstLongMinutes, 85);
  // No long run at all before a near 5 km race: said as "none", never as 0 minutes.
  const near = { profile: profile({ eventDate: "2027-01-10", distanceKm: 5, goalTimeMinutes: undefined, performanceResults: [] }) };
  const none = (await handleScientificAction(ask("optimal", near), readOnly(world()))).body.simulation;
  assert.ok(none.weeks.length === 1 && none.weeks.every((w) => w.longMinutes === 0));
  assert.deepEqual([none.summary.firstLongMinutes, none.summary.longestLongMinutes], [null, null]);
});

test("simulation: at most 20 calendar weeks – longer ones are refused as a whole before anything is calculated, the base plan has no limit", async () => {
  const until = (weeks) => profile({ eventDate: pekiAddDays(TODAY, 7 * weeks - 1) }); // Sunday of the last week
  const full = (await handleScientificAction(ask("optimal", { profile: until(20) }), readOnly(world()))).body;
  assert.deepEqual([full.simulated, full.simulation.weeks.length, full.plan.weeks.length], [true, 20, 20]);
  for (const scenario of SCENARIOS) {
    const { status, body } = await handleScientificAction(ask(scenario, { profile: until(21) }), readOnly(world()));
    assert.deepEqual([status, body], [422, { error: "simulation_too_long", weeks: 21, maxWeeks: 20 }]);
  }
  const base = (await handleScientificAction(ask(undefined, { profile: until(79) }), readOnly(world()))).body;
  assert.deepEqual([base.status, base.plan.weeks.length], ["preview", 79]);
  const calls = [], input = { profile: until(79), activities: runs, health: { open: [], closed: {} }, now: NOW, scenario: "optimal" };
  assert.equal((await simulation.simulateTraining(input, async (b) => { calls.push(b); throw new Error("calculated"); })).error, "simulation_too_long");
  assert.deepEqual(calls, []);
  // A saved stop still comes first.
  const stop = world(); stop.recordHealth(["medical_advice"]);
  assert.equal((await handleScientificAction(ask("optimal", { profile: until(21) }), readOnly(stop))).body.status, "blocked");
});

test("simulation: with a shorter preparation the break starts earlier and four weeks remain after it", async () => {
  for (const [weeks, before] of [[12, 5], [11, 4], [8, 1]]) {
    const { simulation: s } = (await handleScientificAction(ask("break", { profile: profile({ eventDate: pekiAddDays(TODAY, 7 * weeks - 1) }) }), readOnly(world()))).body;
    assert.deepEqual([s.weeks.length, s.weeks.findIndex((w) => w.paused), s.weeks.filter((w) => w.paused).length, s.pause.from], [weeks, before, 3, pekiAddDays(TODAY, 7 * before)]);
  }
});

test("simulation: the synthetic approvals stay private and out of the browser", () => {
  assert.deepEqual(Object.keys(simulation).sort(), ["SIMULATION_ASSUMPTIONS", "SIMULATION_SCENARIOS", "isSimulationScenario", "simulateTraining"]);
  const root = new URL("..", import.meta.url).pathname, files = (dir) => readdirSync(root + dir).flatMap((f) => statSync(`${root}${dir}/${f}`).isDirectory() ? files(`${dir}/${f}`) : /\.tsx?$/.test(f) ? [`${dir}/${f}`] : []);
  for (const f of ["src", "shared", "supabase/functions"].flatMap(files)) for (const line of readFileSync(root + f, "utf8").split("\n").filter((l) => /from ".*\/simulation\.ts"/.test(l)))
    assert.ok(f === "shared/domain/peki/scientific/server.ts" || line.startsWith("import type "), f + ": " + line);
  assert.doesNotMatch(readFileSync(root + "shared/domain/peki/scientific/simulation.ts", "utf8"), /MED-P3-1"|MED-P3-2"|MED-P3-3"|"SW-P2-08"|"SW-P2-11"|P3_MED_DECISIONS/);
});

test("local day: the shared formatter gives the same day as a new one, also around the clock changes", () => {
  const fresh = (v) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(v));
  for (let ms = Date.parse("2026-01-01T00:30:00Z"); ms < Date.parse("2028-01-01T00:00:00Z"); ms += 5.5 * 36e5) assert.equal(pekiLocalDay(new Date(ms)), fresh(ms));
  for (const v of ["2027-03-28T00:59:59Z", "2027-03-28T01:00:00Z", "2027-10-31T00:59:59Z", "2027-10-31T22:59:59Z", "2027-10-31T23:00:00Z"]) assert.equal(pekiLocalDay(v), fresh(v));
  assert.equal(pekiLocalDay("invalid"), null);
});

test("days: remembered answers equal fresh ones, also beyond the memo limit and for invalid input", () => {
  const add = (d, n) => new Date(Date.parse(d + "T00:00:00.000Z") + n * 864e5).toISOString().slice(0, 10);
  for (let round = 0; round < 2; round += 1) for (let i = 0; i < 6000; i += 1) {
    const d = add("2020-01-01", i);
    assert.equal(pekiAddDays("2020-01-01", i), d);
    assert.equal(pekiAddDays(d, -i), "2020-01-01");
    assert.equal(pekiMondayOf(d), add(d, -((new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7)));
  }
  for (let i = 0; i < 2; i += 1) { assert.throws(() => pekiAddDays("invalid", 1), RangeError); assert.throws(() => pekiMondayOf("invalid"), RangeError); }
});
