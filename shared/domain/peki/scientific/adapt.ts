import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan, PekiReadiness, PlannedWorkout } from "../pekiEngine.ts";
import type { SavedPekiState } from "../pekiState.ts";
import { pekiAddDays, pekiLocalDay } from "../pekiRunEligibility.ts";
import { H, SCIENTIFIC_ENGINE_VERSION, SCIENTIFIC_RULES_MARKER, SCIENTIFIC_SCOPE_MARKER, scientificPolicyStatus, type ScientificContext } from "./config.ts";
import { hardDayConflict } from "./calendar.ts";
import { longVariants, template } from "./library.ts";
import { assessBasis, assessPace, dayDiff, observedRuns, toleratedQuality } from "./observation.ts";
import { withPacing } from "./package4Core.ts";
import { buildWorkout, goalKey, longRunCaps, qualityDoseAllowed } from "./planner.ts";
import { allowsDemanding, checkInRecord, withReadiness, type evaluateSafety } from "./safety.ts";
import { basisFingerprint, digestOf, REVISION_PREFIX, validateScientificRevision, workoutsOf, type RevisionPreview } from "./revision.ts";
import type { Stage3Rules } from "./stage3.ts";
import { freshEvidence, type GrowthEvidence } from "./evidence.ts";
import { b2Context, isDemanding, protectionOf, reductionPlan, returnLoadAllows, workoutLabel as label, type AdaptProposal } from "./protection.ts";
export type { AdaptAction, AdaptProposal } from "./protection.ts";

/**
 * S5 AD-06–16: adaptation of a scientific plan. Produces proposals with reason codes and, when a change is proposed,
 * a revision preview (AD-18) that only an explicit confirmation can apply (AD-17: newPolicyAutoApply = FALSE).
 * Scope: open, unlinked workouts from tomorrow to today + 6 (C11); today only gets the safety overlay.
 * Never: catch-up of missed work, simultaneous growth of two dose axes, progression from planned load, km from sport.
 *
 * Running Only (E-K1, cp-ro-1): the calendar step knows only the race day and the planned demanding runs. External
 * sport events are no input (an `events` field of older callers is ignored), the historical profile fields
 * footballDays/footballMatchDays/otherSportDays are not read, and recorded non-running activities never count as runs,
 * evidence or load signal. They still invalidate an older check-in (AD-07, safety.ts) and are part of the data-basis
 * fingerprint (staleness only, revision.ts).
 */
export type AdaptResult = {
  status: "policyUnapproved" | "notScientific" | "overlayOnly" | "proposals" | "noChange";
  safety: ReturnType<typeof evaluateSafety>;
  /** Today's workout(s) may not be started (stop/hold) – CTA and deep link must honour this (AD-08, A-T14/A-T41). */
  todayBlocked: boolean;
  proposals: AdaptProposal[];
  preview?: Extract<RevisionPreview, { ok: true }>;
};
export type AdaptInput = {
  state: SavedPekiState; activities: Activity[]; now: string; context: ScientificContext; requestId: string;
  readiness?: PekiReadiness;
  /** Load model stage 2 (E2): the progression (Package 3) owns the long-run steps of this plan. The one-off long-run step of
   *  the plan check then no longer exists; it only remains while Package 3 is locked and no other step path exists. */
  progressionOwned?: boolean;
  /** Stage-3 rules open for this request (production: undefined). */
  stage3?: Stage3Rules;
  /** The runner named a healthy reason for the last break (stage3.ts breakReasonHealthy): noted with the confirmed change. */
  healthyBreak?: boolean;
};

