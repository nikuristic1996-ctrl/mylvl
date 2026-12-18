import { generatePekiPlan, isHardWorkout, PEKI_ENGINE_VERSION, type PekiPlan, type PlannedWorkout, type TrainingWeek } from "./pekiEngine.ts";
import type { SavedPekiState } from "./pekiState.ts";
import { buildSession } from "./pekiWorkoutLibrary.ts";

/**
 * Phase 9.5d.2: controlled update of an existing plan to the current engine version.
 *
 * The update is never automatic. PEKI builds a preview; only an explicit confirmation saves it, through the
 * existing compare-and-swap save (peki_save_coach_state with the previous document as expected state), so a
 * change on another device or a parallel adaptation makes the save fail with MP409 instead of overwriting it.
 *
 * What is kept unchanged (byte for byte): every workout on or before today, every completed or missed workout,
 * every workout with feedback or a linked run, every workout targeted by an earlier adaptation, the plan
 * identity (planId, createdAt), the profile, the history and all earlier adjustments. Only future, open,
 * unlinked and unadapted workouts are replaced. Exactly one adjustment entry documents the update.
 */

export const PEKI_UPGRADE_PREFIX = "peki-upgrade:";

export type PekiUpgradeBlock = "current_version" | "event_passed" | "no_open_future_workouts" | "calendar_mismatch" | "generation_failed";
export type PekiUpgradeWeekDiff = { number: number; startsOn: string; beforeKm: number; afterKm: number; before: string[]; after: string[] };
export type PekiUpgradePreview =
  | { ok: false; reason: PekiUpgradeBlock }
  | {
    ok: true; fromVersion: string; toVersion: string; next: SavedPekiState;
    kept: { total: number; past: number; completed: number; missed: number; linked: number; withFeedback: number; adapted: number };
    replaced: number; added: number; weeks: PekiUpgradeWeekDiff[];
    /** Earlier adaptations can no longer be undone after the update (their undo lock expects the old document). */
    undoBecomesUnavailable: boolean;
  };
export type PekiUpgradeViolation = "identity_changed" | "profile_changed" | "history_changed" | "adjustments_changed" | "protected_workout_changed" |
  "new_workout_not_open" | "duplicate_workout_id" | "workout_after_event";

