import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan, PekiReadiness, PlannedWorkout } from "../pekiEngine.ts";
import type { SavedPekiState } from "../pekiState.ts";
import { pekiAddDays, pekiLocalDay, pekiMondayOf } from "../pekiRunEligibility.ts";
import { H, scientificPolicyStatus, type ReasonCode, type ScientificContext } from "./config.ts";
import { buildWorkout, chooseQuality, goalKey } from "./planner.ts";
import { assessBasis, dayDiff, observedRuns, toleratedQuality, toleratedQualityUnits, type ObservedRun } from "./observation.ts";
import { performanceIdentity, sameDistance, storedPerformanceReferences } from "./dataQuality.ts";
import { b2Context, negativeFeedback } from "./protection.ts";
import { withReadiness } from "./safety.ts";
import { workoutsOf } from "./revision.ts";
import { goalCapacity, goalTime, type GoalTimeResult } from "./package1.ts";
import { loadState } from "./loadState.ts";
import { reviewBasis, type Package2Context } from "./package2.ts";
import { totalSeconds, variantsOf } from "./library.ts";
import { P4_PACE_ENTRY, P4_RACE_TEMPLATES, P4_REJECT_ENTRY, P4_RULES, PACKAGE4_ENTRY, easyRunsFast, indexOf, pacingOf, racePacing, same, withPacing } from "./package4Core.ts";
import { foundationStatus, type FoundationContext, type FoundationKey } from "./runningFoundations.ts";
import type { Package4Pacing, Package4Performance, Package4PlanState, Package4Reference, Package4ReferenceClass } from "./types.ts";

/**
 * Package 4 (docs/scientific-training/CP_SCIENTIFIC_PACKAGE4_DECISIONS.md): individual training paces, their
 * performance-dependent development and race-specific quality (`pace_from_reference`, `race_specific_quality`).
 *
 * INTEGRATED, LOCKED. Same model as Packages 2 and 3: the server reviews its own data, builds a preview and the user
 * confirms or rejects it; nothing is applied automatically. There is no second planner:
 * - a PACE step (start, refresh, faster, slower, suspend) only rewrites the pace ranges of open units from the next
 *   Monday on. Sessions, days, durations and quality minutes stay exactly as they are – by construction;
 * - the RACE-SPECIFIC step exchanges the one quality session of regular weeks of the specific phase, chosen by the existing
 *   planner rule (`chooseQuality`), on the same day; the week never gets longer. Later re-plans keep the choice.
 * All values are Coach Peki proposals [K]/[P], no scientific or medical approval.
 */
export type P4ApprovalId = "SW-P4-01" | "SW-P4-02" | "SW-P4-03" | "SW-P4-04" | "SW-P4-05" | "SW-P4-06" | "MED-P4-1";
type Draft<T> = { readonly value: T; readonly approval: P4ApprovalId };
const d = <T>(value: T, approval: P4ApprovalId): Draft<T> => Object.freeze({ value, approval });
export const PACKAGE4_DRAFT = Object.freeze({
  status: "draft" as "draft" | "approved",
  /** An entry counts as documented when a recorded run of the same day has this distance and time. */
  documented: d({ distance: [-0.01, 0.04], time: 0.03 }, "SW-P4-01"),
  /** Performances at most this many days apart that differ more than this contradict each other (same / other distance). */
  contradiction: d({ days: 21, same: 0.03, other: 0.05 }, "SW-P4-01"),
  /** Zone factors and rounding: package4Core.ts P4_RULES. */
  zones: d(P4_RULES.zones, "SW-P4-02"),
  raceDiscount: d(P4_RULES.raceDiscount, "SW-P4-03"),
  /** A difference below this is day form (same / other distance). */
  dayForm: d({ same: 0.015, other: 0.03 }, "SW-P4-04"),
  fasterStep: d({ ...P4_RULES.fasterStep, minDaysBetween: 21 }, "SW-P4-04"),
  /** Slower paces need this many worse performances while the confirmed one is still usable. */
  worseResults: d(2, "SW-P4-04"),
  /** A pause this long (days without a recorded run, or a confirmed break) makes older performances unusable. */
  interruptionDays: d(H.interruptionReviewDays.value.noOldQuality, "SW-P4-04"),
  specificShare: d(P4_RULES.maxSpecificShare, "SW-P4-05"),
  /** No faster paces or race-specific switch within this many days of a load step (and vice versa in Package 3). */
  loadStepDistanceDays: d(14, "SW-P4-06"),
});
export const PACKAGE4_DOCUMENTED_APPROVALS: ReadonlySet<P4ApprovalId> = new Set<P4ApprovalId>();
export const P4_ALL_APPROVALS: readonly P4ApprovalId[] = ["SW-P4-01", "SW-P4-02", "SW-P4-03", "SW-P4-04", "SW-P4-05", "SW-P4-06", "MED-P4-1"];
const PACE_APPROVALS: readonly P4ApprovalId[] = ["SW-P4-01", "SW-P4-02", "SW-P4-03", "SW-P4-04", "SW-P4-06"];
/** More intensity (faster paces, race-specific quality) additionally needs the medical decision. */
const GROWTH_APPROVALS: readonly P4ApprovalId[] = ["MED-P4-1"];

