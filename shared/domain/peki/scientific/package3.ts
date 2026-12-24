import type { PekiPlan, PlannedWorkout, TrainingWeek } from "../pekiEngine.ts";
import { pekiAddDays, pekiMondayOf } from "../pekiRunEligibility.ts";
import { H, scientificPolicyStatus, type BaseLevel, type GoalKey, type ScientificContext } from "./config.ts";
import { buildWorkout, goalKey, longRunCaps } from "./planner.ts";
import { longVariants, longVariantsP2, template, totalSeconds } from "./library.ts";
import { negativeFeedback } from "./protection.ts";
import { workoutsOf } from "./revision.ts";

/**
 * Package 3 (docs/scientific-training/CP_SCIENTIFIC_PACKAGE3_DECISIONS.md): adaptive and cumulative progression
 * (long_run_progression, weekly_volume_progression, frequency_adjustment, progression_corridor).
 *
 * DIAGNOSTIC PROTOTYPE – NOT INTEGRATED, NOT ACTIVE. Nothing in the server, the Edge Functions, the RPCs or the UI imports
 * this module (checked by tests/pekiPackage3.test.mjs). Every entry point is locked unless the scientific policy is active,
 * the context is the synthetic `test_only` context (while PACKAGE3_DRAFT is a draft) and the SW-P3 approvals it needs are
 * passed explicitly. Production: locked. It changes no existing rule: B-2/B-3/B-4/B-5/F-6, the caps, the planner and the
 * Package 2 components are only READ. All values are Coach Peki drafts [P]/[S], not scientific or medical approvals.
 *
 * Model (three states of a load change):
 *   one-off     – a single changed unit (existing LONG_RUN_STEP_CANDIDATE revision); never changes the regular dose.
 *   confirmed   – a confirmed P3 step changed the regular dose; it is executed and tolerated in ≥ adoptionWeeks loading
 *                 weeks, but the reference (effective basis) has not yet been raised.
 *   adopted     – the existing basis review (reviewBasis, +10 % cap, fresh evidence only) raised the reference to the
 *                 executed dose. Only then does the corridor move up.
 * The corridor ceiling is computed from the EFFECTIVE basis (min(long-term, current), Package 2B), so the 200/80 problem
 * cannot return: strict = the existing B-5 (× 1.05); practical (default, product decision 24.12.2026) = max(× 1.05, + 5 min).
 * All confirmed but not yet adopted steps share its headroom, so two mechanisms can never add load on top of each other.
 * The practical rule set (SW-P3-10/11) is a proposal awaiting SW and MED decisions; production rules are unchanged.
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
  toleratedWeeksPerStep: d(2, "SW-P3-02"),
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
  longShare: d({ threePlusSessionsMax: { I: 0.50, E: 0.45, X: 0.45 } as Record<"I" | "E" | "X", number>, twoSessionLongToEasyMax: 1.5 }, "SW-P3-06"),
  /** Repeated negative feedback (count in the last loading weeks) → reduce: undo the last not yet adopted step. */
  reduceOnNegative: d({ windowWeeks: 3, count: 2 }, "SW-P3-07"),
  /** Axis order per level (one axis per confirmed step; the next step starts after the last axis). */
  axisOrder: d({ I: ["frequency", "long", "volume"], E: ["long", "volume", "frequency"], X: ["long", "volume", "frequency"] } as Record<"I" | "E" | "X", P3Axis[]>, "SW-P3-08"),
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
/** Rule set: "practical" (default, product decision) or "strict" (first draft: min(5 min, 10 %), 1-min grid, B-5 = 5 %). */
export type P3Rules = "practical" | "strict";

