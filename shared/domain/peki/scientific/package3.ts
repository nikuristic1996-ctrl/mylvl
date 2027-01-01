import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan, PekiReadiness, PlannedWorkout } from "../pekiEngine.ts";
import type { SavedPekiState } from "../pekiState.ts";
import { pekiAddDays, pekiLocalDay, pekiMondayOf } from "../pekiRunEligibility.ts";
import { H, scientificPolicyStatus, type BaseLevel, type GoalKey, type ScientificContext } from "./config.ts";
import { goalKey, p3LongList } from "./planner.ts";
import { template, totalSeconds } from "./library.ts";
import { canonicalRuns, dayDiff } from "./observation.ts";
import { b2Context, negativeFeedback } from "./protection.ts";
import { consumedEvidence, frequencyEvidence, isProtectedWeek, reductionAnsweredUntil, stepReachesPlan } from "./evidence.ts";
import { carriedBefore, rebuildOf, STAGE3_DRAFT, stableWeeksRequired, type Stage3Rules } from "./stage3.ts";
import { loadState, loadStateChanged } from "./loadState.ts";
import { PACKAGE1_PROPOSALS } from "./package1.ts";
import { workoutsOf } from "./revision.ts";
import { beginnerWeekOf, packageState, replan, reviewBasis, type P2Preview, type Package2Context } from "./package2.ts";
import { effectiveBasis } from "./package2Core.ts";
import { longStepTarget, P3_ABSOLUTE_STEP_MINUTES, P3_REJECT_ENTRY, P3_STEP_ENTRY, P3_TOLERATED_WEEKS, PACKAGE3_ENTRY, p3LongCap, p3PlannerOptions, p3ReferenceWeekly, p3WeekCeiling, p3WeeksRequired, type P3RuleSet } from "./package3Core.ts";
import type { Package3Dose, Package3PlanState } from "./types.ts";

/**
 * Package 3 (docs/scientific-training/CP_SCIENTIFIC_PACKAGE3_DECISIONS.md): adaptive and cumulative progression
 * (long_run_progression, weekly_volume_progression, frequency_adjustment, progression_corridor).
 *
 * INTEGRATED, LOCKED. The server core (server.ts) builds every Package 3 recommendation and preview with this module from
 * its own data (`progressionOverview`, `previewProgression`, `previewProgressionReject`); the planner applies the confirmed
 * dose (planner.ts `package3`), the existing re-plan path of Package 2 (package2.ts `replan`) builds the next state and
 * revision.ts validates it ("peki-revision:p3-" entries). There is no second planning engine and no automatic change:
 * every step is a preview the user confirms or rejects (CAS, fingerprint, expiry, idempotency per request id).
 * Every entry point is locked unless the scientific policy is active, the context is the synthetic `test_only` context
 * (while PACKAGE3_DRAFT is a draft) and the SW-P3 approvals it needs are documented. Production: no approvals → locked.
 *
 * Rule sets (approval-bound, stored with each confirmed dose – see package3Core.ts):
 *   week ceiling  B-5 (× 1.05) by default; max(× 1.05, + 5 min) only with SW-P3-10 + MED-P3-1;
 *   long-run cap  distance protection by default (d30 × 1.1 AND l30 × 1.1 km at the fastest easy pace, absolute caps): a
 *                 5-min step that would cross it becomes a smaller whole-minute step; the time-based cap without the
 *                 personal km cap only with SW-P3-10 + MED-P3-2;
 *   tolerance     the 80 % week (SW-P3-11); normal deviations never remove load from any calculation – with SW-P3-11 +
 *                 MED-P3-3 only, a B-2 budget/spike signal caused solely by planned units run ≤ 10 % longer does not
 *                 block a Package 3 step (the signal itself and every B-2 reduction stay unchanged).
 *
 * Model (three states of a load change):
 *   one-off     – a single changed unit (existing LONG_RUN_STEP_CANDIDATE revision); never changes the regular dose.
 *   confirmed   – a confirmed P3 step changed the regular dose; it was not yet run and tolerated twice.
 *   adopted     – the step was reached and tolerated in two regular weeks: it belongs to the shared load state
 *                 (loadState.ts, R1–R3) without a separate adoption; the corridor moves up with it.
 * The corridor is computed from the EFFECTIVE basis (min(long-term, current), Package 2B), so the 200/80 problem cannot
 * return. All values are Coach Peki drafts [P]/[S], not scientific or medical approvals.
 */
export type P3ApprovalId = "SW-P3-01" | "SW-P3-02" | "SW-P3-03" | "SW-P3-04" | "SW-P3-05" | "SW-P3-06" | "SW-P3-07" | "SW-P3-08" | "SW-P3-09" | "SW-P3-10" | "SW-P3-11";
type Draft<T> = { readonly value: T; readonly approval: P3ApprovalId };
const d = <T>(value: T, approval: P3ApprovalId): Draft<T> => Object.freeze({ value, approval });

export const PACKAGE3_DRAFT = Object.freeze({
  status: "draft" as "draft" | "approved",
  /** Level-I start dose: plan the documented, tolerated weekly load (up to the effective basis, never above B-5) with up to
   *  three sessions of the smallest fitting W04 dose instead of a uniform intro dose that B-5 then cuts to two sessions. */
  beginnerFill: d(true, "SW-P3-01"),
  /** A confirmed step needs this many tolerated loading weeks at the current dose since the last step (protected weeks are
   *  skipped: they neither count nor break the series). */
  toleratedWeeksPerStep: d(P3_TOLERATED_WEEKS, "SW-P3-02"),
  /** Volume step: at most this share of the effective basis per step, always inside the B-5 headroom (never above it). */
  volumeStepRatio: d(0.05, "SW-P3-03"),
  /** Long-run step: min(5 min, 10 % of the regular long run), whole minutes, all caps (absolute, d30 × 1.1, l30 × 1.1 km at
   *  the fastest easy pace). Below one grid unit → no step. */
  longStep: d({ minutes: 5, ratio: 0.10, gridMinutes: 1 }, "SW-P3-04"),
  /** Frequency: one more session only with complete fulfilment and a free non-adjacent day; the session is financed by
   *  redistribution, the week may grow at most up to the effective basis (documented load), never above B-5.
   *  Reduction proposal below this completed-unit share over the last three loading weeks. */
  frequency: d({ minEasyMinutes: 20, reduceBelowCompletedShare: 0.75 }, "SW-P3-05"),
  /** Long-run share: in weeks with ≥ 3 sessions a step may not raise the share above the level value (E/X: the existing
   *  review hint H.longRunShareReview = 0.45; level I: 0.50, because 20 + 20 + 35 = 75 – the minimum E week – already has
   *  46.7 %, see the decision document §7); in a two-session week the relative share is not meaningful (≥ 50 % whenever long > easy) – there the long run may be at
   *  most this multiple of the easy session, and frequency comes first. */
  // Product heuristic [P]: the share limit protects against concentrating the week on one unit. Small-volume exception
  // (final validation): up to an absolute long run of 45 min the share may exceed the level value by at most
  // `floorShareTolerance` (5 percentage points; a 3-session beginner week 20/20/35 has 46.7 %, 20/20/44 has 52.4 %), never
  // more – so the exception is bounded, a week can never be concentrated on one unit (e.g. 15/15/45 = 60 % is refused). The
  // long-run cap (distance protection, absolute caps) and the week ceiling apply unchanged.
  longShare: d({ threePlusSessionsMax: { I: 0.50, E: 0.45, X: 0.45 } as Record<"I" | "E" | "X", number>, twoSessionLongToEasyMax: 1.5, absoluteFloorMinutes: 45, floorShareTolerance: 0.05 }, "SW-P3-06"),
  /** Repeated negative feedback (count in the last loading weeks) → reduce: undo the last not yet adopted step. */
  reduceOnNegative: d({ windowWeeks: 3, count: 2 }, "SW-P3-07"),
  /** Axis order by race distance and level (load model stage 2, R4/E4; no rotation). The first axis that fits every limit is
   *  taken: half marathon and marathon need the long run first and, once its share is used up, the volume that carries it;
   *  5 and 10 km need volume and frequency before the long run; level I first gets its third run. See axisOrderOf. */
  axisOrder: d({
    I: { short: ["frequency", "volume", "long"], long: ["frequency", "long", "volume"] },
    E: { short: ["volume", "frequency", "long"], long: ["long", "volume", "frequency"] },
    X: { short: ["volume", "frequency", "long"], long: ["long", "volume", "frequency"] },
  } as Record<"I" | "E" | "X", Record<"short" | "long", P3Axis[]>>, "SW-P3-08"),
  /** After this many basis reviews without adoption a stagnation hint is shown; nothing changes automatically. */
  stagnationReviews: d(3, "SW-P3-09"),
  /** Practical rule set (product decision of 24.12.2026, default): at low volumes an ABSOLUTE step instead of a purely
   *  relative one. Week ceiling max(effective × 1.05, effective + 5 min); personal long-run cap max(d30 × 1.1, d30 + 5 min)
   *  (km cap likewise: + 5 min at the fastest easy pace); a long-run step is + 5 min on the existing 5-min library grid.
   *  Above ~100 min/week (weekly) and ~50 min (long run) the relative limits are the larger ones and apply unchanged.
   *  5 min is a proposal, not a guaranteed minimum: a lower cap still stops the step. */
  practical: d({ absoluteStepMinutes: 5 }, "SW-P3-10"),
  /** Practical rule set: a "regular, tolerated" week = ≥ 80 % of the planned minutes, at most one missed unit, no negative
   *  feedback (exact 100 % fulfilment is no condition). Normal deviations (running up to 10 % longer/shorter than planned)
   *  trigger neither a week-budget review (B-3) nor a spike review for a planned unit within the P3 caps; a basis
   *  "lower" revision needs the 4-week share of done/planned minutes below 80 %. Pain, negative feedback, safety states,
   *  interruptions, deload and taper are unchanged. */
  tolerance: d({ doneShare: 0.8, maxMissed: 1, overPlan: 0.10, reviewLowerBelowShare: 0.8 }, "SW-P3-11"),
});
/** Separate medical decisions (MED-P3-1 week ceiling + 5 min, MED-P3-2 long run without the personal km cap, MED-P3-3
 *  normal-deviation tolerance against B-2 signals). Without them the existing protections apply unchanged. */
