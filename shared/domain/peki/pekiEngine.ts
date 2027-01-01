/**
 * Legacy engine version. 1.3.0 (Running Only, E-RO3): other sports are no planning factor any more (no run-day
 * exclusion, no progression deduction, no sport validation or warning). 1.2.0 is skipped on purpose: that number
 * belongs to the superseded, never deployed engine draft of Phase 9.5d.2 (docs/PEKI_ENGINE_1_2_0.md). Plans keep the
 * version they were created with; a stored 1.1.0 plan is never re-labelled.
 */
export const PEKI_ENGINE_VERSION = "1.3.0";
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
  /** Optional (additive): completed past calendar weeks (up to 12) with at least two trusted runs. Never counts future weeks. */
  consistentWeeks?: number;
};
export type PekiProfile = {
  eventName: string; eventDate: string; distanceKm: RaceDistance; goalTimeMinutes?: number;
  currentWeeklyKm: number; recentLongestKm: number; experience: LegacyExperienceLevel;
  trainingDays: number[];
  /**
   * Historical (Running Only, E-K1): football training days of plans created before 1.3.0 / cp-ro-1. Kept readable
   * for stored plans; no planning factor and no longer written for new plans. Same for `footballMatchDays`,
   * `otherSportDays` and `otherSportLabel`.
   */
  footballDays?: number[];
  recentConsistencyWeeks?: number; performanceDistanceKm?: number; performanceTimeMinutes?: number; performanceDate?: string;
  performanceResults?: PekiPerformanceResult[]; easyPaceSecondsPerKm?: number; easyPaceDate?: string;
  observedTraining?: PekiObservedTraining; otherSportLabel?: string;
  /** Optional own report for runners without recorded history (development plan): years of regular running and longest race so far. */
  trainingYears?: number; raceExperience?: "none" | "short" | "hm" | "marathon";
  longRunDay?: number; otherSportDays?: number[]; recoveryBaseline?: RecoveryStatus; limitationNote?: string;
  /** User preference only; server-side auto-apply also requires its global default-off flag. */
  automaticAdaptationEnabled?: boolean;
  /** Optional structured readiness check-in (S5 AD-07/AD-08). Free text is never diagnosed. */
  readiness?: PekiReadiness;
  /** Historical (Running Only): football match days of older plans; readable, no planning factor. */
  footballMatchDays?: number[];
};
export type PekiReadiness = {
  reportedAt: string; recovery?: RecoveryStatus;
  /** Structured flags only. warningSigns → stopEmergency, medicalStop → stopMedical, complaints → hold. */
  warningSigns?: boolean; medicalStop?: boolean; complaints?: "none" | "mild" | "affects_running";
  /** Acute illness: mild (no fever, otherwise well) → easy only; systemic (fever or feeling clearly ill) → hold. */
  illness?: "none" | "mild" | "systemic";
  /** Open health interruptions from the database (health.ts). Server-side only: never accepted from a request, never stored. */
  guard?: { stop?: "warning_signs" | "medical_advice"; hold?: "illness" | "pain"; returnPhase?: true };
  /** User confirmed a planned break (illness, travel): differs from missing data (AD-13). */
  confirmedBreakSince?: string;
};
export type PlannedWorkout = {
  id: string; date: string; week: number; kind: WorkoutKind; title: string; distanceKm: number; durationMinutes?: number; runWalkIntervals?: string; selfReportedEasyPaceSecondsPerKm?: number; paceSecondsPerKm?: { min: number; max: number };
  structure: string; effort: string; purpose: string; status: "planned" | "completed" | "missed";
  linkedActivityId?: string;
  feedback?: { rpe: number; recovery: RecoveryStatus; pain: PainStatus; note?: string; savedAt: string;
    /** Development plan (stage 4) only, optional: what was really run in a quality session. */
    quality?: { done: "planned" | "different" | "none"; reps?: number; each?: number; pace?: "slower" | "planned" | "faster" } };
  /** Scientific engine 2.x only: template id (W01–W24/W21-X), planned seconds, status and reason codes. */
  scientific?: PlannedWorkoutScience;
};
export type PlannedWorkoutScience = {
  templateId: string; templateVersion: string; variant: string; durationSeconds: number;
  /** The chosen parameters are stored, not a reference to a mutable template (S4 §3.1). */
  segments: import("./scientific/types.ts").SciSegment[];
  /** Optional orientation band (s/km) for the matching segments only; never derived from the goal time. */
  paceBand?: { min: number; max: number; source: "race_reference" | "observed_easy" | "performance_reference" | "development"; zone: string };
  /** Demanding main work in seconds (quality budget, S4 §5.3). */
  qualityWorkSeconds: number; load: "low" | "moderate" | "demanding" | "high";
  status: "active" | "provisional" | "reviewRequired"; reasonCodes: string[];
  /** Distance band (km) only when a recent easy pace basis exists; otherwise undefined – never summed as 0. */
  distanceBandKm?: { min: number; max: number };
  rpe: { min: number; max: number; scale: string };
};
export type TrainingWeek = { number: number; startsOn: string; endsOn: string; planStartsOn?: string; planEndsOn?: string; phase: TrainingPhase; plannedKm: number; objective: string; workouts: PlannedWorkout[];
  /** Scientific engine 2.x only: time-based week summary (distance may be unknown and is then not summed). */
  scientific?: { plannedMinutes: number; qualityMinutes: number; longShare?: number; deload: boolean; provisional: boolean; reasonCodes: string[] };
};
export type PekiPlan = {
  /** Immutable identity of this plan (new plans only; older plans are identified by createdAt). Never changed by edits or adaptations. */
  planId?: string;
  engineVersion: string; createdAt: string; profile: PekiProfile; racePaceSecondsPerKm?: number;
  weeks: TrainingWeek[]; warnings: string[];
  adjustments: Array<{ id: string; createdAt: string; reason: string; change: string }>;
  loadAssessment?: { recentBaselineKm: number; calculatedPeakKm: number; confidence: "limited" | "moderate" | "strong"; explanation: string };
  /** Scientific engine 2.x only (absent on legacy plans). */
  scientific?: import("./scientific/types.ts").PlanScience;
};
export type PlanInput = PekiProfile & { today?: string };
/** Demanding workouts (also in older plans without a session type): quality, long run and race. */
export const isHardWorkout = (workout: Pick<PlannedWorkout, "kind">) => workout.kind === "quality" || workout.kind === "long" || workout.kind === "race";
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

