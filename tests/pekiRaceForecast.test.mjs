import test from "node:test";
import assert from "node:assert/strict";
import { buildPekiRaceForecastSnapshot, forecastPekiRace } from "../shared/domain/peki/pekiRaceForecast.ts";
import { getActiveLocale, setActiveLocale, t } from "../src/i18n/i18n.ts";
import { deCH, en, installAllCatalogs } from "../src/i18n/catalogs.ts";

installAllCatalogs();

const today = "2026-12-07T12:00:00+01:00";
function profile(overrides = {}) {
  return {
    eventName: "Spring race", eventDate: "2027-04-01", distanceKm: 10,
    currentWeeklyKm: 0, recentLongestKm: 0, experience: "beginner",
    trainingDays: [], footballDays: [], ...overrides,
  };
}
function benchmark(distanceKm, timeMinutes, date = "2026-11-01", kind = "race_best") {
  return { distanceKm, timeMinutes, date, kind, source: "self_reported" };
}
function analysis({ active = 0, runs = 0, longest = 0, pain = 0, veryTired = 0 } = {}) {
  const weeks = Array.from({ length: 8 }, (_, index) => {
    const start = new Date(Date.UTC(2026, 9, 12 + index * 7)).toISOString().slice(0, 10);
    const end = new Date(Date.UTC(2026, 9, 18 + index * 7)).toISOString().slice(0, 10);
    return {
    startsOn: start,
    endsOn: end, runCount: index < active ? 2 : 0,
    distanceKm: index < active ? 32 : null, longestRunKm: index < active ? longest : null,
  };
  });
  return {
    generatedAt: today, windowStart: "2026-10-12", windowEnd: "2026-12-06",
    trustedRunCount: runs, contextOnlyRunCount: 0, unusableRunCount: 0, duplicateInputCount: 0,
    weeks, weeklyVolumeTrend: { direction: "stable", changePercent: null, quality: "trusted" },
    calculatedPaceTrend: { direction: "stable", changePercent: null, quality: "trusted" },
    longRunTrend: { direction: "stable", changePercent: null, quality: "trusted" },
    observedRunsPerActiveWeek: active ? 2 : null,
    longestRecordedRun: longest ? { distanceKm: longest, date: "2026-12-01" } : null,
    medianRecordedAverageHeartRateBpm: null, heartRateSampleCount: 0,
    planCheckIn: null, feedback: { sampleCount: pain + veryTired, medianRpe: null, painReports: pain, veryTiredReports: veryTired },
    scheduledAdditionalSportDaysPerWeek: null, additionalSportSessionCount: 0,
    goal: { distanceKm: 10, daysRemaining: 115 },
    dataQuality: { weeklyLoad: active ? "trusted" : "unusable", weeklyLoadWarnings: [], latestRunDate: null },
    evidence: [], limitations: [],
  };
}

test("no benchmark means no invented race-time forecast, even when ordinary runs exist", () => {
  const result = forecastPekiRace(profile(), analysis({ active: 8, runs: 20, longest: 20 }));
  assert.equal(result.status, "unavailable");
  assert.equal(result.currentAbility, null);
  assert.equal(result.raceDayReference, null);
});

test("a self-reported dated result supports a limited model forecast without a watch", () => {
  const result = forecastPekiRace(profile({ performanceResults: [benchmark(5, 25)] }), analysis());
  assert.equal(result.status, "ready");
  assert.equal(result.quality, "limited");
  assert.ok(result.currentAbility);
  assert.ok(result.currentAbility.highSeconds >= result.currentAbility.lowSeconds);
  assert.equal(result.raceDayReference, null);
  assert.ok(result.warningKeys.includes("self-reported-benchmarks-are-not-independently-verified"));
});

test("Riegel and VDOT projections can provide a range for a different short race distance", () => {
  const result = forecastPekiRace(profile({ performanceResults: [benchmark(5, 25)] }), analysis(), today);
  assert.equal(result.status, "ready");
  assert.ok(result.modelNames.includes("riegel-1.06"));
  assert.ok(result.modelNames.some((name) => name.includes("vdot")));
  assert.ok(result.currentAbility.highSeconds >= result.currentAbility.lowSeconds);
});

test("repeated benchmarks at the same distance do not trigger a false distance-order conflict", () => {
  const results = [
    benchmark(5, 24, "2026-10-31"),
    benchmark(5, 25, "2026-11-15"),
  ];
  const result = forecastPekiRace(profile({ performanceResults: results }), analysis());
  assert.notEqual(result.status, "conflicting");
  assert.ok(result.currentAbility);
});

test("half-marathon performance can project shorter and equal-distance targets", () => {
  const fromHalf = forecastPekiRace(profile({ distanceKm: 10, performanceResults: [benchmark(21.0975, 110)] }), analysis());
  const direct = forecastPekiRace(profile({ distanceKm: 21.0975, performanceResults: [benchmark(21.0975, 110)] }), analysis());
  assert.equal(fromHalf.status, "ready");
  assert.equal(direct.currentAbility?.lowSeconds, 6_600);
  assert.equal(direct.currentAbility?.highSeconds, 6_600);
});

test("goal time remains separate from the calculated current-ability range", () => {
  const result = forecastPekiRace(profile({ goalTimeMinutes: 45, performanceResults: [benchmark(10, 55)] }), analysis());
  assert.equal(result.goalTimeMinutes, 45);
  assert.notEqual(result.currentAbility?.representativeSeconds, 45 * 60);
  assert.equal(result.goalComparison, "faster_than_range");
});

