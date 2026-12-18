import { buildSession, type BuiltSession, type PekiIntensity, type PekiSessionType, type PekiWorkoutSegment } from "./pekiWorkoutLibrary.ts";
import { paceSecondsAtFraction, selectPerformanceAnchor } from "./pekiVdot.ts";

export const PEKI_ENGINE_VERSION = "1.2.0";
/** Existing product heuristic: a run more than 25 % longer than planned counts as "clearly longer". Not a scientific limit. */
export const PEKI_CLEARLY_LONGER_FACTOR = 1.25;

export type RaceDistance = 5 | 10 | 21.0975 | 42.195;
export type TrainingPhase = "base" | "build" | "specific" | "peak" | "taper" | "race";
export type WorkoutKind = "easy" | "quality" | "long" | "race";
export type RecoveryStatus = "fresh" | "normal" | "tired" | "very_tired";
export type PainStatus = "none" | "mild" | "affects_workout";
export type ExperienceLevel = "beginner" | "experienced" | "pro";
export type LegacyExperienceLevel = ExperienceLevel | "new" | "returning";
export type RunRecord = { id: string; date: string; distanceKm?: number; durationMinutes: number; type: string };
export type PekiPerformanceResult = { distanceKm: RaceDistance; timeMinutes: number; date: string; kind: "race_best" | "training_test"; source: "self_reported" };
export type PekiObservedTraining = {
  weeklyKm: number; longestKm: number; runCount: number; distinctWeeks: number; asOf: string; quality: "trusted";
  /** Engine 1.2.0: completed past calendar weeks (up to 12) with at least two trusted runs. Never counts future weeks. */
  consistentWeeks?: number;
};
export type PekiProfile = {
  eventName: string; eventDate: string; distanceKm: RaceDistance; goalTimeMinutes?: number;
  currentWeeklyKm: number; recentLongestKm: number; experience: LegacyExperienceLevel;
  trainingDays: number[]; footballDays: number[];
  recentConsistencyWeeks?: number; performanceDistanceKm?: number; performanceTimeMinutes?: number; performanceDate?: string;
  performanceResults?: PekiPerformanceResult[]; easyPaceSecondsPerKm?: number; easyPaceDate?: string;
  observedTraining?: PekiObservedTraining; otherSportLabel?: string;
  longRunDay?: number; otherSportDays?: number[]; recoveryBaseline?: RecoveryStatus; limitationNote?: string;
  /** User preference only; server-side auto-apply also requires its global default-off flag. */
  automaticAdaptationEnabled?: boolean;
};
export type PlannedWorkout = {
  id: string; date: string; week: number; kind: WorkoutKind; title: string; distanceKm: number; durationMinutes?: number; runWalkIntervals?: string; selfReportedEasyPaceSecondsPerKm?: number; paceSecondsPerKm?: { min: number; max: number };
  structure: string; effort: string; purpose: string; status: "planned" | "completed" | "missed";
  linkedActivityId?: string;
  feedback?: { rpe: number; recovery: RecoveryStatus; pain: PainStatus; note?: string; savedAt: string };
  /** Engine 1.2.0: detailed session type, its intensity class and its segments (sum = distanceKm). Older plans omit them. */
  session?: PekiSessionType; intensity?: PekiIntensity; segments?: PekiWorkoutSegment[];
};
export type TrainingWeek = { number: number; startsOn: string; endsOn: string; planStartsOn?: string; planEndsOn?: string; phase: TrainingPhase; plannedKm: number; objective: string; workouts: PlannedWorkout[] };
export type PekiPlan = {
  /** Immutable identity of this plan (new plans only; older plans are identified by createdAt). Never changed by edits or adaptations. */
  planId?: string;
  engineVersion: string; createdAt: string; profile: PekiProfile; racePaceSecondsPerKm?: number;
  weeks: TrainingWeek[]; warnings: string[];
  adjustments: Array<{ id: string; createdAt: string; reason: string; change: string }>;
  loadAssessment?: {
    recentBaselineKm: number; calculatedPeakKm: number; confidence: "limited" | "moderate" | "strong"; explanation: string;
    /** Engine 1.2.0: how the confidence was derived and which intensity level the plan uses. */
    confidenceBasis?: ConfidenceBasis; intensityLevel?: IntensityLevel;
  };
};
export type PlanInput = PekiProfile & { today?: string };
export type ConfidenceBasis = {
  source: "none" | "self_reported" | "observed" | "combined";
  selfReportedWeeks?: number; observedWeeks?: number; usedWeeks?: number;
  /** Reported and recorded weekly distance differ clearly; the more cautious week count is used. */
  conflict: boolean;
};
/** none: no intensity (cold start, pain note or very tired) · light: strides/progression only · moderate: no threshold, interval or race-pace work · full: complete library. */
export type IntensityLevel = "none" | "light" | "moderate" | "full";
const DAY_MS = 86_400_000;
const DISTANCES: RaceDistance[] = [5, 10, 21.0975, 42.195];
const round1 = (n: number) => Math.round(n * 10) / 10;
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const utcDate = (day: string) => new Date(day + "T00:00:00.000Z");
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
function assertFiniteRange(name: string, value: number, min: number, max: number) {
  if (!Number.isFinite(value) || value < min || value > max) throw new Error(name + " must be between " + min + " and " + max + ".");
}
export function normalizeExperience(value: LegacyExperienceLevel): ExperienceLevel {
  if (value === "new" || value === "returning" || value === "beginner") return "beginner";
  if (value === "experienced" || value === "pro") return value;
  throw new Error("Choose a running experience level.");
}
export function goalPaceSecondsPerKm(distanceKm: number, goalTimeMinutes?: number) {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0 || !Number.isFinite(goalTimeMinutes) || (goalTimeMinutes ?? 0) <= 0) return undefined;
  return Math.round((goalTimeMinutes! * 60) / distanceKm);
}
export function formatPace(seconds?: number) {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return undefined;
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0") + " min/km";
}
function phaseFor(index: number, count: number, taperWeeks: number): TrainingPhase {
  if (index === count - 1) return "race";
  if (index >= count - taperWeeks) return "taper";
  const share = index / Math.max(1, count - taperWeeks);
  if (share < 0.22) return "base";
  if (share < 0.58) return "build";
  if (share < 0.82) return "specific";
  return "peak";
}
const dateAfter = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);
const mondayStart = (date: Date) => dateAfter(date, -((date.getUTCDay() + 6) % 7));