export function adaptScientificPlan(input: AdaptInput): AdaptResult {
  const { state, activities, now, context, requestId } = input;
  const plan = state.plan;
  const today = pekiLocalDay(now)!;
  const profile = withReadiness(plan.profile, input.readiness);
  // B-2: one server-side context for the reduction steps, the growth filter and the internal stage-2 validation (G-4).
  const ctx = b2Context(state, activities, now, input.readiness, input.stage3);
  const safety = ctx.safety;
  const base: Omit<AdaptResult, "status"> = { safety, todayBlocked: !(safety.state === "normal" || safety.state === "unknown" || safety.state === "reduced"), proposals: [] };
  if (!scientificPolicyStatus(context).active) return { ...base, status: "policyUnapproved" };
  if (!plan.scientific || !/^2\./.test(plan.engineVersion)) return { ...base, status: "notScientific" };
  const horizonEnd = pekiAddDays(today, H.reviewHorizonDays.value);
  const workouts = workoutsOf(plan);
  const open = workouts.filter((w) => w.date > today && w.date <= horizonEnd && w.status === "planned" && !w.linkedActivityId && !w.feedback && w.kind !== "race");
  const proposals: AdaptProposal[] = [];
  const tolerated = toleratedQuality(plan, today);
  const evidence = freshEvidence(plan, today);
  let growthEvidence: GrowthEvidence | undefined;
  const level = plan.scientific.basis.level;
  const pace = withPacing(plan.scientific.pace, plan.scientific.package4, plan.profile.distanceKm, today);
  const extraHard = ctx.calendarHard;
  const rev = plan.scientific.revision + 1;
  const newId = (date: string, tid: string) => "sci" + rev + "-" + date + "-" + tid.toLowerCase();

  // Missed workouts are never caught up (AD-14, A-T13/A-T33); unlinked actual runs still count as load (A-T11).
  if (workouts.some((w) => w.status === "missed" && w.date >= pekiAddDays(today, -7))) proposals.push({ action: "info", reason: "NO_CATCHUP", requiresConfirmation: false });
  const recentRuns = observedRuns(activities, pekiAddDays(today, -7), today, now).runs;
  const linked = new Set(workouts.map((w) => w.linkedActivityId).filter(Boolean));
  if (recentRuns.some((r) => !linked.has(r.id))) proposals.push({ action: "info", reason: "ACTUAL_NOT_LINKED", requiresConfirmation: false });

  // 1)–3) Safety, race-day calendar and load signals (G-5: reductionPlan, content unchanged).
  const reduction = reductionPlan(state, ctx);
  proposals.push(...reduction.proposals);
  if (reduction.stop) return { ...base, status: "overlayOnly", proposals };
  const replace = reduction.replace;
  const loadSignal = ctx.loadSignal;

  // 4) Controlled growth only with a normal, fresh check-in and no load signal (AD-15, C05). One axis at a time.
  const goal = goalKey(plan.profile.distanceKm);
  // A development plan grows by its weekly review only (developmentReview.ts).
  const canGrow = !plan.scientific.development && allowsDemanding(safety.state) && !safety.fatigueCaution && !loadSignal && replace.size === 0 && goal !== null && (level === "E" || level === "X");
  const phaseOf = (d: string) => plan.scientific!.phases.find((p) => d >= p.from && d <= p.to)?.phase ?? "base";
  if (canGrow) {
    // B-3: units actually run count on their real day (moved units, also across the week boundary).
    const plannedHard = new Set([...workouts.filter((w) => w.date >= pekiAddDays(today, -1) && w.status !== "missed" && isDemanding(w)).map((w) => w.date),
      ...ctx.executedHard.map((e) => e.day)]);
    const lastQuality = [...workouts.filter((w) => (w.scientific?.qualityWorkSeconds ?? 0) > 0 && w.status !== "missed" && w.date <= horizonEnd).map((w) => w.date),
      ...ctx.executedHard.filter((e) => e.quality).map((e) => e.day)].sort().pop();
    const qualityInHorizon = open.some((w) => (w.scientific?.qualityWorkSeconds ?? 0) > 0);
    // B-4: only unconsumed tolerated units count for a progression; a target that only consumed evidence would reach
    // gives the info EVIDENCE_CONSUMED (no proposal). The intro rule and the base status still see all tolerated units.
    const count = (units: PlannedWorkout[]) => {
      const byTemplate = new Map<string, number>();
      for (const w of units) if (w.scientific) byTemplate.set(w.scientific.templateId, (byTemplate.get(w.scientific.templateId) ?? 0) + 1);
      return byTemplate;
    };
    const allByTemplate = count(evidence.quality), byTemplate = count(evidence.freshQuality);
    const reachable = (map: Map<string, number>) => open.find((w) => w.scientific && (map.get(w.scientific.templateId) ?? 0) >= H.progressAfterToleratedOccurrences.value);
    const progressTarget = reachable(byTemplate);
    const consumedTarget = progressTarget ? undefined : reachable(allByTemplate);
    /** The step of the unchanged rule (next variant within the dose cap), or null; `units` are the counted executions. */
    const qualityStep = (w: PlannedWorkout, units: PlannedWorkout[]) => {
      const t = template(w.scientific!.templateId);
      const nextVariant = t.variants[t.variants.findIndex((v) => v.key === w.scientific!.variant) + 1];
      const used = units.filter((u) => u.scientific?.templateId === t.id);
      return nextVariant && qualityDoseAllowed(t, nextVariant.segments, level, used.length, false) ? { t, nextVariant, used } : null;
    };
    // B-2 G-1/G-2: a growth step never targets a protected day (deload, taper, race) and never moves to the next unit.
    const blocked = (w: PlannedWorkout) => {
      const code = protectionOf(plan, w.date);
      if (code) proposals.push({ action: "info", reason: code, workoutId: w.id, date: w.date, requiresConfirmation: false });
      return code !== null;
    };
    /** The step may not lift the week above the load actually run recently (reductionPlan 2c). */
    const overReturn = (w: PlannedWorkout, r: PlannedWorkout) => {
      if (returnLoadAllows(plan, ctx, w, r)) return false;
      proposals.push({ action: "info", reason: (w.date > ctx.weekEnd ? ctx.nextReturn?.load : ctx.returnLoad)?.afterBreak ? "INTERRUPTION_REVIEW" : "RECENT_LOAD_LIMIT", workoutId: w.id, date: w.date, requiresConfirmation: false });
      return true;
    };
    if (consumedTarget) {
      // B-4: the step would only rest on consumed evidence → info (after the unchanged B-2 check), never a proposal.
      if (!blocked(consumedTarget) && qualityStep(consumedTarget, evidence.quality)) proposals.push({ action: "info", reason: "EVIDENCE_CONSUMED", workoutId: consumedTarget.id, date: consumedTarget.date, requiresConfirmation: false });
    } else if (progressTarget && blocked(progressTarget)) {
      // G-1: no proposal; info only.
    } else if (progressTarget) {
      // Next variant of the same template; WU/CD and recoveries unchanged; caps re-checked (A-T28).
      const step = qualityStep(progressTarget, evidence.freshQuality);
      if (step) {
        const { t, nextVariant, used } = step;
        const r = buildWorkout({ id: newId(progressTarget.date, t.id), date: progressTarget.date, week: progressTarget.week, templateId: t.id, variant: nextVariant.key, status: "active", reasons: ["QUALITY_PROGRESSION_CANDIDATE", "CONFIRMATION_REQUIRED"], pace, profile: plan.profile });
        if (!overReturn(progressTarget, r)) {
          replace.set(progressTarget.id, r);
          growthEvidence = { kind: "quality", templateId: t.id, units: used.map((w) => w.id).sort() };
          proposals.push({ action: "progress_quality", reason: "QUALITY_PROGRESSION_CANDIDATE", workoutId: progressTarget.id, date: progressTarget.date, before: label(progressTarget), after: label(r), requiresConfirmation: true });
        }
      }
    } else if (!qualityInHorizon && tolerated.length === 0) {
      // First controlled introduction (≤ 9 min) on a conflict-free open easy day ≥ 7 days after the last quality (A-T27).
      // B-2 G-3: the phase of the target day decides (not tomorrow's); G-1/G-2: a protected target day gives info only.
      const slot = open.filter((w) => w.kind === "easy" && hardDayConflict(profile, w.date, new Set([...plannedHard].filter((d) => d !== w.date))) === null &&
          ![-1, 0, 1].some((o) => extraHard(pekiAddDays(w.date, o))) && (!lastQuality || dayDiff(lastQuality, w.date) >= 7))
        .sort((a, b) => a.date.localeCompare(b.date))[0];
      const phase = slot ? phaseOf(slot.date) : phaseOf(pekiAddDays(today, 1));
      if ((phase === "base" || phase === "build" || phase === "specific") && !(slot && blocked(slot))) {
        const tid = phase === "base" ? "W22" : goal === "5k" ? "W15" : goal === "m" ? "W22" : "W13";
        if (slot) {
          const r = buildWorkout({ id: newId(slot.date, tid), date: slot.date, week: slot.week, templateId: tid, variant: template(tid).variants[template(tid).startIndex].key, status: "active", reasons: ["QUALITY_INTRO_ELIGIBLE", "CONFIRMATION_REQUIRED"], pace, profile: plan.profile });
          if (r.scientific!.qualityWorkSeconds <= H.qualityIntroWorkMinutes.value * 60 && !overReturn(slot, r)) {
            replace.set(slot.id, r);
            proposals.push({ action: "intro_quality", reason: "QUALITY_INTRO_ELIGIBLE", workoutId: slot.id, date: slot.date, before: label(slot), after: label(r), requiresConfirmation: true });
          }
        }
      }
    }
    if (replace.size === 0 && !input.progressionOwned) {
      // Long-run step +5 min after two tolerated long runs of the current duration, within all caps (S4 §5.4, C03/C08).
      const nextLong = open.find((w) => w.kind === "long" && w.scientific && w.scientific.templateId !== "W21");
      const long = (units: PlannedWorkout[]) => nextLong ? units.filter((w) => (w.scientific?.durationSeconds ?? 0) >= nextLong.scientific!.durationSeconds) : [];
      const enough = (units: PlannedWorkout[]) => long(units).length >= H.progressAfterToleratedOccurrences.value;
      // Same order as before B-4: the protection check runs once all (consumed or fresh) evidence would suffice.
      if (nextLong && enough(evidence.longs) && !blocked(nextLong)) {
        const basis = assessBasis({ profile, activities, today, now, tolerated });
        const caps = longRunCaps(goal!, level, basis, assessPace(profile, basis, today).easyBand);
        const target = nextLong.scientific!.durationSeconds + H.longRunStepMinutes.value * 60;
        const option = longVariants(level === "X" ? "X" : "E").map((v) => ({ id: v.id, key: v.key, s: v.seconds })).find((v) => v.s === target);
        if (option && caps.minutesCap !== undefined && target <= caps.minutesCap * 60 && !enough(evidence.freshLongs)) {
          // B-4: the step would only rest on consumed long runs → info, never a proposal.
          proposals.push({ action: "info", reason: "EVIDENCE_CONSUMED", workoutId: nextLong.id, date: nextLong.date, requiresConfirmation: false });
        } else if (option && caps.minutesCap !== undefined && target <= caps.minutesCap * 60) {
          const r = buildWorkout({ id: newId(nextLong.date, option.id), date: nextLong.date, week: nextLong.week, templateId: option.id, variant: option.key, status: "active", reasons: ["LONG_RUN_STEP_CANDIDATE", "CONFIRMATION_REQUIRED"], pace, profile: plan.profile });
          if (!overReturn(nextLong, r)) {
            replace.set(nextLong.id, r);
            growthEvidence = { kind: "long", units: long(evidence.freshLongs).map((w) => w.id).sort() };
            proposals.push({ action: "progress_long", reason: "LONG_RUN_STEP_CANDIDATE", workoutId: nextLong.id, date: nextLong.date, before: label(nextLong), after: label(r), requiresConfirmation: true });
          }
        } else proposals.push({ action: "info", reason: "LONG_RUN_CAP", requiresConfirmation: false });
      }
    }
  }
  if (replace.size === 0) return { ...base, status: proposals.some((p) => p.action === "safety_overlay") ? "overlayOnly" : "noChange", proposals };

  // Revision preview: replace or drop the targeted workouts; everything else stays byte-identical.
  const nextPlan: PekiPlan = {
    ...plan,
    weeks: plan.weeks.map((week) => ({ ...week, workouts: week.workouts.flatMap((w) => replace.has(w.id) ? (replace.get(w.id) ? [replace.get(w.id)!] : []) : [w]) })),
    scientific: { ...plan.scientific, revision: rev },
    adjustments: [...plan.adjustments, { id: REVISION_PREFIX + requestId, createdAt: now,
      reason: "Confirmed scientific revision " + rev + " (" + [...new Set(proposals.filter((p) => p.requiresConfirmation).map((p) => p.reason))].join(", ") + ").",
      change: JSON.stringify({ revision: rev, engine: SCIENTIFIC_ENGINE_VERSION, scope: SCIENTIFIC_SCOPE_MARKER, rules: SCIENTIFIC_RULES_MARKER, ...(growthEvidence ? { evidence: growthEvidence } : {}), before: [...replace.keys()].map((id) => workouts.find((w) => w.id === id)),
        after: [...replace.values()].filter(Boolean), readinessCheckIn: checkInRecord(input.readiness), ...(input.healthyBreak === undefined ? {} : { healthyBreak: input.healthyBreak }) }) }],
  };
  const next: SavedPekiState = { ...state, plan: nextPlan, history: state.history ?? [] };
  const violation = validateScientificRevision(state, next, today, workouts.filter((w) => w.linkedActivityId).map((w) => w.id), ctx);
  if (violation) return { ...base, status: "noChange", proposals: [...proposals, { action: "info", reason: "CONFIGURATION_UNAPPROVED", requiresConfirmation: false }] };
  const preview: Extract<RevisionPreview, { ok: true }> = {
    ok: true, kind: "revision", requestId, fromVersion: plan.engineVersion, toVersion: plan.engineVersion, next,
    expectedDigest: digestOf(state), nextDigest: digestOf(next), basisFingerprint: basisFingerprint(activities, plan, today, input.readiness),
    createdAt: now, expiresAt: new Date(Date.parse(now) + H.previewTtlMinutes.value * 60_000).toISOString(), today,
    kept: { total: workouts.length - replace.size, past: 0, completed: 0, missed: 0, linked: 0, withFeedback: 0, adapted: 0 },
    replaced: replace.size, added: [...replace.values()].filter(Boolean).length, weeks: [],
    reasons: [...new Set([...proposals.map((p) => p.reason), "CONFIRMATION_REQUIRED" as const])], undoBecomesUnavailable: false,
  };
  return { ...base, status: "proposals", proposals, preview };
}

