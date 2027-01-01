// Order 83606: who recorded a run never decides how the plan develops; missing or implausible data do. Synthetic data only.
import assert from "node:assert/strict";
import test from "node:test";
import { previewPekiAdaptations } from "../shared/domain/peki/pekiAdaptation.ts";
import { analyzePekiTraining } from "../shared/domain/peki/pekiAnalysis.ts";
import { deriveObservedTraining } from "../shared/domain/peki/pekiObservedTraining.ts";
import { pekiAddDays, selectPekiRuns, selectPlanningRuns, trainingOnly } from "../shared/domain/peki/pekiRunEligibility.ts";
import { checkWeeklyVolume } from "../shared/domain/peki/pekiVolumeCheck.ts";
import { canLinkRun } from "../shared/domain/peki/pekiWorkoutMatching.ts";
import { assessAbility } from "../shared/domain/peki/scientific/development.ts";
import { assessBasis, canonicalRuns } from "../shared/domain/peki/scientific/observation.ts";
import { START, WEEK, run, sourceCourse } from "./support/pekiSourceCourse.mjs";

/** Everything a runner sees: planned weeks, decisions, paces, the stored path and every session (only the run ids differ). */
const plain = (c) => ({ errors: c.errors, rows: c.rows, development: c.first.scientific.development, now: c.state.plan.scientific.development, units: c.state.plan.weeks.map((w) => w.workouts.map((u) => [u.date, u.kind, u.scientific?.variant, u.scientific?.durationSeconds])) });
const load = (c) => c.rows.filter((r) => r.kind === "load");

for (const behaviour of ["full", "pause", "incomplete", "tired", "pain", "more", "moreRecalculated", "tiredRecalculated", "incompleteBefore", "unreviewed"]) test(`"${behaviour}": the same training gives the same plan, whoever recorded it`, async () => {
  const watch = await sourceCourse("garmin", behaviour, { weeks: 10 }); assert.deepEqual(watch.errors, []);
  for (const source of ["screenshot", "manual", "all", "switchedLater"]) assert.deepEqual(plain(await sourceCourse(source, behaviour, { weeks: 10 })), plain(watch), source);
});

test("weeks that are followed develop volume, long run and quality without a watch", async () => {
  for (const source of ["screenshot", "manual"]) {
    const c = await sourceCourse(source, "full", { weeks: 14 }), w = load(c); assert.deepEqual(c.errors, []);
    assert.ok(w.at(-1).planned >= w[0].planned * 1.15 && w.at(-1).long >= w[0].long * 1.2 && w.at(-1).quality > w[0].quality * 1.5, JSON.stringify(w));
    assert.equal(c.rows.filter((r) => r.kind === "deload").length, 3);
    // The records stay what they are: nothing is turned into a verified one.
    assert.ok(c.activities.every((a) => a.source === source && a.validationStatus === (source === "manual" ? "unverified" : "user_confirmed")));
  }
});