test("benchmarks older than the configured freshness heuristic do not produce numbers", () => {
  const stale = forecastPekiRace(profile({ performanceResults: [benchmark(5, 25, "2026-04-01")] }), analysis());
  assert.equal(stale.status, "unavailable");
  assert.equal(stale.reason, "benchmark_stale");
  assert.equal(stale.currentAbility, null);
});

test("future, malformed and implausible results are excluded", () => {
  for (const row of [
    benchmark(5, 25, "2027-01-01"),
    benchmark(5, 0),
    benchmark(5, 140),
    benchmark(7, 25),
    { ...benchmark(5, 25), date: "2026-02-30" },
  ]) {
    const result = forecastPekiRace(profile({ performanceResults: [row] }), analysis());
    assert.notEqual(result.status, "ready");
    assert.equal(result.currentAbility, null);
  }
});

test("a longer race reported faster than a shorter race is flagged as conflicting", () => {
  const result = forecastPekiRace(profile({ performanceResults: [
    benchmark(5, 30), benchmark(10, 45),
  ] }), analysis());
  assert.equal(result.status, "conflicting");
  assert.equal(result.currentAbility, null);
});

test("outlying model disagreement is not collapsed into a reassuring point estimate", () => {
  const result = forecastPekiRace(profile({ performanceResults: [
    benchmark(5, 20), benchmark(10, 60),
  ] }), analysis());
  assert.equal(result.status, "conflicting");
  assert.equal(result.currentAbility, null);
});

test("incomplete marathon preparation blocks a short-race marathon extrapolation", () => {
  const result = forecastPekiRace(profile({ distanceKm: 42.195, performanceResults: [benchmark(21.0975, 105)] }), analysis({ active: 2, runs: 4, longest: 12 }));
  assert.equal(result.status, "marathon_unready");
  assert.equal(result.reason, "marathon_preparation_insufficient");
  assert.equal(result.currentAbility, null);
  assert.equal(result.raceDayReference, null);
});

test("the Vickers marathon model is available only after recorded preparation gates pass", () => {
  const result = forecastPekiRace(profile({ distanceKm: 42.195, performanceResults: [benchmark(21.0975, 105)] }), analysis({ active: 8, runs: 18, longest: 28 }));
  assert.equal(result.status, "ready");
  assert.ok(result.modelNames.includes("vickers-vertosick-model-1"));
  assert.ok(result.currentAbility && result.currentAbility.lowSeconds > 0);
  assert.ok(result.raceDayReference);
});

test("recent pain or very-tired feedback blocks the race-day reference without diagnosing", () => {
  const result = forecastPekiRace(profile({ performanceResults: [benchmark(10, 55)] }), analysis({ active: 4, runs: 8, longest: 12, pain: 1 }));
  assert.equal(result.status, "ready");
  assert.ok(result.currentAbility);
  assert.equal(result.raceDayReference, null);
  assert.ok(result.warningKeys.includes("recovery-feedback-limits-race-day-reference"));
});

test("training interruptions preserve a benchmark-based current estimate but block future reference", () => {
  const result = forecastPekiRace(profile({ performanceResults: [benchmark(10, 55)] }), analysis({ active: 2, runs: 4, longest: 8 }));
  assert.equal(result.status, "ready");
  assert.ok(result.currentAbility);
  assert.equal(result.raceDayReference, null);
});

test("legacy single performance fields remain usable but are still marked self-reported", () => {
  const result = forecastPekiRace(profile({
    performanceDistanceKm: 5, performanceTimeMinutes: 25, performanceDate: "2026-11-01",
  }), analysis());
  assert.equal(result.status, "ready");
  assert.equal(result.benchmarkCount, 1);
  assert.ok(result.warningKeys.includes("self-reported-benchmarks-are-not-independently-verified"));
});

test("history records only real generated forecasts and stores derived values only", () => {
  const noForecast = forecastPekiRace(profile(), analysis());
  assert.equal(buildPekiRaceForecastSnapshot(noForecast), null);
  const result = forecastPekiRace(profile({ performanceResults: [benchmark(5, 25)] }), analysis());
  const row = buildPekiRaceForecastSnapshot(result);
  assert.ok(row);
  assert.equal(row?.forecast_key, result.snapshotKey);
  assert.equal("timeMinutes" in (row ?? {}), false);
  assert.equal("activityId" in (row ?? {}), false);
  assert.equal(buildPekiRaceForecastSnapshot({ ...result, status: "conflicting" }), null);
});

test("the same unchanged inputs yield an idempotent history key, changed performance yields a new point", () => {
  const input = profile({ performanceResults: [benchmark(5, 25)] });
  const first = forecastPekiRace(input, analysis());
  const second = forecastPekiRace(structuredClone(input), analysis());
  const changed = forecastPekiRace(profile({ performanceResults: [benchmark(5, 24.5)] }), analysis());
  assert.equal(first.snapshotKey, second.snapshotKey);
  assert.notEqual(first.snapshotKey, changed.snapshotKey);
});

test("forecast UI keys resolve in both locales and update when the locale changes", () => {
  const prior = getActiveLocale();
  try {
    assert.ok(deCH["PEKI race forecast"]);
    assert.ok(en["PEKI race forecast"]);
    setActiveLocale("de-CH");
    assert.equal(t("PEKI race forecast"), "PEKI-Wettkampfprognose");
    setActiveLocale("en");
    assert.equal(t("PEKI race forecast"), "PEKI race forecast");
  } finally {
    setActiveLocale(prior);
  }
});
