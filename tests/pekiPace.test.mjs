import test from "node:test";
import assert from "node:assert/strict";
import { recommendPekiPaces } from "../shared/domain/peki/pekiPace.ts";

const AS_OF = "2026-12-07T12:00:00+01:00";
const profile = (overrides = {}) => ({
  eventName: "Spring 5K", eventDate: "2027-04-01", distanceKm: 5,
  currentWeeklyKm: 15, recentLongestKm: 8, experience: "experienced",
  trainingDays: [1, 3, 5], footballDays: [], performanceDistanceKm: 5,
  performanceTimeMinutes: 25, performanceDate: "2026-12-01", ...overrides,
});
function run(id, date, distance = 5, pace = 6, overrides = {}) {
  return {
    id, type: "Running", date, duration: distance * pace, distance, xp: 0,
    source: "manual", validationStatus: "user_confirmed", ...overrides,
  };
}
function recentRuns(source = "manual") {
  const rows = [];
  const weeks = ["2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"];
  weeks.forEach((week, index) => {
    const d1 = new Date(week + "T12:00:00Z");
    rows.push(run(source + "-" + index + "-a", d1.toISOString(), 5, 6,
      source === "provider" ? { source: "provider", validationStatus: "provider_verified", providerDetails: { dataQuality: "complete", possibleDuplicateCount: 0 } } : {}));
    if (index > 0) rows.push(run(source + "-" + index + "-b", new Date(d1.getTime() + 2 * 86_400_000).toISOString(), 4, 6));
  });
  return rows;
}

test("self-reported manual benchmark can provide estimated pace bands without a watch", () => {
  const result = recommendPekiPaces(profile(), recentRuns(), null, AS_OF);
  assert.equal(result.status, "estimated");
  assert.equal(result.reason, "ready");
  assert.equal(result.performance?.timeMinutes, 25);
  assert.ok(result.zones.find((zone) => zone.id === "easy")?.pace);
  assert.ok(result.zones.find((zone) => zone.id === "tempo")?.pace);
  assert.equal(result.zones.find((zone) => zone.id === "recovery")?.pace, null);
  assert.equal(result.zones.find((zone) => zone.id === "interval")?.quality, "estimated");
});

test("beginners with too little recent data receive effort guidance, not pace numbers", () => {
  const result = recommendPekiPaces(profile({ experience: "beginner" }), recentRuns().slice(0, 1), null, AS_OF);
  assert.equal(result.reason, "insufficient_recent_history");
  assert.ok(result.zones.every((zone) => zone.pace === null));
  assert.ok(result.zones.some((zone) => zone.effortKey === "Pace effort easy"));
});

test("valid Garmin history uses only complete provider-confirmed activities", () => {
  const rows = recentRuns("provider");
  const result = recommendPekiPaces(profile(), rows, null, AS_OF);
  assert.equal(result.status, "estimated");
  const partialRows = rows.map((item) => ({ ...item, source: "provider", validationStatus: "provider_verified", providerDetails: { ...item.providerDetails, dataQuality: "partial" } }));
  assert.equal(recommendPekiPaces(profile(), partialRows, null, AS_OF).reason, "insufficient_recent_history");
});

test("one unusually fast workout does not alter paces derived from an explicit benchmark", () => {
  const rows = recentRuns();
  const base = recommendPekiPaces(profile(), rows, null, AS_OF);
  const outlier = run("single-fast", "2026-12-02T14:00:00Z", 5, 3.5);
  const withOutlier = recommendPekiPaces(profile(), [...rows, outlier], null, AS_OF);
  assert.deepEqual(withOutlier.zones.map((zone) => zone.pace), base.zones.map((zone) => zone.pace));
});

test("ambitious goal pace is not confused with current ability", () => {
  const result = recommendPekiPaces(profile({ goalTimeMinutes: 20 }), recentRuns(), null, AS_OF);
  const race = result.zones.find((zone) => zone.id === "race");
  // Engine 1.2.0: race pace is the model equivalent of the current result (25 min / 5 km = 300 s/km), never the goal (240 s/km).
  assert.equal(race?.pace?.minSecondsPerKm, 300);
  assert.ok(race.pace.maxSecondsPerKm > 300 && race.pace.maxSecondsPerKm <= 309);
  assert.equal(race?.basisKey, "Pace basis ambitious goal");
  assert.ok(result.warnings.includes("goal-is-faster-than-current-same-distance-performance"));
});

