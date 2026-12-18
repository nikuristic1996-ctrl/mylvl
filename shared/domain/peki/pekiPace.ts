import type { Activity } from "../activity/activity.ts";
import type { PekiPlan, PekiProfile } from "./pekiEngine.ts";
import { PEKI_SOURCES } from "./pekiKnowledge.ts";
import { selectPekiRuns } from "./pekiRunEligibility.ts";
import { equivalentTimeMinutes, paceSecondsAtFraction, selectPerformanceAnchor } from "./pekiVdot.ts";

export type PaceSourceQuality = "estimated" | "context_only" | "unavailable";
export type PaceBand = { minSecondsPerKm: number; maxSecondsPerKm: number };
export type TrainingPaceId = "recovery" | "easy" | "long" | "steady" | "tempo" | "interval" | "race";
export type TrainingPaceZone = {
  id: TrainingPaceId;
  pace: PaceBand | null;
  effortKey: string;
  basisKey: string;
  quality: PaceSourceQuality;
};
export type PekiPaceReason = "ready" | "missing_performance" | "missing_performance_date" | "old_performance" |
  "invalid_performance" | "insufficient_recent_history" | "conflicting_load" | "recent_recovery_signal";
export type PekiPaceRecommendations = {
  status: "estimated" | "effort_fallback";
  reason: PekiPaceReason;
  performance: { distanceKm: number; timeMinutes: number; date: string; ageDays: number } | null;
  recentRunCount: number;
  recentRunWeeks: number;
  recentWeeklyKm: number | null;
  otherSportSessions14d: number;
  zones: TrainingPaceZone[];
  warnings: string[];
  method: { name: string; sourceTitle: string; sourceUrl: string; evidenceGrade: string };
};

