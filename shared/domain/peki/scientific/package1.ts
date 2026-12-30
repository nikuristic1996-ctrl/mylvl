import { riegelMinutes } from "./package4Core.ts";
import type { PekiPlan } from "../pekiEngine.ts";
import { H, type GoalKey } from "./config.ts";
import { goalKey } from "./planner.ts";
import { trainingHistory, storedPerformanceReferences, sameDistance } from "./dataQuality.ts";
import { dayDiff } from "./observation.ts";
import { REVISION_PREFIX } from "./revision.ts";
import { DOCUMENTED_APPROVALS, foundationStatus, type ApprovalId, type FoundationContext, type FoundationKey } from "./runningFoundations.ts";

/**
 * Package 1 (docs/scientific-training/CP_SCIENTIFIC_PACKAGE1_DECISIONS.md §5.1): purely informative checks of a stored
 * scientific plan. Pure, language-neutral (result codes, no texts), read-only: nothing here changes a plan, a dose, a
 * pace, a deload or a taper, and nothing is imported by the planner, the adaptation, the revision or the server.
 *
 * Every check is DISABLED until its building block is approved and enabled in runningFoundations.ts
 * (foundationStatus === "enabled"). In this version no approval is documented and nothing is enabled, so every check
 * returns `{ status: "disabled", missingApprovals }` in production. Tests enable a block through a synthetic
 * FoundationContext only.
 *
 * Not part of Package 1 and therefore not implemented here (deactivated until P2/P3, §5.2): build-up plan and switch to
 * the race plan (E-4), level-up (E-3), cumulative long-run progression and any display of future potential values
 * (E-7/E-8). The internal state "future_possible" carries no numbers.
 *
 * All values below are Coach Peki proposals [P]/[S] from the decision template, NOT scientific or medical approvals.
 */
export const PACKAGE1_PROPOSALS = Object.freeze({
  /** E-1 [P]: documented history = ≥ 4 observed calendar weeks, ≥ 3 of them consistent (H.consistencyHint runs per week). */
  minObservedWeeks: 4,
  minConsistentWeeks: 3,
  /** E-2 [P]: long run and weekly minutes the current basis should reach before the taper (HM/M only). */
  capacity: { hm: { longRunMinutes: 90, weeklyMinutes: 150 }, m: { longRunMinutes: 120, weeklyMinutes: 210 } } as Partial<Record<GoalKey, { longRunMinutes: number; weeklyMinutes: number }>>,
  /** E-6 [P]: goal at most 5 % faster than the central estimate = plausible. */
  plausibilityBand: 0.05,
  /** E-6 [P]: reference age limit (existing referenceReviewDays). */
  maxReferenceAgeDays: H.referenceReviewDays.value,
  /** E-5 [P]: rounding of the marathon orientation value. */
  marathonRoundingMinutes: 5,
  /** E-5 [P]: reference for 5k–HM (Riegel) must be at least this long. */
  minRiegelReferenceKm: 5,
});

export type Disabled = { status: "disabled"; block: FoundationKey; missingApprovals: ApprovalId[] };
const gate = (key: FoundationKey, ctx: FoundationContext): Disabled | null => {
  const s = foundationStatus(key, ctx);
  if (s.status === "enabled") return null;
  return { status: "disabled", block: key, missingApprovals: s.status === "not_approved" ? s.missingApprovals : [] };
};

// ---------------------------------------------------------------------------------------------------------------
// E-1 short_history – data class D / S / A
// ---------------------------------------------------------------------------------------------------------------
export type DataClass = "D" | "S" | "A";
export type ShortHistoryResult = {
  status: "enabled"; dataClass: DataClass;
  observedWeeks: number; consistentObservedWeeks: number;
  /** A: provisional plan; S: "based on your details". Both are re-assessed after the observation window. */
  provisional: boolean; basedOnSelfReport: boolean;
  /** Self-reports never count as documented performance (E-1 basic rule). */
  allowsGoalTimeFromHistory: boolean;
  reason: "DOCUMENTED" | "EXPERIENCED_SHORT_HISTORY" | "BEGINNER" | "SHORT_HISTORY_WITHOUT_SELF_REPORT" | "SELF_REPORT_CONTRADICTED";
};

