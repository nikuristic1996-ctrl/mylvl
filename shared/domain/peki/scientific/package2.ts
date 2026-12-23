import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan, PekiReadiness, PlannedWorkout } from "../pekiEngine.ts";
import type { SavedPekiState } from "../pekiState.ts";
import { pekiAddDays, pekiLocalDay, pekiMondayOf } from "../pekiRunEligibility.ts";
import { H, scientificPolicyStatus, type BaseLevel, type GoalKey, type ScientificContext } from "./config.ts";
import { assessBasis } from "./observation.ts";
import { generateScientificPlan, goalKey, longRunCaps } from "./planner.ts";
import { b2Context, executedHardUnits, negativeFeedback } from "./protection.ts";
import { hardDayConflict } from "./calendar.ts";
import { consumedEvidence } from "./evidence.ts";
import { basisFingerprint, digestOf, REVISION_PREFIX, validatePlanInvariants, workoutsOf } from "./revision.ts";
import { goalCapacity, type CapacityState } from "./package1.ts";
import { foundationStatus, type FoundationContext, type FoundationKey } from "./runningFoundations.ts";
import { template, totalSeconds } from "./library.ts";

/**
 * Package 2 (docs/scientific-training/CP_SCIENTIFIC_PACKAGE2_DECISIONS.md): beginner development, dynamic training basis
 * (basis_rebasing) and build-up plan. Isolated, pure, language-neutral (result codes, no texts).
 *
 * NOTHING HERE IS ACTIVE. Every entry point is locked unless ALL of these hold:
 *   1. the scientific policy is active for the context (production: off);
 *   2. the building block is approved AND enabled in runningFoundations.ts (production: none);
 *   3. the Package 2 approvals SW-P2-xx it needs are documented (production: none);
 *   4. the parameters are no longer drafts: while PACKAGE2_DRAFT.status is "draft", only a synthetic `test_only`
 *      context can evaluate them – a production or pilot context is always locked, whatever else is passed.
 * The legacy planner is not touched; the server, the adaptation and the revision path do not import this module.
 * The I envelope exception (SW-P2-08) and the finer long-run grid (SW-P2-09) have their own separate approvals.
 * Interruptions use only the existing conservative R path; no accelerated return is implemented.
 *
 * All values are Coach Peki drafts [P]/[S], NOT scientific or medical approvals.
 */
export type P2ApprovalId = "SW-P2-01" | "SW-P2-02" | "SW-P2-03" | "SW-P2-04" | "SW-P2-05" | "SW-P2-06" | "SW-P2-07" | "SW-P2-08" | "SW-P2-09" | "SW-P2-10";
type Draft<T> = { readonly value: T; readonly approval: P2ApprovalId };
const d = <T>(value: T, approval: P2ApprovalId): Draft<T> => Object.freeze({ value, approval });

export const PACKAGE2_DRAFT = Object.freeze({
  status: "draft" as "draft" | "approved",
  /** basis_rebasing: review after this many complete Monday–Sunday weeks since plan start or the last confirmed review. */
  checkpointWeeks: d(4, "SW-P2-01"),
  /** Upward: the documented median may raise the weekly basis by at most this ratio per review. */
  upwardCapRatio: d(1.10, "SW-P2-02"),
  /** Long-run reference: longest duration reached at least this often, tolerated and documented, in the window. */
  longRefRepeats: d(2, "SW-P2-03"),
  /** Decline: documented median below this share of the PLANNED minutes of the same weeks. */
  declineTrigger: d(0.90, "SW-P2-04"),
  /** Floor of a normal reduction per review (not for R or an active load signal). */
  downwardFloorRatio: d(0.80, "SW-P2-04"),
  /** Level hysteresis: a level drops only with a decline against the plan or via R. */
  hysteresis: d(true, "SW-P2-05"),
  /** Beginner path: tolerated loading weeks needed per confirmed step; one axis per step. */
  beginnerLoadWeeksPerStep: d(2, "SW-P2-07"),
  beginnerLongStep: d({ minutes: 5, ratio: 0.10 }, "SW-P2-07"),
  /** Easy dose ladder of level I (W04 variants inside H.easyMinutesRange I) and the dose of an added third session. */
  beginnerEasyLadder: d(["20", "25", "30"], "SW-P2-07"),
  /** Separately locked: a confirmed I step may exceed the B-5 envelope (basis × 1.05) up to basis × this ratio. */
  beginnerEnvelopeExceptionRatio: d(1.15, "SW-P2-08"),
  /** Separately locked: long-run steps in whole minutes instead of the 5-min W07 variants (draft units, see below). */
  fineLongRunGrid: d(1, "SW-P2-09"),
  /** Build-up → race plan: remaining weeks before the taper must cover phaseWindows.min build + specific. */
  transitionWindow: d("phaseWindows.min build + specific", "SW-P2-10"),
});

export const PACKAGE2_DOCUMENTED_APPROVALS: ReadonlySet<P2ApprovalId> = new Set<P2ApprovalId>();
export type Package2Context = { scientific: ScientificContext; foundations?: FoundationContext; approvals?: ReadonlySet<P2ApprovalId> };
export type Package2Locked = { status: "locked"; block: FoundationKey; missing: string[] };

