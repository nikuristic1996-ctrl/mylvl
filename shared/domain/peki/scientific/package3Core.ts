import type { PekiPlan } from "../pekiEngine.ts";
import { H, type BaseLevel, type GoalKey } from "./config.ts";
import { goalKey, longRunCaps } from "./planner.ts";
import type { Package3Dose, Package3PlanState } from "./types.ts";

/**
 * Package 3 core limits shared by package3.ts (previews), the planner options, package2Core.ts (consistency of later
 * Package 2 re-plans) and revision.ts (validation of confirmed Package 3 revisions). Kept free of revision.ts and
 * package2 imports, so the validators can use them without an import cycle.
 *
 * Rule sets (stored with every confirmed Package 3 dose, decided by the approvals when the dose is confirmed):
 * - week "b5" (default): the existing B-5 envelope, effective weekly basis × 1.05.
 *   week "practical" (SW-P3-10 + MED-P3-1): max(× 1.05, + 5 min).
 * - long "distance_protected" (default): the existing personal caps – d30 × 1.1 AND l30 × 1.1 km at the fastest easy
 *   pace – and the absolute caps. A 5-min step that would cross them becomes a smaller step (whole-minute W07 units).
 *   week "stable" (SW-S3-4 + MED-S3-1, stage3.ts): same ceiling, but every step above × 1.05 needs a longer series of tolerated
 *   weeks (checked by the decision and the server validation); long "own_pace" (SW-S3-3): as "distance_protected", with
 *   the runner's own pace of the longest runs instead of the fastest easy pace. Both closed in production.
 *   long "no_km_cap" (SW-P3-10 + MED-P3-2): max(d30 × 1.1, d30 + 5 min), time-based without the personal km cap; the
 *   absolute caps (minutes and km at the fastest easy pace) stay.
 * Nothing here loosens a rule for plans without a confirmed Package 3 dose.
 */
export const PACKAGE3_ENTRY = "peki-revision:p3-";
export const P3_STEP_ENTRY = PACKAGE3_ENTRY + "step:";
export const P3_REJECT_ENTRY = PACKAGE3_ENTRY + "reject:";
/** SW-P3-10 draft: absolute step at low volumes (proposal, never a guaranteed minimum). */
export const P3_ABSOLUTE_STEP_MINUTES = 5;
/**
 * Long-run step (load model stage 2, E3/E8): up to +5 min inside `limit`. A round 5-min value is preferred when the step to
 * it is a real one (≥ 3 min); otherwise the exact allowed minutes. Never above `limit`; null without a whole minute left.
 */
export function longStepTarget(current: number, limit: number): number | null {
  const max = Math.floor(Math.min(current + P3_ABSOLUTE_STEP_MINUTES, limit) + 1e-6);
  if (max <= current) return null;
  const round = Math.floor(max / 5) * 5;
  return round >= current + 3 ? round : max;
}
/** SW-P3-02 draft: tolerated weeks per confirmed step; after a reduction twice as many [P]. */
export const P3_TOLERATED_WEEKS = 2;
export const p3WeeksRequired = (lastStep: Package3PlanState["step"]["decision"] | undefined) => lastStep === "reduce" ? 2 * P3_TOLERATED_WEEKS : P3_TOLERATED_WEEKS;
export type P3RuleSet = Package3PlanState["rules"];
export const P3_DEFAULT_RULES: P3RuleSet = Object.freeze({ week: "b5", long: "distance_protected" }) as P3RuleSet;

const capLevel = (l: BaseLevel): "I" | "E" | "X" => l === "X" ? "X" : l === "E" ? "E" : "I";
/** Weekly reference of the plan: the effective weekly basis, the level-I planner default (75) when none is stored. */
export const p3ReferenceWeekly = (level: BaseLevel, weekly: number | undefined) => weekly ?? (capLevel(level) === "I" ? 75 : undefined);

export const p3WeekCeiling = (weekly: number, rule: P3RuleSet["week"]) =>
  Math.max(weekly * H.weeklyEnvelopeReviewRatio.value, weekly + (rule === "practical" || rule === "stable" ? P3_ABSOLUTE_STEP_MINUTES : 0));