const entry = (over = {}) => ({ ...run("manual", "m", "2027-01-05", 60), ...over }), range = { from: "2027-01-01", to: "2027-01-31" }, used = (...a) => selectPlanningRuns(a, range).used.map((x) => x.activity.id);
test("incomplete or implausible data are never filled in and never counted, from any source", () => {
  for (const source of ["garmin", "screenshot", "manual"]) {
    const r = run(source, "x", "2027-01-05", 60); assert.deepEqual(used(r), ["x"]);
    for (const over of [{ distance: undefined }, { distance: 0 }, { duration: 0 }, { duration: NaN }, { distance: 40 }, { distance: 2 }, { demo: true }, { validationStatus: "rejected" }]) assert.deepEqual(used({ ...r, ...over }), [], source + JSON.stringify(over));
  }
  assert.deepEqual(used({ ...run("garmin", "p", "2027-01-05", 60), providerDetails: { dataQuality: "partial" } }), []); assert.deepEqual(used({ ...run("screenshot", "o", "2027-01-05", 60), validationStatus: "pending_review" }), []);
  for (const validationStatus of ["pending_review", "legacy_unreviewed", undefined]) assert.deepEqual(used(entry({ validationStatus })), []);
});
test("an own entry that looks like another run of its day counts once; the better record counts", () => {
  for (const other of [run("garmin", "g", "2027-01-05", 61), run("screenshot", "s", "2027-01-05", 61), entry({ id: "a" })]) assert.deepEqual(used(entry(), other), [other.id]);
  assert.deepEqual(used(entry(), run("garmin", "g", "2027-01-05", 30)).sort(), ["g", "m"]); // two different runs
  // A link to the left-out copy leads to the run that counts.
  assert.equal(canonicalRuns([entry(), run("garmin", "g", "2027-01-05", 61)], range.from, range.to).byId.get("m").id, "g");
});
test("usable for the plan is not the same as verified, and the former plan keeps its own rules", () => {
  assert.equal(trainingOnly(run("screenshot", "s", "2027-01-05", 60)), true); assert.deepEqual(selectPekiRuns([entry()], range).decisions.map((d) => d.reason), ["unconfirmed"]);
  const rows = Array.from({ length: 6 }, (_, i) => WEEK.map((m, j) => run("manual", `${i}-${j}`, pekiAddDays(START, -7 * (i + 1) + [1, 2, 4, 6][j]), m))).flat();
  assert.equal(deriveObservedTraining(rows, START), undefined);
  const monday = "2027-01-04", plan = (scientific) => ({ ...(scientific ? { scientific: {} } : {}), profile: { distanceKm: 21.1 }, adjustments: [], weeks: [{ startsOn: monday, endsOn: "2027-01-10", phase: "base", workouts: [{ id: "u", date: "2027-01-05", kind: "easy", status: "planned", distanceKm: 10 }] }] });
  for (const scientific of [false, true]) {
    assert.equal(canLinkRun(plan(scientific), [entry()], "m", "u", "2027-01-06"), scientific); assert.equal(checkWeeklyVolume(plan(scientific), [entry()], "2027-01-06").at(-1).actualKm, scientific ? 10 : 0);
    assert.equal(analyzePekiTraining([entry()], plan(scientific), "2027-01-06T18:00:00Z").currentWeek.distanceKm ?? 0, scientific ? 10 : 0);
  }
  const old = plan(false), analysis = analyzePekiTraining([entry()], old, "2027-01-06T18:00:00Z"); assert.ok(!previewPekiAdaptations([entry()], analysis, {}, old, "2027-01-06T18:00:00Z").proposals.some((p) => p.action === "progress_long_run"));
});
test("how good the data are decides, not where they come from", () => {
  const profile = { eventName: "Synthetic", eventDate: "2027-04-25", distanceKm: 42.195, experience: "experienced", trainingDays: [2, 3, 5, 0], longRunDay: 0, currentWeeklyKm: 0, recentLongestKm: 0 };
  const of = (rows) => assessAbility({ profile, history: rows, today: START, basis: assessBasis({ profile, activities: rows, today: START, now: START + "T18:00:00Z" }) });
  const weeks = (source, n) => Array.from({ length: n }, (_, i) => WEEK.map((m, j) => run(source, `${i}-${j}`, pekiAddDays(START, -7 * (i + 1) + [1, 2, 4, 6][j]), m))).flat();
  for (const source of ["garmin", "screenshot", "manual"]) {
    const good = of(weeks(source, 6)), few = of(weeks(source, 1)), none = of(weeks(source, 6).map((r) => ({ ...r, distance: undefined })));
    assert.deepEqual([good.ability.category, good.ability.evidence, good.ability.load.weekMinutes, good.pacing.source], ["X", "recorded", 295, "easy_pace"]);
    assert.equal(few.ability.category, "I"); assert.deepEqual([none.ability.evidence, none.ability.load.weekMinutes, none.pacing.source], ["none", 0, "effort"]);
  }
});