const BASIS_APPROVALS: P2ApprovalId[] = ["SW-P2-01", "SW-P2-02", "SW-P2-03", "SW-P2-04", "SW-P2-05"];
function locked(block: FoundationKey, needed: P2ApprovalId[], ctx: Package2Context): Package2Locked | null {
  const missing: string[] = [];
  if (!scientificPolicyStatus(ctx.scientific).active) missing.push("SCIENTIFIC_POLICY");
  if (PACKAGE2_DRAFT.status === "draft" && ctx.scientific.mode !== "test_only") missing.push("DRAFT_NOT_ACTIVATABLE");
  if (foundationStatus(block, ctx.foundations).status !== "enabled") missing.push("FOUNDATION:" + block);
  const docs = ctx.approvals ?? PACKAGE2_DOCUMENTED_APPROVALS;
  for (const a of needed) if (!docs.has(a)) missing.push(a);
  return missing.length ? { status: "locked", block, missing } : null;
}
/** Whether a single separately locked draft option (SW-P2-08, SW-P2-09) may be evaluated. */
const optionOpen = (approval: P2ApprovalId, ctx: Package2Context) =>
  ctx.scientific.mode === "test_only" && scientificPolicyStatus(ctx.scientific).active && (ctx.approvals ?? PACKAGE2_DOCUMENTED_APPROVALS).has(approval);

// ---------------------------------------------------------------------------------------------------------------
// Single adjustments versus lasting basis
// ---------------------------------------------------------------------------------------------------------------
type Unit = Pick<PlannedWorkout, "id" | "date" | "kind"> & { scientific?: { durationSeconds?: number; reasonCodes?: string[] } };
/** Units a confirmed revision put into the plan, mapped to the unit they replaced (REVISION_PREFIX entries, before/after). */
function replacements(plan: PekiPlan): Map<string, Unit> {
  const map = new Map<string, Unit>();
  for (const a of plan.adjustments ?? []) {
    if (!String(a.id).startsWith(REVISION_PREFIX)) continue;
    let c: { before?: Unit[]; after?: Unit[] };
    try { c = JSON.parse(a.change); } catch { continue; }
    for (const after of c.after ?? []) {
      const before = (c.before ?? []).find((b) => b && b.date === after?.date && b.kind === after?.kind);
      if (after?.id && before) map.set(after.id, before);
    }
  }
  return map;
}
const isStep = (u: Unit) => Boolean(u.scientific?.reasonCodes?.includes("LONG_RUN_STEP_CANDIDATE"));
/**
 * Regular minutes of a confirmed one-off long-run step (B-4): traced back to the unit it replaced. Untraceable steps count
 * one step size less. Returns null for units that are not one-off steps.
 */
export function regularMinutesOfStep(plan: PekiPlan, unit: Unit): number | null {
  if (!isStep(unit)) return null;
  const map = replacements(plan);
  for (let u: Unit | undefined = unit, hops = 0; u && hops < 50; hops++) {
    const origin: Unit | undefined = u.id ? map.get(u.id) : undefined;
    if (origin) { u = origin; continue; }
    if (!isStep(u) && typeof u.scientific?.durationSeconds === "number") return u.scientific.durationSeconds / 60;
    break;
  }
  return Math.max(0, (unit.scientific?.durationSeconds ?? 0) / 60 - H.longRunStepMinutes.value);
}
/** Activities with one-off steps clipped to their regular planned minutes (distance scaled alike); nothing else changes. */
export function lastingActivities(plan: PekiPlan, activities: Activity[]): Activity[] {
  const clip = new Map<string, number>();
  for (const w of workoutsOf(plan)) {
    if (!w.linkedActivityId) continue;
    const regular = regularMinutesOfStep(plan, w);
    if (regular !== null) clip.set(w.linkedActivityId, regular);
  }
  return activities.map((a) => {
    const max = clip.get(a.id);
    if (max === undefined || !(a.duration > max)) return a;
    const factor = max / a.duration;
    return { ...a, duration: max, ...(typeof a.distance === "number" ? { distance: Math.round(a.distance * factor * 100) / 100 } : {}) };
  });
}

// ---------------------------------------------------------------------------------------------------------------
// basis_rebasing – four-week review (Monday–Sunday, Europe/Zurich local days)
// ---------------------------------------------------------------------------------------------------------------
export type StoredBasis = { level: BaseLevel; weeklyMinutes?: number; d30Minutes?: number; l30Km?: number; source: string };
export type BasisDecision = "not_due" | "protected_phase" | "insufficient_data" | "interruption" | "lower" | "raise" | "replace_self_report" | "unchanged";
export type BasisReview = {
  status: "review"; today: string; decision: BasisDecision; changed: boolean;
  current: StoredBasis; next: StoredBasis;
  window: {
    from: string; to: string; complete: boolean; consistent: boolean;
    documentedMedian?: number; plannedMedian?: number;
    longRefMinutes?: number; longRefKm?: number; freshLongRefMinutes?: number;
    /** Tolerated long runs whose documented value raised the reference: recorded as consumed (B-4), never reused. */
    evidenceUnits: string[];
    loadSignal: string | null;
  };
  reasons: string[];
};

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const nth = (xs: number[], n: number): number | undefined => xs.length >= n ? [...xs].sort((a, b) => b - a)[n - 1] : undefined;
const P2_BASIS_ENTRY = REVISION_PREFIX + "p2-basis:";
export const storedBasis = (plan: PekiPlan): StoredBasis => {
  const b = plan.scientific!.basis;
  return { level: b.level, weeklyMinutes: b.weeklyMinutes, d30Minutes: b.d30Minutes, l30Km: b.l30Km, source: b.source };
};
/** Day of plan creation or of the last confirmed basis review. */
export function reviewAnchor(plan: PekiPlan): string {
  const last = (plan.adjustments ?? []).filter((a) => String(a.id).startsWith(P2_BASIS_ENTRY)).map((a) => pekiLocalDay(a.createdAt)!).sort().pop();
  return last ?? plan.scientific!.today;
}
/** Complete Monday–Sunday weeks between the anchor's week and the current week. */
export const completeWeeksSince = (anchor: string, today: string) =>
  Math.max(0, Math.round((Date.parse(pekiMondayOf(today) + "T00:00:00Z") - Date.parse(pekiMondayOf(anchor) + "T00:00:00Z")) / 864e5 / 7) - (pekiMondayOf(anchor) === anchor ? 0 : 1));

