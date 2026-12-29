import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan, PekiReadiness, PlannedWorkout, TrainingWeek } from "../pekiEngine.ts";
import type { SavedPekiState } from "../pekiState.ts";
import { pekiAddDays, pekiLocalDay, pekiMondayOf } from "../pekiRunEligibility.ts";
import { H, SCIENTIFIC_TEMPLATES_VERSION_P2, scientificPolicyStatus, type BaseLevel, type GoalKey, type ScientificContext } from "./config.ts";
import { assessBasis, toleratedQuality, nthLargest as nth } from "./observation.ts";
import { generateScientificPlan, goalKey, longRunCaps } from "./planner.ts";
import { fitStoredState, p3PlannerOptions } from "./package3Core.ts";
import { b2Context, executedHardUnits, negativeFeedback } from "./protection.ts";
import { hardDayConflict } from "./calendar.ts";
import { consumedEvidence, isProtectedWeek, reductionAnsweredUntil } from "./evidence.ts";
import { rebuildOf, STAGE3_DRAFT, type Stage3Rules } from "./stage3.ts";
import { loadState, loadStateChanged, type LoadState } from "./loadState.ts";
import { basisFingerprint, digestOf, validateScientificRevision, workoutsOf } from "./revision.ts";
import { goalCapacity, type CapacityState } from "./package1.ts";
import { foundationStatus, type FoundationContext, type FoundationKey } from "./runningFoundations.ts";
import { template, totalSeconds, variantsOf } from "./library.ts";
import type { Package2PlanState, Package3PlanState } from "./types.ts";
import { P2_EXCEPTION_RATIO_DRAFT, P2_BASIS_ENTRY, P2_BEGINNER_ENTRY, P2_MODE_ENTRY, PACKAGE2_ENTRY, RACE_SPECIFIC_TEMPLATES, effectiveBasis, minDefined, package2Consistency, raceSpecificUnits, storedBasis, type ConsistencyViolation, type StoredBasis } from "./package2Core.ts";
export { PACKAGE2_ENTRY, RACE_SPECIFIC_TEMPLATES, effectiveBasis, package2Consistency, raceSpecificUnits, storedBasis, type ConsistencyViolation, type StoredBasis };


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
 * The legacy planner is not touched. Package 2B: the server core (server.ts) builds every Package 2 preview with this
 * module from its own data; revision.ts validates the result (validateScientificRevision, "peki-revision:p2-" entries).
 * The I envelope exception (SW-P2-08), the finer long-run grid (SW-P2-09) and long-run steps that raise the long-run
 * share of a level-I week above H.longRunShareReview (SW-P2-11) have their own separate approvals.
 * Interruptions use only the existing conservative R path; no accelerated return is implemented.
 *
 * All values are Coach Peki drafts [P]/[S], NOT scientific or medical approvals.
 */
export type P2ApprovalId = "SW-P2-01" | "SW-P2-02" | "SW-P2-03" | "SW-P2-04" | "SW-P2-05" | "SW-P2-06" | "SW-P2-07" | "SW-P2-08" | "SW-P2-09" | "SW-P2-10" | "SW-P2-11";
type Draft<T> = { readonly value: T; readonly approval: P2ApprovalId };
const d = <T>(value: T, approval: P2ApprovalId): Draft<T> => Object.freeze({ value, approval });

export const PACKAGE2_DRAFT = Object.freeze({
  status: "draft" as "draft" | "approved",
  /** basis_rebasing: review after this many complete Monday–Sunday weeks since plan start or the last confirmed review. */
  checkpointWeeks: d(4, "SW-P2-01"),
  /** Upward: the documented median may raise the weekly basis by at most this ratio per review. */
  upwardCapRatio: d(1.10, "SW-P2-02"),
  /** Long-run reference: longest duration reached at least this often, tolerated and documented, in the window. */
  longRefRepeats: d(H.longRunReferenceRepeats.value, "SW-P2-03"),
  /** Decline: median weekly fulfilment (documented / planned minutes of each week) below this share. Final validation: 0.80 (was
   *  0.90) – the value the decision documents name for normal deviations (SW-P3-11 "lower only below 80 %"); with 0.90
   *  ordinary weeks of 80–90 % lowered the basis at every checkpoint and re-planned weeks shrank step by step. */
  declineTrigger: d(0.80, "SW-P2-04"),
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
  beginnerEnvelopeExceptionRatio: d(P2_EXCEPTION_RATIO_DRAFT, "SW-P2-08"),
  /** Separately locked: long-run steps in whole minutes instead of the 5-min W07 variants (draft units, see below). */
  fineLongRunGrid: d(1, "SW-P2-09"),
  /** Build-up → race plan: remaining weeks before the taper must cover phaseWindows.min build + specific. */
  transitionWindow: d("phaseWindows.min build + specific", "SW-P2-10"),
  /**
   * Package 2B: separately locked. A beginner long-run step that raises the long-run share of the week above
   * H.longRunShareReview (0.45, existing review hint) waits for a decision (simulation: up to 58 % under B-5).
   */
  beginnerLongShare: d("H.longRunShareReview", "SW-P2-11"),
  /**
   * Package 2B: checkpoint after `checkpointWeeks` complete weeks; when the week that would start the new plan is a
   * deload week, the checkpoint moves to the Monday after that deload (review after the deload, never twice, never
   * before 4 complete weeks).
   */
  checkpointAfterDeload: d(true, "SW-P2-01"),
});

export const PACKAGE2_DOCUMENTED_APPROVALS: ReadonlySet<P2ApprovalId> = new Set<P2ApprovalId>();
/**
 * `scientific` gates the draft (only `test_only` may evaluate it while PACKAGE2_DRAFT is a draft). `planContext` is the
 * context the re-planned weeks are generated with (server: the context the plan was created with); default `scientific`.
 */
export type Package2Context = { scientific: ScientificContext; foundations?: FoundationContext; approvals?: ReadonlySet<P2ApprovalId>; planContext?: ScientificContext;
  /** Stage-3 rules open for this request (stage3.ts; production: undefined) and a healthy break named in it. */
  stage3?: Stage3Rules; healthyBreak?: boolean };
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
// Stored basis: long-term basis versus currently evidenced load (Package 2B, Codex P2 200/80)
// ---------------------------------------------------------------------------------------------------------------
export type BasisDecision = "not_due" | "protected_phase" | "insufficient_data" | "interruption" | "lower" | "raise" | "replace_self_report" | "unchanged";
export type Checkpoint = { due: boolean; reason: "regular" | "after_deload" | "not_due"; weeksSinceAnchor: number; anchor: string; checkpointDate: string | null; nextCheckpoint: string | null };
export type BasisReview = {
  status: "review"; today: string; decision: BasisDecision; changed: boolean;
  current: StoredBasis; next: StoredBasis; checkpoint: Checkpoint;
  window: {
    from: string; to: string; complete: boolean; consistent: boolean;
    documentedMedian?: number; plannedMedian?: number;
    longRefMinutes?: number; longRefKm?: number;
    loadSignal: string | null;
  };
  reasons: string[];
  /** Rebuild after a healthy break (stage 3), recorded with the confirmed change. */
  rebuild?: { steps: number; finished: boolean };
};

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export const packageState = (plan: PekiPlan): Package2PlanState => plan.scientific!.package2 ?? {
  longTerm: { level: plan.scientific!.basis.level, weeklyMinutes: plan.scientific!.basis.weeklyMinutes, d30Minutes: plan.scientific!.basis.d30Minutes, l30Km: plan.scientific!.basis.l30Km, source: plan.scientific!.basis.source },
  mode: "race_plan",
};

