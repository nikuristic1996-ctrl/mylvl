import type { PekiPlan, PlannedWorkout } from "../pekiEngine.ts";
import { pekiAddDays, pekiLocalDay } from "../pekiRunEligibility.ts";
import { H, KNOWN_TEMPLATE_VERSIONS, SCIENTIFIC_TEMPLATES_VERSION_P2, type GoalKey } from "./config.ts";
import { isDevelopmentTemplate } from "./developmentLibrary.ts";
import { qualityAnswerOk } from "./qualityEvidence.ts";
import { findVariant, template, totalSeconds, variantsOf, workSeconds } from "./library.ts";
import type { SciSegment } from "./types.ts";

/**
 * Phase 9.5d.5 (Codex review P1): strict structural validation of a complete scientific state document.
 *
 * Runs before every scientific invariant check on the server (Edge Function) and in the client, and is mirrored by
 * `public.peki_scientific_document_errors` in supabase/proposals/peki_scientific_server_9_5d5.sql (defence in depth on
 * every database write path). The earlier invariant check only looked at workouts with `date > today`, so a workout
 * with a missing, null or invalid date skipped every dose check; numeric fields were only checked for finiteness.
 *
 * Bounds are taken from the framework configuration (S4 §5.1/§5.3 via `H`), never invented:
 * - training workouts: duration ≤ the largest absolute long-run time cap of the goal (X level), distance strictly below
 *   the marathon outer barrier and ≤ the goal's largest absolute distance cap, quality work ≤ the X per-workout cap;
 * - segments of the current template version must equal the template variant exactly (no hand-made dose);
 * - kept legacy workouts (from an upgraded 1.x plan) must be protected history and use generic plausibility bounds.
 */
export type DocumentViolation =
  | "document_shape" | "engine_version" | "plan_identity" | "profile_invalid" | "week_invalid" | "workout_shape"
  | "workout_id" | "duplicate_workout_id" | "workout_date" | "workout_outside_plan_window" | "workout_kind" | "workout_status"
  | "workout_link" | "workout_feedback" | "workout_number" | "workout_template" | "workout_segments" | "workout_dose"
  | "legacy_workout_open" | "race_invalid";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const WORKOUT_ID = /^[A-Za-z0-9:._-]{1,180}$/;
const KINDS = new Set(["easy", "quality", "long", "race"]);
const STATUSES = new Set(["planned", "completed", "missed"]);
const RECOVERY = new Set(["fresh", "normal", "tired", "very_tired"]);
const PAIN = new Set(["none", "mild", "affects_workout"]);
const PARTS = new Set(["warmup", "work", "recover", "cooldown", "walk", "easy", "rest", "event"]);
const ZONES = new Set(["walk", "easy", "moderate", "threshold", "fastAerobic", "racePace", "strides", "none", "race"]);
const LOADS = new Set(["low", "moderate", "demanding", "high"]);
const SCI_STATUS = new Set(["active", "provisional", "reviewRequired"]);
const DISTANCES: Record<string, GoalKey> = { "5": "5k", "10": "10k", "21.0975": "hm", "42.195": "m" };
/** Generic plausibility for kept legacy history (1.x workouts were up to 49.1 km, see the 9.5d.1 audit). */
const LEGACY_MAX_KM = 60;
const LEGACY_MAX_MINUTES = 360;
const SEGMENT_MAX_SECONDS = 4 * 3600;

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const finiteNonNegative = (value: unknown, max: number) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max;
const isInt = (value: unknown, min: number, max: number) => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

/** A real calendar date in strict YYYY-MM-DD form (rejects null, 2026-02-30, 2026-6-1, timestamps). */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
const isTimestamp = (value: unknown): value is string => typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value));
const dayList = (value: unknown, allowEmpty: boolean) => Array.isArray(value) && (allowEmpty || value.length > 0) && value.length <= 7 &&
  value.every((d) => isInt(d, 0, 6)) && new Set(value).size === value.length;

export function goalOfDistance(distanceKm: unknown): GoalKey | null {
  return typeof distanceKm === "number" ? DISTANCES[String(distanceKm)] ?? null : null;
}