/** Transparent, versioned planning heuristic. It deliberately uses reported load, consistency, availability, other sport and recovery. */
export function estimatePeakWeeklyKm(input: PlanInput, activeRunDays?: number) {
  const baseline = input.currentWeeklyKm > 0 ? input.currentWeeklyKm : input.recentLongestKm > 0 ? input.recentLongestKm : 0;
  const today = input.today ?? isoDay(new Date());
  const daysToEvent = Math.max(0, Math.floor((utcDate(input.eventDate).getTime() - utcDate(today).getTime()) / DAY_MS));
  const planWeeks = Math.floor(daysToEvent / 7) + 1;
  const taperWeeks = Math.min(3, Math.max(1, Math.ceil(planWeeks * 0.15)));
  const buildTime = clamp((planWeeks - taperWeeks - 1) / 12, 0.25, 1);
  const consistency = input.recentConsistencyWeeks === undefined ? 0.25 : clamp(input.recentConsistencyWeeks / 12, 0, 1);
  const experienceAdjustment = input.experience === "pro" ? 0.16 : input.experience === "experienced" ? 0.10 : 0.02;
  const frequencyAdjustment = clamp(((activeRunDays ?? input.trainingDays.length) - 2) * 0.05, 0, 0.12);
  const recoveryAdjustment = input.recoveryBaseline === "fresh" ? 0.08 : input.recoveryBaseline === "tired" ? -0.08 : input.recoveryBaseline === "very_tired" ? -0.18 : 0;
  const sportDays = new Set([...(input.footballDays ?? []), ...(input.otherSportDays ?? [])]).size;
  const additionalSportAdjustment = Math.min(0.18, sportDays * 0.05);
  const eventDemand = input.distanceKm === 42.195 ? 1 : input.distanceKm === 21.0975 ? 0.72 : input.distanceKm === 10 ? 0.42 : 0.28;
  const progressionFactor = clamp((0.25 + consistency * 0.5 + experienceAdjustment + frequencyAdjustment + recoveryAdjustment - additionalSportAdjustment) * eventDemand, 0.12, 0.95);
  // Engine 1.2.0: the relative increase is capped more tightly for a high baseline (product heuristic:
  // ×2.0 up to 30 km/week, falling linearly to ×1.35 from 69 km/week). It prevents disproportionate peaks.
  const maxRatio = clamp(2 - (baseline - 30) / 60, 1.35, 2);
  return {
    baselineKm: round1(baseline),
    peakKm: round1(Math.min(baseline * maxRatio, baseline + baseline * progressionFactor * buildTime)),
    consistency,
    buildTime,
    confidence: input.recentConsistencyWeeks === undefined || input.recentConsistencyWeeks < 6 ? "limited" as const : input.recentConsistencyWeeks < 12 ? "moderate" as const : "strong" as const,
  };
}
export function weekCalendar(week: TrainingWeek) {
  const weekStart = mondayStart(utcDate(week.startsOn));
  const planStart = utcDate(week.planStartsOn ?? week.startsOn);
  const planEnd = utcDate(week.planEndsOn ?? week.endsOn);
  return Array.from({ length: 7 }, (_, index) => {
    const date = isoDay(dateAfter(weekStart, index));
    const workouts = week.workouts.filter((workout) => workout.date === date);
    const boundary = date < isoDay(planStart) ? "before" : date > isoDay(planEnd) ? "after" : undefined;
    return { date, workouts, rest: workouts.length === 0, inPlan: boundary === undefined, boundary };
  });
}

/** Display-only normalization: regroup immutable workouts by actual ISO date. */
export function normalizePlanCalendar(sourceWeeks: TrainingWeek[]): TrainingWeek[] {
  if (!Array.isArray(sourceWeeks) || sourceWeeks.length === 0) return [];
  const validWeeks = sourceWeeks.filter((week) =>
    /^\d{4}-\d{2}-\d{2}$/.test(week.startsOn) &&
    /^\d{4}-\d{2}-\d{2}$/.test(week.endsOn) &&
    Number.isFinite(utcDate(week.startsOn).getTime()) &&
    Number.isFinite(utcDate(week.endsOn).getTime())
  );
  if (validWeeks.length === 0) return [];

  const byId = new Map<string, PlannedWorkout>();
  for (const week of validWeeks) for (const item of week.workouts ?? []) if (!byId.has(item.id)) byId.set(item.id, item);
  const workouts = [...byId.values()];
  const planStart = validWeeks.map((week) => week.planStartsOn ?? week.startsOn).sort()[0];
  const planEnd = validWeeks.map((week) => week.planEndsOn ?? week.endsOn).sort().at(-1)!;
  const rangeStart = [...validWeeks.map((week) => week.startsOn), ...workouts.map((item) => item.date)].sort()[0];
  const rangeEnd = [...validWeeks.map((week) => week.endsOn), ...workouts.map((item) => item.date)].sort().at(-1)!;
  const firstMonday = mondayStart(utcDate(rangeStart));
  const lastMonday = mondayStart(utcDate(rangeEnd));
  const result: TrainingWeek[] = [];

  for (let monday = firstMonday, number = 1; monday.getTime() <= lastMonday.getTime(); monday = dateAfter(monday, 7), number++) {
    const startsOn = isoDay(monday);
    const endsOn = isoDay(dateAfter(monday, 6));
    const visible = workouts.filter((item) => item.date >= startsOn && item.date <= endsOn);
    const source = validWeeks.map((week, index) => {
      const overlapStart = week.startsOn > startsOn ? week.startsOn : startsOn;
      const overlapEnd = week.endsOn < endsOn ? week.endsOn : endsOn;
      const overlapDays = overlapStart <= overlapEnd ? Math.floor((utcDate(overlapEnd).getTime() - utcDate(overlapStart).getTime()) / DAY_MS) + 1 : 0;
      const workoutCount = visible.filter((item) => week.workouts.some((candidate) => candidate.id === item.id)).length;
      return { week, index, overlapDays, workoutCount };
    }).sort((a, b) => b.workoutCount - a.workoutCount || b.overlapDays - a.overlapDays || a.index - b.index)[0].week;
    result.push({
      number, startsOn, endsOn, planStartsOn: planStart, planEndsOn: planEnd,
      phase: source.phase,
      plannedKm: round1(visible.reduce((sum, item) => sum + item.distanceKm, 0)),
      objective: source.objective, workouts: visible,
    });
  }
  return result;
}

export function selectCalendarWeek(weeks: TrainingWeek[], date: string, selectedNumber?: number | null): TrainingWeek | undefined {
  if (selectedNumber != null) {
    const selected = weeks.find((week) => week.number === selectedNumber);
    if (selected) return selected;
  }
  return weeks.find((week) => week.startsOn <= date && week.endsOn >= date)
    ?? weeks.find((week) => week.startsOn > date)
    ?? weeks.at(-1);
}

export function adjacentCalendarWeek(weeks: TrainingWeek[], selectedNumber: number, direction: -1 | 1): TrainingWeek | undefined {
  const index = weeks.findIndex((week) => week.number === selectedNumber);
  if (index < 0) return weeks[0];
  return weeks[Math.max(0, Math.min(weeks.length - 1, index + direction))];
}

/** Long-run ceilings per event distance (km and minutes). Product heuristics based on common coaching practice. */
const LONG_RUN_KM: Record<RaceDistance, number> = { 5: 14, 10: 18, 21.0975: 24, 42.195: 32 };
const LONG_RUN_MINUTES: Record<RaceDistance, number> = { 5: 100, 10: 120, 21.0975: 150, 42.195: 180 };
const RUN_WALK = "Alternate 1 minute of easy running with 2 minutes of walking. Repeat only while comfortable; walk or stop if needed.";
function runWalk(isLong: boolean): BuiltSession {
  return { session: isLong ? "long" : "easy", kind: isLong ? "long" : "easy", intensity: "easy", title: "Easy run-walk", effort: "Easy, conversational effort, RPE 2–3; no pace target.",
    purpose: isLong ? "Build endurance while keeping the effort relaxed; shorten it if recovery is poor." : "Build repeatable easy training and leave room to recover.",
    structure: RUN_WALK, distanceKm: 0 };
}
function sanitizeObserved(observed: PekiObservedTraining): PekiObservedTraining {
  const { consistentWeeks, ...rest } = observed;
  return Number.isInteger(consistentWeeks) && consistentWeeks! >= 0 && consistentWeeks! <= 12 ? { ...rest, consistentWeeks } : rest;
}
/** Dated self-reported references (results list plus the legacy single result), for the VDOT helpers. */
export function performanceReferences(profile: Pick<PekiProfile, "performanceResults" | "performanceDistanceKm" | "performanceTimeMinutes" | "performanceDate">) {
  const list: Array<{ distanceKm: number; timeMinutes: number; date: string }> = (profile.performanceResults ?? []).map((result) => ({ distanceKm: result.distanceKm as number, timeMinutes: result.timeMinutes, date: result.date }));
  if (profile.performanceDistanceKm && profile.performanceTimeMinutes && profile.performanceDate &&
      !list.some((item) => item.distanceKm === profile.performanceDistanceKm && item.date === profile.performanceDate)) {
    list.push({ distanceKm: profile.performanceDistanceKm, timeMinutes: profile.performanceTimeMinutes, date: profile.performanceDate });
  }
  return list;
}
/**
 * Training-history confidence from self-reported and recorded weeks. Recorded weeks are past calendar weeks
 * only; planned future weeks never count. A clear contradiction between reported and recorded weekly distance
 * is treated cautiously (the smaller week count is used).
 */
