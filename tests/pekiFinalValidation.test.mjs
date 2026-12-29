// Final validation of Packages 1–4 (synthetic data only; Packages 2–4 locked in production, Scientific off).
// Regression tests for the three P2 findings, each through the real server path (preview → confirm) where a state changes:
//   1. long-run share: the ≤ 45 min exception is bounded (SW-P3-06 stays a draft, not approved here);
//   2. pace improvement: a step-limited faster step may approach the same, still valid reference further;
//   3. pace vs. volume: a declined increase of intensity does not come back every week and no longer blocks Package 3.
import test from "node:test";
import assert from "node:assert/strict";
import { TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { P3_ALL_APPROVALS, P3_POLICIES, PACKAGE3_DOCUMENTED_APPROVALS, PACKAGE3_DRAFT, longShareAllowed, progressionDecision } from "../shared/domain/peki/scientific/package3.ts";
import { P4_ALL_APPROVALS, paceGrowthPending, paceReview } from "../shared/domain/peki/scientific/package4.ts";
import { P4_REJECT_ENTRY } from "../shared/domain/peki/scientific/package4Core.ts";
import { validateScientificRevision, workoutsOf } from "../shared/domain/peki/scientific/revision.ts";
import { pekiAddDays } from "../shared/domain/peki/pekiRunEligibility.ts";
import { FOUNDATIONS, startOf, step } from "../docs/scientific-training/repro-package4/package4-sim.mjs";

const at = (d, t = "07:00") => `${d}T${t}:00.000Z`;
const FRESH = { recovery: "fresh", complaints: "none" };

// ---------------------------------------------------------------------------------------------------------------
// 1. Long-run share (SW-P3-06, draft)
// ---------------------------------------------------------------------------------------------------------------
const P3CTX = { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P3_ALL_APPROVALS) };
const PACE = { min: 400, max: 480 };
function longStep(level, easy, long, weekly) {
  const minutes = easy.reduce((s, m) => s + m, 0) + long;
  const weeks = ["2027-01-25", "2027-01-18"].map((monday) => ({ monday, protected: false, plannedMinutes: minutes, doneMinutes: minutes, units: 3, completed: 3, missed: 0, negative: false, longMinutes: long, runs: 3 }));
  return progressionDecision({ goal: "hm", ref: { level, weekly, d30: 60, l30: 12 }, dose: { easy, long, quality: 0 }, easyPace: PACE, weeks, sinceStep: weeks.map((w) => w.monday),
    nextWeekProtected: false, freeNonAdjacentDay: false, sessionsAvailable: 3, adoptionPending: false, policy: P3_POLICIES.protected, fineLong: true }, P3CTX);
}

test("Final P2 long-run share: one bounded rule – ≤ 45 min at most 5 points above the level value, above 45 min never above it", () => {
  const L = PACKAGE3_DRAFT.longShare;
  assert.equal(PACKAGE3_DRAFT.status, "draft");
  assert.equal(L.approval, "SW-P3-06");
  assert.equal(PACKAGE3_DOCUMENTED_APPROVALS.has("SW-P3-06"), false, "SW-P3-06 is not approved by this change");
  assert.equal(L.value.absoluteFloorMinutes, 45);
  assert.equal(L.value.floorShareTolerance, 0.05);
  // Reproduction of the finding: 20 + 20 + 40 → 20 + 20 + 44 raises the share from 50 % to 52.4 % – now an explicit, bounded case.
  assert.equal(longShareAllowed(44, 84, 0.50), true);
  assert.equal(longShareAllowed(45, 85, 0.50), true); // 52.9 %
  // No unbounded exception: a week concentrated on the long run is refused even below 45 min.
  assert.equal(longShareAllowed(45, 75, 0.50), false); // 15 + 15 + 45 = 60 %
  assert.equal(longShareAllowed(40, 70, 0.50), false); // 15 + 15 + 40 = 57 %
  // Above 45 min the level value applies without tolerance.
  assert.equal(longShareAllowed(46, 86, 0.50), false); // 53.5 %
  assert.equal(longShareAllowed(50, 100, 0.50), true);
  // E/X: the minimum E week 20 + 20 + 35 (46.7 %) stays allowed, 20 + 20 + 44 (52.4 %) is above 45 % + 5 points.
  assert.equal(longShareAllowed(35, 75, 0.45), true);
  assert.equal(longShareAllowed(44, 84, 0.45), false);
});