export const PACKAGE3_DOCUMENTED_APPROVALS: ReadonlySet<P3ApprovalId> = new Set<P3ApprovalId>();
export type Package3Context = { scientific: ScientificContext; approvals?: ReadonlySet<P3ApprovalId> };
export type P3Locked = { status: "locked"; missing: string[] };
export const P3_ALL_APPROVALS: readonly P3ApprovalId[] = ["SW-P3-01", "SW-P3-02", "SW-P3-03", "SW-P3-04", "SW-P3-05", "SW-P3-06", "SW-P3-07", "SW-P3-08", "SW-P3-09", "SW-P3-10", "SW-P3-11"];

function locked(needed: readonly P3ApprovalId[], ctx: Package3Context): P3Locked | null {
  const missing: string[] = [];
  if (!scientificPolicyStatus(ctx.scientific).active) missing.push("SCIENTIFIC_POLICY");
  if (PACKAGE3_DRAFT.status === "draft" && ctx.scientific.mode !== "test_only") missing.push("DRAFT_NOT_ACTIVATABLE");
  const docs = ctx.approvals ?? PACKAGE3_DOCUMENTED_APPROVALS;
  for (const a of needed) if (!docs.has(a)) missing.push(a);
  return missing.length ? { status: "locked", missing } : null;
}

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
export const referenceWeekly = (r: P3Reference) => r.weekly ?? (capLevel(r.level) === "I" ? 75 : undefined);

/** Week ceiling: B-5 (× 1.05); practical rule set: at least + 5 min (SW-P3-10). */
export const weekCeiling = (weekly: number, rules: P3Rules = "practical") =>
  Math.max(weekly * H.weeklyEnvelopeReviewRatio.value, weekly + (rules === "practical" ? PACKAGE3_DRAFT.practical.value.absoluteStepMinutes : 0));
/** Personal long-run duration cap: d30 × 1.1; practical rule set: at least d30 + 5 min (SW-P3-10). */
export const personalLongCap = (d30: number, rules: P3Rules = "practical") =>
  Math.max(d30 * H.personalDurationFactor.value, d30 + (rules === "practical" ? PACKAGE3_DRAFT.practical.value.absoluteStepMinutes : 0));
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
/** Corridor of the next week: lower bound (decline trigger of the review, SW-P2-04), ceiling = existing B-5 budget. */
export function corridorOf(goal: GoalKey, ref: P3Reference, easyPace?: { min: number; max: number }, rules: P3Rules = "practical"): P3Corridor | null {
  const weekly = referenceWeekly(ref);
  if (weekly === undefined) return null;
  const caps = longRunCaps(goal, ref.level, { d30Minutes: ref.d30, l30Km: ref.l30 }, easyPace);
  const abs = rules === "practical" ? PACKAGE3_DRAFT.practical.value.absoluteStepMinutes : 0;
  const personalDuration = ref.d30 !== undefined ? Math.max(ref.d30 * H.personalDurationFactor.value, ref.d30 + abs) : Infinity;
  // Strict: the personal km cap (l30 × 1.1) at the FASTEST easy pace (≈ +5.5 % in time, Package 1 §2.5). Practical: the
  // regular long run is planned in time; its personal limit is the time cap above, the distance stays bounded by the
  // absolute km cap and by the spike review (B-2) with the normal-deviation tolerance (SW-P3-10/11, MED decision).
  const personalKm = rules === "practical" ? undefined : ref.l30 !== undefined && easyPace ? ref.l30 * H.personalDistanceFactor.value : undefined;
  const personalDistance = easyPace ? Math.min(caps.absoluteKm, personalKm ?? Infinity) * easyPace.min / 60 : Infinity;
  const longCap = Math.min(caps.absoluteMinutes, rules === "practical" ? Infinity : caps.minutesCap ?? caps.absoluteMinutes, personalDuration, personalDistance);
  const absoluteByKm = easyPace ? caps.absoluteKm * easyPace.min / 60 : Infinity;
  const longCapBy = longCap === caps.absoluteMinutes || (personalKm === undefined && longCap === personalDistance) || longCap >= absoluteByKm - 1e-9 ? "absolute"
    : longCap === personalDistance ? "personal_distance" : "personal_duration";
  return { maintain: Math.round(weekly * 0.9 * 10) / 10, ceiling: Math.round(weekCeiling(weekly, rules) * 10) / 10, longCap: Math.round(longCap * 10) / 10, longCapBy };
}