/**
 * Contradiction [S]: self-reported weekly km clearly above what the observed weeks show (more than double the observed
 * median km of weeks with runs). Plausibility rules for class S are still open (SW-34); this is the conservative default.
 */
function selfReportContradicted(plan: PekiPlan): boolean {
  const basis = plan.scientific!.basis;
  const observed = basis.blocks.filter((b) => b.runs > 0 && b.kmComplete).map((b) => b.km).sort((a, b) => a - b);
  const reported = plan.profile.currentWeeklyKm;
  if (!observed.length || !(reported > 0)) return false;
  const median = observed[Math.floor(observed.length / 2)];
  return reported > 2 * median;
}

export function shortHistory(plan: PekiPlan, ctx: FoundationContext = {}, p = PACKAGE1_PROPOSALS): ShortHistoryResult | Disabled | null {
  const disabled = gate("short_history", ctx);
  if (disabled) return disabled;
  const history = trainingHistory(plan);
  if (!history) return null;
  const base = { status: "enabled" as const, observedWeeks: history.observedWeeks, consistentObservedWeeks: history.consistentObservedWeeks };
  if (history.observedWeeks >= p.minObservedWeeks && history.consistentObservedWeeks >= p.minConsistentWeeks)
    return { ...base, dataClass: "D", provisional: false, basedOnSelfReport: false, allowsGoalTimeFromHistory: true, reason: "DOCUMENTED" };
  const profile = plan.profile;
  const beginner = profile.experience === "beginner";
  const hasSelfReport = profile.currentWeeklyKm > 0 || profile.recentLongestKm > 0 || profile.recentConsistencyWeeks !== undefined;
  const contradicted = selfReportContradicted(plan);
  if (!beginner && hasSelfReport && !contradicted)
    return { ...base, dataClass: "S", provisional: false, basedOnSelfReport: true, allowsGoalTimeFromHistory: false, reason: "EXPERIENCED_SHORT_HISTORY" };
  return { ...base, dataClass: "A", provisional: true, basedOnSelfReport: false, allowsGoalTimeFromHistory: false,
    reason: beginner ? "BEGINNER" : contradicted ? "SELF_REPORT_CONTRADICTED" : "SHORT_HISTORY_WITHOUT_SELF_REPORT" };
}

// ---------------------------------------------------------------------------------------------------------------
// E-7 progression_corridor – only the current plan value
// ---------------------------------------------------------------------------------------------------------------
export type TodayCorridorResult = {
  status: "enabled";
  /** The planned long run (plan value). It stays the basis for every other check. */
  planLongRunMinutes: number;
  /**
   * Whether a long-run step is possible is decided only by the plan check of the adaptation (adapt.ts): fresh tolerated
   * evidence (B-4), protected days (B-2), the actual next long run, safety state, load signals, one axis per check and
   * the personal caps from the CURRENT basis. That decision needs activities and the check-in and cannot be reused here
   * without changing the mechanism, so this display never names a step or a "possible" duration. It shows the plan
   * value and states that changes are checked in the plan check and need confirmation.
   */
  nextStep: "checked_in_plan_check" | "no_step_at_this_level" | "none";
  reason: "LEVEL_WITHOUT_PROGRESSION" | "CHECKED_AFTER_CONFIRMATION" | "NO_LONG_RUN";
};

type StoredUnit = { id?: string; date?: string; kind?: string; scientific?: { durationSeconds?: number; reasonCodes?: string[] } };

/**
 * Units a confirmed revision put into the plan (adapt.ts: one-off long-run step, B-2 reduction, …), mapped to the unit
 * they replaced on the same day. Read from the revision entries in `plan.adjustments` (REVISION_PREFIX, `before` and
 * `after` units), so nothing new is stored.
 */