test("Final P2 long-run share in the decision: beginners keep developing (another axis), budget and distance limits stay effective", () => {
  // I 20/20/40: long run to 45 (52.9 %), within the B-5 ceiling.
  const a = longStep("I", [20, 20], 40, 84);
  assert.equal(a.decision, "develop_long");
  assert.equal(a.dose.long, 45);
  // I 15/15/40 (57 %): no long-run step, the easy runs grow instead – no stagnation.
  const b = longStep("I", [15, 15], 40, 75);
  assert.equal(b.decision, "develop_volume", JSON.stringify(b.checks));
  assert.ok(b.checks.some((c) => c.axis === "long" && c.reason === "LONG_SHARE_RULE"));
  assert.equal(b.dose.long, 40);
  // E 20/20/40 (50 % > 45 %): the easy runs grow first.
  const c = longStep("E", [20, 20], 40, 84);
  assert.equal(c.decision, "develop_volume");
  // Week ceiling unchanged: without headroom nothing grows (basis 76 → ceiling 79.8 < 80 min planned).
  const d = longStep("I", [20, 20], 40, 76);
  assert.ok(d.decision !== "develop_long" && (d.dose?.long ?? 40) <= 40, JSON.stringify(d));
  // Distance protection is unchanged (covered by pekiPackage3.test.mjs "under distance protection a long-run step never crosses
  // the personal distance limit"): the share rule is checked after the long-run cap, never instead of it.
});

// ---------------------------------------------------------------------------------------------------------------
// 2./3. Pace steps through the real server path
// ---------------------------------------------------------------------------------------------------------------
const P4CTX = { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P4_ALL_APPROVALS), foundations: FOUNDATIONS };
const START = "2026-12-23";
const entry = (km, minutes, date) => ({ distanceKm: km, timeMinutes: minutes, date, kind: "race_best", source: "self_reported" });
const recorded = (d, km, minutes) => ({ id: "race-" + d, type: "running", date: at(d, "05:00"), duration: minutes, distance: km, source: "screenshot", validationStatus: "user_confirmed" });

/** 10 km 52:00 recorded; the runner completes every unit with tolerated feedback. Only server actions change the plan. */
async function runner(firstResult = entry(10, 52, "2026-12-20")) {
  const x = startOf("10K-experienced");
  x.profile.performanceResults = [firstResult];
  const r = await step(x.sim, at(START, "18:00"), {}, "create", { profile: x.profile, readiness: FRESH });
  assert.ok(r.ok, JSON.stringify(r.body));
  x.execute = (until, feedback = {}) => {
    for (const u of workoutsOf(x.sim.state.plan)) {
      if (!u.scientific || u.kind === "race" || u.status !== "planned" || u.date <= START || u.date >= until) continue;
      const m = u.scientific.durationSeconds / 60;
      x.sim.acts.push({ id: "a-" + u.id, type: "running", date: at(u.date, "05:00"), duration: m, distance: Math.round(m * 6000 / x.p.pace) / 100, source: "screenshot", validationStatus: "user_confirmed" });
      x.sim.links.push({ activity_id: "a-" + u.id, workout_id: u.id });
      Object.assign(u, { status: "completed", linkedActivityId: "a-" + u.id, feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: at(u.date, "08:00"), ...feedback } });
    }
  };
  x.review = (monday) => paceReview({ state: x.sim.state, activities: x.sim.acts, now: at(monday), readiness: { reportedAt: at(monday, "06:00"), ...FRESH } }, P4CTX);
  x.index = () => x.sim.state.plan.scientific.package4?.pacing?.index;
  return x;
}
/** Weekly server routine of the simulated runner: basis review, pace step, progression – as in the sim. */
async function week(x, monday, { performance, reject = false } = {}) {
  x.execute(monday);
  await step(x.sim, at(monday), {}, "basis_review");
  const pace = await step(x.sim, at(monday), {}, reject ? "pace_reject" : "pace_update", performance ? { performance } : {});
  const p3 = await step(x.sim, at(monday), {}, "progression");
  return { pace, p3 };
}
const mondays = (from, n) => Array.from({ length: n }, (_, i) => pekiAddDays(from, 7 * i));

