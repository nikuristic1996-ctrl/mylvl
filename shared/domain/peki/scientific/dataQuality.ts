import type { PekiPlan } from "../pekiEngine.ts";
import { H } from "./config.ts";
import { dayDiff } from "./observation.ts";

/**
 * Phase 9.5d.8b.2a: data quality of a scientific plan, derived only from what the plan already stores. Pure,
 * language-neutral, no thresholds of its own and no influence on planning.
 *
 * RC-08 – training history: the four W28 blocks are split into observed weeks, weeks without recorded runs inside the
 * recorded history, weeks before the first recorded run (missing history) and weeks of a confirmed break. The
 * self-reported experience and consistency are listed separately and are never counted as observed weeks.
 *
 * D20 – goal time and current performance: the goal time is a wish for the race and never a fitness value. Current
 * performance is shown only from stored references (source, date, age); no pace is derived from the goal time here.
 * The goal assessment ("realistic / ambitious / unrealistic") stays locked until SW-30 and SW-31 are approved.
 */
export type HistoryWeekState = "observed" | "no_recorded_runs" | "before_records" | "confirmed_break";
export type HistoryWeek = { index: number; from: string; to: string; runs: number; minutes: number; state: HistoryWeekState };
export type TrainingHistory = {
  windowWeeks: number;
  observedWeeks: number;
  /** Observed weeks with at least the existing consistency-hint run count per week (H.consistencyHint). */
  consistentObservedWeeks: number;
  weeksWithoutRecordedRuns: number;
  weeksBeforeRecords: number;
  confirmedBreakWeeks: number;
  weeks: HistoryWeek[];
  basisSource: "observed" | "self_reported" | "combined" | "none";
  selfReported: { experience?: string; consistencyWeeks?: number; weeklyKm?: number; longestKm?: number };
};

export function trainingHistory(plan: PekiPlan): TrainingHistory | null {
  const basis = plan.scientific?.basis;
  if (!basis) return null;
  const blocks = [...basis.blocks].sort((a, b) => a.index - b.index);
  const oldestObserved = blocks.reduce((max, b) => b.runs > 0 ? Math.max(max, b.index) : max, -1);
  const weeks: HistoryWeek[] = blocks.map((b) => ({
    index: b.index, from: b.from, to: b.to, runs: b.runs, minutes: b.minutes,
    state: b.runs > 0 ? "observed" : b.coverage === "confirmedBreak" ? "confirmed_break" : b.index > oldestObserved ? "before_records" : "no_recorded_runs",
  }));
  const count = (state: HistoryWeekState) => weeks.filter((w) => w.state === state).length;
  const p = plan.profile;
  return {
    windowWeeks: weeks.length,
    observedWeeks: count("observed"),
    consistentObservedWeeks: weeks.filter((w) => w.runs >= H.consistencyHint.value.runsPerBlock).length,
    weeksWithoutRecordedRuns: count("no_recorded_runs"),
    weeksBeforeRecords: count("before_records"),
    confirmedBreakWeeks: count("confirmed_break"),
    weeks,
    basisSource: basis.source,
    selfReported: {
      ...(p.experience ? { experience: p.experience } : {}),
      ...(p.recentConsistencyWeeks !== undefined ? { consistencyWeeks: p.recentConsistencyWeeks } : {}),
      ...(p.currentWeeklyKm > 0 ? { weeklyKm: p.currentWeeklyKm } : {}),
      ...(p.recentLongestKm > 0 ? { longestKm: p.recentLongestKm } : {}),
    },
  };
}

export type PerformanceReference = { distanceKm: number; timeMinutes: number; date: string; ageDays: number; kind: "race_best" | "training_test" | "unspecified";
  source: "self_reported"; sameDistance: boolean; usedForRacePace: boolean };
export type PerformanceStatus = {
  goal: { distanceKm: number; goalTimeMinutes?: number };
  /** All stored references, newest first; `usedForRacePace` marks the one the engine used (same distance, existing age limit). */
  references: PerformanceReference[];
  racePaceFromReference: boolean;
  /** D20 A: locked until the expert approvals exist; never computed from the goal time. */
  goalAssessment: { status: "locked"; approvals: ["SW-30", "SW-31"] };
};

export function performanceStatus(plan: PekiPlan): PerformanceStatus | null {
  const sci = plan.scientific;
  if (!sci) return null;
  const p = plan.profile;
  const used = sci.pace.raceReference;
  const raw = [
    ...(p.performanceResults ?? []).map((r) => ({ distanceKm: r.distanceKm as number, timeMinutes: r.timeMinutes, date: r.date, kind: r.kind })),
    ...(p.performanceDistanceKm && p.performanceTimeMinutes && p.performanceDate
      ? [{ distanceKm: p.performanceDistanceKm, timeMinutes: p.performanceTimeMinutes, date: p.performanceDate, kind: "unspecified" as const }] : []),
  ].filter((r) => Number.isFinite(r.timeMinutes) && r.timeMinutes > 0 && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date <= sci.today);
  const references = raw.map((r) => ({
    distanceKm: r.distanceKm, timeMinutes: r.timeMinutes, date: r.date, ageDays: dayDiff(r.date, sci.today), kind: r.kind, source: "self_reported" as const,
    sameDistance: Math.abs(r.distanceKm - p.distanceKm) < 0.01,
    usedForRacePace: Boolean(used && Math.abs(used.distanceKm - r.distanceKm) < 0.01 && used.timeMinutes === r.timeMinutes && used.date === r.date),
  })).sort((a, b) => a.ageDays - b.ageDays);
  return {
    goal: { distanceKm: p.distanceKm, ...(p.goalTimeMinutes ? { goalTimeMinutes: p.goalTimeMinutes } : {}) },
    references, racePaceFromReference: Boolean(used && sci.pace.racePaceBand),
    goalAssessment: { status: "locked", approvals: ["SW-30", "SW-31"] },
  };
}