function revisionReplacements(plan: PekiPlan): Map<string, StoredUnit> {
  const replaced = new Map<string, StoredUnit>();
  for (const a of plan.adjustments ?? []) {
    if (!String(a.id).startsWith(REVISION_PREFIX)) continue;
    let change: { before?: StoredUnit[]; after?: StoredUnit[] };
    try { change = JSON.parse(a.change); } catch { continue; }
    for (const after of change.after ?? []) {
      const before = (change.before ?? []).find((b) => b && b.date === after?.date && b.kind === after?.kind);
      if (after?.id && before) replaced.set(after.id, before);
    }
  }
  return replaced;
}

/**
 * Regular long-run plan value: the longest open long run before the taper AS THE PLANNER SET IT. A unit changed by a
 * confirmed revision (e.g. a one-off +5 min step with LONG_RUN_STEP_CANDIDATE, B-4) is a single deviation, not a raised
 * basis (decision template §2.5): it is traced back to the unit it replaced. A growth unit whose origin cannot be traced
 * is left out instead of being counted.
 */
const planLongRun = (plan: PekiPlan): number => {
  const sci = plan.scientific!;
  const taperFrom = sci.phases.find((x) => x.phase === "taper")?.from ?? "9999-12-31";
  const replaced = revisionReplacements(plan);
  const regularSeconds = (unit: StoredUnit): number | null => {
    for (let u: StoredUnit | undefined = unit, hops = 0; u && hops < 50; hops++) {
      const origin: StoredUnit | undefined = u.id ? replaced.get(u.id) : undefined;
      if (origin) { u = origin; continue; }
      if (u.scientific?.reasonCodes?.includes("LONG_RUN_STEP_CANDIDATE")) return null;
      return u.kind === "long" && typeof u.scientific?.durationSeconds === "number" ? u.scientific.durationSeconds : null;
    }
    return null;
  };
  const longs = plan.weeks.flatMap((w) => w.workouts)
    .filter((w) => w.kind === "long" && w.status === "planned" && w.date >= sci.today && w.date < taperFrom && w.scientific)
    .map((w) => regularSeconds(w))
    .filter((s): s is number => s !== null)
    .map((s) => s / 60);
  return longs.length ? Math.max(...longs) : 0;
};

export function todayCorridor(plan: PekiPlan, ctx: FoundationContext = {}): TodayCorridorResult | Disabled | null {
  const disabled = gate("progression_corridor", ctx);
  if (disabled) return disabled;
  const sci = plan.scientific;
  if (!sci || !goalKey(plan.profile.distanceKm)) return null;
  const current = planLongRun(plan);
  if (!current) return { status: "enabled", planLongRunMinutes: 0, nextStep: "none", reason: "NO_LONG_RUN" };
  // adapt.ts: canGrow requires level E or X; this is a fact of today's rules, not a forecast.
  if (sci.basis.level !== "E" && sci.basis.level !== "X") return { status: "enabled", planLongRunMinutes: current, nextStep: "no_step_at_this_level", reason: "LEVEL_WITHOUT_PROGRESSION" };
  return { status: "enabled", planLongRunMinutes: current, nextStep: "checked_in_plan_check", reason: "CHECKED_AFTER_CONFIRMATION" };
}

// ---------------------------------------------------------------------------------------------------------------
// E-2 goal_capacity_check – traffic light for HM / M
// ---------------------------------------------------------------------------------------------------------------
export type CapacityState = "sufficient" | "reachable" | "future_possible" | "not_yet_sufficient";
export type GoalCapacityResult = {
  status: "enabled"; state: CapacityState | "not_assessed";
  /** Only the current basis counts; single longer runs and hypothetical +5 % weeks never count (E-2, E-8). */
  weeklyMinutes?: number; planLongRunMinutes?: number;
  longRunMet?: boolean; weeklyMet?: boolean;
};

/**
 * Internal only, never returned: whether the thresholds could become reachable once P2/P3 exist (decision template
 * §2.5 rule set: step after 2 tolerated executions, ≤ min(5 min, 10 %), loading weeks only, absolute caps kept).
 * Only decides between "future_possible" and "not_yet_sufficient"; no potential number leaves this module (§5.2).
 */