test("Final P2 pace improvement: 52:00 → 49:30 – 314.5 → 305.1 (capped), then a second step to 300.3 on the same reference", async () => {
  const x = await runner();
  assert.equal((await step(x.sim, at("2026-12-28"), {}, "pace_update")).body.package4.decision, "start");
  assert.equal(x.index(), 314.5);
  const log = [];
  for (const m of mondays("2027-01-04", 8)) {
    let performance;
    if (m === "2027-01-25") { x.sim.acts.push(recorded("2027-01-24", 10, 49.5)); performance = entry(10, 49.5, "2027-01-24"); }
    const r = await week(x, m, { performance });
    log.push([m, r.pace.ok ? r.pace.body.package4.decision : "hold", x.index(), r.p3.ok ? r.p3.body.package3.details.decision : "hold"]);
  }
  const steps = log.filter((l) => l[1] === "faster");
  assert.equal(steps.length, 2, JSON.stringify(log));
  assert.equal(steps[0][2], 305.1);
  assert.equal(steps[1][2], 300.3, "the second step reaches the reference itself, never beyond it");
  // 21-day minimum gap between the two faster steps.
  assert.ok((Date.parse(steps[1][0]) - Date.parse(steps[0][0])) / 864e5 >= 21, JSON.stringify(log));
  // Never intensity and volume in the same week.
  for (const l of log) if (l[1] === "faster") assert.ok(l[3] === "hold" || l[3] === "reduce", JSON.stringify(l));
  // After reaching the reference nothing more is proposed for it.
  const after = x.review("2027-03-08");
  assert.notEqual(after.decision, "faster");
});

test("Final P2 pace improvement: the further step is blocked by negative feedback, an interruption and an outdated reference", async () => {
  // Negative feedback after the first step: approach stays on hold.
  const x = await runner();
  await step(x.sim, at("2026-12-28"), {}, "pace_update");
  for (const m of mondays("2027-01-04", 3)) await week(x, m);
  x.sim.acts.push(recorded("2027-01-24", 10, 49.5));
  await week(x, "2027-01-25", { performance: entry(10, 49.5, "2027-01-24") });
  assert.equal(x.index(), 305.1);
  for (const m of mondays("2027-02-01", 3)) await week(x, m);
  x.execute("2027-02-22", { pain: "mild", recovery: "very_tired", rpe: 8 });
  const neg = x.review("2027-02-22");
  assert.notEqual(neg.decision, "faster", JSON.stringify(neg.reasons));

  // Interruption (≥ 14 days without a run after the reference): no approach, the paces are suspended or kept.
  const y = await runner();
  await step(y.sim, at("2026-12-28"), {}, "pace_update");
  for (const m of mondays("2027-01-04", 3)) await week(y, m);
  y.sim.acts.push(recorded("2027-01-24", 10, 49.5));
  await week(y, "2027-01-25", { performance: entry(10, 49.5, "2027-01-24") });
  const gap = y.review("2027-02-22"); // no run between 25 Jan and 22 Feb
  assert.notEqual(gap.decision, "faster", JSON.stringify(gap.reasons));

  // Outdated reference (older than 56 days): no further approach.
  const old = y.review("2027-03-29");
  assert.notEqual(old.decision, "faster");
});