export function reviewBasis(input: { state: SavedPekiState; activities: Activity[]; now: string; readiness?: PekiReadiness; force?: boolean }, ctx: Package2Context): BasisReview | Package2Locked | null {
  const lock = locked("basis_rebasing", BASIS_APPROVALS, ctx);
  if (lock) return lock;
  const plan = input.state.plan;
  const sci = plan.scientific;
  const today = pekiLocalDay(input.now);
  const goal = goalKey(plan.profile.distanceKm);
  if (!sci || !today || !goal) return null;
  const P = PACKAGE2_DRAFT;
  const current = storedBasis(plan);
  const lasting = lastingActivities(plan, input.activities);
  const fresh = assessBasis({ profile: plan.profile, activities: lasting, today, now: input.now });
  const blocks = fresh.blocks;
  const from = blocks[blocks.length - 1].from, to = blocks[0].to;
  const observed = blocks.filter((b) => b.coverage === "observed");
  const complete = blocks.length === 4 && blocks.every((b) => b.coverage === "observed" && b.kmComplete);
  const consistent = blocks.filter((b) => b.runs >= H.consistencyHint.value.runsPerBlock).length >= H.consistencyHint.value.blocks;
  const documentedMedian = observed.length >= 2 ? Math.round(median(observed.map((b) => b.minutes))) : undefined;
  // Planned minutes of the same weeks (only weeks the plan covers); a level-I plan plans less than its basis on purpose.
  const planned = blocks.map((b) => workoutsOf(plan).filter((w) => w.kind !== "race" && w.date >= b.from && w.date <= b.to))
    .filter((ws) => ws.length).map((ws) => ws.reduce((s, w) => s + (w.scientific?.durationSeconds ?? (w.durationMinutes ?? 0) * 60) / 60, 0));
  const plannedMedian = planned.length >= 2 ? Math.round(median(planned)) : undefined;
  // Tolerated, documented long runs (completed, linked, non-negative feedback) in the window, one-off steps clipped.
  const byId = new Map(lasting.map((a) => [a.id, a]));
  const consumed = consumedEvidence(plan);
  const tolerated = workoutsOf(plan).filter((w) => w.kind === "long" && w.status === "completed" && w.linkedActivityId && w.feedback && !negativeFeedback(w))
    .map((w) => ({ w, a: byId.get(w.linkedActivityId!) })).filter((x) => x.a && (pekiLocalDay(x.a.date) ?? "") >= from && (pekiLocalDay(x.a.date) ?? "") <= to)
    .map((x) => ({ id: x.w.id, minutes: x.a!.duration, km: typeof x.a!.distance === "number" ? x.a!.distance : undefined }));
  const n = P.longRefRepeats.value;
  const longRefMinutes = nth(tolerated.map((t) => t.minutes), n);
  const kms = tolerated.filter((t) => t.km !== undefined).map((t) => t.km!);
  const longRefKm = nth(kms, n);
  const freshUnits = tolerated.filter((t) => !consumed.has(t.id));
  const freshLongRefMinutes = nth(freshUnits.map((t) => t.minutes), n);
  const ctxB2 = b2Context(input.state, input.activities, input.now, input.readiness);
  const loadSignal = ctxB2.safety.state !== "normal" ? "SAFETY_" + ctxB2.safety.state : ctxB2.loadSignal;
  const negative = workoutsOf(plan).some((w) => w.feedback && w.date >= from && w.date <= to && negativeFeedback(w));
  const window = { from, to, complete, consistent, documentedMedian, plannedMedian, longRefMinutes, longRefKm, freshLongRefMinutes, evidenceUnits: [] as string[], loadSignal };
  const out = (decision: BasisDecision, next: StoredBasis, reasons: string[]): BasisReview => ({
    status: "review", today, decision, current, next, window, reasons,
    changed: next.level !== current.level || next.weeklyMinutes !== current.weeklyMinutes || next.d30Minutes !== current.d30Minutes || next.l30Km !== current.l30Km,
  });

  const taperFrom = sci.phases.find((p) => p.phase === "taper")?.from ?? plan.profile.eventDate;
  if (today >= taperFrom) return out("protected_phase", current, ["TAPER_OR_RACE_NO_REVIEW"]);
  if (fresh.level === "R" && current.level !== "R") {
    // Existing conservative R path (AD-13), on any Monday: level R, no weekly basis carried over (the planner uses its
    // level-I default), no accelerated return (SW-P2-06 stays open).
    return out("interruption", { level: "R", weeklyMinutes: undefined, d30Minutes: fresh.d30Minutes, l30Km: fresh.l30Km, source: fresh.source }, ["INTERRUPTION_R_PATH"]);
  }
  // Due every `checkpointWeeks` complete weeks after the anchor (nothing is stored for an unchanged review).
  const weeks = completeWeeksSince(reviewAnchor(plan), today);
  if (!input.force && (weeks < P.checkpointWeeks.value || weeks % P.checkpointWeeks.value !== 0)) return out("not_due", current, ["CHECKPOINT_NOT_DUE"]);
  if (fresh.level === "R") return out("unchanged", current, ["INTERRUPTION_CONTINUES"]);
  if (documentedMedian === undefined) return out("insufficient_data", current, ["HISTORY_PARTIAL"]);

  const reasons: string[] = [];
  if (!complete) reasons.push("WINDOW_INCOMPLETE");
  if (!consistent) reasons.push("NOT_CONSISTENT");
  if (loadSignal) reasons.push("LOAD_SIGNAL:" + loadSignal);
  if (negative) reasons.push("NEGATIVE_FEEDBACK");
  const cur = current.weeklyMinutes;
  const decline = plannedMedian !== undefined && documentedMedian < P.declineTrigger.value * plannedMedian;
  const selfReported = current.source === "self_reported" || current.source === "combined";
  const upwardOk = complete && consistent && !loadSignal && !negative;
  let decision: BasisDecision = "unchanged";
  let weekly = cur;
  if (decline) {
    decision = "lower";
    reasons.push("DECLINE_AGAINST_PLAN");
    const floor = loadSignal || cur === undefined ? 0 : Math.ceil(cur * P.downwardFloorRatio.value);
    weekly = Math.min(cur ?? documentedMedian, Math.max(documentedMedian, floor));
    if (cur !== undefined && weekly > documentedMedian) reasons.push("DOWNWARD_FLOOR");
  } else if (selfReported && complete && consistent) {
    decision = "replace_self_report";
    reasons.push("SELF_REPORT_REPLACED");
    weekly = cur === undefined ? documentedMedian
      : documentedMedian > cur ? (upwardOk ? Math.min(documentedMedian, Math.floor(cur * P.upwardCapRatio.value)) : cur)
      : Math.max(documentedMedian, Math.ceil(cur * P.downwardFloorRatio.value));
  } else if (cur === undefined || documentedMedian > cur) {
    if (upwardOk) {
      weekly = cur === undefined ? documentedMedian : Math.min(documentedMedian, Math.floor(cur * P.upwardCapRatio.value));
      if (cur !== undefined && weekly < documentedMedian) reasons.push("UPWARD_CAP");
    } else reasons.push("NO_RAISE_WITHOUT_COMPLETE_TOLERATED_WINDOW");
  }
  // Long-run reference and km reference.
  let d30 = current.d30Minutes, l30 = current.l30Km;
  const cap = (v: number | undefined, c: number | undefined) => c === undefined || v === undefined ? v : Math.min(v, c);
  if (decision === "lower") {
    const longest = Math.max(0, ...observedLongest(lasting, from, to));
    const ref = longRefMinutes ?? longest;
    if (d30 !== undefined) d30 = Math.min(d30, Math.max(ref, loadSignal ? 0 : d30 * P.downwardFloorRatio.value));
    if (l30 !== undefined && longRefKm !== undefined) l30 = Math.min(l30, Math.max(longRefKm, loadSignal ? 0 : l30 * P.downwardFloorRatio.value));
  } else if (decision === "replace_self_report" && longRefMinutes !== undefined) {
    d30 = d30 === undefined ? longRefMinutes : longRefMinutes > d30 ? (upwardOk ? cap(longRefMinutes, d30 * H.personalDurationFactor.value) : d30) : Math.max(longRefMinutes, d30 * P.downwardFloorRatio.value);
    if (longRefKm !== undefined) l30 = l30 === undefined ? longRefKm : longRefKm > l30 ? (upwardOk ? cap(longRefKm, l30 * H.personalDistanceFactor.value) : l30) : Math.max(longRefKm, l30 * P.downwardFloorRatio.value);
  } else if (upwardOk && freshLongRefMinutes !== undefined && freshLongRefMinutes > (d30 ?? 0)) {
    // Only fresh (not yet consumed) tolerated evidence raises the reference, never above the personal factor.
    d30 = cap(freshLongRefMinutes, d30 === undefined ? undefined : d30 * H.personalDurationFactor.value);
    const freshKm = nth(freshUnits.filter((t) => t.km !== undefined).map((t) => t.km!), n);
    if (freshKm !== undefined && freshKm > (l30 ?? 0)) l30 = cap(freshKm, l30 === undefined ? undefined : l30 * H.personalDistanceFactor.value);
    const used = [...freshUnits].sort((a, b) => b.minutes - a.minutes).slice(0, n);
    window.evidenceUnits = used.map((t) => t.id);
    reasons.push("LONG_REFERENCE_RAISED");
  }
  const r1 = (v: number | undefined) => v === undefined ? undefined : Math.round(v * 10) / 10;
  if (d30 !== current.d30Minutes) d30 = r1(d30);
  if (l30 !== current.l30Km) l30 = r1(l30);
  if (decision === "unchanged" && (weekly !== cur || d30 !== current.d30Minutes || l30 !== current.l30Km)) decision = "raise";
  // Level only from the values that will be stored.
  const meetsE = (weekly ?? 0) >= H.establishedBase.value.weeklyMinutes && (d30 ?? 0) >= H.establishedBase.value.longestMinutes && consistent && complete;
  let level: BaseLevel;
  const dropAllowed = decision === "lower";
  if (current.level === "X") level = dropAllowed ? (meetsE ? "E" : "I") : "X";
  else if (meetsE) level = "E";
  else if (current.level === "E" && P.hysteresis.value && !dropAllowed) { level = "E"; reasons.push("LEVEL_HYSTERESIS"); }
  else level = "I";
  if (current.level === "R" && level === "I") reasons.push("R_PATH_CONTINUES");
  if (level === "E" && current.level !== "E" && current.level !== "X") reasons.push("LEVEL_UP_E");
  if (current.level === "X" || level === "X") reasons.push("X_NOT_CHANGED_BY_PACKAGE2");
  const source = decision === "unchanged" ? current.source : "observed";
  return out(decision, { level, weeklyMinutes: weekly, d30Minutes: d30, l30Km: l30, source }, reasons);
}
function observedLongest(activities: Activity[], from: string, to: string): number[] {
  return activities.filter((a) => String(a.type).toLowerCase() === "running" && (pekiLocalDay(a.date) ?? "") >= from && (pekiLocalDay(a.date) ?? "") <= to).map((a) => a.duration);
}