export type P3WeekFacts = {
  monday: string; protected: boolean; plannedMinutes: number; doneMinutes: number; units: number; completed: number; missed: number;
  negative: boolean; longMinutes: number; runs: number;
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
    units: ws.length, completed: done.length, missed: ws.filter((w) => w.status === "missed").length,
    negative: ws.some((w) => w.feedback && negativeFeedback(w)),
    longMinutes: Math.max(0, ...ws.filter((w) => w.kind === "long").map((w) => w.scientific!.durationSeconds / 60)), runs: ws.length,
  };
}
export function isProtectedWeek(plan: PekiPlan, monday: string, container?: TrainingWeek): boolean {
  const c = container ?? plan.weeks.find((w) => pekiMondayOf(w.startsOn) === monday);
  const taperFrom = plan.scientific?.phases.find((p) => p.phase === "taper")?.from ?? plan.profile.eventDate;
  return Boolean(c?.scientific?.deload || c?.phase === "taper" || c?.phase === "race" || pekiAddDays(monday, 6) >= taperFrom
    || workoutsOf(plan).some((w) => pekiMondayOf(w.date) === monday && (w.kind === "race" || (w.scientific?.reasonCodes ?? []).some((r) => r === "DELOAD_WEEK" || r === "TAPER_PROTECT"))));
}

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
  lastAxis?: P3Axis;
  /** The dose before the last not yet adopted step (for a reduction). */
  previousDose?: P3Dose;
  /** Whether a confirmed step is waiting for adoption by the basis review. */
  adoptionPending: boolean;
  /** Mondays of weeks whose long run was consumed as evidence (B-4: by a basis review or an earlier step). */
  consumedLongWeeks?: string[];
  /** Diagnostic sensitivity only: overrides the level's three-session share limit. */
  longShareMax?: number;
  /** Rule set, default "practical". */
  rules?: P3Rules;
};

const EASY_GRID = (level: "I" | "E" | "X") => {
  const ids = level === "I" ? ["W04"] : ["W04", "W05"];
  const set = new Set(ids.flatMap((id) => template(id).variants.map((v) => totalSeconds(v.segments) / 60)));
  return [...set].filter((m) => m >= H.easyMinutesRange.value[level][0] && m <= H.easyMinutesRange.value[level][1]).sort((a, b) => a - b);
};
const MAX_RUNS: Record<"I" | "E" | "X", number> = { I: 3, E: 5, X: 6 };

