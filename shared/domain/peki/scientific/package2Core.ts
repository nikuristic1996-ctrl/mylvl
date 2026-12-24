import type { PekiPlan, PlannedWorkout } from "../pekiEngine.ts";
import { pekiMondayOf } from "../pekiRunEligibility.ts";
import { H, type BaseLevel } from "./config.ts";
import { template } from "./library.ts";
import { goalKey, longRunCaps } from "./planner.ts";
import { package3Limits } from "./package3Core.ts";

/**
 * Package 2B core rules shared by package2.ts (previews) and revision.ts (validation of confirmed Package 2 revisions).
 * Kept free of revision.ts imports, so the validator can use them without an import cycle.
 */
export const PACKAGE2_ENTRY = "peki-revision:p2-";
export const P2_BASIS_ENTRY = PACKAGE2_ENTRY + "basis:";
export const P2_BEGINNER_ENTRY = PACKAGE2_ENTRY + "beginner:";
export const P2_MODE_ENTRY = PACKAGE2_ENTRY + "mode:";
/** SW-P2-08 draft ratio (separately locked; package2.ts PACKAGE2_DRAFT.beginnerEnvelopeExceptionRatio uses this value). */
export const P2_EXCEPTION_RATIO_DRAFT = 1.15;
export const minDefined = (...xs: Array<number | undefined>) => { const d = xs.filter((x): x is number => x !== undefined); return d.length ? Math.min(...d) : undefined; };
const workoutsOf = (plan: PekiPlan): PlannedWorkout[] => (plan.weeks ?? []).flatMap((week) => week.workouts ?? []);

/**
 * `weeklyMinutes`/`d30Minutes`/`l30Km` are the LONG-TERM basis (history, −20 % floor, hysteresis). After a decline the
 * currently evidenced load (`currentWeeklyMinutes`, `currentD30Minutes`: documented median and long-run reference of the
 * reviewed weeks) is stored separately. The plan never uses more than the smaller of both (effectiveBasis): the long-term
 * basis alone never causes a dose above what was documented. `level` is the level of the effective basis.
 */
export type StoredBasis = {
  level: BaseLevel; weeklyMinutes?: number; d30Minutes?: number; l30Km?: number; source: string;
  currentWeeklyMinutes?: number; currentD30Minutes?: number;
};
export const storedBasis = (plan: PekiPlan): StoredBasis => {
  const b = plan.scientific!.basis;
  const p = plan.scientific!.package2;
  if (!p) return { level: b.level, weeklyMinutes: b.weeklyMinutes, d30Minutes: b.d30Minutes, l30Km: b.l30Km, source: b.source };
  return {
    level: b.level, weeklyMinutes: p.longTerm.weeklyMinutes, d30Minutes: p.longTerm.d30Minutes, l30Km: p.longTerm.l30Km, source: p.longTerm.source,
    ...(p.current?.weeklyMinutes !== undefined ? { currentWeeklyMinutes: p.current.weeklyMinutes } : {}),
    ...(p.current?.d30Minutes !== undefined ? { currentD30Minutes: p.current.d30Minutes } : {}),
  };
};
/** The basis the plan may use: never above the currently evidenced load. */
export const effectiveBasis = (b: StoredBasis) => ({
  level: b.level, weeklyMinutes: minDefined(b.weeklyMinutes, b.currentWeeklyMinutes),
  d30Minutes: minDefined(b.d30Minutes, b.currentD30Minutes), l30Km: b.l30Km, source: b.source,
});
export const RACE_SPECIFIC_TEMPLATES = Object.freeze(["W18", "W19", "W20", "W21"]);
export const raceSpecificUnits = (plan: PekiPlan, from: string) =>
  workoutsOf(plan).filter((w) => w.date >= from && w.status === "planned" && RACE_SPECIFIC_TEMPLATES.includes(w.scientific?.templateId ?? ""));
// ---------------------------------------------------------------------------------------------------------------
// Consistency: level, stored basis and plan never contradict each other
// ---------------------------------------------------------------------------------------------------------------
export type ConsistencyViolation = { code: "WEEK_OVER_B5" | "LONG_OVER_CAP" | "LEVEL_TEMPLATE" | "EASY_OVER_I_RANGE" | "TOO_MANY_I_RUNS" | "OVER_CURRENT_LOAD"; date: string; detail: string };
export function package2Consistency(plan: PekiPlan, from: string, opts: { exceptionRatio?: number } = {}): ConsistencyViolation[] {
  const sci = plan.scientific!;
  const goal = goalKey(plan.profile.distanceKm)!;
  const b = sci.basis;
  const out: ConsistencyViolation[] = [];
  const caps = longRunCaps(goal, b.level, b);
  const weekly = b.weeklyMinutes ?? (b.level === "E" || b.level === "X" ? undefined : 75);
  // Package 3: a confirmed dose carries its stored week ceiling and long-run cap (never below the existing values).
  const p3 = package3Limits(plan);
  const limit = weekly === undefined ? Infinity : Math.max(weekly * (opts.exceptionRatio ?? H.weeklyEnvelopeReviewRatio.value), p3?.weekCeiling ?? 0) + 1e-6;
  const evidenced = sci.package2?.current?.weeklyMinutes;
  const taperFrom = sci.phases.find((p) => p.phase === "taper")?.from ?? plan.profile.eventDate;
  const future = workoutsOf(plan).filter((w) => w.date >= from && w.kind !== "race" && w.scientific);
  const mondays = [...new Set(future.map((w) => pekiMondayOf(w.date)))];
  for (const m of mondays) {
    const ws = future.filter((w) => pekiMondayOf(w.date) === m);
    const mins = ws.reduce((s, w) => s + w.scientific!.durationSeconds / 60, 0);
    if (m < taperFrom && mins > limit) out.push({ code: "WEEK_OVER_B5", date: m, detail: Math.round(mins) + " > " + Math.round(limit) });
    if (evidenced !== undefined && mins > Math.max(evidenced * (opts.exceptionRatio ?? H.weeklyEnvelopeReviewRatio.value), p3?.weekCeiling ?? 0) + 1e-6) out.push({ code: "OVER_CURRENT_LOAD", date: m, detail: Math.round(mins) + " > " + evidenced });
    if ((b.level === "I" || b.level === "R") && ws.length > 3) out.push({ code: "TOO_MANY_I_RUNS", date: m, detail: String(ws.length) });
  }
  for (const w of future) {
    const min = w.scientific!.durationSeconds / 60;
    const longCap = p3 ? Math.max(p3.longCap, caps.minutesCap ?? 0) : caps.minutesCap;
    if (w.kind === "long" && ((longCap !== undefined && min > longCap + 1e-6) || min > caps.absoluteMinutes + 1e-6)) out.push({ code: "LONG_OVER_CAP", date: w.date, detail: min + " > " + (caps.minutesCap ?? caps.absoluteMinutes) });
    if ((b.level === "I" || b.level === "R") && w.kind === "easy" && min > H.easyMinutesRange.value.I[1] + 1e-6) out.push({ code: "EASY_OVER_I_RANGE", date: w.date, detail: String(min) });
    try {
      const t = template(w.scientific!.templateId);
      const rank = { U: 0, R: 1, I: 1, E: 2, X: 3 }[b.level];
      if ((t.minBase === "E" && rank < 2) || (t.minBase === "X" && rank < 3)) out.push({ code: "LEVEL_TEMPLATE", date: w.date, detail: t.id });
    } catch { /* unknown template – rejected by the document validator */ }
  }
  return out;
}