// ---------------------------------------------------------------------------------------------------------------
// Preview → confirm / reject / repeat. Only future weeks (from the next Monday) change; nothing is saved here.
// ---------------------------------------------------------------------------------------------------------------
export type BasisPreview =
  | { ok: false; reason: "locked" | "no_change" | "planner_rejected" | "not_reviewable"; detail: string[] }
  | {
    ok: true; requestId: string; today: string; createdAt: string; expiresAt: string; effectiveFrom: string;
    expectedDigest: string; nextDigest: string; basisFingerprint: string;
    before: StoredBasis; after: StoredBasis; decision: BasisDecision; changedWeeks: number; next: SavedPekiState;
  };

export function previewBasisChange(input: { state: SavedPekiState; activities: Activity[]; now: string; requestId: string; review: BasisReview }, ctx: Package2Context): BasisPreview {
  const lock = locked("basis_rebasing", BASIS_APPROVALS, ctx);
  if (lock) return { ok: false, reason: "locked", detail: lock.missing };
  const { state, review } = input;
  if (!review.changed || !["raise", "lower", "replace_self_report", "interruption"].includes(review.decision)) return { ok: false, reason: "no_change", detail: [review.decision] };
  const plan = state.plan;
  const today = pekiLocalDay(input.now)!;
  if (review.today !== today) return { ok: false, reason: "not_reviewable", detail: ["REVIEW_FROM_OTHER_DAY"] };
  const effectiveFrom = pekiAddDays(pekiMondayOf(today), 7);
  const revision = (plan.scientific!.revision ?? 0) + 1;
  const result = generateScientificPlan({
    profile: plan.profile, activities: input.activities, now: input.now, context: ctx.scientific,
    planId: plan.planId, createdAt: plan.createdAt, firstDay: effectiveFrom, idPrefix: "p2b" + revision,
    basisOverride: { level: review.next.level, weeklyMinutes: review.next.weeklyMinutes, d30Minutes: review.next.d30Minutes, l30Km: review.next.l30Km,
      source: review.next.source as "observed" | "self_reported" | "combined" | "none", ...(review.next.source === "observed" && review.next.weeklyMinutes !== undefined ? { weeklyMinutesSource: "observed" as const } : {}) },
  });
  if (result.status !== "planCandidate") return { ok: false, reason: "planner_rejected", detail: [result.status, ...result.reasons] };
  const fresh = result.plan;
  // As in previewScientificUpgrade: a new demanding unit never sits next to a kept open hard unit of the current week or a
  // demanding unit completed in the last 7 days (B-3); such a unit is dropped (reduction only).
  const today0 = today;
  const keptHard = new Set([...workoutsOf(plan).filter((w) => w.date > today0 && w.date < effectiveFrom && w.status === "planned" && w.kind !== "easy").map((w) => w.date),
    ...executedHardUnits(plan, input.activities, today0).map((e) => e.day)]);
  for (const week of fresh.weeks) week.workouts = week.workouts.filter((w) => !(w.kind !== "race" && w.scientific && (w.scientific.load === "demanding" || w.scientific.load === "high")
    && hardDayConflict(plan.profile, w.date, keptHard) === "planned"));
  // Quality spacing (≥ 7 days) against kept open or recently completed quality units.
  const keptQuality = workoutsOf(plan).filter((w) => w.date < effectiveFrom && w.date >= pekiAddDays(today0, -7) && w.status !== "missed" && (w.scientific?.qualityWorkSeconds ?? 0) > 0).map((w) => w.date);
  for (const week of fresh.weeks) week.workouts = week.workouts.filter((w) => !((w.scientific?.qualityWorkSeconds ?? 0) > 0
    && keptQuality.some((q) => Math.round((Date.parse(w.date) - Date.parse(q)) / 864e5) < 7)));
  const keptWeeks = plan.weeks.map((w) => ({ ...w, workouts: w.workouts.filter((x) => x.date < effectiveFrom) })).filter((w) => w.workouts.length || w.startsOn < effectiveFrom);
  const maxNumber = Math.max(0, ...keptWeeks.map((w) => w.number));
  const newWeeks = fresh.weeks.filter((w) => w.startsOn >= effectiveFrom).map((w, i) => ({ ...w, number: maxNumber + i + 1, workouts: w.workouts.map((x) => ({ ...x, week: maxNumber + i + 1 })) }));
  const nextPlan: PekiPlan = {
    ...plan, weeks: [...keptWeeks, ...newWeeks], warnings: fresh.warnings,
    scientific: { ...fresh.scientific!, revision, today: plan.scientific!.today },
    adjustments: [...plan.adjustments, {
      id: P2_BASIS_ENTRY + input.requestId, createdAt: input.now,
      reason: "Confirmed Package 2 basis review (" + review.decision + ").",
      change: JSON.stringify({ kind: "basis_rebasing", decision: review.decision, before: [], after: [], basisBefore: review.current, basisAfter: review.next,
        window: { from: review.window.from, to: review.window.to }, ...(review.window.evidenceUnits.length ? { evidence: { kind: "long", units: review.window.evidenceUnits } } : {}) }),
    }],
  };
  const next: SavedPekiState = { ...state, plan: nextPlan, history: state.history ?? [] };
  const changedWeeks = newWeeks.length;
  return {
    ok: true, requestId: input.requestId, today, createdAt: input.now, expiresAt: new Date(Date.parse(input.now) + H.previewTtlMinutes.value * 60_000).toISOString(),
    effectiveFrom, expectedDigest: digestOf(state), nextDigest: digestOf(next), basisFingerprint: basisFingerprint(input.activities, plan, today),
    before: review.current, after: storedBasis(nextPlan), decision: review.decision, changedWeeks, next,
  };
}