function futurePossible(plan: PekiPlan, goal: GoalKey, target: number, current: number): boolean {
  const sci = plan.scientific!;
  const taperFrom = sci.phases.find((x) => x.phase === "taper")?.from ?? "9999-12-31";
  const level = sci.basis.level === "X" ? "X" : sci.basis.level === "E" ? "E" : "I";
  // Level I would first need the P2 level re-assessment; its absolute cap is checked against the E cap.
  const abs = H.longRunAbsoluteCaps.value[goal][level === "I" ? "E" : level][0];
  const loadingWeeks = plan.weeks.filter((w) => !w.scientific?.deload && w.workouts.some((x) => x.kind === "long" && x.date >= sci.today && x.date < taperFrom)).length;
  let d = current, since = 0;
  for (let i = 0; i < loadingWeeks; i++) {
    since += 1;
    if (since >= H.progressAfterToleratedOccurrences.value && i + 1 < loadingWeeks) {
      const step = Math.min(H.longRunStepMinutes.value, 0.1 * d, abs - d);
      if (step > 0) { d += step; since = 0; }
    }
  }
  return d + 1e-9 >= target;
}

/** `load`: the shared load state (loadState.ts) where the caller knows the runs; without it the state at the last confirmed change (the plan basis). */
export function goalCapacity(plan: PekiPlan, ctx: FoundationContext = {}, p = PACKAGE1_PROPOSALS, load?: { weeklyMinutes?: number }): GoalCapacityResult | Disabled | null {
  const disabled = gate("goal_capacity_check", ctx);
  if (disabled) return disabled;
  const sci = plan.scientific;
  const goal = goalKey(plan.profile.distanceKm);
  if (!sci || !goal) return null;
  const threshold = p.capacity[goal];
  if (!threshold) return { status: "enabled", state: "not_assessed" };
  const weeklyMinutes = (load ?? sci.basis).weeklyMinutes ?? 0;
  const planLongRunMinutes = planLongRun(plan);
  const longRunMet = planLongRunMinutes >= threshold.longRunMinutes;
  const weeklyMet = weeklyMinutes >= threshold.weeklyMinutes;
  const base = { status: "enabled" as const, weeklyMinutes, planLongRunMinutes, longRunMet, weeklyMet };
  if (longRunMet && weeklyMet) return { ...base, state: "sufficient" };
  // Today's mechanisms never raise the plan value permanently (single steps are one-offs, no carry-forward) and never
  // raise the weekly basis, so "reachable" with today's mechanisms equals "sufficient". The state stays in the
  // contract for a later version; it is not produced here.
  if (!weeklyMet) return { ...base, state: "not_yet_sufficient" };
  return { ...base, state: futurePossible(plan, goal, threshold.longRunMinutes, planLongRunMinutes) ? "future_possible" : "not_yet_sufficient" };
}

// ---------------------------------------------------------------------------------------------------------------
// E-5/E-6 goal_time_check – informative only, never a pace or dose input (D20 A)
// ---------------------------------------------------------------------------------------------------------------
export type GoalTimeCategory = "plausible" | "ambitious" | "not_assessable" | "not_given";
export type GoalTimeResult = {
  status: "enabled"; category: GoalTimeCategory;
  model?: "riegel_1_06" | "vickers_vertosick_model1";
  /** Riegel: central estimate rounded to 1 min. Marathon: orientation value rounded to 5 min, no range. */
  estimateMinutes?: number;
  goalDeviation?: number;
  /** Mandatory for the marathon model: the display must show the uncertainty note (E-5). */
  uncertaintyNoteRequired: boolean;
  /**
   * Source of the reference. The data model stores every performance as the user's own entry (`source: "self_reported"`,
   * no proof of a documented race result), so the reference is never "verified". A documented race result needs a
   * later data type (decision template §2.1); until then `referenceVerified` is always false and the display says so.
   */
  referenceSource?: "self_reported";
  referenceVerified?: false;
  reference?: { distanceKm: number; timeMinutes: number; date: string; ageDays: number };
  /** Marathon: the long run is no model input; with capacity "future_possible" the display adds this note. */
  requiresLongRunGrowthNote?: boolean;
  reason?: "NO_GOAL_TIME" | "NO_REFERENCE" | "NOT_A_RACE_RESULT" | "REFERENCE_TOO_OLD" | "REFERENCE_TOO_SHORT" | "NO_HM_REFERENCE" | "NO_DOCUMENTED_HISTORY" | "NO_DOCUMENTED_VOLUME" | "CAPACITY_NOT_SUFFICIENT" | "UNSUPPORTED_DISTANCE";
};