/** Day of plan creation or of the last confirmed basis review. */
export function reviewAnchor(plan: PekiPlan): string {
  const last = (plan.adjustments ?? []).filter((a) => String(a.id).startsWith(P2_BASIS_ENTRY)).map((a) => pekiLocalDay(a.createdAt)!).sort().pop();
  return last ?? plan.scientific!.today;
}
/** Complete Monday–Sunday weeks between the anchor's week and the current week. */
export const completeWeeksSince = (anchor: string, today: string) =>
  Math.max(0, Math.round((Date.parse(pekiMondayOf(today) + "T00:00:00Z") - Date.parse(pekiMondayOf(anchor) + "T00:00:00Z")) / 864e5 / 7) - (pekiMondayOf(anchor) === anchor ? 0 : 1));
const firstCompleteMonday = (anchor: string) => pekiMondayOf(anchor) === anchor ? anchor : pekiAddDays(pekiMondayOf(anchor), 7);
const isDeloadWeek = (plan: PekiPlan, monday: string) => Boolean(plan.weeks.find((w) => pekiMondayOf(w.startsOn) === monday)?.scientific?.deload);

/**
 * Checkpoint schedule (SW-P2-01, deterministic, nothing stored for unchanged reviews): from the anchor, every
 * `checkpointWeeks` complete weeks; if the week starting at that checkpoint is a deload week, the checkpoint moves to the
 * Monday after the deload. The chain continues from each checkpoint, so a deload never adds a second review and no
 * review comes before 4 complete weeks. A checkpoint is due during its whole calendar week (Monday–Sunday): the
 * repeated evaluation in that week gives the same result (idempotent), the next week is the next checkpoint's turn.
 */
export function checkpointOf(plan: PekiPlan, today: string): Checkpoint {
  const anchor = reviewAnchor(plan);
  const start = firstCompleteMonday(anchor);
  const weeks = completeWeeksSince(anchor, today);
  const P = PACKAGE2_DRAFT;
  const chain: Array<{ n: number; reason: "regular" | "after_deload" }> = [];
  for (let c = 0; c <= weeks + P.checkpointWeeks.value + 1 && chain.length < 200;) {
    let n = c + P.checkpointWeeks.value, reason: "regular" | "after_deload" = "regular";
    if (P.checkpointAfterDeload.value && isDeloadWeek(plan, pekiAddDays(start, 7 * n))) { n += 1; reason = "after_deload"; }
    chain.push({ n, reason });
    c = n;
  }
  const hit = chain.find((x) => x.n === weeks);
  const next = chain.find((x) => x.n > weeks);
  const dateOf = (n: number) => pekiAddDays(start, 7 * n);
  return { due: Boolean(hit), reason: hit ? hit.reason : "not_due", weeksSinceAnchor: weeks, anchor, checkpointDate: hit ? dateOf(hit.n) : null, nextCheckpoint: next ? dateOf(next.n) : null };
}

