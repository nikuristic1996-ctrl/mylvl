import test from "node:test";
import assert from "node:assert/strict";
import { creditedRuns, growthBasis } from "../shared/domain/peki/scientific/development.ts";
import { pekiAddDays } from "../shared/domain/peki/pekiRunEligibility.ts";
import { sourceCourse } from "./support/pekiSourceCourse.mjs";

// Order 83600: holding the load, returning to a load tolerated before and growing beyond it are three different decisions.
// Every course takes the real server path (preview, confirmation, weekly review, plan check); synthetic data only.
const USUAL = 295, peak = (c) => Math.max(...c.first.scientific.development.weeks.filter((w) => w.kind === "load").map((w) => w.minutes));
const loads = (c, from = 1) => c.rows.filter((r) => r.week >= from && r.kind === "load").map((r) => r.planned);
const ok = (c) => assert.deepEqual(c.errors, []);

for (const behaviour of ["pause", "pauseThree", "incomplete", "pauseBefore"]) test(`A1: after "${behaviour}" completed screenshot weeks lead back step by step, never beyond the earlier load`, async () => {
  const c = await sourceCourse("screenshot", behaviour, { weeks: 15 }); ok(c);
  const low = Math.min(...loads(c)), after = loads(c, c.rows.findIndex((r) => r.kind === "load" && r.planned === low) + 1);
  assert.ok(low <= 110, String(low));
  assert.ok(after.at(-1) >= low * 1.7, after.join(" "));
  // Existing step sizes only: 10 % (rebuild) and 10 min for a small week, library units round to 5 min.
  after.forEach((m, i) => i && assert.ok(m <= Math.max(after[i - 1] * 1.1, after[i - 1] + 10) + 10 && m >= after[i - 1] - 5, after.join(" ")));
  assert.ok(Math.max(...loads(c)) <= USUAL); assert.ok(c.rows.some((r) => r.restore >= 285 && r.reasons.includes("EARLIER_LOAD")));
});
test("A1: the way back ends at the earlier load, whatever the reason of the reduction", async () => {
  for (const behaviour of ["tired", "pain"]) {
    const c = await sourceCourse("screenshot", behaviour, { weeks: 14 }); ok(c);
    const low = Math.min(...loads(c, 5)); assert.ok(low < 270, behaviour);
    assert.ok(c.rows.some((r) => r.decision === "reduce" && r.restore === USUAL), behaviour);
    assert.ok(loads(c, 9).every((m) => m >= 280 && m <= USUAL), behaviour + " " + loads(c).join(" "));
  }
  // Long enough for the whole way after a break.
  const c = await sourceCourse("screenshot", "pause", { weeks: 27, race: "2027-08-01" }); ok(c);
  assert.ok(loads(c, 20).at(-1) >= 280, loads(c).join(" ")); assert.ok(Math.max(...loads(c)) <= USUAL);
});
test("A1: bad answers and safety stops still hold or reduce during the way back", async () => {
  for (const source of ["screenshot", "mixed"]) {
    const c = await sourceCourse(source, "tiredReturn", { weeks: 13 }); ok(c);
    const at = (w) => c.rows[w - 1]; assert.ok(at(8).decision === "reduce" || at(9).decision === "reduce", JSON.stringify(c.rows.map((r) => [r.week, r.decision, r.reasons])));
    assert.ok(at(10).planned <= at(8).planned, `${at(8).planned} ${at(10).planned}`); assert.equal(at(9).restore, USUAL);
  }
});
test("B1: without independent records a new plan never grows beyond the load shown, in volume, long run and quality", async () => {
  const garmin = await sourceCourse("garmin", "full", { weeks: 1 });
  for (const source of ["screenshot", "mixed", "alternating"]) {
    const c = await sourceCourse(source, "full", { weeks: 1 }), w = c.first.scientific.development.weeks, g = garmin.first.scientific.development.weeks, quality = (x) => x.first.weeks.map((y) => y.scientific.qualityMinutes);
    assert.equal(peak(c), USUAL); assert.ok(peak(c) < peak(garmin)); assert.ok(w.every((x, i) => x.minutes <= g[i].minutes && x.long <= Math.max(120, 0) && x.long <= g[i].long), source);
    assert.ok(Math.max(...quality(c)) <= Math.max(...quality(garmin)) && quality(c).reduce((a, b) => a + b) <= quality(garmin).reduce((a, b) => a + b), source);
    assert.deepEqual(w.map((x) => x.kind), g.map((x) => x.kind)); // deload weeks and taper stay where they are
    assert.ok(w.filter((x) => x.kind === "deload").every((x) => x.minutes <= USUAL * 0.85));
    const taper = w.filter((x) => x.kind === "taper").map((x) => x.minutes); assert.ok(taper.every((m, i) => m < (taper[i - 1] ?? USUAL)));
  }
});
test("B1: a plan used without any weekly review (stage A) keeps that limit to the end", async () => {
  const c = await sourceCourse("screenshot", "unreviewed", { weeks: 15 }); ok(c);
  assert.ok(loads(c).every((m) => m <= USUAL && m >= 280)); assert.ok(c.rows.every((r) => r.long <= 120));
});
test("B2: 30 % more on screenshots never raises the plan, however often and from wherever it is calculated again", async () => {
  for (const source of ["screenshot", "mixed"]) {
    const c = await sourceCourse(source, "moreRecalculated", { weeks: 12 }); ok(c);
    assert.ok(Math.max(...loads(c)) <= USUAL, loads(c).join(" ")); assert.ok(loads(c).every((m) => m >= 275), loads(c).join(" ")); // and does not shrink it
    assert.ok(c.rows.some((r) => r.done > r.planned * 1.25)); assert.ok(c.activities.filter((a) => a.id.startsWith("a")).length >= 40); // everything stays recorded
  }
  // From the watch to screenshots: what the watch has shown stays, nothing is added by the screenshots.
  const later = await sourceCourse("switchedLater", "moreRecalculated", { weeks: 12 }), shown = Math.max(...later.rows.slice(0, 4).map((r) => r.done)); ok(later);
  assert.ok(Math.max(...loads(later, 9)) <= shown);
});
test("B2: independent records still carry growth after a new calculation", async () => {
  const more = await sourceCourse("garmin", "moreRecalculated", { weeks: 8 }), same = await sourceCourse("garmin", "recalculated", { weeks: 8 }); ok(more); ok(same);
  assert.ok(Math.max(...loads(more)) > 350); assert.ok(Math.max(...loads(same)) > USUAL);
});