const canonical = (value: unknown): string => JSON.stringify(value, (_key, item) =>
  item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
const workoutsOf = (plan: PekiPlan) => (plan.weeks ?? []).flatMap((week) => week.workouts ?? []);
const round1 = (value: number) => Math.round(value * 10) / 10;
const dayNumber = (iso: string) => Math.round(Date.parse(iso + "T00:00:00Z") / 86_400_000);
const label = (workout: PlannedWorkout) => workout.session ?? workout.kind;

/** Workout ids that an earlier adaptation changed (ids look like peki-adapt:<rule>:<action>:<workoutId>:<hash>). */
export function adaptedWorkoutIds(plan: PekiPlan): Set<string> {
  const ids = new Set<string>();
  for (const entry of plan.adjustments ?? []) {
    const parts = String(entry.id).split(":");
    if (parts[0] === "peki-adapt" && parts.length >= 5) ids.add(parts.slice(3, -1).join(":"));
  }
  return ids;
}

/** A workout the update must keep exactly as it is. */
export function isProtectedWorkout(workout: PlannedWorkout, today: string, adapted: Set<string>): boolean {
  return workout.date <= today || workout.status !== "planned" || workout.feedback !== undefined ||
    workout.linkedActivityId !== undefined || adapted.has(workout.id);
}

/** True when the saved plan was made by an older engine and could be updated. */
export const pekiPlanUpgradeAvailable = (plan: PekiPlan | null | undefined) => Boolean(plan && plan.engineVersion !== PEKI_ENGINE_VERSION);

function soften(workout: PlannedWorkout, race: PekiPlan["profile"]["distanceKm"]): PlannedWorkout {
  const km = round1(Math.min(workout.distanceKm, race <= 10 ? 6 : 8));
  const built = buildSession("easy", { race, experience: "experienced", step: 0, maxKm: km, distanceKm: km })!;
  const { segments: _segments, ...rest } = workout;
  return { ...rest, id: workout.id.replace(/-(quality|long)$/, "-easy"), kind: built.kind, title: built.title, distanceKm: built.distanceKm,
    structure: built.structure, effort: built.effort, purpose: built.purpose, session: built.session, intensity: built.intensity };
}

/**
 * Builds the update preview. `today` is the user's local calendar day (Europe/Zurich), `now` the timestamp of
 * the adjustment entry. Nothing is saved here.
 */
export function previewPekiPlanUpgrade(state: SavedPekiState, today: string, now: string): PekiUpgradePreview {
  const plan = state.plan;
  if (plan.engineVersion === PEKI_ENGINE_VERSION) return { ok: false, reason: "current_version" };
  if (plan.profile.eventDate <= today) return { ok: false, reason: "event_passed" };
  const adapted = adaptedWorkoutIds(plan);
  const open = workoutsOf(plan).filter((workout) => !isProtectedWorkout(workout, today, adapted));
  if (!open.length) return { ok: false, reason: "no_open_future_workouts" };
  let fresh: PekiPlan;
  // The new version is generated on the plan's original timeline, so phases, recovery weeks and the volume
  // progression continue where they are instead of restarting from the profile's starting volume.
  const originalStart = plan.weeks[0]?.planStartsOn ?? plan.weeks[0]?.startsOn ?? plan.createdAt.slice(0, 10);
  try { fresh = generatePekiPlan({ ...plan.profile, today: originalStart }); } catch { return { ok: false, reason: "generation_failed" }; }
  const oldWeeks = new Map(plan.weeks.map((week) => [week.startsOn, week]));
  if (fresh.weeks.some((week) => !oldWeeks.has(week.startsOn))) return { ok: false, reason: "calendar_mismatch" };
  const freshWeeks = new Map(fresh.weeks.map((week) => [week.startsOn, week]));
  const takenIds = new Set([...workoutsOf(plan), ...(state.history ?? []).flatMap((old) => workoutsOf(old))].map((workout) => workout.id));
  const tag = "u" + PEKI_ENGINE_VERSION.replace(/\./g, "");
  const uniqueId = (base: string) => {
    let id = tag + "-" + base, n = 2;
    while (takenIds.has(id)) id = tag + "-" + base + "-" + n++;
    takenIds.add(id);
    return id;
  };
  let replaced = 0, added = 0;
  const diffs: PekiUpgradeWeekDiff[] = [];
  const weeks: TrainingWeek[] = plan.weeks.map((week) => {
    const kept = week.workouts.filter((workout) => isProtectedWorkout(workout, today, adapted));
    const removed = week.workouts.length - kept.length;
    const source = freshWeeks.get(week.startsOn);
    if (!removed && !source) return week;
    replaced += removed;
    const keptDays = new Set(kept.map((workout) => workout.date));
    const incoming = (source?.workouts ?? []).filter((workout) => workout.date > today && !keptDays.has(workout.date))
      .map((workout) => ({ ...workout, id: uniqueId(workout.id), week: week.number }));
    if (!removed && !incoming.length) return week;
    added += incoming.length;
    const workouts = [...kept, ...incoming].sort((a, b) => a.date.localeCompare(b.date));
    const fullyFuture = week.startsOn > today;
    return { ...week, phase: fullyFuture && source ? source.phase : week.phase, objective: fullyFuture && source ? source.objective : week.objective, workouts };
  });
  // Kept and new sessions meet at the boundary: a new quality session never follows or precedes another hard
  // day directly (week boundaries included). Kept workouts are never changed.
  const newIds = new Set(workoutsOf({ ...plan, weeks }).filter((workout) => workout.id.startsWith(tag + "-")).map((workout) => workout.id));
  const flat = weeks.flatMap((week, weekIndex) => week.workouts.map((workout, position) => ({ workout, weekIndex, position })));
  for (let i = 0; i < flat.length; i++) {
    const { workout, weekIndex, position } = flat[i];
    if (!newIds.has(workout.id) || workout.kind !== "quality") continue;
    const neighbours = [flat[i - 1], flat[i + 1]].filter(Boolean).map((entry) => entry!.workout);
    if (neighbours.some((other) => isHardWorkout(other) && Math.abs(dayNumber(other.date) - dayNumber(workout.date)) <= 1)) {
      const softened = soften(workout, plan.profile.distanceKm);
      softened.id = uniqueId(softened.id.replace(new RegExp("^" + tag + "-"), ""));
      weeks[weekIndex].workouts[position] = softened;
      flat[i] = { workout: softened, weekIndex, position };
    }
  }
  for (const [index, week] of weeks.entries()) {
    if (week === plan.weeks[index]) continue;
    week.plannedKm = round1(week.workouts.reduce((sum, workout) => sum + workout.distanceKm, 0));
    const before = plan.weeks[index];
    diffs.push({ number: week.number, startsOn: week.startsOn, beforeKm: before.plannedKm, afterKm: week.plannedKm,
      before: before.workouts.map(label), after: week.workouts.map(label) });
  }
  const keptAll = workoutsOf(plan).filter((workout) => isProtectedWorkout(workout, today, adapted));
  const summary = { from: plan.engineVersion, to: PEKI_ENGINE_VERSION, replaced, added, kept: keptAll.length };
  const nextPlan: PekiPlan = {
    ...plan,
    engineVersion: PEKI_ENGINE_VERSION,
    weeks,
    warnings: fresh.warnings,
    ...(fresh.loadAssessment ? { loadAssessment: fresh.loadAssessment } : {}),
    adjustments: [...plan.adjustments, {
      id: PEKI_UPGRADE_PREFIX + plan.engineVersion + ">" + PEKI_ENGINE_VERSION + ":" + now,
      createdAt: now, reason: "Plan updated to the current PEKI engine after explicit confirmation.", change: JSON.stringify(summary),
    }],
  };
  return {
    ok: true, fromVersion: plan.engineVersion, toVersion: PEKI_ENGINE_VERSION,
    next: { ...state, plan: nextPlan, history: state.history ?? [] },
    kept: {
      total: keptAll.length,
      past: keptAll.filter((workout) => workout.date <= today).length,
      completed: keptAll.filter((workout) => workout.status === "completed").length,
      missed: keptAll.filter((workout) => workout.status === "missed").length,
      linked: keptAll.filter((workout) => workout.linkedActivityId !== undefined).length,
      withFeedback: keptAll.filter((workout) => workout.feedback !== undefined).length,
      adapted: keptAll.filter((workout) => adapted.has(workout.id)).length,
    },
    replaced, added, weeks: diffs,
    undoBecomesUnavailable: plan.adjustments.some((entry) => String(entry.id).startsWith("peki-adapt:")),
  };
}

/** The saved document adds exactly one plan-update entry compared with `previous`. */
export function isPekiPlanUpgrade(previous: SavedPekiState | null, next: SavedPekiState): boolean {
  if (!previous) return false;
  const before = new Set((previous.plan.adjustments ?? []).map((entry) => entry.id));
  return (next.plan.adjustments ?? []).some((entry) => !before.has(entry.id) && String(entry.id).startsWith(PEKI_UPGRADE_PREFIX));
}

/**
 * Save-path validation of a plan update (client side; the draft RPC peki_upgrade_plan in
 * supabase/proposals/ enforces the same rules in the database once approved and applied).
 */
export function validatePekiPlanUpgrade(previous: SavedPekiState, next: SavedPekiState, today: string): PekiUpgradeViolation | null {
  const a = previous.plan, b = next.plan;
  if ((a.planId ?? null) !== (b.planId ?? null) || a.createdAt !== b.createdAt) return "identity_changed";
  if (canonical(a.profile) !== canonical(b.profile)) return "profile_changed";
  if (canonical(previous.history ?? []) !== canonical(next.history ?? [])) return "history_changed";
  const oldAdjustments = a.adjustments ?? [], newAdjustments = b.adjustments ?? [];
  if (newAdjustments.length !== oldAdjustments.length + 1 || canonical(newAdjustments.slice(0, oldAdjustments.length)) !== canonical(oldAdjustments) ||
      !String(newAdjustments.at(-1)?.id).startsWith(PEKI_UPGRADE_PREFIX)) return "adjustments_changed";
  const adapted = adaptedWorkoutIds(a);
  const after = new Map(workoutsOf(b).map((workout) => [workout.id, workout]));
  for (const workout of workoutsOf(a)) {
    if (isProtectedWorkout(workout, today, adapted) && canonical(after.get(workout.id)) !== canonical(workout)) return "protected_workout_changed";
  }
  const seen = new Set<string>();
  const historyIds = new Set((next.history ?? []).flatMap((old) => workoutsOf(old)).map((workout) => workout.id));
  const oldIds = new Set(workoutsOf(a).map((workout) => workout.id));
  for (const workout of workoutsOf(b)) {
    if (seen.has(workout.id)) return "duplicate_workout_id";
    seen.add(workout.id);
    if (workout.date > b.profile.eventDate) return "workout_after_event";
    if (oldIds.has(workout.id)) continue;
    if (historyIds.has(workout.id)) return "duplicate_workout_id";
    if (workout.date <= today || workout.status !== "planned" || workout.feedback !== undefined || workout.linkedActivityId !== undefined) return "new_workout_not_open";
  }
  return null;
}