/** `foundations`: running foundations `pace_from_reference` / `race_specific_quality`; `package2`: basis coordination. */
export type Package4Context = { scientific: ScientificContext; approvals?: ReadonlySet<P4ApprovalId>; foundations?: FoundationContext; package2?: Package2Context };
export type P4Locked = { status: "locked"; missing: string[] };
function missingFor(needed: readonly P4ApprovalId[], block: FoundationKey, ctx: Package4Context): string[] {
  const missing: string[] = [];
  if (!scientificPolicyStatus(ctx.scientific).active) missing.push("SCIENTIFIC_POLICY");
  if (PACKAGE4_DRAFT.status === "draft" && ctx.scientific.mode !== "test_only") missing.push("DRAFT_NOT_ACTIVATABLE");
  const docs = ctx.approvals ?? PACKAGE4_DOCUMENTED_APPROVALS;
  for (const a of needed) if (!docs.has(a)) missing.push(a);
  if (foundationStatus(block, ctx.foundations).status !== "enabled") missing.push("FOUNDATION:" + block);
  return missing;
}

// ---------------------------------------------------------------------------------------------------------------
// Performances: hierarchy and suitability
// ---------------------------------------------------------------------------------------------------------------
export type P4ReferenceStatus = "usable" | "outdated" | "before_interruption" | "test_not_recorded" | "kind_unknown";
export type P4ReferenceView = { distanceKm: number; timeMinutes: number; date: string; ageDays: number; class: Package4ReferenceClass | null; status: P4ReferenceStatus };
const RANK: Record<Package4ReferenceClass, number> = { documented_race: 0, documented_test: 1, self_reported_race: 2 };

/** Whether training paused for ≥ 14 days after `from`. Days before the first recorded run are unknown, not a pause. */
export function pausedAfter(from: string, runs: Pick<ObservedRun, "day">[], today: string, breakSince?: string): boolean {
  const min = PACKAGE4_DRAFT.interruptionDays.value;
  if (breakSince && dayDiff(breakSince, today) >= min) return true;
  const days = [...new Set(runs.map((r) => r.day)), today].sort();
  if (days.length < 2) return false;
  return days.some((day, i) => i > 0 && day > from && dayDiff(days[i - 1] > from ? days[i - 1] : from, day) >= min);
}
/** Every stored performance (plan profile, later entries) with its class; ordinary runs never become a reference. */
export function classifyPerformances(plan: PekiPlan, extra: Package4Performance[], runs: ObservedRun[], today: string, breakSince?: string): P4ReferenceView[] {
  const profile = { ...plan.profile, performanceResults: [...(plan.profile.performanceResults ?? []), ...(plan.scientific?.package4?.performances ?? []), ...extra] } as PekiPlan["profile"];
  const doc = PACKAGE4_DRAFT.documented.value;
  return storedPerformanceReferences(profile, today).map((p) => {
    const recorded = runs.some((r) => !r.trainingOnly && r.day === p.date && r.km !== undefined && r.km / p.distanceKm - 1 >= doc.distance[0] && r.km / p.distanceKm - 1 <= doc.distance[1] && Math.abs(r.minutes / p.timeMinutes - 1) <= doc.time);
    const cls: Package4ReferenceClass | null = p.kind === "race_best" ? recorded ? "documented_race" : "self_reported_race" : p.kind === "training_test" && recorded ? "documented_test" : null;
    const ageDays = dayDiff(p.date, today);
    const status: P4ReferenceStatus = cls === null ? p.kind === "training_test" ? "test_not_recorded" : "kind_unknown"
      : ageDays > P4_RULES.maxReferenceAgeDays ? "outdated" : pausedAfter(p.date, runs, today, breakSince) ? "before_interruption" : "usable";
    return { distanceKm: p.distanceKm, timeMinutes: p.timeMinutes, date: p.date, ageDays, class: cls, status };
  }).sort((a, b) => a.ageDays - b.ageDays || a.distanceKm - b.distanceKm);
}
const refOf = (v: P4ReferenceView): Package4Reference => ({ distanceKm: v.distanceKm, timeMinutes: v.timeMinutes, date: v.date, class: v.class! });

/**
 * The performance that counts today: the best class of the most recent three weeks; contradictions → the slower one.
 * An entry contradicted by a better documented performance of the same three weeks stays unusable, also when that
 * performance itself is outdated later (an unconfirmed fast entry never wins by waiting).
 */