test("performance data without a date or older than the freshness window is not used", () => {
  assert.equal(recommendPekiPaces(profile({ performanceDate: undefined }), recentRuns(), null, AS_OF).reason, "missing_performance_date");
  assert.equal(recommendPekiPaces(profile({ performanceDate: "2026-09-20" }), recentRuns(), null, AS_OF).reason, "old_performance");
  assert.ok(recommendPekiPaces(profile({ performanceDate: "2026-09-20" }), recentRuns(), null, AS_OF).zones.every((zone) => zone.pace === null));
});

test("conflicting profile and recorded weekly volume triggers a conservative fallback", () => {
  const result = recommendPekiPaces(profile({ currentWeeklyKm: 50 }), recentRuns(), null, AS_OF);
  assert.equal(result.reason, "conflicting_load");
  assert.ok(result.zones.every((zone) => zone.pace === null));
});

test("recent pain or very high fatigue feedback suppresses numerical pace guidance", () => {
  const plan = { weeks: [{ workouts: [{ feedback: { rpe: 8, recovery: "normal", pain: "mild", savedAt: "2026-12-03T10:00:00Z" } }] }] };
  const result = recommendPekiPaces(profile(), recentRuns(), plan, AS_OF);
  assert.equal(result.reason, "recent_recovery_signal");
  assert.ok(result.zones.every((zone) => zone.pace === null));
});

test("other sport is counted as context, never converted into running-equivalent load", () => {
  const sport = { id: "football", type: "Other", date: "2026-12-05T10:00:00Z", duration: 60, xp: 0, source: "manual" };
  const result = recommendPekiPaces(profile(), [...recentRuns(), sport], null, AS_OF);
  assert.equal(result.otherSportSessions14d, 1);
  assert.ok(result.warnings.includes("other-sport-load-is-not-converted-to-running-load"));
});

test("missing optional sleep, HRV and VO2max data is not treated as a negative signal", () => {
  const result = recommendPekiPaces(profile(), recentRuns(), null, AS_OF);
  assert.equal(result.status, "estimated");
  assert.ok(result.zones.find((zone) => zone.id === "easy")?.pace);
});

test("implausible distance and duration combinations never produce pace numbers", () => {
  const invalidTime = recommendPekiPaces(profile({ performanceTimeMinutes: 300 }), recentRuns(), null, AS_OF);
  const invalidDistance = recommendPekiPaces(profile({ performanceDistanceKm: 0.2 }), recentRuns(), null, AS_OF);
  const zeroDistance = recommendPekiPaces(profile({ performanceDistanceKm: 0 }), recentRuns(), null, AS_OF);
  assert.equal(invalidTime.reason, "invalid_performance");
  assert.equal(invalidDistance.reason, "invalid_performance");
  assert.equal(zeroDistance.reason, "invalid_performance");
  assert.ok(invalidTime.zones.every((zone) => zone.pace === null));
  assert.ok(invalidDistance.zones.every((zone) => zone.pace === null));
  assert.ok(zeroDistance.zones.every((zone) => zone.pace === null));
});

test("a future performance date and unconfirmed activities are rejected", () => {
  assert.equal(recommendPekiPaces(profile({ performanceDate: "2026-12-20" }), recentRuns(), null, AS_OF).reason, "invalid_performance");
  const unconfirmed = recentRuns().map((item) => ({ ...item, validationStatus: "unverified" }));
  assert.equal(recommendPekiPaces(profile(), unconfirmed, null, AS_OF).reason, "insufficient_recent_history");
});

