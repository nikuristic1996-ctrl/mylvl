import type { Activity } from "../activity/activity.ts";
import type { PekiPlan } from "./pekiEngine.ts";
import { assessPekiDatum, retrievePekiKnowledge } from "./pekiKnowledge.ts";
import { countExclusions, pekiAnalysisWindow, pekiLocalDay, selectPekiRuns, type PekiRunDecision, type PekiRunExclusion } from "./pekiRunEligibility.ts";

export type TrendDirection = "up" | "down" | "stable" | "insufficient";
export type AnalysisQuality = "trusted" | "context_only" | "unusable";
export type PekiAnalysisRun = {
  id: string;
  date: string;
  distanceKm: number;
  durationMinutes: number;
  calculatedPaceSecondsPerKm: number;
  quality: "trusted" | "context_only";
  averageHeartRateBpm?: number;
};
export type PekiAnalysisWeek = {
  startsOn: string;
  endsOn: string;
  runCount: number;
  distanceKm: number | null;
  longestRunKm: number | null;
};
export type PekiRunLogEntry = {
  id: string;
  date: string | null;
  distanceKm: number | null;
  durationMinutes: number | null;
  origin: "garmin" | "screenshot" | "manual" | "other";
  used: boolean;
  reason: PekiRunExclusion | null;
  /** For `possible_same_run`: the counted record it resembles. */
  matchedWith?: { id: string; distanceKm: number | null; origin: PekiRunLogEntry["origin"] };
};
export type PekiAnalysisEvidence = {
  claimId: string;
  topic: string;
  grade: string;
  evidenceClass: string;
  statement: string;
  boundary: string;
  sources: Array<{ id: string; title: string; year: number; url: string }>;
};
export type PekiTrainingAnalysis = {
  generatedAt: string;
  windowStart: string;
  windowEnd: string;
  trustedRunCount: number;
  contextOnlyRunCount: number;
  unusableRunCount: number;
  duplicateInputCount: number;
  weeks: PekiAnalysisWeek[];
  /** Completed weeks (of the eight) with at least one usable run. */
  activeWeekCount: number;
  /** The running week (Monday to today); never mixed into the eight-week figures. */
  currentWeek: PekiAnalysisWeek;
  exclusionCounts: Partial<Record<PekiRunExclusion, number>>;
  /** Every running record of the window and the current week, used or excluded. */
  runLog: PekiRunLogEntry[];
  weeklyVolumeTrend: { direction: TrendDirection; changePercent: number | null; quality: AnalysisQuality };
  calculatedPaceTrend: { direction: TrendDirection; changePercent: number | null; quality: AnalysisQuality };
  longRunTrend: { direction: TrendDirection; changePercent: number | null; quality: AnalysisQuality };
  observedRunsPerActiveWeek: number | null;
  longestRecordedRun: { distanceKm: number; date: string } | null;
  medianRecordedAverageHeartRateBpm: number | null;
  heartRateSampleCount: number;
  planCheckIn: { completed: number; missed: number; stillPlanned: number } | null;
  feedback: { sampleCount: number; medianRpe: number | null; painReports: number; veryTiredReports: number };
  scheduledAdditionalSportDaysPerWeek: number | null;
  additionalSportSessionCount: number;
  goal: { distanceKm: number; daysRemaining: number; goalTimeMinutes?: number } | null;
  dataQuality: {
    weeklyLoad: "trusted" | "context_only" | "unusable";
    weeklyLoadWarnings: string[];
    latestRunDate: string | null;
  };
  evidence: PekiAnalysisEvidence[];
  limitations: string[];
};

