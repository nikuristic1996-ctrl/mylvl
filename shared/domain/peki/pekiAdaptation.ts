import type { Activity } from "../activity/activity.ts";
import type { PekiTrainingAnalysis } from "./pekiAnalysis.ts";
import type { PekiPaceRecommendations } from "./pekiPace.ts";
import type { PekiPlan, PlannedWorkout, TrainingPhase } from "./pekiEngine.ts";
import type { SavedPekiState } from "./pekiState.ts";
import { adaptedToEasy, sessionWorkZone } from "./pekiWorkoutLibrary.ts";
import { classifyPekiRun, pekiLocalDay, selectPekiRuns } from "./pekiRunEligibility.ts";

/**
 * Phase 6.10.9 preview rules. All thresholds below are product heuristics,
 * not universal safety limits or medical advice. This module never writes a plan.
 */
// 9.5d2.1: same actions and limits as 6.10.9.2; targets are narrowed for the session types of engine 1.2.0
// (long-run progression only on plain long runs, pace refresh only on sessions with a structured work zone).
export const PEKI_ADAPTATION_RULE_VERSION = "9.5d2.1";
const DAY_MS = 86_400_000;
const localDay = (value: string): string | null => {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(parsed);
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return fields.year && fields.month && fields.day ? `${fields.year}-${fields.month}-${fields.day}` : null;
};
const strictDay = (value: string): string | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
};
const dayDiff = (a: string, b: string) =>
  Math.round((new Date(a + "T00:00:00.000Z").getTime() - new Date(b + "T00:00:00.000Z").getTime()) / DAY_MS);
const mondayOf = (day: string) => addDays(day, -((new Date(day + "T00:00:00.000Z").getUTCDay() + 6) % 7));
const round1 = (value: number) => Math.round(value * 10) / 10;
const addDays = (day: string, days: number) =>
  new Date(new Date(day + "T00:00:00.000Z").getTime() + days * DAY_MS).toISOString().slice(0, 10);

export type AdaptationAction =
  | "hold_for_pain" | "rest_for_pain" | "reduce_effort" | "account_for_sport"
  | "redistribute_remaining" | "progress_long_run" | "refresh_pace";
export type AdaptiveSnapshot = {
  date: string;
  distanceKm: number;
  effort: string;
  paceSecondsPerKm?: { min: number; max: number };
  durationMinutes?: number;
  runWalkIntervals?: string;
};
export type PekiAdaptationProposal = {
  idempotencyKey: string;
  ruleVersion: string;
  basePlanVersion: string;
  basePlanFingerprint: string;
  targetStatusAtPreview: "planned";
  targetWorkoutId: string;
  workoutTitle: string;
  action: AdaptationAction;
  before: AdaptiveSnapshot;
  after: AdaptiveSnapshot;
  reasonKey: string;
  dataBasisKeys: string[];
  heuristicKeys: string[];
  evidenceClaimIds: string[];
  confidence: "limited" | "moderate";
  /** Shape prepared for a future reviewed history entry; never persisted here. */
  historyDraft: { id: string; createdAt: string; reason: string; change: string };
};
export type PekiAdaptationPreview = {
  status: "proposals" | "no_change" | "insufficient_data";
  reasonKey: string;
  generatedAt: string;
  canApply: false;
  proposals: PekiAdaptationProposal[];
  dataQuality: "trusted" | "context_only" | "unusable";
  applicationPreparation: {
    idempotency: "stable-preview-key";
    history: "PekiPlan.adjustments-compatible-draft";
    requiresReviewedServerTransaction: true;
  };
};