/** Vickers & Vertosick 2016, model 1; coefficients as in the original "Additional file 1" (race difficulty "average"). */
export const VICKERS_MODEL1 = Object.freeze({ intercept: 0.16018617, riegel: 0.83076202, milesPer10: 0.06423826, riegelExponent: 1.07 });
const MARATHON_M = 42195;
const KM_PER_MILE = 1.609344;

/** Marathon minutes from a half-marathon (or longer) reference and documented weekly km. */
export function vickersModel1Minutes(refKm: number, refMinutes: number, weeklyKm: number): number {
  const vRiegel = MARATHON_M / (refMinutes * 60 * Math.pow(42.195 / refKm, VICKERS_MODEL1.riegelExponent));
  const v = VICKERS_MODEL1.intercept + VICKERS_MODEL1.riegel * vRiegel + VICKERS_MODEL1.milesPer10 * (weeklyKm / KM_PER_MILE / 10);
  return MARATHON_M / v / 60;
}
export { riegelMinutes };

/** Documented weekly km: mean of the observed calendar weeks, only when every week has complete distances (class D). */
function documentedWeeklyKm(plan: PekiPlan): number | null {
  const blocks = plan.scientific!.basis.blocks;
  if (!blocks.length || blocks.some((b) => b.runs === 0 || !b.kmComplete)) return null;
  return blocks.reduce((s, b) => s + b.km, 0) / blocks.length;
}

export function goalTime(plan: PekiPlan, ctx: FoundationContext = {}, p = PACKAGE1_PROPOSALS): GoalTimeResult | Disabled | null {
  const disabled = gate("goal_time_check", ctx);
  if (disabled) return disabled;
  const sci = plan.scientific;
  const goal = goalKey(plan.profile.distanceKm);
  if (!sci) return null;
  const na = (reason: NonNullable<GoalTimeResult["reason"]>, extra: Partial<GoalTimeResult> = {}): GoalTimeResult =>
    ({ status: "enabled", category: reason === "NO_GOAL_TIME" ? "not_given" : "not_assessable", uncertaintyNoteRequired: false, reason, ...extra });
  if (!goal) return na("UNSUPPORTED_DISTANCE");
  const goalMinutes = plan.profile.goalTimeMinutes;
  if (!goalMinutes) return na("NO_GOAL_TIME");
  // Safe handling of self-entered references (no migration): only an entry the user marked as a race result counts,
  // only together with a documented training history (data class D) as an independent anchor, and it is always shown
  // as "your own entry, not verified". Training tests and entries without a kind are not used.
  const all = storedPerformanceReferences(plan.profile, sci.today).map((r) => ({ ...r, ageDays: dayDiff(r.date, sci.today) }))
    .sort((a, b) => a.ageDays - b.ageDays);
  if (!all.length) return na("NO_REFERENCE");
  const refs = all.filter((r) => r.kind === "race_best");
  if (!refs.length) return na("NOT_A_RACE_RESULT");
  const history = trainingHistory(plan);
  if (!history || history.observedWeeks < p.minObservedWeeks || history.consistentObservedWeeks < p.minConsistentWeeks) return na("NO_DOCUMENTED_HISTORY");
  const fresh = refs.filter((r) => r.ageDays <= p.maxReferenceAgeDays);
  if (!fresh.length) return na("REFERENCE_TOO_OLD");
  const refInfo = (r: typeof fresh[number]) => ({ referenceSource: "self_reported" as const, referenceVerified: false as const,
    reference: { distanceKm: r.distanceKm, timeMinutes: r.timeMinutes, date: r.date, ageDays: r.ageDays } });
  const categorise = (estimate: number) => {
    const deviation = goalMinutes / estimate - 1; // negative = goal faster than the estimate
    return { deviation: Math.round(deviation * 1000) / 1000, category: (deviation < -p.plausibilityBand ? "ambitious" : "plausible") as GoalTimeCategory };
  };
  if (goal !== "m") {
    const ref = fresh.find((r) => r.distanceKm >= p.minRiegelReferenceKm);
    if (!ref) return na("REFERENCE_TOO_SHORT");
    const estimate = Math.round(riegelMinutes(ref.distanceKm, ref.timeMinutes, plan.profile.distanceKm));
    const c = categorise(estimate);
    return { status: "enabled", category: c.category, model: "riegel_1_06", estimateMinutes: estimate, goalDeviation: c.deviation, uncertaintyNoteRequired: true, ...refInfo(ref) };
  }
  const hm = fresh.find((r) => sameDistance(r.distanceKm, 21.0975) || r.distanceKm > 21.0975);
  if (!hm) return na("NO_HM_REFERENCE");
  const weeklyKm = documentedWeeklyKm(plan);
  if (weeklyKm === null) return na("NO_DOCUMENTED_VOLUME");
  const capacity = goalCapacity(plan, ctx, p);
  if (capacity && capacity.status === "enabled" && capacity.state === "not_yet_sufficient") return na("CAPACITY_NOT_SUFFICIENT");
  const raw = vickersModel1Minutes(hm.distanceKm, hm.timeMinutes, weeklyKm);
  const estimate = Math.round(raw / p.marathonRoundingMinutes) * p.marathonRoundingMinutes;
  const c = categorise(raw);
  return {
    status: "enabled", category: c.category, model: "vickers_vertosick_model1", estimateMinutes: estimate, goalDeviation: c.deviation,
    uncertaintyNoteRequired: true, ...refInfo(hm),
    requiresLongRunGrowthNote: Boolean(capacity && capacity.status === "enabled" && capacity.state === "future_possible"),
  };
}