// ---------------------------------------------------------------------------------------------------------------
// basis_rebasing – four-week review (Monday–Sunday, Europe/Zurich local days)
// ---------------------------------------------------------------------------------------------------------------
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
  const checkpoint = checkpointOf(plan, today);
  // Load model stage 2: the review confirms the shared load state (loadState.ts), it keeps no reference of its own.
  const load = loadState(plan, input.activities, today);
  const fresh = assessBasis({ profile: plan.profile, activities: input.activities, today, now: input.now });
  const blocks = fresh.blocks;
  const from = blocks[blocks.length - 1].from, to = blocks[0].to;
  // R1: deload, taper, race and partial weeks say nothing about the sustained load – neither up nor down.
  const observed = blocks.filter((b) => b.coverage === "observed" && !isProtectedWeek(plan, b.from));
  const complete = blocks.length === 4 && blocks.every((b) => b.coverage === "observed" && b.kmComplete);
  const consistent = blocks.filter((b) => b.runs >= H.consistencyHint.value.runsPerBlock).length >= H.consistencyHint.value.blocks;
  const regularMedian = observed.length >= 2 ? Math.round(median(observed.map((b) => b.minutes))) : undefined;
  // R6: what was carried last counts as well – an easy week run in full after weak weeks is no reason to plan even less.
  let latest = blocks[0].coverage === "observed" && isProtectedWeek(plan, blocks[0].from) ? Math.round(blocks[0].minutes) : 0;
  // SW-S3-4: at the end of the restart path the weeks rise; the last regular week carried in full is the load, not their median.
  if (ctx.stage3?.stable && current.level === "R") latest = Math.max(latest, Math.round(load.weeks.find((w) => w.tolerated && w.countedMinutes >= 0.8 * w.plannedMinutes)?.countedMinutes ?? 0));
  const documentedMedian = regularMedian === undefined ? undefined : Math.max(regularMedian, latest);
  // Planned minutes of the same weeks (only weeks the plan covers); a level-I plan plans less than its basis on purpose.
  const planned = blocks.filter((b) => !isProtectedWeek(plan, b.from)).map((b) => workoutsOf(plan).filter((w) => w.kind !== "race" && w.date >= b.from && w.date <= b.to))
    .filter((ws) => ws.length).map((ws) => ws.reduce((s, w) => s + (w.scientific?.durationSeconds ?? (w.durationMinutes ?? 0) * 60) / 60, 0));
  const plannedMedian = planned.length >= 2 ? Math.round(median(planned)) : undefined;
  // Final validation: the decline check compares each week with its own plan (median of documented / planned per week).
  // Two separate medians were biased: every 4-week window holds one deload week, which lowers the documented median but
  // not the planned one, so a single missed unit in another week already looked like a decline.
  // A week already answered by a confirmed reduction (Package 2 or 3) is no reason for a second one.
  const answered = reductionAnsweredUntil(plan);
  // The week the plan started in is never complete (units before the creation could not be run): no reason either.
  // A deload week counts here: compared with its own plan it shows whether the plan is followed.
  const ratios = blocks.filter((b) => b.coverage === "observed" && b.from > pekiMondayOf(sci.today) && (!answered || b.from >= answered)).map((b) => {
    const ws = workoutsOf(plan).filter((w) => w.kind !== "race" && w.date >= b.from && w.date <= b.to);
    const p = ws.reduce((s, w) => s + (w.scientific?.durationSeconds ?? (w.durationMinutes ?? 0) * 60) / 60, 0);
    return p > 0 ? b.minutes / p : undefined;
  }).filter((r): r is number => r !== undefined);
  const fulfilmentMedian = ratios.length >= 2 ? median(ratios) : undefined;
  // Tolerated, documented long runs (completed, linked, non-negative feedback) in the window.
  const byId = new Map(input.activities.map((a) => [a.id, a]));
  const tolerated = workoutsOf(plan).filter((w) => w.kind === "long" && w.status === "completed" && w.linkedActivityId && w.feedback && !negativeFeedback(w))
    .map((w) => ({ w, a: byId.get(w.linkedActivityId!) })).filter((x) => x.a && (pekiLocalDay(x.a.date) ?? "") >= from && (pekiLocalDay(x.a.date) ?? "") <= to)
    .map((x) => ({ id: x.w.id, minutes: x.a!.duration, km: typeof x.a!.distance === "number" ? x.a!.distance : undefined }));
  const n = P.longRefRepeats.value;
  const longRefMinutes = nth(tolerated.map((t) => t.minutes), n);
  const kms = tolerated.filter((t) => t.km !== undefined).map((t) => t.km!);
  const longRefKm = nth(kms, n);
  const ctxB2 = b2Context(input.state, input.activities, input.now, input.readiness, ctx.stage3);
  const loadSignal = ctxB2.safety.state !== "normal" ? "SAFETY_" + ctxB2.safety.state : ctxB2.loadSignal;
  const negative = workoutsOf(plan).some((w) => w.feedback && w.date >= from && w.date <= to && negativeFeedback(w));
  const window = { from, to, complete, consistent, documentedMedian, plannedMedian, longRefMinutes, longRefKm, loadSignal };
  const same = (a: StoredBasis, b: StoredBasis) => a.level === b.level && a.weeklyMinutes === b.weeklyMinutes && a.d30Minutes === b.d30Minutes && a.l30Km === b.l30Km
    && a.currentWeeklyMinutes === b.currentWeeklyMinutes && a.currentD30Minutes === b.currentD30Minutes;
  const out = (decision: BasisDecision, next: StoredBasis, reasons: string[]): BasisReview => ({
    status: "review", today, decision, current, next, window, reasons, checkpoint, changed: !same(next, current),
  });

  const taperFrom = sci.phases.find((p) => p.phase === "taper")?.from ?? plan.profile.eventDate;
  if (today >= taperFrom) return out("protected_phase", current, ["TAPER_OR_RACE_NO_REVIEW"]);
  // Stage 3 (SW-S3-2 + MED-S3-2, closed in production): the earlier load stays known, the current one follows successful units.
  const way = rebuildOf(plan, input.activities, today, ctx.stage3);
  if (way && current.level !== "R") {
    // A break never ends in more load without a current, unremarkable check-in; before the return the plan only gets lighter.
    if (loadSignal && !(loadSignal === "SAFETY_unknown" && !way.returned)) return out("unchanged", current, ["REBUILD_HOLD", "LOAD_SIGNAL:" + loadSignal]);
    const w = Math.floor(way.weekly), dMin = Math.round(way.long), next: StoredBasis = { ...current, source: "observed" };
    delete next.currentWeeklyMinutes; delete next.currentD30Minutes;
    if (!way.finished && current.weeklyMinutes !== undefined && w < current.weeklyMinutes) next.currentWeeklyMinutes = w;
    if (!way.finished && current.d30Minutes !== undefined && dMin < current.d30Minutes) next.currentD30Minutes = dMin;
    next.level = way.finished && way.level ? way.level as BaseLevel : w >= H.establishedBase.value.weeklyMinutes && dMin >= H.establishedBase.value.longestMinutes ? "E" : "I";
    return { ...out(way.steps > 0 ? "raise" : "lower", next, [way.finished ? "REBUILD_COMPLETE" : "REBUILD_STEP_" + way.steps]), rebuild: { steps: way.steps, finished: way.finished } };
  }
  if (fresh.level === "R" && current.level !== "R") {
    // Existing conservative R path (AD-13), on any Monday: level R, no weekly basis and no evidenced load carried over
    // (the planner uses its level-I default), no accelerated return (SW-P2-06 stays open).
    // A break never raises a reference: a longest run slightly above the stored value made the server refuse this reduction.
    const atMost = (v: number | undefined, stored: number | undefined) => v === undefined || stored === undefined ? v : Math.min(v, stored);
    return out("interruption", { level: "R", weeklyMinutes: undefined, d30Minutes: atMost(fresh.d30Minutes, current.d30Minutes), l30Km: atMost(fresh.l30Km, current.l30Km), source: fresh.source }, ["INTERRUPTION_R_PATH"]);
  }
  if (!input.force && !checkpoint.due) return out("not_due", current, ["CHECKPOINT_NOT_DUE"]);
  const reasons: string[] = [checkpoint.reason === "after_deload" ? "CHECKPOINT_AFTER_DELOAD" : "CHECKPOINT_REGULAR"];
  if (fresh.level === "R") return out("unchanged", current, [...reasons, "INTERRUPTION_CONTINUES"]);
  if (documentedMedian === undefined) return out("insufficient_data", current, [...reasons, "HISTORY_PARTIAL"]);

  if (!complete) reasons.push("WINDOW_INCOMPLETE");
  if (!consistent) reasons.push("NOT_CONSISTENT");
  if (loadSignal) reasons.push("LOAD_SIGNAL:" + loadSignal);
  if (negative) reasons.push("NEGATIVE_FEEDBACK");
  const cur = current.weeklyMinutes;
  const curNow = current.currentWeeklyMinutes;
  // R2/E6: only repeated weak weeks (at least two) lower the state, never a single one next to a normal week.
  // SW-S3-4: with two or three runs a week one missed unit is a large part of the week. Two single misses with a full week
  // between them are no decline; consecutive weak weeks, a third one or several missed units are.
  const weak = blocks.filter((b) => b.coverage === "observed" && b.from > pekiMondayOf(sci.today) && (!answered || b.from >= answered)).map((b) => {
    const ws = workoutsOf(plan).filter((w) => w.kind !== "race" && w.date >= b.from && w.date <= b.to), p = ws.reduce((s, w) => s + (w.scientific?.durationSeconds ?? 0) / 60, 0);
    return { from: b.from, weak: p > 0 && b.minutes / p < P.declineTrigger.value, missed: ws.filter((w) => w.status !== "completed").length };
  }).filter((b) => b.weak);
  const singleMisses = Boolean(ctx.stage3?.stable) && !negative && !loadSignal && weak.length === 2 && weak.every((b) => b.missed === 1) && weak[0].from !== pekiAddDays(weak[1].from, 7) && weak[1].from !== pekiAddDays(weak[0].from, 7);
  const decline = !singleMisses && fulfilmentMedian !== undefined && fulfilmentMedian < P.declineTrigger.value && ratios.filter((r) => r < P.declineTrigger.value).length >= 2;
  // "combined" holds a measured weekly load (observation.ts); only a purely self-reported one is replaced by measurements.
  const selfReported = current.source === "self_reported";
  const upwardOk = complete && consistent && !loadSignal && !negative;
  let decision: BasisDecision = "unchanged";
  let weekly = cur;
  let currentWeekly = curNow;
  if (decline) {
    decision = "lower";
    reasons.push("DECLINE_AGAINST_PLAN");
    // Long-term basis: at most −20 % per review (none with a load signal). Plan load: the documented median (B-2/B-5).
    const floor = loadSignal || cur === undefined ? 0 : Math.ceil(cur * P.downwardFloorRatio.value);
    // Two weak weeks beside earlier full ones: the regular median still shows the old load, so all four weeks count.
    const known = curNow ?? cur;
    const evidenced = known === undefined || documentedMedian < known ? documentedMedian
      : Math.min(documentedMedian, Math.max(latest, Math.round(median(blocks.filter((b) => b.coverage === "observed").map((b) => b.minutes)))));
    weekly = Math.min(cur ?? evidenced, Math.max(evidenced, floor));
    if (cur !== undefined && weekly > evidenced) reasons.push("DOWNWARD_FLOOR");
    currentWeekly = weekly !== undefined && evidenced < weekly ? evidenced : undefined;
    if (currentWeekly !== undefined) reasons.push("CURRENT_LOAD_LIMIT");
  } else if (selfReported && complete && consistent) {
    decision = "replace_self_report";
    reasons.push("SELF_REPORT_REPLACED");
    // R2: without a decline the plan was carried; single missed or shortened units do not lower the replaced value.
    const carried = plannedMedian === undefined ? documentedMedian : Math.max(documentedMedian, Math.min(plannedMedian, cur ?? plannedMedian));
    weekly = cur === undefined ? carried
      : carried > cur ? (upwardOk ? Math.min(carried, Math.floor(cur * P.upwardCapRatio.value)) : cur)
      : Math.max(carried, Math.ceil(cur * P.downwardFloorRatio.value));
    if (weekly !== undefined && carried < weekly) { currentWeekly = carried; reasons.push("CURRENT_LOAD_LIMIT"); }
  } else if (upwardOk) {
    // R1/R3: the sustained load of the shared state (at most +10 % per confirmed review, SW-P2-02); after a reduction the
    // evidenced load rises first and never beyond the long-term basis.
    weekly = cur === undefined ? documentedMedian : load.basis.weeklyMinutes;
    currentWeekly = load.basis.currentWeeklyMinutes;
    if (curNow !== undefined && currentWeekly !== curNow) reasons.push(currentWeekly === undefined ? "CURRENT_LOAD_REACHED_BASIS" : "CURRENT_LOAD_RAISED");
  } else if (loadStateChanged(plan, load)) reasons.push("NO_RAISE_WITHOUT_COMPLETE_TOLERATED_WINDOW");
  // Long-run reference (long-term) and evidenced long run (current).
  let d30 = current.d30Minutes, l30 = current.l30Km;
  let currentD30 = current.currentD30Minutes;
  const cap = (v: number | undefined, c: number | undefined) => c === undefined || v === undefined ? v : Math.min(v, c);
  const longest = Math.max(0, ...observedLongest(input.activities, from, to));
  if (decision === "lower") {
    const ref = longRefMinutes ?? longest;
    if (d30 !== undefined) d30 = Math.min(d30, Math.max(ref, loadSignal ? 0 : d30 * P.downwardFloorRatio.value));
    if (l30 !== undefined && longRefKm !== undefined) l30 = Math.min(l30, Math.max(longRefKm, loadSignal ? 0 : l30 * P.downwardFloorRatio.value));
    currentD30 = d30 !== undefined && ref < d30 ? ref : undefined;
  } else if (decision === "replace_self_report" && longRefMinutes !== undefined) {
    d30 = d30 === undefined ? longRefMinutes : longRefMinutes > d30 ? (upwardOk ? cap(longRefMinutes, d30 * H.personalDurationFactor.value) : d30) : Math.max(longRefMinutes, d30 * P.downwardFloorRatio.value);
    if (longRefKm !== undefined) l30 = l30 === undefined ? longRefKm : longRefKm > l30 ? (upwardOk ? cap(longRefKm, l30 * H.personalDistanceFactor.value) : l30) : Math.max(longRefKm, l30 * P.downwardFloorRatio.value);
    if (d30 !== undefined && longRefMinutes < d30) currentD30 = longRefMinutes;
  } else if (decision !== "replace_self_report" && upwardOk) {
    d30 = load.basis.d30Minutes; l30 = load.basis.l30Km; currentD30 = load.basis.currentD30Minutes;
    if (d30 !== current.d30Minutes) reasons.push("LONG_REFERENCE_RAISED");
    if (currentD30 !== current.currentD30Minutes) reasons.push("CURRENT_LONG_RUN_RAISED");
  }
  const r1 = (v: number | undefined) => v === undefined ? undefined : Math.round(v * 10) / 10;
  if (d30 !== current.d30Minutes) d30 = r1(d30);
  if (l30 !== current.l30Km) l30 = r1(l30);
  if (currentD30 !== current.currentD30Minutes) currentD30 = r1(currentD30);
  if (decision === "unchanged" && (weekly !== cur || d30 !== current.d30Minutes || l30 !== current.l30Km || currentWeekly !== curNow || currentD30 !== current.currentD30Minutes)) decision = "raise";
  // Level only from the EFFECTIVE values that the plan will use (never from the long-term basis alone).
  const effWeekly = minDefined(weekly, currentWeekly), effD30 = minDefined(d30, currentD30);
  const meetsE = (effWeekly ?? 0) >= H.establishedBase.value.weeklyMinutes && (effD30 ?? 0) >= H.establishedBase.value.longestMinutes && consistent && complete;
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
  return out(decision, {
    level, weeklyMinutes: weekly, d30Minutes: d30, l30Km: l30, source,
    ...(currentWeekly !== undefined ? { currentWeeklyMinutes: currentWeekly } : {}), ...(currentD30 !== undefined ? { currentD30Minutes: currentD30 } : {}),
  }, reasons);
}
function observedLongest(activities: Activity[], from: string, to: string): number[] {
  return activities.filter((a) => String(a.type).toLowerCase() === "running" && (pekiLocalDay(a.date) ?? "") >= from && (pekiLocalDay(a.date) ?? "") <= to).map((a) => a.duration);
}