export type P3MedId = "MED-P3-1" | "MED-P3-2" | "MED-P3-3";
export type P3Approval = P3ApprovalId | P3MedId;
export const PACKAGE3_DOCUMENTED_APPROVALS: ReadonlySet<P3Approval> = new Set<P3Approval>();
/**
 * `scientific` gates the draft (only `test_only` may evaluate it while PACKAGE3_DRAFT is a draft). `package2` is the
 * Package 2 context of the same request (re-plan context, basis review coordination).
 */
export type Package3Context = { scientific: ScientificContext; approvals?: ReadonlySet<P3Approval>; package2?: Package2Context;
  /** Package 4 coordination: set by the server while an increase of intensity waits for a decision. */
  paceGrowthPending?: boolean;
  /** Stage-3 rules open for this request (stage3.ts; production: undefined). */
  stage3?: Stage3Rules };
export type P3Locked = { status: "locked"; missing: string[] };
export const P3_ALL_APPROVALS: readonly P3ApprovalId[] = ["SW-P3-01", "SW-P3-02", "SW-P3-03", "SW-P3-04", "SW-P3-05", "SW-P3-06", "SW-P3-07", "SW-P3-08", "SW-P3-09", "SW-P3-10", "SW-P3-11"];
export const P3_MED_DECISIONS: readonly P3MedId[] = ["MED-P3-1", "MED-P3-2", "MED-P3-3"];
/** The progression decision itself (SW-P3-10/11 and the MED decisions only change its limits). */
export const P3_DECISION_APPROVALS: readonly P3ApprovalId[] = ["SW-P3-02", "SW-P3-03", "SW-P3-04", "SW-P3-05", "SW-P3-06", "SW-P3-07", "SW-P3-08", "SW-P3-09"];

/**
 * Effective rule set of a request, derived from the documented approvals only (never from client input):
 * week/long – see package3Core.ts; step "absolute" (SW-P3-10: + 5 min proposal) or "relative" (min(5 min, 10 %));
 * tolerance "practical" (SW-P3-11: 80 % week, ≤ 1 missed unit) or "strict" (every unit, ≥ 90 %);
 * spikeTolerance (SW-P3-11 + MED-P3-3).
 */
export type P3Policy = P3RuleSet & { step: "absolute" | "relative"; tolerance: "practical" | "strict"; spikeTolerance: boolean; minLongStep?: number };
export function p3Policy(approvals?: ReadonlySet<P3Approval>, s3?: Stage3Rules): P3Policy {
  const has = (a: P3Approval) => (approvals ?? PACKAGE3_DOCUMENTED_APPROVALS).has(a);
  return {
    week: has("SW-P3-10") && has("MED-P3-1") ? "practical" : has("SW-P3-10") && s3?.stable ? "stable" : "b5",
    long: has("SW-P3-10") && has("MED-P3-2") ? "no_km_cap" : s3?.steps ? "own_pace" : "distance_protected",
    ...(s3?.steps ? { minLongStep: STAGE3_DRAFT.minLongStep } : {}),
    step: has("SW-P3-10") ? "absolute" : "relative",
    tolerance: has("SW-P3-11") ? "practical" : "strict",
    spikeTolerance: has("SW-P3-11") && has("MED-P3-3"),
  };
}
/** Named policies for simulations and tests: all SW approvals without the MED decisions (the integration default once SW
 *  decides), everything open (product proposal incl. MED-P3-1…3), and the strict first draft. */
export const P3_POLICIES = Object.freeze({
  protected: p3Policy(new Set<P3Approval>(P3_ALL_APPROVALS)),
  practical: p3Policy(new Set<P3Approval>([...P3_ALL_APPROVALS, ...P3_MED_DECISIONS])),
  strict: p3Policy(new Set<P3Approval>(P3_DECISION_APPROVALS)),
});

function locked(needed: readonly P3ApprovalId[], ctx: Package3Context): P3Locked | null {
  const missing: string[] = [];
  if (!scientificPolicyStatus(ctx.scientific).active) missing.push("SCIENTIFIC_POLICY");
  if (PACKAGE3_DRAFT.status === "draft" && ctx.scientific.mode !== "test_only") missing.push("DRAFT_NOT_ACTIVATABLE");
  const docs = ctx.approvals ?? PACKAGE3_DOCUMENTED_APPROVALS;
  for (const a of needed) if (!docs.has(a)) missing.push(a);
  return missing.length ? { status: "locked", missing } : null;
}

/** Whether the progression decision may be evaluated in this context (then it is the only source of dose steps). */
export const progressionUnlocked = (ctx: Package3Context) => locked(P3_DECISION_APPROVALS, ctx) === null;

// ---------------------------------------------------------------------------------------------------------------
// Dose, corridor, week summaries
// ---------------------------------------------------------------------------------------------------------------
export type P3Axis = "frequency" | "long" | "volume";
/** The regular week of the plan as P3 sees it: easy session minutes (descending), long-run minutes, quality minutes (kept). */
export type P3Dose = { easy: number[]; long: number | null; quality: number };
export type P3Reference = { level: BaseLevel; weekly: number | undefined; d30: number | undefined; l30: number | undefined };
export const doseMinutes = (x: P3Dose) => x.easy.reduce((s, m) => s + m, 0) + (x.long ?? 0) + x.quality;
export const doseRuns = (x: P3Dose) => x.easy.length + (x.long !== null ? 1 : 0) + (x.quality > 0 ? 1 : 0);
const capLevel = (l: BaseLevel): "I" | "E" | "X" => l === "X" ? "X" : l === "E" ? "E" : "I";
/** Effective weekly reference: the level-I planner default (75) when none is stored, exactly as planner.ts weeklyBase. */
export const referenceWeekly = (r: P3Reference) => p3ReferenceWeekly(r.level, r.weekly);

/** Week ceiling of the rule set (package3Core.ts). */
export const weekCeiling = (weekly: number, rule: P3RuleSet["week"] = "b5") => p3WeekCeiling(weekly, rule);
/** Practical rule set (SW-P3-11): a single run is a normal deviation, not a spike, when it is a planned unit run at most
 *  `overPlan` longer than planned and its distance stays within max(l30 × 1.1, l30 + 5 min at the fastest easy pace). */
export function toleratedDeviation(input: { runKm: number; runMinutes: number; plannedMinutes: number; l30Km: number | undefined; easyPaceMin: number }): boolean {
  const T = PACKAGE3_DRAFT.tolerance.value;
  // + 1 min: whole-minute rounding of recorded durations.
  if (input.runMinutes > input.plannedMinutes * (1 + T.overPlan) + 1) return false;
  if (input.l30Km === undefined) return true;
  return input.runKm <= Math.max(input.l30Km * H.personalDistanceFactor.value, input.l30Km + PACKAGE3_DRAFT.practical.value.absoluteStepMinutes * 60 / input.easyPaceMin) * (1 + T.overPlan) + 1e-6;
}

export type P3Corridor = { maintain: number; ceiling: number; longCap: number; longCapBy: "absolute" | "personal_duration" | "personal_distance" };
/** Corridor of the next week from the EFFECTIVE basis: lower bound (decline trigger of the review, SW-P2-04), week
 *  ceiling and long-run cap of the rule set (package3Core.ts). */
export function corridorOf(goal: GoalKey, ref: P3Reference, easyPace?: { min: number; max: number }, rules: P3RuleSet = P3_POLICIES.protected): P3Corridor | null {
  const weekly = referenceWeekly(ref);
  if (weekly === undefined) return null;
  const long = p3LongCap(goal, ref.level, { d30: ref.d30, l30: ref.l30 }, easyPace, rules.long);
  return { maintain: Math.round(weekly * 0.9 * 10) / 10, ceiling: Math.round(p3WeekCeiling(weekly, rules.week) * 10) / 10, longCap: Math.floor(long.cap * 10) / 10, longCapBy: long.by };
}

