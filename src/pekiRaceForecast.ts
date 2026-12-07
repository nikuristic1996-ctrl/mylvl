import type { PekiTrainingAnalysis } from "./pekiAnalysis.ts";
import type { PekiPerformanceResult, PekiProfile, RaceDistance } from "./pekiEngine.ts";

export type RaceForecastStatus = "ready" | "unavailable" | "conflicting" | "marathon_unready";
export type RaceForecastQuality = "limited" | "moderate";
export type RaceForecastReason =
  | "ready"
  | "no_dated_benchmark"
  | "benchmark_stale"
  | "benchmark_invalid"
  | "conflicting_benchmarks"
  | "marathon_preparation_insufficient"
  | "training_history_limited"
  | "goal_date_missing";
export type RaceForecast = {
  status: RaceForecastStatus;
  reason: RaceForecastReason;
  targetDistanceKm: RaceDistance;
  goalTimeMinutes: number | null;
  goalComparison: "not_set" | "faster_than_range" | "within_range" | "slower_than_range";
  currentAbility: { lowSeconds: number; highSeconds: number; representativeSeconds: number } | null;
  raceDayReference: { lowSeconds: number; highSeconds: number } | null;
  benchmarkCount: number;
  freshestBenchmarkAgeDays: number | null;
  quality: RaceForecastQuality | null;
  activeTrainingWeeks: number;
  modelNames: string[];
  warningKeys: string[];
  snapshotKey: string | null;
};

type Benchmark = {
  distanceKm: RaceDistance;
  timeMinutes: number;
  day: string;
  ageDays: number;
  kind: "race_best" | "training_test";
};
type Candidate = { seconds: number; model: string };

const DAY_MS = 86_400_000;
const FRESH_BENCHMARK_DAYS = 180; // Product freshness heuristic, not a published clinical cutoff.
const MAX_MODEL_SPREAD = 0.18; // Conservative product guardrail, not a confidence threshold.
const RACE_DISTANCES: RaceDistance[] = [5, 10, 21.0975, 42.195];
const isRaceDistance = (value: number): value is RaceDistance =>
  RACE_DISTANCES.some((distance) => Math.abs(distance - value) < 0.001);
function strictDay(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}
function dayAge(today: string, then: string): number {
  return Math.floor((Date.parse(today + "T00:00:00.000Z") - Date.parse(then + "T00:00:00.000Z")) / DAY_MS);
}
function localDay(value: string): string | null {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(parsed);
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return fields.year && fields.month && fields.day ? fields.year + "-" + fields.month + "-" + fields.day : null;
}
function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
function readBenchmarks(profile: PekiProfile, today: string): { fresh: Benchmark[]; staleCount: number; invalidCount: number } {
  const rows: PekiPerformanceResult[] = [...(profile.performanceResults ?? [])];
  if (profile.performanceDistanceKm != null && profile.performanceTimeMinutes != null && profile.performanceDate) {
    const distance = Number(profile.performanceDistanceKm);
    if (isRaceDistance(distance) && !rows.some((item) =>
      item.distanceKm === distance && item.timeMinutes === profile.performanceTimeMinutes && item.date === profile.performanceDate)) {
      rows.push({
        distanceKm: distance, timeMinutes: profile.performanceTimeMinutes,
        date: profile.performanceDate, kind: "race_best", source: "self_reported",
      });
    }
  }
  const seen = new Set<string>();
  const fresh: Benchmark[] = [];
  let staleCount = 0, invalidCount = 0;
  for (const row of rows) {
    const day = strictDay(row.date);
    const distance = Number(row.distanceKm), time = Number(row.timeMinutes);
    const key = [row.distanceKm, row.timeMinutes, row.date, row.kind].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    if (!day || !isRaceDistance(distance) || !Number.isFinite(time) || time < 5 || time > 600 ||
        time / distance < 2 || time / distance > 20 ||
        (row.kind !== "race_best" && row.kind !== "training_test")) {
      invalidCount++;
      continue;
    }
    const ageDays = dayAge(today, day);
    if (ageDays < 0) { invalidCount++; continue; }
    if (ageDays > FRESH_BENCHMARK_DAYS) { staleCount++; continue; }
    fresh.push({ distanceKm: distance, timeMinutes: time, day, ageDays, kind: row.kind });
  }
  return { fresh, staleCount, invalidCount };
}
function oxygenCost(distanceKm: number, timeMinutes: number): number | null {
  const speedMetersPerMinute = distanceKm * 1000 / timeMinutes;
  const cost = -4.6 + 0.182258 * speedMetersPerMinute + 0.000104 * speedMetersPerMinute ** 2;
  const sustainableFraction = 0.8 + 0.1894393 * Math.exp(-0.012778 * timeMinutes) +
    0.2989558 * Math.exp(-0.1932605 * timeMinutes);
  const value = cost / sustainableFraction;
  return Number.isFinite(value) && value >= 20 && value <= 90 ? value : null;
}
function vdotEquivalentSeconds(distanceKm: number, vdot: number): number | null {
  // Bracket only within the valid score range; very fast/slow endpoints are intentionally rejected.
  let previous: { minutes: number; score: number } | null = null;
  let low: number | null = null;
  let high: number | null = null;
  for (let minutes = 4; minutes <= 180; minutes += 0.25) {
    const score = oxygenCost(distanceKm, minutes);
    if (score === null) continue;
    if (score === vdot) return Math.round(minutes * 60);
    if (score < vdot && previous) {
      low = previous.minutes;
      high = minutes;
      break;
    }
    previous = { minutes, score };
  }
  if (low === null || high === null) return null;
  let lowerTime: number = low;
  let upperTime: number = high;
  for (let i = 0; i < 48; i++) {
    const middle: number = (lowerTime + upperTime) / 2;
    const score = oxygenCost(distanceKm, middle);
    if (score === null) return null;
    if (score > vdot) lowerTime = middle; else upperTime = middle;
  }
  const seconds = Math.round(((lowerTime + upperTime) / 2) * 60);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}