export function selectReference(views: P4ReferenceView[]): { reference: Package4Reference; contradictory: boolean } | null {
  const c = PACKAGE4_DRAFT.contradiction.value;
  const contradicted = (v: P4ReferenceView) => views.some((o) => o.class !== null && RANK[o.class] < RANK[v.class!] && Math.abs(dayDiff(o.date, v.date)) <= c.days
    && indexOf(refOf(o)) / indexOf(refOf(v)) - 1 > (sameDistance(o.distanceKm, v.distanceKm) ? c.same : c.other));
  const all = views.filter((v) => v.status === "usable");
  const usable = all.filter((v) => !contradicted(v)).map(refOf);
  if (!usable.length) return null;
  const recent = usable.filter((r) => dayDiff(r.date, usable[0].date) <= c.days);
  const contradictory = recent.some((a) => recent.some((b) => indexOf(a) / indexOf(b) - 1 > (sameDistance(a.distanceKm, b.distanceKm) ? c.same : c.other)));
  const best = Math.min(...recent.map((r) => RANK[r.class]));
  const pool = recent.filter((r) => RANK[r.class] === best);
  return { contradictory: contradictory || usable.length < all.length, reference: contradictory ? pool.reduce((a, b) => indexOf(b) > indexOf(a) ? b : a) : pool[0] };
}

// ---------------------------------------------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------------------------------------------
export type P4Decision = Package4PlanState["step"]["decision"] | "maintain";
export type P4Input = { state: SavedPekiState; activities: Activity[]; now: string; readiness?: PekiReadiness; performance?: Package4Performance };
export type P4Review = {
  status: "review"; decision: P4Decision; previewable: boolean; today: string; effectiveFrom: string;
  current: Package4Pacing | null; proposed: Package4Pacing | null; raceSpecific: boolean;
  reasons: string[]; references: P4ReferenceView[];
};
const isGrowth = (x: P4Decision) => x === "faster" || x === "race_specific";
const protectedWeek = (plan: PekiPlan, monday: string) => {
  const w = plan.weeks.find((x) => pekiMondayOf(x.startsOn) === monday);
  return !w || w.phase === "taper" || w.phase === "race" || Boolean(w.scientific?.deload) || Boolean(w.scientific?.reasonCodes.includes("TAPER_PROTECT"));
};
/** Reasons that postpone more intensity (one kind of load change at a time; safety and basis review first). */
function growthBlockers(input: P4Input, ctx: Package4Context, today: string, effectiveFrom: string): string[] {
  const plan = input.state.plan, sci = plan.scientific!;
  const out: string[] = missingFor(GROWTH_APPROVALS, "pace_from_reference", ctx);
  const b2 = b2Context(input.state, input.activities, input.now, input.readiness, ctx.package2?.stage3);
  if (b2.safety.state !== "normal" || b2.safety.fatigueCaution) out.push("CHECK_IN_NEEDED");
  if (b2.loadSignal) out.push("LOAD_SIGNAL");
  if (workoutsOf(plan).some((w) => w.date > pekiAddDays(today, -14) && w.date <= today && negativeFeedback(w))) out.push("NEGATIVE_FEEDBACK");
  if (protectedWeek(plan, effectiveFrom)) out.push("PROTECTED_WEEK");
  if (ctx.package2) {
    const review = reviewBasis(input, ctx.package2);
    if (review && review.status === "review" && review.changed && review.checkpoint.due) out.push("BASIS_REVIEW_FIRST");
  }
  const p3 = sci.package3?.step;
  if (p3 && p3.decision !== "reduce" && dayDiff(p3.effectiveFrom, effectiveFrom) < PACKAGE4_DRAFT.loadStepDistanceDays.value) out.push("LOAD_STEP_RECENT");
  return [...new Set(out)];
}
function raceSpecificBlockers(input: P4Input, ctx: Package4Context, pacing: Package4Pacing | null, today: string, effectiveFrom: string): string[] {
  const plan = input.state.plan, sci = plan.scientific!;
  const out = missingFor(["SW-P4-05"], "race_specific_quality", ctx);
  if (sci.basis.level !== "E" && sci.basis.level !== "X") out.push("BASE_FIRST");
  if (sci.package2?.mode === "build_up") out.push("BUILD_UP_FIRST");
  if (sci.preparationGap) out.push("PREPARATION_SHORT");
  if (!assessBasis({ profile: plan.profile, activities: input.activities, today, now: input.now }).consistencyHint) out.push("SHORT_HISTORY");
  if (!pacing?.race) out.push("NO_RACE_PACE");
  if (toleratedQualityUnits(plan, today, input.activities).length < H.progressAfterToleratedOccurrences.value) out.push("NEEDS_TOLERATED_QUALITY");
  if (goalKey(plan.profile.distanceKm) === "m") {
    const c = goalCapacity(plan, ctx.package2?.foundations ?? ctx.foundations, undefined, loadState(plan, input.activities, today));
    if (!c || c.status !== "enabled" || c.state !== "sufficient") out.push("ENDURANCE_FIRST");
  }
  if (!sci.phases.some((p) => p.phase === "specific" && p.to >= effectiveFrom)) out.push("NO_SPECIFIC_WEEKS");
  else if (!out.length && !exchangeSpecific(plan, effectiveFrom, 0, today, input.activities).changed) out.push("NO_SPECIFIC_WEEKS");
  return out;
}
const lastRejection = (plan: PekiPlan) => (plan.adjustments ?? []).filter((a) => String(a.id).startsWith(P4_REJECT_ENTRY)).map((a) => pekiLocalDay(a.createdAt) ?? "").sort().pop();
/**
 * Day of the newest rejected increase of intensity ("faster" or "race_specific"), or undefined. Final validation (P2):
 * the runner's decision stands – the same kind of increase is not offered again (and Package 3 no longer waits for it)
 * until a newer performance is available. Reductions ("slower", "suspend") are never suppressed.
 */
