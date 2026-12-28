// Basis correction 28.12.2026 (PO decision): the repeated long run sets the initial dose and level X, the historical maximum
// stays evidence and safety reference; self-report without documented history leads to level I at most. Synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { assessBasis, dayDiff, nthLargest, repeatedLongMinutes } from "../shared/domain/peki/scientific/observation.ts";
import { generateScientificPlan } from "../shared/domain/peki/scientific/planner.ts";
import { TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { pekiMondayOf } from "../shared/domain/peki/pekiRunEligibility.ts";
import { GOALS, NOW, TODAY, allWorkouts, day, freshCheckIn, profile, run } from "./support/scientificFixtures.mjs";

const PLAN_ID = "11111111-2222-4333-8444-555555555555";
/** Offset of a weekday (0 = Monday) in the calendar week `back` weeks before the current one. */
const off = (back, weekday) => -(dayDiff(pekiMondayOf(TODAY), TODAY) + 7 * back) + weekday;
const km = (min) => Math.round(min / 6.5 * 10) / 10;
/** Complete calendar weeks, newest first; the last run of a week is the Sunday long run. */
const history = (weeks, extra = () => ({})) => weeks.flatMap((w, i) => w.map((m, j) => run(off(i + 1, j === w.length - 1 ? 6 : [0, 2, 4][j]), m, km(m), extra(i, j))));
const same = (w, n = 4) => Array.from({ length: n }, () => w);
const withOneOff = (w, long) => [w, w, [...w.slice(0, -1), long], w];
const basisOf = (activities, extra = {}) => assessBasis({ profile: profile(extra), activities, today: TODAY, now: NOW });
const planOf = (activities, extra = {}) => {
  const out = generateScientificPlan({ profile: profile({ weeks: 16, readiness: freshCheckIn(), ...extra }), activities, now: NOW, planId: PLAN_ID, context: TEST_ONLY_CONTEXT });
  assert.equal(out.status, "planCandidate", JSON.stringify(out).slice(0, 200));
  return out.plan;
};
const minutes = (w) => w.scientific.durationSeconds / 60;
const longs = (plan) => allWorkouts(plan).filter((w) => w.kind === "long" && w.scientific.templateId !== "W21").map(minutes);

test("repeated long run: second-largest daily longest run; one run or two runs on one day are not a repetition", () => {
  assert.equal(nthLargest([80, 150, 75], 2), 80);
  assert.equal(nthLargest([150], 2), undefined);
  const r = (d, min) => ({ day: d, minutes: min });
  assert.equal(repeatedLongMinutes([r("2026-06-01", 150), r("2026-06-01", 140), r("2026-05-25", 80)]), 80);
  assert.equal(repeatedLongMinutes([r("2026-06-01", 150), r("2026-05-25", 150)]), 150);
});

test("one-off outlier: every goal starts at the repeated long run; the maximum stays stored as evidence", () => {
  for (const [goal, week, peak] of [["5k", [25, 25, 40], 75], ["10k", [30, 30, 45], 85], ["hm", [35, 35, 60], 110], ["m", [45, 45, 45, 80], 150]]) {
    const usual = week.at(-1);
    const plan = planOf(history(withOneOff(week, peak)), { goal });
    assert.equal(plan.scientific.basis.d30Minutes, peak, goal);
    assert.equal(plan.scientific.basis.l30Km, km(peak), goal);
    assert.equal("repeatedLongMinutes" in plan.scientific.basis, false, "the plan document keeps its shape");
    assert.ok(Math.max(...longs(plan)) <= usual, `${goal}: ${Math.max(...longs(plan))} ≤ ${usual}`);
    assert.ok(Math.max(...longs(plan)) >= usual - 5, `${goal}: the usual long run is kept`);
  }
});

test("regular long runners are not restricted: twice or weekly the same long run keeps it, without a share limit", () => {
  for (const weeks of [same([45, 45, 45, 150]), [[45, 45, 45, 150], [45, 45, 45, 80], [45, 45, 45, 150], [45, 45, 45, 80]]])
    assert.equal(Math.max(...longs(planOf(history(weeks), { goal: "m" }))), 150);
  const three = planOf(history(same([40, 40, 100])), { goal: "hm", trainingDays: [1, 3, 6] });
  assert.equal(Math.max(...longs(three)), 100);
  const first = three.weeks.find((w) => w.workouts.some((u) => u.kind === "long")).workouts;
  assert.ok(100 / first.reduce((s, w) => s + minutes(w), 0) > 0.45, "more than 45 % of the week is allowed for a documented regular long run");
});

test("levels E (35 min) and X (90 min) need a REPEATED long run, a single one is not enough", () => {
  assert.equal(basisOf(history(withOneOff([25, 25, 30], 50))).level, "I");
  assert.equal(basisOf(history(same([25, 25, 40]))).level, "E");
  const extra = { goal: "hm", experience: "experienced", recentConsistencyWeeks: 16 };
  const week = [50, 50, 50, 60];
  const one = basisOf(history(withOneOff(week, 110)), extra);
  assert.deepEqual([one.level, one.d30Minutes], ["E", 110]);
  assert.equal(basisOf(history(same([50, 50, 50, 100])), extra).level, "X");
});

test("self-report alone leads to level I at most, for every goal and any self-reported number of weeks", () => {
  for (const goal of Object.keys(GOALS)) for (const experience of ["regular", "experienced"]) {
    const extra = { goal, experience, currentWeeklyKm: 60, recentLongestKm: 25, recentConsistencyWeeks: 30 };
    assert.equal(basisOf([], extra).level, "I", `${goal}/${experience}`);
    assert.equal(basisOf(history([[45, 50, 95]]), extra).level, "I", `${goal}/${experience}: one recorded week`);
  }
  assert.ok(Math.max(0, ...longs(planOf([], { goal: "hm", experience: "experienced", currentWeeklyKm: 60, recentLongestKm: 25 }))) <= 45);
});

test("documented history counts by run date: confirmed screenshots and complete provider records give E/X at once, no waiting time", () => {
  const extra = { goal: "hm", experience: "experienced", recentConsistencyWeeks: 16 };
  const imported = { createdAt: NOW }; // all imported today
  const provider = { source: "provider", validationStatus: undefined, providerDetails: { dataQuality: "complete" }, createdAt: NOW };
  assert.equal(basisOf(history(same([45, 50, 95])), extra).level, basisOf(history(same([45, 50, 95]), () => provider), extra).level);
  for (const source of [imported, provider]) {
    assert.equal(basisOf(history(same([45, 50, 95]), () => source), extra).level, "X");
    assert.equal(basisOf(history(same([30, 30, 45], 3), () => source), { goal: "hm" }).level, "E", "three documented weeks are enough");
  }
});

test("unconfirmed screenshots and partial provider records are not documented history", () => {
  for (const bad of [{ validationStatus: "needs_review" }, { source: "provider", validationStatus: undefined, providerDetails: { dataQuality: "partial" } }])
    assert.equal(basisOf(history(same([45, 50, 95]), () => bad), { goal: "hm", experience: "experienced", currentWeeklyKm: 40, recentLongestKm: 18 }).level, "I");
});

test("re-planning an active plan never shortens its confirmed long run because of the start rule", () => {
  // Three-week break: the 30-day window holds one long run of 40 min and short runs only.
  const activities = history([[20, 20, 40], [20, 20], [20, 20], [20, 20]]);
  const base = { profile: profile({ goal: "hm", weeks: 16, readiness: freshCheckIn() }), activities, now: NOW, planId: PLAN_ID,
    basisOverride: { level: "I", weeklyMinutes: 100, d30Minutes: 40, l30Km: 6 } };
  const max = (package2) => Math.max(0, ...longs(generateScientificPlan({ ...base, context: TEST_ONLY_CONTEXT, ...(package2 ? { package2 } : {}) }).plan));
  const kept = max({ regularLongMinutes: 40 });
  assert.equal(kept, 40);
  assert.ok(max() < kept);
  assert.equal(max({ regularLongMinutes: 90 }), 40, "the confirmed basis still limits");
});