export type P3WeekFacts = {
  monday: string; protected: boolean; plannedMinutes: number; doneMinutes: number; units: number; completed: number; missed: number;
  /** Planned minutes of the completed units only (final validation: the 80 % of SW-P3-11 refer to what was run). */
  completedPlannedMinutes?: number;
  negative: boolean; longMinutes: number; runs: number;
  /** Completed units without feedback: their tolerance is unknown (no frequency evidence). */
  unrated?: number;
};
/** Facts of one complete Monday–Sunday week of the plan (planned units, linked activity minutes, feedback). */
export function weekFacts(plan: PekiPlan, monday: string, activityMinutes: (id: string) => number | undefined): P3WeekFacts {
  const container = plan.weeks.find((w) => pekiMondayOf(w.startsOn) === monday);
  const ws = workoutsOf(plan).filter((w) => pekiMondayOf(w.date) === monday && w.kind !== "race" && w.scientific);
  const isProtected = isProtectedWeek(plan, monday, container);
  const done = ws.filter((w) => w.status === "completed");
  return {
    monday, protected: isProtected,
    plannedMinutes: Math.round(ws.reduce((s, w) => s + w.scientific!.durationSeconds / 60, 0)),
    doneMinutes: Math.round(done.reduce((s, w) => s + (w.linkedActivityId ? activityMinutes(w.linkedActivityId) ?? 0 : 0), 0)),
    completedPlannedMinutes: Math.round(done.reduce((s, w) => s + w.scientific!.durationSeconds / 60, 0)),
    units: ws.length, completed: done.length, missed: ws.filter((w) => w.status === "missed").length,
    negative: ws.some((w) => w.feedback && negativeFeedback(w)),
    longMinutes: Math.max(0, ...ws.filter((w) => w.kind === "long").map((w) => w.scientific!.durationSeconds / 60)), runs: ws.length,
    unrated: done.filter((w) => !w.feedback).length,
  };
}
export { isProtectedWeek };

// ---------------------------------------------------------------------------------------------------------------
// Long-run stage (one-off / confirmed / adopted)
// ---------------------------------------------------------------------------------------------------------------
export type LongRunStage = "none" | "one_off" | "confirmed" | "adopted";
/**
 * Stage of the regular long run: `adopted` when the reference d30 covers it; `confirmed` when it is a regular P3 dose
 * with ≥ repeats tolerated, unconsumed executions at ≥ its duration; `one_off` when only single raised units exist.
 */
export function longRunStage(input: { regularLong: number | null; referenceD30: number | undefined; executions: Array<{ minutes: number; tolerated: boolean; consumed: boolean; oneOff: boolean }> }): LongRunStage {
  const { regularLong, referenceD30 } = input;
  if (regularLong === null) return "none";
  if (referenceD30 !== undefined && referenceD30 + 1e-6 >= regularLong) return input.executions.some((e) => e.oneOff && e.minutes > referenceD30 + 1e-6) ? "one_off" : "adopted";
  const fresh = input.executions.filter((e) => !e.oneOff && e.tolerated && !e.consumed && e.minutes + 1e-6 >= regularLong);
  if (fresh.length >= H.progressAfterToleratedOccurrences.value) return "confirmed";
  return input.executions.some((e) => e.oneOff) ? "one_off" : "confirmed";
}

// ---------------------------------------------------------------------------------------------------------------
// Start dose (level I) – SW-P3-01
// ---------------------------------------------------------------------------------------------------------------
const W04 = () => template("W04").variants.map((v) => totalSeconds(v.segments) / 60).sort((a, b) => a - b);
/**
 * Level-I start dose: long run as planned (≤ caps), up to `sessions − 1` easy sessions with the LARGEST W04 dose such that
 * the week stays ≤ the effective weekly reference (documented load; never above it, never above B-5). Fewer sessions only
 * when even the smallest dose does not fit. Returns null when nothing changes or the level is not I.
 */