function declinedGrowth(plan: PekiPlan): { day: string; decision: P4Decision } | undefined {
  let last: { day: string; decision: P4Decision } | undefined;
  for (const a of plan.adjustments ?? []) {
    if (!String(a.id).startsWith(P4_REJECT_ENTRY)) continue;
    let decision: unknown;
    try { decision = (JSON.parse(a.change) as { decision?: unknown }).decision; } catch { continue; }
    const day = pekiLocalDay(a.createdAt);
    if (day && isGrowth(decision as P4Decision) && (!last || day >= last.day)) last = { day, decision: decision as P4Decision };
  }
  return last;
}

/** Coach Peki's pace recommendation for the weeks from the next Monday (pure, read-only). */
export function paceReview(input: P4Input, ctx: Package4Context): P4Review | P4Locked | null {
  const missing = missingFor(PACE_APPROVALS, "pace_from_reference", ctx);
  if (missing.length) return { status: "locked", missing };
  const plan = input.state.plan, sci = plan.scientific, today = pekiLocalDay(input.now);
  if (!sci || !today || !goalKey(plan.profile.distanceKm)) return null;
  const goalKm = plan.profile.distanceKm;
  const effectiveFrom = pekiAddDays(pekiMondayOf(today), 7);
  const breakSince = withReadiness(plan.profile, input.readiness).readiness?.confirmedBreakSince;
  const runs = observedRuns(input.activities, pekiAddDays(today, -62), today, input.now).runs;
  const references = classifyPerformances(plan, input.performance ? [input.performance] : [], runs, today, breakSince);
  const cur = sci.package4?.pacing ?? null;
  const known = new Set(classifyPerformances(plan, [], runs, today, breakSince).map(performanceIdentity));
  const added = input.performance && !known.has(performanceIdentity(input.performance)) ? references.find((r) => performanceIdentity(r) === performanceIdentity(input.performance!)) : undefined;
  const reasons: string[] = [];
  const declined = declinedGrowth(plan);
  const newerPerformance = Boolean(added) || (declined !== undefined && references.some((r) => r.status === "usable" && r.date > declined.day));
  const reviewOf = (decision: P4Decision, proposed: Package4Pacing | null, more: string[] = []): P4Review =>
    ({ status: "review", decision, previewable: decision !== "maintain", today, effectiveFrom, current: cur, proposed, raceSpecific: sci.package4?.raceSpecific ?? false, reasons: [...new Set([...more, ...reasons])], references });
  // A declined increase of the same kind stays declined until a newer performance; nothing else is suppressed.
  const result = (decision: P4Decision, proposed: Package4Pacing | null, more: string[] = []): P4Review =>
    declined && decision === declined.decision && !newerPerformance ? reviewOf("maintain", cur, [...more, "DECLINED_BY_RUNNER"]) : reviewOf(decision, proposed, more);
  /** Nothing to change now; a new usable performance is still kept, so the next review can compare it. */
  const hold = (more: string[]) => result(added?.status === "usable" ? "record" : "maintain", cur, more);
  const rejected = lastRejection(plan);
  if (!added && rejected && pekiMondayOf(rejected) === pekiMondayOf(today)) return result("maintain", cur, ["REJECTED_THIS_WEEK"]);
  if (added && added.status !== "usable") reasons.push(added.status.toUpperCase());
  const safety = b2Context(input.state, input.activities, input.now, input.readiness, ctx.package2?.stage3).safety.state;
  if (safety === "stopEmergency" || safety === "stopMedical" || safety === "hold") return hold(["CHECK_IN_NEEDED"]);
  const interrupted = sci.basis.level === "R" || Boolean(cur && pausedAfter(cur.reference.date, runs, today, breakSince));
  const picked = sci.basis.level === "R" ? null : selectReference(references);
  if (!picked) {
    if (cur && interrupted) return result("suspend", null, ["AFTER_INTERRUPTION"]);
    if (cur) return hold([cur.validUntil < today ? "REFERENCE_OUTDATED" : "UP_TO_DATE"]);
    return result("maintain", null, references.some((r) => r.status === "outdated") ? ["REFERENCE_OUTDATED"] : references.some((r) => r.status === "before_interruption") ? ["AFTER_INTERRUPTION"] : ["NO_REFERENCE"]);
  }
  const ref = picked.reference;
  if (picked.contradictory) reasons.push("CONTRADICTORY");
  if (ref.class === "self_reported_race") reasons.push("OWN_ENTRY");
  const observedEasy = sci.pace.easyBand;
  /** Newest usable performance at most one distance step from the goal (the index itself comes from `ref`). */
  const support = [ref, ...references.filter((r) => r.status === "usable").map(refOf)].find((r) => racePacing(300, goalKm, r));
  const make = (index: number) => pacingOf(index, ref, goalKm, support, observedEasy);
  const target = indexOf(ref);
  if (easyRunsFast(cur?.index ?? target, observedEasy)) reasons.push("EASY_RUNS_FAST");
  if (!cur) return result("start", make(target), ["REFERENCE_FOUND"]);
  const sameRef = performanceIdentity(ref) === performanceIdentity(cur.reference);
  if (!sameRef || ref.class !== cur.reference.class) {
    const f = PACKAGE4_DRAFT.dayForm.value;
    const limit = (r: Package4Reference) => sameDistance(r.distanceKm, cur.reference.distanceKm) ? f.same : f.other;
    const change = 1 - target / cur.index; // positive = faster
    if (!sameRef && change >= limit(ref) - 1e-9) {
      const cap = ref.class === "self_reported_race" ? PACKAGE4_DRAFT.fasterStep.value.self_reported : PACKAGE4_DRAFT.fasterStep.value.documented;
      const index = Math.max(target, Math.ceil(cur.index * (1 - cap) * 10) / 10);
      const blockers = growthBlockers(input, ctx, today, effectiveFrom);
      const last = sci.package4?.lastFasterFrom;
      if (last && dayDiff(last, effectiveFrom) < PACKAGE4_DRAFT.fasterStep.value.minDaysBetween) blockers.push("FASTER_STEP_RECENT");
      if (blockers.length) return hold(["BETTER_RESULT", ...blockers]);
      return result("faster", make(index), ["BETTER_RESULT", ...(index > target ? ["STEP_LIMITED"] : [])]);
    }
    if (!sameRef && change <= -limit(ref) + 1e-9) {
      const curView = references.find((r) => performanceIdentity(r) === performanceIdentity(cur.reference));
      const worse = references.filter((r) => r.status === "usable" && r.date > cur.reference.date && indexOf(refOf(r)) / cur.index - 1 >= limit(refOf(r)) - 1e-9);
      if (curView?.status === "usable" && worse.length < PACKAGE4_DRAFT.worseResults.value) return hold(["SINGLE_WORSE_RESULT"]);
      return result("slower", make(target), [curView?.status === "usable" ? "WORSE_RESULTS" : interrupted ? "AFTER_INTERRUPTION" : "WORSE_RESULT_NEWER"]);
    }
    if (sameRef || ref.date > cur.reference.date) return result("refresh", make(cur.index), ["CONFIRMED_BY_RESULT"]);
  }
  // Final validation (P2): a faster step limited by the step cap leaves the index above the same, still valid reference.
  // The next step may approach it further – with the same cap, the same minimum distance and the same blockers (check-in,
  // load signal, negative feedback, recent or pending Package 3 step, basis change), never past the reference itself and
  // never after an interruption or with a contradictory newer result. No new race or test is needed.
  if (sameRef && ref.class === cur.reference.class && !interrupted && !picked.contradictory) {
    const f = PACKAGE4_DRAFT.dayForm.value;
    const remaining = 1 - target / cur.index; // positive = the reference is still faster than the confirmed paces
    if (remaining >= f.same / 2 - 1e-9) {
      const cap = ref.class === "self_reported_race" ? PACKAGE4_DRAFT.fasterStep.value.self_reported : PACKAGE4_DRAFT.fasterStep.value.documented;
      const index = Math.max(target, Math.ceil(cur.index * (1 - cap) * 10) / 10);
      const blockers = growthBlockers(input, ctx, today, effectiveFrom);
      const last = sci.package4?.lastFasterFrom;
      if (last && dayDiff(last, effectiveFrom) < PACKAGE4_DRAFT.fasterStep.value.minDaysBetween) blockers.push("FASTER_STEP_RECENT");
      if (blockers.length) return hold(["APPROACHING_REFERENCE", ...blockers]);
      return result("faster", make(index), ["APPROACHING_REFERENCE", ...(index > target ? ["STEP_LIMITED"] : [])]);
    }
  }
  if (!sci.package4?.raceSpecific) {
    const blockers = raceSpecificBlockers(input, ctx, cur, today, effectiveFrom);
    // The steps before race-specific quality are shown, not hidden; approvals are listed like every other lock.
    if (blockers.length) return hold(["UP_TO_DATE", ...blockers]);
    const growth = growthBlockers(input, ctx, today, effectiveFrom);
    return growth.length ? hold(["UP_TO_DATE", ...growth]) : result("race_specific", cur, ["SPECIFIC_READY"]);
  }
  return hold(["UP_TO_DATE"]);
}