test("Final P2 pace improvement: the validator still rejects a step past the reference or a forged same-reference step", async () => {
  const x = await runner();
  await step(x.sim, at("2026-12-28"), {}, "pace_update");
  for (const m of mondays("2027-01-04", 3)) await week(x, m);
  x.sim.acts.push(recorded("2027-01-24", 10, 49.5));
  await week(x, "2027-01-25", { performance: entry(10, 49.5, "2027-01-24") });
  const prev = structuredClone(x.sim.state);
  // Forge: same reference, index beyond the reference and without the step's spacing.
  const forged = structuredClone(prev);
  const p4 = forged.plan.scientific.package4;
  p4.pacing = { ...p4.pacing, index: 290 };
  forged.plan.scientific.revision += 1;
  forged.plan.adjustments.push({ id: "scientific:p4:pace:faster:forged", createdAt: at("2027-02-01"), reason: "x", change: JSON.stringify({ kind: "pace_update", decision: "faster", effectiveFrom: "2027-02-08", before: [], after: [] }) });
  assert.notEqual(validateScientificRevision(prev, forged, "2027-02-01", x.sim.acts), null);
});

test("Final P2 pace vs. volume: a declined intensity increase is not offered again and Package 3 develops the volume", async () => {
  const x = await runner();
  await step(x.sim, at("2026-12-28"), {}, "pace_update");
  await week(x, "2027-01-04");
  // Race-specific quality is offered on 11 Jan; the runner declines it.
  x.execute("2027-01-11");
  const offered = x.review("2027-01-11");
  assert.equal(offered.decision, "race_specific");
  await step(x.sim, at("2027-01-11"), {}, "basis_review");
  const rej = await step(x.sim, at("2027-01-11"), {}, "pace_reject");
  assert.ok(rej.ok, JSON.stringify(rej.body));
  assert.ok(x.sim.state.plan.adjustments.at(-1).id.startsWith(P4_REJECT_ENTRY));
  // The same week Package 3 may already develop the load.
  const p3 = await step(x.sim, at("2027-01-11"), {}, "progression");
  assert.ok(p3.ok && p3.body.package3.details.decision.startsWith("develop"), JSON.stringify(p3.body).slice(0, 400));
  // In the following weeks: no renewed proposal, Package 3 is not held by a pending pace step.
  for (const m of mondays("2027-01-18", 4)) {
    x.execute(m);
    const r = x.review(m);
    assert.notEqual(r.decision, "race_specific", m + " " + JSON.stringify(r.reasons));
    assert.equal(paceGrowthPending(r), false, m);
    const o = await week(x, m);
    if (!o.p3.ok) assert.ok(!o.p3.body.reasons?.includes("PACE_STEP_FIRST"), m + " " + JSON.stringify(o.p3.body.reasons));
  }
});

test("Final P2 pace vs. volume: a new performance re-opens the review; reductions are never suppressed by a decline", async () => {
  const x = await runner();
  await step(x.sim, at("2026-12-28"), {}, "pace_update");
  await week(x, "2027-01-04");
  x.execute("2027-01-11");
  await step(x.sim, at("2027-01-11"), {}, "pace_reject");
  await step(x.sim, at("2027-01-11"), {}, "progression");
  // A clearly better result two weeks later: a faster step is proposed again (newer performance).
  for (const m of mondays("2027-01-18", 1)) await week(x, m);
  x.execute("2027-01-25");
  x.sim.acts.push(recorded("2027-01-24", 10, 49.5));
  const better = paceReview({ state: x.sim.state, activities: x.sim.acts, now: at("2027-01-25"), readiness: { reportedAt: at("2027-01-25", "06:00"), ...FRESH }, performance: entry(10, 49.5, "2027-01-24") }, P4CTX);
  assert.equal(better.decision, "faster", JSON.stringify(better.reasons));
  // Two clearly weaker recorded results after a declined increase: the paces still become slower.
  const y = await runner();
  await step(y.sim, at("2026-12-28"), {}, "pace_update");
  await week(y, "2027-01-04");
  y.execute("2027-01-11");
  await step(y.sim, at("2027-01-11"), {}, "pace_reject");
  y.sim.acts.push(recorded("2027-01-16", 10, 55));
  await week(y, "2027-01-18", { performance: entry(10, 55, "2027-01-16") });
  y.sim.acts.push(recorded("2027-01-23", 10, 55.5));
  y.execute("2027-01-25");
  const worse = paceReview({ state: y.sim.state, activities: y.sim.acts, now: at("2027-01-25"), readiness: { reportedAt: at("2027-01-25", "06:00"), ...FRESH }, performance: entry(10, 55.5, "2027-01-23") }, P4CTX);
  assert.equal(worse.decision, "slower", JSON.stringify(worse.reasons));
});

