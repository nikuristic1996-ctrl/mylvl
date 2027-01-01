import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan, PlannedWorkout, TrainingWeek } from "../pekiEngine.ts";
import type { SavedPekiState } from "../pekiState.ts";
import { P4_DECISIONS, P4_PACE_ENTRY, P4_REJECT_ENTRY, P4_RULES, PACKAGE4_ENTRY, bandFor, carryState, indexOf, package4StateValid, same, withPacing } from "./package4Core.ts";
import { performanceIdentity, storedPerformanceReferences } from "./dataQuality.ts";
import { pekiAddDays, pekiLocalDay, pekiMondayOf, selectPekiRuns } from "../pekiRunEligibility.ts";
import { H, SCIENTIFIC_ENGINE_VERSION, SCIENTIFIC_SCOPE_MARKER, scientificPolicyStatus, type GoalKey, type ReasonCode, type ScientificContext } from "./config.ts";
import { hardDayConflict } from "./calendar.ts";
import { template } from "./library.ts";
import { validateScientificDocument, type DocumentViolation } from "./planDocument.ts";
import { dayDiff, toleratedQuality, toleratedQualityUnits } from "./observation.ts";
import { consumedEvidence, frequencyEvidence, isGrowthUnit, isProtectedWeek, parseEvidence, stepReachesPlan, toleratedLongUnits } from "./evidence.ts";
import { generateScientificPlan, goalKey, longRunCaps } from "./planner.ts";
import { classifyProtectedDay, executedHardUnits, isProtectedDay, planReference, reductionPlan, type B2Context } from "./protection.ts";
import type { BaseLevel } from "./config.ts";
import type { Package4Reference, PlanScience } from "./types.ts";
import { P2_EXCEPTION_RATIO_DRAFT, P2_BASIS_ENTRY, P2_BEGINNER_ENTRY, P2_MODE_ENTRY, PACKAGE2_ENTRY, RACE_SPECIFIC_TEMPLATES, effectiveBasis, package2Consistency, storedBasis, type StoredBasis } from "./package2Core.ts";
import { SCIENTIFIC_TEMPLATES_VERSION_P2 } from "./config.ts";
import { carriedBefore, STAGE3_DRAFT, stableWeeksRequired } from "./stage3.ts";
import { DEVELOPMENT_DRAFT, DEVELOPMENT_VERSION, developmentLimits, MIN_LONG, openingLimits } from "./development.ts";
import { checkInRecord, withReadiness } from "./safety.ts";
import { P3_REJECT_ENTRY, P3_STEP_ENTRY, PACKAGE3_ENTRY, p3ReferenceWeekly, p3WeeksRequired, package3Limits, package3StateValid } from "./package3Core.ts";

/**
 * S5 AD-16–19 / S6 C11, §6: controlled plan updates (first upgrade to the scientific engine and later revisions).
 * Only open, unlinked, unadapted workouts from tomorrow on are replaced; today gets a safety overlay only. Every
 * completed/missed/linked/feedback/past/adapted workout, the identity (planId, createdAt), the profile, the history
 * and all earlier adjustments stay byte-identical; exactly one adjustment entry documents the change.
 *
 * The digest and the basis fingerprint below are deterministic change detectors for the preview contract
 * (TTL 30 min, stale on any relevant change, idempotent request id). They are NOT a security token: S6 §6.1
 * requires the server to recompute and validate; see docs/PEKI_SCIENTIFIC_IMPLEMENTATION_9_5D2.md (Paket D/E).
 */
export const UPGRADE_PREFIX = "peki-upgrade:";
export const REVISION_PREFIX = "peki-revision:";

