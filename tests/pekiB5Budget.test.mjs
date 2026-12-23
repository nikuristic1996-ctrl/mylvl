// B-5 final budget check (Codex review of PR #79): completed + planned minutes never exceed the valid budget – the
// calendar week (weekly basis × H.weeklyEnvelopeReviewRatio) or, in taper weeks, the date-exact taper budget (F6).
// Quality sessions are not exempt. Completed runs are never changed; nothing is compensated later; the race is kept.
// Synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { H, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan } from "../shared/domain/peki/scientific/planner.ts";
import { pekiAddDays, pekiMondayOf } from "../shared/domain/peki/pekiRunEligibility.ts";
import { runB5Simulation } from "./support/b5Simulation.mjs";

const PLAN_ID = "11111111-2222-4333-8444-555555555555";
const DIST = { "5k": 5, "10k": 10, hm: 21.0975, m: 42.195 };
const RATIO = H.weeklyEnvelopeReviewRatio.value;
const act = (id, day, minutes) => ({ id, type: "running", date: day + "T05:00:00.000Z", duration: minutes, distance: Math.round(minutes / 6 * 10) / 10, source: "screenshot", validationStatus: "user_confirmed" });
const minutesOf = (w) => w.scientific.durationSeconds / 60;
const training = (plan) => plan.weeks.flatMap((w) => w.workouts).filter((w) => w.kind !== "race");
const inRange = (plan, from, to) => training(plan).filter((w) => w.date >= from && w.date <= to);
const sum = (list) => list.reduce((s, w) => s + minutesOf(w), 0);

function plan({ goal, today, eventDate, trainingDays, activities, experience = "regular" }) {
  const profile = { eventName: "B5", eventDate, distanceKm: DIST[goal], currentWeeklyKm: 0, recentLongestKm: 0, experience, trainingDays,
    footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [], readiness: { reportedAt: today + "T06:00:00.000Z", recovery: "fresh", complaints: "none" } };
  const r = generateScientificPlan({ profile, activities, now: today + "T18:00:00.000Z", context: TEST_ONLY_CONTEXT, planId: PLAN_ID });
  assert.equal(r.status, "planCandidate");
  return r.plan;
}
/** Codex case A setting: four calendar weeks of 30/30/30/75 min (basis 165), today Friday 2026-06-12, plan from Saturday. */
const A_TODAY = "2026-06-12", A_MON = pekiMondayOf(A_TODAY);
function historyA() {
  const rows = [];
  for (let wk = 1; wk <= 4; wk += 1) for (const [i, m] of [[0, 30], [1, 30], [2, 30], [6, 75]]) rows.push(act(`a-${wk}-${i}`, pekiAddDays(A_MON, -7 * wk + i), m));
  return rows;
}
const caseA = (current, extra = {}) => plan({ goal: "5k", today: A_TODAY, eventDate: pekiAddDays(A_TODAY, 70), trainingDays: [6, 0], activities: [...historyA(), ...current], ...extra });
const monToFri = (minutes) => [0, 1, 2, 3, 4].map((i) => act("c" + i, pekiAddDays(A_MON, i), minutes));

test("B5-A Codex case A: 5 × 30 min Mon–Fri, plan from Saturday, basis 165 → no 35-min quality on top (≤ 173.25)", () => {
  const p = caseA(monToFri(30));
  assert.equal(p.scientific.basis.weeklyMinutes, 165);
  const week = inRange(p, A_MON, pekiAddDays(A_MON, 6));
  assert.ok(150 + sum(week) <= 165 * RATIO + 1e-9, `150 + ${sum(week)} > ${165 * RATIO}`);
  // The quality session of the reference plan (no runs this week) is not kept in full.
  const reference = caseA([]);
  const refQuality = inRange(reference, A_MON, pekiAddDays(A_MON, 6)).find((w) => w.scientific.qualityWorkSeconds > 0);
  assert.ok(refQuality && minutesOf(refQuality) === 35, "the reference plan has the 35-min W22");
  assert.ok(!week.some((w) => w.scientific.qualityWorkSeconds > 0 && minutesOf(w) >= 35));
  // No compensation: no later week is larger than in the reference plan; the week with today never gains a unit.
  for (const w of p.weeks.filter((x) => x.startsOn > A_MON)) {
    const ref = reference.weeks.find((x) => x.startsOn === w.startsOn);
    assert.ok(sum(w.workouts.filter((x) => x.kind !== "race")) <= sum(ref.workouts.filter((x) => x.kind !== "race")) + 1e-9, w.startsOn);
  }
  assert.ok(week.length <= inRange(reference, A_MON, pekiAddDays(A_MON, 6)).length);
});

test("B5-B Codex case B: 10k race on 17 June, 60 min run on 10 June → completed + planned ≤ taper budget 126.75; race kept", () => {
  const today = "2026-06-10", mon = pekiMondayOf(today), acts = [];
  for (let wk = 1; wk <= 4; wk += 1) for (const [i, m] of [[0, 40], [2, 40], [4, 40], [6, 75]]) acts.push(act(`b-${wk}-${i}`, pekiAddDays(mon, -7 * wk + i), m));
  for (const trainingDays of [[1, 3, 4, 5, 6], [0, 1, 2, 3, 4, 5, 6], [1, 3, 5]]) {
    const p = plan({ goal: "10k", today, eventDate: "2026-06-17", trainingDays, activities: [...acts, act("b-today", today, 60)], experience: "experienced" });
    const base = p.scientific.basis.weeklyMinutes;
    assert.equal(base, 195);
    const budget = base * (1 - H.taper.value["10k"].reductions[0]);
    assert.equal(budget, 126.75);
    const planned = sum(inRange(p, today, "2026-06-16"));
    assert.ok(60 + planned <= budget + 1e-9, `${trainingDays}: 60 + ${planned} > ${budget}`);
    const race = p.weeks.flatMap((w) => w.workouts).find((w) => w.kind === "race");
    assert.equal(race.date, "2026-06-17", "the race is never removed");
    const ref = plan({ goal: "10k", today, eventDate: "2026-06-17", trainingDays, activities: acts, experience: "experienced" });
    assert.deepEqual(race.scientific, ref.weeks.flatMap((w) => w.workouts).find((w) => w.kind === "race").scientific, "the race is not shortened");
  }
});