export type PreviewDecision =
  | { status: "confirmed"; state: SavedPekiState }
  | { status: "rejected"; state: SavedPekiState }
  | { status: "already_applied"; state: SavedPekiState }
  | { status: "stale" | "invalid"; state: SavedPekiState; reason: string };

/** Explicit decision on a preview. Rejection and stale previews leave the state exactly as it is. */
export function decideBasisPreview(preview: Extract<BasisPreview, { ok: true }>, current: { state: SavedPekiState; activities: Activity[]; now: string }, decision: "confirm" | "reject"): PreviewDecision {
  const state = current.state;
  if ((state.plan.adjustments ?? []).some((a) => a.id === P2_BASIS_ENTRY + preview.requestId)) return { status: "already_applied", state };
  if (decision === "reject") return { status: "rejected", state };
  const today = pekiLocalDay(current.now);
  if (Date.parse(current.now) > Date.parse(preview.expiresAt) || today !== preview.today) return { status: "stale", state, reason: "STALE_PREVIEW" };
  if (digestOf(state) !== preview.expectedDigest) return { status: "stale", state, reason: "STATE_CHANGED" };
  if (basisFingerprint(current.activities, state.plan, today!) !== preview.basisFingerprint) return { status: "stale", state, reason: "DATA_CHANGED" };
  if (preview.next.plan.weeks.flatMap((w) => w.workouts).some((w) => w.date >= preview.effectiveFrom && workoutsOf(state.plan).some((o) => o.id === w.id && o.status !== "planned")))
    return { status: "invalid", state, reason: "BOOKED_UNIT_REPLACED" };
  // Only the new future weeks are checked against the new basis; the kept current week stays as it was (no retroactive change).
  const futureOnly = { ...preview.next.plan, weeks: preview.next.plan.weeks.map((w) => ({ ...w, workouts: w.workouts.filter((x) => x.date >= preview.effectiveFrom) })) };
  const violation = validatePlanInvariants(futureOnly, today!);
  if (violation) return { status: "invalid", state, reason: String(violation) };
  return { status: "confirmed", state: preview.next };
}