export function beginnerStartDose(input: { ref: P3Reference; current: P3Dose; sessionsAvailable: number }, ctx: Package3Context): { dose: P3Dose; reasons: string[] } | P3Locked | null {
  const lock = locked(["SW-P3-01"], ctx);
  if (lock) return lock;
  if (capLevel(input.ref.level) !== "I" || input.ref.level === "R") return null;
  const weekly = referenceWeekly(input.ref)!;
  const long = input.current.long;
  const ladder = W04();
  const maxSessions = Math.min(3, input.sessionsAvailable);
  for (let easyCount = maxSessions - (long !== null ? 1 : 0); easyCount >= 1; easyCount--) {
    const budget = weekly - (long ?? 0);
    const per = ladder.filter((m) => m * easyCount <= budget + 1e-6).pop();
    if (per === undefined) continue;
    const dose: P3Dose = { easy: Array(easyCount).fill(per), long, quality: 0 };
    if (doseMinutes(dose) <= doseMinutes(input.current) + 1e-6 && doseRuns(dose) <= doseRuns(input.current)) return null;
    return { dose, reasons: [doseRuns(dose) > doseRuns(input.current) ? "START_DOSE_DOCUMENTED_FREQUENCY" : "START_DOSE_DOCUMENTED_LOAD"] };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Progression decision – one axis per confirmed step
// ---------------------------------------------------------------------------------------------------------------
export type P3DecisionKind = "maintain" | "develop_long" | "develop_volume" | "change_frequency" | "reduce" | "block";
export type P3Check = { axis: P3Axis; ok: boolean; reason: string; weekAfter?: number };
export type P3Decision = {
  status: "decided"; decision: P3DecisionKind; axis?: P3Axis; dose: P3Dose; reasons: string[]; blockers: string[];
  checks: P3Check[]; corridor: P3Corridor | null; evidenceWeeks: string[];
};
export type P3DecisionInput = {
  goal: GoalKey; ref: P3Reference; dose: P3Dose; easyPace?: { min: number; max: number };
  /** Complete weeks since plan start, most recent first. */
  weeks: P3WeekFacts[];
  /** Mondays of complete weeks since the last confirmed P3 step (or plan start). */
  sinceStep: string[];
  nextWeekProtected: boolean; freeNonAdjacentDay: boolean; sessionsAvailable: number;
  /** B-2 signal (safety state not normal or load signal) – reductions belong to the existing B-2 path. */
  loadSignal?: string;
  /** The dose before the last not yet adopted step (for a reduction). */
  previousDose?: P3Dose;
  /** Diagnostic sensitivity only: overrides the level's three-session share limit. */
  longShareMax?: number;
  /** Rule set; default: derived from the context's approvals (p3Policy). */
  policy?: P3Policy;
  /** Limit from the last four weeks actually run (H.recentLoadReturn) and the planned minutes of the current week. */
  recentLoad?: { limit: number; planned: number };
  /** Weeks before this Monday were already the reason of a confirmed reduction (evidence.ts reductionAnsweredUntil). */
  reductionsAnsweredUntil?: string;
  /** Growth axes whose step would not reach the plan (see progressionReview). */
  unrealisable?: P3Axis[];
  /** Tolerated weeks required for this step (default PACKAGE3_DRAFT.toleratedWeeksPerStep; after a reduction more). */
  toleratedWeeksRequired?: number;
  /** Stage 3: a rebuild after a healthy break is running (the basis review leads it). */
  rebuilding?: boolean;
  /** Weekly minutes carried twice in this plan before (SW-S3-4). */
  carriedBefore?: number;
};

const EASY_GRID = (level: "I" | "E" | "X") => {
  const ids = level === "I" ? ["W04"] : ["W04", "W05"];
  const set = new Set(ids.flatMap((id) => template(id).variants.map((v) => totalSeconds(v.segments) / 60)));
  return [...set].filter((m) => m >= H.easyMinutesRange.value[level][0] && m <= H.easyMinutesRange.value[level][1]).sort((a, b) => a - b);
};
const MAX_RUNS: Record<"I" | "E" | "X", number> = { I: 3, E: 5, X: 6 };

/**
 * SW-P3-06 for weeks with ≥ 3 sessions (one rule, used by the decision and the regression tests): a long run of `long`
 * minutes in a week of `week` minutes is allowed when its share stays within the level value, or does not rise above the
 * current share, or – small volumes – the long run is at most 45 min and the share at most 5 percentage points above the
 * level value.
 */
export function longShareAllowed(long: number, week: number, shareMax: number, currentShare = 0): boolean {
  const L = PACKAGE3_DRAFT.longShare.value, share = week > 0 ? long / week : 1;
  return share <= shareMax + 1e-9 || share <= currentShare + 1e-9 || (long <= L.absoluteFloorMinutes + 1e-6 && share <= shareMax + L.floorShareTolerance + 1e-9);
}

export function progressionDecision(input: P3DecisionInput, ctx: Package3Context): P3Decision | P3Locked {
  const lock = locked(P3_DECISION_APPROVALS, ctx);
  if (lock) return lock;
  const P = PACKAGE3_DRAFT;
  const lvl = capLevel(input.ref.level);
  const policy = input.policy ?? p3Policy(ctx.approvals, ctx.stage3);
  const T = P.tolerance.value;
  const corridor = corridorOf(input.goal, input.ref, input.easyPace, policy);
  const out = (decision: P3DecisionKind, dose: P3Dose, reasons: string[], blockers: string[] = [], checks: P3Check[] = [], axis?: P3Axis, evidenceWeeks: string[] = []): P3Decision =>
    ({ status: "decided", decision, ...(axis ? { axis } : {}), dose, reasons, blockers, checks, corridor, evidenceWeeks });
  const cur = input.dose;
  const loading = input.weeks.filter((w) => !w.protected);
  // Tolerated weeks before a step: 2 (SW-P3-02); after a reduction 4 [P] – no step/reduce oscillation on the same dose.
  const need = input.toleratedWeeksRequired ?? P.toleratedWeeksPerStep.value;
  // A reduction returns to the dose before the last step – only when that dose is lower in every respect (after a
  // lowered basis the current dose may already be below it: then the reduction runs through the B-2 adaptation).
  const back = input.previousDose && doseMinutes(input.previousDose) <= doseMinutes(cur) + 1e-6 && doseRuns(input.previousDose) <= doseRuns(cur)
    && (input.previousDose.long ?? 0) <= (cur.long ?? 0) + 1e-6 ? input.previousDose : cur;
  // 1) Safety first (existing B-2 path): no growth, report a reduction.
  //    A missing check-in blocks growth but is no reason to take a tolerated step back (load model stage 2, R2).
  if (input.loadSignal === "SAFETY_unknown") return out("maintain", cur, ["CHECK_IN_MISSING"], ["B-2:SAFETY_unknown"]);
  if (input.loadSignal) return out("reduce", back, ["B2_LOAD_SIGNAL"], ["B-2:" + input.loadSignal]);
  if (input.ref.level === "R") return out("block", cur, ["R_PATH_ONLY"], ["R_PATH"]);
  if (input.rebuilding) return out("maintain", cur, ["REBUILD_RUNNING"], ["REBUILD_RUNNING"]);
  const negatives = loading.slice(0, P.reduceOnNegative.value.windowWeeks).filter((w) => w.negative).length;
  if (negatives >= P.reduceOnNegative.value.count) return out("reduce", back, ["REPEATED_NEGATIVE_FEEDBACK"], ["NEGATIVE_FEEDBACK"]);
  // 2) Partial fulfilment: fewer sessions (redistributed) instead of more load.
  const last3 = loading.filter((w) => !input.reductionsAnsweredUntil || w.monday >= input.reductionsAnsweredUntil).slice(0, 3);
  const share = last3.length ? last3.reduce((s, w) => s + w.completed, 0) / Math.max(1, last3.reduce((s, w) => s + w.units, 0)) : 1;
  if (last3.length === 3 && share < P.frequency.value.reduceBelowCompletedShare && doseRuns(cur) > 2) {
    const fewer = redistributeFewer(cur, lvl);
    if (fewer) return out("change_frequency", fewer, ["LOW_FULFILMENT_FREQUENCY_DOWN"], [], [], "frequency");
  }
  if (input.nextWeekProtected) return out("maintain", cur, ["PROTECTED_WEEK"], ["B-2/F-6:PROTECTED_WEEK"]);
  if (loading[0]?.negative) return out("block", cur, ["NEGATIVE_FEEDBACK_RECENT"], ["NEGATIVE_FEEDBACK"]);
  // 3) Tolerated, complete weeks at the current dose since the last step (B-4 analogue: weeks used by a step never count again).
  const since = new Set(input.sinceStep);
  const series: P3WeekFacts[] = [];
  for (const w of input.weeks) {
    if (!since.has(w.monday)) break;
    if (w.protected) continue;
    // Practical tolerance (SW-P3-11, draft): at most one unit not run (missed or left open) and the units that were run
    // reached ≥ 80 % of their planned minutes. Final validation: before, the 80 % referred to the whole week, so in a
    // week of 2–4 runs a single missed unit always failed and the documented "at most one missed unit" never applied.
    const notRun = Math.max(w.missed, w.units - w.completed);
    const regular = policy.tolerance === "practical" ? notRun <= T.maxMissed && w.completed >= 1 && w.doneMinutes >= T.doneShare * (w.completedPlannedMinutes ?? w.plannedMinutes)
      : w.completed === w.units && w.doneMinutes >= 0.9 * w.plannedMinutes;
    if (w.units === 0 || w.negative || !regular) break;
    series.push(w);
  }
  // R9: growth starts from what was really run. While the current week is itself above 110 % of the last four weeks, or the
  // step would lead there, the existing dose comes first (same limit as the plan check, H.recentLoadReturn).
  const recent = input.recentLoad;
  if (recent && recent.planned > recent.limit + 1e-6) return out("maintain", cur, ["RECENT_LOAD_LIMIT"], ["RECENT_LOAD_LIMIT"]);
  if (series.length < need) return out("maintain", cur, ["NEEDS_TOLERATED_WEEKS"], ["P3:TOLERATED_WEEKS " + series.length + "/" + need]);
  const evidence = series.slice(0, need).map((w) => w.monday);
  // Frequency evidence is judged separately from the tolerance above: another run per week needs weeks in which the
  // previous frequency was really run (every unit completed and tolerated). The other axes keep the practical tolerance.
  const fullOver = (n: number) => series.slice(0, n).every((w) => w.completed === w.units && w.missed === 0 && w.units >= doseRuns(cur) && !w.unrated);
  const fullFrequency = fullOver(need);
  if (!corridor) return out("block", cur, ["NO_REFERENCE"], ["NO_REFERENCE"]);
  const weekly = referenceWeekly(input.ref)!;
  /** SW-S3-4: tolerated weeks a week of `after` minutes needs (all other rule sets: `need`). */
  const needFor = (after: number) => policy.week === "stable" ? stableWeeksRequired(weekly, after, input.carriedBefore ?? 0, need) : need;
  const evidenceFor = (after: number) => series.slice(0, needFor(after)).map((w) => w.monday);
  const before = doseMinutes(cur);
  const grid = EASY_GRID(lvl);
  const checks: P3Check[] = [];
  // Corridor return (level I, SW-P3-01): a regular week below the corridor floor (e.g. after the planner trimmed a session or
  // after a confirmed decline) is filled back up to the effective basis – documented load, never above B-5 – before any
  // growth axis is considered.
  if (lvl === "I" && before < corridor.maintain - 1e-6) {
    const maxEasy = Math.min(3, input.sessionsAvailable) - (cur.long !== null ? 1 : 0) - (cur.quality > 0 ? 1 : 0);
    let fill: P3Dose | null = null;
    for (let n = Math.max(cur.easy.length, 1); n <= maxEasy; n++) {
      if (n > cur.easy.length && (!fullFrequency || !input.freeNonAdjacentDay)) break;
      // Documented load first; when n library units do not fit into it, the week ceiling (never above it).
      const perOf = (limit: number) => grid.filter((m) => m * n <= limit - (cur.long ?? 0) - cur.quality + 1e-6).pop();
      const p0 = perOf(weekly);
      const per = p0 !== undefined && p0 >= P.frequency.value.minEasyMinutes ? p0 : perOf(corridor.ceiling);
      if (per === undefined || per < P.frequency.value.minEasyMinutes) continue;
      const cand: P3Dose = { easy: Array(n).fill(per), long: cur.long, quality: cur.quality };
      if (doseMinutes(cand) > before + 1e-6 && doseMinutes(cand) <= corridor.ceiling + 1e-6 && (!fill || doseMinutes(cand) >= doseMinutes(fill))) fill = cand;
    }
    if (fill && series.length >= needFor(doseMinutes(fill)) && (doseRuns(fill) <= doseRuns(cur) || fullOver(needFor(doseMinutes(fill))))) return out(doseRuns(fill) > doseRuns(cur) ? "change_frequency" : "develop_volume", fill, ["CORRIDOR_RETURN"], [], [{ axis: "volume", ok: true, reason: "CORRIDOR_RETURN", weekAfter: doseMinutes(fill) }], doseRuns(fill) > doseRuns(cur) ? "frequency" : "volume", policy.week === "stable" ? evidenceFor(doseMinutes(fill)) : evidence);
    checks.push({ axis: "volume", ok: false, reason: fill ? "NEEDS_STABLE_WEEKS " + series.length + "/" + needFor(doseMinutes(fill)) : "CORRIDOR_RETURN_BELOW_LIBRARY_MINIMUM" });
  }
  // SW-S3-4: below three runs per week the third easy run comes first; it may take the place of the one quality unit.
  const few = policy.week === "stable" && doseRuns(cur) < Math.min(STAGE3_DRAFT.stable.minRuns, input.sessionsAvailable);
  const order = axisOrderOf(input.goal, lvl, cur);
  for (const axis of few ? [...order].sort((a, b) => Number(b === "frequency") - Number(a === "frequency")) : order) {
    const next: P3Dose = { easy: [...cur.easy], long: cur.long, quality: cur.quality };
    if (input.unrealisable?.includes(axis)) { checks.push({ axis, ok: false, reason: "STEP_NOT_IN_PLAN" }); continue; }
    if (axis === "frequency") {
      if (doseRuns(cur) >= Math.min(MAX_RUNS[lvl], input.sessionsAvailable)) { checks.push({ axis, ok: false, reason: lvl === "I" && doseRuns(cur) >= 3 ? "I_MAX_RUNS" : "ALL_TRAINING_DAYS_USED" }); continue; }
      if (!input.freeNonAdjacentDay) { checks.push({ axis, ok: false, reason: "NO_FREE_RECOVERY_DAY" }); continue; }
      if (!fullFrequency) { checks.push({ axis, ok: false, reason: "FREQUENCY_NOT_COMPLETED" }); continue; }
      // Redistribution: the new session is financed from the existing easy minutes; the week may grow at most up to the
      // effective basis (documented load) and never above the corridor ceiling.
      const swap = few && next.quality > 0;
      if (swap) next.quality = 0;
      let budget = Math.min(corridor.ceiling, Math.max(before, weekly)) - (next.long ?? 0) - next.quality;
      const n = next.easy.length + (swap ? 2 : 1);
      // Low volumes: when n units of the library minimum do not fit into the documented load, the week ceiling decides
      // (B-5 by default) – the step stays within the corridor.
      if ((grid.filter((m) => m * n <= budget + 1e-6).pop() ?? 0) < P.frequency.value.minEasyMinutes) budget = corridor.ceiling - (next.long ?? 0) - next.quality;
      const per = grid.filter((m) => m * n <= budget + 1e-6).pop();
      if (per === undefined || per < P.frequency.value.minEasyMinutes) { checks.push({ axis, ok: false, reason: "FREQUENCY_UNITS_BELOW_MINIMUM" }); continue; }
      let rest = budget - per * n;
      next.easy = Array(n).fill(per);
      for (let i = 0; i < n; i++) {
        const up = grid.filter((m) => m > next.easy[i] && m - next.easy[i] <= rest + 1e-6).pop();
        if (up !== undefined) { rest -= up - next.easy[i]; next.easy[i] = up; }
      }
    } else if (axis === "volume") {
      // SW-S3-4: below three runs the plan holds an easy run in place of the quality unit; it grows like one.
      if (few && !next.easy.length && next.quality > 0) { next.easy = [next.quality]; next.quality = 0; }
      const stepMax = policy.step === "absolute" ? Math.max(P.practical.value.absoluteStepMinutes, weekly * P.volumeStepRatio.value) : weekly * P.volumeStepRatio.value;
      const room = Math.min(corridor.ceiling, before + stepMax) - before;
      let grown = false;
      // The whole confirmed step (≤ 5 %) in library units, shortest easy run first.
      for (let rest = room; ;) {
        const at = next.easy.map((m, i) => ({ i, up: grid.find((g) => g > m + 1e-6 && g - m <= rest + 1e-6), m })).filter((x) => x.up !== undefined)
          // SW-S3-4: without a long run one unit is developed to 30 min first (the later long run); otherwise the shortest.
          .sort((a, b) => policy.week === "stable" && cur.long === null && !next.easy.some((m) => m >= STAGE3_DRAFT.stable.longFromEasy) ? b.m - a.m : a.m - b.m)[0];
        if (!at) break;
        rest -= at.up! - at.m; next.easy[at.i] = at.up!; grown = true;
      }
      if (!grown) { checks.push({ axis, ok: false, reason: !next.easy.length ? "NO_EASY_SESSION" : next.easy.every((m) => m >= grid[grid.length - 1]) ? "EASY_AT_MAXIMUM" : room < 5 - 1e-6 ? "B5_HEADROOM_BELOW_GRID" : "B5_WEEK_BUDGET" }); continue; }
      next.easy.sort((a, b) => b - a);
    } else {
      if (cur.long === null) {
        // SW-S3-4: a tolerated easy run of 30 min becomes the long run of the week; minutes and runs stay.
        const from = STAGE3_DRAFT.stable.longFromEasy, at = next.easy.indexOf(from);
        if (policy.week !== "stable" || at < 0 || next.easy.length < 2 || corridor.longCap < from) { checks.push({ axis, ok: false, reason: "NO_LONG_RUN" }); continue; }
        next.easy.splice(at, 1);
        checks.push({ axis, ok: true, reason: "LONG_RUN_FROM_EASY", weekAfter: before });
        return out("develop_long", { ...next, long: from }, ["STEP_LONG"], [], checks, axis, evidence);
      }
      const S = P.longStep.value;
      // + 5 min proposal (SW-P3-10) or min(5 min, 10 %); never above the long-run cap: under distance protection the step
      // becomes smaller (whole-minute W07 units up to 45 min), it never crosses the personal distance limit.
      const step = policy.step === "absolute" ? P3_ABSOLUTE_STEP_MINUTES : Math.max(S.gridMinutes, Math.min(S.minutes, Math.floor(cur.long * S.ratio)));
      const capped = Math.floor(Math.min(cur.long + step, corridor.longCap) + 1e-6);
      const headroom = Math.floor(corridor.ceiling - before + 1e-6);
      // E5: the longer long run and the week it makes longer are one step, inside the same week ceiling.
      let target = Math.min(capped, cur.long + Math.max(0, headroom));
      // Long-run share (SW-P3-06): ≥ 3 sessions → never raise the share above the review hint; 2 sessions → long ≤ k × easy.
      const runs = doseRuns(cur);
      const curLong = cur.long;
      const shareMax = input.longShareMax ?? P.longShare.value.threePlusSessionsMax[lvl];
      const shareOk = (t: number) => runs >= 3 ? longShareAllowed(t, before - curLong + t, shareMax, curLong / before)
        : few && !cur.easy.length ? t <= cur.quality * P.longShare.value.twoSessionLongToEasyMax + 1e-6 : !cur.easy.length || t <= Math.max(...cur.easy) * P.longShare.value.twoSessionLongToEasyMax + 1e-6;
      while (target > cur.long && !shareOk(target)) target -= 1;
      if (policy.step === "absolute") target = longStepTarget(cur.long, target) ?? cur.long;
      // SW-S3-3: a step below 3 min is held, never saved up.
      if (policy.minLongStep && target > cur.long && target < cur.long + policy.minLongStep - 1e-6) { checks.push({ axis, ok: false, reason: "LONG_STEP_TOO_SMALL" }); continue; }
      const available = availableLong(lvl, target, policy);
      if (capped <= cur.long) { checks.push({ axis, ok: false, reason: "LONG_RUN_CAP:" + corridor.longCapBy }); continue; }
      if (headroom <= 0) { checks.push({ axis, ok: false, reason: "B5_WEEK_BUDGET" }); continue; }
      if (target <= cur.long) { checks.push({ axis, ok: false, reason: "LONG_SHARE_RULE" }); continue; }
      if (available === null || available <= cur.long) { checks.push({ axis, ok: false, reason: "LONG_GRID_NOT_IN_LIBRARY" }); continue; }
      next.long = available;
    }
    const after = doseMinutes(next);
    if (after > corridor.ceiling + 1e-6) { checks.push({ axis, ok: false, reason: "B5_WEEK_BUDGET", weekAfter: after }); continue; }
    if (recent && after > recent.limit + 1e-6) { checks.push({ axis, ok: false, reason: "RECENT_LOAD_LIMIT", weekAfter: after }); continue; }
    if (series.length < needFor(after)) { checks.push({ axis, ok: false, reason: "NEEDS_STABLE_WEEKS " + series.length + "/" + needFor(after), weekAfter: after }); continue; }
    if (axis === "frequency" && !fullOver(needFor(after))) { checks.push({ axis, ok: false, reason: "FREQUENCY_NOT_COMPLETED" }); continue; }
    checks.push({ axis, ok: true, reason: "WITHIN_CORRIDOR", weekAfter: after });
    const kind: P3DecisionKind = axis === "long" ? "develop_long" : axis === "volume" ? "develop_volume" : "change_frequency";
    return out(kind, next, ["STEP_" + axis.toUpperCase()], [], checks, axis, evidenceFor(after));
  }
  const blockers = [...new Set(checks.map((c) => c.reason))];
  if (blockers.some((b) => b.startsWith("NEEDS_STABLE_WEEKS"))) return out("maintain", cur, ["NEEDS_TOLERATED_WEEKS"], ["P3:TOLERATED_WEEKS " + blockers.find((b) => b.startsWith("NEEDS_STABLE_WEEKS"))!.split(" ")[1]], checks);
  return out("block", cur, ["NO_AXIS_AVAILABLE"], blockers, checks);
}
/**
 * R4/E4: the axes in the order the race goal needs them. Once a half marathon or marathon runner already has the long run
 * the capacity check asks for but not the weekly minutes, the volume comes first (actual need, never a forced target).
 */
export function axisOrderOf(goal: GoalKey, level: "I" | "E" | "X", dose: P3Dose): readonly P3Axis[] {
  const order = PACKAGE3_DRAFT.axisOrder.value[level][goal === "hm" || goal === "m" ? "long" : "short"];
  const need = PACKAGE1_PROPOSALS.capacity[goal];
  const volumeFirst = need && (dose.long ?? 0) >= need.longRunMinutes && doseMinutes(dose) < need.weeklyMinutes;
  return volumeFirst ? [...order].sort((a, b) => Number(b === "volume") - Number(a === "volume")) : order;
}

/** Long-run units of a rule set: distance protection → whole minutes on every level (P2 library version, SW-P3-04, E3);
 *  without the personal km cap (MED-P3-2) → the regular 5-min grid only. */
export function longList(level: "I" | "E" | "X", rules: Pick<P3RuleSet, "long"> = P3_POLICIES.protected): Array<{ id: string; key: string; seconds: number; version?: string }> {
  return p3LongList(level, rules.long !== "no_km_cap");
}
/** Largest long-run duration of the library ≤ target. */
export function availableLong(level: "I" | "E" | "X", target: number, rules: Pick<P3RuleSet, "long"> = P3_POLICIES.protected): number | null {
  const ok = longList(level, rules).filter((v) => v.seconds <= target * 60 + 1e-6);
  return ok.length ? ok[ok.length - 1].seconds / 60 : null;
}
function redistributeFewer(cur: P3Dose, lvl: "I" | "E" | "X"): P3Dose | null {
  if (!cur.easy.length) return null;
  const grid = EASY_GRID(lvl);
  const easy = [...cur.easy].sort((a, b) => b - a);
  let freed = easy.pop()!;
  for (let i = 0; i < easy.length && freed > 0; i++) {
    const up = grid.filter((m) => m > easy[i] && m - easy[i] <= freed).pop();
    if (up !== undefined) { freed -= up - easy[i]; easy[i] = up; }
  }
  return { easy, long: cur.long, quality: cur.quality };
}

/**
 * Fits a confirmed dose into a (possibly lowered) corridor after a confirmed basis revision: long run ≤ the long-run cap,
 * week ≤ the B-5 ceiling (easy sessions shortened first, then fewer sessions). Never raises anything.
 */
export function fitDose(dose: P3Dose, goal: GoalKey, ref: P3Reference, easyPace?: { min: number; max: number }, rules: P3RuleSet = P3_POLICIES.protected): P3Dose {
  const corridor = corridorOf(goal, ref, easyPace, rules);
  if (!corridor) return dose;
  if (doseMinutes(dose) <= corridor.ceiling + 1e-6 && (dose.long ?? 0) <= corridor.longCap + 1e-6) return dose;
  return bestFit(dose, capLevel(ref.level), corridor.ceiling, corridor.longCap, "more_sessions");
}

/**
 * Heaviest week built from the dose's own units that stays ≤ `target`: long run never longer than `longMax` and the regular
 * one, easy sessions never longer than their regular dose, never more sessions. Ties: `prefer` decides between more
 * sessions (keep frequency, shorten durations) and fewer sessions.
 */
export function bestFit(dose: P3Dose, level: "I" | "E" | "X", target: number, longMax: number, prefer: "more_sessions" | "fewer_sessions"): P3Dose {
  const grid = EASY_GRID(level);
  const longs: Array<number | null> = [null, ...(dose.long === null ? [] : longList(level).map((v) => v.seconds / 60).filter((m) => m <= Math.min(dose.long!, longMax) + 1e-6))];
  const easy = [...dose.easy].sort((a, b) => b - a);
  let best: P3Dose = { easy: [], long: null, quality: dose.quality };
  const better = (c: P3Dose) => {
    const dc = doseMinutes(c), db = doseMinutes(best);
    if (prefer === "more_sessions") return doseRuns(c) > doseRuns(best) || (doseRuns(c) === doseRuns(best) && dc > db + 1e-6);
    return dc > db + 1e-6 || (Math.abs(dc - db) < 1e-6 && doseRuns(c) < doseRuns(best));
  };
  for (const long of longs) {
    for (let n = easy.length; n >= 0; n--) {
      const room = target - dose.quality - (long ?? 0) + 1e-6;
      if (room < 0) continue;
      const sizes = easy.slice(0, n).map((m) => grid.filter((g) => g <= m).pop() ?? grid[0]);
      while (sizes.reduce((a, b) => a + b, 0) > room && sizes.some((m) => grid.some((g) => g < m))) {
        const i = sizes.indexOf(Math.max(...sizes)); const lower = grid.filter((g) => g < sizes[i]).pop(); if (lower === undefined) break; sizes[i] = lower;
      }
      if (sizes.reduce((a, b) => a + b, 0) > room) continue;
      const cand: P3Dose = { easy: sizes, long, quality: dose.quality };
      if (better(cand)) best = cand;
    }
  }
  return best;
}
/** Deload dose: the heaviest week from the regular units ≤ (1 − H.deloadReduction) × the regular week (fewer sessions on ties). */
export const deloadDose = (dose: P3Dose, level: "I" | "E" | "X") => bestFit(dose, level, doseMinutes(dose) * (1 - H.deloadReduction.value), Infinity, "fewer_sessions");

/** The regular dose of the first future loading week of a plan (from `from`). */
export function doseOfPlan(plan: PekiPlan, from: string): P3Dose | null {
  const mondays = [...new Set(workoutsOf(plan).filter((w) => w.date >= from).map((w) => pekiMondayOf(w.date)))].sort();
  for (const m of mondays) {
    if (isProtectedWeek(plan, m)) continue;
    const ws = workoutsOf(plan).filter((w) => pekiMondayOf(w.date) === m && w.scientific && w.kind !== "race");
    if (!ws.length) continue;
    const long = ws.find((w) => w.kind === "long" && w.scientific!.templateId !== "W21");
    return {
      easy: ws.filter((w) => w.kind === "easy").map((w) => w.scientific!.durationSeconds / 60).sort((a, b) => b - a),
      long: long ? long.scientific!.durationSeconds / 60 : null,
      quality: ws.filter((w) => w !== long && w.kind !== "easy").reduce((s, w) => s + w.scientific!.durationSeconds / 60, 0),
    };
  }
  return null;
}
export type { PlannedWorkout };

// ---------------------------------------------------------------------------------------------------------------
// Integration: recommendation, preview, rejection, overview (server-built; the browser never sends a dose)
// ---------------------------------------------------------------------------------------------------------------
/** What Coach Peki recommends (user-facing in DE/EN; result codes only here). */
export type P3Recommendation = "extend_long" | "raise_volume" | "change_frequency" | "maintain" | "reduce";
export type P3Adoption = "none" | "pending" | "adopted";
export type P3Review = {
  status: "review"; today: string; effectiveFrom: string;
  recommendation: P3Recommendation; decision: P3DecisionKind | "start"; axis?: P3Axis;
  doseBefore: Package3Dose; doseAfter: Package3Dose; previewable: boolean;
  reasons: string[]; blockers: string[]; corridor: P3Corridor | null; policy: P3Policy;
  evidenceUnits: string[]; toleratedWeeks: number; adoption: P3Adoption;
  /** A B-2 budget/spike signal that did not block the step because only planned units were run ≤ 10 % longer (MED-P3-3). */
  toleratedSignal?: string;
};
const RECOMMENDATION: Record<P3DecisionKind, P3Recommendation> = {
  develop_long: "extend_long", develop_volume: "raise_volume", change_frequency: "change_frequency", maintain: "maintain", block: "maintain", reduce: "reduce",
};
const round1 = (v: number) => Math.round(v * 10) / 10;
/** Stored form of a dose (planner input): level I keeps the W04 minutes per easy unit; E/X weekly minutes and runs. */
export const toStoredDose = (dose: P3Dose, level: BaseLevel): Package3Dose => ({
  level: capLevel(level), easy: [...dose.easy].sort((a, b) => b - a), long: dose.long, weeklyMinutes: round1(doseMinutes(dose)), runs: doseRuns(dose),
});
export const fromStoredDose = (d: Package3Dose): P3Dose => {
  const quality = Math.max(0, round1(d.weeklyMinutes - d.easy.reduce((s, m) => s + m, 0) - (d.long ?? 0)));
  return { easy: [...d.easy], long: d.long, quality };
};
const sameDose = (a: Package3Dose, b: Package3Dose) => JSON.stringify(a) === JSON.stringify(b);

/** Planner options of a stored Package 3 state under the plan's effective basis (package3Core.ts). */
export const plannerOptionsOf = (state: Package3PlanState, goal: GoalKey, ref: P3Reference, easyPace: { min: number; max: number } | undefined) =>
  p3PlannerOptions(state, goal, ref.level, ref, easyPace);

/** Day of the last rejected Package 3 proposal (append-only rejection entries). */
export function lastRejection(plan: PekiPlan): string | null {
  return (plan.adjustments ?? []).filter((a) => String(a.id).startsWith(P3_REJECT_ENTRY)).map((a) => pekiLocalDay(a.createdAt) ?? "").sort().pop() ?? null;
}

/**
 * B-2 signal for a Package 3 step. Without MED-P3-3 every signal blocks growth. With SW-P3-11 + MED-P3-3 a week-budget or
 * spike signal does not block it when every run of the last 7 days is a planned, completed unit run at most 10 % longer
 * than planned (distance within the tolerance) and the week stays ≤ max(ceiling, planned × 1.1). The load itself is never
 * reduced: unplanned runs, longer runs and every other signal (negative feedback, safety states) keep blocking.
 */
function stepSignal(state: SavedPekiState, activities: Activity[], now: string, readiness: PekiReadiness | undefined, policy: P3Policy, corridor: P3Corridor | null, ref: P3Reference, s3?: Stage3Rules): { signal: string | null; tolerated?: string } {
  const b2 = b2Context(state, activities, now, readiness, s3);
  if (b2.safety.state !== "normal") return { signal: "SAFETY_" + b2.safety.state };
  const signal = b2.loadSignal;
  if (!signal || !policy.spikeTolerance || (signal !== "WEEK_BUDGET_REVIEW" && signal !== "DISTANCE_SPIKE_REVIEW")) return { signal };
  const plan = state.plan;
  const today = pekiLocalDay(now)!;
  const from = pekiAddDays(today, -6);
  const easyMin = plan.scientific?.pace.easyBand?.min;
  const { runs: recent, byId } = canonicalRuns(activities, from, today);
  const linked = new Map(workoutsOf(plan).filter((w) => w.linkedActivityId).map((w) => [byId.get(w.linkedActivityId!)?.id ?? w.linkedActivityId!, w]));
  let planned = 0, done = 0;
  for (const a of recent) {
    const w = linked.get(a.id);
    if (a.trainingOnly || !w || w.status !== "completed" || !w.scientific || easyMin === undefined) return { signal };
    planned += w.scientific.durationSeconds / 60; done += a.minutes;
    if (!toleratedDeviation({ runKm: a.km ?? 0, runMinutes: a.minutes, plannedMinutes: w.scientific.durationSeconds / 60, l30Km: ref.l30, easyPaceMin: easyMin })) return { signal };
  }
  if (done > Math.max(corridor?.ceiling ?? 0, planned * (1 + PACKAGE3_DRAFT.tolerance.value.overPlan)) + 1e-6) return { signal };
  return { signal: null, tolerated: signal };
}

/**
 * Coach Peki's recommendation for the next week (pure, read-only). Requires the decision approvals (SW-P3-02…09); the
 * level-I start dose additionally SW-P3-01. Order: locks → basis review first (Package 2 coordination) → rejection of the
 * same week → start dose → progression decision (safety, negative feedback, fulfilment, protected week, tolerated
 * weeks, corridor return, one axis).
 */
export function progressionReview(input: P3Input, ctx: Package3Context): P3Review | P3Locked | null {
  const unrealisable: P3Axis[] = [];
  for (;;) {
    const review = reviewStep(input, ctx, unrealisable);
    if (!review || review.status === "locked" || !review.previewable || !review.axis || !isGrowthStep(review) || unrealisable.includes(review.axis)) return review;
    // The step must reach the plan the runner gets; otherwise its axis is left out and the next one is judged.
    const built = replanStep({ ...input, requestId: "step-check" }, review, ctx);
    if (!built.ok || stepReachesPlan(input.state.plan, built.next.plan, review.effectiveFrom, review.axis)) return review;
    unrealisable.push(review.axis);
  }
}
type P3Input = { state: SavedPekiState; activities: Activity[]; now: string; readiness?: PekiReadiness };
const isGrowthStep = (r: P3Review) => r.decision === "develop_long" || r.decision === "develop_volume" || (r.decision === "change_frequency" && r.doseAfter.runs > r.doseBefore.runs);
function reviewStep(input: P3Input, ctx: Package3Context, unrealisable: P3Axis[]): P3Review | P3Locked | null {
  const lock = locked(P3_DECISION_APPROVALS, ctx);
  if (lock) return lock;
  const plan = input.state.plan;
  const sci = plan.scientific;
  const today = pekiLocalDay(input.now);
  const goal = goalKey(plan.profile.distanceKm);
  if (!sci || !today || !goal) return null;
  const policy = p3Policy(ctx.approvals, ctx.stage3);
  const effectiveFrom = pekiAddDays(pekiMondayOf(today), 7);
  // The shared load state is the reference (loadState.ts): a step that was run and tolerated twice belongs to it.
  const eff = effectiveBasis(loadState(plan, input.activities, today).basis);
  const ref: P3Reference = { level: eff.level, weekly: eff.weeklyMinutes, d30: eff.d30Minutes, l30: eff.l30Km };
  const lvl = capLevel(eff.level);
  const stored = sci.package3;
  const planDose = doseOfPlan(plan, effectiveFrom) ?? { easy: [], long: null, quality: 0 };
  const cur: P3Dose = stored && stored.dose.level === lvl ? fromStoredDose(stored.dose) : planDose;
  const doseBefore = toStoredDose(cur, eff.level);
  const corridor = corridorOf(goal, ref, sci.pace.easyBand, policy);
  const weekly = referenceWeekly(ref);
  const adoption: P3Adoption = !stored ? "none" : weekly !== undefined && doseMinutes(cur) > weekly + 1e-6 || (cur.long ?? 0) > (ref.d30 ?? Infinity) + 1e-6 ? "pending" : "adopted";
  const base = { status: "review" as const, today, effectiveFrom, doseBefore, corridor, policy, adoption };
  const hold = (reasons: string[], blockers: string[] = [], toleratedWeeks = 0): P3Review =>
    ({ ...base, recommendation: "maintain", decision: "maintain", doseAfter: doseBefore, previewable: false, reasons, blockers, evidenceUnits: [], toleratedWeeks });
  // Package 2 coordination: a due, changing basis review comes first (the two previews would share one base state).
  if (ctx.package2) {
    const review = reviewBasis(input, ctx.package2);
    if (review && review.status === "review" && review.changed && review.checkpoint.due) return hold(["BASIS_REVIEW_FIRST"], ["P2:BASIS_REVIEW_DUE"]);
  }
  const rejected = lastRejection(plan);
  if (rejected && pekiMondayOf(rejected) === pekiMondayOf(today)) return hold(["REJECTED_THIS_WEEK"]);
  // Weeks of the plan (most recent complete week first) with the minutes actually run (linked activities, full load).
  const { byId } = canonicalRuns(input.activities, "0000-01-01", today);
  const credited = new Set<string>(); // two records of the same run count once
  const minutesOnce = (id: string) => { const run = byId.get(id); if (!run || credited.has(run.id)) return undefined; credited.add(run.id); return run.minutes; };
  const startMonday = pekiMondayOf(sci.today);
  const weeks: P3WeekFacts[] = [];
  for (let m = pekiAddDays(pekiMondayOf(today), -7); m >= startMonday; m = pekiAddDays(m, -7)) weeks.push(weekFacts(plan, m, minutesOnce));
  const stepFrom = stored?.step.effectiveFrom ?? startMonday;
  const sinceStep = weeks.filter((w) => w.monday >= stepFrom).map((w) => w.monday);
  const next = beginnerWeekOf(plan, today);
  const consumed = consumedEvidence(plan);
  const { signal, tolerated } = stepSignal(input.state, input.activities, input.now, input.readiness, policy, corridor, ref, ctx.stage3);
  // Level-I start dose (SW-P3-01): the documented, tolerated load instead of a trimmed intro week; no growth signal needed
  // beyond a normal state (it never exceeds the effective basis).
  if (!stored && lvl === "I" && eff.level !== "R" && !signal && !isProtectedWeek(plan, effectiveFrom) && !locked(["SW-P3-01"], ctx)) {
    const start = beginnerStartDose({ ref, current: planDose, sessionsAvailable: plan.profile.trainingDays.length }, ctx);
    // The start dose needs no evidence weeks (documented frequency before the plan), but never adds a run against plan
    // weeks in which the planned units were not completed and tolerated.
    const shortfall = frequencyEvidence(plan, { today, from: startMonday, runs: 0, need: p3WeeksRequired(undefined) }).shortfall;
    if (start && !("status" in start) && (doseRuns(start.dose) <= doseRuns(planDose) || (next?.week.freeNonAdjacentDay && !shortfall))) {
      const after = toStoredDose(start.dose, eff.level);
      return { ...base, recommendation: doseRuns(start.dose) > doseRuns(planDose) ? "change_frequency" : "raise_volume", decision: "start", doseAfter: after, previewable: !sameDose(after, doseBefore),
        reasons: start.reasons, blockers: [], evidenceUnits: [], toleratedWeeks: 0 };
    }
  }
  const answered = reductionAnsweredUntil(plan);
  const recentLimit = b2Context(input.state, input.activities, input.now, input.readiness, ctx.stage3).returnLoad?.weekLimit;
  const way = rebuildOf(plan, input.activities, today, ctx.stage3);
  const decision = progressionDecision({
    ...(way && !way.finished ? { rebuilding: true } : {}), ...(policy.week === "stable" ? { carriedBefore: carriedBefore(plan) } : {}),
    goal, ref, dose: cur, easyPace: sci.pace.easyBand, weeks, sinceStep, nextWeekProtected: isProtectedWeek(plan, effectiveFrom),
    freeNonAdjacentDay: Boolean(next?.week.freeNonAdjacentDay), sessionsAvailable: plan.profile.trainingDays.length,
    ...(signal ? { loadSignal: signal } : {}),
    ...(stored?.previousDose && stored.previousDose.level === lvl ? { previousDose: fromStoredDose(stored.previousDose) } : {}),
    policy, ...(recentLimit !== undefined ? { recentLoad: { limit: recentLimit, planned: weekFacts(plan, pekiMondayOf(today), () => undefined).plannedMinutes } } : {}),
    toleratedWeeksRequired: p3WeeksRequired(stored?.step.decision), unrealisable,
    ...(answered ? { reductionsAnsweredUntil: answered } : {}),
  }, ctx);
  if (decision.status === "locked") return decision;
  const doseAfter = toStoredDose(decision.dose, eff.level);
  // B-4: the step names the completed, unconsumed units of its evidence weeks; a long-run step its long runs at least.
  const evidenceWeeks = new Set(decision.evidenceWeeks);
  const evidenceUnits = workoutsOf(plan).filter((w) => evidenceWeeks.has(pekiMondayOf(w.date)) && w.kind !== "race" && w.status === "completed" && w.feedback && !consumed.has(w.id)).map((w) => w.id).sort();
  const growth = decision.decision === "develop_long" || decision.decision === "develop_volume" || (decision.decision === "change_frequency" && doseRuns(decision.dose) > doseRuns(cur));
  if (growth && workoutsOf(plan).some((w) => evidenceWeeks.has(pekiMondayOf(w.date)) &&
      w.status === "completed" && byId.get(w.linkedActivityId ?? "")?.trainingOnly)) {
    return hold(["NEEDS_TOLERATED_WEEKS"]);
  }
  const tolWeeks = decision.reasons.includes("NEEDS_TOLERATED_WEEKS") ? Number((decision.blockers.find((b) => b.startsWith("P3:TOLERATED_WEEKS")) ?? "0/").split(" ")[1]?.split("/")[0] ?? 0) : decision.evidenceWeeks.length;
  // Package 4: intensity and volume never rise together (a pending or recent increase of intensity comes first).
  const paceStep = sci.package4?.step;
  if (growth && paceStep && (paceStep.decision === "faster" || paceStep.decision === "race_specific") && dayDiff(paceStep.effectiveFrom, effectiveFrom) < 14) return hold(["PACE_STEP_RECENT"], [], tolWeeks);
  if (growth && ctx.paceGrowthPending) return hold(["PACE_STEP_FIRST"], [], tolWeeks);
  // SW-S3-4: the longer series must still be unused as a whole; weeks already spent for another step do not count again.
  const seriesUsed = ctx.stage3?.stable && growth && new Set(workoutsOf(plan).filter((w) => evidenceUnits.includes(w.id)).map((w) => pekiMondayOf(w.date))).size < decision.evidenceWeeks.length;
  if (growth && (!evidenceUnits.length || seriesUsed)) return hold(["EVIDENCE_CONSUMED"], ["B-4:EVIDENCE_CONSUMED"], tolWeeks);
  const changed = !sameDose(doseAfter, doseBefore);
  return {
    ...base, recommendation: RECOMMENDATION[decision.decision], decision: decision.decision, ...(decision.axis ? { axis: decision.axis } : {}),
    doseAfter, previewable: changed && decision.decision !== "maintain" && decision.decision !== "block",
    reasons: [...decision.reasons, ...(decision.decision === "reduce" && !changed ? ["REDUCE_VIA_ADAPTATION"] : [])], blockers: decision.blockers,
    evidenceUnits: growth ? evidenceUnits : [], toleratedWeeks: tolWeeks, ...(tolerated && growth ? { toleratedSignal: tolerated } : {}),
  };
}

/**
 * Preview of the recommended step: the next state is built by the existing re-plan path (Package 2 `replan`: weeks from
 * the next Monday, past and current week byte-identical, kept hard-day and quality spacing) with the planner applying the
 * new dose. Stored by the server as a DB preview of kind "revision"; confirmation commits exactly that state.
 */
export function previewProgression(input: { state: SavedPekiState; activities: Activity[]; now: string; requestId: string; readiness?: PekiReadiness }, ctx: Package3Context): P2Preview {
  const review = progressionReview(input, ctx);
  if (!review) return { ok: false, reason: "not_scientific", detail: [] };
  if (review.status === "locked") return { ok: false, reason: "locked", detail: review.missing };
  if (!review.previewable) return { ok: false, reason: review.recommendation === "maintain" ? "no_change" : "no_step", detail: [...review.reasons, ...review.blockers] };
  return replanStep(input, review, ctx);
}
/** Builds the plan of a decided step (also used by the decision itself to see whether the step reaches the plan). */
function replanStep(input: P3Input & { requestId: string }, review: P3Review, ctx: Package3Context): P2Preview {
  const plan = input.state.plan;
  const sci = plan.scientific!;
  const goal = goalKey(plan.profile.distanceKm)!;
  const prev = sci.package3;
  const nextState: Package3PlanState = {
    dose: review.doseAfter, rules: { week: review.policy.week, long: review.policy.long }, fineLong: review.policy.long !== "no_km_cap",
    step: { decision: review.decision === "maintain" || review.decision === "block" ? "start" : review.decision, ...(review.axis ? { axis: review.axis } : {}), confirmedOn: review.today, effectiveFrom: review.effectiveFrom },
    ...(review.decision !== "reduce" && review.decision !== "start" ? { previousDose: review.doseBefore } : {}),
    ...(review.axis ? { lastAxis: review.axis } : prev?.lastAxis ? { lastAxis: prev.lastAxis } : {}),
  };
  // The step confirms the shared load state together with the dose (one confirmed change, no separate adoption).
  const load = loadState(plan, input.activities, review.today), moved = loadStateChanged(plan, load);
  const eff = effectiveBasis(load.basis);
  const planner = plannerOptionsOf(nextState, goal, { level: eff.level, weekly: eff.weeklyMinutes, d30: eff.d30Minutes, l30: eff.l30Km }, sci.pace.easyBand);
  if (!planner) return { ok: false, reason: "not_allowed", detail: ["NO_REFERENCE"] };
  const p2ctx: Package2Context = ctx.package2 ?? { scientific: ctx.scientific };
  return replan({
    state: input.state, activities: input.activities, now: input.now, requestId: input.requestId, kind: "progression",
    entry: P3_STEP_ENTRY + nextState.step.decision + ":", basis: load.basis, ext: moved ? packageState(plan) : null,
    change: { kind: "progression", decision: nextState.step.decision, ...(review.axis ? { axis: review.axis } : {}), doseBefore: review.doseBefore, doseAfter: review.doseAfter,
      rules: nextState.rules, ...(review.toleratedSignal ? { toleratedSignal: review.toleratedSignal } : {}),
      ...(review.evidenceUnits.length ? { evidence: { kind: "progression", units: review.evidenceUnits } } : {}) },
    details: { recommendation: review.recommendation, decision: nextState.step.decision, axis: review.axis ?? null, doseBefore: review.doseBefore, doseAfter: review.doseAfter,
      reasons: review.reasons, corridor: review.corridor, rules: nextState.rules, adoption: review.adoption },
    p3: { planner, state: nextState, idPrefix: "p3s" },
  }, p2ctx);
}

/**
 * Rejection of the current recommendation: an append-only entry, nothing else changes (no plan change, no new proposal in
 * the same calendar week). Committed through the same preview/confirm path (CAS, idempotent per request id).
 */
export function previewProgressionReject(input: { state: SavedPekiState; activities: Activity[]; now: string; requestId: string; readiness?: PekiReadiness }, ctx: Package3Context):
  { ok: true; next: SavedPekiState; recommendation: P3Recommendation; effectiveFrom: string } | { ok: false; reason: "locked" | "no_change" | "not_scientific"; detail: string[] } {
  const review = progressionReview(input, ctx);
  if (!review) return { ok: false, reason: "not_scientific", detail: [] };
  if (review.status === "locked") return { ok: false, reason: "locked", detail: review.missing };
  if (!review.previewable) return { ok: false, reason: "no_change", detail: review.reasons };
  const plan = input.state.plan;
  const nextPlan: PekiPlan = { ...plan, adjustments: [...plan.adjustments, {
    id: P3_REJECT_ENTRY + input.requestId, createdAt: input.now, reason: "Package 3 recommendation rejected.",
    change: JSON.stringify({ kind: "progression_reject", recommendation: review.recommendation, decision: review.decision, effectiveFrom: review.effectiveFrom, before: [], after: [] }),
  }] };
  return { ok: true, next: { ...input.state, plan: nextPlan, history: input.state.history ?? [] }, recommendation: review.recommendation, effectiveFrom: review.effectiveFrom };
}

export type Package3Overview = {
  locked: string[];
  review: Omit<P3Review, "status" | "policy" | "evidenceUnits"> & { evidenceCount: number; rules: P3RuleSet } | null;
  dose: Package3Dose | null;
  history: Array<{ id: string; createdAt: string; kind: string; decision?: string; doseBefore?: Package3Dose; doseAfter?: Package3Dose }>;
};
/** Read-only overview for the Coach Peki card (computed by the server, never trusted back from the client). */
export function progressionOverview(input: { state: SavedPekiState; activities: Activity[]; now: string; readiness?: PekiReadiness }, ctx: Package3Context): Package3Overview | null {
  const plan = input.state.plan;
  if (!plan.scientific || !goalKey(plan.profile.distanceKm)) return null;
  const review = progressionReview(input, ctx);
  const history = (plan.adjustments ?? []).filter((a) => String(a.id).startsWith(PACKAGE3_ENTRY)).map((a) => {
    let c: { kind?: string; decision?: string; doseBefore?: Package3Dose; doseAfter?: Package3Dose } = {};
    try { c = JSON.parse(a.change); } catch { c = {}; }
    return { id: a.id, createdAt: a.createdAt, kind: c.kind ?? "unknown", ...(c.decision ? { decision: c.decision } : {}), ...(c.doseBefore ? { doseBefore: c.doseBefore } : {}), ...(c.doseAfter ? { doseAfter: c.doseAfter } : {}) };
  });
  if (!review || review.status === "locked") return { locked: review ? review.missing : [], review: null, dose: plan.scientific.package3?.dose ?? null, history };
  const { status: _s, policy, evidenceUnits, ...rest } = review;
  return { locked: [], review: { ...rest, evidenceCount: evidenceUnits.length, rules: { week: policy.week, long: policy.long } }, dose: plan.scientific.package3?.dose ?? null, history };
}