export function trainingConfidenceBasis(input: Pick<PekiProfile, "recentConsistencyWeeks" | "currentWeeklyKm">, observed?: PekiObservedTraining): ConfidenceBasis {
  const self = input.recentConsistencyWeeks;
  const observedWeeks = observed ? clamp(observed.consistentWeeks ?? Math.min(observed.distinctWeeks, Math.floor(observed.runCount / 2)), 0, 12) : undefined;
  const conflict = Boolean(observed && input.currentWeeklyKm > 0 &&
    Math.abs(observed.weeklyKm - input.currentWeeklyKm) / Math.max(observed.weeklyKm, input.currentWeeklyKm) > 0.4);
  if (self === undefined && observedWeeks === undefined) return { source: "none", conflict: false };
  if (observedWeeks === undefined) return { source: "self_reported", selfReportedWeeks: self, usedWeeks: self, conflict: false };
  if (self === undefined) return { source: "observed", observedWeeks, usedWeeks: conflict ? Math.min(observedWeeks, 5) : observedWeeks, conflict };
  return { source: "combined", selfReportedWeeks: self, observedWeeks, usedWeeks: conflict ? Math.min(self, observedWeeks) : Math.max(self, observedWeeks), conflict };
}
/** Demanding workouts (also in older plans without a session type): quality, long run and race. */
export const isHardWorkout = (workout: Pick<PlannedWorkout, "kind">) => workout.kind === "quality" || workout.kind === "long" || workout.kind === "race";
/** Pace zone of a planned workout; older plans fall back to their coarse kind. */
export { workoutPaceZone } from "./pekiWorkoutLibrary.ts";

type WeekSessions = { slots: PekiSessionType[]; strides: boolean; longWithTempo: boolean };
/** Phase-dependent stimuli per intensity level (coaching practice; see PEKI_ENGINE_1_2_0.md). */
function sessionsForWeek(a: { phase: TrainingPhase; inPhase: number; index: number; recoveryWeek: boolean; level: IntensityLevel; beginner: boolean;
  confidence: "limited" | "moderate" | "strong"; shortRace: boolean; race: RaceDistance; twoQuality: boolean }): WeekSessions {
  if (a.level === "none") return { slots: [], strides: false, longWithTempo: false };
  const alt = <T,>(items: T[]) => items[a.inPhase % items.length];
  const strides = !(a.beginner && a.index < 2);
  // The first plan week and every recovery week only use strides.
  if (a.recoveryWeek || a.index === 0) return { slots: [], strides, longWithTempo: false };
  if (a.phase === "taper") return { slots: a.level === "full" ? ["race_pace"] : [], strides: true, longWithTempo: false };
  if (a.level === "light") return { slots: a.phase !== "base" && a.inPhase % 2 === 0 ? ["progression"] : [], strides, longWithTempo: false };
  if (a.level === "moderate") {
    if (a.beginner) {
      if (a.phase === "base") return { slots: [], strides, longWithTempo: false };
      if (a.phase === "build") return { slots: ["fartlek"], strides, longWithTempo: false };
      return { slots: [a.confidence === "limited" ? alt<PekiSessionType>(["fartlek", "progression"]) : alt<PekiSessionType>(["progression", "tempo_run"])], strides, longWithTempo: false };
    }
    if (a.phase === "base") return { slots: a.index >= 1 ? ["fartlek"] : [], strides, longWithTempo: false };
    return { slots: [a.phase === "build" ? alt<PekiSessionType>(["fartlek", "progression"]) : alt<PekiSessionType>(["progression", "fartlek"])], strides, longWithTempo: false };
  }
  const first: PekiSessionType = a.phase === "base" ? (a.shortRace ? alt<PekiSessionType>(["fartlek", "tempo_run"]) : alt<PekiSessionType>(["tempo_run", "fartlek"]))
    : a.phase === "build" ? (a.shortRace ? alt<PekiSessionType>(["intervals", "threshold"]) : alt<PekiSessionType>(["threshold", "intervals"]))
    : a.phase === "specific" ? (a.shortRace ? alt<PekiSessionType>(["race_pace", "intervals"]) : alt<PekiSessionType>(["race_pace", "threshold"]))
    : "race_pace";
  const longWithTempo = !a.shortRace && (a.phase === "specific" || a.phase === "peak") && a.inPhase % 2 === 1;
  const second: PekiSessionType | undefined = a.twoQuality && !longWithTempo && a.phase !== "base"
    ? (a.phase === "build" ? "fartlek" : a.shortRace ? "threshold" : "progression") : undefined;
  return { slots: second ? [first, second] : [first], strides, longWithTempo };
}