// ---------------------------------------------------------------------------------------------------------------
// Consistency: level, stored basis and plan never contradict each other
// ---------------------------------------------------------------------------------------------------------------
export type ConsistencyViolation = { code: "WEEK_OVER_B5" | "LONG_OVER_CAP" | "LEVEL_TEMPLATE" | "EASY_OVER_I_RANGE" | "TOO_MANY_I_RUNS"; date: string; detail: string };
export function package2Consistency(plan: PekiPlan, from: string, opts: { exceptionRatio?: number } = {}): ConsistencyViolation[] {
  const sci = plan.scientific!;
  const goal = goalKey(plan.profile.distanceKm)!;
  const b = sci.basis;
  const out: ConsistencyViolation[] = [];
  const caps = longRunCaps(goal, b.level, b);
  const weekly = b.weeklyMinutes ?? (b.level === "E" || b.level === "X" ? undefined : 75);
  const limit = weekly === undefined ? Infinity : weekly * (opts.exceptionRatio ?? H.weeklyEnvelopeReviewRatio.value) + 1e-6;
  const taperFrom = sci.phases.find((p) => p.phase === "taper")?.from ?? plan.profile.eventDate;
  const future = workoutsOf(plan).filter((w) => w.date >= from && w.kind !== "race" && w.scientific);
  const mondays = [...new Set(future.map((w) => pekiMondayOf(w.date)))];
  for (const m of mondays) {
    const ws = future.filter((w) => pekiMondayOf(w.date) === m);
    const minutes = ws.reduce((s, w) => s + w.scientific!.durationSeconds / 60, 0);
    if (m < taperFrom && minutes > limit) out.push({ code: "WEEK_OVER_B5", date: m, detail: Math.round(minutes) + " > " + Math.round(limit) });
    if ((b.level === "I" || b.level === "R") && ws.length > 3) out.push({ code: "TOO_MANY_I_RUNS", date: m, detail: String(ws.length) });
  }
  for (const w of future) {
    const min = w.scientific!.durationSeconds / 60;
    if (w.kind === "long" && ((caps.minutesCap !== undefined && min > caps.minutesCap + 1e-6) || min > caps.absoluteMinutes + 1e-6)) out.push({ code: "LONG_OVER_CAP", date: w.date, detail: min + " > " + (caps.minutesCap ?? caps.absoluteMinutes) });
    if ((b.level === "I" || b.level === "R") && w.kind === "easy" && min > H.easyMinutesRange.value.I[1] + 1e-6) out.push({ code: "EASY_OVER_I_RANGE", date: w.date, detail: String(min) });
    try {
      const t = template(w.scientific!.templateId);
      const rank = { U: 0, R: 1, I: 1, E: 2, X: 3 }[b.level];
      if ((t.minBase === "E" && rank < 2) || (t.minBase === "X" && rank < 3)) out.push({ code: "LEVEL_TEMPLATE", date: w.date, detail: t.id });
    } catch { /* draft unit (fine grid) – checked by the document validator, which rejects it */ }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// beginner_plan – one axis per confirmed step, B-5 kept
// ---------------------------------------------------------------------------------------------------------------
export type BeginnerAxis = "easy" | "frequency" | "long";
export type BeginnerWeek = { easyMinutes: number[]; longMinutes: number | null; protected: boolean; freeNonAdjacentDay: boolean };
export type BeginnerAxisCheck = { axis: BeginnerAxis; ok: boolean; reason: string; weekAfter?: number };
export type BeginnerStep =
  | { status: "step"; axis: BeginnerAxis; after: { easyMinutes: number[]; longMinutes: number | null }; weekBefore: number; weekAfter: number;
      envelope: { b5: number; exceptionLimit: number; used: "b5" | "exception_draft" }; draftUnit: boolean; checks: BeginnerAxisCheck[] }
  | { status: "no_step"; reasons: string[]; checks: BeginnerAxisCheck[]; envelope: { b5: number; exceptionLimit: number } };

export function proposeBeginnerStep(input: { goal: GoalKey; basis: StoredBasis; week: BeginnerWeek; toleratedLoadWeeks: number; lastAxis?: BeginnerAxis; easyPaceSecondsPerKm?: number }, ctx: Package2Context): BeginnerStep | Package2Locked {
  const lock = locked("beginner_plan", ["SW-P2-07"], ctx);
  if (lock) return lock;
  const P = PACKAGE2_DRAFT;
  const { basis, week } = input;
  const weekly = basis.weeklyMinutes ?? 75; // planner default of level I (planner.ts weeklyBase)
  const b5 = weekly * H.weeklyEnvelopeReviewRatio.value;
  const exceptionOpen = optionOpen("SW-P2-08", ctx);
  const exceptionLimit = weekly * P.beginnerEnvelopeExceptionRatio.value;
  const envelope = { b5: Math.round(b5 * 10) / 10, exceptionLimit: Math.round(exceptionLimit * 10) / 10 };
  if (basis.level !== "I") return { status: "no_step", reasons: [basis.level === "R" ? "R_PATH_ONLY" : "NOT_LEVEL_I"], checks: [], envelope };
  if (week.protected) return { status: "no_step", reasons: ["PROTECTED_WEEK"], checks: [], envelope };
  if (input.toleratedLoadWeeks < P.beginnerLoadWeeksPerStep.value) return { status: "no_step", reasons: ["NEEDS_TOLERATED_LOAD_WEEKS"], checks: [], envelope };
  const ladder = P.beginnerEasyLadder.value.map((k) => totalSeconds(template("W04").variants.find((v) => v.key === k)!.segments) / 60);
  const before = week.easyMinutes.reduce((s, m) => s + m, 0) + (week.longMinutes ?? 0);
  const order: BeginnerAxis[] = ["easy", "frequency", "long"];
  const start = input.lastAxis ? (order.indexOf(input.lastAxis) + 1) % 3 : 0;
  const checks: BeginnerAxisCheck[] = [];
  const fits = (after: number): "b5" | "exception_draft" | null => after <= b5 + 1e-6 ? "b5" : exceptionOpen && after <= exceptionLimit + 1e-6 ? "exception_draft" : null;
  for (let k = 0; k < 3; k++) {
    const axis = order[(start + k) % 3];
    let easy = [...week.easyMinutes], long = week.longMinutes, draftUnit = false;
    if (axis === "easy") {
      const i = easy.length ? easy.indexOf(Math.min(...easy)) : -1;
      const nextDose = i >= 0 ? ladder.find((m) => m > easy[i] + 1e-6) : undefined;
      if (nextDose === undefined || nextDose > H.easyMinutesRange.value.I[1]) { checks.push({ axis, ok: false, reason: "EASY_AT_I_MAXIMUM" }); continue; }
      easy[i] = nextDose;
    } else if (axis === "frequency") {
      if (easy.length + (long !== null ? 1 : 0) >= 3) { checks.push({ axis, ok: false, reason: "I_MAX_RUNS" }); continue; }
      if (!week.freeNonAdjacentDay) { checks.push({ axis, ok: false, reason: "NO_FREE_RECOVERY_DAY" }); continue; }
      easy.push(ladder[0]);
    } else {
      if (long === null) { checks.push({ axis, ok: false, reason: "NO_LONG_RUN" }); continue; }
      const caps = longRunCaps(input.goal, "I", basis);
      const kmMinutes = input.easyPaceSecondsPerKm ? caps.kmCap * input.easyPaceSecondsPerKm / 60 : Infinity;
      const cap = Math.min(caps.minutesCap ?? caps.absoluteMinutes, caps.absoluteMinutes, kmMinutes);
      let nextLong: number | undefined;
      if (optionOpen("SW-P2-09", ctx)) {
        const step = Math.max(P.fineLongRunGrid.value, Math.min(P.beginnerLongStep.value.minutes, Math.floor(long * P.beginnerLongStep.value.ratio)));
        // The step may be smaller than the grid step so that the week stays inside the B-5 budget (or the locked exception).
        const others = easy.reduce((s2, m) => s2 + m, 0);
        const budget = (exceptionOpen ? exceptionLimit : b5) - others;
        nextLong = Math.min(long + step, Math.floor(cap), Math.floor(budget + 1e-6));
        if (!(nextLong > long)) nextLong = undefined;
        draftUnit = nextLong !== undefined && !template("W07").variants.some((v) => totalSeconds(v.segments) / 60 === nextLong);
      } else {
        nextLong = template("W07").variants.map((v) => totalSeconds(v.segments) / 60).find((m) => m > long! + 1e-6);
        if (nextLong !== undefined && nextLong > cap + 1e-6) { checks.push({ axis, ok: false, reason: "LONG_RUN_CAP_5MIN_GRID" }); continue; }
      }
      if (nextLong === undefined) { checks.push({ axis, ok: false, reason: "LONG_RUN_CAP" }); continue; }
      long = nextLong;
    }
    const after = easy.reduce((s, m) => s + m, 0) + (long ?? 0);
    const used = fits(after);
    if (!used) { checks.push({ axis, ok: false, reason: exceptionOpen ? "OVER_EXCEPTION_LIMIT" : "B5_WEEK_BUDGET", weekAfter: after }); continue; }
    checks.push({ axis, ok: true, reason: used === "b5" ? "WITHIN_B5" : "I_ENVELOPE_EXCEPTION_DRAFT", weekAfter: after });
    return { status: "step", axis, after: { easyMinutes: easy, longMinutes: long }, weekBefore: before, weekAfter: after, envelope: { ...envelope, used }, draftUnit, checks };
  }
  return { status: "no_step", reasons: [...new Set(checks.map((c) => c.reason))], checks, envelope };
}

// ---------------------------------------------------------------------------------------------------------------
// build_up_plan – decision only (the planner mode without W18–W21 is not implemented, see decision template §10)
// ---------------------------------------------------------------------------------------------------------------
export type BuildUpDecision = {
  status: "evaluated"; capacity: CapacityState | "not_assessed";
  mode: "race_plan" | "build_up";
  transition: "not_needed" | "preview_possible" | "window_too_short" | "capacity_missing";
  remainingWeeks: number; requiredWeeks: number;
  /** Never a promise: future_possible and not_yet_sufficient are no statement about later reachability. */
  guaranteed: false; reasons: string[];
};
export const RACE_SPECIFIC_TEMPLATES = Object.freeze(["W18", "W19", "W20", "W21"]);
export const raceSpecificUnits = (plan: PekiPlan, from: string) =>
  workoutsOf(plan).filter((w) => w.date >= from && w.status === "planned" && RACE_SPECIFIC_TEMPLATES.includes(w.scientific?.templateId ?? ""));

export function buildUpDecision(input: { plan: PekiPlan; today: string; currentMode?: "race_plan" | "build_up" }, ctx: Package2Context): BuildUpDecision | Package2Locked | null {
  const lock = locked("build_up_plan", ["SW-P2-10"], ctx);
  if (lock) return lock;
  const { plan, today } = input;
  const goal = goalKey(plan.profile.distanceKm);
  if (!plan.scientific || !goal) return null;
  const cap = goalCapacity(plan, ctx.foundations);
  if (!cap || cap.status !== "enabled") return { status: "locked", block: "goal_capacity_check", missing: ["FOUNDATION:goal_capacity_check"] };
  const taperFrom = plan.scientific.phases.find((p) => p.phase === "taper")?.from ?? plan.profile.eventDate;
  const remainingWeeks = Math.max(0, Math.floor((Date.parse(taperFrom) - Date.parse(pekiAddDays(pekiMondayOf(today), 7))) / 864e5 / 7));
  const [, build, specific] = H.phaseWindows.value[goal].min;
  const requiredWeeks = build + specific;
  const state = cap.state;
  const base = { status: "evaluated" as const, capacity: state, remainingWeeks, requiredWeeks, guaranteed: false as const };
  if (state === "not_assessed") return { ...base, mode: "race_plan", transition: "not_needed", reasons: ["NO_CAPACITY_THRESHOLD_FOR_GOAL"] };
  const mode = input.currentMode ?? "race_plan";
  // E-4: only "not yet sufficient" leads to the build-up plan; "future possible" keeps the race plan with an honest note.
  if (state === "not_yet_sufficient") return { ...base, mode: "build_up", transition: "capacity_missing", reasons: ["NOT_A_GUARANTEE", "RACE_GOAL_AND_DATE_KEPT", ...(mode === "race_plan" ? ["BUILD_UP_PREVIEW_REQUIRED"] : [])] };
  if (mode === "race_plan") return { ...base, mode: "race_plan", transition: "not_needed", reasons: state === "future_possible" ? ["NOT_A_GUARANTEE"] : [] };
  if (state === "future_possible") return { ...base, mode: "build_up", transition: "capacity_missing", reasons: ["NOT_A_GUARANTEE", "RACE_GOAL_AND_DATE_KEPT"] };
  if (remainingWeeks < requiredWeeks) return { ...base, mode: "build_up", transition: "window_too_short", reasons: ["NO_COMPRESSION", "RACE_GOAL_AND_DATE_KEPT"] };
  return { ...base, mode: "build_up", transition: "preview_possible", reasons: ["CONFIRMATION_REQUIRED"] };
}
