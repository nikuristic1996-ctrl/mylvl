import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan, PekiReadiness, PlannedWorkout } from "../pekiEngine.ts";
import type { SavedPekiState } from "../pekiState.ts";
import { pekiAddDays, pekiLocalDay } from "../pekiRunEligibility.ts";
import { H, SCIENTIFIC_ENGINE_VERSION, SCIENTIFIC_SCOPE_MARKER, scientificPolicyStatus, type ReasonCode, type ScientificContext } from "./config.ts";
import { externalEventsOn, hardDayConflict, isHardLoad } from "./calendar.ts";
import { longVariants, template } from "./library.ts";
import { assessBasis, assessPace, dayDiff, observedRuns, singleRunSpikeReview, toleratedQuality } from "./observation.ts";
import { buildWorkout, goalKey, longRunCaps, qualityDoseAllowed } from "./planner.ts";
import { allowsDemanding, evaluateSafety } from "./safety.ts";
import { basisFingerprint, digestOf, REVISION_PREFIX, validateScientificRevision, workoutsOf, type RevisionPreview } from "./revision.ts";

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
export type AdaptAction = "safety_overlay" | "drop" | "reduce" | "intro_quality" | "progress_quality" | "progress_long" | "info";
export type AdaptProposal = { action: AdaptAction; reason: ReasonCode; workoutId?: string; date?: string; before?: string; after?: string; requiresConfirmation: boolean };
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
};

const isDemanding = (w: PlannedWorkout) => w.kind !== "race" && (w.scientific?.load === "demanding" || w.scientific?.load === "high");
const negativeFeedback = (w: PlannedWorkout) => Boolean(w.feedback && (w.feedback.pain !== "none" || w.feedback.recovery === "tired" || w.feedback.recovery === "very_tired" ||
  (w.kind === "easy" && w.feedback.rpe >= 7) || w.feedback.rpe >= 9));