/** Pure deterministic plan generator. Numeric cutoffs are product heuristics, not injury guarantees. */
export function generatePekiPlan(input: PlanInput): PekiPlan {
  if (!DISTANCES.includes(input.distanceKm)) throw new Error("Choose a supported race distance.");
  const today = input.today ?? isoDay(new Date());
  const todayDate = utcDate(today);
  const eventDate = utcDate(input.eventDate);
  if (!Number.isFinite(todayDate.getTime()) || !Number.isFinite(eventDate.getTime())) throw new Error("Enter valid calendar dates.");
  const daysToEvent = Math.floor((eventDate.getTime() - todayDate.getTime()) / DAY_MS);
  if (daysToEvent < 14) throw new Error("At least two weeks are needed to make a useful plan.");
  if (daysToEvent > 366) throw new Error("Plans are limited to one year.");
  assertFiniteRange("Current weekly distance", input.currentWeeklyKm, 0, 200);
  assertFiniteRange("Recent longest run", input.recentLongestKm, 0, 100);
  if (input.goalTimeMinutes !== undefined) assertFiniteRange("Goal time", input.goalTimeMinutes, 20, 1000);
  if (!input.eventName.trim() || input.eventName.length > 100) throw new Error("Enter an event name (up to 100 characters).");
  const experience = normalizeExperience(input.experience);
  const observed = input.observedTraining?.quality === "trusted" && input.observedTraining.runCount >= 4 && input.observedTraining.distinctWeeks >= 3 &&
    Number.isFinite(input.observedTraining.weeklyKm) && input.observedTraining.weeklyKm > 0 && input.observedTraining.weeklyKm <= 200 &&
    Number.isFinite(input.observedTraining.longestKm) && input.observedTraining.longestKm > 0 && input.observedTraining.longestKm <= 100 &&
    Number.isInteger(input.observedTraining.runCount) && input.observedTraining.runCount >= 4 && input.observedTraining.runCount <= 1000 &&
    Number.isInteger(input.observedTraining.distinctWeeks) && input.observedTraining.distinctWeeks >= 3 && input.observedTraining.distinctWeeks <= 42 &&
    Number.isFinite(Date.parse(input.observedTraining.asOf)) && Date.parse(input.observedTraining.asOf) <= todayDate.getTime() &&
    (todayDate.getTime() - Date.parse(input.observedTraining.asOf)) / DAY_MS <= 28
    ? sanitizeObserved(input.observedTraining) : undefined;
  const effectiveWeeklyKm = observed?.weeklyKm ?? input.currentWeeklyKm;
  const effectiveLongestKm = observed?.longestKm ?? input.recentLongestKm;
  const coldStart = effectiveWeeklyKm === 0 && effectiveLongestKm === 0;
  const validDays = (values: number[]) => Array.isArray(values) && values.every((day) => Number.isInteger(day) && day >= 0 && day <= 6);
  if (!validDays(input.trainingDays) || new Set(input.trainingDays).size !== input.trainingDays.length || input.trainingDays.length < 2 || input.trainingDays.length > 6) {
    throw new Error("Choose between two and six different training days.");
  }
  if (!validDays(input.footballDays ?? []) || !validDays(input.otherSportDays ?? [])) throw new Error("Choose valid additional-sport days.");
  if (input.longRunDay !== undefined && (!Number.isInteger(input.longRunDay) || input.longRunDay < 0 || input.longRunDay > 6)) throw new Error("Choose a valid preferred long-run day.");
  if (input.recentConsistencyWeeks !== undefined) assertFiniteRange("Consistent training weeks", input.recentConsistencyWeeks, 0, 52);
  if (input.performanceDistanceKm !== undefined) assertFiniteRange("Recent performance distance", input.performanceDistanceKm, 1, 100);
  if (input.performanceTimeMinutes !== undefined) assertFiniteRange("Recent performance time", input.performanceTimeMinutes, 3, 1000);
  if ((input.performanceDistanceKm === undefined) !== (input.performanceTimeMinutes === undefined)) throw new Error("Enter both recent performance distance and time, or leave both empty.");
  for (const result of input.performanceResults ?? []) {
    if (!DISTANCES.includes(result.distanceKm)) throw new Error("Choose a supported benchmark distance.");
    assertFiniteRange("Self-reported benchmark time", result.timeMinutes, 3, 1000);
    const resultDate = utcDate(result.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(result.date) || !Number.isFinite(resultDate.getTime()) || isoDay(resultDate) !== result.date || resultDate.getTime() > todayDate.getTime()) {
      throw new Error("Enter a valid past date for each self-reported benchmark.");
    }
    if (result.kind !== "race_best" && result.kind !== "training_test") throw new Error("Choose a valid benchmark type.");
    if (result.source !== "self_reported") throw new Error("Benchmark source must remain self-reported.");
  }
  if (input.easyPaceSecondsPerKm !== undefined) assertFiniteRange("Known easy pace", input.easyPaceSecondsPerKm, 180, 1200);
  if (input.easyPaceDate && (!/^\d{4}-\d{2}-\d{2}$/.test(input.easyPaceDate) || !Number.isFinite(utcDate(input.easyPaceDate).getTime()) || input.easyPaceDate > today)) throw new Error("Enter a valid past date for the known easy pace.");
  if (input.otherSportLabel && input.otherSportLabel.length > 80) throw new Error("Other sport label must be 80 characters or fewer.");
  const trainingDays = [...input.trainingDays].sort((a, b) => a - b);
  const footballDays = [...new Set(input.footballDays ?? [])];
  const otherSportDays = [...new Set(input.otherSportDays ?? [])];
  const hardSportDays = [...new Set([...footballDays, ...otherSportDays])];
  const easyPaceIsCurrent = !coldStart && Boolean(input.easyPaceSecondsPerKm && input.easyPaceDate &&
    (todayDate.getTime() - utcDate(input.easyPaceDate).getTime()) / DAY_MS <= 90);
  const activeDays = trainingDays.filter((day) => !hardSportDays.includes(day));
  if (activeDays.length < 2) throw new Error("Keep at least two training days clear of football or other hard sport.");
  if (input.longRunDay !== undefined && !activeDays.includes(input.longRunDay)) throw new Error("Choose a long-run day that is available for running.");
  const firstWeekStart = mondayStart(todayDate);
  const count = Math.floor((eventDate.getTime() - firstWeekStart.getTime()) / DAY_MS / 7) + 1;
  const baseKm = coldStart ? 0 : effectiveWeeklyKm > 0 ? effectiveWeeklyKm : Math.max(1, effectiveLongestKm);
  const warnings: string[] = [];
  if (coldStart) {
    warnings.push("No reliable current running base was supplied. Training history is limited. This plan uses short, time-based run-walk sessions and no numerical pace zones.");
  }
  else if (effectiveWeeklyKm < 3 || effectiveLongestKm < 3) warnings.push("Training history is limited. The opening weeks are intentionally conservative; review the plan before following it.");
  if (effectiveLongestKm > 0 && effectiveWeeklyKm > 0 && effectiveLongestKm > effectiveWeeklyKm * 0.75) warnings.push("Your longest recent run is high relative to reported weekly distance. Check both inputs; PEKI does not treat this comparison as a safety verdict.");
  if (input.distanceKm >= 21 && daysToEvent < 84) warnings.push("Preparation time is short for this event distance. PEKI cannot make up for missing preparation; consider a more conservative goal or a later event.");
  if (input.distanceKm === 42.195 && baseKm < 25) warnings.push("Reported running volume is low for the event distance. This is a planning caution, not an outcome prediction or medical assessment.");
  if (input.goalTimeMinutes) warnings.push("Goal pace is arithmetic only. It is not treated as current fitness: race-pace sessions use your current model estimate unless your goal is slower, and no finish-time outcome is guaranteed.");
  if (hardSportDays.length) warnings.push("Football and other demanding sports count as additional workload, not running distance. Keep recovery around them.");
  const basis = trainingConfidenceBasis(input, observed);
  if (basis.source === "none") warnings.push("Recent week-to-week consistency is unknown. The peak-load estimate uses a cautious default until you provide that history.");
  const references = performanceReferences(input);
  if (!references.length && !input.performanceDistanceKm) warnings.push("No recent performance result was supplied. Sessions use effort cues; PEKI does not invent training paces.");
  else {
    const recentAnchor = selectPerformanceAnchor(references, today, { maxAgeDays: 60 });
    if (!recentAnchor) warnings.push("Your race or test results are undated, older than 60 days or outside the supported range. Sessions use effort cues until a newer result is entered.");
    else if (recentAnchor.conflicting) warnings.push("Your recent race or test results point to different fitness levels. PEKI uses the more conservative one for pace guidance.");
  }
  if (input.performanceResults?.length) warnings.push("Race best times and training tests are self-reported and have not been independently verified.");
  if (input.easyPaceSecondsPerKm && (!input.easyPaceDate || (todayDate.getTime() - utcDate(input.easyPaceDate).getTime()) / DAY_MS > 180)) warnings.push("The self-reported easy pace is undated or old and remains context only; it is not used as a pace prescription.");
  if (input.limitationNote?.trim()) warnings.push("You entered a training limitation. Keep the plan flexible and seek qualified advice for persistent or worsening pain; PEKI does not diagnose.");
  // Engine 1.2.0: a reported limitation (pain/complaint) or very tired recovery switches the whole plan to a
  // protective mode: no intensity (not even strides), volume held below the recent level, no long-run growth.
  const protective = !coldStart && (Boolean(input.limitationNote?.trim()) || input.recoveryBaseline === "very_tired");
  const estimated = coldStart
    ? { baselineKm: 0, peakKm: 0, confidence: "limited" as const }
    : estimatePeakWeeklyKm({ ...input, currentWeeklyKm: effectiveWeeklyKm, recentLongestKm: effectiveLongestKm, experience, recentConsistencyWeeks: basis.usedWeeks }, activeDays.length);
  const load = protective ? { ...estimated, peakKm: estimated.baselineKm } : estimated;
  const intensityLevel: IntensityLevel = coldStart || protective ? "none"
    : input.recoveryBaseline === "tired" ? "light"
    : experience === "beginner" || load.confidence === "limited" || baseKm < 15 ? "moderate"
    : "full";
  if (protective) warnings.push("Protective plan: you reported a limitation or very tired recovery. Intensity is paused, volume stays below your recent level and long runs do not grow. Seek qualified advice for persistent, worsening or movement-changing pain; update the plan once you are symptom-free.");
  else if (input.recoveryBaseline === "tired") warnings.push("Recovery is reported as often tired. Faster work is limited to strides and occasional progression runs until recovery improves; update the plan when it does.");
  if (basis.conflict) warnings.push("Your reported weekly distance and your recorded runs differ clearly. PEKI uses the more cautious training-history estimate for confidence.");

  const weeks: TrainingWeek[] = [];
  const taperWeeks = Math.min(3, Math.max(1, Math.ceil(count * 0.15)));
  const peakIndex = Math.max(0, count - taperWeeks - 1);
  const idx = (day: number) => (day + 6) % 7;
  const gap = (a: number, b: number) => { const d = Math.abs(idx(a) - idx(b)); return Math.min(d, 7 - d); };
  const minGap = (day: number, others: number[]) => others.length ? Math.min(...others.map((other) => gap(day, other))) : 7;
  // Run days: use available days sensibly (more days for higher volume) without filling every day.
  const desiredRuns = coldStart ? 3 : experience === "beginner" ? (load.peakKm >= 25 ? 4 : 3)
    : load.peakKm < 20 ? 3 : load.peakKm < 35 ? 4 : load.peakKm < 55 ? 5 : 6;
  const runCount = Math.min(activeDays.length, Math.max(Math.min(3, activeDays.length), desiredRuns));
  const longDay = input.longRunDay ?? [...activeDays].sort((a, b) => {
    const score = (day: number) => (day === 0 || day === 6 ? 2 : 0) + (minGap(day, hardSportDays) >= 2 ? 3 : 0) + idx(day) * 0.01;
    return score(b) - score(a);
  })[0];
  const chosen = [longDay];
  while (chosen.length < runCount) {
    const next = activeDays.filter((day) => !chosen.includes(day)).sort((a, b) =>
      minGap(b, chosen) - minGap(a, chosen) || minGap(b, hardSportDays) - minGap(a, hardSportDays) || idx(a) - idx(b))[0];
    if (next === undefined) break;
    chosen.push(next);
  }
  const scheduledDays = [...chosen].sort((a, b) => idx(a) - idx(b));
  // Demanding days (long run, quality, other sport) never follow each other, also across week boundaries:
  // the weekly pattern repeats, so a circular gap of at least two days covers Sunday → Monday as well.
  const qualityCandidates = scheduledDays.filter((day) => day !== longDay && gap(day, longDay) >= 2 && minGap(day, hardSportDays) >= 2)
    .sort((a, b) => Math.min(gap(b, longDay), minGap(b, hardSportDays)) - Math.min(gap(a, longDay), minGap(a, hardSportDays)) || idx(a) - idx(b));
  // Best single day, and the best pair of days that are also two days apart (for weeks with two quality sessions).
  const qualityPair = qualityCandidates.flatMap((a, i) => qualityCandidates.slice(i + 1).filter((b) => gap(a, b) >= 2).map((b) => [a, b]))
    .sort((x, y) => Math.min(gap(y[0], y[1]), ...y.map((day) => gap(day, longDay))) - Math.min(gap(x[0], x[1]), ...x.map((day) => gap(day, longDay))))[0];
  const qualityDays = qualityCandidates.slice(0, 1);
  if (intensityLevel !== "none" && qualityDays.length === 0) warnings.push("Your available days leave no easy day between demanding sessions, so PEKI keeps the other runs easy. More spread-out run days allow a quality session.");
  if (!coldStart && minGap(longDay, hardSportDays) < 2) warnings.push("Your long run is next to a football or other sport day. Keep that sport session light or choose a different long-run day.");
  const twoQuality = intensityLevel === "full" && (experience === "pro" || load.confidence === "strong") && scheduledDays.length >= 5 && hardSportDays.length === 0 && Boolean(qualityPair);
  const recoveryAfter = (day: number) => gap(day, longDay) === 1 && idx(day) === (idx(longDay) + 1) % 7 ||
    hardSportDays.some((sport) => idx(day) === (idx(sport) + 1) % 7);
  /** Strides go on the easy day farthest from the long run that is not used for quality in that week. */
  const stridesDayFor = (used: number[]) => scheduledDays.filter((day) => day !== longDay && !used.includes(day) && !recoveryAfter(day))
    .sort((a, b) => gap(b, longDay) - gap(a, longDay) || idx(a) - idx(b))[0];

  // Long run: distance- and duration-related ceilings (product heuristics, see PEKI_ENGINE_1_2_0.md).
  const anchorForDuration = selectPerformanceAnchor(performanceReferences(input), today, { maxAgeDays: 365 });
  const modelLongPace = anchorForDuration ? paceSecondsAtFraction(anchorForDuration.anchor.vdot, 0.665) : null;
  const longPaceSeconds = modelLongPace ?? (experience === "beginner" ? 450 : experience === "pro" ? 340 : 400);
  // Easy-run ceiling by duration (beginner 60, experienced 75, pro 90 minutes) and relative to the long-run cap
  // (product heuristic): available days limit the weekly volume instead of producing overly long easy runs.
  const easyMinutesCap = experience === "beginner" ? 60 : experience === "pro" ? 90 : 75;
  let volumeLimitedByDays = false;
  const durationCapMinutes = (LONG_RUN_MINUTES[input.distanceKm] ?? 150) * (experience === "beginner" ? 0.85 : 1);
  const longCapKm = round1(Math.min(LONG_RUN_KM[input.distanceKm] * (experience === "beginner" ? 0.85 : 1), durationCapMinutes * 60 / longPaceSeconds));
  const easyCapKm = round1(Math.min(longCapKm * 0.7, easyMinutesCap * 60 / longPaceSeconds));
  const longShare = (input.distanceKm === 42.195 ? 0.5 : input.distanceKm === 21.0975 ? 0.45 : 0.4) + (scheduledDays.length <= 3 ? 0.03 : 0);
  // A reported recent longest run is context, not a minimum: it may lift the target up to 55 % (half/marathon) or 50 % of the week.
  const contextShare = input.distanceKm >= 21 ? 0.55 : 0.5;
  let previousPlannedLongKm = effectiveLongestKm > 0 ? effectiveLongestKm : undefined;
  let lastLongKm: number | undefined;
  let previousLoadKm: number | undefined;
  let highestLoadKm = 0;
  // Actually planned volume of the latest and the largest full loading week; it can stay below the target when
  // the available days limit easy runs, and recovery and taper weeks are derived from it so they never exceed it.
  let lastActualLoadKm: number | undefined;
  let highestActualLoadKm = 0;
  let highestLongKm = 0;
  const occurrences = new Map<PekiSessionType, number>();
  const phaseWeek = new Map<TrainingPhase, number>();
  const taperFactors = taperWeeks === 3 ? [0.78, 0.62, 0.5] : taperWeeks === 2 ? [0.68, 0.5] : [0.5];
  const shortRace = input.distanceKm <= 10;
  for (let index = 0; index < count; index++) {
    const starts = dateAfter(firstWeekStart, index * 7);
    const ends = dateAfter(starts, 6);
    const phase = phaseFor(index, count, taperWeeks);
    const inPhase = phaseWeek.get(phase) ?? 0;
    phaseWeek.set(phase, inPhase + 1);
    const recoveryWeek = index > 0 && (index + 1) % 4 === 0 && phase !== "taper" && phase !== "race";
    const progression = clamp(index / Math.max(1, peakIndex), 0, 1);
    let targetKm = load.baselineKm + (load.peakKm - load.baselineKm) * progression;
    if (protective) targetKm = load.baselineKm * (index < 2 ? 0.85 : 0.9);
    // Week-to-week growth of loading weeks is capped at +10 % or +2 km, whichever is larger (product heuristic).
    if (previousLoadKm !== undefined && phase !== "taper" && phase !== "race") targetKm = Math.min(targetKm, Math.max(previousLoadKm * 1.1, previousLoadKm + 2));
    // A recovery week does not move the growth reference, so the following week grows from the last loading week.
    if (phase !== "taper" && phase !== "race" && !recoveryWeek) { previousLoadKm = targetKm; highestLoadKm = Math.max(highestLoadKm, targetKm); }
    if (recoveryWeek) targetKm = Math.min(targetKm, lastActualLoadKm ?? targetKm) * 0.84;
    if (phase === "taper") {
      const position = index - (count - taperWeeks);
      targetKm = Math.min(highestLoadKm, highestActualLoadKm || highestLoadKm) * taperFactors[clamp(position, 0, taperFactors.length - 1)];
    }
    const isRaceWeek = phase === "race";
    const workouts: PlannedWorkout[] = [];
    const push = (date: Date, built: BuiltSession, extra: Partial<PlannedWorkout> = {}) => {
      workouts.push({
        id: "w" + (index + 1) + "-" + isoDay(date) + "-" + built.kind, date: isoDay(date), week: index + 1, kind: built.kind, title: built.title,
        distanceKm: coldStart ? 0 : built.distanceKm, structure: built.structure, effort: built.effort, purpose: built.purpose, status: "planned",
        session: built.session, intensity: built.intensity, ...(built.segments ? { segments: built.segments } : {}),
        selfReportedEasyPaceSecondsPerKm: easyPaceIsCurrent && (built.kind === "easy" || built.kind === "long") ? input.easyPaceSecondsPerKm : undefined,
        ...(coldStart ? { durationMinutes: Math.min(built.kind === "long" ? 30 : 22, (built.kind === "long" ? 20 : 15) + Math.floor(index / 2) * 2), runWalkIntervals: RUN_WALK } : {}),
        ...extra,
      });
    };
    const dateOf = (day: number) => dateAfter(starts, (day - starts.getUTCDay() + 7) % 7);
    const inRange = (date: Date) => date.getTime() >= todayDate.getTime() && date.getTime() <= eventDate.getTime();
    if (isRaceWeek) {
      workouts.push({ id: "w" + (index + 1) + "-" + input.eventDate + "-race", date: input.eventDate, week: index + 1, kind: "race",
        title: input.eventName + " · Race day", distanceKm: input.distanceKm,
        structure: "Follow the event's own safety, pacing and fueling guidance. Start controlled; no result is guaranteed.",
        effort: "User-paced event effort; the plan does not prescribe goal pace as current fitness.",
        purpose: "Event day. The race distance is included in this week's total.", status: "planned" });
      // Race week: at most two short easy runs before the event; strides only two or more days before it.
      const before = scheduledDays.map(dateOf).filter((date) => inRange(date) && date.getTime() < eventDate.getTime())
        .sort((a, b) => b.getTime() - a.getTime()).slice(0, 2);
      const raceWeekKm = coldStart ? 0 : round1(Math.max(3, Math.min(6, highestLoadKm * 0.12)));
      for (const date of before.sort((a, b) => a.getTime() - b.getTime())) {
        const daysBefore = Math.round((eventDate.getTime() - date.getTime()) / DAY_MS);
        const strides = intensityLevel !== "none" && daysBefore >= 2 && !workouts.some((item) => item.session === "strides");
        const km = daysBefore <= 1 ? round1(Math.max(3, raceWeekKm * 0.6)) : raceWeekKm;
        if (coldStart) push(date, runWalk(false)); else push(date, buildSession(strides ? "strides" : "easy", { race: input.distanceKm, experience, step: 0, maxKm: km, distanceKm: km })!);
      }
    } else {
      // Quality slots by phase and intensity level (see sessionsForWeek).
      const weekPlan = coldStart ? { slots: [] as PekiSessionType[], strides: false, longWithTempo: false }
        : sessionsForWeek({ phase, inPhase, index, recoveryWeek, level: intensityLevel, beginner: experience === "beginner", confidence: load.confidence, shortRace, race: input.distanceKm, twoQuality });
      const weekQualityDays = weekPlan.slots.length >= 2 && qualityPair ? qualityPair : qualityDays;
      const slots = weekPlan.slots.slice(0, weekQualityDays.length);
      // Long run for this week.
      const weekLongTarget = Math.min(longCapKm, Math.max(targetKm * longShare, Math.min(effectiveLongestKm, targetKm * contextShare)),
        protective ? Math.min(targetKm * 0.4, effectiveLongestKm || Number.POSITIVE_INFINITY) : Number.POSITIVE_INFINITY);
      let longKm = coldStart ? 0 : round1(weekLongTarget);
      if (longKm > 0 && previousPlannedLongKm !== undefined) {
        const ceiling = protective ? Math.min(previousPlannedLongKm, (lastLongKm ?? previousPlannedLongKm) * 1.1)
          : phase === "taper" ? highestLongKm * [0.8, 0.6, 0.45][clamp(index - (count - taperWeeks), 0, 2)]
          : recoveryWeek ? previousPlannedLongKm * 0.92
          // Growth is limited to 10 % of both the last progressing long run and last week's long run, so the week
          // after a recovery week returns to about the pre-recovery level instead of jumping (product heuristic).
          : Math.min(previousPlannedLongKm, lastLongKm ?? previousPlannedLongKm) * 1.1;
        longKm = round1(Math.min(longKm, ceiling));
      }
      if (phase !== "taper") highestLongKm = Math.max(highestLongKm, longKm);
      if (longKm > 0 && !recoveryWeek) previousPlannedLongKm = longKm;
      if (longKm > 0) lastLongKm = longKm;
      // Share of the week a quality session may take, warm-up and cool-down included (product heuristic);
      // in the taper the share rises because the week shrinks while a short sharpening session stays.
      const qualityBudget = targetKm * (phase === "taper" ? 0.3 : scheduledDays.length >= 5 ? 0.22 : scheduledDays.length === 4 ? 0.26 : 0.3);
      const builtQuality = new Map<number, BuiltSession>();
      for (const [position, day] of weekQualityDays.entries()) {
        const type = slots[position];
        if (!type) break;
        const step = phase === "taper" ? 0 : occurrences.get(type) ?? 0;
        const built = buildSession(type, { race: input.distanceKm, experience, step, maxKm: qualityBudget, distanceKm: Math.min(qualityBudget, targetKm / scheduledDays.length + 2) })
          ?? buildSession("fartlek", { race: input.distanceKm, experience, step: 0, maxKm: qualityBudget });
        if (!built) continue;
        if (phase !== "taper") occurrences.set(built.session, (occurrences.get(built.session) ?? 0) + 1);
        builtQuality.set(day, built);
      }
      const longBuilt = coldStart ? runWalk(true)
        : weekPlan.longWithTempo && !recoveryWeek ? (buildSession("long_with_tempo", { race: input.distanceKm, experience, step: occurrences.get("long_with_tempo") ?? 0, maxKm: longKm, distanceKm: longKm }) ?? buildSession("long", { race: input.distanceKm, experience, step: 0, maxKm: longKm, distanceKm: longKm })!)
        : buildSession("long", { race: input.distanceKm, experience, step: 0, maxKm: longKm, distanceKm: longKm })!;
      if (longBuilt.session === "long_with_tempo") occurrences.set("long_with_tempo", (occurrences.get("long_with_tempo") ?? 0) + 1);
      const weight = (day: number) => recoveryAfter(day) ? 0.75 : 1;
      const qualityKm = [...builtQuality.values()].reduce((sum, item) => sum + item.distanceKm, 0);
      const easyPool = Math.max(0, targetKm - longKm - qualityKm);
      const minimumEasy = experience === "beginner" ? 2.5 : 3.5;
      // Available days are not all filled: when the remaining volume is too small for a sensible easy run,
      // the least useful easy day (recovery day first, strides day last) stays a rest day this week.
      const stridesDay = stridesDayFor([...builtQuality.keys()]);
      const easyDays = scheduledDays.filter((day) => day !== longDay && !builtQuality.has(day))
        .sort((a, b) => Number(b === stridesDay) - Number(a === stridesDay) || weight(b) - weight(a) || idx(a) - idx(b));
      while (!coldStart && easyDays.length > 1 && easyPool / easyDays.reduce((sum, day) => sum + weight(day), 0) < minimumEasy) easyDays.pop();
      const totalWeight = easyDays.reduce((sum, day) => sum + weight(day), 0) || 1;
      for (const day of scheduledDays) {
        const date = dateOf(day);
        if (!inRange(date)) continue;
        if (day === longDay) { push(date, longBuilt); continue; }
        const quality = builtQuality.get(day);
        if (quality) { push(date, quality); continue; }
        if (coldStart) { push(date, runWalk(false)); continue; }
        if (!easyDays.includes(day)) continue;
        const share = easyPool * weight(day) / totalWeight;
        // An easy run never becomes a second long run: volume that does not fit the available days is left out.
        if (share > easyCapKm + 0.05) volumeLimitedByDays = true;
        const km = round1(Math.max(minimumEasy, Math.min(share, easyCapKm)));
        const type: PekiSessionType = recoveryAfter(day) ? "recovery" : weekPlan.strides && day === stridesDay ? "strides" : "easy";
        push(date, buildSession(type, { race: input.distanceKm, experience, step: 0, maxKm: km, distanceKm: km })!);
      }
    }
    workouts.sort((a, b) => a.date.localeCompare(b.date));
    const actualPlanKm = round1(workouts.reduce((sum, workout) => sum + workout.distanceKm, 0));
    const fullWeek = index > 0 || starts.getTime() >= todayDate.getTime();
    if (fullWeek && !recoveryWeek && phase !== "taper" && phase !== "race" && !coldStart) {
      lastActualLoadKm = actualPlanKm;
      highestActualLoadKm = Math.max(highestActualLoadKm, actualPlanKm);
      // Growth of the next week is measured from what was actually planned (it can be below the target).
      if (previousLoadKm !== undefined) previousLoadKm = Math.min(previousLoadKm, Math.max(actualPlanKm, highestActualLoadKm));
    }
    const objective = isRaceWeek ? "Race week. Keep the remaining schedule light and follow the event's guidance."
      : protective ? "Protective week. Keep every run easy and pain-free; seek advice if symptoms persist."
      : recoveryWeek ? "Recovery week. Absorb training and do not add missed sessions."
      : phase === "taper" ? "Taper. Reduce volume while keeping familiar easy movement; do not cram missed training."
      : phase === "base" ? "Foundation. Establish repeatable easy running and recovery."
      : phase === "peak" ? "Peak preparation. Hold the load that your recent training supports; no extra sessions are required."
      : phase === "specific" ? "Event-specific preparation. Practise sustainable effort without forcing target pace."
      : "Development. Build from the reported routine and review recovery each week.";
    weeks.push({ number: index + 1, startsOn: isoDay(starts), endsOn: isoDay(ends), planStartsOn: index === 0 ? today : isoDay(starts), planEndsOn: index === count - 1 ? input.eventDate : isoDay(ends), phase, plannedKm: actualPlanKm, objective, workouts });
  }
  if (volumeLimitedByDays) warnings.push("Your available run days limit the weekly distance. PEKI keeps easy runs at a sensible length instead of packing the volume into fewer, longer runs; more run days would allow more volume.");
  // Final safety pass over the whole calendar (week boundaries included): hard sessions never fall on
  // consecutive days, and no long run or quality session sits too close to the event. Affected sessions
  // become short easy runs; nothing is moved, so the user's day choice stays intact (coaching practice).
  if (!coldStart) {
    const dayNumber = (iso: string) => Math.round(Date.parse(iso + "T00:00:00Z") / 86400000);
    const raceDay = dayNumber(input.eventDate);
    const race = input.distanceKm;
    const qualityBuffer = race <= 10 ? 3 : race <= 21.1 ? 4 : 5;
    const longBuffer = race <= 5 ? 4 : race <= 10 ? 5 : race <= 21.1 ? 6 : 9;
    const easyCap = race <= 10 ? 6 : 8;
    const soften = (week: TrainingWeek, position: number) => {
      const workout = week.workouts[position];
      const km = round1(Math.min(workout.distanceKm, easyCap));
      const built = buildSession("easy", { race, experience, step: 0, maxKm: km, distanceKm: km })!;
      week.workouts[position] = { ...workout, id: workout.id.replace(/-(quality|long)$/, "-easy"), kind: built.kind, title: built.title, distanceKm: built.distanceKm,
        structure: built.structure, effort: built.effort, purpose: built.purpose, session: built.session, intensity: built.intensity, segments: undefined };
      delete week.workouts[position].segments;
    };
    for (const week of weeks) week.workouts.forEach((workout, position) => {
      const before = raceDay - dayNumber(workout.date);
      if ((workout.kind === "quality" && before < qualityBuffer) || (workout.kind === "long" && before < longBuffer)) soften(week, position);
    });
    let previousHard: { week: TrainingWeek; position: number; day: number } | undefined;
    for (const week of weeks) week.workouts.forEach((workout, position) => {
      if (!isHardWorkout(workout)) return;
      const day = dayNumber(workout.date);
      if (previousHard && day - previousHard.day <= 1) {
        // Keep the long run or race; the quality session of the pair becomes easy.
        if (workout.kind === "quality") { soften(week, position); return; }
        const earlier = previousHard.week.workouts[previousHard.position];
        if (earlier.kind === "quality") soften(previousHard.week, previousHard.position);
      }
      previousHard = { week, position, day };
    });
    for (const week of weeks) week.plannedKm = round1(week.workouts.reduce((sum, workout) => sum + workout.distanceKm, 0));
  }
  if (weeks.reduce((sum, week) => sum + week.workouts.length, 0) < 2) throw new Error("The selected schedule leaves too few future workouts. Choose different training days or a later event.");
  const selectedBenchmark = [...(input.performanceResults ?? [])].sort((a, b) => b.date.localeCompare(a.date))[0];
  const performanceDistanceKm = selectedBenchmark?.distanceKm ?? input.performanceDistanceKm;
  const performanceTimeMinutes = selectedBenchmark?.timeMinutes ?? input.performanceTimeMinutes;
  const performanceDate = selectedBenchmark?.date ?? input.performanceDate;
  const profile: PekiProfile = {
    eventName: input.eventName, eventDate: input.eventDate, distanceKm: input.distanceKm, goalTimeMinutes: input.goalTimeMinutes,
    currentWeeklyKm: input.currentWeeklyKm, recentLongestKm: input.recentLongestKm, experience, trainingDays, footballDays,
    recentConsistencyWeeks: input.recentConsistencyWeeks, performanceDistanceKm, performanceTimeMinutes,
    performanceDate, performanceResults: input.performanceResults, easyPaceSecondsPerKm: input.easyPaceSecondsPerKm, easyPaceDate: input.easyPaceDate,
    observedTraining: observed, otherSportLabel: input.otherSportLabel, longRunDay: input.longRunDay, otherSportDays, recoveryBaseline: input.recoveryBaseline, limitationNote: input.limitationNote,
  };
  const performancePace = performanceDistanceKm && performanceTimeMinutes ? performanceTimeMinutes / performanceDistanceKm : undefined;
  const consistencyLabel = basis.source === "none" ? "unknown consistency"
    : basis.source === "self_reported" ? basis.selfReportedWeeks + " consistent weeks self-reported"
    : (observed ? observed.runCount + " trusted runs across " + observed.distinctWeeks + " weeks" : "") +
      (basis.source === "combined" ? " and " + basis.selfReportedWeeks + " weeks self-reported" : "") +
      " (" + basis.usedWeeks + " consistent weeks used" + (basis.conflict ? ", cautious because reported and recorded distance differ" : "") + ")";
  return {
    planId: crypto.randomUUID(), engineVersion: PEKI_ENGINE_VERSION, createdAt: new Date().toISOString(), profile,
    racePaceSecondsPerKm: goalPaceSecondsPerKm(input.distanceKm, input.goalTimeMinutes), weeks, warnings, adjustments: [],
    loadAssessment: {
      recentBaselineKm: load.baselineKm, calculatedPeakKm: coldStart ? 0 : round1(Math.max(0, ...weeks.filter((week) => week.phase !== "race").map((week) => week.plannedKm))), confidence: load.confidence,
      confidenceBasis: basis, intensityLevel,
      explanation: coldStart ? "No distance baseline is known. Weekly volume is not invented; use the short time-based run-walk sessions and adjust by comfort." :
        "Peak volume is estimated from " + load.baselineKm + " km/week baseline, " + consistencyLabel + ", " + scheduledDays.length + " available run days, " + hardSportDays.length + " hard-sport day(s), recovery context and preparation time. " +
        (performancePace ? "A " + input.performanceDistanceKm + " km result at " + formatPace(Math.round(performancePace * 60)) + " is recorded as demonstrated pace, not an automatic training-zone prescription." : "No recent performance benchmark is available, so workouts use effort cues. This is a versioned coaching heuristic, not a validated safety limit."),
    },
  };
}