export function progressionDecision(input: P3DecisionInput, ctx: Package3Context): P3Decision | P3Locked {
  const lock = locked(P3_ALL_APPROVALS.filter((a) => a !== "SW-P3-01"), ctx);
  if (lock) return lock;
  const P = PACKAGE3_DRAFT;
  const lvl = capLevel(input.ref.level);
  const rules = input.rules ?? "practical";
  const T = P.tolerance.value;
  const corridor = corridorOf(input.goal, input.ref, input.easyPace, rules);
  const out = (decision: P3DecisionKind, dose: P3Dose, reasons: string[], blockers: string[] = [], checks: P3Check[] = [], axis?: P3Axis, evidenceWeeks: string[] = []): P3Decision =>
    ({ status: "decided", decision, ...(axis ? { axis } : {}), dose, reasons, blockers, checks, corridor, evidenceWeeks });
  const cur = input.dose;
  const loading = input.weeks.filter((w) => !w.protected);
  // 1) Safety first (existing B-2 path): no growth, report a reduction.
  if (input.loadSignal) return out("reduce", input.previousDose ?? cur, ["B2_LOAD_SIGNAL"], ["B-2:" + input.loadSignal]);
  if (input.ref.level === "R") return out("block", cur, ["R_PATH_ONLY"], ["R_PATH"]);
  const negatives = loading.slice(0, P.reduceOnNegative.value.windowWeeks).filter((w) => w.negative).length;
  if (negatives >= P.reduceOnNegative.value.count) return out("reduce", input.previousDose ?? cur, ["REPEATED_NEGATIVE_FEEDBACK"], ["NEGATIVE_FEEDBACK"]);
  // 2) Partial fulfilment: fewer sessions (redistributed) instead of more load.
  const last3 = loading.slice(0, 3);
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
    const regular = rules === "practical" ? w.missed <= T.maxMissed && w.doneMinutes >= T.doneShare * w.plannedMinutes : w.completed === w.units && w.doneMinutes >= 0.9 * w.plannedMinutes;
    if (w.units === 0 || w.negative || !regular) break;
    series.push(w);
  }
  if (series.length < P.toleratedWeeksPerStep.value) return out("maintain", cur, ["NEEDS_TOLERATED_WEEKS"], ["P3:TOLERATED_WEEKS " + series.length + "/" + P.toleratedWeeksPerStep.value]);
  const evidence = series.slice(0, P.toleratedWeeksPerStep.value).map((w) => w.monday);
  if (!corridor) return out("block", cur, ["NO_REFERENCE"], ["NO_REFERENCE"]);
  const weekly = referenceWeekly(input.ref)!;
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
      if (n > cur.easy.length && !input.freeNonAdjacentDay) break;
      const per = grid.filter((m) => m * n <= weekly - (cur.long ?? 0) - cur.quality + 1e-6).pop();
      if (per === undefined || per < P.frequency.value.minEasyMinutes) continue;
      const cand: P3Dose = { easy: Array(n).fill(per), long: cur.long, quality: cur.quality };
      if (doseMinutes(cand) > before + 1e-6 && doseMinutes(cand) <= corridor.ceiling + 1e-6 && (!fill || doseMinutes(cand) >= doseMinutes(fill))) fill = cand;
    }
    if (fill) return out(doseRuns(fill) > doseRuns(cur) ? "change_frequency" : "develop_volume", fill, ["CORRIDOR_RETURN"], [], [{ axis: "volume", ok: true, reason: "CORRIDOR_RETURN", weekAfter: doseMinutes(fill) }], doseRuns(fill) > doseRuns(cur) ? "frequency" : "volume", evidence);
    checks.push({ axis: "volume", ok: false, reason: "CORRIDOR_RETURN_BELOW_LIBRARY_MINIMUM" });
  }
  const order = P.axisOrder.value[lvl];
  const start = input.lastAxis ? (order.indexOf(input.lastAxis) + 1) % order.length : 0;
  for (let k = 0; k < order.length; k++) {
    const axis = order[(start + k) % order.length];
    const next: P3Dose = { easy: [...cur.easy], long: cur.long, quality: cur.quality };
    if (axis === "frequency") {
      if (doseRuns(cur) >= Math.min(MAX_RUNS[lvl], input.sessionsAvailable)) { checks.push({ axis, ok: false, reason: lvl === "I" && doseRuns(cur) >= 3 ? "I_MAX_RUNS" : "ALL_TRAINING_DAYS_USED" }); continue; }
      if (!input.freeNonAdjacentDay) { checks.push({ axis, ok: false, reason: "NO_FREE_RECOVERY_DAY" }); continue; }
      // Redistribution: the new session is financed from the existing easy minutes; the week may grow at most up to the
      // effective basis (documented load) and never above the corridor ceiling.
      const budget = Math.min(corridor.ceiling, Math.max(before, weekly)) - (next.long ?? 0) - next.quality;
      const n = next.easy.length + 1;
      const per = grid.filter((m) => m * n <= budget + 1e-6).pop();
      if (per === undefined || per < P.frequency.value.minEasyMinutes) { checks.push({ axis, ok: false, reason: "FREQUENCY_UNITS_BELOW_MINIMUM" }); continue; }
      let rest = budget - per * n;
      next.easy = Array(n).fill(per);
      for (let i = 0; i < n; i++) {
        const up = grid.filter((m) => m > next.easy[i] && m - next.easy[i] <= rest + 1e-6).pop();
        if (up !== undefined) { rest -= up - next.easy[i]; next.easy[i] = up; }
      }
    } else if (axis === "volume") {
      if (input.adoptionPending && before >= weekly - 1e-6) { checks.push({ axis, ok: false, reason: "ADOPTION_PENDING" }); continue; }
      const stepMax = rules === "practical" ? Math.max(P.practical.value.absoluteStepMinutes, weekly * P.volumeStepRatio.value) : weekly * P.volumeStepRatio.value;
      const room = Math.min(corridor.ceiling, before + stepMax) - before;
      let grown = false;
      const order2 = next.easy.map((m, i) => ({ m, i })).sort((a, b) => a.m - b.m);
      for (const { i } of order2) {
        const up = grid.find((m) => m > next.easy[i] + 1e-6 && m - next.easy[i] <= room + 1e-6);
        if (up !== undefined) { next.easy[i] = up; grown = true; break; }
      }
      if (!grown) { checks.push({ axis, ok: false, reason: !next.easy.length ? "NO_EASY_SESSION" : next.easy.every((m) => m >= grid[grid.length - 1]) ? "EASY_AT_MAXIMUM" : room < 5 - 1e-6 ? "B5_HEADROOM_BELOW_GRID" : "B5_WEEK_BUDGET" }); continue; }
      next.easy.sort((a, b) => b - a);
    } else {
      if (cur.long === null) { checks.push({ axis, ok: false, reason: "NO_LONG_RUN" }); continue; }
      // B-4: a long-run step rests only on long runs that no review or earlier step has consumed.
      const consumedLong = new Set(input.consumedLongWeeks ?? []);
      if (series.filter((w) => !consumedLong.has(w.monday)).length < P.toleratedWeeksPerStep.value) { checks.push({ axis, ok: false, reason: "LONG_EVIDENCE_CONSUMED" }); continue; }
      const S = P.longStep.value;
      const step = rules === "practical" ? P.practical.value.absoluteStepMinutes : Math.max(S.gridMinutes, Math.min(S.minutes, Math.floor(cur.long * S.ratio)));
      const capped = Math.floor(Math.min(cur.long + step, corridor.longCap) + 1e-6);
      const headroom = Math.floor(corridor.ceiling - before + 1e-6);
      let target = Math.min(capped, cur.long + Math.max(0, headroom));
      // Long-run share (SW-P3-06): ≥ 3 sessions → never raise the share above the review hint; 2 sessions → long ≤ k × easy.
      const runs = doseRuns(cur);
      const curLong = cur.long;
      const shareMax = input.longShareMax ?? P.longShare.value.threePlusSessionsMax[lvl];
      const shareOk = (t: number) => runs >= 3 ? t / (before - curLong + t) <= shareMax + 1e-9 || t / (before - curLong + t) <= curLong / before + 1e-9
        : !cur.easy.length || t <= Math.max(...cur.easy) * P.longShare.value.twoSessionLongToEasyMax + 1e-6;
      while (target > cur.long && !shareOk(target)) target -= 1;
      const available = availableLong(lvl, target, rules);
      if (capped <= cur.long) { checks.push({ axis, ok: false, reason: "LONG_RUN_CAP:" + corridor.longCapBy }); continue; }
      if (headroom <= 0) { checks.push({ axis, ok: false, reason: input.adoptionPending ? "ADOPTION_PENDING" : "B5_WEEK_BUDGET" }); continue; }
      if (target <= cur.long) { checks.push({ axis, ok: false, reason: "LONG_SHARE_RULE" }); continue; }
      if (available === null || available <= cur.long) { checks.push({ axis, ok: false, reason: "LONG_GRID_NOT_IN_LIBRARY" }); continue; }
      next.long = available;
    }
    const after = doseMinutes(next);
    if (after > corridor.ceiling + 1e-6) { checks.push({ axis, ok: false, reason: "B5_WEEK_BUDGET", weekAfter: after }); continue; }
    checks.push({ axis, ok: true, reason: "WITHIN_CORRIDOR", weekAfter: after });
    const kind: P3DecisionKind = axis === "long" ? "develop_long" : axis === "volume" ? "develop_volume" : "change_frequency";
    return out(kind, next, ["STEP_" + axis.toUpperCase()], [], checks, axis, evidence);
  }
  const blockers = [...new Set(checks.map((c) => c.reason))];
  return out(blockers.every((b) => b === "ADOPTION_PENDING") ? "maintain" : "block", cur, blockers.includes("ADOPTION_PENDING") ? ["ADOPTION_PENDING"] : ["NO_AXIS_AVAILABLE"], blockers, checks);
}