// ---------------------------------------------------------------------------------------------------------------
// 4. Findings of the whole-plan simulations (normal deviations, re-plans)
// ---------------------------------------------------------------------------------------------------------------
import { PACKAGE2_DRAFT } from "../shared/domain/peki/scientific/package2.ts";
import { simulateProfile } from "../docs/scientific-training/repro-final/final-plans.mjs";

function practicalWeek(level, { units, completed, missed, plannedMinutes, doneMinutes, completedPlannedMinutes }) {
  const weeks = ["2027-01-25", "2027-01-18"].map((monday) => ({ monday, protected: false, plannedMinutes, doneMinutes, completedPlannedMinutes, units, completed, missed, negative: false, longMinutes: 60, runs: units }));
  return progressionDecision({ goal: "10k", ref: { level, weekly: 160, d30: 70, l30: 12 }, dose: { easy: [35, 35, 30], long: 60, quality: 0 }, easyPace: PACE, weeks, sinceStep: weeks.map((w) => w.monday),
    nextWeekProtected: false, freeNonAdjacentDay: false, sessionsAvailable: 4, adoptionPending: false, policy: P3_POLICIES.practical, fineLong: false }, P3CTX);
}

test("Final simulations: with SW-P3-11 one missed unit of a 4-run week is a normal week (80 % of the units actually run)", () => {
  // 4 units of 160 min, one 35-min unit missed, the other three run as planned (125 of 125 min).
  const one = practicalWeek("E", { units: 4, completed: 3, missed: 1, plannedMinutes: 160, doneMinutes: 125, completedPlannedMinutes: 125 });
  assert.notEqual(one.decision, "maintain", JSON.stringify(one));
  assert.ok(!one.reasons.includes("NEEDS_TOLERATED_WEEKS"), JSON.stringify(one.reasons));
  // Two missed units or clearly shortened runs still do not count.
  const two = practicalWeek("E", { units: 4, completed: 2, missed: 2, plannedMinutes: 160, doneMinutes: 90, completedPlannedMinutes: 90 });
  assert.ok(two.decision !== "develop_volume" && two.decision !== "develop_long", JSON.stringify(two));
  const short = practicalWeek("E", { units: 4, completed: 3, missed: 1, plannedMinutes: 160, doneMinutes: 90, completedPlannedMinutes: 125 });
  assert.ok(short.decision !== "develop_volume" && short.decision !== "develop_long", JSON.stringify(short));
});

