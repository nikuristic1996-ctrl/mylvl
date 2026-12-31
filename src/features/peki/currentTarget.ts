import type { AdaptiveSnapshot } from "../../../shared/domain/peki/pekiAdaptation.ts";
import type { PekiPlan, PlannedWorkout } from "../../../shared/domain/peki/pekiEngine.ts";

/**
 * The target that applies to a session now. Every view reads it from here. Pure and read-only.
 *
 * An adjustment of the earlier engine eases a tempo session by replacing its effort only; kind, title, text and a stored
 * tempo pace stay in the plan (the database accepts a new pace from `refresh_pace` alone). The effort is therefore what
 * tells the current session; a pace of the former tempo session is no target any more.
 */
type Band = { min: number; max: number };
type Snapshot = Partial<Pick<AdaptiveSnapshot, "effort" | "paceSecondsPerKm">>;
export type PaceChange = { before: Snapshot; after: Snapshot };

const object = (x: unknown): x is Record<string, unknown> => Boolean(x) && typeof x === "object" && !Array.isArray(x);
/** Same limits as the database: 2:00–30:00 min/km. Anything else is an unknown pace. */
export function validBand(value: unknown): Band | null {
  if (!object(value)) return null;
  const { min, max } = value;
  return typeof min === "number" && typeof max === "number" && min >= 120 && max <= 1800 && min <= max ? { min, max } : null;
}
const same = (a: unknown, b: unknown) => { const x = validBand(a), y = validBand(b); return x?.min === y?.min && x?.max === y?.max; };
/** Every stored tempo effort names RPE 6–7; the efforts of an adjustment ("Easy …", "Rest …") name none. */
const isFasterEffort = (effort: unknown) => typeof effort === "string" && Number(/RPE\s*(\d+)/.exec(effort)?.[1] ?? 0) >= 5;
const ADJUSTED_EFFORT = /^(Easy conversational effort; (defer|stop|consider)|Rest and reassess)/;

/** A tempo session of the earlier engine that is now an easy run or rest. */
export const isEased = (w: Pick<PlannedWorkout, "kind" | "effort" | "scientific">) => w.kind === "quality" && !w.scientific && !isFasterEffort(w.effort);
/** Effort to show where no pace applies, because an adjustment replaced the usual text with its RPE. */
export const adjustedEffort = (w: Pick<PlannedWorkout, "kind" | "effort" | "scientific">): string | null => isEased(w) || ADJUSTED_EFFORT.test(w.effort) ? w.effort : null;

/** Stored adjustments of one session; their ids carry the id of the session. */
export function paceChanges(plan: Pick<PekiPlan, "adjustments"> | null | undefined, workoutId: string): PaceChange[] {
  return (plan?.adjustments ?? []).filter((a) => a.id.includes(`:${workoutId}:`)).flatMap((a) => {
    try { const c: unknown = JSON.parse(a.change); return object(c) && object(c.before) && object(c.after) ? [{ before: c.before, after: c.after }] : []; } catch { return []; }
  });
}
/** A pace of an eased session counts only when the easing itself set it; one that was merely carried along does not. */
const setByEasing = (pace: Band, changes: readonly PaceChange[]) => changes.some(({ before, after }) =>
  after.effort !== before.effort && !isFasterEffort(after.effort) && same(after.paceSecondsPerKm, pace) && !same(before.paceSecondsPerKm, pace));

/** The stored pace, when it belongs to the session as it is now. */
export function storedPace(w: Pick<PlannedWorkout, "kind" | "effort" | "scientific" | "paceSecondsPerKm">, changes: readonly PaceChange[] = []): Band | null {
  const pace = validBand(w.paceSecondsPerKm);
  return pace && (!isEased(w) || setByEasing(pace, changes)) ? pace : null;
}
/** The range of a scientific session: a range for faster running needs a faster section. */
export function sessionBand(w: Pick<PlannedWorkout, "scientific">) {
  const s = w.scientific, band = s?.paceBand;
  if (!s || !band || !validBand(band)) return undefined;
  return s.segments.some((x) => x.part === "work") || ["easy", "recovery", "long"].includes(band.zone) ? band : undefined;
}

/** Pace of a stored snapshot by the same rule: what applied before the change, and what applies after it. */
export function snapshotPaces(before: Record<string, unknown> | null, after: Record<string, unknown> | null, known?: Pick<PlannedWorkout, "id" | "kind"> | null, plan?: Pick<PekiPlan, "adjustments"> | null): { before: Band | null; after: Band | null } {
  const own: PaceChange[] = before && after ? [{ before, after }] : [], changes = [...(known ? paceChanges(plan, known.id) : []), ...own];
  const pace = (x: Record<string, unknown> | null) => {
    const effort = typeof x?.effort === "string" ? x.effort : "";
    // Without the session itself, a former tempo effort or an effort without RPE stands for a tempo session.
    const kind = isFasterEffort(before?.effort) ? "quality" : known?.kind ?? (/RPE/.test(effort) ? "easy" : "quality");
    return x ? storedPace({ kind, effort, scientific: undefined, paceSecondsPerKm: validBand(x.paceSecondsPerKm) ?? undefined }, changes) : null;
  };
  return { before: pace(before), after: pace(after) };
}