export type P3LongCap = { cap: number; by: "absolute" | "personal_duration" | "personal_distance" };
/** Long-run cap of a confirmed Package 3 dose (minutes). */
export function p3LongCap(goal: GoalKey, level: BaseLevel, ref: { d30: number | undefined; l30: number | undefined }, easyPace: { min: number; max: number } | undefined, rule: P3RuleSet["long"]): P3LongCap {
  const caps = longRunCaps(goal, level, { d30Minutes: ref.d30, l30Km: ref.l30 }, easyPace);
  const absByKm = easyPace ? caps.absoluteKm * easyPace.min / 60 : Infinity;
  const absolute = Math.min(caps.absoluteMinutes, absByKm);
  if (ref.d30 === undefined) return { cap: absolute, by: "absolute" };
  const duration = rule === "no_km_cap" ? Math.max(ref.d30 * H.personalDurationFactor.value, ref.d30 + P3_ABSOLUTE_STEP_MINUTES) : ref.d30 * H.personalDurationFactor.value;
  const distance = rule === "no_km_cap" || ref.l30 === undefined || !easyPace ? Infinity : ref.l30 * H.personalDistanceFactor.value * (rule === "own_pace" ? Math.min(easyPace.max / 60, Math.max(easyPace.min / 60, ref.d30 / ref.l30)) : easyPace.min / 60);
  const cap = Math.min(absolute, duration, distance);
  return { cap, by: cap === absolute ? "absolute" : cap === distance ? "personal_distance" : "personal_duration" };
}

/** Limits a plan with a confirmed Package 3 dose must keep (null: no Package 3 dose, the existing rules apply alone). */
export function package3Limits(plan: PekiPlan): { weekCeiling: number; longCap: number; dose: Package3Dose; rules: P3RuleSet } | null {
  const sci = plan.scientific;
  const p3 = sci?.package3;
  const goal = goalKey(plan.profile.distanceKm);
  if (!sci || !p3 || !goal) return null;
  const weekly = p3ReferenceWeekly(sci.basis.level, sci.basis.weeklyMinutes);
  if (weekly === undefined) return null;
  return {
    weekCeiling: p3WeekCeiling(weekly, p3.rules.week),
    longCap: p3LongCap(goal, sci.basis.level, { d30: sci.basis.d30Minutes, l30: sci.basis.l30Km }, sci.pace.easyBand, p3.rules.long).cap,
    dose: p3.dose, rules: p3.rules,
  };
}

/** Structural check of a stored Package 3 state (defence in depth; the document validator does not know it). */
export function package3StateValid(s: unknown): s is Package3PlanState {
  const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
  const fin = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
  const day = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const dose = (d: unknown) => isObj(d) && ["I", "E", "X"].includes(d.level as string) && Array.isArray(d.easy) && d.easy.length <= 6 && d.easy.every((m) => fin(m, 5, 120))
    && (d.long === null || fin(d.long, 10, 240)) && fin(d.weeklyMinutes, 10, 1200) && Number.isInteger(d.runs) && fin(d.runs, 1, 7)
    && Object.keys(d).every((k) => ["level", "easy", "long", "weeklyMinutes", "runs"].includes(k));
  if (!isObj(s) || !dose(s.dose) || !isObj(s.rules) || typeof s.fineLong !== "boolean" || !isObj(s.step)) return false;
  if (!["b5", "practical", "stable"].includes(s.rules.week as string) || !["distance_protected", "no_km_cap", "own_pace"].includes(s.rules.long as string) || Object.keys(s.rules).length !== 2) return false;
  const st = s.step;
  if (!["start", "develop_long", "develop_volume", "change_frequency", "reduce"].includes(st.decision as string) || !day(st.confirmedOn) || !day(st.effectiveFrom)
    || (st.axis !== undefined && !["frequency", "long", "volume"].includes(st.axis as string)) || Object.keys(st).some((k) => !["decision", "axis", "confirmedOn", "effectiveFrom"].includes(k))) return false;
  if (s.previousDose !== undefined && !dose(s.previousDose)) return false;
  if (s.lastAxis !== undefined && !["frequency", "long", "volume"].includes(s.lastAxis as string)) return false;
  if (s.rejectedOn !== undefined && !day(s.rejectedOn)) return false;
  return Object.keys(s).every((k) => ["dose", "rules", "fineLong", "step", "previousDose", "lastAxis", "rejectedOn"].includes(k));
}

export type P3PlannerOptions = { easy?: number[]; long: number | null; weeklyMinutes: number; runs: number; weekCeiling: number; longCap: number; fineLong: boolean };
const W04_MINUTES = [20, 25, 30];
/** Shortest easy unit of levels E/X (H.easyMinutesRange). */
const FIT_MIN_EASY = H.easyMinutesRange.value.E[0];
/**
 * A stored dose under a (possibly new) effective basis: never above the week ceiling or the long-run cap of its rule set
 * (shortened, never raised). Level I → E keeps the dose (frequency kept by the planner, `easy` becomes informative);
 * E/X → I removes it (the planner's level-I default applies). Returns null when the dose no longer applies.
 */
