// Coach Peki – one run basis for every load calculation (selectPekiRuns): possible duplicates, rejected, demo and
// unconfirmed records are neither load nor evidence. Synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadState, loadWeeks } from "../shared/domain/peki/scientific/loadState.ts";
import { canonicalRuns, observedRuns } from "../shared/domain/peki/scientific/observation.ts";
import { lastBreak, rebuildOf, stage3Rules, S3_ALL_APPROVALS } from "../shared/domain/peki/scientific/stage3.ts";
import { TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { breakAnswerKey } from "../src/features/peki/breakAnswer.ts";
import { pekiAddDays } from "../shared/domain/peki/pekiRunEligibility.ts";

const START = "2027-01-04", RULES = stage3Rules({ scientific: TEST_ONLY_CONTEXT, approvals: new Set(S3_ALL_APPROVALS) });
const run = (id, date, minutes, extra = {}, hour = "07") => ({ id, type: "running", date: `${date}T${hour}:00:00.000Z`, duration: minutes, distance: minutes / 6, source: "screenshot", validationStatus: "user_confirmed", ...extra });
const garmin = (id, date, minutes, details = {}, hour) => run(id, date, minutes, { source: "provider", validationStatus: "provider_confirmed", providerDetails: { dataQuality: "complete", ...details } }, hour);
/** Plan of `weeks` (minutes of [easy, easy, long]; null = no training), every unit run as planned and tolerated. */
function planOf(weeks, basis, healthyAfter) {
  const activities = [], out = weeks.map((mins, i) => {
    const monday = pekiAddDays(START, 7 * i);
    return { number: i + 1, startsOn: monday, endsOn: pekiAddDays(monday, 6), phase: "base", scientific: { deload: false, reasonCodes: [] }, workouts: (mins ?? [30, 30, 60]).map((m, j) => {
      const date = pekiAddDays(monday, [1, 3, 6][j]), id = `w${i}-${j}`;
      const unit = { id, date, kind: j === 2 ? "long" : "easy", status: mins ? "completed" : "missed", scientific: { templateId: j === 2 ? "W08" : "W05", durationSeconds: m * 60, qualityWorkSeconds: 0, reasonCodes: [] } };
      if (!mins) return unit;
      activities.push(run("a" + id, date, m));
      return { ...unit, linkedActivityId: "a" + id, feedback: { rpe: 4, recovery: "normal", pain: "none" } };
    }) };
  });
  const adjustments = healthyAfter === undefined ? [] : [{ id: "peki-revision:n", createdAt: `${pekiAddDays(START, 7 * healthyAfter)}T07:00:00.000Z`, reason: "x", change: JSON.stringify({ healthyBreak: true }) }];
  return { activities, today: pekiAddDays(START, 7 * weeks.length), plan: { planId: "p", profile: { eventDate: "2027-12-05", distanceKm: 10, trainingDays: [2, 4, 0] }, weeks: out, adjustments,
    scientific: { today: START, phases: [], basis: { level: "I", weeklyMinutes: 75, d30Minutes: 35, l30Km: 6, source: "observed", ...basis } } } };
}
const extras = (kind, weeks) => weeks.map((i) => {
  const date = pekiAddDays(START, 7 * i + 4), id = `x${i}`;
  return { possibleDuplicate: garmin(id, date, 20, { possibleDuplicateCount: 1 }), duplicateReview: garmin(id, date, 20, { awardStatus: "duplicate_review" }),
    rejected: run(id, date, 20, { validationStatus: "rejected" }), demo: run(id, date, 20, { demo: true }), partial: garmin(id, date, 20, { dataQuality: "partial" }),
    unconfirmed: run(id, date, 20, { validationStatus: undefined }), sameRun: garmin(id, pekiAddDays(START, 7 * i + 3), 20) }[kind];
});
const KINDS = ["possibleDuplicate", "duplicateReview", "rejected", "demo", "partial", "unconfirmed", "sameRun"];

test("load basis: two weeks of 75 real minutes stay 75, whatever else is recorded (review case: never 95)", () => {
  const p = planOf([[20, 20, 35], [20, 20, 35]], { weeklyMinutes: 70 });
  const clean = loadState(p.plan, p.activities, p.today);
  assert.equal(clean.basis.weeklyMinutes, 75);
  assert.deepEqual(loadWeeks(p.plan, p.activities, p.today).map((w) => w.doneMinutes), [75, 75]);
  for (const kind of KINDS) {
    const all = [...p.activities, ...extras(kind, [0, 1])];
    assert.deepEqual(loadState(p.plan, all, p.today), clean, kind);
  }
  // A second real run is load.
  const real = [...p.activities, ...[0, 1].map((i) => garmin("g" + i, pekiAddDays(START, 7 * i + 4), 20))];
  assert.deepEqual(loadWeeks(p.plan, real, p.today).map((w) => w.doneMinutes), [95, 95]);
});

test("load basis = observation: same runs, same minutes, same days", () => {
  const p = planOf([[20, 20, 35], [20, 20, 35]]);
  const all = [...p.activities, ...KINDS.flatMap((kind, k) => extras(kind, [0, 1]).map((a) => ({ ...a, id: a.id + k })))];
  const view = (runs) => runs.map((r) => [r.id, r.day, r.minutes]);
  assert.deepEqual(view(canonicalRuns(all, START, p.today).runs), view(observedRuns(all, START, p.today, `${p.today}T07:00:00.000Z`).runs));
});

test("a unit linked to the duplicate record of a counted run keeps its evidence, exactly once", () => {
  const p = planOf([[20, 20, 35], [20, 20, 35]], { weeklyMinutes: 70 });
  const clean = loadState(p.plan, p.activities, p.today);
  p.plan.weeks.forEach((w, i) => { w.workouts[2].linkedActivityId = "twin" + i; });
  const twins = [0, 1].map((i) => garmin("twin" + i, pekiAddDays(START, 7 * i + 6), 35));
  const { runs, byId } = canonicalRuns([...p.activities, ...twins], START, p.today);
  assert.equal(runs.length, 6);
  assert.equal(new Set([byId.get("aw0-2").id, byId.get("twin0").id]).size, 1);
  assert.deepEqual(loadState(p.plan, [...p.activities, ...twins], p.today), clean);
});

test("rebuild: duplicates, rejected and demo entries neither bridge a break nor raise the earlier load or the steps", () => {
  const weeks = [[60, 60, 120], [60, 60, 120], [60, 60, 120], [60, 60, 120], null, null, null, [25, 25, 45]];
  const p = planOf(weeks, { level: "X", weeklyMinutes: 240, d30Minutes: 120, l30Km: 20 }, 5);
  const clean = { gap: lastBreak(p.plan, p.activities, p.today), way: rebuildOf(p.plan, p.activities, p.today, RULES) };
  assert.ok(clean.gap && clean.way, "the healthy break is recognised");
  for (const kind of ["possibleDuplicate", "duplicateReview", "rejected", "demo", "partial", "unconfirmed"]) {
    const all = [...p.activities, ...extras(kind, [0, 1, 2, 3, 4, 5, 6, 7])];
    assert.deepEqual({ gap: lastBreak(p.plan, all, p.today), way: rebuildOf(p.plan, all, p.today, RULES) }, clean, kind);
  }
});

test("no load calculation filters activities on its own", () => {
  for (const file of ["loadState", "stage3", "package2", "package3"]) {
    const text = readFileSync(new URL(`../shared/domain/peki/scientific/${file}.ts`, import.meta.url), "utf8");
    assert.ok(!/activities\.(filter|map|find)|of (input\.)?activities\)/.test(text), file);
  }
});

test("break answer: another account, sign-in, plan or break is another key; the same one keeps it", () => {
  const scope = { generation: 3, userId: "a", sessionId: "s1" }, plan = { planId: "p1", createdAt: "x" }, gap = { lastRun: "2027-01-10", days: 20 };
  const key = breakAnswerKey(scope, plan, gap);
  assert.equal(breakAnswerKey({ ...scope }, { ...plan }, { ...gap, days: 21 }), key);
  for (const other of [breakAnswerKey({ generation: 4, userId: "b", sessionId: "s2" }, plan, gap), breakAnswerKey({ ...scope, userId: "b" }, plan, gap), breakAnswerKey({ ...scope, generation: 5, sessionId: "s3" }, plan, gap),
    breakAnswerKey(scope, { ...plan, planId: "p2" }, gap), breakAnswerKey(scope, { createdAt: "y" }, gap), breakAnswerKey(scope, plan, { ...gap, lastRun: "2027-01-12" })]) assert.notEqual(other, key);
  assert.equal(breakAnswerKey({ ...scope, userId: null }, plan, gap), null, "signed out: nothing is kept");
});