function riegelSeconds(source: Benchmark, targetKm: number, exponent: number): number {
  return Math.round(source.timeMinutes * 60 * (targetKm / source.distanceKm) ** exponent);
}
function activeWeeks(analysis: PekiTrainingAnalysis): number {
  return analysis.weeks.filter((week) => typeof week.distanceKm === "number" && Number.isFinite(week.distanceKm) && week.distanceKm > 0).length;
}
function weeklyVolumeMiles(analysis: PekiTrainingAnalysis): number | null {
  const weeks = analysis.weeks.map((week) => week.distanceKm).filter((value): value is number =>
    typeof value === "number" && Number.isFinite(value) && value > 0);
  const km = median(weeks);
  return km === null ? null : km / 1.609344;
}
function marathonPreparationReady(analysis: PekiTrainingAnalysis): boolean {
  return analysis.trustedRunCount >= 8 && activeWeeks(analysis) >= 6 &&
    (analysis.longestRecordedRun?.distanceKm ?? 0) >= 25 && weeklyVolumeMiles(analysis) !== null;
}
function shorterDistanceMonotonic(results: Benchmark[]): boolean {
  const sorted = [...results].filter((row) => row.distanceKm < 42.195).sort((a, b) => a.distanceKm - b.distanceKm);
  for (let i = 1; i < sorted.length; i++) {
    const previous = sorted[i - 1]!;
    const current = sorted[i]!;
    if (current.distanceKm > previous.distanceKm && current.timeMinutes <= previous.timeMinutes) return false;
  }
  return true;
}
function candidatesFor(profile: PekiProfile, analysis: PekiTrainingAnalysis, results: Benchmark[]): Candidate[] {
  const target = profile.distanceKm;
  const candidates: Candidate[] = [];
  if (target === 42.195) {
    const marathonRows = results.filter((row) => row.distanceKm === 42.195);
    if (marathonRows.length) {
      for (const row of marathonRows) candidates.push({ seconds: Math.round(row.timeMinutes * 60), model: "direct-self-reported-marathon" });
      return candidates;
    }
    if (!marathonPreparationReady(analysis)) return candidates;
    const miles = weeklyVolumeMiles(analysis);
    const shorter = results.filter((row) => row.distanceKm < 42.195).sort((a, b) => a.distanceKm - b.distanceKm);
    if (miles === null || !shorter.length) return candidates;
    const longest = shorter[shorter.length - 1];
    const riegelVelocity = 42195 / (riegelSeconds(longest, 42.195, 1.07));
    const model1Velocity = 0.16018617 + 0.83076202 * riegelVelocity + 0.06423826 * (miles / 10);
    if (Number.isFinite(model1Velocity) && model1Velocity > 0) {
      candidates.push({ seconds: Math.round(42195 / model1Velocity), model: "vickers-vertosick-model-1" });
    }
    if (shorter.length >= 2) {
      const first = shorter[shorter.length - 2], second = shorter[shorter.length - 1];
      const exponent = Math.log(second.timeMinutes / first.timeMinutes) / Math.log(second.distanceKm / first.distanceKm);
      const marathonExponent = 1.4510756 - 0.23797948 * exponent - 0.01410023 * (miles / 10);
      const seconds = second.timeMinutes * 60 * (42.195 / second.distanceKm) ** marathonExponent;
      if (Number.isFinite(seconds) && seconds > 0 && marathonExponent >= 0.9 && marathonExponent <= 1.5) {
        candidates.push({ seconds: Math.round(seconds), model: "vickers-vertosick-model-2" });
      }
    }
    return candidates;
  }

  for (const row of results) {
    if (Math.abs(row.distanceKm - target) < 0.001) {
      candidates.push({ seconds: Math.round(row.timeMinutes * 60), model: "direct-self-reported-benchmark" });
      continue;
    }
    if (row.distanceKm <= 21.0975) {
      candidates.push({ seconds: riegelSeconds(row, target, 1.06), model: "riegel-1.06" });
      candidates.push({ seconds: riegelSeconds(row, target, 1.07), model: "riegel-1.07-cohort-reference" });
      const vdot = oxygenCost(row.distanceKm, row.timeMinutes);
      const vdotSeconds = vdot === null ? null : vdotEquivalentSeconds(target, vdot);
      if (vdotSeconds !== null) candidates.push({ seconds: vdotSeconds, model: "daniels-gilbert-vdot-equivalent" });
    } else if (row.distanceKm === 42.195) {
      candidates.push({ seconds: riegelSeconds(row, target, 1.06), model: "riegel-1.06-down-projection" });
    }
  }

  const shorter = results.filter((row) => row.distanceKm < 42.195).sort((a, b) => a.distanceKm - b.distanceKm);
  if (shorter.length >= 2) {
    const first = shorter[0], last = shorter[shorter.length - 1];
    const exponent = Math.log(last.timeMinutes / first.timeMinutes) / Math.log(last.distanceKm / first.distanceKm);
    if (Number.isFinite(exponent) && exponent >= 0.9 && exponent <= 1.3) {
      candidates.push({ seconds: riegelSeconds(last, target, exponent), model: "personal-two-benchmark-exponent" });
    }
  }
  return candidates.filter((candidate) => Number.isFinite(candidate.seconds) && candidate.seconds > 0 && candidate.seconds <= 21_600);
}
function hashKey(value: string): string {
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ (code + i), 0x85ebca6b) >>> 0;
  }
  return "race-v1-" + a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}
