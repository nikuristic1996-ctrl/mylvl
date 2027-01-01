import test from "node:test";
import assert from "node:assert/strict";
import { sourceCourse } from "./support/pekiSourceCourse.mjs";

// Orders 83600 and 83606: the way back after a reduction, new plans and calculating again – the same rules for every source.
// Every course takes the real server path (preview, confirmation, weekly review, plan check); synthetic data only.
const USUAL = 295, loads = (c, from = 1) => c.rows.filter((r) => r.week >= from && r.kind === "load").map((r) => r.planned), ok = (c) => assert.deepEqual(c.errors, []);
const cache = new Map(), course = (...args) => { const key = JSON.stringify(args); if (!cache.has(key)) cache.set(key, sourceCourse(...args)); return cache.get(key); };
const SOURCES = ["screenshot", "manual"];
/** Existing step sizes only: 10 % (or 10 min for a small week), and library units round to 5 min. */
const steps = (list) => list.forEach((m, i) => i && assert.ok(m <= Math.max(list[i - 1] * 1.1, list[i - 1] + 10) + 10, list.join(" ")));

for (const source of SOURCES) for (const behaviour of ["pause", "incomplete", "pauseBefore"]) test(`A1: after "${behaviour}" completed weeks (${source}) lead back step by step`, async () => {
  const c = await course(source, behaviour, { weeks: 15 }); ok(c);
  const low = Math.min(...loads(c)), after = loads(c, c.rows.findLast((r) => r.kind === "load" && r.planned === low).week);
  assert.ok(low <= 110, String(low)); assert.ok(after.at(-1) >= low * 1.5, after.join(" ")); steps(after); assert.ok(Math.max(...after) <= USUAL);
});
test("A1: after tiredness or pain the plan is reduced first and then reaches the earlier load again", async () => {
  for (const behaviour of ["tired", "pain"]) {
    const c = await course("screenshot", behaviour, { weeks: 14 }); ok(c);
    assert.ok(c.rows.some((r) => r.decision === "reduce" || r.reasons.includes("SAFETY_FIRST") || r.check.includes("RECOVERY_HOLD")), behaviour); assert.ok(Math.min(...loads(c, 5)) < 270, behaviour);
    // After complaints that affected running the way back stays careful (pekiComplaintReturn.test.mjs): it grows, but not at once to the load of before.
    if (behaviour === "pain") { const after = loads(c, 6); steps(after); assert.ok(after.at(-1) >= after[0] * 1.5 && Math.max(...after) < USUAL, after.join(" ")); }
    else assert.ok(Math.max(...loads(c, 9)) >= USUAL, behaviour + " " + loads(c).join(" "));
  }
});
test("A1: bad answers still reduce during the way back", async () => {
  const c = await course("screenshot", "tiredReturn", { weeks: 13 }); ok(c); const at = (w) => c.rows[w - 1];
  assert.ok(at(8).decision === "reduce" || at(9).decision === "reduce"); assert.ok(at(10).planned < at(8).planned);
});
test("B1: a new plan grows only in the existing steps, with its lighter weeks and its taper", async () => {
  for (const source of ["garmin", ...SOURCES]) {
    const c = await course(source, "full", { weeks: 15 }), w = c.first.scientific.development.weeks; ok(c);
    const load = w.filter((x) => x.kind === "load"); assert.equal(load[0].minutes, USUAL); steps(load.map((x) => x.minutes));
    assert.ok(load.every((x, i) => !i || x.long <= load[i - 1].long * 1.1 + 5));
    assert.ok(w.filter((x) => x.kind === "deload").length >= 3); w.forEach((x, i) => x.kind === "deload" && assert.ok(x.minutes <= w[i - 1].minutes * 0.85));
  }
});
test("B1: a plan used without any weekly review (stage A) develops from every source alike", async () => {
  const watch = await course("garmin", "unreviewed", { weeks: 15 }); ok(watch); assert.ok(Math.max(...loads(watch)) > USUAL * 1.1);
  for (const source of SOURCES) { const c = await course(source, "unreviewed", { weeks: 15 }); ok(c); assert.deepEqual(c.rows, watch.rows, source); }
});
test("B2: calculating again is no shortcut – same lighter weeks, same steps, same reduction", async () => {
  for (const [behaviour, plain] of [["recalculated", "full"], ["moreRecalculated", "more"], ["tiredRecalculated", "tired"]]) {
    const again = await course("screenshot", behaviour, { weeks: 14 }), once = await course("screenshot", plain, { weeks: 14 }); ok(again);
    assert.deepEqual(again.rows.map((r) => r.kind), once.rows.map((r) => r.kind), behaviour); // no lighter week is lost
    // Library units round to 5 min each; a week may differ by that, the highest week of the plan may not rise.
    assert.ok(Math.max(...loads(again)) <= Math.max(...loads(once)) + 5, `${behaviour}: ${loads(again)} | ${loads(once)}`);
    again.rows.forEach((r, i) => assert.ok(r.long <= Math.max(...once.rows.slice(0, i + 2).map((x) => x.long)) + 5, `${behaviour} week ${r.week} ${r.long}`));
  }
  const tired = await course("screenshot", "tiredRecalculated", { weeks: 14 }); assert.ok(tired.rows[4].planned <= tired.rows[3].planned * 0.9 + 1, "the reduction after two bad answers stays");
  // The names of the sessions never collide with those of the replaced plans.
  const { plan, history } = tired.state, ids = [plan, ...history].map((p) => p.weeks.flatMap((w) => w.workouts).map((u) => u.id)); assert.ok(ids.every((l) => new Set(l).size === l.length)); assert.equal(plan.weeks.flatMap((w) => w.workouts).filter((u) => u.kind === "race").length, 1);
});