/** Absolute bounds of one training workout for a goal (from H.longRunAbsoluteCaps / H.qualityTimeCaps). */
export function workoutBounds(goal: GoalKey) {
  const [maxMinutes, maxKm] = H.longRunAbsoluteCaps.value[goal].X;
  return { maxSeconds: maxMinutes * 60, maxKm: Math.min(maxKm, H.marathonTrainingOuterDistanceKm.value - 0.001), maxQualitySeconds: H.qualityTimeCaps.value.X[0] * 60 };
}

/** `quality` (what was run in a quality session) belongs to such a session of a development plan only. */
function feedbackOk(value: unknown, qualitySession = false) {
  if (value === undefined) return true;
  if (!isObject(value)) return false;
  const keys = Object.keys(value);
  if (keys.some((k) => !["rpe", "recovery", "pain", "note", "savedAt"].includes(k) && !(k === "quality" && qualitySession))) return false;
  if (value.quality !== undefined && !qualityAnswerOk(value.quality)) return false;
  return isInt(value.rpe, 1, 10) && RECOVERY.has(String(value.recovery)) && PAIN.has(String(value.pain)) && isTimestamp(value.savedAt) &&
    (value.note === undefined || (typeof value.note === "string" && value.note.length <= 500));
}

function segmentsOk(segments: unknown, race: boolean) {
  if (!Array.isArray(segments) || segments.length === 0 || segments.length > 80) return false;
  return segments.every((s) => isObject(s) && PARTS.has(String(s.part)) && ZONES.has(String(s.zone)) &&
    isInt(s.seconds, race && s.part === "event" ? 0 : 1, SEGMENT_MAX_SECONDS) &&
    Array.isArray(s.rpe) && s.rpe.length === 2 && finiteNonNegative(s.rpe[0], 10) && finiteNonNegative(s.rpe[1], 10) && (s.rpe[0] as number) <= (s.rpe[1] as number) &&
    (s.rep === undefined || isInt(s.rep, 1, 50)));
}

/** Same parsing as revision.ts adaptedWorkoutIds (kept local to avoid an import cycle). */
function adaptedWorkoutIds(plan: PekiPlan): Set<string> {
  const ids = new Set<string>();
  for (const entry of plan.adjustments ?? []) {
    const parts = String((entry as { id?: unknown })?.id ?? "").split(":");
    if (parts[0] === "peki-adapt" && parts.length >= 5) ids.add(parts.slice(3, -1).join(":"));
  }
  return ids;
}

const canonical = (value: unknown): string => JSON.stringify(value, (_key, item) =>
  item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.keys(item).sort().map((k) => [k, item[k]])) : item);

function scientificWorkoutViolation(w: PlannedWorkout, goal: GoalKey, eventDate: string): DocumentViolation | null {
  const s = w.scientific as unknown;
  if (!isObject(s)) return "workout_template";
  let t;
  try { t = template(String(s.templateId)); } catch { return "workout_template"; }
  if (typeof s.templateVersion !== "string") return "workout_template";
  // Package 2B: a unit of the fine library version must be one of its variants (W07 whole minutes); every other version
  // string keeps the previous check against the base library (stored plans of earlier versions stay valid).
  const variantDef = isDevelopmentTemplate(t.id) ? findVariant(t.id, String(s.variant), s.templateVersion)
    : (s.templateVersion === SCIENTIFIC_TEMPLATES_VERSION_P2 ? variantsOf(t.id, SCIENTIFIC_TEMPLATES_VERSION_P2) : t.variants).find((v) => v.key === s.variant);
  if (!variantDef) return "workout_template";
  const race = w.kind === "race";
  if ((t.id === "W24") !== race) return "race_invalid";
  if (!segmentsOk(s.segments, race)) return "workout_segments";
  const segments = s.segments as SciSegment[];
  if ((KNOWN_TEMPLATE_VERSIONS.includes(s.templateVersion) || isDevelopmentTemplate(t.id)) && canonical(segments) !== canonical(variantDef.segments)) return "workout_segments";
  if (!isInt(s.durationSeconds, 0, 24 * 3600) || s.durationSeconds !== totalSeconds(segments)) return "workout_dose";
  if (!isInt(s.qualityWorkSeconds, 0, 24 * 3600) || s.qualityWorkSeconds !== workSeconds(segments)) return "workout_dose";
  if (!LOADS.has(String(s.load)) || !SCI_STATUS.has(String(s.status)) || !Array.isArray(s.reasonCodes) || s.reasonCodes.length > 40 ||
      !s.reasonCodes.every((r) => typeof r === "string" && r.length <= 60)) return "workout_template";
  if (race) {
    if (w.date !== eventDate || s.durationSeconds !== 0) return "race_invalid";
    return null;
  }
  const bounds = workoutBounds(goal);
  if (s.durationSeconds > bounds.maxSeconds || s.qualityWorkSeconds > bounds.maxQualitySeconds) return "workout_dose";
  if (w.distanceKm > bounds.maxKm) return "workout_dose";
  if (w.durationMinutes !== undefined && Math.abs(w.durationMinutes * 60 - s.durationSeconds) > 60) return "workout_dose";
  const band = s.distanceBandKm;
  if (band !== undefined) {
    if (!isObject(band) || !finiteNonNegative(band.min, bounds.maxKm) || !finiteNonNegative(band.max, bounds.maxKm) || (band.min as number) > (band.max as number)) return "workout_dose";
    if (w.distanceKm > (band.max as number) + 0.05) return "workout_dose";
  } else if (w.distanceKm !== 0) return "workout_dose";
  const pace = s.paceBand;
  if (pace !== undefined && (!isObject(pace) || !isInt(pace.min, 120, 1200) || !isInt(pace.max, 120, 1200) || (pace.min as number) > (pace.max as number))) return "workout_number";
  return null;
}