// ---------------------------------------------------------------------------------------------------------------
// Previews (built by the server, stored as a DB preview of kind "revision", confirmed by request id)
// ---------------------------------------------------------------------------------------------------------------
export type P4WeekChange = { startsOn: string; beforeMinutes: number; afterMinutes: number };
export type P4Preview =
  | { ok: false; reason: "locked" | "no_change" | "not_scientific" | "planner_rejected"; detail: string[] }
  | { ok: true; next: SavedPekiState; decision: P4Decision; effectiveFrom: string; before: Package4Pacing | null; after: Package4Pacing | null; reasons: string[]; changedUnits: number; weeks: P4WeekChange[] };

const minutesIn = (ws: PlannedWorkout[]) => Math.round(ws.filter((w) => w.kind !== "race").reduce((s, w) => s + (w.scientific?.durationSeconds ?? 0), 0) / 60);
/** New pace ranges on the open units from `from`; nothing else of a unit changes (a changed unit gets a new id). */
function repace(plan: PekiPlan, next: Package4PlanState, from: string, revision: number, today: string): { weeks: PekiPlan["weeks"]; changed: number } {
  const pace = withPacing(plan.scientific!.pace, next, plan.profile.distanceKm, today);
  let changed = 0;
  const weeks = plan.weeks.map((week) => {
    if (week.startsOn < from) return week;
    let touched = false;
    const workouts = week.workouts.map((w) => {
      if (w.kind === "race" || w.status !== "planned" || w.linkedActivityId || w.feedback || !w.scientific) return w;
      const s = w.scientific;
      const built = buildWorkout({ id: w.id, date: w.date, week: w.week, templateId: s.templateId, variant: s.variant, status: s.status, reasons: s.reasonCodes as ReasonCode[], pace, profile: plan.profile, templateVersion: s.templateVersion });
      const fresh: PlannedWorkout = { ...w, distanceKm: built.distanceKm, scientific: { ...s, distanceBandKm: built.scientific!.distanceBandKm, paceBand: built.scientific!.paceBand } };
      if (same(fresh, w)) return w;
      changed += 1; touched = true;
      return { ...fresh, id: "p4p" + revision + "-" + w.date + "-" + s.templateId.toLowerCase() };
    });
    if (!touched) return week;
    const training = workouts.filter((w) => w.kind !== "race");
    return { ...week, workouts, plannedKm: training.every((w) => w.scientific?.distanceBandKm) ? Math.round(training.reduce((s, w) => s + w.distanceKm, 0) * 10) / 10 : 0 };
  });
  return { weeks, changed };
}