function comparison(goalMinutes: number | undefined, low: number, high: number): RaceForecast["goalComparison"] {
  if (!Number.isFinite(goalMinutes) || (goalMinutes ?? 0) <= 0) return "not_set";
  const goal = goalMinutes! * 60;
  if (goal < low) return "faster_than_range";
  if (goal > high) return "slower_than_range";
  return "within_range";
}

export function forecastPekiRace(
  profile: PekiProfile | null | undefined,
  analysis: PekiTrainingAnalysis,
  asOf = analysis.generatedAt,
): RaceForecast {
  const target = profile?.distanceKm ?? 5;
  const goal = profile?.goalTimeMinutes;
  const unavailable = (reason: RaceForecastReason, status: RaceForecastStatus = "unavailable", benchmarkCount = 0, age: number | null = null): RaceForecast => ({
    status, reason, targetDistanceKm: target, goalTimeMinutes: Number.isFinite(goal) && (goal ?? 0) > 0 ? goal! : null,
    goalComparison: "not_set", currentAbility: null, raceDayReference: null, benchmarkCount,
    freshestBenchmarkAgeDays: age, quality: null, activeTrainingWeeks: activeWeeks(analysis), modelNames: [],
    warningKeys: ["normal-training-runs-are-not-race-benchmarks", "no-performance-is-inferred-from-missing-data"],
    snapshotKey: null,
  });
  if (!profile || !RACE_DISTANCES.some((distance) => distance === target)) return unavailable("no_dated_benchmark");
  const today = localDay(asOf);
  if (!today) return unavailable("goal_date_missing");
  const parsed = readBenchmarks(profile, today);
  if (!parsed.fresh.length) {
    return unavailable(parsed.staleCount ? "benchmark_stale" : parsed.invalidCount ? "benchmark_invalid" : "no_dated_benchmark",
      "unavailable", 0, null);
  }
  if (!shorterDistanceMonotonic(parsed.fresh)) {
    return unavailable("conflicting_benchmarks", "conflicting", parsed.fresh.length,
      Math.min(...parsed.fresh.map((row) => row.ageDays)));
  }

  if (target === 42.195 && !parsed.fresh.some((row) => row.distanceKm === 42.195) &&
      !marathonPreparationReady(analysis)) {
    return unavailable("marathon_preparation_insufficient", "marathon_unready", parsed.fresh.length,
      Math.min(...parsed.fresh.map((row) => row.ageDays)));
  }
  const candidates = candidatesFor(profile, analysis, parsed.fresh);
  if (!candidates.length) {
    return unavailable(target === 42.195 ? "marathon_preparation_insufficient" : "benchmark_invalid",
      target === 42.195 ? "marathon_unready" : "unavailable", parsed.fresh.length,
      Math.min(...parsed.fresh.map((row) => row.ageDays)));
  }
  const values = candidates.map((candidate) => candidate.seconds);
  const low = Math.min(...values), high = Math.max(...values);
  const middle = median(values);
  if (middle === null || (high - low) / middle > MAX_MODEL_SPREAD) {
    return unavailable("conflicting_benchmarks", "conflicting", parsed.fresh.length,
      Math.min(...parsed.fresh.map((row) => row.ageDays)));
  }

  const quality: RaceForecastQuality = parsed.fresh.length >= 2 && activeWeeks(analysis) >= 3 ? "moderate" : "limited";
  const eventDay = strictDay(profile.eventDate);
  const daysToRace = eventDay ? dayAge(eventDay, today) : -1;
  const hasRecoveryWarning = analysis.feedback.painReports > 0 || analysis.feedback.veryTiredReports > 0;
  const readinessWeeks = target === 42.195 ? activeWeeks(analysis) >= 6 && marathonPreparationReady(analysis) :
    analysis.trustedRunCount >= 4 && activeWeeks(analysis) >= 3;
  const raceDayReference = daysToRace >= 0 && readinessWeeks && !hasRecoveryWarning ? { lowSeconds: low, highSeconds: high } : null;
  const warningKeys = [
    "race-range-is-model-spread-not-confidence-interval",
    "race-day-reference-assumes-current-form-no-improvement",
    "self-reported-benchmarks-are-not-independently-verified",
  ];
  if (!raceDayReference) warningKeys.push(hasRecoveryWarning ? "recovery-feedback-limits-race-day-reference" : "race-day-reference-needs-recent-consistent-training");
  if (target === 42.195) warningKeys.push("marathon-model-requires-recorded-preparation");
  if (parsed.fresh.some((row) => row.kind === "training_test")) warningKeys.push("training-test-is-self-reported-and-may-not-be-maximal");
  const modelNames = [...new Set(candidates.map((candidate) => candidate.model))];
  const inputKey = JSON.stringify({
    version: "race-v1", target, eventDay, goal: goal ?? null,
    benchmarks: parsed.fresh.map(({ distanceKm, timeMinutes, day, kind }) => [distanceKm, timeMinutes, day, kind]).sort(),
    weeks: analysis.weeks.map((week) => [week.startsOn, week.runCount, week.distanceKm, week.longestRunKm]),
    longest: analysis.longestRecordedRun?.distanceKm ?? null,
  });
  return {
    status: "ready", reason: "ready", targetDistanceKm: target,
    goalTimeMinutes: Number.isFinite(goal) && (goal ?? 0) > 0 ? goal! : null,
    goalComparison: comparison(goal, low, high),
    currentAbility: { lowSeconds: low, highSeconds: high, representativeSeconds: Math.round(middle) },
    raceDayReference, benchmarkCount: parsed.fresh.length,
    freshestBenchmarkAgeDays: Math.min(...parsed.fresh.map((row) => row.ageDays)),
    quality, activeTrainingWeeks: activeWeeks(analysis), modelNames, warningKeys,
    snapshotKey: hashKey(inputKey),
  };
}

export type PekiRaceForecastSnapshotInsert = {
  forecast_key: string;
  target_distance_km: RaceDistance;
  current_low_seconds: number;
  current_high_seconds: number;
  race_day_low_seconds: number | null;
  race_day_high_seconds: number | null;
  data_quality: RaceForecastQuality;
  model_keys: string[];
};

/** Stores only a derived snapshot, never raw activities, benchmark times, or health data. */
export function buildPekiRaceForecastSnapshot(forecast: RaceForecast): PekiRaceForecastSnapshotInsert | null {
  if (forecast.status !== "ready" || !forecast.currentAbility || !forecast.snapshotKey || !forecast.quality) return null;
  return {
    forecast_key: forecast.snapshotKey,
    target_distance_km: forecast.targetDistanceKm,
    current_low_seconds: forecast.currentAbility.lowSeconds,
    current_high_seconds: forecast.currentAbility.highSeconds,
    race_day_low_seconds: forecast.raceDayReference?.lowSeconds ?? null,
    race_day_high_seconds: forecast.raceDayReference?.highSeconds ?? null,
    data_quality: forecast.quality,
    model_keys: forecast.modelNames,
  };
}