// ---------------------------------------------------------------------------------------------------------------
// Re-plan of the future weeks (shared by all Package 2 previews). Only weeks from the next Monday change.
// ---------------------------------------------------------------------------------------------------------------
export type P2PreviewKind = "basis_review" | "beginner_step" | "build_up_mode";
export type P2Preview =
  | { ok: false; reason: "locked" | "no_change" | "planner_rejected" | "not_reviewable" | "no_step" | "not_allowed" | "not_scientific"; detail: string[] }
  | {
    ok: true; kind: P2PreviewKind | "progression"; requestId: string; today: string; createdAt: string; expiresAt: string; effectiveFrom: string;
    expectedDigest: string; nextDigest: string; basisFingerprint: string;
    before: StoredBasis; after: StoredBasis; changedWeeks: number; next: SavedPekiState;
    weeks: Array<{ startsOn: string; beforeMinutes: number; afterMinutes: number; beforeLong: number; afterLong: number; beforeRuns: number; afterRuns: number }>;
    details: Record<string, unknown>;
  };
/** Backwards-compatible name of the basis preview (Package 2A). */
export type BasisPreview = P2Preview;

const minutes = (ws: PlannedWorkout[]) => Math.round(ws.filter((w) => w.kind !== "race").reduce((s, w) => s + (w.scientific?.durationSeconds ?? 0) / 60, 0));
const longOf = (ws: PlannedWorkout[]) => Math.round(ws.filter((w) => w.kind === "long").reduce((s, w) => s + (w.scientific?.durationSeconds ?? 0) / 60, 0));

/**
 * Package 3 coordination (package3.ts builds it; undefined while Package 3 is locked): the planner dose of the confirmed
 * Package 3 state and the Package 3 state the re-planned plan carries (null removes it). Without it the existing
 * Package 3 state is carried over unchanged.
 */
export type P3Coordination = { planner?: NonNullable<Parameters<typeof generateScientificPlan>[0]["package3"]>; state: Package3PlanState | null; idPrefix?: string };
const isProtectedContainer = (w: TrainingWeek) => w.phase === "taper" || w.phase === "race" || Boolean(w.scientific?.reasonCodes?.includes("TAPER_PROTECT")) || Boolean(w.scientific?.deload);