/** Everything Package 1 would show for one plan. Each block is gated on its own. */
export function package1Summary(plan: PekiPlan, ctx: FoundationContext = {}) {
  return { shortHistory: shortHistory(plan, ctx), capacity: goalCapacity(plan, ctx), goalTime: goalTime(plan, ctx), corridor: todayCorridor(plan, ctx) };
}

// ---------------------------------------------------------------------------------------------------------------
// Display gate (UI): SW approval of the block + MED-19 for the wording + scientific mode active
// ---------------------------------------------------------------------------------------------------------------
export const PACKAGE1_TEXT_APPROVAL: ApprovalId = "MED-19";
export type DisplayGate = { visible: true } | { visible: false; missing: (ApprovalId | "SCIENTIFIC_MODE" | "BLOCK_NOT_ENABLED")[] };

/**
 * A Package 1 display is visible only when (1) the scientific mode is active for the account (server status),
 * (2) its building block is approved and enabled (all SW approvals documented, parameters set, block enabled) and
 * (3) the wording is approved (MED-19 documented). Anything missing hides the display.
 */
export function package1DisplayGate(key: FoundationKey, scientificActive: boolean, ctx: FoundationContext = {}): DisplayGate {
  const missing: (ApprovalId | "SCIENTIFIC_MODE" | "BLOCK_NOT_ENABLED")[] = [];
  if (!scientificActive) missing.push("SCIENTIFIC_MODE");
  const s = foundationStatus(key, ctx);
  if (s.status === "not_approved") missing.push(...s.missingApprovals, ...(s.missingParameters.length && !s.missingApprovals.length ? ["BLOCK_NOT_ENABLED" as const] : []));
  else if (s.status === "approved_not_enabled") missing.push("BLOCK_NOT_ENABLED");
  if (!(ctx.documented ?? DOCUMENTED_APPROVALS).has(PACKAGE1_TEXT_APPROVAL)) missing.push(PACKAGE1_TEXT_APPROVAL);
  return missing.length ? { visible: false, missing } : { visible: true };
}