export function coachAfterWorkout(args: { planned: PlannedWorkout; activity?: RunRecord; missed?: boolean; rpe?: number; recovery?: RecoveryStatus; pain?: PainStatus }): { message: string; action: "keep_plan" | "reduce_upcoming" | "stop_and_review"; reductionPercent?: number } {
  if (args.pain === "affects_workout") return { message: "Du hast Schmerzen angegeben, die das Training beeinflussen. Pausiere die automatische Steigerung und lasse anhaltende oder zunehmende Beschwerden fachlich beurteilen. PEKI stellt keine Diagnose.", action: "stop_and_review" };
  if (args.recovery === "very_tired" || (args.rpe !== undefined && args.rpe >= 9)) return { message: "Die Einheit war außergewöhnlich belastend. Nimm dir Erholung; die nächste intensive Einheit sollte vorerst durch einen lockeren Lauf oder Ruhetag ersetzt werden.", action: "reduce_upcoming", reductionPercent: 20 };
  if (args.missed) return { message: "Ein verpasster Lauf wird nicht nachgeholt oder auf den nächsten Tag gestapelt. Der übrige Plan bleibt vorerst unverändert.", action: "keep_plan" };
  if (args.activity && args.planned.distanceKm > 0 && args.activity.distanceKm && args.activity.distanceKm > args.planned.distanceKm * PEKI_CLEARLY_LONGER_FACTOR) return { message: "Der Lauf war deutlich länger als geplant. Halte den nächsten Lauf locker und erhöhe den Umfang nicht auf Basis dieser einzelnen Einheit.", action: "reduce_upcoming", reductionPercent: 15 };
  if (args.planned.kind === "easy" && args.activity && args.rpe !== undefined && args.rpe <= 5) return { message: "Gut erledigt. Auch wenn der Lauf schneller war, bleibt der lockere Zweck wichtig; PEKI ändert Trainingsbereiche nicht nach einer einzelnen Einheit.", action: "keep_plan" };
  return { message: "Einheit erfasst. PEKI hält den Plan stabil, bis mehrere aussagekräftige Einheiten und Erholungsrückmeldungen eine Anpassung rechtfertigen.", action: "keep_plan" };
}
export function weeklySummary(week: TrainingWeek, allWorkouts: PlannedWorkout[] = week.workouts) {
  const workouts = allWorkouts.filter((item) => item.date >= week.startsOn && item.date <= week.endsOn);
  const plannedKm = round1(workouts.reduce((sum, item) => sum + item.distanceKm, 0));
  const completedKm = round1(workouts.filter((item) => item.status === "completed").reduce((sum, item) => sum + item.distanceKm, 0));
  const plannedMinutes = workouts.reduce((sum, item) => sum + (item.durationMinutes ?? 0), 0);
  const completedMinutes = workouts.filter((item) => item.status === "completed").reduce((sum, item) => sum + (item.durationMinutes ?? 0), 0);
  return { plannedSessions: workouts.length, completedSessions: workouts.filter((item) => item.status === "completed").length, plannedKm, completedKm, plannedMinutes, completedMinutes, recoveryMessage: completedKm < plannedKm ? "Kein Nachholen nötig — Erholung ist Teil des Plans." : "Plan wie vorgesehen fortsetzen." };
}
export function raceReadiness(plan: PekiPlan, recentRuns: RunRecord[], today = new Date()) {
  const since = today.getTime() - 42 * DAY_MS;
  const usable = recentRuns.filter((run) => run.type.toLowerCase() === "running" && Number.isFinite(run.durationMinutes) && new Date(run.date).getTime() >= since);
  if (usable.length < 3) return { category: "Noch nicht genug Daten", detail: "PEKI braucht mehrere aktuelle Läufe, bevor es deine Vorbereitung einordnet." };
  const currentWeek = plan.weeks.find((week) => week.startsOn <= isoDay(today) && week.endsOn >= isoDay(today));
  if (currentWeek?.phase === "race") return { category: "Renntag", detail: "Heute ist das Event. Folge den Hinweisen des Veranstalters und bewerte das Ergebnis anschließend in deinem Kontext." };
  if (currentWeek?.phase === "taper") return { category: "Taper", detail: "Die Vorbereitung geht in die Entlastung. Keine ausgefallenen Einheiten nachholen." };
  if (currentWeek?.phase === "specific") return { category: "Event-spezifische Vorbereitung", detail: "Die geplanten längeren und kontrollierten Einheiten bereiten dich schrittweise auf das Event vor." };
  if (currentWeek?.phase === "peak") return { category: "Spitzenphase", detail: "Halte dich an den berechneten Umfang und deine Erholung; zusätzliche Belastung ist nicht erforderlich." };
  return { category: "Grundlage aufbauen", detail: "Konstanz und Erholung haben Vorrang. Eine Zielzeit lässt sich aus den vorliegenden Daten nicht sicher vorhersagen." };
}