export function replan(input: {
  state: SavedPekiState; activities: Activity[]; now: string; requestId: string; kind: P2PreviewKind | "progression"; entry: string;
  /** `null` (Package 3 step with an unchanged state): the stored basis and the Package 2 state stay as they are (a
   *  Package 2 beginner dose is superseded by the Package 3 dose and removed). */
  basis: StoredBasis; ext: Package2PlanState | null; change: Record<string, unknown>; details?: Record<string, unknown>; p3?: P3Coordination;
}, ctx: Package2Context): P2Preview {
  const { state } = input;
  const plan = state.plan;
  const today = pekiLocalDay(input.now)!;
  const effectiveFrom = pekiAddDays(pekiMondayOf(today), 7);
  const revision = (plan.scientific!.revision ?? 0) + 1;
  const eff = effectiveBasis(input.basis);
  const dose = eff.level === "I" && input.ext ? input.ext.beginnerDose : undefined;
  // A protected week (deload, taper, race) never grows through a confirmed re-plan; a basis review may re-derive later
  // weeks from the confirmed basis, but its first re-planned week does not grow when it is protected.
  const protectedWeekCaps: Record<string, number> = {};
  for (const w of plan.weeks) {
    const monday = pekiMondayOf(w.startsOn);
    if (monday < effectiveFrom || !isProtectedContainer(w) || (input.kind === "basis_review" && monday !== effectiveFrom)) continue;
    protectedWeekCaps[monday] = workoutsOf(plan).filter((x) => pekiMondayOf(x.date) === monday && x.kind !== "race").reduce((sum, x) => sum + (x.scientific?.durationSeconds ?? 0) / 60, 0);
  }
  // Regular long run of the open loading weeks (the minimum leaves out a one-off step); of all loading weeks when only
  // protected weeks are left.
  const loadingWeeks = plan.weeks.filter((w) => !isProtectedContainer(w)), openWeeks = loadingWeeks.filter((w) => pekiMondayOf(w.startsOn) >= effectiveFrom);
  const regularLongs = (openWeeks.length ? openWeeks : loadingWeeks).flatMap((w) => w.workouts)
    .filter((w) => w.kind === "long" && w.scientific && w.scientific.templateId !== "W21").map((w) => w.scientific!.durationSeconds / 60);
  // Package 3 coordination: a confirmed Package 3 dose is carried into every re-plan (fitted to the new effective basis;
  // level I → E keeps the dose and its frequency, E/X → I drops it).
  let p3 = input.p3;
  const goalNow = goalKey(plan.profile.distanceKm);
  const way = rebuildOf(plan, input.activities, today, ctx.stage3), onWay = way && !way.finished ? way : null;
  if (!p3 && onWay) p3 = { state: null };
  if (!p3 && plan.scientific!.package3 && goalNow) {
    const fitted = fitStoredState(plan.scientific!.package3, goalNow, eff.level, { weekly: eff.weeklyMinutes, d30: eff.d30Minutes, l30: eff.l30Km }, plan.scientific!.pace.easyBand);
    const planner = fitted ? p3PlannerOptions(fitted, goalNow, eff.level, { weekly: eff.weeklyMinutes, d30: eff.d30Minutes, l30: eff.l30Km }, plan.scientific!.pace.easyBand) : undefined;
    p3 = { ...(planner ? { planner } : {}), state: planner ? fitted : null };
  }
  // SW-S3-4: a deload week follows the confirmed dose (at most 80 % of it) instead of staying at the deload of a smaller one.
  if (ctx.stage3?.stable && p3?.planner) for (const w of plan.weeks) {
    const monday = pekiMondayOf(w.startsOn);
    if (w.scientific?.deload && w.phase !== "taper" && w.phase !== "race" && protectedWeekCaps[monday] !== undefined) protectedWeekCaps[monday] = Math.max(protectedWeekCaps[monday], p3.planner.weeklyMinutes * (1 - H.deloadReduction.value));
  }
  const prefix = input.p3?.idPrefix ?? (input.kind === "basis_review" ? "p2b" : input.kind === "beginner_step" ? "p2s" : input.kind === "progression" ? "p3s" : "p2m");
  const p4 = plan.scientific!.package4;
  // Kept demanding days and the latest kept quality day (see the post-filters below, which stay as a safety net).
  const keptHard = new Set([...workoutsOf(plan).filter((w) => w.date > today && w.date < effectiveFrom && w.status === "planned" && w.kind !== "easy").map((w) => w.date),
    ...executedHardUnits(plan, input.activities, today).map((e) => e.day)]);
  const keptQuality = workoutsOf(plan).filter((w) => w.date < effectiveFrom && w.date >= pekiAddDays(today, -7) && w.status !== "missed" && (w.scientific?.qualityWorkSeconds ?? 0) > 0).map((w) => w.date);
  const result = generateScientificPlan({
    priorHardDays: [...keptHard], ...(keptQuality.length ? { priorQualityDay: [...keptQuality].sort().at(-1)! } : {}),
    profile: plan.profile, activities: input.activities, now: input.now, context: ctx.planContext ?? ctx.scientific,
    planId: plan.planId, createdAt: plan.createdAt, firstDay: effectiveFrom, idPrefix: prefix + revision,
    basisOverride: { level: eff.level, weeklyMinutes: eff.weeklyMinutes, d30Minutes: eff.d30Minutes, l30Km: eff.l30Km,
      source: eff.source as "observed" | "self_reported" | "combined" | "none", ...(eff.source === "observed" && eff.weeklyMinutes !== undefined ? { weeklyMinutesSource: "observed" as const } : {}) },
    package2: {
      ...(dose ? { beginnerDose: { easy: dose.easy, ...(dose.longMinutes !== undefined ? { longMinutes: dose.longMinutes } : {}) } } : {}),
      ...(dose?.fine && optionOpen("SW-P2-09", ctx) ? { fineLongRunGrid: true } : {}),
      ...(dose?.exception && optionOpen("SW-P2-08", ctx) ? { envelopeRatio: PACKAGE2_DRAFT.beginnerEnvelopeExceptionRatio.value } : {}),
      ...((input.ext ?? plan.scientific!.package2)?.mode === "build_up" ? { buildUp: true } : {}),
      deloadMondays: plan.weeks.filter((w) => w.scientific?.deload).map((w) => pekiMondayOf(w.startsOn)),
      protectedWeekCaps, ...(onWay ? { regularLongMinutes: onWay.long } : way && input.basis.d30Minutes !== undefined ? { regularLongMinutes: input.basis.d30Minutes } : regularLongs.length ? { regularLongMinutes: Math.min(...regularLongs) } : {}),
    },
    ...(p3?.planner ? { package3: p3.planner } : {}),
    sustainedQuality: toleratedQuality(plan, today),
    ...(ctx.stage3 ? { stage3: { noQuality: Boolean(onWay && !onWay.quality), runsFirst: Boolean(ctx.stage3.stable && p3?.planner && p3.planner.runs < Math.min(STAGE3_DRAFT.stable.minRuns, plan.profile.trainingDays.length)), fillSmallWeeks: ctx.stage3.small } } : {}),
    // Package 4: carried paces; race-specific quality needs the quality sessions tolerated in this plan (existing gate).
    ...(p4 ? { package4: p4 } : {}), ...(p4?.raceSpecific ? { tolerated: toleratedQuality(plan, today) } : {}),
  });
  if (result.status !== "planCandidate") return { ok: false, reason: "planner_rejected", detail: [result.status, ...result.reasons] };
  const fresh = result.plan;
  // As in previewScientificUpgrade: a new demanding unit never sits next to a kept open hard unit of the current week or a
  // demanding unit completed in the last 7 days (B-3); such a unit is dropped (reduction only).
  for (const week of fresh.weeks) week.workouts = week.workouts.filter((w) => !(w.kind !== "race" && w.scientific && (w.scientific.load === "demanding" || w.scientific.load === "high")
    && hardDayConflict(plan.profile, w.date, keptHard) === "planned"));
  // Quality spacing (≥ 7 days) against kept open or recently completed quality units.
  for (const week of fresh.weeks) week.workouts = week.workouts.filter((w) => !((w.scientific?.qualityWorkSeconds ?? 0) > 0
    && keptQuality.some((q) => Math.round((Date.parse(w.date) - Date.parse(q)) / 864e5) < 7)));
  // Past weeks and the current week stay exactly as they are (week containers and every workout before effectiveFrom).
  const keptWeeks: TrainingWeek[] = plan.weeks.filter((w) => w.startsOn < effectiveFrom);
  if (keptWeeks.some((w) => w.workouts.some((x) => x.date >= effectiveFrom))) return { ok: false, reason: "not_reviewable", detail: ["WEEK_BUCKETS_NOT_MONDAY_BASED"] };
  const maxNumber = Math.max(0, ...keptWeeks.map((w) => w.number));
  const usedIds = new Set([...workoutsOf(plan).map((w) => w.id), ...(state.history ?? []).flatMap((h) => workoutsOf(h).map((w) => w.id))]);
  const newWeeks = fresh.weeks.filter((w) => w.startsOn >= effectiveFrom).map((w, i) => ({
    ...w, number: maxNumber + i + 1, workouts: w.workouts.filter((x) => !usedIds.has(x.id)).map((x) => ({ ...x, week: maxNumber + i + 1 })),
  }));
  const ext: Package2PlanState = input.ext === null ? { ...(plan.scientific!.package2 ?? { longTerm: { level: input.basis.level, source: input.basis.source }, mode: "race_plan" }) } : { ...input.ext, longTerm: { level: input.basis.level, weeklyMinutes: input.basis.weeklyMinutes, d30Minutes: input.basis.d30Minutes, l30Km: input.basis.l30Km, source: input.basis.source },
    ...(input.basis.currentWeeklyMinutes !== undefined || input.basis.currentD30Minutes !== undefined
      ? { current: { ...(input.basis.currentWeeklyMinutes !== undefined ? { weeklyMinutes: input.basis.currentWeeklyMinutes } : {}), ...(input.basis.currentD30Minutes !== undefined ? { d30Minutes: input.basis.currentD30Minutes } : {}) } }
      : {}) };
  if (input.ext !== null && !(input.basis.currentWeeklyMinutes !== undefined || input.basis.currentD30Minutes !== undefined)) delete ext.current;
  if (eff.level !== "I" || input.ext === null) delete ext.beginnerDose;
  const nextPlan: PekiPlan = {
    ...plan, weeks: [...keptWeeks, ...newWeeks], warnings: fresh.warnings,
    scientific: { ...fresh.scientific!, engineVersion: plan.scientific!.engineVersion, revision, today: plan.scientific!.today, package2: ext },
    adjustments: [...plan.adjustments, {
      id: input.entry + input.requestId, createdAt: input.now,
      reason: input.kind === "progression" ? "Confirmed Package 3 step." : "Confirmed Package 2 change (" + input.kind + ").",
      change: JSON.stringify({ ...input.change, before: [], after: [], effectiveFrom, basisBefore: storedBasis(plan), basisAfter: input.basis, modeBefore: packageState(plan).mode, modeAfter: ext.mode }),
    }],
  };
  // A Package 3 step on a plan without Package 2 state writes none (the stored basis is the plan basis).
  if (input.ext === null && !plan.scientific!.package2) delete nextPlan.scientific!.package2;
  const p3State = p3 ? p3.state : null;
  if (p3State) nextPlan.scientific!.package3 = p3State; else delete nextPlan.scientific!.package3;
  if (fresh.racePaceSecondsPerKm !== undefined) nextPlan.racePaceSecondsPerKm = fresh.racePaceSecondsPerKm; else delete nextPlan.racePaceSecondsPerKm;
  const next: SavedPekiState = { ...state, plan: nextPlan, history: state.history ?? [] };
  const futureBefore = workoutsOf(plan).filter((w) => w.date >= effectiveFrom);
  const futureAfter = newWeeks.flatMap((w) => w.workouts);
  const mondays = [...new Set([...futureBefore, ...futureAfter].map((w) => pekiMondayOf(w.date)))].sort();
  const weeks = mondays.map((m) => {
    const b = futureBefore.filter((w) => pekiMondayOf(w.date) === m), a = futureAfter.filter((w) => pekiMondayOf(w.date) === m);
    return { startsOn: m, beforeMinutes: minutes(b), afterMinutes: minutes(a), beforeLong: longOf(b), afterLong: longOf(a), beforeRuns: b.filter((w) => w.kind !== "race").length, afterRuns: a.filter((w) => w.kind !== "race").length };
  });
  const changedWeeks = weeks.filter((w) => w.beforeMinutes !== w.afterMinutes || w.beforeLong !== w.afterLong || w.beforeRuns !== w.afterRuns).length;
  return {
    ok: true, kind: input.kind, requestId: input.requestId, today, createdAt: input.now, expiresAt: new Date(Date.parse(input.now) + H.previewTtlMinutes.value * 60_000).toISOString(),
    effectiveFrom, expectedDigest: digestOf(state), nextDigest: digestOf(next), basisFingerprint: basisFingerprint(input.activities, plan, today),
    before: storedBasis(plan), after: storedBasis(nextPlan), changedWeeks, next, weeks, details: input.details ?? {},
  };
}