function compactHash(input: string): string {
  // Stable presentation id only, not a security token. Future writes must use
  // a server-side unique constraint and revalidate ownership/current plan state.
  const hash = (seed: bigint) => {
    let value = seed;
    for (let i = 0; i < input.length; i++) {
      value ^= BigInt(input.charCodeAt(i));
      value = BigInt.asUintN(64, value * 1099511628211n);
    }
    return value.toString(16).padStart(16, "0");
  };
  return hash(14695981039346656037n) + hash(7809847782465536322n);
}
/** Shared PEKI eligibility (see pekiRunEligibility.ts); no future runs. */
function isTrustedRun(activity: Activity, today: string): boolean {
  const day = pekiLocalDay(activity.date);
  return activity.type.toLowerCase() === "running" && day !== null && day <= today && classifyPekiRun(activity).quality === "trusted";
}
function phaseAt(plan: PekiPlan, workout: PlannedWorkout): TrainingPhase | null {
  return plan.weeks.find((week) => week.workouts.some((item) => item.id === workout.id))?.phase ?? null;
}
function futurePlanned(plan: PekiPlan, today: string): PlannedWorkout[] {
  return plan.weeks.flatMap((week) => week.workouts)
    .filter((workout) => workout.status === "planned" && strictDay(workout.date) !== null && workout.date > today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}
function nearRace(plan: PekiPlan, today: string, days = 28): boolean {
  const event = plan.profile.eventDate ? strictDay(plan.profile.eventDate) : null;
  return Boolean(event && dayDiff(event, today) >= 0 && dayDiff(event, today) <= days);
}
function phasesAllowProgression(phase: TrainingPhase | null): boolean {
  return phase === "base" || phase === "build";
}
function recentFeedback(plan: PekiPlan, today: string, days: number) {
  const from = addDays(today, -days);
  const entries: Array<{ workout: PlannedWorkout; savedAtDay: string; rpe: number }> = [];
  for (const workout of plan.weeks.flatMap((week) => week.workouts)) {
    const feedback = workout.feedback;
    if (!feedback) continue;
    const savedAtDay = localDay(feedback.savedAt);
    if (!savedAtDay || savedAtDay > today) return { invalid: true, entries: [] as typeof entries };
    if (savedAtDay < from || workout.status !== "completed") continue;
    if (!Number.isFinite(feedback.rpe) || feedback.rpe < 1 || feedback.rpe > 10 ||
        !["fresh", "normal", "tired", "very_tired"].includes(feedback.recovery) ||
        !["none", "mild", "affects_workout"].includes(feedback.pain)) return { invalid: true, entries: [] as typeof entries };
    entries.push({ workout, savedAtDay, rpe: feedback.rpe });
  }
  return { invalid: false, entries };
}
function existingProposal(plan: PekiPlan, id: string): boolean {
  return plan.adjustments.some((item) => item.id === id);
}
function proposal(args: {
  plan: PekiPlan; workout: PlannedWorkout; action: AdaptationAction; after: AdaptiveSnapshot;
  reasonKey: string; dataBasisKeys: string[]; heuristicKeys: string[]; evidenceClaimIds: string[];
  confidence: "limited" | "moderate"; inputFingerprint: string; generatedAt: string;
}): PekiAdaptationProposal | null {
  const key = `peki-adapt:${PEKI_ADAPTATION_RULE_VERSION}:${args.action}:${args.workout.id}:${compactHash(args.inputFingerprint)}`;
  if (existingProposal(args.plan, key)) return null;
  const before: AdaptiveSnapshot = {
    date: args.workout.date,
    distanceKm: round1(args.workout.distanceKm),
    effort: args.workout.effort,
    ...(args.workout.paceSecondsPerKm ? { paceSecondsPerKm: args.workout.paceSecondsPerKm } : {}),
    ...(args.workout.durationMinutes !== undefined ? { durationMinutes: args.workout.durationMinutes } : {}),
    ...(args.workout.runWalkIntervals ? { runWalkIntervals: args.workout.runWalkIntervals } : {}),
  };
  const timeOnly = args.workout.distanceKm <= 0 && Number.isFinite(args.workout.durationMinutes) && (args.workout.durationMinutes ?? 0) > 0;
  const after = {
    ...args.after,
    ...(args.after.durationMinutes === undefined && args.workout.durationMinutes !== undefined
      ? { durationMinutes: args.action === "rest_for_pain" ? 0 :
          timeOnly && args.action === "hold_for_pain" ? Math.max(1, Math.round(args.workout.durationMinutes * 0.8)) :
          timeOnly && args.action === "reduce_effort" ? Math.max(1, Math.round(args.workout.durationMinutes * 0.85)) :
          args.workout.durationMinutes }
      : {}),
    ...(args.after.runWalkIntervals === undefined && args.workout.runWalkIntervals
      ? { runWalkIntervals: args.workout.runWalkIntervals } : {}),
    ...(args.after.paceSecondsPerKm === undefined && args.workout.paceSecondsPerKm
      ? { paceSecondsPerKm: args.workout.paceSecondsPerKm } : {}),
  };
  const change = JSON.stringify({ workoutId: args.workout.id, before, after, ruleVersion: PEKI_ADAPTATION_RULE_VERSION });
  return {
    idempotencyKey: key, ruleVersion: PEKI_ADAPTATION_RULE_VERSION,
    basePlanVersion: args.plan.createdAt,
    basePlanFingerprint: compactHash(JSON.stringify(args.plan)),
    targetStatusAtPreview: "planned",
    targetWorkoutId: args.workout.id, workoutTitle: args.workout.title, action: args.action,
    before, after, reasonKey: args.reasonKey, dataBasisKeys: args.dataBasisKeys,
    heuristicKeys: args.heuristicKeys, evidenceClaimIds: args.evidenceClaimIds, confidence: args.confidence,
    historyDraft: { id: key, createdAt: args.generatedAt, reason: args.reasonKey, change },
  };
}

export function previewPekiAdaptations(
  activities: Activity[],
  analysis: PekiTrainingAnalysis,
  pace: PekiPaceRecommendations,
  plan: PekiPlan | null | undefined,
  asOf = new Date().toISOString(),
): PekiAdaptationPreview {
  const generatedAt = Number.isFinite(Date.parse(asOf)) ? new Date(asOf).toISOString() : "";
  const today = localDay(asOf);
  const empty = (status: PekiAdaptationPreview["status"], reasonKey: string, dataQuality: PekiAdaptationPreview["dataQuality"] = "context_only"): PekiAdaptationPreview => ({
    status, reasonKey, generatedAt, canApply: false, proposals: [], dataQuality,
    applicationPreparation: {
      idempotency: "stable-preview-key",
      history: "PekiPlan.adjustments-compatible-draft",
      requiresReviewedServerTransaction: true,
    },
  });
  if (!today || !generatedAt) throw new Error("A valid adaptation preview timestamp is required.");
  if (!plan) return empty("insufficient_data", "No saved training plan is available.", "unusable");
  const trustedActivities = selectPekiRuns(activities, { from: analysis.windowStart, to: analysis.windowEnd < today ? analysis.windowEnd : today })
    .used.map(({ activity, day }) => ({ id: activity.id, date: day, distance: activity.distance, duration: activity.duration }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const trustedActivityIds = new Set(trustedActivities.map((activity) => activity.id));
  const historySufficient = !(analysis.duplicateInputCount > 0 || analysis.unusableRunCount > 0 ||
      analysis.contextOnlyRunCount > 0 || analysis.trustedRunCount < 4 ||
      analysis.dataQuality.weeklyLoad !== "trusted" ||
      trustedActivities.length !== analysis.trustedRunCount || trustedActivityIds.size !== trustedActivities.length);
  const feedback = recentFeedback(plan, today, 28);
  if (feedback.invalid) return empty("insufficient_data", "Recent workout feedback is incomplete or inconsistent.");
  const future = futurePlanned(plan, today);
  if (!future.length) return empty("no_change", "There are no future planned workouts to review.", "trusted");
  const recentSports = activities.filter((activity) => {
    const day = localDay(activity.date);
    return Boolean(day && day <= today && day >= addDays(today, -2) &&
      activity.type.toLowerCase() !== "running" && !activity.demo &&
      activity.validationStatus !== "rejected" && activity.validationStatus !== "demo");
  }).sort((a, b) => a.id.localeCompare(b.id)).map((activity) => ({ id: activity.id, date: localDay(activity.date), type: activity.type }));
  const recentFeedbackKey = feedback.entries.map((entry) =>
    `${entry.workout.id}:${entry.savedAtDay}:${entry.rpe}:${entry.workout.feedback?.recovery}:${entry.workout.feedback?.pain}`).sort();
  const fingerprint = JSON.stringify({
    planSnapshot: {
      engineVersion: plan.engineVersion, createdAt: plan.createdAt, profile: plan.profile,
      weeks: plan.weeks,
    },
    runs: trustedActivities, sports: recentSports, feedback: recentFeedbackKey,
  });
  const currentWeekMisses = plan.weeks.flatMap((week) => week.workouts)
    .filter((workout) => workout.status === "missed" && strictDay(workout.date) !== null &&
      dayDiff(today, workout.date) >= 0 && dayDiff(today, workout.date) <= 7);
  const recentPain = feedback.entries.filter((entry) => dayDiff(today, entry.savedAtDay) >= 0 && dayDiff(today, entry.savedAtDay) <= 14)
    .sort((a, b) => b.savedAtDay.localeCompare(a.savedAtDay));
  const newestPain = recentPain.find((entry) => entry.workout.feedback?.pain !== "none");
  const hardRecent = feedback.entries.filter((entry) => entry.savedAtDay >= addDays(today, -28))
    .sort((a, b) => b.savedAtDay.localeCompare(a.savedAtDay)).slice(0, 3);
  const highEffortRepeated = hardRecent.filter((entry) => entry.rpe >= 8 || entry.workout.feedback?.recovery === "very_tired").length >= 2;
  const lastFootball = recentSports.filter((activity) => /football|soccer|futsal|fussball/i.test(activity.type))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
  const upcomingHard = future.find((workout) => workout.kind === "quality" || workout.kind === "long");
  const footballCloseToHard = Boolean(lastFootball && upcomingHard &&
    dayDiff(upcomingHard.date, String(lastFootball.date)) >= 0 &&
    dayDiff(upcomingHard.date, String(lastFootball.date)) <= 2);
  const proposals: PekiAdaptationProposal[] = [];
  let recoverySignal = Boolean(newestPain || highEffortRepeated || footballCloseToHard);

  if (newestPain && upcomingHard) {
    const affects = newestPain.workout.feedback?.pain === "affects_workout";
    const after: AdaptiveSnapshot = {
      ...({ date: upcomingHard.date, distanceKm: affects ? 0 : round1(upcomingHard.distanceKm * 0.8), effort: affects ? "Rest and reassess; no diagnosis." : "Easy conversational effort; stop if pain worsens." }),
    };
    const item = proposal({
      plan, workout: upcomingHard, action: affects ? "rest_for_pain" : "hold_for_pain", after,
      reasonKey: affects ? "Pain affects a recent workout." : "Pain was reported in recent workout feedback.",
      dataBasisKeys: ["A recent self-reported pain flag in saved workout feedback."],
      heuristicKeys: ["Pain takes precedence over performance gains; this is a conservative coaching prompt, not a diagnosis."],
      evidenceClaimIds: ["injury-not-single-factor"], confidence: "limited", inputFingerprint: fingerprint, generatedAt,
    });
    if (item) proposals.push(item);
  } else if (highEffortRepeated && upcomingHard) {
    const after: AdaptiveSnapshot = {
      date: upcomingHard.date, distanceKm: round1(upcomingHard.distanceKm * 0.85),
      effort: "Easy conversational effort; defer quality work.",
    };
    const item = proposal({
      plan, workout: upcomingHard, action: "reduce_effort", after,
      reasonKey: "Repeated high effort or very tired recovery was reported.",
      dataBasisKeys: ["At least two of the three latest completed feedback entries show RPE 8+ or very tired recovery."],
      heuristicKeys: ["The 15% session reduction is a review heuristic, not a universal safety threshold."],
      evidenceClaimIds: ["recovery-overtraining", "progressive-load-individual"], confidence: "moderate",
      inputFingerprint: fingerprint, generatedAt,
    });
    if (item) proposals.push(item);
  } else if (lastFootball && upcomingHard && footballCloseToHard) {
    const item = proposal({
      plan, workout: upcomingHard, action: "account_for_sport",
      after: { date: upcomingHard.date, distanceKm: round1(upcomingHard.distanceKm), effort: "Easy conversational effort; consider the recorded football session." },
      reasonKey: "A recent football session is close to the next demanding workout.",
      dataBasisKeys: ["A non-running football/soccer/futsal activity was recorded in the previous 48 hours."],
      heuristicKeys: ["Sport duration and intensity are unknown and are not converted into running kilometres."],
      evidenceClaimIds: ["football-load"], confidence: "limited", inputFingerprint: fingerprint, generatedAt,
    });
    if (item) proposals.push(item);
  }

  // Reschedule only a future easy workout when a recent missed session has left
  // two remaining sessions less than 48 hours apart. Never add missed volume.
  if (!recoverySignal && currentWeekMisses.length && !nearRace(plan, today, 21)) {
    const flexible = future.filter((workout) => workout.kind === "easy" && currentWeekMisses.some((missed) =>
      mondayOf(missed.date) === mondayOf(workout.date)));
    const scheduledDays = new Set(future.map((workout) => workout.date));
    for (const candidate of flexible) {
      const phase = phaseAt(plan, candidate);
      if (phase === "taper" || phase === "race") continue;
      const others = future.filter((workout) => workout.id !== candidate.id).map((workout) => workout.date);
      const crowded = others.some((date) => Math.abs(dayDiff(date, candidate.date)) < 2);
      if (!crowded) continue;
      const week = plan.weeks.find((item) => item.workouts.some((item) => item.id === candidate.id));
      if (!week) continue;
      const allowedDays = new Set(plan.profile.trainingDays.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6));
      const weekEnd = addDays(mondayOf(candidate.date), 6);
      const replacement = Array.from({ length: 7 }, (_, index) => addDays(candidate.date, index + 1))
        .find((date) => date <= weekEnd && allowedDays.has(new Date(date + "T00:00:00Z").getUTCDay()) &&
          !scheduledDays.has(date) && others.every((other) => Math.abs(dayDiff(other, date)) >= 2) &&
          (!plan.profile.eventDate || date < plan.profile.eventDate));
      if (!replacement) continue;
      const item = proposal({
        plan, workout: candidate, action: "redistribute_remaining",
        after: { date: replacement, distanceKm: round1(candidate.distanceKm), effort: candidate.effort },
        reasonKey: "A missed session leaves closely spaced planned sessions in the same week.",
        dataBasisKeys: ["A session is marked missed and remaining planned sessions would be less than 48 hours apart."],
        heuristicKeys: ["Only an existing easy session may move to an available training day. Missed distance is not added or made up."],
        evidenceClaimIds: ["progressive-load-individual", "recovery-overtraining"], confidence: "moderate",
        inputFingerprint: fingerprint, generatedAt,
      });
      if (item) proposals.push(item);
      break;
    }
  }

  if (!recoverySignal && proposals.length === 0 && !nearRace(plan, today, 28) && historySufficient) {
    const completedLongs = plan.weeks.flatMap((week) => week.workouts)
      .filter((workout) => {
        const workoutDay = strictDay(workout.date);
        const feedbackDay = workout.feedback ? localDay(workout.feedback.savedAt) : null;
        return workout.kind === "long" && workout.status === "completed" && workout.linkedActivityId &&
          workoutDay !== null && workoutDay <= today && dayDiff(today, workoutDay) <= 42 &&
          feedbackDay !== null && feedbackDay <= today && Math.abs(dayDiff(feedbackDay, workoutDay)) <= 7 &&
          workout.feedback!.pain === "none" && workout.feedback!.rpe <= 6 &&
          (workout.feedback!.recovery === "fresh" || workout.feedback!.recovery === "normal");
      })
      .map((workout) => ({ workout, activity: activities.find((activity) => activity.id === workout.linkedActivityId) }))
      .filter((item): item is { workout: PlannedWorkout; activity: Activity } =>
        Boolean(item.activity && isTrustedRun(item.activity, today) &&
          Math.abs(dayDiff(localDay(item.activity.date)!, item.workout.date)) <= 1 &&
          item.activity.distance! >= item.workout.distanceKm * 0.9 &&
          item.activity.distance! <= item.workout.distanceKm * 1.25))
      .sort((a, b) => b.workout.date.localeCompare(a.workout.date));
    const distinctWeeks = new Set(completedLongs.map((item) => mondayOf(item.workout.date)));
    // Only plain long runs grow; a long run with a race-pace block keeps its planned structure.
    const nextLong = future.find((workout) => workout.kind === "long" && (workout.session === undefined || workout.session === "long"));
    if (completedLongs.length >= 2 && distinctWeeks.size >= 2 && nextLong &&
        phasesAllowProgression(phaseAt(plan, nextLong)) && analysis.longRunTrend.direction !== "down") {
      const addedKm = Math.min(nextLong.distanceKm * 0.03, 0.5);
      const item = proposal({
        plan, workout: nextLong, action: "progress_long_run",
        after: { date: nextLong.date, distanceKm: round1(nextLong.distanceKm + addedKm), effort: nextLong.effort },
        reasonKey: "Two recent long runs were completed near plan with manageable feedback.",
        dataBasisKeys: ["Two linked, confirmed long runs in separate weeks reached at least 90% of plan; both had RPE at most 6, normal/fresh recovery and no pain."],
        heuristicKeys: ["A small, capped distance option is offered only in base/build. The cap is a product heuristic, not a universal safe progression."],
        evidenceClaimIds: ["long-run-context", "progressive-load-individual"], confidence: "moderate",
        inputFingerprint: fingerprint, generatedAt,
      });
      if (item) proposals.push(item);
    }
  }


  if (!recoverySignal && proposals.length === 0 && !historySufficient && !nearRace(plan, today, 28)) {
    const completedTimeLongs = plan.weeks.flatMap((week) => week.workouts)
      .filter((workout) => {
        const workoutDay = strictDay(workout.date);
        const feedbackDay = workout.feedback ? localDay(workout.feedback.savedAt) : null;
        return workout.kind === "long" && workout.status === "completed" && workout.distanceKm === 0 &&
          Number.isInteger(workout.durationMinutes) && (workout.durationMinutes ?? 0) > 0 &&
          workoutDay !== null && workoutDay <= today && dayDiff(today, workoutDay) <= 42 &&
          feedbackDay !== null && feedbackDay <= today && Math.abs(dayDiff(feedbackDay, workoutDay)) <= 7 &&
          workout.feedback!.pain === "none" && workout.feedback!.rpe <= 6 &&
          (workout.feedback!.recovery === "fresh" || workout.feedback!.recovery === "normal");
      }).sort((a,b) => b.date.localeCompare(a.date));
    const distinctTimeWeeks = new Set(completedTimeLongs.map((item) => mondayOf(item.date)));
    const nextTimeLong = future.find((workout) => workout.kind === "long" && workout.distanceKm === 0 && (workout.durationMinutes ?? 0) > 0);
    if (completedTimeLongs.length >= 2 && distinctTimeWeeks.size >= 2 && nextTimeLong &&
        phasesAllowProgression(phaseAt(plan, nextTimeLong))) {
      const durationMinutes = nextTimeLong.durationMinutes ?? 0;
      const addMinutes = Math.min(5, Math.max(1, Math.round(durationMinutes * 0.1)));
      const item = proposal({
        plan, workout: nextTimeLong, action: "progress_long_run",
        after: { date: nextTimeLong.date, distanceKm: 0, durationMinutes: durationMinutes + addMinutes,
          runWalkIntervals: nextTimeLong.runWalkIntervals, effort: nextTimeLong.effort },
        reasonKey: "Two recent time-based long runs were completed with manageable feedback.",
        dataBasisKeys: ["Two completed time-based long runs in distinct weeks had recent feedback with RPE at most 6, normal/fresh recovery and no pain."],
        heuristicKeys: ["At most five minutes are added to an existing run-walk session; this is a product heuristic, not a universal safe progression."],
        evidenceClaimIds: ["long-run-context", "progressive-load-individual"], confidence: "limited",
        inputFingerprint: fingerprint, generatedAt,
      });
      if (item) proposals.push(item);
    }
  }

  if (!recoverySignal && proposals.length === 0 && historySufficient && analysis.calculatedPaceTrend.direction === "down" &&
      analysis.calculatedPaceTrend.quality === "trusted" && pace.status === "estimated") {
    // Engine 1.2.0 sessions carry their work zone; fartlek and progression runs are effort-guided and are skipped.
    // Older quality sessions keep the previous rule (specific phase: interval, otherwise tempo).
    const workZone = (workout: PlannedWorkout) => workout.session ? sessionWorkZone(workout.session)
      : phaseAt(plan, workout) === "specific" ? "interval" : "tempo";
    const target = future.find((workout) => workout.kind === "quality" && workZone(workout) !== null && !adaptedToEasy(workout));
    const zone = target ? pace.zones.find((entry) => entry.id === workZone(target)) : undefined;
    if (target && zone?.pace && !nearRace(plan, today, 21)) {
      const item = proposal({
        plan, workout: target, action: "refresh_pace",
        after: {
          date: target.date, distanceKm: round1(target.distanceKm), effort: target.effort,
          paceSecondsPerKm: { min: zone.pace.minSecondsPerKm, max: zone.pace.maxSecondsPerKm },
        },
        reasonKey: "Comparable confirmed running pace improved across the analysis window.",
        dataBasisKeys: ["The existing analysis found a trusted faster trend across comparable-distance runs; the pace remains a model estimate anchored to the dated benchmark."],
        heuristicKeys: ["Only the existing PEKI pace model is reused. It does not infer a measured threshold or VO₂max."],
        evidenceClaimIds: ["pace-no-prescription", "progressive-load-individual"], confidence: "limited",
        inputFingerprint: fingerprint, generatedAt,
      });
      if (item) proposals.push(item);
    }
  }

  if (proposals.length) return {
    ...empty("proposals", "Review the suggested changes; nothing has been applied.", "trusted"),
    proposals,
  };
  if (!historySufficient && !recoverySignal && proposals.length === 0) {
    return empty("insufficient_data", "Reliable and consistent training history is not sufficient.", analysis.trustedRunCount ? "context_only" : "unusable");
  }
  const stable = analysis.weeklyVolumeTrend.direction === "stable" &&
    analysis.calculatedPaceTrend.direction === "stable" && analysis.longRunTrend.direction === "stable";
  const reason = recoverySignal
    ? "A conservative recovery signal was found, but no eligible future session could be adjusted."
    : stable
      ? "Recent training development is broadly stable, so the saved plan remains unchanged."
      : "No supported plan change passed the evidence, phase and recovery checks.";
  return empty("no_change", reason, "trusted");
}


/** Prepare one server-recomputed proposal against an exact saved snapshot. */
export function preparePekiAppliedState(
  state: SavedPekiState,
  item: PekiAdaptationProposal,
  now = new Date().toISOString(),
): SavedPekiState | null {
  const plan = state.plan;
  if (plan.profile.automaticAdaptationEnabled !== true ||
      item.ruleVersion !== PEKI_ADAPTATION_RULE_VERSION ||
      item.basePlanFingerprint !== compactHash(JSON.stringify(plan)) ||
      plan.adjustments.some((entry) => entry.id === item.idempotencyKey)) return null;
  const today = localDay(now);
  if (!today || item.after.date <= today || item.before.date <= today) return null;
  if (plan.profile.eventDate && item.after.date >= plan.profile.eventDate) return null;
  let matches = 0;
  let deltaKm = 0;
  const weeks = plan.weeks.map((week) => {
    const workouts = week.workouts.map((workout) => {
      if (workout.id !== item.targetWorkoutId) return workout;
      matches += 1;
      if (workout.status !== "planned" || workout.date !== item.before.date ||
          workout.distanceKm !== item.before.distanceKm || workout.effort !== item.before.effort ||
          (workout.durationMinutes ?? undefined) !== item.before.durationMinutes ||
          (workout.runWalkIntervals ?? undefined) !== item.before.runWalkIntervals ||
          week.phase === "taper" || week.phase === "race") return workout;
      if (item.action === "progress_long_run" && (workout.kind !== "long" || (week.phase !== "base" && week.phase !== "build") ||
          (workout.session !== undefined && workout.session !== "long"))) return workout;
      if (item.action === "refresh_pace" && (workout.kind !== "quality" || (workout.session !== undefined && sessionWorkZone(workout.session) === null))) return workout;
      const distance = item.after.distanceKm;
      const duration = item.after.durationMinutes;
      if (!Number.isFinite(distance) || distance < 0 || distance > 100 ||
          (duration !== undefined && (!Number.isInteger(duration) || duration < 0 || duration > 600))) return workout;
      if (workout.distanceKm === 0 && distance !== 0) return workout;
      if (item.action === "rest_for_pain" && (distance !== 0 || (workout.durationMinutes !== undefined && duration !== 0))) return workout;
      if (item.action === "hold_for_pain" &&
          (distance > workout.distanceKm || (workout.distanceKm > 0 && distance < workout.distanceKm * 0.8) ||
           (workout.durationMinutes !== undefined &&
            ((duration ?? workout.durationMinutes) > workout.durationMinutes ||
             (workout.distanceKm === 0 && (duration ?? workout.durationMinutes) < workout.durationMinutes * 0.8))))) return workout;
      if (item.action === "reduce_effort" &&
          (distance > workout.distanceKm || (workout.distanceKm > 0 && distance < workout.distanceKm * 0.85) ||
           (workout.durationMinutes !== undefined &&
            ((duration ?? workout.durationMinutes) > workout.durationMinutes ||
             (workout.distanceKm === 0 && (duration ?? workout.durationMinutes) < workout.durationMinutes * 0.85))))) return workout;
      if (["account_for_sport", "redistribute_remaining", "refresh_pace"].includes(item.action) && distance !== workout.distanceKm) return workout;
      if (item.action === "progress_long_run" &&
          (distance <= workout.distanceKm || (workout.distanceKm > 0 && (distance / workout.distanceKm > 1.03 || distance - workout.distanceKm > 0.5)) ||
           (workout.distanceKm === 0 && (!duration || !workout.durationMinutes || duration <= workout.durationMinutes || duration - workout.durationMinutes > 5)))) return workout;
      deltaKm = distance - workout.distanceKm;
      return {
        ...workout,
        date: item.after.date,
        distanceKm: distance,
        effort: item.after.effort,
        ...(duration !== undefined ? { durationMinutes: duration } : {}),
        ...(item.after.paceSecondsPerKm ? { paceSecondsPerKm: item.after.paceSecondsPerKm } : {}),
      };
    });
    const plannedKm = Math.round((week.plannedKm + (workouts.some((w) => w.id === item.targetWorkoutId) ? deltaKm : 0)) * 10) / 10;
    return { ...week, workouts, plannedKm };
  });
  if (matches !== 1 || !weeks.some((week) => week.workouts.some((workout) =>
    workout.id === item.targetWorkoutId && workout.date === item.after.date &&
    workout.distanceKm === item.after.distanceKm && workout.effort === item.after.effort))) return null;
  const planNext: PekiPlan = {
    ...plan, weeks,
    adjustments: [...plan.adjustments, {
      id: item.idempotencyKey, createdAt: now, reason: item.reasonKey,
      change: JSON.stringify({ before: item.before, after: item.after, ruleVersion: item.ruleVersion }),
    }],
  };
  return { ...state, plan: planNext, history: state.history ?? [] };
}
