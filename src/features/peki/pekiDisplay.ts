import type { PekiTrainingAnalysis } from "../../../shared/domain/peki/pekiAnalysis.ts";
import type { PekiPerformanceResult, PekiProfile, PlannedWorkout, RaceDistance } from "../../../shared/domain/peki/pekiEngine.ts";
import type { PekiPaceRecommendations, PaceBand, TrainingPaceId } from "../../../shared/domain/peki/pekiPace.ts";
import { forecastPekiRace, type RaceForecast } from "../../../shared/domain/peki/pekiRaceForecast.ts";
import { formatLocaleNumber } from "../../i18n/i18n.ts";
import type { ObservedPaceResult } from "../../../shared/domain/peki/pekiObservedPace.ts";
import { isEased, sessionBand, storedPace, type PaceChange } from "./currentTarget.ts";

/** Display helpers for the compact PEKI page. They reuse the existing engines and never write data. */
export const FORECAST_DISTANCES: RaceDistance[] = [5, 10, 21.0975, 42.195];

export type DistanceForecast = { distanceKm: RaceDistance; isTarget: boolean; forecast: RaceForecast };

/**
 * Runs the existing race-forecast engine once per standard distance. The goal time belongs to the plan's
 * target distance only; no second forecast model is introduced.
 */
export function forecastStandardDistances(profile: PekiProfile | null | undefined, analysis: PekiTrainingAnalysis): DistanceForecast[] {
  return FORECAST_DISTANCES.map((distanceKm) => {
    const isTarget = profile?.distanceKm === distanceKm;
    const variant = profile ? { ...profile, distanceKm, goalTimeMinutes: isTarget ? profile.goalTimeMinutes : undefined } : profile;
    return { distanceKm, isTarget, forecast: forecastPekiRace(variant, analysis) };
  });
}

export type WorkoutGuide = { rpe: string | null; zone: TrainingPaceId | null; pace: PaceBand | null; paceSource: "session" | "adaptive" | "model" | "observed" | null };
const ZONE_BY_KIND: Partial<Record<PlannedWorkout["kind"], TrainingPaceId>> = { easy: "easy", long: "long", quality: "tempo" };

/**
 * RPE comes from the planned workout; a pace band is shown only when the pace model produced an estimate. A session eased
 * by an adjustment follows its effort: it keeps no pace of the former tempo session and gets no new one here
 * (`changes`: its stored adjustments). A scientific session only has the range stored with it.
 */
export function workoutGuide(workout: PlannedWorkout, paces: PekiPaceRecommendations | null, observed: ObservedPaceResult | null = null, changes: readonly PaceChange[] = []): WorkoutGuide {
  const rpe = /RPE\s*\d+(?:\s*[–-]\s*\d+)?/.exec(workout.effort)?.[0].replace(/\s+/g, " ") ?? null;
  const eased = isEased(workout), zone = eased ? "easy" : ZONE_BY_KIND[workout.kind] ?? null;
  if (workout.scientific) {
    const own = sessionBand(workout);
    return { rpe, zone, pace: own ? { minSecondsPerKm: own.min, maxSecondsPerKm: own.max } : null, paceSource: own ? "session" : null };
  }
  const timeBased = workout.distanceKm <= 0 || Boolean(workout.runWalkIntervals);
  if (!zone || timeBased) return { rpe, zone, pace: null, paceSource: null };
  const stored = storedPace(workout, changes);
  if (stored) return { rpe, zone, pace: { minSecondsPerKm: stored.min, maxSecondsPerKm: stored.max }, paceSource: "adaptive" };
  if (eased) return { rpe, zone, pace: null, paceSource: null };
  const band = paces?.status === "estimated" ? paces.zones.find((item) => item.id === zone)?.pace ?? null : null;
  if (band) return { rpe, zone, pace: band, paceSource: "model" };
  // Tier 2: observed easy (plan-linked only) and long ranges are an orientation; the neutral
  // general running pace of unlinked runs is never used as a workout target.
  const seen = observed?.status === "observed" ? (zone === "easy" ? observed.easy : zone === "long" ? observed.long : null) : null;
  return seen ? { rpe, zone, pace: seen.band, paceSource: "observed" } : { rpe, zone, pace: null, paceSource: null };
}

/**
 * Source label for a workout's pace line (Phase 6.15). Keeps the three kinds apart:
 * an individually calculated model band, a PEKI adjustment, and an observed easy or long
 * range (orientation only). The neutral general running pace never reaches a workout.
 */
export function workoutPaceSourceKey(guide: WorkoutGuide): string | null {
  if (!guide.pace) return null;
  if (guide.paceSource === "model") return "Calculated for you from your race or test result · estimate, effort comes first";
  if (guide.paceSource === "adaptive") return "Adjusted by PEKI · effort comes first";
  if (guide.paceSource === "observed") return guide.zone === "long" ? "Observed in your long runs · not a target" : "Observed in your linked easy runs · not a target";
  return null;
}

export type PaceRequirement = { key: "benchmark" | "history" | "load" | "recovery"; met: boolean | null };
/** Transparent checklist of the pace model's data gate, derived from its own result (no new thresholds). */
export function paceRequirements(result: PekiPaceRecommendations): PaceRequirement[] {
  const benchmarkReasons = ["missing_performance", "missing_performance_date", "old_performance", "invalid_performance"];
  const benchmarkMet = !benchmarkReasons.includes(result.reason);
  const historyMet = result.reason === "insufficient_recent_history" ? false :
    benchmarkMet ? true : result.recentRunCount >= 4 && result.recentRunWeeks >= 3 ? null : false;
  const items: PaceRequirement[] = [{ key: "benchmark", met: benchmarkMet }, { key: "history", met: historyMet }];
  if (result.reason === "conflicting_load") items.push({ key: "load", met: false });
  if (result.reason === "recent_recovery_signal") items.push({ key: "recovery", met: false });
  return items;
}