export function previewBasisChange(input: { state: SavedPekiState; activities: Activity[]; now: string; requestId: string; review: BasisReview }, ctx: Package2Context): P2Preview {
  const lock = locked("basis_rebasing", BASIS_APPROVALS, ctx);
  if (lock) return { ok: false, reason: "locked", detail: lock.missing };
  const { state, review } = input;
  if (!state.plan.scientific) return { ok: false, reason: "not_scientific", detail: [] };
  if (!review.changed || !["raise", "lower", "replace_self_report", "interruption"].includes(review.decision)) return { ok: false, reason: "no_change", detail: [review.decision] };
  const today = pekiLocalDay(input.now)!;
  if (review.today !== today) return { ok: false, reason: "not_reviewable", detail: ["REVIEW_FROM_OTHER_DAY"] };
  const ext = packageState(state.plan);
  // A confirmed beginner dose stays only while it still fits the new effective basis (B-5); otherwise the planner default.
  const eff = effectiveBasis(review.next);
  const dose = ext.beginnerDose;
  const doseMinutes = dose ? dose.easy.reduce((s, k) => s + Number(k), 0) + (dose.longMinutes ?? 0) : 0;
  const keepDose = dose && eff.level === "I" && doseMinutes <= (eff.weeklyMinutes ?? 75) * H.weeklyEnvelopeReviewRatio.value + 1e-6;
  const nextExt: Package2PlanState = { ...ext, ...(keepDose ? {} : { beginnerDose: undefined }) };
  if (!keepDose) delete nextExt.beginnerDose;
  return replan({
    state, activities: input.activities, now: input.now, requestId: input.requestId, kind: "basis_review", entry: P2_BASIS_ENTRY,
    basis: review.next, ext: nextExt,
    change: { kind: "basis_rebasing", decision: review.decision, window: { from: review.window.from, to: review.window.to }, checkpoint: review.checkpoint.reason,
      ...(ctx.healthyBreak === undefined ? {} : { healthyBreak: ctx.healthyBreak }), ...(review.rebuild ? { rebuild: review.rebuild } : {}) },
    details: { decision: review.decision, reasons: review.reasons, doseKept: Boolean(keepDose) },
  }, ctx);
}

export type PreviewDecision =
  | { status: "confirmed"; state: SavedPekiState }
  | { status: "rejected"; state: SavedPekiState }
  | { status: "already_applied"; state: SavedPekiState }
  | { status: "stale" | "invalid"; state: SavedPekiState; reason: string };

/**
 * Client-side mirror of the decision on a preview (tests, simulation). In production the server commits only its own
 * stored preview (CAS, idempotent per request id); this function never replaces that path. Rejection and stale previews
 * leave the state exactly as it is.
 */
export function decideBasisPreview(preview: Extract<P2Preview, { ok: true }>, current: { state: SavedPekiState; activities: Activity[]; now: string }, decision: "confirm" | "reject"): PreviewDecision {
  const state = current.state;
  const entryId = preview.next.plan.adjustments[preview.next.plan.adjustments.length - 1].id;
  if ((state.plan.adjustments ?? []).some((a) => a.id === entryId)) return { status: "already_applied", state };
  if (decision === "reject") return { status: "rejected", state };
  const today = pekiLocalDay(current.now);
  if (Date.parse(current.now) > Date.parse(preview.expiresAt) || today !== preview.today) return { status: "stale", state, reason: "STALE_PREVIEW" };
  if (digestOf(state) !== preview.expectedDigest) return { status: "stale", state, reason: "STATE_CHANGED" };
  if (basisFingerprint(current.activities, state.plan, today!) !== preview.basisFingerprint) return { status: "stale", state, reason: "DATA_CHANGED" };
  if (preview.next.plan.weeks.flatMap((w) => w.workouts).some((w) => w.date >= preview.effectiveFrom && workoutsOf(state.plan).some((o) => o.id === w.id && o.status !== "planned")))
    return { status: "invalid", state, reason: "BOOKED_UNIT_REPLACED" };
  const violation = validateScientificRevision(state, preview.next, today!);
  if (violation) return { status: "invalid", state, reason: String(violation) };
  return { status: "confirmed", state: preview.next };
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
  const { week } = input;
  const basis = { ...input.basis, ...effectiveBasis(input.basis) };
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
    const easy = [...week.easyMinutes];
    let long = week.longMinutes, draftUnit = false;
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
        if (nextLong !== undefined && draftUnit && !variantsOf("W07", SCIENTIFIC_TEMPLATES_VERSION_P2).some((v) => totalSeconds(v.segments) / 60 === nextLong)) nextLong = undefined;
      } else {
        nextLong = template("W07").variants.map((v) => totalSeconds(v.segments) / 60).find((m) => m > long! + 1e-6);
        if (nextLong !== undefined && nextLong > cap + 1e-6) { checks.push({ axis, ok: false, reason: "LONG_RUN_CAP_5MIN_GRID" }); continue; }
      }
      if (nextLong === undefined) { checks.push({ axis, ok: false, reason: "LONG_RUN_CAP" }); continue; }
      // SW-P2-11: a long-run step may not raise the long-run share above the review hint while the decision is open.
      const shareBefore = before > 0 ? long / before : 0;
      const shareAfter = nextLong / (easy.reduce((s2, m) => s2 + m, 0) + nextLong);
      if (shareAfter > H.longRunShareReview.value + 1e-9 && shareAfter > shareBefore + 1e-9 && !optionOpen("SW-P2-11", ctx)) {
        checks.push({ axis, ok: false, reason: "LONG_SHARE_REVIEW_PENDING" }); continue;
      }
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

