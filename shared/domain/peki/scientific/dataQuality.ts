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

export type PerformanceReferenceKind = "race_best" | "training_test" | "unspecified";
export type PerformanceReference = {
  /** Stable, unique identity of the performance: canonical distance, date and time (also used as React key). */
  id: string;
  distanceKm: number; timeMinutes: number; date: string; ageDays: number; kind: PerformanceReferenceKind;
  source: "self_reported"; sameDistance: boolean; usedForRacePace: boolean;
  /** Where the stored entries came from (after merging identical performances). */
  origin: "performance_results" | "legacy_fields" | "both";
};
export type PerformanceStatus = {
  goal: { distanceKm: number; goalTimeMinutes?: number };
  /** All stored references, deduplicated, newest first; `usedForRacePace` marks the one the engine used (same distance, existing age limit). */
  references: PerformanceReference[];
  racePaceFromReference: boolean;
  /** D20 A: locked until the expert approvals exist; never computed from the goal time. */
  goalAssessment: { status: "locked"; approvals: ["SW-30", "SW-31"] };
};

/** The supported race distances; distance identity follows the engine (same distance = within 0.01 km, see assessPace). */
const RACE_DISTANCES = [5, 10, 21.0975, 42.195] as const;
const SAME_DISTANCE_KM = 0.01;
export const sameDistance = (a: number, b: number) => Math.abs(a - b) < SAME_DISTANCE_KM;
const canonicalDistance = (km: number) => RACE_DISTANCES.find((d) => sameDistance(d, km)) ?? km;
/** Identity of one actual performance: canonical distance, calendar date and exact time (as the engine compares them). */
export const performanceIdentity = (r: { distanceKm: number; timeMinutes: number; date: string }) => `${canonicalDistance(r.distanceKm)}|${r.date}|${r.timeMinutes}`;
const KIND_RANK: Record<PerformanceReferenceKind, number> = { race_best: 0, training_test: 0, unspecified: 1 };

/**
 * 9.5d.8b.2a (Codex P2): the plan stores the modern list `performanceResults` and, for older clients, the same latest
 * result again in the legacy scalar fields. Identical performances (same canonical distance, date and time) are shown
 * once. The modern entry is preferred over the legacy fields (it carries the kind); between modern entries a specific
 * kind beats "unspecified", otherwise the first stored entry is kept. Different times or dates stay separate.
 * Display only: assessPace and the planner are not affected.
 */
export function storedPerformanceReferences(profile: PekiPlan["profile"], today: string): Omit<PerformanceReference, "ageDays" | "sameDistance" | "usedForRacePace">[] {
  const raw = [
    ...(profile.performanceResults ?? []).map((r) => ({ distanceKm: r.distanceKm as number, timeMinutes: r.timeMinutes, date: r.date, kind: (r.kind ?? "unspecified") as PerformanceReferenceKind, legacy: false })),
    ...(profile.performanceDistanceKm && profile.performanceTimeMinutes && profile.performanceDate
      ? [{ distanceKm: profile.performanceDistanceKm, timeMinutes: profile.performanceTimeMinutes, date: profile.performanceDate, kind: "unspecified" as PerformanceReferenceKind, legacy: true }] : []),
  ].filter((r) => Number.isFinite(r.distanceKm) && Number.isFinite(r.timeMinutes) && r.timeMinutes > 0 && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date <= today);
  const merged = new Map<string, Omit<PerformanceReference, "ageDays" | "sameDistance" | "usedForRacePace">>();
  for (const r of raw) {
    const id = performanceIdentity(r);
    const origin = r.legacy ? "legacy_fields" as const : "performance_results" as const;
    const entry = { id, distanceKm: canonicalDistance(r.distanceKm), timeMinutes: r.timeMinutes, date: r.date, kind: r.kind, source: "self_reported" as const, origin };
    const existing = merged.get(id);
    if (!existing) { merged.set(id, entry); continue; }
    const mergedOrigin = existing.origin === origin ? origin : "both";
    // Modern entries come first in `raw`, so a legacy duplicate never replaces them; a later modern entry only wins with a more specific kind.
    if (!r.legacy && KIND_RANK[r.kind] < KIND_RANK[existing.kind]) merged.set(id, { ...entry, origin: mergedOrigin });
    else merged.set(id, { ...existing, origin: mergedOrigin });
  }
  return [...merged.values()];
}

export function performanceStatus(plan: PekiPlan): PerformanceStatus | null {
  const sci = plan.scientific;
  if (!sci) return null;
  const p = plan.profile;
  const used = sci.pace.raceReference;
  const usedId = used ? performanceIdentity(used) : null;
  const references = storedPerformanceReferences(p, sci.today).map((r) => ({
    ...r, ageDays: dayDiff(r.date, sci.today), sameDistance: sameDistance(r.distanceKm, p.distanceKm), usedForRacePace: r.id === usedId,
  })).sort((a, b) => a.ageDays - b.ageDays || a.id.localeCompare(b.id));
  return {
    goal: { distanceKm: p.distanceKm, ...(p.goalTimeMinutes ? { goalTimeMinutes: p.goalTimeMinutes } : {}) },
    references, racePaceFromReference: Boolean(used && sci.pace.racePaceBand),
    goalAssessment: { status: "locked", approvals: ["SW-30", "SW-31"] },
  };
}