const DAY_MS = 86_400_000;
const localDay = pekiLocalDay;
const utcDay = (day: string) => new Date(day + "T00:00:00.000Z");
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (day: string, days: number) => isoDay(new Date(utcDay(day).getTime() + days * DAY_MS));
const mondayOf = (day: string) => addDays(day, -((utcDay(day).getUTCDay() + 6) % 7));
const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const rounded = (value: number, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;
function relativeTrend(previous: number[], recent: number[], thresholdPercent: number, minimumSamples: number): { direction: TrendDirection; changePercent: number | null } {
  if (previous.length < minimumSamples || recent.length < minimumSamples) return { direction: "insufficient", changePercent: null };
  const before = median(previous), after = median(recent);
  if (before === null || after === null || before <= 0) return { direction: "insufficient", changePercent: null };
  const changePercent = rounded(((after - before) / before) * 100, 1);
  return { direction: changePercent > thresholdPercent ? "up" : changePercent < -thresholdPercent ? "down" : "stable", changePercent };
}

function evidenceFor(query: string, claimId: string): PekiAnalysisEvidence | null {
  const result = retrievePekiKnowledge(query, 10).find((item) => item.claim.id === claimId);
  if (!result) return null;
  return {
    claimId: result.claim.id,
    topic: result.claim.topic,
    grade: result.claim.grade,
    evidenceClass: result.claim.evidenceClass,
    statement: result.claim.statement,
    boundary: result.claim.boundary,
    sources: result.sources.map(({ id, title, year, url }) => ({ id, title, year, url })),
  };
}

/**
 * A read-only, deterministic snapshot. It reports observed history and data limits;
 * it never recommends or writes a plan change, progression award, or provider sync.
 */
export function analyzePekiTraining(
  activities: Activity[],
  plan?: PekiPlan | null,
  asOf = new Date().toISOString(),
): PekiTrainingAnalysis {
  const generatedAt = Number.isFinite(Date.parse(asOf)) ? new Date(asOf).toISOString() : "";
  if (!generatedAt) throw new Error("A valid analysis timestamp is required.");
  const { today: generatedDay, currentMonday, windowStart, windowEnd } = pekiAnalysisWindow(asOf);
  const weekStarts = Array.from({ length: 8 }, (_, index) => addDays(windowStart, index * 7));
  const weekMap = new Map(weekStarts.map((start) => [start, { startsOn: start, endsOn: addDays(start, 6), runs: [] as PekiAnalysisRun[] }]));
  const otherSportIds = new Set(activities.flatMap((activity) => {
    const type = String(activity.type).toLowerCase();
    const day = localDay(activity.date);
    return type !== "running" && day !== null && day >= windowStart && day <= windowEnd &&
      !activity.demo && activity.validationStatus !== "rejected" && activity.validationStatus !== "demo" && activity.id
      ? [activity.id] : [];
  }));
  const validOtherSportSessions = otherSportIds.size;
  const selection = selectPekiRuns(activities, { from: windowStart, to: windowEnd });
  const currentSelection = selectPekiRuns(activities, { from: currentMonday, to: generatedDay });
  const duplicateInputCount = selection.decisions.filter((item) => item.reason === "repeated_entry").length;
  const unusableRunCount = selection.decisions.filter((item) => item.quality === "unusable" && item.reason !== "repeated_entry").length;
  const contextOnlyRunCount = selection.decisions.filter((item) => item.quality === "context_only").length;
  const toRun = ({ activity, day }: { activity: Activity; day: string }): PekiAnalysisRun => {
    const avgHr = activity.providerDetails?.averageHeartRateBpm;
    return {
      id: activity.id, date: day, distanceKm: activity.distance!, durationMinutes: activity.duration,
      calculatedPaceSecondsPerKm: Math.round(activity.duration * 60 / activity.distance!), quality: "trusted",
      ...(activity.providerDetails?.dataQuality === "complete" &&
          Number.isFinite(avgHr) && avgHr! >= 30 && avgHr! <= 240 ? { averageHeartRateBpm: avgHr! } : {}),
    };
  };
  const runs: PekiAnalysisRun[] = selection.used.map(toRun);
  for (const run of runs) weekMap.get(mondayOf(run.date))?.runs.push(run);
  const currentRuns = currentSelection.used.map(toRun);
  const weeks = [...weekMap.values()].map((week) => ({
    startsOn: week.startsOn,
    endsOn: week.endsOn,
    runCount: week.runs.length,
    distanceKm: week.runs.length ? rounded(week.runs.reduce((sum, run) => sum + run.distanceKm, 0)) : null,
    longestRunKm: week.runs.length ? rounded(Math.max(...week.runs.map((run) => run.distanceKm))) : null,
  }));
  const previousWeeks = weeks.slice(0, 4), recentWeeks = weeks.slice(4);
  const medianDistances = (items: PekiAnalysisWeek[]) => items.flatMap((week) => week.distanceKm === null ? [] : [week.distanceKm]);
  const weeklyVolume = relativeTrend(medianDistances(previousWeeks), medianDistances(recentWeeks), 5, 3);
  const longestRunTrend = relativeTrend(
    previousWeeks.flatMap((week) => week.longestRunKm === null ? [] : [week.longestRunKm]),
    recentWeeks.flatMap((week) => week.longestRunKm === null ? [] : [week.longestRunKm]),
    5, 3,
  );
  const paceData = (items: PekiAnalysisWeek[]) => runs.filter((run) =>
    run.date >= items[0].startsOn && run.date <= items.at(-1)!.endsOn && run.distanceKm >= 3 && run.distanceKm <= 20);
  const previousPaceRuns = paceData(previousWeeks), recentPaceRuns = paceData(recentWeeks);
  const previousMedianDistance = median(previousPaceRuns.map((run) => run.distanceKm));
  const recentMedianDistance = median(recentPaceRuns.map((run) => run.distanceKm));
  const comparableDistance = previousMedianDistance !== null && recentMedianDistance !== null &&
    Math.abs(recentMedianDistance - previousMedianDistance) / previousMedianDistance <= 0.2;
  const paceResult = comparableDistance
    ? relativeTrend(previousPaceRuns.map((run) => run.calculatedPaceSecondsPerKm), recentPaceRuns.map((run) => run.calculatedPaceSecondsPerKm), 3, 3)
    : { direction: "insufficient" as const, changePercent: null };
  const trustedRunCount = runs.length;
  const latestRunDate = runs.map((run) => run.date).sort().at(-1) ?? null;
  const recentFourWeeks = runs.filter((run) => run.date >= addDays(currentMonday, -28));
  const weeklyQuality = recentFourWeeks.length
    ? assessPekiDatum("weeklyDistanceKm", {
      value: rounded(recentFourWeeks.reduce((sum, run) => sum + run.distanceKm, 0)),
      source: "activity", quality: "measured", observedAt: latestRunDate + "T12:00:00.000Z", unit: "km",
    }, generatedAt)
    : assessPekiDatum("weeklyDistanceKm", undefined, generatedAt);
  const latestLongest = runs.filter((run) => run.date >= addDays(currentMonday, -42)).sort((a, b) =>
    b.distanceKm - a.distanceKm || b.date.localeCompare(a.date))[0] ?? null;
  const hrValues = runs.flatMap((run) => run.averageHeartRateBpm === undefined ? [] : [run.averageHeartRateBpm]);
  const workouts = plan?.weeks.flatMap((week) => week.workouts) ?? [];
  const recentWorkouts = workouts.filter((workout) => workout.date >= addDays(generatedDay, -55) && workout.date <= generatedDay);
  const feedbackEntries = recentWorkouts.flatMap((workout) => workout.feedback ? [workout.feedback] : []);
  const plannedAdditionalSportDays = plan?.profile
    ? new Set([...(plan.profile.footballDays ?? []), ...(plan.profile.otherSportDays ?? [])]).size
    : null;
  const eventDay = plan?.profile?.eventDate ? localDay(plan.profile.eventDate + "T12:00:00") : null;
  const goalDays = eventDay ? Math.floor((utcDay(eventDay).getTime() - utcDay(generatedDay).getTime()) / DAY_MS) : null;
  const goal = plan && eventDay && goalDays !== null && goalDays >= 0 && goalDays <= 366
    ? { distanceKm: plan.profile.distanceKm, daysRemaining: goalDays, ...(plan.profile.goalTimeMinutes ? { goalTimeMinutes: plan.profile.goalTimeMinutes } : {}) }
    : null;
  const evidenceCandidates = [
    evidenceFor("weekly mileage progression and training frequency", "progressive-load-individual"),
    evidenceFor("long run marathon", "long-run-context"),
    evidenceFor("recovery overtraining pain", "recovery-overtraining"),
    ...(plannedAdditionalSportDays ? [evidenceFor("football running training load", "football-load")] : []),
    ...(goal ? [evidenceFor("race preparation prediction limits", "race-preparation-cautious")] : []),
  ].filter((item): item is PekiAnalysisEvidence => item !== null);
  const weeklyQualityLabel: AnalysisQuality = weeklyQuality.recommendationUse;
  const trendQuality = (direction: TrendDirection, hasObservations: boolean): AnalysisQuality =>
    direction !== "insufficient" ? "trusted" : hasObservations ? "context_only" : "unusable";
  const summarize = (startsOn: string, endsOn: string, items: PekiAnalysisRun[]): PekiAnalysisWeek => ({
    startsOn, endsOn, runCount: items.length,
    distanceKm: items.length ? rounded(items.reduce((sum, run) => sum + run.distanceKm, 0)) : null,
    longestRunKm: items.length ? rounded(Math.max(...items.map((run) => run.distanceKm))) : null,
  });
  const usedIds = new Set([...runs, ...currentRuns].map((run) => run.id));
  const allDecisions = [...selection.decisions, ...currentSelection.decisions];
  const originOf = (activity: PekiRunDecision["activity"]): PekiRunLogEntry["origin"] => activity.source === "provider" ? "garmin"
    : activity.source === "screenshot" ? "screenshot" : activity.source === "manual" ? "manual" : "other";
  const matchOf = (id: string | undefined): PekiRunLogEntry["matchedWith"] => {
    const other = id ? allDecisions.find((item) => item.activity.id === id)?.activity : undefined;
    return other ? { id: other.id, distanceKm: Number.isFinite(other.distance) ? other.distance! : null, origin: originOf(other) } : undefined;
  };
  const logEntry = (decision: PekiRunDecision): PekiRunLogEntry => ({
    ...(decision.matchedWithId ? { matchedWith: matchOf(decision.matchedWithId) } : {}),
    id: decision.activity.id,
    date: decision.day,
    distanceKm: Number.isFinite(decision.activity.distance) ? decision.activity.distance! : null,
    durationMinutes: Number.isFinite(decision.activity.duration) ? decision.activity.duration : null,
    origin: originOf(decision.activity),
    used: decision.quality === "trusted" && usedIds.has(decision.activity.id) && !decision.reason,
    reason: decision.reason,
  });
  const runLog = allDecisions.map(logEntry)
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.id.localeCompare(b.id));
  return {
    generatedAt, windowStart, windowEnd, trustedRunCount, contextOnlyRunCount, unusableRunCount, duplicateInputCount, weeks,
    activeWeekCount: weeks.filter((week) => week.runCount > 0).length,
    currentWeek: summarize(currentMonday, generatedDay, currentRuns),
    exclusionCounts: countExclusions(selection.decisions),
    runLog,
    weeklyVolumeTrend: { ...weeklyVolume, quality: trendQuality(weeklyVolume.direction, trustedRunCount + contextOnlyRunCount > 0) },
    calculatedPaceTrend: { ...paceResult, quality: trendQuality(paceResult.direction, previousPaceRuns.length + recentPaceRuns.length + contextOnlyRunCount > 0) },
    longRunTrend: { ...longestRunTrend, quality: trendQuality(longestRunTrend.direction, trustedRunCount + contextOnlyRunCount > 0) },
    observedRunsPerActiveWeek: recentFourWeeks.length ? rounded(recentFourWeeks.length / 4, 1) : null,
    longestRecordedRun: latestLongest ? { distanceKm: rounded(latestLongest.distanceKm), date: latestLongest.date } : null,
    medianRecordedAverageHeartRateBpm: median(hrValues),
    heartRateSampleCount: hrValues.length,
    planCheckIn: plan ? {
      completed: recentWorkouts.filter((workout) => workout.status === "completed").length,
      missed: recentWorkouts.filter((workout) => workout.status === "missed").length,
      stillPlanned: recentWorkouts.filter((workout) => workout.status === "planned").length,
    } : null,
    feedback: {
      sampleCount: feedbackEntries.length,
      medianRpe: median(feedbackEntries.map((entry) => entry.rpe).filter((value) => Number.isFinite(value) && value >= 1 && value <= 10)),
      painReports: feedbackEntries.filter((entry) => entry.pain === "mild" || entry.pain === "affects_workout").length,
      veryTiredReports: feedbackEntries.filter((entry) => entry.recovery === "very_tired").length,
    },
    scheduledAdditionalSportDaysPerWeek: plannedAdditionalSportDays,
    additionalSportSessionCount: validOtherSportSessions,
    goal,
    dataQuality: { weeklyLoad: weeklyQualityLabel, weeklyLoadWarnings: weeklyQuality.warnings, latestRunDate },
    evidence: evidenceCandidates,
    limitations: [
      "Only activities already present in the supplied MYLVL activity history are analyzed; absent imports are not inferred.",
      "Calculated pace is derived from recorded duration and distance; comparisons use medians from similar-distance runs, without controlling terrain, weather, route, or effort.",
      "Weekly history uses eight completed Europe/Zurich calendar weeks; empty weeks mean no run is present in this data view, not proof of rest.",
      "Other sport sessions are counted as sessions only; their duration and intensity are not converted into running load.",
      "This report is descriptive only. It does not diagnose fatigue or injury, predict VO2max or race performance, prescribe individual pace, or change a saved plan.",
    ],
  };
}