/** Long-run units of the library per level: I – fine W07 grid (P2 library version, SW-P2-09); E – the same fine W07 units up
 *  to 45 min, then the 5-min W08/W09 grid (SW-P3-04 proposal, no new library version needed up to 45 min); X – 5-min grid. */
export function longList(level: "I" | "E" | "X", rules: P3Rules = "strict"): Array<{ id: string; key: string; seconds: number; version?: string }> {
  // Practical rule set: the existing 5-min grid only (no fine grid, no new library version needed).
  if (rules === "practical") return longList(level, "strict").filter((v) => v.seconds % 300 === 0);
  if (level === "I") return longVariantsP2();
  if (level === "E") return [...longVariantsP2(), ...longVariants("E").filter((v) => v.seconds > 45 * 60)].sort((a, b) => a.seconds - b.seconds);
  return longVariants(level);
}
/** Largest long-run duration of the library ≤ target. */
export function availableLong(level: "I" | "E" | "X", target: number, rules: P3Rules = "strict"): number | null {
  const list = longList(level, rules);
  const ok = list.filter((v) => v.seconds <= target * 60 + 1e-6);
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
export function fitDose(dose: P3Dose, goal: GoalKey, ref: P3Reference, easyPace?: { min: number; max: number }, rules: P3Rules = "practical"): P3Dose {
  const corridor = corridorOf(goal, ref, easyPace, rules);
  if (!corridor) return dose;
  if (doseMinutes(dose) <= corridor.ceiling + 1e-6 && (dose.long ?? 0) <= corridor.longCap + 1e-6) return dose;
  return bestFit(dose, capLevel(ref.level), corridor.ceiling, corridor.longCap, "more_sessions");
}

// ---------------------------------------------------------------------------------------------------------------
// Dose application (diagnostic): rewrites the future LOADING weeks of a plan with real library units (buildWorkout).
// Protected weeks (deload, taper, race), the current week and every past week stay exactly as they are.
// ---------------------------------------------------------------------------------------------------------------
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
    // Frequency first when shortening: a fit keeps as many sessions as possible, then the most minutes.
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
const isDeloadOnly = (plan: PekiPlan, monday: string, week: TrainingWeek) => Boolean(week.scientific?.deload) && week.phase !== "taper" && week.phase !== "race"
  && !workoutsOf(plan).some((w) => pekiMondayOf(w.date) === monday && (w.kind === "race" || (w.scientific?.reasonCodes ?? []).includes("TAPER_PROTECT")));

export function applyDose(plan: PekiPlan, dose: P3Dose, from: string, idPrefix: string): PekiPlan {
  const lvl = capLevel(plan.scientific!.basis.level);
  const weeks = plan.weeks.map((week) => {
    const monday = pekiMondayOf(week.startsOn);
    if (monday < from) return week;
    const ws = week.workouts;
    let weekDose = dose;
    if (isProtectedWeek(plan, monday, week)) {
      // Protected weeks: taper and race weeks stay as planned; a deload week only ever gets LESS than planned (reduction).
      if (!isDeloadOnly(plan, monday, week)) return week;
      weekDose = deloadDose(dose, lvl);
      const plannedNow = ws.filter((w) => w.scientific && w.kind !== "race").reduce((s, w) => s + w.scientific!.durationSeconds / 60, 0);
      if (doseMinutes(weekDose) >= plannedNow - 1e-6) return week;
    }
    const sci = ws.filter((w) => w.scientific && w.kind !== "race");
    if (!sci.length || sci.some((w) => w.status !== "planned")) return week;
    const quality = sci.filter((w) => w.kind !== "long" && w.kind !== "easy");
    const longW = sci.find((w) => w.kind === "long");
    const easyW = sci.filter((w) => w.kind === "easy").sort((a, b) => a.date.localeCompare(b.date));
    const used = new Set([...quality, ...(longW ? [longW] : [])].map((w) => w.date));
    const days = trainingDaysOf(plan, monday).filter((day) => !used.has(day));
    // Keep the planner's easy days; add or remove days for the dose's number of easy sessions (non-adjacent first).
    const chosen = easyW.map((w) => w.date).slice(0, weekDose.easy.length);
    for (const day of days) {
      if (chosen.length >= weekDose.easy.length) break;
      if (chosen.includes(day)) continue;
      const near = [...chosen, ...used].some((x) => Math.abs(Math.round((Date.parse(x) - Date.parse(day)) / 864e5)) <= 1);
      if (!near) chosen.push(day);
    }
    for (const day of days) { if (chosen.length >= weekDose.easy.length) break; if (!chosen.includes(day) && !used.has(day)) chosen.push(day); }
    chosen.sort();
    const make = (id: string, date: string, templateId: string, variant: string, reasons: string[], templateVersion?: string) =>
      buildWorkout({ id, date, week: week.number, templateId, variant, status: "active", reasons: reasons as never, pace: plan.scientific!.pace, profile: plan.profile, ...(templateVersion ? { templateVersion } : {}) });
    const sizes = [...weekDose.easy].sort((a, b) => b - a);
    const easyUnits = chosen.map((day, i) => {
      const m = sizes[i];
      const tid = lvl === "I" || m <= 30 ? "W04" : "W05";
      const prev = easyW.find((w) => w.date === day);
      // Unchanged units stay byte-identical; changed units are new library units with a new id.
      if (prev && prev.scientific!.durationSeconds === m * 60 && prev.scientific!.templateId === tid) return prev;
      return make(idPrefix + "-" + day + "-" + tid.toLowerCase(), day, tid, String(m), []);
    });
    let longUnit: PlannedWorkout | undefined = longW;
    // A deload week may have no long run in the planner week; the reduced dose's long run then takes the planner's long day
    // or the latest free training day.
    const longDay = longW?.date ?? (weekDose.long !== null ? trainingDaysOf(plan, monday).filter((day) => !chosen.includes(day) && !quality.some((q) => q.date === day)).pop() : undefined);
    if (weekDose.long === null) longUnit = undefined;
    else if (longDay && (!longW || (Math.round(longW.scientific!.durationSeconds / 60) !== weekDose.long && longW.scientific!.templateId !== "W21"))) {
      const v = longList(lvl).filter((x) => x.seconds <= weekDose.long! * 60 + 1e-6).pop();
      if (v) longUnit = make(idPrefix + "-" + longDay + "-" + v.id.toLowerCase(), longDay, v.id, v.key, [], v.version);
    }
    const rest = ws.filter((w) => !(w.scientific && w.kind !== "race"));
    const workouts = [...rest, ...quality, ...(longUnit ? [longUnit] : []), ...easyUnits].sort((a, b) => a.date.localeCompare(b.date));
    return { ...week, workouts };
  });
  return { ...plan, weeks };
}

/**
 * E/X: the planner already plans every loading week at the effective basis (flat). A confirmed P3 step is applied as a
 * delta on top of the planner week: the long run to `long` (5-min library grid), `extraEasy` minutes onto the easy units
 * (smallest first, library grid, E/X easy range). The week never exceeds the B-5 ceiling of the stored basis.
 */
export function applyDeltaEX(plan: PekiPlan, delta: { long: number | null; extraEasy: number }, from: string, idPrefix: string, rules: P3Rules = "practical"): PekiPlan {
  const lvl = capLevel(plan.scientific!.basis.level);
  const weekly = plan.scientific!.basis.weeklyMinutes;
  const ceiling = weekly === undefined ? Infinity : weekCeiling(weekly, rules);
  const grid = EASY_GRID(lvl);
  const b = plan.scientific!.basis;
  const goal = goalKey(plan.profile.distanceKm);
  const caps = goal ? longRunCaps(goal, b.level, b, plan.scientific!.pace.easyBand) : null;
  const corridor = goal ? corridorOf(goal, { level: b.level, weekly: b.weeklyMinutes, d30: b.d30Minutes, l30: b.l30Km }, plan.scientific!.pace.easyBand, rules) : null;
  const longLimit = caps ? Math.min(caps.absoluteMinutes, corridor?.longCap ?? caps.minutesCap ?? caps.absoluteMinutes) : 0;
  const weeks = plan.weeks.map((week) => {
    const monday = pekiMondayOf(week.startsOn);
    if (monday < from || isProtectedWeek(plan, monday, week)) return week;
    const sci = week.workouts.filter((w) => w.scientific && w.kind !== "race");
    if (!sci.length || sci.some((w) => w.status !== "planned")) return week;
    const make = (id: string, date: string, templateId: string, variant: string, templateVersion?: string) =>
      buildWorkout({ id, date, week: week.number, templateId, variant, status: "active", reasons: [], pace: plan.scientific!.pace, profile: plan.profile, ...(templateVersion ? { templateVersion } : {}) });
    let workouts = [...week.workouts];
    let total = sci.reduce((s, w) => s + w.scientific!.durationSeconds / 60, 0);
    const longW = workouts.find((w) => w.kind === "long" && w.scientific && w.scientific.templateId !== "W21");
    if (longW && delta.long !== null && delta.long * 60 > longW.scientific!.durationSeconds) {
      const v = longList(lvl).filter((x) => x.seconds <= Math.min(delta.long!, longLimit) * 60 + 1e-6 && x.seconds / 60 - longW.scientific!.durationSeconds / 60 <= ceiling - total + 1e-6).pop();
      if (v && v.seconds > longW.scientific!.durationSeconds) {
        const u = make(idPrefix + "-" + longW.date + "-" + v.id.toLowerCase(), longW.date, v.id, v.key, v.version);
        total += (v.seconds - longW.scientific!.durationSeconds) / 60;
        workouts = workouts.map((w) => w === longW ? u : w);
      }
    }
    let extra = delta.extraEasy;
    const easy = workouts.filter((w) => w.kind === "easy" && w.scientific && !w.scientific.qualityWorkSeconds).sort((a, b) => a.scientific!.durationSeconds - b.scientific!.durationSeconds);
    for (const e of easy) {
      if (extra <= 0) break;
      const m = e.scientific!.durationSeconds / 60;
      const up = grid.filter((x) => x > m && x - m <= extra + 1e-6 && x - m <= ceiling - total + 1e-6).pop();
      if (up === undefined) continue;
      const tid = up <= 30 ? "W04" : "W05";
      const u = make(idPrefix + "-" + e.date + "-" + tid.toLowerCase(), e.date, tid, String(up));
      extra -= up - m; total += up - m;
      workouts = workouts.map((w) => w === e ? u : w);
    }
    return { ...week, workouts };
  });
  return { ...plan, weeks };
}
const weekday = (day: string) => new Date(day + "T12:00:00Z").getUTCDay();
function trainingDaysOf(plan: PekiPlan, monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => pekiAddDays(monday, i)).filter((day) => plan.profile.trainingDays.includes(weekday(day)) && day < plan.profile.eventDate);
}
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