const sumSeconds = (ws: PlannedWorkout[]) => ws.reduce((s, w) => s + (w.kind === "race" ? 0 : w.scientific?.durationSeconds ?? 0), 0);
const isOpen = (w: PlannedWorkout) => w.status === "planned" && !w.linkedActivityId && !w.feedback && Boolean(w.scientific);
/**
 * Race-specific quality: in regular weeks of the specific phase the one quality session becomes the goal-specific one (same
 * day, existing choice rule with all dose caps). A longer session is compensated by a shorter easy run of the same week, so
 * no week gets longer. Deload, taper and race weeks, long runs, days and the number of sessions stay as they are.
 */
export function exchangeSpecific(plan: PekiPlan, from: string, revision: number, today: string, activities: Activity[] = []): { weeks: PekiPlan["weeks"]; changed: number } {
  const sci = plan.scientific!, goal = goalKey(plan.profile.distanceKm)!, next = sci.package4;
  if (!next) return { weeks: plan.weeks, changed: 0 };
  const pace = withPacing(sci.pace, next, plan.profile.distanceKm, today), tolerated = toleratedQuality(plan, today, activities);
  let changed = 0, inPhase = 0;
  const weeks = plan.weeks.map((week) => {
    if (sci.phases.find((p) => week.startsOn >= p.from && week.startsOn <= p.to)?.phase !== "specific") return week;
    const weekInPhase = inPhase++;
    if (week.startsOn < from || protectedWeek(plan, pekiMondayOf(week.startsOn))) return week;
    const quality = week.workouts.filter((w) => w.kind !== "race" && (w.scientific?.qualityWorkSeconds ?? 0) > 0);
    if (quality.length !== 1 || quality[0].kind === "long" || !isOpen(quality[0])) return week;
    const total = sumSeconds(week.workouts);
    const pick = chooseQuality({ goal, level: sci.basis.level, phase: "specific", tolerated, pace, weekInPhase, familiar: new Set(), fatigueCaution: false, raceSpecific: { weeklyMinutes: total / 60 } });
    if (!pick || !P4_RACE_TEMPLATES.includes(pick.id) || pick.id === quality[0].scientific!.templateId) return week;
    const make = (w: PlannedWorkout, id: string, variant: string, reasons: string[]) => buildWorkout({ id: "p4p" + revision + "-" + w.date + "-" + id.toLowerCase(), date: w.date, week: w.week, templateId: id, variant,
      status: w.scientific!.status, reasons: reasons as ReasonCode[], pace, profile: plan.profile });
    const unit = make(quality[0], pick.id, pick.key, [...new Set([...pick.reasons, ...quality[0].scientific!.reasonCodes])]);
    let workouts = week.workouts.map((w) => w === quality[0] ? unit : w);
    const over = sumSeconds(workouts) - total;
    if (over > 0) {
      const easy = workouts.filter((w) => w.kind === "easy" && isOpen(w) && w.scientific!.templateId === "W05").sort((a, b) => b.scientific!.durationSeconds - a.scientific!.durationSeconds)[0];
      const variant = easy && variantsOf("W05", easy.scientific!.templateVersion).filter((v) => totalSeconds(v.segments) <= easy.scientific!.durationSeconds - over).sort((a, b) => totalSeconds(b.segments) - totalSeconds(a.segments))[0];
      if (!easy || !variant) return week;
      workouts = workouts.map((w) => w === easy ? buildWorkout({ id: "p4p" + revision + "-" + w.date + "-w05", date: w.date, week: w.week, templateId: "W05", variant: variant.key, status: w.scientific!.status,
        reasons: w.scientific!.reasonCodes as ReasonCode[], pace, profile: plan.profile, templateVersion: w.scientific!.templateVersion }) : w);
    }
    changed += workouts.filter((w, i) => w !== week.workouts[i]).length;
    const training = workouts.filter((w) => w.kind !== "race"), seconds = sumSeconds(workouts), long = training.find((w) => w.kind === "long");
    return { ...week, workouts, plannedKm: training.every((w) => w.scientific?.distanceBandKm) ? Math.round(training.reduce((s, w) => s + w.distanceKm, 0) * 10) / 10 : 0,
      scientific: { ...week.scientific!, plannedMinutes: Math.round(seconds / 60), qualityMinutes: Math.round(training.reduce((s, w) => s + w.scientific!.qualityWorkSeconds, 0) / 6) / 10,
        ...(long && seconds ? { longShare: Math.round(long.scientific!.durationSeconds / seconds * 100) / 100 } : {}) } };
  });
  return { weeks, changed };
}