test("fresh same-distance goal can be shown only as a reference, not as current ability", () => {
  const result = recommendPekiPaces(profile({ goalTimeMinutes: 27 }), recentRuns(), null, AS_OF);
  const race = result.zones.find((zone) => zone.id === "race");
  assert.deepEqual(race?.pace, { minSecondsPerKm: 324, maxSecondsPerKm: 324 });
  assert.equal(race?.quality, "context_only");
  assert.equal(race?.basisKey, "Pace basis race goal reference");
});

test("date parsing is strict and no pace is emitted for malformed or missing dates", () => {
  for (const performanceDate of ["2026-2-01", "2026-02-30", "2026/12/01", ""]) {
    const result = recommendPekiPaces(profile({ performanceDate }), recentRuns(), null, AS_OF);
    assert.notEqual(result.reason, "ready");
    assert.ok(result.zones.every((zone) => zone.pace === null));
  }
});

test("recommendations are read-only and never mutate plans, activities or EXP", () => {
  const rows = recentRuns();
  const plan = { weeks: [{ workouts: [{ id: "w1", status: "planned", feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: "2026-12-01T10:00:00Z" } }] }] };
  const beforeActivities = JSON.stringify(rows);
  const beforePlan = JSON.stringify(plan);
  const result = recommendPekiPaces(profile(), rows, plan, AS_OF);
  assert.equal(result.status, "estimated");
  assert.equal(JSON.stringify(rows), beforeActivities);
  assert.equal(JSON.stringify(plan), beforePlan);
  assert.ok(rows.every((item) => item.xp === 0));
});

test("several dated results: the most conservative one anchors every pace and a disagreement is reported (9.5d.2)", () => {
  const fastTen = { distanceKm: 10, timeMinutes: 45, date: "2026-11-20", kind: "race_best", source: "self_reported" };
  const single = recommendPekiPaces(profile(), recentRuns(), null, AS_OF);
  const both = recommendPekiPaces(profile({ performanceResults: [fastTen] }), recentRuns(), null, AS_OF);
  assert.deepEqual(both.zones.map((zone) => zone.pace), single.zones.map((zone) => zone.pace), "the faster 10 km result does not speed up paces");
  assert.ok(both.warnings.includes("performance-references-conflict"));
  const slowTen = { distanceKm: 10, timeMinutes: 60, date: "2026-11-20", kind: "race_best", source: "self_reported" };
  const slower = recommendPekiPaces(profile({ performanceResults: [slowTen] }), recentRuns(), null, AS_OF);
  assert.ok(slower.zones.find((zone) => zone.id === "easy").pace.minSecondsPerKm > single.zones.find((zone) => zone.id === "easy").pace.minSecondsPerKm);
  assert.equal(slower.performance.distanceKm, 10, "the anchor is named");
  const stale = { distanceKm: 10, timeMinutes: 40, date: "2026-08-01", kind: "race_best", source: "self_reported" };
  assert.ok(!recommendPekiPaces(profile({ performanceResults: [stale] }), recentRuns(), null, AS_OF).warnings.includes("performance-references-conflict"), "old results are ignored");
});

test("race pace for a longer event is a slower, wider model equivalent and a faster goal is only flagged (9.5d.2)", () => {
  const result = recommendPekiPaces(profile({ distanceKm: 21.0975, goalTimeMinutes: 90 }), recentRuns(), null, AS_OF);
  const race = result.zones.find((zone) => zone.id === "race");
  assert.equal(race.quality, "estimated");
  assert.ok(race.pace.minSecondsPerKm > 300, "half-marathon equivalent is slower than the 5 km pace");
  assert.ok(race.pace.maxSecondsPerKm >= race.pace.minSecondsPerKm * 1.04);
  assert.ok(result.warnings.includes("race-pace-equivalent-assumes-distance-specific-endurance"));
  assert.ok(result.warnings.includes("goal-is-faster-than-model-equivalent"));
  const relaxed = recommendPekiPaces(profile({ distanceKm: 21.0975, goalTimeMinutes: 150 }), recentRuns(), null, AS_OF);
  assert.deepEqual(relaxed.zones.find((zone) => zone.id === "race").pace, { minSecondsPerKm: 427, maxSecondsPerKm: 427 }, "a slower goal is used as the reference");
});
