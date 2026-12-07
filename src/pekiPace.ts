import type { Activity } from "./domain.ts";
import type { PekiPlan, PekiProfile } from "./pekiEngine.ts";
import { PEKI_SOURCES } from "./pekiKnowledge.ts";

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
const dateDay = (value: string): string | null => {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return null;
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
const median = (values: number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
function trustedRun(activity: Activity): boolean {
  if (String(activity.type).toLowerCase() !== "running" || activity.demo ||
      activity.validationStatus === "rejected" || activity.validationStatus === "demo" ||
      activity.providerDetails?.awardStatus === "duplicate_review" ||
      (activity.providerDetails?.possibleDuplicateCount ?? 0) > 0) return false;
  const distance = activity.distance, duration = activity.duration;
  if (!Number.isFinite(distance) || distance! < 0.2 || distance! > 100 ||
      !Number.isFinite(duration) || duration <= 0 || duration > 600) return false;
  const pace = duration / distance!;
  if (!Number.isFinite(pace) || pace < 2.5 || pace > 20) return false;
  if (activity.source === "provider") return activity.validationStatus === "provider_verified" && activity.providerDetails?.dataQuality === "complete";
  return (activity.source === "manual" || activity.source === "screenshot") && activity.validationStatus === "user_confirmed";
}
function recentTrustedRuns(activities: Activity[], today: string) {
  const start = addDays(today, -RECENT_HISTORY_DAYS);
  const seenIds = new Set<string>(), seenSources = new Set<string>();
  const runs: Array<{ day: string; distanceKm: number; paceMinutes: number }> = [];
  for (const activity of activities) {
    if (!trustedRun(activity) || !activity.id || seenIds.has(activity.id)) continue;
    const sourceKey = activity.sourceKey?.trim();
    if (sourceKey && seenSources.has(sourceKey)) continue;
    const day = localDay(activity.date);
    if (!day || day < start || day > today) continue;
    seenIds.add(activity.id);
    if (sourceKey) seenSources.add(sourceKey);
    runs.push({ day, distanceKm: activity.distance!, paceMinutes: activity.duration / activity.distance! });
  }
  return runs;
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
function paceFromFraction(vdot: number, fraction: number): number | null {
  const target = vdot * fraction;
  const a = 0.000104, b = 0.182258, c = -4.6 - target;
  const discriminant = b * b - 4 * a * c;
  if (!Number.isFinite(discriminant) || discriminant <= 0) return null;
  const speedMetersPerMinute = (-b + Math.sqrt(discriminant)) / (2 * a);
  if (!Number.isFinite(speedMetersPerMinute) || speedMetersPerMinute <= 0) return null;
  return Math.round(60_000 / speedMetersPerMinute);
}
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
  effortZone("recovery", "Talk test: very easy and relaxed; RPE 2–3/10.", "Recovery runs have no pace target without a validated personal anchor."),
  effortZone("easy", "Conversational effort; full sentences remain comfortable; usually RPE 3–4/10.", "Use breathing and perceived effort instead of a guessed min/km value."),
  effortZone("long", "Comfortably conversational; shorten or slow down if the effort rises.", "Long-run pace is not faster than easy effort by default."),
  effortZone("steady", "Controlled, sustainable effort; RPE 4–5/10.", "No generic steady-pace offset is applied."),
  effortZone("tempo", "Controlled comfortably-hard effort; RPE 6–7/10; no all-out test.", "No lactate threshold is inferred from ordinary runs."),
  effortZone("interval", "Hard but repeatable efforts with recovery; stop the pace target if form or effort deteriorates.", "No exact VO2max or heart-rate zone is inferred."),
  effortZone("race", "Use current fitness and race-day conditions; the saved goal is not treated as current ability.", "Goal pace is not used to manufacture training paces."),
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
    recentRunWeeks: new Set(runs.map((run) => run.day.slice(0, 8))).size,
    recentWeeklyKm: runs.length ? Math.round(runs.reduce((sum, run) => sum + run.distanceKm, 0) / 6 * 10) / 10 : null,
    otherSportSessions14d: otherSports, zones: FALLBACK_ZONES(), warnings, method: methodMeta(),
  });
  const runs = recentTrustedRuns(activities, today);
  const otherSports = countedOtherSports(activities, today);
  if (!profile?.performanceDistanceKm || !profile.performanceTimeMinutes) return fallback("missing_performance", runs, otherSports, ["race-or-test-result-missing"]);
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
  const runWeeks = new Set(runs.map((run) => run.day.slice(0, 8)));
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
  const vdot = vo2Cost / sustainableFraction;
  if (!Number.isFinite(vdot) || vdot < 20 || vdot > 90) return fallback("invalid_performance", runs, otherSports, ["performance-model-outside-supported-range"]);

  const zones: TrainingPaceZone[] = [
    { id: "recovery", pace: null, effortKey: "Talk test: very easy and relaxed; RPE 2–3/10.", basisKey: "Recovery runs have no pace target without a validated personal anchor.", quality: "context_only" },
    { id: "easy", pace: paceBand(vdot, 0.59, 0.74), effortKey: "Conversational; full sentences remain comfortable; usually RPE 3–4/10.", basisKey: "Estimated from a recent race/test with the Daniels/Gilbert pace model.", quality: "estimated" },
    { id: "long", pace: paceBand(vdot, 0.59, 0.74), effortKey: "Comfortably conversational; slow down if effort rises.", basisKey: "Uses the easy/long model band; distance and recovery matter more than pace.", quality: "estimated" },
    { id: "steady", pace: profile.distanceKm === 42.195 ? paceBand(vdot, 0.75, 0.84) : null, effortKey: "Controlled, sustainable effort; RPE 4–5/10.", basisKey: profile.distanceKm === 42.195 ? "Marathon-model reference only; not an individualized threshold." : "No marathon-specific steady pace is inferred for another goal distance.", quality: profile.distanceKm === 42.195 ? "estimated" : "context_only" },
    { id: "tempo", pace: paceBand(vdot, 0.83, 0.88), effortKey: "Controlled comfortably-hard; RPE 6–7/10, never all-out.", basisKey: "Estimated threshold-model band; this is not a measured lactate threshold.", quality: "estimated" },
    { id: "interval", pace: paceBand(vdot, 0.97, 1.0), effortKey: "Hard but repeatable; stop chasing pace if effort or form deteriorates.", basisKey: "Estimated interval-model band; do not treat it as a laboratory VO2max pace.", quality: "estimated" },
    { id: "race", pace: null, effortKey: "Goal pace is not assumed to represent current fitness.", basisKey: "No race-specific pace is inferred from a goal alone.", quality: "context_only" },
  ];
  const warnings = ["vdot-is-a-model-score-not-measured-vo2max", "pace-bands-are-estimates-use-effort-and-conditions"];
  if (otherSports > 0) warnings.push("other-sport-load-is-not-converted-to-running-load");
  if (profile.goalTimeMinutes && profile.distanceKm === distanceKm) {
    const goalPace = profile.goalTimeMinutes * 60 / profile.distanceKm;
    const currentPace = timeMinutes * 60 / distanceKm;
    const target = zones.find((zone) => zone.id === "race")!;
    if (goalPace >= currentPace) {
      target.pace = { minSecondsPerKm: Math.round(goalPace), maxSecondsPerKm: Math.round(goalPace) };
      target.quality = "context_only";
      target.basisKey = "Reference for the same-distance goal only; not a workout prescription.";
    } else {
      warnings.push("goal-is-faster-than-current-same-distance-performance");
      target.basisKey = "Goal pace is faster than the current same-distance anchor; no goal pace is presented as current ability.";
    }
  } else if (profile.goalTimeMinutes) {
    warnings.push("goal-distance-not-matched-to-performance-anchor");
  }
  return {
    status: "estimated", reason: "ready",
    performance: { distanceKm, timeMinutes, date: performanceDate, ageDays },
    recentRunCount: runs.length, recentRunWeeks: weeksWithRuns.size, recentWeeklyKm,
    otherSportSessions14d: otherSports, zones, warnings, method: methodMeta(),
  };
}