/**
 * Full structural check of a scientific (2.x) state document. `today` is the Europe/Zurich local day of the check.
 * Returns the first violation or null. Never throws, whatever the input.
 */
export function validateScientificDocument(state: unknown, today: string): DocumentViolation | null {
  try {
    if (!isObject(state) || state.schemaVersion !== 1 || !isObject(state.plan) || (state.history !== undefined && !Array.isArray(state.history))) return "document_shape";
    const plan = state.plan as unknown as PekiPlan & Record<string, unknown>;
    if (typeof plan.engineVersion !== "string" || !/^2\.\d+\.\d+$/.test(plan.engineVersion) || !isObject(plan.scientific) ||
        plan.scientific.engineVersion !== plan.engineVersion || !isInt(plan.scientific.revision, 0, 10_000)) return "engine_version";
    if (typeof plan.planId !== "string" || !UUID.test(plan.planId) || !isTimestamp(plan.createdAt)) return "plan_identity";
    const profile = plan.profile as unknown;
    if (!isObject(profile)) return "profile_invalid";
    const goal = goalOfDistance(profile.distanceKm);
    if (!goal || !isCalendarDate(profile.eventDate) || !dayList(profile.trainingDays, false) || !dayList(profile.footballDays ?? [], true) ||
        !dayList(profile.footballMatchDays ?? [], true) || !dayList(profile.otherSportDays ?? [], true) ||
        typeof profile.eventName !== "string" || profile.eventName.length > 120) return "profile_invalid";
    const eventDate = profile.eventDate as string;
    const createdDay = pekiLocalDay(plan.createdAt);
    if (!createdDay) return "plan_identity";
    if (!Array.isArray(plan.weeks) || plan.weeks.length === 0 || plan.weeks.length > 80 || !Array.isArray(plan.adjustments) || !Array.isArray(plan.warnings)) return "document_shape";
    const adapted = adaptedWorkoutIds(plan);
    const ids = new Set<string>();
    let races = 0;
    // Plan window: the Monday-based week of plan creation (an upgraded plan keeps its earlier weeks) up to the event.
    const windowStart = pekiAddDays(createdDay, -7);
    for (const week of plan.weeks as unknown[]) {
      if (!isObject(week) || !isInt(week.number, 1, 200) || !isCalendarDate(week.startsOn) || !Array.isArray(week.workouts) || week.workouts.length > 14) return "week_invalid";
      const weekEnd = pekiAddDays(week.startsOn, 6);
      for (const raw of week.workouts as unknown[]) {
        if (!isObject(raw)) return "workout_shape";
        const w = raw as unknown as PlannedWorkout;
        if (typeof w.id !== "string" || !WORKOUT_ID.test(w.id)) return "workout_id";
        if (ids.has(w.id)) return "duplicate_workout_id";
        ids.add(w.id);
        if (!isCalendarDate(w.date)) return "workout_date";
        if (w.date < week.startsOn || w.date > weekEnd) return "workout_outside_plan_window";
        if (w.date > eventDate) return "workout_outside_plan_window";
        if (!KINDS.has(String(w.kind))) return "workout_kind";
        if (!STATUSES.has(String(w.status))) return "workout_status";
        if (typeof w.title !== "string" || w.title.length > 200 || typeof w.structure !== "string" || w.structure.length > 2000 ||
            typeof w.effort !== "string" || w.effort.length > 200 || typeof w.purpose !== "string" || w.purpose.length > 500) return "workout_shape";
        if (w.linkedActivityId !== undefined && (typeof w.linkedActivityId !== "string" || !WORKOUT_ID.test(w.linkedActivityId) || w.status !== "completed")) return "workout_link";
        if (!feedbackOk(w.feedback, Boolean(plan.scientific.development) && isObject(w.scientific) && (w.scientific.qualityWorkSeconds as number) > 0) || (w.feedback !== undefined && w.status === "planned")) return "workout_feedback";
        if (!finiteNonNegative(w.distanceKm, LEGACY_MAX_KM) || (w.durationMinutes !== undefined && !finiteNonNegative(w.durationMinutes, LEGACY_MAX_MINUTES))) return "workout_number";
        if (w.kind === "race") races += 1;
        if (w.scientific !== undefined) {
          if (w.date < windowStart) return "workout_outside_plan_window";
          const violation = scientificWorkoutViolation(w, goal, eventDate);
          if (violation) return violation;
        } else {
          // Kept 1.x workouts are history: past, done, linked, with feedback or a legacy adaptation. An open future
          // legacy workout in a 2.x plan would escape every scientific dose rule.
          const protectedHistory = w.date <= today || w.status !== "planned" || w.feedback !== undefined || w.linkedActivityId !== undefined || adapted.has(w.id);
          if (!protectedHistory) return "legacy_workout_open";
          if (w.kind === "race") return "race_invalid";
        }
      }
    }
    if (races !== 1) return "race_invalid";
    return null;
  } catch {
    return "document_shape";
  }
}

