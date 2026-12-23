// Phase 9.5d.8b.2a: RC-08 (training history and data quality) and D20 (goal time vs. current performance). Synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assessBasis, dayDiff } from "../shared/domain/peki/scientific/observation.ts";
import { pekiMondayOf } from "../shared/domain/peki/pekiRunEligibility.ts";
import { generateScientificPlan } from "../shared/domain/peki/scientific/planner.ts";
import { previewScientificUpgrade } from "../shared/domain/peki/scientific/revision.ts";
import { TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { performanceStatus, trainingHistory } from "../shared/domain/peki/scientific/dataQuality.ts";
import { generatePekiPlan } from "../shared/domain/peki/pekiEngine.ts";
import { NOW, TODAY, day, freshCheckIn, profile, run } from "./support/scientificFixtures.mjs";

const PLAN_ID = "11111111-2222-4333-8444-555555555555";
/** `weeks` observed weeks (newest first) of 4 runs, the last of each week a long run. `skip` leaves out given week indexes. */
function history(weeks, { skip = [], long = 105 } = {}) {
  const rows = [];
  for (let w = 0; w < weeks; w += 1) {
    if (skip.includes(w)) continue;
    // B-3: history weeks are complete calendar weeks (Monday–Sunday) before the current week; runs Mon, Wed, Thu, Sat.
    const monday = -(dayDiff(pekiMondayOf(TODAY), TODAY) + 7 * (w + 1));
    for (const [i, offset] of [0, 2, 3, 5].entries()) rows.push(run(monday + offset, i === 3 ? long : 45, i === 3 ? 16.8 : 7.2));
  }
  return rows;
}
const marathon = (extra = {}) => profile({ goal: "m", experience: "experienced", weeks: 18, readiness: freshCheckIn(), ...extra });
const plan = (p, activities) => generateScientificPlan({ profile: p, activities, now: NOW, context: TEST_ONLY_CONTEXT, planId: PLAN_ID, createdAt: NOW });

test("RC-08: a missing consistency self-report is not 12 weeks; observed weeks alone cannot reach level X", () => {
  const basis = (p, acts) => assessBasis({ profile: p, activities: acts, today: TODAY, now: NOW });
  assert.equal(basis(marathon(), history(3)).level, "E", "3 observed weeks without self-report");
  assert.equal(basis(marathon(), history(8)).level, "E", "8 weeks of runs: the W28 window shows at most 4");
  assert.equal(basis(marathon({ recentConsistencyWeeks: 8 }), history(3)).level, "E");
  // The existing 12-week requirement still applies to an explicit self-report (unchanged rule).
  assert.equal(basis(marathon({ recentConsistencyWeeks: 12 }), history(4)).level, "X");
  assert.equal(basis(marathon({ recentConsistencyWeeks: 12, experience: "beginner" }), history(4)).level === "X", false);
});

test("RC-08: observed weeks, weeks without runs, missing history and own details are reported separately", () => {
  const three = plan(marathon({ recentConsistencyWeeks: 8 }), history(3));
  assert.equal(three.status, "planCandidate");
  const h = trainingHistory(three.plan);
  assert.equal(h.windowWeeks, 4);
  assert.equal(h.observedWeeks, 3, "three observed weeks are never shown as eight");
  assert.equal(h.weeksBeforeRecords, 1);
  assert.equal(h.weeksWithoutRecordedRuns, 0);
  assert.equal(h.selfReported.consistencyWeeks, 8, "the self-report is listed as such, not as observed");
  assert.deepEqual(h.weeks.map((w) => w.state), ["observed", "observed", "observed", "before_records"]);

  const gap = trainingHistory(plan(marathon(), history(4, { skip: [1] })).plan);
  assert.deepEqual(gap.weeks.map((w) => w.state), ["observed", "no_recorded_runs", "observed", "observed"], "a gap inside the history is a week without recorded runs");
  assert.equal(gap.weeksWithoutRecordedRuns, 1);
  assert.equal(gap.weeksBeforeRecords, 0);

  const breakPlan = plan(marathon({ readiness: freshCheckIn("fresh", { confirmedBreakSince: day(-(dayDiff(pekiMondayOf(TODAY), TODAY) + 28)) }) }), history(1));
  assert.equal(breakPlan.status, "planCandidate");
  assert.deepEqual(trainingHistory(breakPlan.plan).weeks.map((w) => w.state), ["observed", "confirmed_break", "confirmed_break", "confirmed_break"],
    "a confirmed break is not missing data");

  const selfOnly = plan(marathon({ currentWeeklyKm: 35, recentLongestKm: 18, recentConsistencyWeeks: 8 }), []);
  assert.equal(selfOnly.status, "planCandidate");
  const s = trainingHistory(selfOnly.plan);
  assert.equal(s.observedWeeks, 0);
  assert.equal(s.weeksBeforeRecords, 4, "no recorded runs at all: the whole window is missing history");
  assert.equal(s.basisSource, "self_reported");
  assert.deepEqual(s.selfReported, { experience: "experienced", consistencyWeeks: 8, weeklyKm: 35, longestKm: 18 });
});

test("D20: the goal time is kept apart from current performance and never changes the plan", () => {
  const without = plan(marathon(), history(4));
  const withGoal = plan(marathon({ goalTimeMinutes: 240 }), history(4));
  assert.deepEqual(withGoal.plan.weeks, without.plan.weeks, "same sessions with and without goal time");
  assert.deepEqual(withGoal.plan.scientific.pace, without.plan.scientific.pace, "no pace from the goal time");
  assert.equal(withGoal.plan.racePaceSecondsPerKm, undefined, "no race pace without a reference");
  const perf = performanceStatus(withGoal.plan);
  assert.deepEqual(perf.goal, { distanceKm: 42.195, goalTimeMinutes: 240 });
  assert.deepEqual(perf.references, []);
  assert.equal(perf.racePaceFromReference, false);
  assert.deepEqual(perf.goalAssessment, { status: "locked", approvals: ["SW-30", "SW-31"] });

  const refs = [
    { distanceKm: 21.0975, timeMinutes: 125, date: day(-30), kind: "race_best", source: "self_reported" },
    { distanceKm: 42.195, timeMinutes: 262, date: day(-20), kind: "race_best", source: "self_reported" },
  ];
  const referenced = plan(marathon({ goalTimeMinutes: 240, performanceResults: refs }), history(4));
  const p2 = performanceStatus(referenced.plan);
  assert.deepEqual(p2.references.map((r) => [r.distanceKm, r.ageDays, r.sameDistance, r.usedForRacePace, r.source]),
    [[42.195, 20, true, true, "self_reported"], [21.0975, 30, false, false, "self_reported"]], "source and age are shown; only the same distance feeds the race pace");
  assert.equal(p2.racePaceFromReference, true);
  assert.equal(referenced.plan.racePaceSecondsPerKm, Math.round(262 * 60 / 42.195), "race pace comes from the reference, not from the goal time 4:00");
});

// 9.5d.8b.2a Codex P2: modern list and legacy scalar fields hold the same performance; it is shown once.
const result = (distanceKm, timeMinutes, offset, kind = "race_best") => ({ distanceKm, timeMinutes, date: day(offset), kind, source: "self_reported" });
const legacyFields = (distanceKm, timeMinutes, offset) => ({ performanceDistanceKm: distanceKm, performanceTimeMinutes: timeMinutes, performanceDate: day(offset) });
const refsOf = (extra) => {
  const out = plan(marathon(extra), history(4));
  assert.equal(out.status, "planCandidate");
  return { out, perf: performanceStatus(out.plan) };
};
const brief = (perf) => perf.references.map((r) => [r.distanceKm, r.timeMinutes, r.ageDays, r.kind, r.origin, r.usedForRacePace]);

test("D20 dedup: identical modern and legacy reference is one reference; the modern kind and metadata are kept", () => {
  const { out, perf } = refsOf({ performanceResults: [result(42.195, 262, -20, "training_test")], ...legacyFields(42.195, 262, -20) });
  assert.deepEqual(brief(perf), [[42.195, 262, 20, "training_test", "both", true]]);
  assert.equal(perf.references.filter((r) => r.usedForRacePace).length, 1, "exactly one used reference");
  // The deduplication is display only: pace and plan are the same as with the modern entry alone.
  const modernOnly = plan(marathon({ performanceResults: [result(42.195, 262, -20, "training_test")] }), history(4));
  assert.deepEqual(out.plan.scientific.pace, modernOnly.plan.scientific.pace);
  assert.deepEqual(out.plan.weeks, modernOnly.plan.weeks);
  assert.equal(out.plan.racePaceSecondsPerKm, modernOnly.plan.racePaceSecondsPerKm);
});

test("D20 dedup: several identical modern entries, legacy only, and the more meaningful kind", () => {
  assert.deepEqual(brief(refsOf({ performanceResults: [result(42.195, 262, -20), result(42.195, 262, -20)] }).perf), [[42.195, 262, 20, "race_best", "performance_results", true]]);
  assert.deepEqual(brief(refsOf(legacyFields(42.195, 262, -20)).perf), [[42.195, 262, 20, "unspecified", "legacy_fields", true]], "legacy only stays visible");
  // Legacy listed with a modern twin: the modern (specific) kind wins regardless of where the legacy entry sits.
  assert.deepEqual(brief(refsOf({ performanceResults: [result(21.0975, 125, -30, "race_best")], ...legacyFields(21.0975, 125, -30) }).perf),
    [[21.0975, 125, 30, "race_best", "both", false]]);
});

test("D20 dedup: different actual performances are never merged", () => {
  // Same distance and date, different times.
  assert.deepEqual(brief(refsOf({ performanceResults: [result(42.195, 262, -20)], ...legacyFields(42.195, 270, -20) }).perf).map((r) => r[1]).sort(), [262, 270]);
  // Same distance and time, different dates.
  assert.deepEqual(brief(refsOf({ performanceResults: [result(42.195, 262, -20)], ...legacyFields(42.195, 262, -40) }).perf).map((r) => r[2]), [20, 40]);
  // Different race distances with the same time and date.
  assert.deepEqual(brief(refsOf({ performanceResults: [result(10, 50, -20), result(5, 50, -20)] }).perf).map((r) => r[0]).sort((a, b) => a - b), [5, 10]);
  const mixed = refsOf({ performanceResults: [result(42.195, 262, -20), result(42.195, 262, -20), result(10, 48, -10)], ...legacyFields(42.195, 262, -20) }).perf;
  assert.equal(new Set(mixed.references.map((r) => r.id)).size, mixed.references.length, "unique, stable ids (React keys)");
  assert.deepEqual(mixed.references.map((r) => r.id), ["10|" + day(-10) + "|48", "42.195|" + day(-20) + "|262"]);
  assert.deepEqual(mixed.references.filter((r) => r.usedForRacePace).map((r) => r.distanceKm), [42.195], "only the same-distance reference the engine used");
});

test("D20: an upgrade does not carry the legacy goal pace (from the goal time) into the 2.x plan", () => {
  const legacy = generatePekiPlan({ eventName: "Legacy M", eventDate: day(126), distanceKm: 42.195, goalTimeMinutes: 240, currentWeeklyKm: 35, recentLongestKm: 18,
    experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: day(-8) });
  legacy.planId = PLAN_ID; legacy.createdAt = "2026-06-02T08:00:00.000Z";
  assert.equal(legacy.racePaceSecondsPerKm, Math.round(240 * 60 / 42.195), "legacy plans store the goal pace");
  const up = previewScientificUpgrade({ state: { schemaVersion: 1, plan: legacy, history: [] }, activities: history(4), now: NOW, context: TEST_ONLY_CONTEXT,
    requestId: "req-d20-upgrade-1", readiness: freshCheckIn() });
  assert.equal(up.ok, true, JSON.stringify(up).slice(0, 200));
  assert.equal("racePaceSecondsPerKm" in up.next.plan, false, "no goal-derived pace in the scientific plan");
  assert.equal(up.next.plan.profile.goalTimeMinutes, 240, "the goal time itself is kept");
});

test("D20 UI: a scientific plan never labels its reference pace as goal pace; the data basis shows the separation", () => {
  const page = readFileSync(new URL("../src/features/peki/PekiPage.tsx", import.meta.url), "utf8");
  assert.match(page, /const goalPace = saved && !scientificPlan \?/);
  assert.match(page, /Race pace from your result/);
  assert.match(page, /<PekiPlanDataQuality plan=\{pendingPlan\} \/>/);
  const ui = readFileSync(new URL("../src/features/peki/PekiPlanExplanation.tsx", import.meta.url), "utf8");
  for (const id of ["peki-history-observed", "peki-history-self", "peki-goal-time", "peki-references", "peki-no-reference", "peki-goal-assessment-locked"]) assert.ok(ui.includes(`"${id}"`), id);
  assert.doesNotMatch(ui, /\bPEKI\b/);
  const src = readFileSync(new URL("../shared/domain/peki/scientific/dataQuality.ts", import.meta.url), "utf8");
  assert.doesNotMatch(src, /goalTimeMinutes\s*\*|\/\s*goalTimeMinutes|goalPaceSecondsPerKm/, "no pace is computed from the goal time");
});