test("B5-C budget fully used or already exceeded: no additional load in that week, later weeks unchanged", () => {
  const reference = caseA([]);
  for (const perDay of [33, 35, 42, 60]) { // 165 (= basis), 175 (> 173.25), 210, 300 minutes Mon–Fri
    const p = caseA(monToFri(perDay));
    const done = perDay * 5;
    const week = inRange(p, A_MON, pekiAddDays(A_MON, 6));
    assert.ok(done + sum(week) <= Math.max(done, 165 * RATIO) + 1e-9, `${perDay}`);
    if (done >= 165 * RATIO) assert.deepEqual(week, [], `${perDay}: nothing on top of an exceeded budget`);
    // Weeks after the next one are identical to the reference (no compensation, no carry-over).
    const later = (pl) => pl.weeks.filter((w) => w.startsOn >= pekiAddDays(A_MON, 14));
    assert.deepEqual(later(p).map((w) => w.workouts.map((x) => x.scientific.templateId + x.scientific.variant)),
      later(reference).map((w) => w.workouts.map((x) => x.scientific.templateId + x.scientific.variant)), `${perDay}: later weeks`);
  }
});

test("B5-D only a quality session left: it is left out when it no longer fits; never replaced by other load", () => {
  const outcomes = new Set();
  for (let done = 100; done <= 170; done += 5) {
    const p = caseA([act("cur", A_MON, done)]);
    const week = inRange(p, A_MON, pekiAddDays(A_MON, 6));
    assert.ok(done + sum(week) <= 165 * RATIO + 1e-9, `${done}`);
    const q = week.find((w) => w.scientific.qualityWorkSeconds > 0);
    if (!q) {
      outcomes.add("dropped");
      assert.ok(done + 35 > 165 * RATIO, `${done}: dropped only when the 35-min session does not fit`);
      assert.deepEqual(week, [], `${done}: no easy run in place of the quality session`);
      assert.ok(p.weeks.find((w) => w.startsOn === A_MON).scientific.reasonCodes.includes("WEEK_BUDGET_REVIEW"));
    } else {
      outcomes.add("kept");
      assert.equal(minutesOf(q), 35, "kept unchanged");
    }
  }
  assert.ok(outcomes.has("dropped") && outcomes.has("kept"), [...outcomes].join(","));
});

test("B5-E only a long run left: shortened to an existing long-run variant or left out, never above the budget", () => {
  const today = "2026-06-13", mon = pekiMondayOf(today); // Saturday; only Sunday remains
  const acts = [];
  for (let wk = 1; wk <= 4; wk += 1) for (const [i, m] of [[0, 30], [2, 30], [4, 30], [6, 75]]) acts.push(act(`e-${wk}-${i}`, pekiAddDays(mon, -7 * wk + i), m));
  const ref = plan({ goal: "m", today, eventDate: pekiAddDays(today, 140), trainingDays: [0], activities: acts });
  const refLong = inRange(ref, mon, pekiAddDays(mon, 6)).find((w) => w.kind === "long");
  assert.ok(refLong, "the reference week has a long run on Sunday");
  const outcomes = new Set();
  for (let done = 60; done <= 170; done += 10) {
    const p = plan({ goal: "m", today, eventDate: pekiAddDays(today, 140), trainingDays: [0], activities: [...acts, act("cur", mon, done)] });
    const week = inRange(p, mon, pekiAddDays(mon, 6));
    assert.ok(done + sum(week) <= p.scientific.basis.weeklyMinutes * RATIO + 1e-9, `${done}`);
    const long = week.find((w) => w.kind === "long");
    outcomes.add(!long ? "dropped" : minutesOf(long) < minutesOf(refLong) ? "shortened" : "kept");
  }
  assert.ok(outcomes.has("dropped") && outcomes.has("shortened") && outcomes.has("kept"), [...outcomes].join(","));
});

test("B5-F reproducible simulation (952 fixed cases: 7 start days, 4 distances, levels, training days, taper, turn of the week): equals the fixture, 0 violations", () => {
  const fixture = JSON.parse(readFileSync(new URL("./fixtures/peki-b5-simulation.json", import.meta.url), "utf8"));
  const now = runB5Simulation();
  assert.deepEqual(now.summary, fixture.summary);
  assert.deepEqual(now.rows, fixture.rows, "byte-identical results for the fixed inputs");
  assert.deepEqual(Object.fromEntries(Object.entries(now.summary).map(([k, v]) => [k, v.cases])), { rolling: 252, "week-filled": 252, taper: 448 });
  for (const [set, s] of Object.entries(now.summary)) {
    assert.deepEqual(s.violations, {}, set);
    assert.equal(s.plans, s.cases, set);
    assert.ok(s.maxWeekRatioWithPlanned <= RATIO + 1e-9, set);
  }
  // Every start day and every distance is covered.
  const ids = now.rows.map((r) => r.id.split("|"));
  assert.deepEqual([...new Set(ids.map((x) => x[1]))].sort(), ["Di", "Do", "Fr", "Mi", "Mo", "Sa", "So"]);
  assert.deepEqual([...new Set(ids.map((x) => x[2]))].sort(), ["10k", "5k", "hm", "m"]);
});