/** Accepts "mm:ss", "h:mm:ss" or decimal minutes; returns minutes or null. */
export function parseRaceTime(value: string): number | null {
  const text = value.trim().replace(",", ".");
  if (!text) return null;
  if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text);
  const parts = text.split(":");
  if (parts.length < 2 || parts.length > 3 || !parts.every((part) => /^\d+$/.test(part))) return null;
  const numbers = parts.map(Number);
  const [h, m, s] = numbers.length === 3 ? numbers : [0, numbers[0], numbers[1]];
  if (s >= 60 || (numbers.length === 3 && m >= 60)) return null;
  return Math.round((h * 60 + m + s / 60) * 1000) / 1000;
}

export type BenchmarkError = "distance" | "time" | "date" | "implausible";
/**
 * Adds or replaces one self-reported benchmark on the saved profile only. Workouts, weeks and history are not
 * touched; the legacy single-result fields mirror the most recent result exactly as plan creation does.
 */
export function profileWithBenchmark(profile: PekiProfile, entry: { distanceKm: number; timeMinutes: number | null; date: string; kind: PekiPerformanceResult["kind"] }, today: string):
  { profile: PekiProfile; error: null } | { profile: null; error: BenchmarkError } {
  if (!FORECAST_DISTANCES.includes(entry.distanceKm as RaceDistance)) return { profile: null, error: "distance" };
  const time = entry.timeMinutes;
  if (time === null || !Number.isFinite(time) || time < 3 || time > 1000) return { profile: null, error: "time" };
  const day = new Date(entry.date + "T00:00:00.000Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date) || !Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== entry.date || entry.date > today) {
    return { profile: null, error: "date" };
  }
  const perKm = time / entry.distanceKm;
  if (perKm < 2.5 || perKm > 20) return { profile: null, error: "implausible" };
  const result: PekiPerformanceResult = { distanceKm: entry.distanceKm as RaceDistance, timeMinutes: time, date: entry.date, kind: entry.kind, source: "self_reported" };
  const results = [...(profile.performanceResults ?? []).filter((item) => item.distanceKm !== result.distanceKm), result]
    .sort((a, b) => a.distanceKm - b.distanceKm);
  const latest = [...results].sort((a, b) => b.date.localeCompare(a.date))[0];
  return { profile: { ...profile, performanceResults: results, performanceDistanceKm: latest.distanceKm, performanceTimeMinutes: latest.timeMinutes, performanceDate: latest.date }, error: null };
}

const SAFETY_WARNING_PREFIXES = [
  "No reliable current running base", "Training history is limited", "Your longest recent run is high",
  "Preparation time is short", "Reported running volume is low",
  "You entered a training limitation",
];
// Running Only: the football warning of plans created before engine 1.3.0 ("Football and other demanding sports …")
// stays readable as a stored plan note, but is no longer shown as an active load and safety note.
/** Load and safety notes stay visible; informational caveats move to the collapsible notes. */
export function splitPlanWarnings(warnings: string[]): { safety: string[]; other: string[] } {
  const safety = warnings.filter((warning) => SAFETY_WARNING_PREFIXES.some((prefix) => warning.startsWith(prefix)));
  return { safety, other: warnings.filter((warning) => !safety.includes(warning)) };
}

export function formatPaceSeconds(value: number): string {
  const whole = Math.round(value);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
export function formatDurationSeconds(value: number): string {
  const seconds = Math.max(0, Math.round(value));
  const hours = Math.floor(seconds / 3600), minutes = Math.floor((seconds % 3600) / 60), rest = seconds % 60;
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}` : `${minutes}:${String(rest).padStart(2, "0")}`;
}

/**
 * Display-only rounding of planned running distances to the nearest 0.5 km, half-up ("kaufmännisch"):
 * 12.24 → 12, 12.25 → 12.5, 12.74 → 12.5, 12.75 → 13. Stored plans, progression, adaptation, load and
 * safety calculations keep the exact engine values; nothing here is ever persisted.
 */
export function displayPlannedKm(km: number): number {
  if (!Number.isFinite(km) || km <= 0) return km;
  return Math.max(0.5, Math.floor(km * 2 + 0.5 + 1e-9) / 2);
}
type DisplayWorkout = Pick<PlannedWorkout, "kind" | "distanceKm" | "date" | "status">;
/** Race distances are shown exactly; time-based sessions (distance 0) have no distance to round. */
export function shownPlannedKm(workout: Pick<PlannedWorkout, "kind" | "distanceKm">): number {
  return workout.kind === "race" ? workout.distanceKm : displayPlannedKm(workout.distanceKm);
}
/** Week totals add up the distances exactly as each session is shown, so the overview matches the calendar. */
export function shownWeekKm(workouts: DisplayWorkout[], range?: { startsOn: string; endsOn: string }, completedOnly = false): number {
  const total = workouts
    .filter((item) => !range || (item.date >= range.startsOn && item.date <= range.endsOn))
    .filter((item) => !completedOnly || item.status === "completed")
    .reduce((sum, item) => sum + (item.distanceKm > 0 ? shownPlannedKm(item) : 0), 0);
  return Math.round(total * 1000) / 1000;
}
/** Central formatter for planned running distances: "12 km", "12,5 km" (de-CH) — never more than one decimal. */
export function formatKm(km: number): string {
  return formatLocaleNumber(km, { maximumFractionDigits: 1 }) + " km";
}
export function formatPlannedKm(workout: Pick<PlannedWorkout, "kind" | "distanceKm">): string {
  return formatKm(shownPlannedKm(workout));
}