const DAY = 86_400_000;
const MAX_PERFORMANCE_AGE_DAYS = 60;
const RECENT_HISTORY_DAYS = 42;
/** Product model bands; published ranges are not universal individual prescriptions. */
const MODEL_FRACTIONS = {
  easyLong: [0.59, 0.74],
  marathonReference: [0.75, 0.84],
  thresholdEstimate: [0.83, 0.88],
  intervalEstimate: [0.95, 1.0],
} as const;
const dateDay = (value: string): string | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value ? value : null;
};
const localDay = (value: string, timeZone = "Europe/Zurich"): string | null => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return fields.year && fields.month && fields.day ? fields.year + "-" + fields.month + "-" + fields.day : null;
};
const addDays = (day: string, count: number) => new Date(new Date(day + "T00:00:00Z").getTime() + count * DAY).toISOString().slice(0, 10);
function weekCount(runs: Array<{ day: string }>): number {
  return new Set(runs.map(({ day }) => {
    const monday = new Date(day + "T00:00:00Z");
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    return monday.toISOString().slice(0, 10);
  })).size;
}
const median = (values: number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
function recentTrustedRuns(activities: Activity[], today: string) {
  // Shared eligibility and deduplication (frontend and Edge Function alike).
  return selectPekiRuns(activities, { from: addDays(today, -RECENT_HISTORY_DAYS), to: today }).used
    .map(({ activity, day }) => ({ day, distanceKm: activity.distance!, paceMinutes: activity.duration / activity.distance! }));
}
function hasRecentPainOrFatigue(plan: PekiPlan | null | undefined, today: string): boolean {
  if (!plan) return false;
  const start = addDays(today, -14);
  const feedback = (plan.weeks ?? []).flatMap((week) => week.workouts ?? [])
    .map((workout) => workout.feedback)
    .filter((entry) => entry && typeof entry.savedAt === "string" && entry.savedAt.slice(0, 10) >= start && entry.savedAt.slice(0, 10) <= today);
  if (feedback.some((entry) => entry!.pain !== "none" || entry!.recovery === "very_tired")) return true;
  const rpe = feedback.map((entry) => entry?.rpe).filter((value): value is number => Number.isFinite(value) && value! >= 0 && value! <= 10);
  return rpe.length >= 2 && (median(rpe) ?? 0) >= 8;
}
function countedOtherSports(activities: Activity[], today: string): number {
  const start = addDays(today, -14);
  const ids = new Set<string>();
  for (const item of activities) {
    const day = localDay(item.date);
    if (!item.id || !day || day < start || day > today || String(item.type).toLowerCase() === "running" ||
        item.demo || item.validationStatus === "rejected" || item.validationStatus === "demo") continue;
    ids.add(item.id);
  }
  return ids.size;
}
const paceFromFraction = paceSecondsAtFraction;
function paceBand(vdot: number, slowFraction: number, fastFraction: number): PaceBand | null {
  const fast = paceFromFraction(vdot, fastFraction);
  const slow = paceFromFraction(vdot, slowFraction);
  return fast !== null && slow !== null && fast > 0 && slow >= fast
    ? { minSecondsPerKm: fast, maxSecondsPerKm: slow }
    : null;
}
function effortZone(id: TrainingPaceId, effortKey: string, basisKey: string): TrainingPaceZone {
  return { id, pace: null, effortKey, basisKey, quality: "context_only" };
}
const FALLBACK_ZONES = (): TrainingPaceZone[] => [
  effortZone("recovery", "Pace effort recovery", "Pace basis recovery fallback"),
  effortZone("easy", "Pace effort easy", "Pace basis effort only"),
  effortZone("long", "Pace effort long", "Pace basis long"),
  effortZone("steady", "Pace effort steady", "Pace basis steady fallback"),
  effortZone("tempo", "Pace effort tempo", "Pace basis threshold fallback"),
  effortZone("interval", "Pace effort interval", "Pace basis interval fallback"),
  effortZone("race", "Pace effort race", "Pace basis race fallback"),
];
const SOURCE_ID = "scudamore-vdot-2018";
function methodMeta() {
  const source = PEKI_SOURCES.find((item) => item.id === SOURCE_ID);
  return {
    name: "Daniels/Gilbert VDOT pace model (estimated)",
    sourceTitle: source?.title ?? "Time-trial-based VDOT training pace evaluation",
    sourceUrl: source?.url ?? "https://pubmed.ncbi.nlm.nih.gov/28426511/",
    evidenceGrade: "C",
  };
}

/**
 * Deterministic pace guidance, separate from plan generation and persistence.
 * The VDOT score is a race-performance model value, never a measured VO2max.
 * Training pace bands are estimates and are withheld unless both a recent
 * self-reported race/test and a corroborating recent running base are present.
 */
export function recommendPekiPaces(
  profile: PekiProfile | null | undefined,
  activities: Activity[],
  plan?: PekiPlan | null,
  asOf = new Date().toISOString(),
): PekiPaceRecommendations {
  const today = localDay(asOf);
  if (!today) throw new Error("A valid pace analysis timestamp is required.");
  const fallback = (reason: PekiPaceReason, runs: ReturnType<typeof recentTrustedRuns>, otherSports: number, warnings: string[] = []): PekiPaceRecommendations => ({
    status: "effort_fallback", reason, performance: null, recentRunCount: runs.length,
    recentRunWeeks: weekCount(runs),
    recentWeeklyKm: runs.length ? Math.round(runs.reduce((sum, run) => sum + run.distanceKm, 0) / 6 * 10) / 10 : null,
    otherSportSessions14d: otherSports, zones: FALLBACK_ZONES(), warnings, method: methodMeta(),
  });
  const runs = recentTrustedRuns(activities, today);
  const otherSports = countedOtherSports(activities, today);
  if (profile?.performanceDistanceKm == null || profile.performanceTimeMinutes == null) return fallback("missing_performance", runs, otherSports, ["race-or-test-result-missing"]);
  if (!profile.performanceDate || !dateDay(profile.performanceDate)) return fallback("missing_performance_date", runs, otherSports, ["performance-date-required"]);
  const performanceDate = dateDay(profile.performanceDate)!;
  const ageDays = Math.floor((new Date(today + "T00:00:00Z").getTime() - new Date(performanceDate + "T00:00:00Z").getTime()) / DAY);
  const distanceKm = profile.performanceDistanceKm, timeMinutes = profile.performanceTimeMinutes;
  if (ageDays < 0) return fallback("invalid_performance", runs, otherSports, ["performance-date-is-in-future"]);
  if (ageDays > MAX_PERFORMANCE_AGE_DAYS) return fallback("old_performance", runs, otherSports, ["performance-result-is-stale"]);
  if (!Number.isFinite(distanceKm) || distanceKm < 1.5 || distanceKm > 21.1 ||
      !Number.isFinite(timeMinutes) || timeMinutes < 10 || timeMinutes > 180 ||
      timeMinutes / distanceKm < 2.5 || timeMinutes / distanceKm > 20) {
    return fallback("invalid_performance", runs, otherSports, ["performance-distance-time-outside-supported-range"]);
  }
  const weeksWithRuns = new Set(runs.map((run) => {
    const d = new Date(run.day + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  }));
  if (runs.length < 4 || weeksWithRuns.size < 3 || !runs.some((run) => run.day >= addDays(today, -21))) {
    return fallback("insufficient_recent_history", runs, otherSports, ["need-four-confirmed-runs-across-three-weeks-and-a-recent-run"]);
  }
  const windowStart = addDays(today, -28);
  const recentWeeklyKm = Math.round(runs.filter((run) => run.day >= windowStart).reduce((sum, run) => sum + run.distanceKm, 0) / 4 * 10) / 10;
  if (profile.currentWeeklyKm > 0 && recentWeeklyKm > 0 &&
      Math.abs(recentWeeklyKm - profile.currentWeeklyKm) / profile.currentWeeklyKm > 0.6) {
    return fallback("conflicting_load", runs, otherSports, ["profile-and-recent-running-volume-conflict"]);
  }
  if (hasRecentPainOrFatigue(plan, today)) {
    return fallback("recent_recovery_signal", runs, otherSports, ["recent-pain-or-high-fatigue-feedback"]);
  }
  const speed = distanceKm * 1000 / timeMinutes;
  const vo2Cost = -4.6 + 0.182258 * speed + 0.000104 * speed * speed;
  const sustainableFraction = 0.8 + 0.1894393 * Math.exp(-0.012778 * timeMinutes) + 0.2989558 * Math.exp(-0.1932605 * timeMinutes);
  const primaryVdot = vo2Cost / sustainableFraction;
  if (!Number.isFinite(primaryVdot) || primaryVdot < 20 || primaryVdot > 90) return fallback("invalid_performance", runs, otherSports, ["performance-model-outside-supported-range"]);
  // Several fresh, dated results (engine 1.2.0 profiles): the most conservative model value is used and a
  // clear disagreement is reported, so one fast outlier never sets every training pace.
  const references = [{ distanceKm, timeMinutes, date: performanceDate },
    ...(profile.performanceResults ?? []).map((result) => ({ distanceKm: result.distanceKm as number, timeMinutes: result.timeMinutes, date: result.date }))];
  const anchor = selectPerformanceAnchor(references, today, { maxAgeDays: MAX_PERFORMANCE_AGE_DAYS });
  const vdot = anchor ? Math.min(primaryVdot, anchor.anchor.vdot) : primaryVdot;
  const anchorReference = anchor && anchor.anchor.vdot < primaryVdot ? anchor.anchor : { distanceKm, timeMinutes, date: performanceDate };

  const zones: TrainingPaceZone[] = [
    { id: "recovery", pace: null, effortKey: "Pace effort recovery", basisKey: "Pace basis recovery fallback", quality: "context_only" },
    { id: "easy", pace: paceBand(vdot, MODEL_FRACTIONS.easyLong[0], MODEL_FRACTIONS.easyLong[1]), effortKey: "Pace effort easy", basisKey: "Pace basis estimated benchmark", quality: "estimated" },
    { id: "long", pace: paceBand(vdot, 0.59, 0.74), effortKey: "Pace effort long", basisKey: "Pace basis long estimate", quality: "estimated" },
    { id: "steady", pace: profile.distanceKm === 42.195 ? paceBand(vdot, MODEL_FRACTIONS.marathonReference[0], MODEL_FRACTIONS.marathonReference[1]) : null, effortKey: "Pace effort steady", basisKey: profile.distanceKm === 42.195 ? "Pace basis marathon reference" : "Pace basis steady fallback", quality: profile.distanceKm === 42.195 ? "estimated" : "context_only" },
    { id: "tempo", pace: paceBand(vdot, MODEL_FRACTIONS.thresholdEstimate[0], MODEL_FRACTIONS.thresholdEstimate[1]), effortKey: "Pace effort tempo", basisKey: "Pace basis tempo estimate", quality: "estimated" },
    { id: "interval", pace: paceBand(vdot, MODEL_FRACTIONS.intervalEstimate[0], MODEL_FRACTIONS.intervalEstimate[1]), effortKey: "Pace effort interval", basisKey: "Pace basis interval estimate", quality: "estimated" },
    { id: "race", pace: null, effortKey: "Pace effort race", basisKey: "Pace basis race fallback", quality: "context_only" },
  ];
  const warnings = ["vdot-is-a-model-score-not-measured-vo2max", "pace-bands-are-estimates-use-effort-and-conditions"];
  if (otherSports > 0) warnings.push("other-sport-load-is-not-converted-to-running-load");
  if (anchor?.conflicting) warnings.push("performance-references-conflict");
  // Race pace comes from the model equivalent of the current result at the event distance, never from the goal.
  // For a much longer event the equivalent assumes distance-specific endurance, so the band is wider and slower.
  const target = zones.find((zone) => zone.id === "race")!;
  const eventKm = profile.distanceKm;
  const equivalent = eventKm ? equivalentTimeMinutes(vdot, eventKm) : null;
  if (equivalent !== null && eventKm) {
    const pace = equivalent * 60 / eventKm;
    const stretch = eventKm > anchorReference.distanceKm * 2 ? 1.05 : 1.03;
    target.pace = { minSecondsPerKm: Math.round(pace), maxSecondsPerKm: Math.round(pace * stretch) };
    target.quality = "estimated";
    target.basisKey = "Pace basis race model equivalent";
    if (stretch > 1.03) warnings.push("race-pace-equivalent-assumes-distance-specific-endurance");
  }
  if (profile.goalTimeMinutes && eventKm) {
    const goalPace = profile.goalTimeMinutes * 60 / eventKm;
    const sameDistance = eventKm === anchorReference.distanceKm;
    const currentPace = sameDistance ? anchorReference.timeMinutes * 60 / anchorReference.distanceKm : target.pace?.minSecondsPerKm ?? null;
    if (currentPace !== null && goalPace >= currentPace) {
      // A slower goal is a sensible reference and replaces the model band.
      target.pace = { minSecondsPerKm: Math.round(goalPace), maxSecondsPerKm: Math.round(goalPace) };
      target.quality = "context_only";
      target.basisKey = "Pace basis race goal reference";
    } else if (currentPace !== null) {
      warnings.push(sameDistance ? "goal-is-faster-than-current-same-distance-performance" : "goal-is-faster-than-model-equivalent");
      target.basisKey = "Pace basis ambitious goal";
    }
  }
  return {
    status: "estimated", reason: "ready",
    performance: { distanceKm: anchorReference.distanceKm, timeMinutes: anchorReference.timeMinutes, date: anchorReference.date,
      ageDays: Math.floor((new Date(today + "T00:00:00Z").getTime() - new Date(anchorReference.date + "T00:00:00Z").getTime()) / DAY) },
    recentRunCount: runs.length, recentRunWeeks: weeksWithRuns.size, recentWeeklyKm,
    otherSportSessions14d: otherSports, zones, warnings, method: methodMeta(),
  };
}