/** Transparent, versioned planning heuristic. It deliberately uses reported load, consistency, availability and recovery. */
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
  const eventDemand = input.distanceKm === 42.195 ? 1 : input.distanceKm === 21.0975 ? 0.72 : input.distanceKm === 10 ? 0.42 : 0.28;
  const progressionFactor = clamp((0.25 + consistency * 0.5 + experienceAdjustment + frequencyAdjustment + recoveryAdjustment) * eventDemand, 0.12, 0.95);
  return {
    baselineKm: round1(baseline),
    peakKm: round1(baseline + baseline * progressionFactor * buildTime),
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
    ? input.observedTraining : undefined;
  const effectiveWeeklyKm = observed?.weeklyKm ?? input.currentWeeklyKm;
  const effectiveLongestKm = observed?.longestKm ?? input.recentLongestKm;
  const coldStart = effectiveWeeklyKm === 0 && effectiveLongestKm === 0;
  const validDays = (values: number[]) => Array.isArray(values) && values.every((day) => Number.isInteger(day) && day >= 0 && day <= 6);
  if (!validDays(input.trainingDays) || new Set(input.trainingDays).size !== input.trainingDays.length || input.trainingDays.length < 2 || input.trainingDays.length > 6) {
    throw new Error("Choose between two and six different training days.");
  }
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
  const trainingDays = [...input.trainingDays].sort((a, b) => a - b);
  const easyPaceIsCurrent = !coldStart && Boolean(input.easyPaceSecondsPerKm && input.easyPaceDate &&
    (todayDate.getTime() - utcDate(input.easyPaceDate).getTime()) / DAY_MS <= 90);
  // Running Only (1.3.0): every chosen training day is available for running. Historical multisport fields of the
  // input (footballDays, footballMatchDays, otherSportDays, otherSportLabel) are ignored. The stored profile keeps the
  // two lists the engine always wrote, but empty (RO-S1), so profiles without other sports stay byte-identical.
  const activeDays = trainingDays;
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
  if (input.goalTimeMinutes) warnings.push("Goal pace is arithmetic only. It is not used as current fitness or prescribed training pace, and no finish-time outcome is guaranteed.");
  if (input.recentConsistencyWeeks === undefined) warnings.push("Recent week-to-week consistency is unknown. The peak-load estimate uses a cautious default until you provide that history.");
  if (!input.performanceDistanceKm) warnings.push("No recent performance result was supplied. Sessions use effort cues; PEKI does not invent training paces.");
  if (input.performanceResults?.length) warnings.push("Race best times and training tests are self-reported and have not been independently verified.");
  if (input.easyPaceSecondsPerKm && (!input.easyPaceDate || (todayDate.getTime() - utcDate(input.easyPaceDate).getTime()) / DAY_MS > 180)) warnings.push("The self-reported easy pace is undated or old and remains context only; it is not used as a pace prescription.");
  if (input.limitationNote?.trim()) warnings.push("You entered a training limitation. Keep the plan flexible and seek qualified advice for persistent or worsening pain; PEKI does not diagnose.");
  const load = coldStart
    ? { baselineKm: 0, peakKm: 0, confidence: "limited" as const }
    : estimatePeakWeeklyKm({ ...input, currentWeeklyKm: effectiveWeeklyKm, recentLongestKm: effectiveLongestKm, experience }, activeDays.length);
  const weeks: TrainingWeek[] = [];
  const taperWeeks = Math.min(3, Math.max(1, Math.ceil(count * 0.15)));
  const peakIndex = Math.max(0, count - taperWeeks - 1);
  // A reported recent longest run is a context ceiling, not proof of safety.
  // The progression cap below is a product heuristic; it is not an injury-prevention rule.
  let previousPlannedLongKm = effectiveLongestKm > 0 ? effectiveLongestKm : undefined;
  const dayPreference = input.longRunDay;
  const order = [...activeDays].sort((a, b) => {
    if (dayPreference !== undefined && a === dayPreference) return 1;
    if (dayPreference !== undefined && b === dayPreference) return -1;
    return a - b;
  });
  const runCount = Math.min(order.length, coldStart ? Math.min(3, order.length) : baseKm >= 12 ? 4 : 3);
  const chosen = order.slice(0, runCount);
  if (dayPreference !== undefined && !chosen.includes(dayPreference)) chosen[chosen.length - 1] = dayPreference;
  const scheduledDays = [...new Set(chosen)].sort((a, b) => a - b);
  const canQuality = !coldStart && scheduledDays.length >= 3 && experience !== "beginner" && baseKm >= 15 && count >= 8 && load.confidence !== "limited";
  const taperFactors = taperWeeks === 3 ? [0.78, 0.62, 0.5] : taperWeeks === 2 ? [0.68, 0.5] : [0.5];
  for (let index = 0; index < count; index++) {
    const starts = dateAfter(firstWeekStart, index * 7);
    const ends = dateAfter(starts, 6);
    const phase = phaseFor(index, count, taperWeeks);
    const recoveryWeek = index > 0 && (index + 1) % 4 === 0 && phase !== "taper" && phase !== "race";
    const progression = clamp(index / Math.max(1, peakIndex), 0, 1);
    let targetKm = load.baselineKm + (load.peakKm - load.baselineKm) * progression;
    if (recoveryWeek) targetKm *= 0.84;
    if (phase === "taper") {
      const position = index - (count - taperWeeks);
      targetKm = load.peakKm * taperFactors[clamp(position, 0, taperFactors.length - 1)];
    }
    const isRaceWeek = phase === "race";
    const workouts: PlannedWorkout[] = [];
    if (isRaceWeek) {
      workouts.push({ id: "w" + (index + 1) + "-" + input.eventDate + "-race", date: input.eventDate, week: index + 1, kind: "race",
        title: input.eventName + " · Race day", distanceKm: input.distanceKm,
        structure: "Follow the event's own safety, pacing and fueling guidance. Start controlled; no result is guaranteed.",
        effort: "User-paced event effort; the plan does not prescribe goal pace as current fitness.",
        purpose: "Event day. The race distance is included in this week's total.", status: "planned" });
    } else {
      const orderedDays = [...scheduledDays].sort((a, b) => Number(a === dayPreference) - Number(b === dayPreference));
      const longDay = dayPreference ?? orderedDays[orderedDays.length - 1];
      const qualityDay = canQuality ? orderedDays.find((day) => day !== longDay) : undefined;
      const longShare = experience === "beginner" ? 0.34 : experience === "pro" ? 0.42 : 0.38;
      const plannedLongTarget = round1(Math.min(targetKm * 0.52, Math.max(targetKm * longShare,
        Math.min(effectiveLongestKm || targetKm * longShare, targetKm * 0.52))));
      let longKm = coldStart ? 0 : plannedLongTarget;
      if (longKm > 0) {
        const mayProgressLongRun = phase !== "taper" && !recoveryWeek;
        if (previousPlannedLongKm !== undefined) {
          const progressionCeiling = mayProgressLongRun ? previousPlannedLongKm * 1.1 : previousPlannedLongKm;
          longKm = round1(Math.min(longKm, progressionCeiling));
        }
        previousPlannedLongKm = longKm;
      }
      const qualityKm = qualityDay === undefined ? 0 : round1(targetKm * 0.2);
      const easyDays = orderedDays.filter((day) => day !== longDay && day !== qualityDay);
      const easyKm = round1(Math.max(2, (targetKm - longKm - qualityKm) / Math.max(1, easyDays.length)));
      for (const day of orderedDays) {
        const offset = (day - starts.getUTCDay() + 7) % 7;
        const date = dateAfter(starts, offset);
        if (date.getTime() < todayDate.getTime() || date.getTime() > eventDate.getTime()) continue;
        const isLong = day === longDay, isQuality = day === qualityDay;
        const kind: WorkoutKind = isLong ? "long" : isQuality ? "quality" : "easy";
        const distanceKm = coldStart ? 0 : isLong ? longKm : isQuality ? qualityKm : easyKm;
        const durationMinutes = coldStart ? Math.min(isLong ? 30 : 22, (isLong ? 20 : 15) + Math.floor(index / 2) * 2) : undefined;
        const runWalkIntervals = coldStart ? "Alternate 1 minute of easy running with 2 minutes of walking. Repeat only while comfortable; walk or stop if needed." : undefined;
        const title = coldStart ? (isLong ? "Easy run-walk" : "Easy run-walk") : kind === "long" ? "Long easy run" : kind === "quality" ? "Controlled quality session" : "Easy run";
        const effort = kind === "quality" ? "Controlled, RPE 6–7; finish with control" : "Easy, conversational effort, RPE 3–4";
        const purpose = kind === "long" ? "Build endurance while keeping the effort relaxed; shorten it if recovery is poor." : kind === "quality" ? "Practice controlled sustained effort; this is not an all-out test." : "Build repeatable easy training and leave room to recover.";
        const structure = coldStart ? runWalkIntervals! : kind === "quality" ? "10–15 min easy warm-up · 3 × 5 min controlled effort with 3 min easy recovery · 10 min cool-down. Keep the whole session comfortable." : kind === "long" ? "Continuous relaxed running. Fuel and hydrate appropriately for your duration; slow down or shorten if effort rises unusually." : "Continuous relaxed running. Use the talk test; pace targets are omitted unless current fitness data supports them.";
        workouts.push({ id: "w" + (index + 1) + "-" + isoDay(date) + "-" + kind, date: isoDay(date), week: index + 1, kind, title, distanceKm, durationMinutes, runWalkIntervals,
          selfReportedEasyPaceSecondsPerKm: easyPaceIsCurrent && (kind === "easy" || kind === "long") ? input.easyPaceSecondsPerKm : undefined,
          structure, effort: coldStart ? "Easy conversational effort; no pace target." : effort, purpose, status: "planned" });
      }
    }
    const actualPlanKm = round1(workouts.reduce((sum, workout) => sum + workout.distanceKm, 0));
    const objective = isRaceWeek ? "Race week. Keep the remaining schedule light and follow the event's guidance."
      : recoveryWeek ? "Recovery week. Absorb training and do not add missed sessions."
      : phase === "taper" ? "Taper. Reduce volume while keeping familiar easy movement; do not cram missed training."
      : phase === "base" ? "Foundation. Establish repeatable easy running and recovery."
      : phase === "peak" ? "Peak preparation. Hold the load that your recent training supports; no extra sessions are required."
      : phase === "specific" ? "Event-specific preparation. Practise sustainable effort without forcing target pace."
      : "Development. Build from the reported routine and review recovery each week.";
    weeks.push({ number: index + 1, startsOn: isoDay(starts), endsOn: isoDay(ends), planStartsOn: index === 0 ? today : isoDay(starts), planEndsOn: index === count - 1 ? input.eventDate : isoDay(ends), phase, plannedKm: actualPlanKm, objective, workouts });
  }
  if (weeks.reduce((sum, week) => sum + week.workouts.length, 0) < 2) throw new Error("The selected schedule leaves too few future workouts. Choose different training days or a later event.");
  const selectedBenchmark = [...(input.performanceResults ?? [])].sort((a, b) => b.date.localeCompare(a.date))[0];
  const performanceDistanceKm = selectedBenchmark?.distanceKm ?? input.performanceDistanceKm;
  const performanceTimeMinutes = selectedBenchmark?.timeMinutes ?? input.performanceTimeMinutes;
  const performanceDate = selectedBenchmark?.date ?? input.performanceDate;
  const profile: PekiProfile = {
    eventName: input.eventName, eventDate: input.eventDate, distanceKm: input.distanceKm, goalTimeMinutes: input.goalTimeMinutes,
    currentWeeklyKm: input.currentWeeklyKm, recentLongestKm: input.recentLongestKm, experience, trainingDays, footballDays: [],
    recentConsistencyWeeks: input.recentConsistencyWeeks, performanceDistanceKm, performanceTimeMinutes,
    performanceDate, performanceResults: input.performanceResults, easyPaceSecondsPerKm: input.easyPaceSecondsPerKm, easyPaceDate: input.easyPaceDate,
    observedTraining: observed, longRunDay: input.longRunDay, otherSportDays: [], recoveryBaseline: input.recoveryBaseline, limitationNote: input.limitationNote,
  };
  const performancePace = performanceDistanceKm && performanceTimeMinutes ? performanceTimeMinutes / performanceDistanceKm : undefined;
  const consistencyLabel = observed ? observed.runCount + " trusted runs across " + observed.distinctWeeks + " weeks" : input.recentConsistencyWeeks === undefined ? "unknown" : input.recentConsistencyWeeks + " weeks self-reported";
  return {
    planId: crypto.randomUUID(), engineVersion: PEKI_ENGINE_VERSION, createdAt: new Date().toISOString(), profile,
    racePaceSecondsPerKm: goalPaceSecondsPerKm(input.distanceKm, input.goalTimeMinutes), weeks, warnings, adjustments: [],
    loadAssessment: {
      recentBaselineKm: load.baselineKm, calculatedPeakKm: load.peakKm, confidence: load.confidence,
      explanation: coldStart ? "No distance baseline is known. Weekly volume is not invented; use the short time-based run-walk sessions and adjust by comfort." :
        "Peak volume is estimated from " + load.baselineKm + " km/week baseline, " + consistencyLabel + ", " + scheduledDays.length + " available run days, recovery context and preparation time. " +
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