export function adaptScientificPlan(input: AdaptInput): AdaptResult {
  const { state, activities, now, context, requestId } = input;
  const plan = state.plan;
  const today = pekiLocalDay(now)!;
  const profile = input.readiness ? { ...plan.profile, readiness: input.readiness } : plan.profile;
  const safety = evaluateSafety(profile, activities, today, now);
  const base: Omit<AdaptResult, "status"> = { safety, todayBlocked: !(safety.state === "normal" || safety.state === "unknown" || safety.state === "reduced"), proposals: [] };
  if (!scientificPolicyStatus(context).active) return { ...base, status: "policyUnapproved" };
  if (!plan.scientific || !/^2\./.test(plan.engineVersion)) return { ...base, status: "notScientific" };
  const horizonEnd = pekiAddDays(today, H.reviewHorizonDays.value);
  const workouts = workoutsOf(plan);
  const open = workouts.filter((w) => w.date > today && w.date <= horizonEnd && w.status === "planned" && !w.linkedActivityId && !w.feedback && w.kind !== "race");
  const proposals: AdaptProposal[] = [];
  const replace = new Map<string, PlannedWorkout | null>();
  const tolerated = toleratedQuality(plan, today);
  const level = plan.scientific.basis.level;
  const pace = plan.scientific.pace;
  const extraHard = (day: string) => externalEventsOn(profile, day).some((e) => isHardLoad(e.load));
  const rev = plan.scientific.revision + 1;
  const newId = (date: string, tid: string) => "sci" + rev + "-" + date + "-" + tid.toLowerCase();
  const easyReplacement = (w: PlannedWorkout, reasons: ReasonCode[]) => buildWorkout({ id: newId(w.date, "W06"), date: w.date, week: w.week,
    templateId: level === "E" || level === "X" ? "W06" : "W04", variant: level === "E" || level === "X" ? "20" : "20", status: "active", reasons, pace, profile: plan.profile });

  // Missed workouts are never caught up (AD-14, A-T13/A-T33); unlinked actual runs still count as load (A-T11).
  if (workouts.some((w) => w.status === "missed" && w.date >= pekiAddDays(today, -7))) proposals.push({ action: "info", reason: "NO_CATCHUP", requiresConfirmation: false });
  const recentRuns = observedRuns(activities, pekiAddDays(today, -7), today, now).runs;
  const linked = new Set(workouts.map((w) => w.linkedActivityId).filter(Boolean));
  if (recentRuns.some((r) => !linked.has(r.id))) proposals.push({ action: "info", reason: "ACTUAL_NOT_LINKED", requiresConfirmation: false });

  // 1) Safety (TR-01/AD-08): stop → overlay only, no plan mutation; hold → drop demanding; reduced → easy only.
  if (safety.state === "stopEmergency" || safety.state === "stopMedical") {
    proposals.push({ action: "safety_overlay", reason: "SAFETY_STOP", requiresConfirmation: false });
    return { ...base, status: "overlayOnly", proposals };
  }
  if (safety.state === "hold") {
    proposals.push({ action: "safety_overlay", reason: "RECOVERY_HOLD", requiresConfirmation: false });
    for (const w of open.filter(isDemanding)) { replace.set(w.id, null); proposals.push({ action: "drop", reason: "RECOVERY_HOLD", workoutId: w.id, date: w.date, before: label(w), requiresConfirmation: true }); }
  } else if (safety.state === "reduced") {
    for (const w of open.filter(isDemanding)) {
      const r = easyReplacement(w, ["RECOVERY_REDUCE"]); replace.set(w.id, r);
      proposals.push({ action: "reduce", reason: "RECOVERY_REDUCE", workoutId: w.id, date: w.date, before: label(w), after: label(r), requiresConfirmation: true });
    }
  } else if (safety.state === "unknown") {
    if (open.some(isDemanding)) proposals.push({ action: "safety_overlay", reason: "READINESS_UNKNOWN", requiresConfirmation: false });
  }

  // 2) Calendar conflict with the race day (AD-11/12): a demanding run on or next to the race day is reduced.
  for (const w of open.filter(isDemanding)) {
    if (replace.has(w.id)) continue;
    const conflict = [-1, 0, 1].some((o) => extraHard(pekiAddDays(w.date, o)));
    if (conflict) {
      // Running Only (E-7/E-14): MATCH_RECOVERY_UNCONFIRMED stays in the catalogue for historical documents but is no
      // longer produced; the only remaining external hard day is the race.
      const r = easyReplacement(w, ["SAME_OR_ADJACENT_HARD_DAY"]); replace.set(w.id, r);
      proposals.push({ action: "reduce", reason: "SAME_OR_ADJACENT_HARD_DAY", workoutId: w.id, date: w.date, before: label(w), after: label(r), requiresConfirmation: true });
    }
  }

  // 3) Load signals: negative feedback, single-run spike (TR-10, reference strictly before the run), weekly envelope.
  const recentFeedback = workouts.filter((w) => w.feedback && w.date >= pekiAddDays(today, -7) && w.date <= today);
  const negative = recentFeedback.some(negativeFeedback);
  const spike = recentRuns.some((run) => {
    if (run.km === undefined) return false;
    const before = observedRuns(activities, pekiAddDays(run.day, -29), pekiAddDays(run.day, -1), now).runs.filter((r) => r.km !== undefined);
    const l30 = before.length ? Math.max(...before.map((r) => r.km!)) : undefined;
    return singleRunSpikeReview(run.km, l30) === true;
  });
  const weekly = plan.scientific.basis.weeklyMinutes;
  const w7 = observedRuns(activities, pekiAddDays(today, -7), today, now).runs.reduce((s, r) => s + r.minutes, 0);
  const overBudget = weekly !== undefined && w7 > weekly * H.weeklyEnvelopeReviewRatio.value;
  const loadSignal: ReasonCode | null = negative ? "RECOVERY_REDUCE" : spike ? "DISTANCE_SPIKE_REVIEW" : overBudget ? "WEEK_BUDGET_REVIEW" : null;
  if (loadSignal) {
    const next = open.filter((w) => isDemanding(w) && !replace.has(w.id)).sort((a, b) => a.date.localeCompare(b.date))[0];
    if (next) {
      const r = easyReplacement(next, [loadSignal]); replace.set(next.id, r);
      proposals.push({ action: "reduce", reason: loadSignal, workoutId: next.id, date: next.date, before: label(next), after: label(r), requiresConfirmation: true });
    } else proposals.push({ action: "info", reason: loadSignal, requiresConfirmation: false });
  }

  // 4) Controlled growth only with a normal, fresh check-in and no load signal (AD-15, C05). One axis at a time.
  const goal = goalKey(plan.profile.distanceKm);
  const canGrow = allowsDemanding(safety.state) && !safety.fatigueCaution && !loadSignal && replace.size === 0 && goal !== null && (level === "E" || level === "X");
  const phaseOf = (d: string) => plan.scientific!.phases.find((p) => d >= p.from && d <= p.to)?.phase ?? "base";
  if (canGrow) {
    const plannedHard = new Set(workouts.filter((w) => w.date >= pekiAddDays(today, -1) && w.status !== "missed" && isDemanding(w)).map((w) => w.date));
    const lastQuality = workouts.filter((w) => (w.scientific?.qualityWorkSeconds ?? 0) > 0 && w.status !== "missed" && w.date <= horizonEnd).map((w) => w.date).sort().pop();
    const qualityInHorizon = open.some((w) => (w.scientific?.qualityWorkSeconds ?? 0) > 0);
    const byTemplate = new Map<string, number>();
    for (const t of tolerated) byTemplate.set(t.templateId, (byTemplate.get(t.templateId) ?? 0) + 1);
    const progressTarget = open.find((w) => w.scientific && (byTemplate.get(w.scientific.templateId) ?? 0) >= H.progressAfterToleratedOccurrences.value);
    if (progressTarget) {
      // Next variant of the same template; WU/CD and recoveries unchanged; caps re-checked (A-T28).
      const t = template(progressTarget.scientific!.templateId);
      const idx = t.variants.findIndex((v) => v.key === progressTarget.scientific!.variant);
      const nextVariant = t.variants[idx + 1];
      if (nextVariant && qualityDoseAllowed(t, nextVariant.segments, level, tolerated.filter((x) => x.templateId === t.id).length, false)) {
        const r = buildWorkout({ id: newId(progressTarget.date, t.id), date: progressTarget.date, week: progressTarget.week, templateId: t.id, variant: nextVariant.key, status: "active", reasons: ["QUALITY_PROGRESSION_CANDIDATE", "CONFIRMATION_REQUIRED"], pace, profile: plan.profile });
        replace.set(progressTarget.id, r);
        proposals.push({ action: "progress_quality", reason: "QUALITY_PROGRESSION_CANDIDATE", workoutId: progressTarget.id, date: progressTarget.date, before: label(progressTarget), after: label(r), requiresConfirmation: true });
      }
    } else if (!qualityInHorizon && tolerated.length === 0) {
      // First controlled introduction (≤ 9 min) on a conflict-free open easy day ≥ 7 days after the last quality (A-T27).
      const phase = phaseOf(pekiAddDays(today, 1));
      if (phase === "base" || phase === "build" || phase === "specific") {
        const slot = open.filter((w) => w.kind === "easy" && hardDayConflict(profile, w.date, new Set([...plannedHard].filter((d) => d !== w.date))) === null &&
            ![-1, 0, 1].some((o) => extraHard(pekiAddDays(w.date, o))) && (!lastQuality || dayDiff(lastQuality, w.date) >= 7))
          .sort((a, b) => a.date.localeCompare(b.date))[0];
        const tid = phase === "base" ? "W22" : goal === "5k" ? "W15" : goal === "m" ? "W22" : "W13";
        if (slot) {
          const r = buildWorkout({ id: newId(slot.date, tid), date: slot.date, week: slot.week, templateId: tid, variant: template(tid).variants[template(tid).startIndex].key, status: "active", reasons: ["QUALITY_INTRO_ELIGIBLE", "CONFIRMATION_REQUIRED"], pace, profile: plan.profile });
          if (r.scientific!.qualityWorkSeconds <= H.qualityIntroWorkMinutes.value * 60) {
            replace.set(slot.id, r);
            proposals.push({ action: "intro_quality", reason: "QUALITY_INTRO_ELIGIBLE", workoutId: slot.id, date: slot.date, before: label(slot), after: label(r), requiresConfirmation: true });
          }
        }
      }
    }
    if (replace.size === 0) {
      // Long-run step +5 min after two tolerated long runs of the current duration, within all caps (S4 §5.4, C03/C08).
      const longs = workouts.filter((w) => w.kind === "long" && w.status === "completed" && w.date >= pekiAddDays(today, -27) && w.feedback && !negativeFeedback(w));
      const nextLong = open.find((w) => w.kind === "long" && w.scientific && w.scientific.templateId !== "W21");
      if (nextLong && longs.filter((w) => (w.scientific?.durationSeconds ?? 0) >= nextLong.scientific!.durationSeconds).length >= H.progressAfterToleratedOccurrences.value) {
        const basis = assessBasis({ profile, activities, today, now, tolerated });
        const caps = longRunCaps(goal!, level, basis, assessPace(profile, basis, today).easyBand);
        const target = nextLong.scientific!.durationSeconds + H.longRunStepMinutes.value * 60;
        const option = longVariants(level === "X" ? "X" : "E").map((v) => ({ id: v.id, key: v.key, s: v.seconds })).find((v) => v.s === target);
        if (option && caps.minutesCap !== undefined && target <= caps.minutesCap * 60) {
          const r = buildWorkout({ id: newId(nextLong.date, option.id), date: nextLong.date, week: nextLong.week, templateId: option.id, variant: option.key, status: "active", reasons: ["LONG_RUN_STEP_CANDIDATE", "CONFIRMATION_REQUIRED"], pace, profile: plan.profile });
          replace.set(nextLong.id, r);
          proposals.push({ action: "progress_long", reason: "LONG_RUN_STEP_CANDIDATE", workoutId: nextLong.id, date: nextLong.date, before: label(nextLong), after: label(r), requiresConfirmation: true });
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
      change: JSON.stringify({ revision: rev, engine: SCIENTIFIC_ENGINE_VERSION, scope: SCIENTIFIC_SCOPE_MARKER, before: [...replace.keys()].map((id) => workouts.find((w) => w.id === id)),
        after: [...replace.values()].filter(Boolean), readinessCheckIn: input.readiness ? { reportedAt: input.readiness.reportedAt } : null }) }],
  };
  const next: SavedPekiState = { ...state, plan: nextPlan, history: state.history ?? [] };
  const violation = validateScientificRevision(state, next, today, workouts.filter((w) => w.linkedActivityId).map((w) => w.id));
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
const label = (w: PlannedWorkout) => (w.scientific ? w.scientific.templateId + " " + w.scientific.variant : w.kind) + " · " + Math.round((w.scientific?.durationSeconds ?? (w.durationMinutes ?? 0) * 60) / 60) + " min";

/**
 * Undo of a confirmed revision (AD-19, A-T37/A-T38): restores the previous workouts only when the replacements are
 * still open, unlinked and in the future, and when the restored content passes the current safety gate again.
 */
export function previewRevisionUndo(input: { state: SavedPekiState; adjustmentId: string; activities: Activity[]; now: string; context: ScientificContext; requestId: string; readiness?: PekiReadiness }):
  { ok: true; next: SavedPekiState } | { ok: false; reason: "policy_unapproved" | "not_found" | "linked_or_reviewed" | "safety" | "invalid" } {
  if (!scientificPolicyStatus(input.context).active) return { ok: false, reason: "policy_unapproved" };
  const plan = input.state.plan;
  const today = pekiLocalDay(input.now)!;
  const entry = plan.adjustments.find((a) => a.id === input.adjustmentId && a.id.startsWith(REVISION_PREFIX));
  if (!entry) return { ok: false, reason: "not_found" };
  let change: { before: PlannedWorkout[]; after: PlannedWorkout[] };
  try { change = JSON.parse(entry.change); } catch { return { ok: false, reason: "invalid" }; }
  const current = new Map(workoutsOf(plan).map((w) => [w.id, w]));
  for (const w of change.after) {
    const now = current.get(w.id);
    if (!now || now.status !== "planned" || now.linkedActivityId || now.feedback || now.date <= today) return { ok: false, reason: "linked_or_reviewed" };
  }
  // The current check-in (if any) is used for the safety gate only; it is not written into the saved profile.
  const safety = evaluateSafety(input.readiness ? { ...plan.profile, readiness: input.readiness } : plan.profile, input.activities, today, input.now);
  if (change.before.some((w) => isDemanding(w)) && !allowsDemanding(safety.state)) return { ok: false, reason: "safety" };
  const afterIds = new Set(change.after.map((w) => w.id));
  const rev = plan.scientific!.revision + 1;
  const restored = change.before.filter((w) => w.date > today).map((w) => ({ ...w, id: "sci" + rev + "-" + w.date + "-undo" }));
  const nextPlan: PekiPlan = {
    ...plan, scientific: { ...plan.scientific!, revision: rev },
    weeks: plan.weeks.map((week) => ({ ...week, workouts: [...week.workouts.filter((w) => !afterIds.has(w.id)), ...restored.filter((w) => w.week === week.number)].sort((a, b) => a.date.localeCompare(b.date)) })),
    adjustments: [...plan.adjustments, { id: REVISION_PREFIX + input.requestId, createdAt: input.now, reason: "Undo of " + entry.id, change: JSON.stringify({ undo: entry.id, scope: SCIENTIFIC_SCOPE_MARKER, before: change.after, after: restored }) }],
  };
  const next = { ...input.state, plan: nextPlan };
  const violation = validateScientificRevision(input.state, next, today, workoutsOf(plan).filter((w) => w.linkedActivityId).map((w) => w.id));
  return violation ? { ok: false, reason: "invalid" } : { ok: true, next };
}
