// Confirmed screenshot runs are completed training for the development plan: they keep load, long-run base and continuity and,
// since order 83606, develop the plan like every other run (docs/scientific-training/SCREENSHOT_LOAD_DEVELOPMENT.md). Synthetic data only.
import assert from "node:assert/strict";
import test from "node:test";
import { assessAbility, developmentReference, firstAnchor, provenLoad } from "../shared/domain/peki/scientific/development.ts";
import { assessBasis, canonicalRuns } from "../shared/domain/peki/scientific/observation.ts";
import { pekiAddDays, trainingOnly } from "../shared/domain/peki/pekiRunEligibility.ts";
import { SOURCES, START, WEEK, run, sourceCourse } from "./support/pekiSourceCourse.mjs";

const cache = new Map(), course = (source, behaviour = "full", options) => { const key = JSON.stringify([source, behaviour, options]); if (!cache.has(key)) cache.set(key, sourceCourse(source, behaviour, options)); return cache.get(key); };
const loads = (c, from = 1) => c.rows.filter((r) => r.kind === "load" && r.week >= from), planned = (c, from) => loads(c, from).map((r) => r.planned), longs = (c) => loads(c).map((r) => r.long).filter(Boolean);
const LOAD = WEEK.reduce((a, b) => a + b, 0), SELF = { profile: { currentWeeklyKm: 45, recentLongestKm: 18 } };

for (const source of ["screenshot", "repaired", "mixed"]) for (const options of [undefined, SELF]) test(`six weeks of ${LOAD} min from ${source} keep their load${options ? " with an own statement" : ""}`, async () => {
  const c = await course(source, "full", options), watch = await course("garmin", "full", options), dev = c.first.scientific.development;
  assert.deepEqual(c.errors, []);
  assert.deepEqual([dev.ability.category, dev.ability.evidence, dev.ability.load.weekMinutes, dev.ability.load.longMinutes], ["X", "recorded", LOAD, 120]);
  assert.ok(Math.min(...planned(c)) >= LOAD * 0.95, "no loading week shrinks: " + planned(c)); assert.deepEqual(c.rows, watch.rows, "the same training, the same plan");
  assert.ok(c.rows.every((r) => r.check.length === 0 && r.decision !== "rebuild" && !r.reasons.includes("CAREFUL_RETURN")), "no return to running without a break");
  assert.ok(c.rows.every((r) => !r.reasons.includes("WEEK_INCOMPLETE") && !r.reasons.includes("LONG_RUN_MISSED")), "a completed week is never called incomplete");
});

test("changing from the watch to screenshots changes nothing", async () => {
  const before = await course("garmin"); for (const source of ["switched", "switchedLater"]) assert.deepEqual((await course(source)).rows, before.rows, source);
});

test("more than planned is followed in the same steps from every source", async () => {
  const watch = await course("garmin", "more"), shots = await course("screenshot", "more");
  assert.deepEqual(shots.rows, watch.rows); assert.ok(planned(shots).at(-1) > LOAD * 1.25); assert.ok(shots.rows.some((r) => r.reasons.includes("MORE_THAN_PLANNED")));
});

test("breaks, missed runs, tiredness and pain still reduce the plan, from every source", async () => {
  for (const source of ["garmin", "screenshot", "mixed", "switched"]) {
    const pause = await course(source, "pause"), incomplete = await course(source, "incomplete"), tired = await course(source, "tired"), pain = await course(source, "pain");
    for (const c of [pause, incomplete, tired, pain]) assert.deepEqual(c.errors, []);
    assert.ok(pause.rows[4].decision === "rebuild" && pause.rows[5].planned < LOAD * 0.5, source);
    assert.equal(incomplete.rows[4].decision, "reduce"); assert.ok(incomplete.rows[5].planned < LOAD * 0.8);
    assert.equal(tired.rows[3].reasons[0], "NEGATIVE_FEEDBACK"); assert.ok(tired.rows[4].planned <= tired.rows[3].planned * 0.9 && tired.rows[5].long === 0);
    assert.ok(pain.rows[3].check.includes("RECOVERY_HOLD") && pain.rows[4].planned < LOAD * 0.5);
    const stopped = await course(source, "pauseBefore"); assert.ok(stopped.first.scientific.development.anchor.mode === "rebuild" && stopped.rows[0].planned < 100, source + ": a break before the plan stays a break");
  }
});