const canonical = (value: unknown): string => JSON.stringify(value, (_key, item) =>
  item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
/** FNV-1a 64-bit (two lanes) over canonical JSON – a stable change detector, not a cryptographic hash. */
export function digestOf(value: unknown): string {
  const text = canonical(value);
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}
export const workoutsOf = (plan: PekiPlan) => (plan.weeks ?? []).flatMap((week) => week.workouts ?? []);

/** Workout ids changed by an earlier legacy adaptation (peki-adapt:<rule>:<action>:<workoutId>:<hash>). */
export function adaptedWorkoutIds(plan: PekiPlan): Set<string> {
  const ids = new Set<string>();
  for (const entry of plan.adjustments ?? []) {
    const parts = String(entry.id).split(":");
    if (parts[0] === "peki-adapt" && parts.length >= 5) ids.add(parts.slice(3, -1).join(":"));
  }
  return ids;
}
export const isProtectedWorkout = (w: PlannedWorkout, today: string, adapted: Set<string>) =>
  w.date <= today || w.status !== "planned" || w.feedback !== undefined || w.linkedActivityId !== undefined || adapted.has(w.id);

/** Data basis fingerprint (AD-18): trusted runs, all recorded activities, readiness and the local day. */
export function basisFingerprint(activities: Activity[], plan: PekiPlan, today: string, readiness?: unknown): string {
  const runs = selectPekiRuns(activities, { from: pekiAddDays(today, -60), to: today }).used
    .map(({ activity, day }) => [activity.id, day, activity.duration, activity.distance ?? null]);
  const other = activities.filter((a) => String(a.type).toLowerCase() !== "running" && Number.isFinite(Date.parse(a.date)))
    .map((a) => [a.id, a.date, a.duration]).sort();
  return digestOf({ runs, other, readiness: readiness ?? plan.profile.readiness ?? null, today });
}

export type DiffWeek = { number: number; startsOn: string; before: string[]; after: string[]; beforeMinutes: number; afterMinutes: number };
export type RevisionPreview =
  | { ok: false; reason: "policy_unapproved" | "current_version" | "event_passed" | "no_open_future_workouts" | "not_scientific" | "blocked" | "needs_input" | "no_change"; reasons: ReasonCode[] }
  | {
    ok: true; kind: "upgrade" | "revision"; requestId: string; fromVersion: string; toVersion: string;
    next: SavedPekiState; expectedDigest: string; nextDigest: string; basisFingerprint: string;
    createdAt: string; expiresAt: string; today: string;
    kept: { total: number; past: number; completed: number; missed: number; linked: number; withFeedback: number; adapted: number };
    replaced: number; added: number; weeks: DiffWeek[]; reasons: ReasonCode[];
    undoBecomesUnavailable: boolean;
  };

const labelOf = (w: PlannedWorkout) => w.scientific ? w.scientific.templateId + (w.scientific.variant ? " " + w.scientific.variant : "") : w.kind;
const minutesOf = (w: PlannedWorkout) => w.kind === "race" ? 0 : w.scientific ? w.scientific.durationSeconds / 60 : w.durationMinutes ?? 0;

function keptStats(workouts: PlannedWorkout[], today: string, adapted: Set<string>) {
  return {
    total: workouts.length, past: workouts.filter((w) => w.date <= today).length,
    completed: workouts.filter((w) => w.status === "completed").length, missed: workouts.filter((w) => w.status === "missed").length,
    linked: workouts.filter((w) => w.linkedActivityId).length, withFeedback: workouts.filter((w) => w.feedback).length,
    adapted: workouts.filter((w) => adapted.has(w.id)).length,
  };
}

/** Merge kept workouts with new ones into Monday-based weeks; existing week objects keep their numbers. */
/**
 * Merges kept and fresh workouts into Monday–Sunday weeks by each workout's actual date. Stored 1.x plans can bucket
 * weeks Sunday–Saturday or by arbitrary dates (AGENTS.md "PEKI calendar compatibility"); the merged plan always uses
 * Monday buckets so every workout lies inside its week. Workout objects (ids, dates, status, feedback, links) are
 * kept exactly; only the week containers are rebuilt.
 */
function mergeWeeks(old: PekiPlan, kept: PlannedWorkout[], fresh: PekiPlan): TrainingWeek[] {
  const byMonday = new Map<string, TrainingWeek>();
  let next = Math.max(0, ...old.weeks.map((w) => w.number)) + 1;
  for (const week of old.weeks) {
    const monday = pekiMondayOf(week.startsOn);
    if (!byMonday.has(monday)) byMonday.set(monday, { ...week, startsOn: monday, workouts: [] });
  }
  for (const week of fresh.weeks) {
    const monday = pekiMondayOf(week.startsOn);
    const existing = byMonday.get(monday);
    if (existing) byMonday.set(monday, { ...existing, phase: week.phase, objective: week.objective, scientific: week.scientific });
    else byMonday.set(monday, { ...week, startsOn: monday, number: next++, workouts: [] });
  }
  const weekNumber = new Map([...byMonday.entries()].map(([monday, week]) => [monday, week.number]));
  const all = [...kept, ...workoutsOf(fresh).map((w) => ({ ...w, week: weekNumber.get(pekiMondayOf(w.date)) ?? w.week }))];
  const keptIds = new Set(kept.map((w) => w.id));
  for (const w of all) {
    const monday = pekiMondayOf(w.date);
    let week = byMonday.get(monday);
    if (!week) {
      // A kept workout in a calendar week no stored bucket starts in (legacy Sunday/arbitrary buckets): a new Monday
      // week container with the metadata of the week it was stored in.
      const original = old.weeks.find((wk) => wk.workouts.some((x) => x.id === w.id)) ?? old.weeks[0];
      week = { ...original, number: next++, startsOn: monday, workouts: [] };
      byMonday.set(monday, week);
    }
    week.workouts.push(w);
  }
  return [...byMonday.values()].map((week) => ({
    ...week,
    // Kept workouts keep their exact objects and order position by date; new ones are sorted in.
    workouts: week.workouts.sort((a, b) => a.date.localeCompare(b.date) || (keptIds.has(a.id) === keptIds.has(b.id) ? a.id.localeCompare(b.id) : keptIds.has(a.id) ? -1 : 1)),
  })).sort((a, b) => a.startsOn.localeCompare(b.startsOn));
}

function diffWeeks(before: PekiPlan, after: PekiPlan, today: string): DiffWeek[] {
  const out: DiffWeek[] = [];
  for (const week of after.weeks) {
    const monday = pekiMondayOf(week.startsOn);
    // Compared by each workout's calendar week, so legacy Sunday/arbitrary buckets line up with the Monday weeks.
    const old = workoutsOf(before).filter((w) => pekiMondayOf(w.date) === monday);
    const b = old.filter((w) => w.date > today), a = week.workouts.filter((w) => w.date > today);
    if (!a.length && !b.length) continue;
    const bl = b.map(labelOf), al = a.map(labelOf);
    if (canonical(bl) === canonical(al) && canonical(b) === canonical(a)) continue;
    out.push({ number: week.number, startsOn: week.startsOn, before: bl, after: al,
      beforeMinutes: Math.round(b.reduce((s, w) => s + minutesOf(w), 0)), afterMinutes: Math.round(a.reduce((s, w) => s + minutesOf(w), 0)) });
  }
  return out;
}

export type UpgradeInput = {
  state: SavedPekiState; activities: Activity[]; now: string; context: ScientificContext; requestId: string; readiness?: PekiPlan["profile"]["readiness"];
  /**
   * Phase 9.5d.6a (Codex P2): a server-generated UUID for a legacy plan saved before planId existed (identity = createdAt).
   * Used only when the plan has no planId; an existing planId is never replaced. The server stores it in the preview,
   * so confirming (and replaying) the same request commits the same id.
   */
  assignPlanId?: string;
};
const UUID_V = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The only identity change a scientific revision accepts: the first upgrade of a legacy plan without planId receives a
 * new UUID, createdAt stays identical (the database identity guard allows exactly this through the commit token).
 */
export function isPlanIdAssignment(a: Pick<PekiPlan, "planId" | "createdAt" | "engineVersion"> & { scientific?: unknown }, b: Pick<PekiPlan, "planId" | "createdAt" | "engineVersion"> & { scientific?: unknown }): boolean {
  return a.planId === undefined && !a.scientific && !/^2\./.test(a.engineVersion) && typeof b.planId === "string" && UUID_V.test(b.planId) &&
    a.createdAt === b.createdAt && /^2\./.test(b.engineVersion);
}

/** First update of a legacy plan to the scientific engine: explicit preview, nothing is saved here (AD-17). */
export function previewScientificUpgrade(input: UpgradeInput): RevisionPreview {
  const { state, activities, now, context, requestId } = input;
  if (!scientificPolicyStatus(context).active) return { ok: false, reason: "policy_unapproved", reasons: ["POLICY_NOT_APPROVED"] };
  const plan = state.plan;
  const today = pekiLocalDay(now)!;
  if (plan.scientific || /^2\./.test(plan.engineVersion)) return { ok: false, reason: "current_version", reasons: [] };
  if (plan.profile.eventDate <= today) return { ok: false, reason: "event_passed", reasons: ["EVENT_PASSED"] };
  const adapted = adaptedWorkoutIds(plan);
  const workouts = workoutsOf(plan);
  const kept = workouts.filter((w) => isProtectedWorkout(w, today, adapted));
  const open = workouts.filter((w) => !isProtectedWorkout(w, today, adapted));
  if (!open.length) return { ok: false, reason: "no_open_future_workouts", reasons: [] };
  // The profile stays unchanged (identity contract); a fresh check-in is passed separately and documented.
  const profile = withReadiness(plan.profile, input.readiness);
  const planId = plan.planId ?? (input.assignPlanId && UUID_V.test(input.assignPlanId) ? input.assignPlanId : undefined);
  // Kept demanding days (B-3) are known to the planner, so it places new hard units around them (see the filter below).
  const priorHardDays = [...kept.filter((w) => w.date > today && w.kind !== "easy").map((w) => w.date), ...executedHardUnits(plan, activities, today).map((e) => e.day)];
  const result = generateScientificPlan({
    profile, activities, now, context, tolerated: toleratedQuality(plan, today, activities),
    planId, createdAt: plan.createdAt, firstDay: pekiAddDays(today, 1), idPrefix: "sci1", priorHardDays,
  });
  if (result.status === "blocked") return { ok: false, reason: "blocked", reasons: result.reasons };
  if (result.status === "needsInput") return { ok: false, reason: "needs_input", reasons: result.reasons };
  if (result.status === "policyUnapproved") return { ok: false, reason: "policy_unapproved", reasons: result.reasons };
  const fresh = result.plan;
  // New workouts never share a date with a kept future workout, and a new demanding run never sits next to a kept one.
  const keptFuture = kept.filter((w) => w.date > today);
  // B-3: also the days of demanding units actually completed in the last 7 days (moved units on their real day).
  const keptHard = new Set([...keptFuture.filter((w) => w.kind !== "easy").map((w) => w.date), ...executedHardUnits(plan, activities, today).map((e) => e.day)]);
  const usedIds = new Set([...workouts.map((w) => w.id), ...(state.history ?? []).flatMap((h) => workoutsOf(h).map((w) => w.id))]);
  for (const week of fresh.weeks) {
    week.workouts = week.workouts.filter((w) => !keptFuture.some((k) => k.date === w.date) &&
      !(w.scientific && (w.scientific.load === "demanding" || w.scientific.load === "high") && w.kind !== "race" && hardDayConflict(plan.profile, w.date, keptHard) === "planned") &&
      !usedIds.has(w.id));
  }
  const weeks = mergeWeeks(plan, kept, fresh);
  const nextPlan: PekiPlan = {
    ...plan, ...(planId ? { planId } : {}), engineVersion: SCIENTIFIC_ENGINE_VERSION, weeks, warnings: fresh.warnings,
    scientific: { ...fresh.scientific!, revision: 1 },
    adjustments: [...plan.adjustments, {
      id: UPGRADE_PREFIX + requestId, createdAt: now,
      reason: "Confirmed update from engine " + plan.engineVersion + " to the scientific engine " + SCIENTIFIC_ENGINE_VERSION + ".",
      change: canonical({ from: plan.engineVersion, to: SCIENTIFIC_ENGINE_VERSION, scope: SCIENTIFIC_SCOPE_MARKER, replaced: open.map((w) => w.id), readinessCheckIn: checkInRecord(input.readiness) }),
    }],
  };
  // D20 (9.5d.8b.2a): a legacy goal pace (derived from the goal time) is not carried into the 2.x plan; only a race pace
  // from a performance reference computed by the scientific engine is kept.
  if (fresh.racePaceSecondsPerKm !== undefined) nextPlan.racePaceSecondsPerKm = fresh.racePaceSecondsPerKm;
  else delete nextPlan.racePaceSecondsPerKm;
  const next: SavedPekiState = { ...state, plan: nextPlan, history: state.history ?? [] };
  const added = workoutsOf(nextPlan).filter((w) => !kept.some((k) => k.id === w.id)).length;
  return {
    ok: true, kind: "upgrade", requestId, fromVersion: plan.engineVersion, toVersion: SCIENTIFIC_ENGINE_VERSION, next,
    expectedDigest: digestOf(state), nextDigest: digestOf(next), basisFingerprint: basisFingerprint(activities, plan, today, input.readiness),
    createdAt: now, expiresAt: new Date(Date.parse(now) + H.previewTtlMinutes.value * 60_000).toISOString(), today,
    kept: keptStats(kept, today, adapted), replaced: open.length, added, weeks: diffWeeks(plan, nextPlan, today),
    reasons: [...new Set([...fresh.scientific!.reasonCodes, "CONFIRMATION_REQUIRED" as const])],
    undoBecomesUnavailable: adapted.size > 0,
  };
}

/** AD-18: a preview is stale after the TTL, after any state change, a new data basis or a new local day. */
export function previewStaleReason(preview: Extract<RevisionPreview, { ok: true }>, current: { state: SavedPekiState; activities: Activity[]; now: string; readiness?: unknown }): ReasonCode | null {
  const today = pekiLocalDay(current.now);
  if (Date.parse(current.now) > Date.parse(preview.expiresAt) || today !== preview.today) return "STALE_PREVIEW";
  if (digestOf(current.state) !== preview.expectedDigest) return "STALE_PREVIEW";
  if (basisFingerprint(current.activities, current.state.plan, today!, current.readiness) !== preview.basisFingerprint) return "STALE_PREVIEW";
  return null;
}

export type RevisionViolation =
  | "identity_changed" | "profile_changed" | "history_changed" | "adjustments_changed" | "protected_workout_changed" | "linked_workout_changed"
  | "duplicate_workout_id" | "new_workout_not_open" | "workout_after_event" | "engine_version_invalid" | "plan_field_changed"
  | "hard_day_conflict" | "quality_frequency" | "dose_cap" | "long_run_cap" | "invalid_number" | "unknown_template"
  // B-2 (cp-b2-1): metadata of a 2.x plan are immutable in revisions/undos; protected days only via K0–K5; upgrades carry no growth marker.
  | "plan_metadata_changed" | "growth_in_protected_period" | "protected_change_not_comparable" | "upgrade_growth_marker"
  // B-4: a progression names its unconsumed, tolerated evidence; the same evidence is never used twice.
  | "evidence_missing" | "evidence_invalid" | "evidence_consumed"
  // Package 2B: confirmed Package 2 re-plans (basis review, beginner step, plan mode) – see validatePackage2Revision.
  | "p2_entry_invalid" | "p2_past_changed" | "p2_metadata_changed" | "p2_basis_mismatch" | "p2_growth_blocked" | "p2_consistency"
  | "p2_mode_invalid" | "p2_protected_week_growth" | "p2_fine_variant_unapproved"
  // Package 3: confirmed progression steps and rejections – see validatePackage3Revision.
  | "p3_entry_invalid" | "p3_past_changed" | "p3_metadata_changed" | "p3_basis_changed" | "p3_state_invalid" | "p3_step_not_in_plan" | "p3_growth_blocked" | "p3_frequency_evidence"
  | "p3_more_than_one_axis" | "p3_dose_over_limit" | "p3_consistency" | "p3_protected_week_growth" | "p3_fine_variant_unapproved"
  // Package 4: confirmed pace steps, race-specific quality and rejections – see validatePackage4Revision.
  | "p4_entry_invalid" | "p4_past_changed" | "p4_metadata_changed" | "p4_state_invalid" | "p4_dose_changed" | "p4_pace_invalid"
  // Stage 4: confirmed weekly review of a development plan – see validateDevelopmentRevision.
  | "dev_entry_invalid" | "dev_past_changed" | "dev_metadata_changed" | "dev_locked" | "dev_path_invalid" | "dev_growth_blocked" | "dev_dose_over_limit"
  | "p4_growth_blocked" | "p4_transition_invalid" | "p4_consistency" | "p4_protected_week_growth" | DocumentViolation;

/**
 * Client/server-shared validation of a complete next state. The server core (server.ts) runs it before every stored
 * preview; the database repeats the structural part (peki_scientific_document_errors) and freezes 2.x plans outside the
 * commit. It adds the scientific invariants SQL cannot recompute: hard-day spacing, ≤ 1 quality per rolling 7 days,
 * dose and long-run caps. `linkedIds` are the workout ids of the server link table.
 */
export function validateScientificRevision(previous: SavedPekiState, next: SavedPekiState, today: string, linkedIds: Iterable<string> = [], ctx?: B2Context): RevisionViolation | null {
  // 9.5d.5: strict structure first (dates, numbers, ids, kinds, status, links, template segments) – never skipped.
  const structural = validateScientificDocument(next, today);
  if (structural) return structural;
  const a = previous.plan, b = next.plan;
  const assigned = isPlanIdAssignment(a, b);
  if (!assigned && ((a.planId ?? null) !== (b.planId ?? null) || a.createdAt !== b.createdAt)) return "identity_changed";
  if (canonical(a.profile) !== canonical(b.profile)) return "profile_changed";
  if (canonical(previous.history ?? []) !== canonical(next.history ?? [])) return "history_changed";
  const oldAdj = a.adjustments ?? [], newAdj = b.adjustments ?? [];
  const last = newAdj[newAdj.length - 1];
  const isUpgrade = !a.scientific && !/^2\./.test(a.engineVersion);
  if (newAdj.length !== oldAdj.length + 1 || canonical(newAdj.slice(0, oldAdj.length)) !== canonical(oldAdj) ||
      !last || !String(last.id).startsWith(isUpgrade ? UPGRADE_PREFIX : REVISION_PREFIX)) return "adjustments_changed";
  if (!/^2\./.test(b.engineVersion) || !b.scientific) return "engine_version_invalid";
  const { weeks: _wa, adjustments: _aa, engineVersion: _ea, scientific: _sa, warnings: _xa, racePaceSecondsPerKm: _ra, ...restA } = a;
  const { weeks: _wb, adjustments: _ab, engineVersion: _eb, scientific: _sb, warnings: _xb, racePaceSecondsPerKm: _rb, ...restB } = b;
  if (assigned) delete (restB as { planId?: string }).planId;
  if (canonical(restA) !== canonical(restB)) return "plan_field_changed";
  const adapted = adaptedWorkoutIds(a);
  const before = new Map(workoutsOf(a).map((w) => [w.id, w]));
  const after = workoutsOf(b);
  const afterById = new Map(after.map((w) => [w.id, w]));
  if (afterById.size !== after.length) return "duplicate_workout_id";
  for (const w of before.values()) {
    if (isProtectedWorkout(w, today, adapted) && canonical(afterById.get(w.id)) !== canonical(w)) return "protected_workout_changed";
  }
  for (const id of linkedIds) {
    const old = before.get(id);
    if (old && canonical(afterById.get(id)) !== canonical(old)) return "linked_workout_changed";
  }
  const historyIds = new Set((next.history ?? []).flatMap((h) => workoutsOf(h).map((w) => w.id)));
  const linked = new Set(linkedIds);
  for (const w of after) {
    if (before.has(w.id) && canonical(before.get(w.id)) === canonical(w)) continue;
    if (before.has(w.id)) return "protected_workout_changed";
    if (w.date <= today || w.status !== "planned" || w.feedback !== undefined || w.linkedActivityId !== undefined || historyIds.has(w.id) || linked.has(w.id)) return "new_workout_not_open";
    if (w.date > b.profile.eventDate) return "workout_after_event";
  }
  // Package 4: every performance-based pace range is exactly what the stored state gives for this unit and day.
  for (const w of after) {
    if (before.has(w.id) || w.scientific?.paceBand?.source !== "performance_reference") continue;
    if (!same(w.scientific.paceBand, bandFor(b.scientific.package4?.pacing, w.scientific.templateId, w.date))) return "p4_pace_invalid";
  }
  if (!isUpgrade && String(last.id).startsWith(DEVELOPMENT_ENTRY_PREFIX)) {
    const added = after.filter((w) => !before.has(w.id)), found = validateDevelopmentRevision(previous, next, today, last, added, ctx);
    return found ?? validateExecutedSpacing(added, ctx?.executedHard ?? executedHardUnits(a, [], today)) ?? validatePlanInvariants(b, today);
  }
  if (!same(a.scientific?.development ?? null, b.scientific.development ?? null)) return "dev_metadata_changed";
  if (!isUpgrade && String(last.id).startsWith(PACKAGE4_ENTRY)) {
    const p4 = validatePackage4Revision(previous, next, today, last, after.filter((w) => !before.has(w.id)), ctx);
    if (p4) return p4;
    const from = pekiAddDays(pekiMondayOf(today), 7);
    return validatePlanInvariants({ ...b, weeks: b.weeks.map((w) => ({ ...w, workouts: w.workouts.filter((x) => x.date >= from) })) }, today);
  }
  // Other entries carry the Package 4 state unchanged; a Package 2/3 re-plan may only adapt it to its level and easy pace.
  {
    const s4 = a.scientific?.package4;
    const replanned = String(last.id).startsWith(PACKAGE2_ENTRY) || String(last.id).startsWith(P3_STEP_ENTRY);
    const expected = s4 && replanned ? carryState(s4, b.scientific.basis.level, b.scientific.pace.easyBand) : s4;
    if (!same(expected ?? null, b.scientific.package4 ?? null)) return "p4_state_invalid";
  }
  // Package 3: a confirmed progression step (re-plan) or a rejection (append-only entry) has its own rule set.
  if (!isUpgrade && String(last.id).startsWith(PACKAGE3_ENTRY)) {
    const p3 = validatePackage3Revision(previous, next, today, last, after.filter((w) => !before.has(w.id)), ctx);
    if (p3) return p3;
    if (String(last.id).startsWith(P3_REJECT_ENTRY)) return null;
    const from = pekiAddDays(pekiMondayOf(today), 7);
    return validatePlanInvariants({ ...b, weeks: b.weeks.map((w) => ({ ...w, workouts: w.workouts.filter((x) => x.date >= from) })) }, today);
  }
  // A Package 3 state changes only through Package 3 entries or the re-plan of a Package 2 entry (fitted, never raised).
  if (!isUpgrade && canonical(a.scientific?.package3 ?? null) !== canonical(b.scientific?.package3 ?? null) && !String(last.id).startsWith(PACKAGE2_ENTRY)) return "p3_state_invalid";
  // Package 2B: a confirmed Package 2 re-plan has its own rule set (it changes the effective basis and the future weeks).
  if (!isUpgrade && String(last.id).startsWith(PACKAGE2_ENTRY)) {
    const p2 = validatePackage2Revision(previous, next, today, last, after.filter((w) => !before.has(w.id)), ctx);
    if (p2) return p2;
    // The kept current week was planned under the previous basis (no retroactive change): the invariants of the new
    // basis apply to the re-planned weeks from effectiveFrom (the generic protection above keeps the rest unchanged).
    const from = pekiAddDays(pekiMondayOf(today), 7);
    return validatePlanInvariants({ ...b, weeks: b.weeks.map((w) => ({ ...w, workouts: w.workouts.filter((x) => x.date >= from) })) }, today);
  }
  // V-7 / UP-d (B-2): an upgrade is a confirmed re-plan, never an adaptive step; no new unit may carry a growth marker.
  if (isUpgrade) {
    for (const w of after) {
      if (before.has(w.id)) continue;
      const codes = w.scientific?.reasonCodes ?? [];
      if (codes.includes("LONG_RUN_STEP_CANDIDATE") || codes.includes("QUALITY_PROGRESSION_CANDIDATE")) return "upgrade_growth_marker";
    }
  } else {
    const protectedViolation = validateProtection(previous, next, today, last, ctx);
    if (protectedViolation) return protectedViolation;
    const evidenceViolation = validateEvidence(previous, after.filter((w) => !before.has(w.id)), today, last);
    if (evidenceViolation) return evidenceViolation;
    const spacingViolation = validateExecutedSpacing(after.filter((w) => !before.has(w.id)), ctx?.executedHard ?? executedHardUnits(a, [], today));
    if (spacingViolation) return spacingViolation;
  }
  return validatePlanInvariants(b, today);
}

/**
 * Package 2B: validation of a confirmed Package 2 re-plan ("peki-revision:p2-basis:|p2-beginner:|p2-mode:"). The generic
 * checks above (identity, profile, history, append-only entries, plan fields, protected/linked units unchanged, new units
 * open and before the event) already ran. In addition:
 * - effectiveFrom is the Monday after `today`; every week container and every unit before it is byte-identical, and no
 *   unit before it was added or removed (past and current week unchanged);
 * - the immutable scientific metadata are unchanged and the revision counter grows by exactly 1;
 * - the stored long-term basis, the evidenced load and the effective plan basis agree with the entry (basisBefore =
 *   stored basis of the previous plan, basisAfter = stored basis of the new plan, plan basis = effective basis, i.e.
 *   never above the evidenced load);
 * - each entry kind changes only its own axis (basis: basis/dose; beginner: dose only; mode: mode only);
 * - no growth (higher effective basis, beginner step) under a B-2 load signal or a safety state other than normal;
 * - no new unit carries a growth marker; evidence records are unconsumed, completed and tolerated (B-4);
 * - the future weeks fit the stored basis (package2Consistency); a build-up plan has no W18–W21; fine W07 variants only
 *   for a confirmed fine dose; protected weeks (deload/taper/race) do not grow through a beginner step or a mode change,
 *   and a protected first re-planned week never grows (reduction only);
 * - demanding units keep the executed hard-day and quality spacing (B-3).
 */
function validatePackage2Revision(previous: SavedPekiState, next: SavedPekiState, today: string, last: { id: string; change: string }, added: PlannedWorkout[], ctx?: B2Context): RevisionViolation | null {
  const a = previous.plan, b = next.plan;
  if (!a.scientific || !b.scientific) return "p2_entry_invalid";
  const id = String(last.id);
  const kind = id.startsWith(P2_BASIS_ENTRY) ? "basis" : id.startsWith(P2_BEGINNER_ENTRY) ? "beginner" : id.startsWith(P2_MODE_ENTRY) ? "mode" : null;
  if (!kind) return "p2_entry_invalid";
  let change: { effectiveFrom?: unknown; basisBefore?: unknown; basisAfter?: unknown; modeBefore?: unknown; modeAfter?: unknown; evidence?: unknown; before?: unknown; after?: unknown; rebuild?: unknown };
  try { change = JSON.parse(last.change); } catch { return "p2_entry_invalid"; }
  const effectiveFrom = pekiAddDays(pekiMondayOf(today), 7);
  if (change.effectiveFrom !== effectiveFrom || canonical(change.before) !== "[]" || canonical(change.after) !== "[]") return "p2_entry_invalid";
  // Past and current week unchanged.
  const keptA = a.weeks.filter((w) => w.startsOn < effectiveFrom), keptB = b.weeks.filter((w) => w.startsOn < effectiveFrom);
  if (canonical(keptA) !== canonical(keptB)) return "p2_past_changed";
  const early = (p: PekiPlan) => canonical(workoutsOf(p).filter((w) => w.date < effectiveFrom).sort((x, y) => x.id < y.id ? -1 : 1));
  if (early(a) !== early(b)) return "p2_past_changed";
  if (b.weeks.some((w) => w.startsOn >= effectiveFrom && pekiMondayOf(w.startsOn) !== w.startsOn)) return "p2_past_changed";
  // Immutable metadata.
  const sa = a.scientific, sb = b.scientific;
  const fixed = (s: PlanScience) => canonical({ e: s.engineVersion, c: s.configVersion, t: s.templatesVersion, r: s.rpeScale, p: s.policy, g: s.goal, d: s.today, a: s.approval });
  if (fixed(sa) !== fixed(sb) || sb.revision !== sa.revision + 1) return "p2_metadata_changed";
  // Basis bookkeeping.
  const before = storedBasis(a), afterStored = storedBasis(b);
  if (canonical(change.basisBefore) !== canonical(before) || canonical(change.basisAfter) !== canonical(afterStored)) return "p2_basis_mismatch";
  const eff = effectiveBasis(afterStored);
  if (sb.basis.level !== eff.level || sb.basis.weeklyMinutes !== eff.weeklyMinutes || sb.basis.d30Minutes !== eff.d30Minutes || sb.basis.l30Km !== eff.l30Km) return "p2_basis_mismatch";
  if (!sb.package2) return "p2_basis_mismatch";
  const modeA = sa.package2?.mode ?? "race_plan", modeB = sb.package2.mode;
  if (change.modeBefore !== modeA || change.modeAfter !== modeB) return "p2_mode_invalid";
  const doseA = canonical(sa.package2?.beginnerDose ?? null), doseB = canonical(sb.package2.beginnerDose ?? null);
  if (kind !== "basis" && canonical(before) !== canonical(afterStored)) return "p2_basis_mismatch";
  if (kind !== "mode" && modeA !== modeB) return "p2_mode_invalid";
  if (kind === "mode" && (modeA === modeB || doseA !== doseB)) return "p2_mode_invalid";
  if (kind === "beginner" && (doseA === doseB || !sb.package2.beginnerDose || eff.level !== "I")) return "p2_entry_invalid";
  if (sb.package2.beginnerDose && eff.level !== "I") return "p2_basis_mismatch";
  // No growth under a load signal (B-2) or a non-normal safety state.
  const effA = effectiveBasis(before);
  const grows = kind === "beginner" || (eff.weeklyMinutes ?? 0) > (effA.weeklyMinutes ?? 0) || (eff.d30Minutes ?? 0) > (effA.d30Minutes ?? 0)
    || (eff.level === "E" && effA.level !== "E" && effA.level !== "X");
  if (grows && ctx && (ctx.loadSignal || ctx.safety.state !== "normal")) return "p2_growth_blocked";
  if (change.rebuild !== undefined && ctx && !ctx.stage3?.rebuild) return "p2_growth_blocked";
  for (const w of added) {
    const codes = w.scientific?.reasonCodes ?? [];
    if (codes.includes("LONG_RUN_STEP_CANDIDATE") || codes.includes("QUALITY_PROGRESSION_CANDIDATE")) return "p2_growth_blocked";
    if (w.scientific?.templateVersion === SCIENTIFIC_TEMPLATES_VERSION_P2 && !sb.package2.beginnerDose?.fine && !sb.package3?.fineLong) return "p2_fine_variant_unapproved";
    if (modeB === "build_up" && RACE_SPECIFIC_TEMPLATES.includes(w.scientific?.templateId ?? "")) return "p2_mode_invalid";
  }
  if (modeB === "build_up" && workoutsOf(b).some((w) => w.date >= effectiveFrom && RACE_SPECIFIC_TEMPLATES.includes(w.scientific?.templateId ?? ""))) return "p2_mode_invalid";
  // B-4: evidence records name unconsumed, completed and tolerated units of this plan.
  if (change.evidence !== undefined) {
    const e = change.evidence as { kind?: unknown; units?: unknown };
    if (!(e.kind === "long" || e.kind === "beginner") || !Array.isArray(e.units) || !e.units.length || !e.units.every((u) => typeof u === "string")
      || new Set(e.units).size !== e.units.length || (kind === "beginner") !== (e.kind === "beginner")) return "evidence_invalid";
    const consumed = consumedEvidence(a);
    const byId = new Map(workoutsOf(a).map((w) => [w.id, w]));
    for (const u of e.units as string[]) {
      const w = byId.get(u);
      if (!w || w.status !== "completed" || !w.feedback || w.date > today) return "evidence_invalid";
      if (consumed.has(u)) return "evidence_consumed";
    }
  } else if (kind === "beginner") return "evidence_missing";
  // Future weeks fit the stored basis; protected weeks do not grow.
  const dose = sb.package2.beginnerDose;
  if (package2Consistency(b, effectiveFrom, dose?.exception ? { exceptionRatio: P2_EXCEPTION_RATIO_DRAFT } : {}).length) return "p2_consistency";
  const minutesOf = (p: PekiPlan, monday: string) => workoutsOf(p).filter((w) => w.kind !== "race" && pekiMondayOf(w.date) === monday).reduce((s, w) => s + (w.scientific?.durationSeconds ?? 0), 0);
  for (const week of a.weeks) {
    const monday = pekiMondayOf(week.startsOn);
    if (monday < effectiveFrom) continue;
    // A protected week (deload, taper, race) never grows through a beginner step or a mode change; a basis review may
    // re-derive later weeks from the confirmed basis, but the first re-planned week does not grow if it is protected.
    const protectedWeek = week.phase === "taper" || week.phase === "race" || Boolean(week.scientific?.reasonCodes?.includes("TAPER_PROTECT")) || Boolean(week.scientific?.deload);
    const isProtected = protectedWeek && (kind !== "basis" || monday === effectiveFrom);
    if (isProtected && minutesOf(b, monday) > minutesOf(a, monday)) return "p2_protected_week_growth";
  }
  return validateExecutedSpacing(added, ctx?.executedHard ?? executedHardUnits(a, [], today));
}

const DEVELOPMENT_ENTRY_PREFIX = "peki-revision:dev-";
/** Week path of a development state inside its own rules (config caps, growth per week and block, taper). */
function developmentPathOk(plan: PekiPlan, from: string): boolean {
  const s = plan.scientific?.development, goal = goalKey(plan.profile.distanceKm);
  if (!s || !goal || s.version !== DEVELOPMENT_VERSION || !Array.isArray(s.weeks) || !s.weeks.length) return false;
  const D = DEVELOPMENT_DRAFT, weeks = s.weeks.filter((w) => w.monday >= pekiMondayOf(from));
  let week = s.anchor.week, long = s.anchor.long, last = false;
  for (const w of weeks) {
    const [absolute] = H.longRunAbsoluteCaps.value[goal][w.cap];
    if (![w.minutes, w.long, w.runs].every((n) => Number.isFinite(n) && n >= 0) || w.long > absolute + 1e-6 || w.runs > 6) return false;
    if (w.kind === "load") {
      if (last) return false;
      const rebuild = w.step === "rebuild" && s.anchor.rebuild, R = s.anchor.rebuild?.healthy ? D.rebuild.healthy : D.rebuild.careful;
      const limit = w.novice !== undefined ? Infinity : rebuild ? Math.min(week * R.ratio, week + R.maxStep) : Math.max(week * D.week.returnRatio, week <= D.week.smallBelow ? week + D.week.smallStep : 0);
      if (w.minutes > limit + 1.5 && !(week === 0 || w.monday === weeks[0].monday && s.anchor.novice !== undefined)) return false;
      if (long > 0 && w.long > Math.max(long * (rebuild || s.anchor.mode === "rebuild" ? R.longRatio : D.long.ratio) + D.long.tolerance, 25) + 1e-6) return false;
      week = Math.max(w.minutes, w.novice === undefined ? 0 : week); long = w.long || long;
    } else if (w.minutes > week + 1.5 || w.long > long + 1e-6) return false;
    if (w.kind === "taper") last = true;
  }
  return true;
}
/**
 * Stage 4: a weekly review plans the days from tomorrow on again. Everything up to today, the identity and the fixed
 * metadata stay; the stored path keeps its own limits; no unit is longer than its week allows; and nothing grows above what
 * was really run (the server context carries the longest run of 30 days and the best of the last four weeks).
 */
function validateDevelopmentRevision(previous: SavedPekiState, next: SavedPekiState, today: string, last: { change: string }, added: PlannedWorkout[], ctx?: B2Context): RevisionViolation | null {
  const a = previous.plan, b = next.plan, sa = a.scientific, sb = b.scientific, da = sa?.development, db = sb?.development;
  if (!sa || !sb || !da || !db) return "dev_entry_invalid";
  if (ctx && !ctx.development) return "dev_locked";
  let change: { effectiveFrom?: unknown; decision?: unknown };
  try { change = JSON.parse(last.change); } catch { return "dev_entry_invalid"; }
  const from = pekiAddDays(today, 1), monday = pekiMondayOf(today);
  if (change.effectiveFrom !== from || change.decision !== db.decision.kind || db.decision.on !== today) return "dev_entry_invalid";
  const past = (p: PekiPlan) => p.weeks.filter((w) => w.startsOn < monday), early = (p: PekiPlan) => workoutsOf(p).filter((w) => w.date <= today);
  if (canonical(past(a)) !== canonical(past(b)) || canonical(early(a)) !== canonical(early(b)) || a.weeks.length !== b.weeks.length) return "dev_past_changed";
  const fixed = (s: PlanScience) => canonical({ e: s.engineVersion, c: s.configVersion, t: s.templatesVersion, r: s.rpeScale, p: s.policy, g: s.goal, d: s.today, a: s.approval, v: s.development!.version, w: s.development!.planStart });
  if (fixed(sa) !== fixed(sb) || sb.revision !== sa.revision + 1 || sb.package2 || sb.package3 || sb.package4) return "dev_metadata_changed";
  if (canonical(da.weeks.filter((w) => w.monday < monday)) !== canonical(db.weeks.filter((w) => w.monday < monday))) return "dev_past_changed";
  if (!developmentPathOk(b, from)) return "dev_path_invalid";
  const loads = db.weeks.filter((w) => w.monday >= monday && w.kind === "load");
  if (ctx?.development && loads[0]) {
    if (ctx.safety.state === "stopEmergency" || ctx.safety.state === "stopMedical") return "dev_growth_blocked";
    if ((ctx.safety.state === "hold" || ctx.safety.state === "reduced") && loads.some((w) => w.minutes > db.anchor.week + 1.5 || w.long > Math.max(db.anchor.long, MIN_LONG) + 1e-6)) return "dev_growth_blocked";
    // One step above what was really run; after a break the small restart dose; without any records yet the confirmed path.
    const limit = openingLimits(ctx.development, da), first = loads[0], back = db.decision.kind === "rebuild" && db.anchor.rebuild ? db.anchor : undefined;
    if (first.novice === undefined && first.minutes > Math.max(limit.week, back ? back.week * 1.02 : 0) + 1.5) return "dev_growth_blocked";
    if (first.long > Math.max(limit.long, back?.long ?? 0) + 1e-6) return "dev_growth_blocked";
    if (ctx.loadSignal === "RECOVERY_REDUCE" && first.minutes > db.anchor.week + 1.5) return "dev_growth_blocked";
  }
  for (const week of b.weeks) {
    const own = db.weeks.find((w) => w.monday === pekiMondayOf(week.startsOn));
    if (!own) { if (added.some((w) => pekiMondayOf(w.date) === pekiMondayOf(week.startsOn))) return "dev_path_invalid"; continue; }
    const units = added.filter((w) => w.kind !== "race" && pekiMondayOf(w.date) === own.monday), minutes = units.reduce((s, w) => s + w.scientific!.durationSeconds / 60, 0);
    // One unit of rounding (5 min) and the smallest useful week stay possible.
    if (minutes > Math.max(own.minutes, own.runs * 20) + 5 + 1e-6 || units.length > Math.max(own.runs, 1) || units.some((w) => w.kind === "long" && w.scientific!.durationSeconds / 60 > own.long + 1e-6)) return "dev_dose_over_limit";
  }
  return null;
}

/** Without the server context (client-side mirror): the state only grows, at most by the take-over cap (+10 %, rounding). */
function takeOverPlausible(a: StoredBasis, b: StoredBasis): boolean {
  const ea = effectiveBasis(a), eb = effectiveBasis(b);
  const ok = (x: number | undefined, y: number | undefined) => x === undefined ? y === undefined : y !== undefined && y >= x && y <= x * H.personalDurationFactor.value + 0.1;
  return a.level === b.level && a.source === b.source && ok(ea.weeklyMinutes, eb.weeklyMinutes) && ok(ea.d30Minutes, eb.d30Minutes) && ok(ea.l30Km, eb.l30Km);
}
/**
 * Package 3: validation of a confirmed progression step ("peki-revision:p3-step:<decision>:") or a rejection
 * ("peki-revision:p3-reject:"). The generic checks above already ran. A rejection changes nothing but its entry. A step:
 * - same re-plan frame as Package 2 (effectiveFrom = next Monday; past and current week byte-identical; immutable
 *   metadata; revision + 1); the stored basis is unchanged or takes over exactly the shared load state the server
 *   recomputes (loadState.ts: reached and tolerated twice, at most +10 %) – never anything else;
 * - a structurally valid Package 3 state whose dose equals the entry (doseBefore = previous dose or the planner week);
 * - exactly one axis per step (long: only the long run grows; volume: only minutes, same runs and long run; frequency:
 *   runs ± 1, same long run; start: level I documented load; reduce: never more minutes, runs or long run);
 * - the dose within its stored limits (week ceiling, long-run cap) and the future weeks consistent with them;
 * - no growth under a B-2 signal or a non-normal safety state, except a tolerated budget/spike signal recorded with the
 *   step (MED-P3-3; the preview builder only records it when that decision is documented);
 * - growth names unconsumed, completed, tolerated units (B-4); protected weeks never grow; whole-minute W07 units only for
 *   a distance-protected dose; demanding units keep the executed spacing (B-3);
 * - an additional run per week rests on complete weeks at the previous frequency, recomputed from the previous plan and
 *   not from the entry, and names exactly their unconsumed units (frequencyEvidence; the start dose: no contradicting week).
 */
function validatePackage3Revision(previous: SavedPekiState, next: SavedPekiState, today: string, last: { id: string; change: string }, added: PlannedWorkout[], ctx?: B2Context): RevisionViolation | null {
  const a = previous.plan, b = next.plan;
  if (!a.scientific || !b.scientific) return "p3_entry_invalid";
  const id = String(last.id);
  let change: Record<string, unknown>;
  try { change = JSON.parse(last.change); } catch { return "p3_entry_invalid"; }
  const effectiveFrom = pekiAddDays(pekiMondayOf(today), 7);
  if (change.effectiveFrom !== effectiveFrom || canonical(change.before) !== "[]" || canonical(change.after) !== "[]") return "p3_entry_invalid";
  if (id.startsWith(P3_REJECT_ENTRY)) {
    const { adjustments: _x, ...ra } = a, { adjustments: _y, ...rb } = b;
    return change.kind === "progression_reject" && canonical(ra) === canonical(rb) ? null : "p3_entry_invalid";
  }
  const decision = id.startsWith(P3_STEP_ENTRY) ? id.slice(P3_STEP_ENTRY.length).split(":")[0] : "";
  if (!["start", "develop_long", "develop_volume", "change_frequency", "reduce"].includes(decision) || change.kind !== "progression" || change.decision !== decision) return "p3_entry_invalid";
  // Re-plan frame (as Package 2).
  const keptA = a.weeks.filter((w) => w.startsOn < effectiveFrom), keptB = b.weeks.filter((w) => w.startsOn < effectiveFrom);
  if (canonical(keptA) !== canonical(keptB)) return "p3_past_changed";
  const early = (p: PekiPlan) => canonical(workoutsOf(p).filter((w) => w.date < effectiveFrom).sort((x, y) => x.id < y.id ? -1 : 1));
  if (early(a) !== early(b) || b.weeks.some((w) => w.startsOn >= effectiveFrom && pekiMondayOf(w.startsOn) !== w.startsOn)) return "p3_past_changed";
  const sa = a.scientific, sb = b.scientific;
  const fixed = (s: PlanScience) => canonical({ e: s.engineVersion, c: s.configVersion, t: s.templatesVersion, r: s.rpeScale, p: s.policy, g: s.goal, d: s.today, a: s.approval });
  if (fixed(sa) !== fixed(sb) || sb.revision !== sa.revision + 1) return "p3_metadata_changed";
  // The reference moves only to the shared load state (the validator reads the same function as every other package).
  const basisA = storedBasis(a), basisB = storedBasis(b), effB = effectiveBasis(basisB);
  if (canonical(change.basisBefore) !== canonical(basisA) || canonical(change.basisAfter) !== canonical(basisB)) return "p3_basis_changed";
  if (sb.basis.level !== effB.level || sb.basis.weeklyMinutes !== effB.weeklyMinutes || sb.basis.d30Minutes !== effB.d30Minutes || sb.basis.l30Km !== effB.l30Km) return "p3_basis_changed";
  if (canonical(basisA) !== canonical(basisB)) {
    if (ctx ? !ctx.load || canonical(ctx.load.basis) !== canonical(basisB) : !takeOverPlausible(basisA, basisB)) return "p3_basis_changed";
  }
  if ((sa.package2?.mode ?? "race_plan") !== (sb.package2?.mode ?? "race_plan") || sb.package2?.beginnerDose) return "p3_basis_changed";
  if (canonical(basisA) === canonical(basisB) && canonical(sa.package2 ? { ...sa.package2, beginnerDose: undefined } : null) !== canonical(sb.package2 ? { ...sb.package2, beginnerDose: undefined } : null)) return "p3_basis_changed";
  // State and dose bookkeeping.
  const st = sb.package3;
  if (!package3StateValid(st) || canonical(change.doseAfter) !== canonical(st.dose) || canonical(change.rules) !== canonical(st.rules)) return "p3_state_invalid";
  if (st.step.decision !== decision || st.step.confirmedOn !== today || st.step.effectiveFrom !== effectiveFrom) return "p3_state_invalid";
  if (st.fineLong !== (st.rules.long !== "no_km_cap")) return "p3_state_invalid";
  const level = sb.basis.level === "X" ? "X" : sb.basis.level === "E" ? "E" : "I";
  if (st.dose.level !== level || sb.basis.level === "R") return "p3_state_invalid";
  const before = change.doseBefore as { level?: string; easy?: number[]; long?: number | null; weeklyMinutes?: number; runs?: number } | undefined;
  if (!before || typeof before.weeklyMinutes !== "number" || typeof before.runs !== "number" || !Array.isArray(before.easy)) return "p3_entry_invalid";
  if (sa.package3 && sa.package3.dose.level === level && canonical(sa.package3.dose) !== canonical(before)) return "p3_state_invalid";
  if (decision === "start" && (sa.package3 || level !== "I")) return "p3_entry_invalid";
  // One axis per step.
  const d = st.dose, longB = before.long ?? null;
  // SW-S3-4: a tolerated 30-min easy run becomes the long run (same minutes, same runs).
  const fromEasy = STAGE3_DRAFT.stable.longFromEasy, easyLess = [...before.easy].sort((x, y) => y - x); easyLess.splice(easyLess.indexOf(fromEasy), 1);
  const converted = st.rules.week === "stable" && longB === null && d.long === fromEasy && before.easy.includes(fromEasy) && canonical(d.easy) === canonical(easyLess) && d.runs === before.runs && Math.abs(d.weeklyMinutes - before.weeklyMinutes) < 0.05;
  const ok = decision === "develop_long" ? converted || d.long !== null && longB !== null && d.long > longB && d.runs === before.runs && canonical(d.easy) === canonical([...before.easy].sort((x, y) => y - x))
    : decision === "develop_volume" ? d.long === longB && d.runs === before.runs && d.weeklyMinutes > before.weeklyMinutes
    : decision === "change_frequency" ? d.long === longB && Math.abs(d.runs - before.runs) === 1
    : decision === "reduce" ? d.weeklyMinutes <= before.weeklyMinutes + 1e-6 && d.runs <= before.runs && (d.long ?? 0) <= (longB ?? 0)
    : d.long === longB;
  if (!ok) return "p3_more_than_one_axis";
  const limits = package3Limits(b);
  // The dose is stored to one decimal: half a decimal of rounding is no excess.
  if (!limits || d.weeklyMinutes > limits.weekCeiling + 0.05 + 1e-6 || (d.long ?? 0) > limits.longCap + 1e-6) return "p3_dose_over_limit";
  // No growth under a load signal (B-2) or a non-normal safety state; a recorded tolerated signal must match.
  const grows = decision === "develop_long" || decision === "develop_volume" || decision === "start" || (decision === "change_frequency" && d.runs > before.runs);
  // Stage 3: its rules only grow a plan while their approvals are open in the server context (production: never).
  if (grows && ctx && ((st.rules.week === "stable" && !ctx.stage3?.stable) || (st.rules.long === "own_pace" && !ctx.stage3?.steps))) return "p3_growth_blocked";
  if (grows && ctx) {
    if (ctx.safety.state !== "normal") return "p3_growth_blocked";
    if (ctx.loadSignal && !(change.toleratedSignal === ctx.loadSignal && (ctx.loadSignal === "WEEK_BUDGET_REVIEW" || ctx.loadSignal === "DISTANCE_SPIKE_REVIEW"))) return "p3_growth_blocked";
  }
  for (const w of added) {
    const codes = w.scientific?.reasonCodes ?? [];
    if (codes.includes("LONG_RUN_STEP_CANDIDATE") || codes.includes("QUALITY_PROGRESSION_CANDIDATE")) return "p3_growth_blocked";
    if (w.scientific?.templateVersion === SCIENTIFIC_TEMPLATES_VERSION_P2 && !st.fineLong) return "p3_fine_variant_unapproved";
  }
  // B-4: growth names unconsumed, completed, tolerated units of this plan.
  if (change.evidence !== undefined) {
    const e = change.evidence as { kind?: unknown; units?: unknown };
    if (e.kind !== "progression" || !Array.isArray(e.units) || !e.units.length || !e.units.every((u) => typeof u === "string") || new Set(e.units).size !== e.units.length) return "evidence_invalid";
    const consumed = consumedEvidence(a);
    const byId = new Map(workoutsOf(a).map((w) => [w.id, w]));
    for (const u of e.units as string[]) {
      const w = byId.get(u);
      if (!w || w.status !== "completed" || !w.feedback || w.date > today) return "evidence_invalid";
      if (consumed.has(u)) return "evidence_consumed";
    }
    // SW-S3-4: a 5-min step above +5 % names the units of a correspondingly longer series.
    const reference = p3ReferenceWeekly(sb.basis.level, sb.basis.weeklyMinutes);
    if (st.rules.week === "stable" && grows && reference !== undefined
      && new Set((e.units as string[]).map((u) => pekiMondayOf(byId.get(u)!.date))).size < stableWeeksRequired(reference, d.weeklyMinutes, carriedBefore(a), p3WeeksRequired(sa.package3?.step.decision))) return "evidence_missing";
  } else if (grows && decision !== "start") return "evidence_missing";
  const usualNeed = p3WeeksRequired(sa.package3?.step.decision), reference = p3ReferenceWeekly(sb.basis.level, sb.basis.weeklyMinutes);
  const stableNeed = st.rules.week === "stable" && decision !== "start" && reference !== undefined ? stableWeeksRequired(reference, d.weeklyMinutes, carriedBefore(a), usualNeed) : usualNeed;
  // Frequency: the previous number of runs is the stored dose or, without one, the next regular week of the previous plan.
  const stored = sa.package3?.dose.level === level ? sa.package3 : undefined;
  const runsBefore = stored?.dose.runs ?? regularRuns(a, effectiveFrom);
  if (d.runs > runsBefore || d.runs > before.runs) {
    const from = sa.package3?.step.effectiveFrom ?? pekiMondayOf(sa.today);
    const f = frequencyEvidence(a, { today, from, runs: decision === "start" ? 0 : runsBefore, need: stableNeed });
    if (decision === "start") { if (f.shortfall) return "p3_frequency_evidence"; }
    else {
      const consumed = consumedEvidence(a);
      const expected = workoutsOf(a).filter((w) => w.kind !== "race" && w.status === "completed" && w.feedback && f.weeks.includes(pekiMondayOf(w.date)) && !consumed.has(w.id)).map((w) => w.id).sort();
      const named = [...((change.evidence as { units?: string[] } | undefined)?.units ?? [])].sort();
      if (!f.ok || canonical(named) !== canonical(expected)) return "p3_frequency_evidence";
    }
  }
  // A growth step is a step of the plan, never of the stored dose alone.
  const axis = decision === "develop_long" ? "long" : decision === "develop_volume" ? "volume" : decision === "change_frequency" && d.runs > before.runs ? "frequency" : null;
  if (axis && !stepReachesPlan(a, b, effectiveFrom, axis)) return "p3_step_not_in_plan";
  // Future weeks within the limits; protected weeks never grow.
  if (package2Consistency(b, effectiveFrom).length) return "p3_consistency";
  const minutesOf = (p: PekiPlan, monday: string) => workoutsOf(p).filter((w) => w.kind !== "race" && pekiMondayOf(w.date) === monday).reduce((s, w) => s + (w.scientific?.durationSeconds ?? 0), 0);
  for (const week of a.weeks) {
    const monday = pekiMondayOf(week.startsOn);
    if (monday < effectiveFrom) continue;
    const protectedWeek = week.phase === "taper" || week.phase === "race" || Boolean(week.scientific?.reasonCodes?.includes("TAPER_PROTECT")) || Boolean(week.scientific?.deload);
    // SW-S3-4: a deload week may follow a confirmed dose up to 80 % of it; taper and race weeks never grow.
    const deloadLimit = st.rules.week === "stable" && week.scientific?.deload && week.phase !== "taper" && week.phase !== "race" && !week.scientific.reasonCodes?.includes("TAPER_PROTECT") ? d.weeklyMinutes * (1 - H.deloadReduction.value) * 60 + 1 : 0;
    if (protectedWeek && minutesOf(b, monday) > Math.max(minutesOf(a, monday), deloadLimit)) return "p3_protected_week_growth";
  }
  return validateExecutedSpacing(added, ctx?.executedHard ?? executedHardUnits(a, [], today));
}

/** Runs of the first regular week from `from` (the current frequency of a plan without a stored Package 3 dose). */
function regularRuns(plan: PekiPlan, from: string): number {
  const mondays = [...new Set(workoutsOf(plan).filter((w) => w.date >= from).map((w) => pekiMondayOf(w.date)))].sort();
  for (const m of mondays) {
    const runs = isProtectedWeek(plan, m) ? 0 : workoutsOf(plan).filter((w) => pekiMondayOf(w.date) === m && w.scientific && w.kind !== "race").length;
    if (runs) return runs;
  }
  return 0;
}

/**
 * Package 4: validation of "peki-revision:p4-pace:<decision>:" and "peki-revision:p4-reject:". The generic checks ran.
 * - A rejection changes nothing but its entry; "record" adds one performance and changes no unit.
 * - A pace step changes only pace ranges (and the distance estimate) of open units from the next Monday: same weeks, days,
 *   templates, durations and quality minutes. The dose cannot change.
 * - "race_specific" may exchange units from the next Monday within the unchanged basis, dose state and limits: per week not
 *   more quality sessions, no growth in protected weeks, no week above its limit.
 * - The state follows from index and performance (package4Core.ts); the performance must be stored in the plan or in the
 *   state. Faster paces are capped per step, spaced, and need a normal safety state without a load signal.
 */
function validatePackage4Revision(previous: SavedPekiState, next: SavedPekiState, today: string, last: { id: string; change: string }, added: PlannedWorkout[], ctx?: B2Context): RevisionViolation | null {
  const a = previous.plan, b = next.plan, sa = a.scientific, sb = b.scientific, id = String(last.id);
  if (!sa || !sb) return "p4_entry_invalid";
  let change: Record<string, unknown>;
  try { change = JSON.parse(last.change); } catch { return "p4_entry_invalid"; }
  const effectiveFrom = pekiAddDays(pekiMondayOf(today), 7);
  if (!change || change.effectiveFrom !== effectiveFrom || canonical(change.before) !== "[]" || canonical(change.after) !== "[]") return "p4_entry_invalid";
  const { adjustments: _x, ...ra } = a, { adjustments: _y, ...rb } = b;
  if (id.startsWith(P4_REJECT_ENTRY)) return change.kind === "pace_reject" && same(ra, rb) ? null : "p4_entry_invalid";
  const decision = id.startsWith(P4_PACE_ENTRY) ? id.slice(P4_PACE_ENTRY.length).split(":")[0] : "";
  if (!(P4_DECISIONS as readonly string[]).includes(decision) || change.kind !== "pace_update" || change.decision !== decision) return "p4_entry_invalid";
  const st = sb.package4, old = sa.package4, goalKm = b.profile.distanceKm;
  if (!package4StateValid(st, goalKm, sb.pace.easyBand) || st.step.decision !== decision || st.step.confirmedOn !== today || st.step.effectiveFrom !== effectiveFrom) return "p4_state_invalid";
  // Performances: append-only (the oldest may leave the list of eight), at most one new, never in the future.
  const known = new Set((old?.performances ?? []).map(performanceIdentity));
  const fresh = st.performances.filter((p) => !known.has(performanceIdentity(p)));
  if (fresh.length > 1 || st.performances.some((p) => p.date > today) || st.performances.length < Math.min(8, known.size + fresh.length)) return "p4_state_invalid";
  const inPlan = [...storedPerformanceReferences(b.profile, today), ...st.performances];
  const backed = (r: Package4Reference | undefined) => !r || (dayDiff(r.date, today) >= 0 && dayDiff(r.date, today) <= P4_RULES.maxReferenceAgeDays
    && inPlan.some((p) => performanceIdentity(p) === performanceIdentity(r) && p.kind === (r.class === "documented_test" ? "training_test" : "race_best")));
  const p = st.pacing, q = old?.pacing ?? null;
  const sameRest = (x: PlanScience, drop: (keyof PlanScience)[]) => canonical(Object.fromEntries(Object.entries(x).filter(([k]) => !drop.includes(k as keyof PlanScience))));
  if (decision === "record") {
    if (fresh.length !== 1 || !same(p, q) || st.raceSpecific !== (old?.raceSpecific ?? false) || st.lastFasterFrom !== old?.lastFasterFrom) return "p4_transition_invalid";
    return sameRest(sa, ["package4"]) === sameRest(sb, ["package4"]) && same({ ...ra, scientific: 0 }, { ...rb, scientific: 0 }) ? null : "p4_dose_changed";
  }
  const keptA = a.weeks.filter((w) => w.startsOn < effectiveFrom), keptB = b.weeks.filter((w) => w.startsOn < effectiveFrom);
  if (canonical(keptA) !== canonical(keptB)) return "p4_past_changed";
  if (sb.revision !== sa.revision + 1) return "p4_metadata_changed";
  // Transition of the confirmed paces.
  const target = p ? indexOf(p.reference) : 0;
  const near = (x: number, y: number) => Math.abs(x - y) < 0.051;
  if (decision !== "race_specific" && p && (!backed(p.reference) || !backed(p.race?.support))) return "p4_state_invalid";
  const lastFaster = st.lastFasterFrom ?? null;
  if (decision !== "faster" && lastFaster !== (old?.lastFasterFrom ?? null)) return "p4_transition_invalid";
  if (decision !== "race_specific" && st.raceSpecific !== (p !== null && (old?.raceSpecific ?? false))) return "p4_transition_invalid";
  const cap = p?.reference.class === "self_reported_race" ? P4_RULES.fasterStep.self_reported : P4_RULES.fasterStep.documented;
  const ok = decision === "start" ? !q && p !== null && near(p.index, target)
    : decision === "refresh" ? q !== null && p !== null && p.index === q.index && p.reference.date >= q.reference.date
    : decision === "faster" ? q !== null && p !== null && p.index < q.index && p.index >= target - 0.051 && p.index >= q.index * (1 - cap) - 0.051
      // A new reference, or (final validation) a further approach to the same, still valid reference whose index the
      // last step left above it – never past the reference (p.index ≥ target above).
      && (performanceIdentity(p.reference) !== performanceIdentity(q.reference) || (p.reference.class === q.reference.class && q.index > target + 0.051))
      && lastFaster === effectiveFrom && (!old?.lastFasterFrom || dayDiff(old.lastFasterFrom, effectiveFrom) >= 21)
    : decision === "slower" ? q !== null && p !== null && p.index > q.index && near(p.index, target)
    : decision === "suspend" ? q !== null && p === null
    : p !== null && same(p, q) && st.raceSpecific && !old?.raceSpecific && sb.package2?.mode !== "build_up" && (sb.basis.level === "E" || sb.basis.level === "X");
  if (!ok) return "p4_transition_invalid";
  if ((decision === "faster" || decision === "race_specific") && ctx && (ctx.safety.state !== "normal" || ctx.safety.fatigueCaution || ctx.loadSignal)) return "p4_growth_blocked";
  const isProtected = (w: TrainingWeek) => w.phase === "taper" || w.phase === "race" || Boolean(w.scientific?.reasonCodes?.includes("TAPER_PROTECT")) || Boolean(w.scientific?.deload);
  if (decision === "faster" && a.weeks.some((w) => pekiMondayOf(w.startsOn) === effectiveFrom && isProtected(w))) return "p4_growth_blocked";
  if (decision !== "race_specific") {
    // Everything except the pace ranges is identical, unit by unit.
    const shape = (plan: PekiPlan) => canonical(plan.weeks.map((w) => ({ ...w, plannedKm: 0, workouts: w.workouts.map((x) => ({ ...x, id: "", distanceKm: x.kind === "race" ? x.distanceKm : 0,
      ...(x.scientific ? { scientific: { ...x.scientific, paceBand: 0, distanceBandKm: 0 } } : {}) })) })));
    if (shape(a) !== shape(b)) return "p4_dose_changed";
    if (sameRest(sa, ["package4", "pace", "revision"]) !== sameRest(sb, ["package4", "pace", "revision"])) return "p4_metadata_changed";
    const { training: _t, ...pace } = withPacing(sa.pace, st, goalKm, today);
    return same(pace, sb.pace) ? null : "p4_metadata_changed";
  }
  // race_specific: everything outside the regular weeks of the specific phase is identical; inside, only the one quality
  // session (same day) becomes the goal-specific one and an easy run may get shorter – never more minutes or sessions.
  if (sameRest(sa, ["package4", "revision"]) !== sameRest(sb, ["package4", "revision"]) || !same({ ...ra, weeks: 0, scientific: 0 }, { ...rb, weeks: 0, scientific: 0 }) || a.weeks.length !== b.weeks.length) return "p4_metadata_changed";
  const specificId = ({ "5k": "W18", "10k": "W19", hm: "W20", m: "W21" } as Record<string, string>)[goalKey(goalKm) ?? ""];
  const total = (w: TrainingWeek) => w.workouts.reduce((s, x) => s + (x.kind === "race" ? 0 : x.scientific?.durationSeconds ?? 0), 0);
  let exchanged = 0;
  for (const [i, x] of a.weeks.entries()) {
    const y = b.weeks[i];
    if (canonical(x) === canonical(y)) continue;
    if (isProtected(x)) return "p4_protected_week_growth";
    if (x.startsOn < effectiveFrom || sa.phases.find((q2) => x.startsOn >= q2.from && x.startsOn <= q2.to)?.phase !== "specific") return "p4_dose_changed";
    const head = (w: TrainingWeek) => canonical({ ...w, plannedKm: 0, workouts: 0, scientific: { ...w.scientific, plannedMinutes: 0, qualityMinutes: 0, longShare: 0 } });
    if (head(x) !== head(y) || x.workouts.length !== y.workouts.length || total(y) > total(x)) return "p4_dose_changed";
    if (y.scientific?.plannedMinutes !== Math.round(total(y) / 60)) return "p4_dose_changed";
    let swaps = 0;
    for (const [k, u] of x.workouts.entries()) {
      const v = y.workouts[k];
      if (canonical(u) === canonical(v)) continue;
      const su = u.scientific, sv = v.scientific;
      if (u.date !== v.date || !su || !sv || u.kind === "long" || u.kind === "race") return "p4_dose_changed";
      if (su.qualityWorkSeconds > 0) {
        if (sv.templateId !== specificId || sv.qualityWorkSeconds > Math.max(9 * 60, total(x) * P4_RULES.maxSpecificShare) + 1e-6) return "p4_dose_changed";
        swaps += 1;
      } else if (su.templateId !== "W05" || sv.templateId !== "W05" || sv.durationSeconds >= su.durationSeconds) return "p4_dose_changed";
    }
    if (swaps !== 1) return "p4_dose_changed";
    exchanged += 1;
  }
  if (!exchanged) return "p4_transition_invalid";
  if (package2Consistency(b, effectiveFrom).length) return "p4_consistency";
  return validateExecutedSpacing(added, ctx?.executedHard ?? executedHardUnits(a, [], today));
}

/**
 * B-3 short-term check (stage 2): a demanding unit added by a revision or undo never sits on or next to a day with an
 * actually completed demanding unit, and a new quality session keeps ≤ 1 quality per rolling 7 days against completed
 * quality sessions – on the day they were really run (server context; without it the planned date) and across the
 * calendar-week boundary. Existing rules only (hard-day rule, H.qualitySessionsPer7Days); reductions add no demanding unit.
 */
function validateExecutedSpacing(added: PlannedWorkout[], executed: B2Context["executedHard"]): RevisionViolation | null {
  for (const w of added) {
    if (w.kind === "race" || !(w.scientific?.load === "demanding" || w.scientific?.load === "high")) continue;
    if (executed.some((e) => Math.abs(dayDiff(e.day, w.date)) <= 1)) return "hard_day_conflict";
    if ((w.scientific.qualityWorkSeconds ?? 0) > 0 && executed.some((e) => e.quality && Math.abs(dayDiff(e.day, w.date)) < 7)) return "quality_frequency";
  }
  return null;
}

/**
 * B-2 stage 2 (spec §3.3): V-1 immutable metadata and V-2/V-4/V-5/V-6 day rule for revisions and undos of a 2.x plan.
 * Protection and references come from the previous state only; K2 needs the server context (fail-closed without it).
 */
function validateProtection(previous: SavedPekiState, next: SavedPekiState, today: string, last: { change: string }, ctx?: B2Context): RevisionViolation | null {
  const a = previous.plan, b = next.plan;
  if (!a.scientific || !b.scientific) return null;
  // V-1: plan.scientific equal except revision (+1); racePace equal; every week container equal except its workouts.
  if (b.scientific.revision !== a.scientific.revision + 1) return "plan_metadata_changed";
  if (canonical({ ...a.scientific, revision: 0 }) !== canonical({ ...b.scientific, revision: 0 })) return "plan_metadata_changed";
  if ((a.racePaceSecondsPerKm ?? null) !== (b.racePaceSecondsPerKm ?? null)) return "plan_metadata_changed";
  if (a.weeks.length !== b.weeks.length) return "plan_metadata_changed";
  for (let i = 0; i < a.weeks.length; i += 1) {
    const { workouts: _wa, ...wa } = a.weeks[i];
    const { workouts: _wb, ...wb } = b.weeks[i];
    if (canonical(wa) !== canonical(wb)) return "plan_metadata_changed";
  }
  let undo = false;
  try { undo = (JSON.parse(last.change) as { undo?: unknown }).undo !== undefined; } catch { undo = false; }
  const authoritative = ctx ? reductionPlan(previous, ctx).replace : undefined;
  const undoReduced = undo && ctx ? new Set([...reductionPlan(next, ctx).replace.keys()]) : undefined;
  const byDay = (plan: PekiPlan) => {
    const map = new Map<string, PlannedWorkout[]>();
    for (const w of workoutsOf(plan)) if (w.date > today) map.set(w.date, [...(map.get(w.date) ?? []), w]);
    return map;
  };
  const before = byDay(a), after = byDay(b);
  const days = [...new Set([...before.keys(), ...after.keys()])].sort();
  // V-2/V-4: per protected day, no netting between days; V-6: relative to the previous state.
  for (const d of days) {
    if (!isProtectedDay(a, d)) continue;
    const verdict = classifyProtectedDay(before.get(d) ?? [], after.get(d) ?? [], { plan: a, ctx, authoritative, undo, reference: undo ? planReference(a, d) : null, undoReduced });
    if (verdict === "growth") return "growth_in_protected_period";
    if (verdict === "not_comparable") return "protected_change_not_comparable";
  }
  return null;
}

/**
 * B-4 (evidence.ts): a revision with a growth unit (QUALITY_PROGRESSION_CANDIDATE / LONG_RUN_STEP_CANDIDATE) must carry
 * exactly one evidence record whose units are tolerated in the PREVIOUS state on `today`, match the step (same template /
 * long runs at least as long as the step's starting point), reach H.progressAfterToleratedOccurrences and were never
 * consumed before. Undo entries restore earlier units and consume nothing. Records only ever add consumption.
 */
function validateEvidence(previous: SavedPekiState, added: PlannedWorkout[], today: string, last: { change: string }): RevisionViolation | null {
  const parsed = parseEvidence(last.change);
  if (!parsed) return "evidence_invalid";
  if (parsed.undo) return null;
  let rawEvidence: unknown;
  try { rawEvidence = (JSON.parse(last.change) as { evidence?: unknown }).evidence; } catch { rawEvidence = undefined; }
  const growth = added.filter(isGrowthUnit);
  if (growth.length === 0) return rawEvidence === undefined ? null : "evidence_invalid";
  if (growth.length > 1) return "evidence_invalid";
  if (rawEvidence === undefined) return "evidence_missing";
  const e = parsed.evidence;
  if (!e) return "evidence_invalid";
  const g = growth[0];
  const longStep = g.scientific!.reasonCodes.includes("LONG_RUN_STEP_CANDIDATE");
  if (e.kind !== (longStep ? "long" : "quality") || new Set(e.units).size !== e.units.length || e.units.length < H.progressAfterToleratedOccurrences.value) return "evidence_invalid";
  if (!longStep && (e.templateId !== g.scientific!.templateId)) return "evidence_invalid";
  const plan = previous.plan;
  const pool = new Map((longStep ? toleratedLongUnits(plan, today) : toleratedQualityUnits(plan, today)).map((w) => [w.id, w]));
  const startSeconds = g.scientific!.durationSeconds - H.longRunStepMinutes.value * 60;
  for (const id of e.units) {
    const w = pool.get(id);
    if (!w) return "evidence_invalid";
    if (longStep ? (w.scientific?.durationSeconds ?? 0) < startSeconds : w.scientific?.templateId !== e.templateId) return "evidence_invalid";
  }
  const consumed = consumedEvidence(plan);
  if (e.units.some((id) => consumed.has(id))) return "evidence_consumed";
  return null;
}

/** Scientific invariants of all open future workouts (re-check on apply; S6 §6.1 item 3). */
export function validatePlanInvariants(plan: PekiPlan, today: string): RevisionViolation | null {
  const goal = goalKey(plan.profile.distanceKm) as GoalKey | null;
  const level = (plan.scientific?.basis.level ?? "I") as BaseLevel;
  const open = workoutsOf(plan).filter((w) => w.date > today && w.status === "planned" && w.scientific);
  const hard = open.filter((w) => w.kind !== "race" && (w.scientific!.load === "demanding" || w.scientific!.load === "high"));
  const hardDays = new Set(hard.map((w) => w.date));
  for (const w of [...open, ...workoutsOf(plan).filter((x) => x.date > today && x.kind === "race")]) {
    const n = [w.distanceKm, w.durationMinutes ?? 0, w.scientific?.durationSeconds ?? 0, w.scientific?.qualityWorkSeconds ?? 0];
    if (n.some((x) => !Number.isFinite(x) || x < 0)) return "invalid_number";
    // TR-06: an unknown workout type is never shown or applied as a plan item.
    if (w.scientific && !knownTemplate(w)) return "unknown_template";
  }
  for (const w of hard) {
    const others = new Set([...hardDays].filter((d) => d !== w.date));
    if (hardDays.size && [...hard].filter((x) => x.date === w.date).length > 1) return "hard_day_conflict";
    if (hardDayConflict(plan.profile, w.date, others) !== null) return "hard_day_conflict";
  }
  const quality = open.filter((w) => w.scientific!.qualityWorkSeconds > 0).sort((x, y) => x.date.localeCompare(y.date));
  for (let i = 1; i < quality.length; i += 1) {
    if (Math.round((Date.parse(quality[i].date) - Date.parse(quality[i - 1].date)) / 86_400_000) < 7) return "quality_frequency";
  }
  const caps = H.qualityTimeCaps.value;
  for (const w of quality) {
    const work = w.scientific!.qualityWorkSeconds / 60;
    const cap = developmentLimits(plan)?.qualityMinutes ?? (level === "X" ? caps.X[0] : caps.establishedE[0]);
    if (work > cap + 1e-9) return "dose_cap";
  }
  const dev = developmentLimits(plan);
  if (goal && dev) {
    // Stage 4: the caps of the path week (absolute minutes by its cap) and the absolute distance cap.
    for (const w of open.filter((x) => x.kind === "long")) {
      const own = dev.weekOf(w.date), km = H.longRunAbsoluteCaps.value[goal][own?.cap ?? "I"][1];
      if (!own || w.scientific!.durationSeconds > own.long * 60 + 1e-6 || (w.scientific!.distanceBandKm?.max ?? 0) > km * 1.05) return "long_run_cap";
    }
  } else if (goal) {
    for (const w of open.filter((x) => x.kind === "long")) {
      const [absMin, absKm] = H.longRunAbsoluteCaps.value[goal][level === "X" ? "X" : level === "E" ? "E" : "I"];
      if (w.scientific!.durationSeconds > absMin * 60 + 1e-6) return "long_run_cap";
      const band = w.scientific!.distanceBandKm;
      if (band && (band.max > absKm + 1e-6 || (goal === "m" && band.max >= H.marathonTrainingOuterDistanceKm.value))) return "long_run_cap";
      const personal = plan.scientific?.basis.d30Minutes;
      // Package 3: a confirmed dose carries its own (stored, approval-bound) long-run cap; without one the d30 × 1.1 rule.
      const p3 = package3Limits(plan);
      const personalCap = p3 ? Math.max(p3.longCap, personal !== undefined ? personal * H.personalDurationFactor.value : 0) : personal !== undefined ? personal * H.personalDurationFactor.value : undefined;
      if (personalCap !== undefined && w.scientific!.durationSeconds > personalCap * 60 + 1e-6) return "long_run_cap";
    }
    void longRunCaps;
  }
  return null;
}

/** Template sanity for stored workouts (used by tests and the UI): a stored template id must exist. */
export const knownTemplate = (w: PlannedWorkout) => { try { return Boolean(w.scientific && template(w.scientific.templateId)); } catch { return false; } };