/**
 * Undo of a confirmed revision (AD-19, A-T37/A-T38), re-evaluated against the CURRENT state (B-2 §4.3, R-0–R-6), per
 * unit and day and atomic for the whole entry. Nothing is relaxed compared with 2.0.0; only blocks are added.
 */
export function previewRevisionUndo(input: { state: SavedPekiState; adjustmentId: string; activities: Activity[]; now: string; context: ScientificContext; requestId: string; readiness?: PekiReadiness; stage3?: Stage3Rules }):
  { ok: true; next: SavedPekiState } | { ok: false; reason: "policy_unapproved" | "not_found" | "linked_or_reviewed" | "safety" | "invalid" } {
  if (!scientificPolicyStatus(input.context).active) return { ok: false, reason: "policy_unapproved" };
  const plan = input.state.plan;
  const today = pekiLocalDay(input.now)!;
  // Package 2/3/4 entries are re-plans or rejections (no before/after units); they are changed by a new step, never undone.
  const entry = plan.adjustments.find((a) => a.id === input.adjustmentId && a.id.startsWith(REVISION_PREFIX) && !a.id.startsWith("peki-revision:p3-") && !a.id.startsWith("peki-revision:p4-"));
  if (!entry) return { ok: false, reason: "not_found" };
  let change: { before: PlannedWorkout[]; after: PlannedWorkout[] };
  try { change = JSON.parse(entry.change); } catch { return { ok: false, reason: "invalid" }; }
  if (!plan.scientific || !Array.isArray(change?.before) || !Array.isArray(change?.after)) return { ok: false, reason: "invalid" };
  // R-0: the replacements are still open, unlinked, without feedback and in the future.
  const current = new Map(workoutsOf(plan).map((w) => [w.id, w]));
  for (const w of change.after) {
    const now = current.get(w.id);
    if (!now || now.status !== "planned" || now.linkedActivityId || now.feedback || now.date <= today) return { ok: false, reason: "linked_or_reviewed" };
  }
  // The current check-in (if any) is used for the safety gate only; it is not written into the saved profile.
  const ctx = b2Context(input.state, input.activities, input.now, input.readiness, input.stage3);
  const safety = ctx.safety;
  // R-1: no plan change at all under stop.
  if (safety.state === "stopEmergency" || safety.state === "stopMedical") return { ok: false, reason: "safety" };
  const afterIds = new Set(change.after.map((w) => w.id));
  const rev = plan.scientific.revision + 1;
  const restored = change.before.filter((w) => w.date > today).map((w) => ({ ...w, id: "sci" + rev + "-" + w.date + "-undo" }));
  const nextPlan: PekiPlan = {
    ...plan, scientific: { ...plan.scientific, revision: rev },
    weeks: plan.weeks.map((week) => ({ ...week, workouts: [...week.workouts.filter((w) => !afterIds.has(w.id)), ...restored.filter((w) => w.week === week.number)].sort((a, b) => a.date.localeCompare(b.date)) })),
    adjustments: [...plan.adjustments, { id: REVISION_PREFIX + input.requestId, createdAt: input.now, reason: "Undo of " + entry.id,
      change: JSON.stringify({ undo: entry.id, scope: SCIENTIFIC_SCOPE_MARKER, rules: SCIENTIFIC_RULES_MARKER, before: change.after, after: restored }) }],
  };
  const next = { ...input.state, plan: nextPlan };
  // R-2/R-3: a demanding restored unit needs a normal state, no fatigue caution for quality inside the horizon, no load
  // signal, no race day at d±1 and no other planned demanding run at d±1. Non-demanding units pass (except stop, R-1).
  const horizonEnd = pekiAddDays(today, H.reviewHorizonDays.value);
  const nextWorkouts = workoutsOf(nextPlan);
  for (const r of restored) {
    if (!isDemanding(r)) continue;
    if (!allowsDemanding(safety.state) || ctx.loadSignal) return { ok: false, reason: "safety" };
    if ((r.scientific?.qualityWorkSeconds ?? 0) > 0 && r.date <= horizonEnd && safety.fatigueCaution) return { ok: false, reason: "safety" };
    if ([-1, 0, 1].some((o) => ctx.calendarHard(pekiAddDays(r.date, o)))) return { ok: false, reason: "safety" };
    if (nextWorkouts.some((w) => w.id !== r.id && w.status === "planned" && w.date > today && isDemanding(w) && Math.abs(dayDiff(w.date, r.date)) <= 1)) return { ok: false, reason: "safety" };
  }
  // R-4: dry run of the reduction steps on the result; no restored unit may be reduced or dropped again at once.
  const dryRun = reductionPlan(next, { ...ctx });
  if (restored.some((r) => dryRun.replace.has(r.id))) return { ok: false, reason: "safety" };
  // R-5/R-6: protected days only via K0–K5 (at most back to ref(d)), the whole plan via the full validation.
  const violation = validateScientificRevision(input.state, next, today, workoutsOf(plan).filter((w) => w.linkedActivityId).map((w) => w.id), ctx);
  return violation ? { ok: false, reason: "invalid" } : { ok: true, next };
}