test("Final simulations: normal deviations never shrink the plan step by step (weekly fulfilment ≥ 80 %, deload weeks no longer bias the review), re-plans keep the quality session", async () => {
  assert.equal(PACKAGE2_DRAFT.declineTrigger.value, 0.80);
  for (const key of ["1-5K-beginner", "4-HM-sub2", "10-ambitious"]) {
    const r = await simulateProfile(key);
    assert.deepEqual(r.violations, [], key);
    // Loading weeks: not deload, not taper/race and not the two weeks before the race (a taper day can start mid-week).
    const loading = r.weeks.filter((w) => w.phase !== "taper" && w.phase !== "race" && !w.deload && w.minutes > 0 && w.monday < pekiAddDays(r.race, -13));
    const start = loading[0].minutes, min = Math.min(...loading.map((w) => w.minutes));
    assert.ok(min >= 0.8 * start, `${key}: lowest loading week ${min} vs start ${start}`);
    // E/X plans: a loading week of four or more runs keeps its quality session after re-plans (no dropped units).
    if (r.level !== "I") for (const w of loading.filter((x) => x.runs >= 4)) assert.ok(w.quality.length >= 1 || w.monday < "2027-01-04", `${key} ${w.monday}: ${JSON.stringify(w)}`);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// 5. P1 finding of the independent final review: one more run per week needs weeks at the full previous frequency
// ---------------------------------------------------------------------------------------------------------------
import { SCIENTIFIC_ENGINE_VERSION as V } from "../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan } from "../shared/domain/peki/scientific/planner.ts";
import { SERVER_PILOT_CONTEXT, handleScientificAction } from "../shared/domain/peki/scientific/server.ts";
import { P3_STEP_ENTRY } from "../shared/domain/peki/scientific/package3Core.ts";
import { pekiMondayOf } from "../shared/domain/peki/pekiRunEligibility.ts";
import { START as SIM_START } from "../docs/scientific-training/repro-package2/package2-sim.mjs";
import { createScientificDb } from "./support/scientificDbFake.mjs";

/** Decision only: `runs` planned 20-min easy runs (E: plus a long run), `done` of them completed in both weeks. */
function frequencyCase(runs, done, { week = {}, lastWeek = {}, ...input } = {}) {
  const level = runs >= 3 ? "E" : "I";
  const dose = level === "I" ? { easy: Array(runs).fill(20), long: null, quality: 0 } : { easy: Array(runs - 1).fill(30), long: 50, quality: 0 };
  const total = dose.easy.reduce((s, m) => s + m, 0) + (dose.long ?? 0), weekly = level === "I" ? 60 : total + 20;
  const facts = { protected: false, plannedMinutes: total, doneMinutes: Math.round(total * done / runs), completedPlannedMinutes: Math.round(total * done / runs), units: runs, completed: done, missed: runs - done, negative: false, longMinutes: dose.long ?? 0, runs, ...week };
  const weeks = [{ ...facts, monday: "2027-01-25", ...lastWeek }, { ...facts, monday: "2027-01-18" }];
  return progressionDecision({ goal: "10k", ref: { level, weekly, d30: dose.long ?? 20, l30: 9 }, dose, easyPace: PACE, weeks, sinceStep: weeks.map((w) => w.monday), ...(level === "I" ? {} : { unrealisable: ["volume"] }), // 10 km: frequency is judged after the volume
    nextWeekProtected: false, freeNonAdjacentDay: true, sessionsAvailable: 6, adoptionPending: false, policy: P3_POLICIES.protected, ...input }, P3CTX);
}
const runsOf = (d) => d.dose.easy.length + (d.dose.long !== null ? 1 : 0) + (d.dose.quality > 0 ? 1 : 0);

test("Final P1 frequency: 1 of 2, 2 of 3 and 3 of 4 runs per week never add a run; the same weeks completed in full do", () => {
  for (const runs of [2, 3, 4]) {
    const partial = frequencyCase(runs, runs - 1);
    assert.ok(runsOf(partial) <= runs, `${runs - 1}/${runs}: ${JSON.stringify(partial)}`);
    const full = frequencyCase(runs, runs);
    assert.equal(full.decision, "change_frequency", `${runs}/${runs}: ${JSON.stringify(full)}`);
    assert.equal(runsOf(full), runs + 1);
    assert.equal(full.evidenceWeeks.length, 2);
    // One full and one incomplete week are not enough either, in both orders.
    assert.ok(runsOf(frequencyCase(runs, runs, { lastWeek: { completed: runs - 1, missed: 1 } })) <= runs);
    assert.ok(runsOf(frequencyCase(runs, runs - 1, { lastWeek: { completed: runs, missed: 0 } })) <= runs);
  }
});

test("Final P1 frequency: separate from the general tolerance – another axis may still develop; negative or unknown tolerance and thin weeks add no run", () => {
  // The practical tolerance stays: with one missed unit the decision is not "NEEDS_TOLERATED_WEEKS".
  const other = frequencyCase(4, 3);
  assert.ok(!other.reasons.includes("NEEDS_TOLERATED_WEEKS"), JSON.stringify(other));
  assert.ok(other.checks.some((c) => c.axis === "frequency" && c.reason === "FREQUENCY_NOT_COMPLETED"), JSON.stringify(other.checks));
  for (const [name, o] of Object.entries({
    negative: { lastWeek: { negative: true } }, "both negative": { week: { negative: true } }, "load signal": { loadSignal: "RECOVERY_REDUCE" },
    "no feedback": { lastWeek: { unrated: 1 } }, "week planned with fewer runs": { lastWeek: { units: 1, completed: 1 } }, "after a reduction four weeks": { toleratedWeeksRequired: 4 },
  })) assert.ok(runsOf(frequencyCase(2, 2, o)) <= 2, name);
});

const RUNNER = "00000000-0000-4000-8000-0000000000f5";
const MON0 = pekiMondayOf(SIM_START), DUE = pekiAddDays(MON0, 21);
/** Beginner with a plan of two 20-min runs per week (documented before: 3 × 20); `done(index, monday)` → unit completed. */
function twoRunPlan({ done, feedback = {}, stored = true }) {
  const run = (id, d, min) => ({ id, type: "running", date: at(d, "05:00"), duration: min, distance: Math.round(min * 60 / 4.5) / 100, source: "screenshot", validationStatus: "user_confirmed" });
  const acts = [1, 2, 3].flatMap((w) => [1, 3, 5].map((d) => run(`h${w}-${d}`, pekiAddDays(MON0, -7 * w + d), 20))), links = [];
  const dose = { level: "I", easy: [20, 20], long: null, weeklyMinutes: 40, runs: 2 };
  const { plan } = generateScientificPlan({ profile: { eventName: "Freq", eventDate: pekiAddDays(MON0, 216), distanceKm: 10, currentWeeklyKm: 0, recentLongestKm: 0, experience: "beginner", trainingDays: [2, 4, 6],
    footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [], readiness: { reportedAt: at(SIM_START, "06:00"), ...FRESH } }, activities: acts, now: at(SIM_START, "18:00"), context: SERVER_PILOT_CONTEXT,
    planId: "11111111-2222-4333-8444-555555555555", idPrefix: "f0", package3: { easy: [20, 20], long: null, weeklyMinutes: 40, runs: 2, weekCeiling: 63, longCap: 33, fineLong: true } });
  if (stored) plan.scientific.package3 = { dose, rules: { week: "b5", long: "distance_protected" }, fineLong: true, step: { decision: "start", confirmedOn: MON0, effectiveFrom: MON0 } };
  const index = {};
  for (const w of workoutsOf(plan)) {
    if (w.kind === "race" || w.date <= SIM_START || w.date >= DUE) continue;
    const m = pekiMondayOf(w.date); index[m] = (index[m] ?? -1) + 1;
    if (!done(index[m], m)) { w.status = "missed"; continue; }
    const a = run("a-" + w.id, w.date, w.scientific.durationSeconds / 60);
    acts.push(a); links.push({ activity_id: a.id, workout_id: w.id });
    Object.assign(w, { status: "completed", linkedActivityId: a.id, feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: at(w.date, "08:00"), ...feedback } });
  }
  assert.deepEqual([index[pekiAddDays(MON0, 7)], index[pekiAddDays(MON0, 14)]], [1, 1], "two planned runs in both evidence weeks");
  return { state: { schemaVersion: 1, plan, history: [] }, acts, links };
}
async function progress(s) {
  const db = createScientificDb({ userId: RUNNER, now: () => at(DUE), state: s.state, activities: s.acts });
  db.links = structuredClone(s.links); db.setMode("pilot"); db.setGrant(RUNNER, true); db.setOptIn(true);
  const r = await handleScientificAction({ action: "preview", kind: "progression", requestId: "req-frequency-1", clientEngine: V, readiness: FRESH }, { ...db.deps(), package3Context: () => P3CTX });
  return r.body;
}
const runsAfter = (body) => body.package3?.details.doseAfter.runs ?? 2;
const ALL = () => true, ONE_OF_TWO = (i, m) => m === MON0 || i === 0;

test("Final P1 frequency (server): two weeks with one of two runs never lead to three runs – corridor return, frequency axis and start dose", async () => {
  for (const stored of [true, false]) {
    const partial = await progress(twoRunPlan({ done: ONE_OF_TWO, stored }));
    assert.ok(runsAfter(partial) <= 2, `stored ${stored}: ${JSON.stringify(partial.package3?.details)}`);
    const latestOnly = await progress(twoRunPlan({ done: (i, m) => m !== pekiAddDays(MON0, 14) || i === 0, stored }));
    assert.ok(runsAfter(latestOnly) <= 2, `stored ${stored}, latest week incomplete`);
    const negative = await progress(twoRunPlan({ done: ALL, stored, feedback: { recovery: "very_tired", rpe: 8 } }));
    assert.ok(runsAfter(negative) <= 2, `stored ${stored}, negative feedback`);
    const full = await progress(twoRunPlan({ done: ALL, stored }));
    assert.equal(full.status, "preview");
    assert.equal(runsAfter(full), 3, `stored ${stored}: full weeks still allow the third run`);
  }
});

test("Final P1 frequency (validator): a forged frequency step is refused, whatever the entry calls it", async () => {
  const s = twoRunPlan({ done: ALL }), body = await progress(s);
  const linked = s.links.map((l) => l.workout_id);
  const next = { ...s.state, plan: body.plan };
  const check = (prev, n) => validateScientificRevision(prev, n, DUE, linked);
  assert.equal(check(s.state, next), null, "the genuine step is valid");
  const entry = (state, fn) => { const e = state.plan.adjustments.at(-1), c = JSON.parse(e.change); fn(c, e); e.change = JSON.stringify(c); };
  const evidence = JSON.parse(next.plan.adjustments.at(-1).change).evidence.units;
  assert.equal(evidence.length, 4, "both units of both weeks are consumed");
  // The step computed for full weeks, presented on a plan in which one unit per week, or in one week only, was not run.
  for (const weeks of [[7, 14], [7], [14]]) {
    const prev = structuredClone(s.state), forged = structuredClone(next), missed = [];
    for (const state of [prev, forged]) for (const offset of weeks) {
      const u = workoutsOf(state.plan).filter((w) => pekiMondayOf(w.date) === pekiAddDays(MON0, offset))[1];
      u.status = "missed"; delete u.feedback; delete u.linkedActivityId; missed.push(u.id);
    }
    entry(forged, (c) => { c.evidence.units = c.evidence.units.filter((u) => !missed.includes(u)); });
    assert.equal(check(prev, forged), "p3_frequency_evidence", "weeks " + weeks);
  }
  // Tolerated units without feedback or with negative feedback are no frequency evidence.
  for (const change of [(u) => { delete u.feedback; }, (u) => { u.feedback.pain = "mild"; }]) {
    const prev = structuredClone(s.state), forged = structuredClone(next);
    for (const state of [prev, forged]) change(workoutsOf(state.plan).find((w) => w.id === evidence[0]));
    assert.ok(["p3_frequency_evidence", "evidence_invalid"].includes(check(prev, forged)));
  }
  // Evidence that names only some of the units would leave the rest for a second step (B-4).
  const partial = structuredClone(next); entry(partial, (c) => { c.evidence.units = c.evidence.units.slice(0, 2); });
  assert.equal(check(s.state, partial), "p3_frequency_evidence");
  // No stored dose: a wrong previous frequency or another decision name does not hide the additional run.
  const t = twoRunPlan({ done: ONE_OF_TWO, stored: false });
  const full = structuredClone(next);
  const hidden = { ...structuredClone(t.state), plan: { ...full.plan, weeks: [...t.state.plan.weeks.filter((w) => w.startsOn < pekiAddDays(DUE, 7)), ...full.plan.weeks.filter((w) => w.startsOn >= pekiAddDays(DUE, 7))] } };
  const units = workoutsOf(t.state.plan).filter((w) => w.status === "completed" && w.date >= pekiAddDays(MON0, 7)).map((w) => w.id);
  const tLinked = t.links.map((l) => l.workout_id);
  for (const decision of ["change_frequency", "develop_volume", "start"]) {
    const n = structuredClone(hidden);
    n.plan.scientific.package3.step.decision = decision;
    if (decision !== "change_frequency") delete n.plan.scientific.package3.previousDose;
    entry(n, (c, e) => {
      e.id = P3_STEP_ENTRY + decision + ":req-forged-0001"; c.decision = decision; c.evidence.units = units;
      if (decision === "develop_volume") c.doseBefore = { level: "I", easy: [20, 20, 15], long: null, weeklyMinutes: 55, runs: 3 };
    });
    assert.equal(validateScientificRevision(t.state, n, DUE, tLinked), "p3_frequency_evidence", decision);
  }
});