/** The week a beginner step would start in (the next Monday), read from the plan itself. */
export function beginnerWeekOf(plan: PekiPlan, today: string): { week: BeginnerWeek; monday: string } | null {
  const monday = pekiAddDays(pekiMondayOf(today), 7);
  const container = plan.weeks.find((w) => pekiMondayOf(w.startsOn) === monday);
  const ws = workoutsOf(plan).filter((w) => pekiMondayOf(w.date) === monday && w.scientific && w.kind !== "race");
  if (!container && !ws.length) return null;
  const isProtected = Boolean(container?.scientific?.deload || container?.phase === "taper" || container?.phase === "race" || container?.scientific?.reasonCodes?.includes("TAPER_PROTECT")
    || workoutsOf(plan).some((w) => w.kind === "race" && pekiMondayOf(w.date) === monday));
  const used = new Set(ws.map((w) => w.date));
  const days = Array.from({ length: 7 }, (_, i) => pekiAddDays(monday, i));
  const weekday = (d: string) => new Date(d + "T12:00:00Z").getUTCDay();
  const free = days.some((d) => plan.profile.trainingDays.includes(weekday(d)) && !used.has(d) && ![...used].some((u) => Math.abs(Math.round((Date.parse(u) - Date.parse(d)) / 864e5)) <= 1));
  return {
    monday,
    week: {
      easyMinutes: ws.filter((w) => w.kind === "easy").map((w) => w.scientific!.durationSeconds / 60),
      longMinutes: ws.find((w) => w.kind === "long") ? ws.find((w) => w.kind === "long")!.scientific!.durationSeconds / 60 : null,
      protected: isProtected, freeNonAdjacentDay: free,
    },
  };
}

/**
 * Tolerated loading weeks since the last confirmed beginner step (or plan start), counted backwards from the last
 * complete week: a week counts when it is a loading week (no deload/taper), had planned units and every one of them was
 * completed with non-negative feedback. A missed or negatively rated unit ends the count. Only unconsumed units count (B-4).
 */
export function toleratedBeginnerWeeks(plan: PekiPlan, today: string): { weeks: number; units: string[] } {
  const lastStep = (plan.adjustments ?? []).filter((a) => String(a.id).startsWith(P2_BEGINNER_ENTRY)).map((a) => pekiLocalDay(a.createdAt)!).sort().pop();
  const since = lastStep ? pekiAddDays(pekiMondayOf(lastStep), 7) : pekiMondayOf(plan.scientific!.today);
  const consumed = consumedEvidence(plan);
  let weeks = 0;
  const units: string[] = [];
  for (let monday = pekiAddDays(pekiMondayOf(today), -7); monday >= since; monday = pekiAddDays(monday, -7)) {
    const container = plan.weeks.find((w) => pekiMondayOf(w.startsOn) === monday);
    const ws = workoutsOf(plan).filter((w) => pekiMondayOf(w.date) === monday && w.kind !== "race");
    if (!ws.length || container?.scientific?.deload || container?.phase === "taper" || container?.phase === "race") break;
    if (!ws.every((w) => w.status === "completed" && w.feedback && !negativeFeedback(w) && !consumed.has(w.id))) break;
    weeks += 1;
    units.push(...ws.map((w) => w.id));
  }
  return { weeks, units: units.sort() };
}

const W04_KEY = (m: number) => String(Math.round(m));
export function previewBeginnerStep(input: { state: SavedPekiState; activities: Activity[]; now: string; requestId: string }, ctx: Package2Context): P2Preview {
  const lock = locked("beginner_plan", ["SW-P2-07"], ctx);
  if (lock) return { ok: false, reason: "locked", detail: lock.missing };
  const plan = input.state.plan;
  const today = pekiLocalDay(input.now);
  const goal = goalKey(plan.profile.distanceKm);
  if (!plan.scientific || !today || !goal) return { ok: false, reason: "not_scientific", detail: [] };
  // Package 3 coordination: a confirmed Package 3 dose replaces the Package 2 beginner path (one engine, one dose).
  if (plan.scientific.package3) return { ok: false, reason: "not_allowed", detail: ["PACKAGE3_DOSE_ACTIVE"] };
  const basis = storedBasis(plan);
  const next = beginnerWeekOf(plan, today);
  if (!next) return { ok: false, reason: "no_step", detail: ["NO_FUTURE_WEEK"] };
  const tolerated = toleratedBeginnerWeeks(plan, today);
  const ext = packageState(plan);
  const step = proposeBeginnerStep({ goal, basis, week: next.week, toleratedLoadWeeks: tolerated.weeks, lastAxis: ext.beginnerDose?.axis,
    easyPaceSecondsPerKm: plan.scientific.pace.easyBand?.min }, ctx);
  if (step.status === "locked") return { ok: false, reason: "locked", detail: step.missing };
  if (step.status === "no_step") return { ok: false, reason: "no_step", detail: step.reasons };
  if (!step.after.easyMinutes.every((m) => PACKAGE2_DRAFT.beginnerEasyLadder.value.includes(W04_KEY(m)))) return { ok: false, reason: "no_step", detail: ["EASY_DOSE_NOT_IN_LIBRARY"] };
  const dose = { easy: step.after.easyMinutes.map(W04_KEY), ...(step.after.longMinutes !== null ? { longMinutes: step.after.longMinutes } : {}), axis: step.axis, fine: step.draftUnit, exception: step.envelope.used === "exception_draft" };
  return replan({
    state: input.state, activities: input.activities, now: input.now, requestId: input.requestId, kind: "beginner_step", entry: P2_BEGINNER_ENTRY,
    basis, ext: { ...ext, beginnerDose: dose },
    change: { kind: "beginner_step", axis: step.axis, weekBefore: step.weekBefore, weekAfter: step.weekAfter, envelope: step.envelope.used,
      fineGrid: step.draftUnit, evidence: { kind: "beginner", units: tolerated.units } },
    details: { axis: step.axis, weekBefore: step.weekBefore, weekAfter: step.weekAfter, envelope: step.envelope, checks: step.checks, toleratedWeeks: tolerated.weeks },
  }, ctx);
}

// ---------------------------------------------------------------------------------------------------------------
// build_up_plan – decision and confirmed mode change (planner without W18–W21 in the build-up plan)
// ---------------------------------------------------------------------------------------------------------------
export type BuildUpDecision = {
  status: "evaluated"; capacity: CapacityState | "not_assessed";
  mode: "race_plan" | "build_up";
  transition: "not_needed" | "preview_possible" | "window_too_short" | "capacity_missing";
  remainingWeeks: number; requiredWeeks: number;
  /** Never a promise: future_possible and not_yet_sufficient are no statement about later reachability. */
  guaranteed: false; reasons: string[];
};
export const currentMode = (plan: PekiPlan): "race_plan" | "build_up" => plan.scientific?.package2?.mode ?? "race_plan";