export function fitStoredState(state: Package3PlanState, goal: GoalKey, level: BaseLevel, ref: { weekly: number | undefined; d30: number | undefined; l30: number | undefined }, easyPace: { min: number; max: number } | undefined): Package3PlanState | null {
  const lvl = capLevel(level);
  if (level === "R" || (state.dose.level !== "I" && lvl === "I")) return null;
  const weekly = p3ReferenceWeekly(level, ref.weekly);
  if (weekly === undefined) return null;
  const ceiling = p3WeekCeiling(weekly, state.rules.week);
  const cap = p3LongCap(goal, level, ref, easyPace, state.rules.long).cap;
  const d = { ...state.dose, easy: [...state.dose.easy], level: lvl };
  if (d.long !== null && d.long > cap + 1e-6) d.long = Math.max(0, Math.floor(cap));
  if (d.long !== null && d.long < 30) d.long = null;
  if (lvl === "I") {
    const sum = () => d.easy.reduce((s, m) => s + m, 0) + (d.long ?? 0);
    // Frequency first (level I): shorten easy units, then the long run (≥ 30 min), then drop the long run before the
    // last easy unit – never a long-run-only week.
    while (sum() > ceiling + 1e-6 && (d.easy.length || d.long !== null)) {
      const i = d.easy.length ? d.easy.indexOf(Math.max(...d.easy)) : -1;
      const lower = i >= 0 ? W04_MINUTES.filter((m) => m < d.easy[i]).pop() : undefined;
      if (lower !== undefined) { d.easy[i] = lower; continue; }
      if (d.long !== null && d.long > 30) { d.long = Math.max(30, Math.floor(d.long - (sum() - ceiling))); continue; }
      if (d.long !== null && d.easy.length <= 1) { d.long = null; continue; }
      if (d.easy.length) d.easy.pop(); else d.long = null;
    }
    d.weeklyMinutes = Math.round(sum() * 10) / 10;
    d.runs = d.easy.length + (d.long !== null ? 1 : 0);
  } else {
    // E/X: the parts must still add up to the week (readers derive the quality minutes from the difference): shorten the
    // easy units first, then the quality share, and keep the long run (already within its cap).
    const round = (m: number) => Math.round(m * 10) / 10;
    const easySum = () => d.easy.reduce((s, m) => s + m, 0);
    let quality = Math.max(0, round(d.weeklyMinutes - state.dose.easy.reduce((s, m) => s + m, 0) - (state.dose.long ?? 0)));
    const over = () => round(easySum() + (d.long ?? 0) + quality - Math.floor(ceiling * 10) / 10);
    while (over() > 0 && d.easy.some((m) => m > FIT_MIN_EASY)) {
      const i = d.easy.indexOf(Math.max(...d.easy));
      d.easy[i] = round(Math.max(FIT_MIN_EASY, d.easy[i] - Math.min(5, over())));
    }
    if (over() > 0) quality = Math.max(0, round(quality - over()));
    while (over() > 0 && d.easy.length > 1) d.easy.pop();
    if (over() > 0 && d.long !== null) { d.long = Math.floor(d.long - over()); if (d.long < 30) d.long = null; }
    d.easy.sort((x, y) => y - x);
    d.weeklyMinutes = round(easySum() + (d.long ?? 0) + quality);
    d.runs = d.easy.length + (d.long !== null ? 1 : 0) + (quality > 0 ? 1 : 0);
  }
  const dose = d as Package3Dose;
  if (JSON.stringify(dose) === JSON.stringify(state.dose)) return state;
  // A fitted (shortened) dose has no "dose before the step" any more: a later reduction never returns to a higher one.
  const { previousDose: _drop, ...rest } = state;
  return { ...rest, dose };
}
/** Planner input of a stored state (the state must already fit the basis, see fitStoredState). */
export function p3PlannerOptions(state: Package3PlanState, goal: GoalKey, level: BaseLevel, ref: { weekly: number | undefined; d30: number | undefined; l30: number | undefined }, easyPace: { min: number; max: number } | undefined): P3PlannerOptions | undefined {
  const weekly = p3ReferenceWeekly(level, ref.weekly);
  if (weekly === undefined) return undefined;
  const d = state.dose;
  return { ...(d.level === "I" ? { easy: [...d.easy] } : {}), long: d.long, weeklyMinutes: d.weeklyMinutes, runs: d.runs,
    weekCeiling: p3WeekCeiling(weekly, state.rules.week), longCap: p3LongCap(goal, level, ref, easyPace, state.rules.long).cap, fineLong: state.fineLong };
}