export function previewPaceUpdate(input: P4Input & { requestId: string }, ctx: Package4Context): P4Preview {
  const review = paceReview(input, ctx);
  if (!review) return { ok: false, reason: "not_scientific", detail: [] };
  if (review.status === "locked") return { ok: false, reason: "locked", detail: review.missing };
  if (review.decision === "maintain") return { ok: false, reason: "no_change", detail: review.reasons };
  const { state } = input, plan = state.plan, sci = plan.scientific!, prev = sci.package4;
  const { decision, effectiveFrom, today } = review;
  const isNew = input.performance && review.references.some((r) => r.status === "usable" && performanceIdentity(r) === performanceIdentity(input.performance!))
    && !classifyPerformances(plan, [], [], today).some((r) => performanceIdentity(r) === performanceIdentity(input.performance!));
  const performances = [...(prev?.performances ?? []), ...(isNew ? [input.performance!] : [])].sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 8);
  const next: Package4PlanState = {
    performances, pacing: decision === "record" ? review.current : review.proposed,
    raceSpecific: decision === "race_specific" ? true : decision === "suspend" || !review.proposed ? false : prev?.raceSpecific ?? false,
    step: { decision, confirmedOn: today, effectiveFrom },
    ...(decision === "faster" ? { lastFasterFrom: effectiveFrom } : prev?.lastFasterFrom ? { lastFasterFrom: prev.lastFasterFrom } : {}),
  };
  const change = { kind: "pace_update", decision, reasons: review.reasons, indexBefore: review.current?.index ?? null, indexAfter: next.pacing?.index ?? null, reference: next.pacing?.reference ?? null };
  const entry = P4_PACE_ENTRY + decision + ":";
  const done = (nextState: SavedPekiState, changedUnits: number): P4Preview => {
    const mondays = [...new Set([...workoutsOf(plan), ...workoutsOf(nextState.plan)].filter((w) => w.date >= effectiveFrom).map((w) => pekiMondayOf(w.date)))].sort();
    const at = (p: PekiPlan, m: string) => minutesIn(workoutsOf(p).filter((w) => pekiMondayOf(w.date) === m));
    return { ok: true, next: nextState, decision, effectiveFrom, before: review.current, after: next.pacing, reasons: review.reasons, changedUnits,
      weeks: mondays.map((m) => ({ startsOn: m, beforeMinutes: at(plan, m), afterMinutes: at(nextState.plan, m) })) };
  };
  const adjustments = [...plan.adjustments, { id: entry + input.requestId, createdAt: input.now, reason: "Confirmed Package 4 step.", change: JSON.stringify({ ...change, before: [], after: [], effectiveFrom }) }];
  if (decision === "record") return done({ ...state, plan: { ...plan, adjustments, scientific: { ...sci, package4: next } }, history: state.history ?? [] }, 0);
  const revision = (sci.revision ?? 0) + 1;
  const { weeks, changed } = decision === "race_specific" ? exchangeSpecific(plan, effectiveFrom, revision, today, input.activities) : repace(plan, next, effectiveFrom, revision, today);
  if (decision === "race_specific") return done({ ...state, plan: { ...plan, weeks, adjustments, scientific: { ...sci, revision, package4: next } }, history: state.history ?? [] }, changed);
  const { training: _t, ...pace } = withPacing(sci.pace, next, plan.profile.distanceKm, today);
  const nextPlan: PekiPlan = { ...plan, weeks, adjustments, scientific: { ...sci, revision, pace, package4: next } };
  const mid = pace.racePaceBand ? Math.round((pace.racePaceBand.min + pace.racePaceBand.max) / 2) : undefined;
  if (mid !== undefined) nextPlan.racePaceSecondsPerKm = mid; else delete nextPlan.racePaceSecondsPerKm;
  return done({ ...state, plan: nextPlan, history: state.history ?? [] }, changed);
}