// The credit itself, without a plan around it.
const MON = "2027-02-01", day = (n) => pekiAddDays(MON, n), r = (n, minutes, trainingOnly = true) => ({ id: "r" + n, day: day(n), minutes, km: minutes / 6, trainingOnly });
const unit = (n, minutes) => ({ id: "u" + n, date: day(n), kind: "easy", status: "planned", distanceKm: minutes / 6, scientific: { durationSeconds: minutes * 60 } });
const plan = (from, units) => ({ planId: "p" + from, createdAt: from + "T08:00:00.000Z", profile: { eventDate: day(60) }, scientific: { today: from }, weeks: [{ workouts: units }] });
const sum = (l) => l.reduce((s, x) => s + x.minutes, 0);
test("B2: credit ends at the plan of the week, for the former plan in kilometres as well, and never touches independent runs", () => {
  const scientific = plan(day(-7), [unit(1, 50), unit(3, 50), unit(6, 100)]), runs = [r(1, 65), r(3, 65), r(6, 130)];
  assert.equal(sum(creditedRuns(runs, [scientific])), 200);
  assert.equal(sum(creditedRuns([...runs, r(5, 90)], [scientific])), 200); // an additional run
  assert.equal(sum(creditedRuns(runs.map((x) => ({ ...x, trainingOnly: false })), [scientific])), 260);
  assert.equal(sum(creditedRuns([r(1, 65, false), r(3, 65), r(6, 130)], [scientific])), 200); // mixed week
  // Switched to the former plan (no minutes) in between: kilometres at the runner's own pace.
  const former = { ...plan(day(-3), [1, 3, 6].map((n, i) => { const { scientific: _s, ...u } = unit(n, [50, 50, 100][i]); return u; })), scientific: undefined };
  assert.equal(Math.round(sum(creditedRuns(runs, [former, scientific]))), 200);
  // Before any plan, everything that was run counts.
  assert.equal(sum(creditedRuns(runs, [plan(day(20), [unit(21, 50)])])), 260); assert.equal(sum(creditedRuns(runs)), 260);
  // Extra screenshots beside a fully recorded plan do not hide the proof.
  const watch = [r(1, 50, false), r(3, 50, false), r(6, 100, false)], all = [...watch, r(2, 120), r(4, 120)];
  assert.equal(growthBasis(all, creditedRuns(all, [scientific]), [], day(7)).free, true);
});