export function buildUpDecision(input: { plan: PekiPlan; today: string; currentMode?: "race_plan" | "build_up"; load?: LoadState }, ctx: Package2Context): BuildUpDecision | Package2Locked | null {
  const lock = locked("build_up_plan", ["SW-P2-10"], ctx);
  if (lock) return lock;
  const { plan, today } = input;
  const goal = goalKey(plan.profile.distanceKm);
  if (!plan.scientific || !goal) return null;
  const cap = goalCapacity(plan, ctx.foundations, undefined, input.load);
  if (!cap || cap.status !== "enabled") return { status: "locked", block: "goal_capacity_check", missing: ["FOUNDATION:goal_capacity_check"] };
  const taperFrom = plan.scientific.phases.find((p) => p.phase === "taper")?.from ?? plan.profile.eventDate;
  const remainingWeeks = Math.max(0, Math.floor((Date.parse(taperFrom) - Date.parse(pekiAddDays(pekiMondayOf(today), 7))) / 864e5 / 7));
  const [, build, specific] = H.phaseWindows.value[goal].min;
  const requiredWeeks = build + specific;
  const state = cap.state;
  const base = { status: "evaluated" as const, capacity: state, remainingWeeks, requiredWeeks, guaranteed: false as const };
  if (state === "not_assessed") return { ...base, mode: "race_plan", transition: "not_needed", reasons: ["NO_CAPACITY_THRESHOLD_FOR_GOAL"] };
  const mode = input.currentMode ?? currentMode(plan);
  // E-4: only "not yet sufficient" leads to the build-up plan; "future possible" keeps the race plan with an honest note.
  if (state === "not_yet_sufficient") return { ...base, mode: "build_up", transition: "capacity_missing", reasons: ["NOT_A_GUARANTEE", "RACE_GOAL_AND_DATE_KEPT", ...(mode === "race_plan" ? ["BUILD_UP_PREVIEW_REQUIRED"] : [])] };
  if (mode === "race_plan") return { ...base, mode: "race_plan", transition: "not_needed", reasons: state === "future_possible" ? ["NOT_A_GUARANTEE"] : [] };
  if (state === "future_possible") return { ...base, mode: "build_up", transition: "capacity_missing", reasons: ["NOT_A_GUARANTEE", "RACE_GOAL_AND_DATE_KEPT"] };
  if (remainingWeeks < requiredWeeks) return { ...base, mode: "build_up", transition: "window_too_short", reasons: ["NO_COMPRESSION", "RACE_GOAL_AND_DATE_KEPT"] };
  return { ...base, mode: "build_up", transition: "preview_possible", reasons: ["CONFIRMATION_REQUIRED"] };
}

/**
 * Confirmed mode change. To the build-up plan: only when the capacity is "not yet sufficient" (race goal and date kept,
 * no W18–W21). Back to the race plan: only with a sufficient capacity AND a window of build + specific weeks before the
 * taper (no compression). Never automatic: every change is a preview the user confirms.
 */
export function previewBuildUpChange(input: { state: SavedPekiState; activities: Activity[]; now: string; requestId: string; to: "build_up" | "race_plan" }, ctx: Package2Context): P2Preview {
  const plan = input.state.plan;
  const today = pekiLocalDay(input.now);
  if (!plan.scientific || !today) return { ok: false, reason: "not_scientific", detail: [] };
  const from = currentMode(plan);
  const d = buildUpDecision({ plan, today, currentMode: from, load: loadState(plan, input.activities, today) }, ctx);
  if (!d) return { ok: false, reason: "not_scientific", detail: [] };
  if (d.status === "locked") return { ok: false, reason: "locked", detail: d.missing };
  if (input.to === from) return { ok: false, reason: "no_change", detail: [from] };
  const allowed = input.to === "build_up" ? d.mode === "build_up" && d.transition === "capacity_missing" : d.transition === "preview_possible";
  if (!allowed) return { ok: false, reason: "not_allowed", detail: [d.transition, ...d.reasons] };
  return replan({
    state: input.state, activities: input.activities, now: input.now, requestId: input.requestId, kind: "build_up_mode", entry: P2_MODE_ENTRY,
    basis: storedBasis(plan), ext: { ...packageState(plan), mode: input.to },
    change: { kind: "build_up_mode", from, to: input.to, capacity: d.capacity, remainingWeeks: d.remainingWeeks, requiredWeeks: d.requiredWeeks },
    details: { decision: d },
  }, ctx);
}

// ---------------------------------------------------------------------------------------------------------------
// Overview for the Coach Peki surface (read-only; computed by the server, never trusted back from the client)
// ---------------------------------------------------------------------------------------------------------------
export type Package2Overview = {
  locked: string[];
  basis: StoredBasis; effective: ReturnType<typeof effectiveBasis>;
  checkpoint: Checkpoint | null;
  review: { decision: BasisDecision; changed: boolean; reasons: string[]; next: StoredBasis; window: BasisReview["window"] } | null;
  beginner: { possible: boolean; reasons: string[]; toleratedWeeks: number } | null;
  buildUp: Omit<BuildUpDecision, "status"> | null;
  history: Array<{ id: string; createdAt: string; kind: string; before?: StoredBasis; after?: StoredBasis; modeAfter?: string }>;
};
export function package2Overview(input: { state: SavedPekiState; activities: Activity[]; now: string; readiness?: PekiReadiness }, ctx: Package2Context): Package2Overview | null {
  const plan = input.state.plan;
  const today = pekiLocalDay(input.now);
  const goal = goalKey(plan.profile.distanceKm);
  if (!plan.scientific || !today || !goal) return null;
  const lockedBlocks: string[] = [];
  const review = reviewBasis(input, ctx);
  if (review && review.status === "locked") lockedBlocks.push("basis_rebasing");
  const basis = storedBasis(plan);
  let beginner: Package2Overview["beginner"] = null;
  const lockB = locked("beginner_plan", ["SW-P2-07"], ctx);
  if (lockB) lockedBlocks.push("beginner_plan");
  else {
    const wk = beginnerWeekOf(plan, today);
    const tol = toleratedBeginnerWeeks(plan, today);
    const step = wk ? proposeBeginnerStep({ goal, basis, week: wk.week, toleratedLoadWeeks: tol.weeks, lastAxis: plan.scientific.package2?.beginnerDose?.axis, easyPaceSecondsPerKm: plan.scientific.pace.easyBand?.min }, ctx) : null;
    beginner = !step ? { possible: false, reasons: ["NO_FUTURE_WEEK"], toleratedWeeks: tol.weeks }
      : step.status === "step" ? { possible: true, reasons: [step.axis], toleratedWeeks: tol.weeks }
      : step.status === "no_step" ? { possible: false, reasons: step.reasons, toleratedWeeks: tol.weeks } : { possible: false, reasons: step.missing, toleratedWeeks: tol.weeks };
  }
  const bu = buildUpDecision({ plan, today, load: loadState(plan, input.activities, today) }, ctx);
  if (bu && bu.status === "locked") lockedBlocks.push(bu.block);
  const history = (plan.adjustments ?? []).filter((a) => String(a.id).startsWith(PACKAGE2_ENTRY)).map((a) => {
    let c: { kind?: string; basisBefore?: StoredBasis; basisAfter?: StoredBasis; modeAfter?: string } = {};
    try { c = JSON.parse(a.change); } catch { c = {}; }
    return { id: a.id, createdAt: a.createdAt, kind: c.kind ?? "unknown", ...(c.basisBefore ? { before: c.basisBefore } : {}), ...(c.basisAfter ? { after: c.basisAfter } : {}), ...(c.modeAfter ? { modeAfter: c.modeAfter } : {}) };
  });
  return {
    locked: [...new Set(lockedBlocks)], basis, effective: effectiveBasis(basis),
    checkpoint: review && review.status === "review" ? review.checkpoint : null,
    review: review && review.status === "review" ? { decision: review.decision, changed: review.changed, reasons: review.reasons, next: review.next, window: review.window } : null,
    beginner, buildUp: bu && bu.status === "evaluated" ? (({ status: _s, ...rest }) => rest)(bu) : null, history,
  };
}