/** "Not now": an append-only entry, no other change and no new proposal in the same calendar week. */
export function previewPaceReject(input: P4Input & { requestId: string }, ctx: Package4Context): P4Preview {
  const review = paceReview(input, ctx);
  if (!review) return { ok: false, reason: "not_scientific", detail: [] };
  if (review.status === "locked") return { ok: false, reason: "locked", detail: review.missing };
  if (!review.previewable) return { ok: false, reason: "no_change", detail: review.reasons };
  const plan = input.state.plan;
  const next: SavedPekiState = { ...input.state, history: input.state.history ?? [], plan: { ...plan, adjustments: [...plan.adjustments, {
    id: P4_REJECT_ENTRY + input.requestId, createdAt: input.now, reason: "Package 4 recommendation rejected.",
    change: JSON.stringify({ kind: "pace_reject", decision: review.decision, effectiveFrom: review.effectiveFrom, before: [], after: [] }) }] } };
  return { ok: true, next, decision: review.decision, effectiveFrom: review.effectiveFrom, before: review.current, after: review.current, reasons: review.reasons, changedUnits: 0, weeks: [] };
}

/** A pending increase of intensity: Package 3 postpones its own growth step while this is true. */
export const paceGrowthPending = (review: P4Review | P4Locked | null) => Boolean(review && review.status === "review" && review.previewable && isGrowth(review.decision));

// ---------------------------------------------------------------------------------------------------------------
// Overview (display only)
// ---------------------------------------------------------------------------------------------------------------
export type P4Intensity = { startsOn: string; runs: number; totalMinutes: number; demandingMinutes: number; share: number | null };
/** Demanding work (without warm-up, cool-down and recoveries) of the next regular week. Below four runs no share. */
export function weekIntensity(plan: PekiPlan, from: string): P4Intensity | null {
  const week = plan.weeks.find((w) => w.startsOn >= from && !protectedWeek(plan, pekiMondayOf(w.startsOn)));
  if (!week) return null;
  const ws = week.workouts.filter((w) => w.kind !== "race" && w.scientific);
  const totalMinutes = minutesIn(ws), demandingMinutes = Math.round(ws.reduce((s, w) => s + w.scientific!.qualityWorkSeconds, 0) / 6) / 10;
  return { startsOn: week.startsOn, runs: ws.length, totalMinutes, demandingMinutes, share: ws.length >= 4 && totalMinutes > 0 ? Math.round(demandingMinutes / totalMinutes * 100) / 100 : null };
}
/** Package 1 goal-time check with today's history and every stored performance; no second prediction model. */
export function currentGoalCheck(plan: PekiPlan, activities: Activity[], now: string, foundations?: FoundationContext): GoalTimeResult | null {
  const sci = plan.scientific, today = pekiLocalDay(now);
  if (!sci || !today) return null;
  const { blocks } = assessBasis({ profile: plan.profile, activities, today, now });
  const profile = { ...plan.profile, performanceResults: [...(plan.profile.performanceResults ?? []), ...(sci.package4?.performances ?? [])] } as PekiPlan["profile"];
  const r = goalTime({ ...plan, profile, scientific: { ...sci, today, basis: { ...sci.basis, blocks } } }, foundations);
  return r && r.status === "enabled" ? r : null;
}
export type Package4Overview = {
  locked: string[]; review: Omit<P4Review, "status"> | null; goal: { goalTimeMinutes?: number; category: string; estimateMinutes?: number; reason?: string } | null;
  intensity: P4Intensity | null; history: { id: string; createdAt: string; kind: string; decision?: string }[];
};
export function paceOverview(input: P4Input, ctx: Package4Context): Package4Overview | null {
  const plan = input.state.plan;
  if (!plan.scientific || !goalKey(plan.profile.distanceKm)) return null;
  const review = paceReview(input, ctx);
  if (!review || review.status === "locked") return { locked: review ? review.missing : ["NOT_AVAILABLE"], review: null, goal: null, intensity: null, history: [] };
  const { status: _s, ...view } = review;
  const g = currentGoalCheck(plan, input.activities, input.now, ctx.package2?.foundations ?? ctx.foundations);
  const history = (plan.adjustments ?? []).filter((a) => String(a.id).startsWith(PACKAGE4_ENTRY)).slice(-20).map((a) => {
    let c: { kind?: string; decision?: string } = {};
    try { c = JSON.parse(a.change); } catch { c = {}; }
    return { id: a.id, createdAt: a.createdAt, kind: c.kind ?? "unknown", ...(c.decision ? { decision: c.decision } : {}) };
  });
  return { locked: [], review: view, history, intensity: weekIntensity(plan, view.effectiveFrom),
    goal: g ? { ...(plan.profile.goalTimeMinutes ? { goalTimeMinutes: plan.profile.goalTimeMinutes } : {}), category: g.category, ...(g.estimateMinutes ? { estimateMinutes: g.estimateMinutes } : {}), ...(g.reason ? { reason: g.reason } : {}) } : null };
}