/** Reasons of the audit entries the regular status actions append (missed, missed undone, self-reported completion). */
export const SAVE_PATH_AUDIT_REASONS: readonly string[] = ["missed", "missed_undone", "keep_plan", "reduce_upcoming", "stop_and_review"];
const AUDIT_KEYS = ["change", "createdAt", "id", "reason"];
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;
/**
 * Save-path rule for the adjustment log of a 2.x plan (mirror of the guard trigger): existing entries stay exactly as
 * they are; one audit entry may be appended together with a workout status change. Its id is a UUID, so it can never
 * look like a reserved `peki-adapt:`, `peki-revision:` or `peki-upgrade:` entry (protected history, undo, upgrade).
 */
export function savePathAdjustmentViolation(oldAdjustments: unknown, newAdjustments: unknown, statusChanged: boolean): "adjustments_changed" | null {
  if (!Array.isArray(oldAdjustments) || !Array.isArray(newAdjustments)) return "adjustments_changed";
  if (newAdjustments.length < oldAdjustments.length || newAdjustments.length > oldAdjustments.length + 1) return "adjustments_changed";
  if (canonical(newAdjustments.slice(0, oldAdjustments.length)) !== canonical(oldAdjustments)) return "adjustments_changed";
  if (newAdjustments.length === oldAdjustments.length) return null;
  const entry = newAdjustments[newAdjustments.length - 1] as unknown;
  if (!statusChanged || !isObject(entry) || canonical(Object.keys(entry).sort()) !== canonical(AUDIT_KEYS)) return "adjustments_changed";
  if (typeof entry.id !== "string" || !UUID.test(entry.id) || !isTimestamp(entry.createdAt) || !ISO_TIMESTAMP.test(entry.createdAt) ||
      typeof entry.reason !== "string" || !SAVE_PATH_AUDIT_REASONS.includes(entry.reason) ||
      typeof entry.change !== "string" || entry.change.length > 2000) return "adjustments_changed";
  return null;
}