test("a suspected copy changes nothing", async () => {
  for (const source of Object.keys(SOURCES)) assert.deepEqual((await course(source, "duplicates")).rows, (await course(source)).rows, source);
});

test("the same records give the same ability; the records themselves stay what they are", () => {
  const profile = { eventName: "Synthetic", eventDate: "2027-04-25", distanceKm: 42.195, experience: "experienced", trainingDays: [2, 3, 5, 0], longRunDay: 0, currentWeeklyKm: 0, recentLongestKm: 0 };
  const history = (source) => Array.from({ length: 10 }, (_, i) => WEEK.map((m, j) => run(source, `${i}-${j}`, pekiAddDays(START, -7 * (i + 1) + [1, 2, 4, 6][j]), m))).flat();
  const of = (rows, extra = {}) => { const p = { ...profile, ...extra }; return assessAbility({ profile: p, history: rows, today: START, basis: assessBasis({ profile: p, activities: rows, today: START, now: START + "T18:00:00Z" }) }); };
  const watch = of(history("garmin")), shots = of(history("screenshot"));
  const before = history("screenshot"), copy = structuredClone(before); of(before); assert.deepEqual(before, copy);
  assert.equal(watch.ability.category, "X"); assert.deepEqual(shots, watch);
  assert.ok(before.every((a) => a.validationStatus === "user_confirmed" && trainingOnly(a)) && history("garmin").every((a) => !trainingOnly(a)));
  assert.equal(of(history("screenshot"), { experience: "beginner" }).ability.category, "E");
  assert.deepEqual(firstAnchor(shots.ability, START), firstAnchor(watch.ability, START));
});

test("within the plan every run counts as it was run", () => {
  const monday = "2027-01-04", unit = (i, minutes, kind = "easy") => ({ id: "u" + i, date: pekiAddDays(monday, i), kind, status: "planned", scientific: { durationSeconds: minutes * 60 } });
  const plan = { weeks: [{ startsOn: monday, workouts: [unit(1, 60), unit(6, 90, "long")] }], scientific: { today: monday, development: { anchor: { week: 150, long: 90, mode: "normal" }, weeks: [{ monday, kind: "load", minutes: 150, long: 90 }] } } };
  const ref = (source, easy, long) => { const rows = [run(source, "a", pekiAddDays(monday, 1), easy), run(source, "b", pekiAddDays(monday, 6), long)]; const { runs, byId } = canonicalRuns(rows, monday, pekiAddDays(monday, 7)); const r = developmentReference(plan, runs, pekiAddDays(monday, 7), undefined, byId); return [r.week, r.long]; };
  assert.deepEqual(ref("screenshot", 60, 90), [150, 90]); for (const source of ["garmin", "screenshot", "manual"]) assert.deepEqual(ref(source, 100, 130), [230, 130]);
  assert.deepEqual(ref("screenshot", 30, 40), [70, 40], "less than planned stays less");
  const runs = canonicalRuns([run("screenshot", "a", pekiAddDays(monday, 1), 60), run("screenshot", "b", pekiAddDays(monday, 8), 60)], monday, pekiAddDays(monday, 14)).runs;
  assert.equal(provenLoad(runs, [], pekiAddDays(monday, 14)).long, 60);
});

test("a complete beginner who stays on walk-run steps until the taper gets every review", async () => {
  const c = await sourceCourse("screenshot", "full", { historyWeeks: 0, distanceKm: 5, profile: { experience: "beginner" } });
  assert.deepEqual(c.errors, []); assert.ok(c.rows.every((r) => r.decision !== "rebuild"), "no invented break");
  const taper = c.state.plan.scientific.development.weeks.filter((w) => w.kind === "taper")[0], units = c.state.plan.weeks.flatMap((w) => w.workouts).filter((u) => u.scientific && u.kind !== "race" && u.date >= taper.monday && u.date < pekiAddDays(taper.monday, 7));
  assert.ok(units.length > 0 && units.reduce((s, u) => s + u.scientific.durationSeconds / 60, 0) <= Math.max(taper.minutes, taper.runs * 20) + 5);
});
