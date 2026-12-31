import { formatLocaleDate, formatShortDuration, getActiveLocale } from "../../i18n/i18n";
import { localizePekiWorkoutText } from "../../i18n/pekiCopy";
import { tt, type TrainingTextKey } from "../../i18n/pekiTrainingCopy";
import type { PekiPlan, PlannedWorkout } from "../../../shared/domain/peki/pekiEngine.ts";
import { displayPlannedKm, formatKm } from "./pekiDisplay";
import { paceBandText } from "./scientificDisplay";
import { snapshotPaces } from "./currentTarget.ts";

/** One session of a stored plan change: its name and only the values that really differ. */
export type ChangedUnit = { title: string; fields: Array<{ key: TrainingTextKey; before: string | null; after: string | null }>; state: "changed" | "dropped" | "added" };
type Snapshot = Record<string, unknown>;
const isObject = (x: unknown): x is Snapshot => Boolean(x) && typeof x === "object" && !Array.isArray(x);
const text = (value: unknown) => typeof value === "string" && value ? localizePekiWorkoutText(value, getActiveLocale() === "de-CH" ? "de" : "en") : null;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayText = (value: unknown) => typeof value === "string" && DAY.test(value) ? formatLocaleDate(value + "T00:00:00Z", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) : null;
const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;

function fields(before: Snapshot | null, after: Snapshot | null, known?: PlannedWorkout, plan?: PekiPlan | null): ChangedUnit["fields"] {
  const estimated = isObject(before?.scientific) || isObject(after?.scientific);
  const km = (x: Snapshot | null, other: Snapshot | null) => {
    const value = number(x?.distanceKm), next = number(other?.distanceKm);
    if (value === null) return null;
    // A change below the display step keeps the exact value visible (same rule as snapshotText).
    return (estimated ? "≈ " : "") + formatKm(estimated || next !== null && next !== value && displayPlannedKm(next) === displayPlannedKm(value) ? value : displayPlannedKm(value));
  };
  const minutes = (x: Snapshot | null) => { const value = number(x?.durationMinutes); return value === null ? null : formatShortDuration(value); };
  const paces = snapshotPaces(before, after, known, plan);
  const rows: ChangedUnit["fields"] = [
    { key: "fieldSession", before: text(before?.title), after: text(after?.title) }, { key: "fieldDate", before: dayText(before?.date), after: dayText(after?.date) },
    { key: "fieldDuration", before: minutes(before), after: minutes(after) }, { key: "fieldDistance", before: km(before, after), after: km(after, before) },
    { key: "fieldPace", before: paces.before && paceBandText(paces.before), after: paces.after && paceBandText(paces.after) }, { key: "fieldEffort", before: text(before?.effort), after: text(after?.effort) },
  ];
  return rows.filter((row) => row.before !== row.after);
}
/** The planned session a snapshot belongs to: by id, else the only session of that day. */
function sessionOf(unit: Snapshot, plan: PekiPlan | null | undefined, workoutId?: unknown): PlannedWorkout | undefined {
  const all = plan?.weeks.flatMap((w) => w.workouts) ?? [], sameDay = all.filter((w) => w.date === unit.date);
  return all.find((w) => w.id === (workoutId ?? unit.id)) ?? (sameDay.length === 1 ? sameDay[0] : undefined);
}
/** Name of a session: its stored title, else the only session the plan has on that day, else the day. */
function nameOf(unit: Snapshot, plan: PekiPlan | null | undefined, workoutId?: unknown): string {
  const known = sessionOf(unit, plan, workoutId);
  const title = text(unit.title) ?? (known ? text(known.title) : null), day = dayText(unit.date);
  return [title ?? tt("session"), day].filter(Boolean).join(" · ");
}
/** Automatic adjustment of the earlier engine: one session, both stored snapshots. */
export function snapshotUnit(before: Snapshot, after: Snapshot, plan: PekiPlan | null | undefined, workoutId?: unknown): ChangedUnit {
  return { title: nameOf(after.date ? { ...after, title: before.title } : before, plan, workoutId), fields: fields(before, after, sessionOf(after.date ? after : before, plan, workoutId), plan), state: "changed" };
}
/** Confirmed plan check: the stored sessions before and after, paired by id, then by day. */
export function revisionUnits(before: unknown, after: unknown): ChangedUnit[] {
  const old = (Array.isArray(before) ? before : []).filter(isObject), next = (Array.isArray(after) ? after : []).filter(isObject), used = new Set<Snapshot>();
  const named = (x: Snapshot) => Boolean(x.title || x.date);
  const partner = (x: Snapshot) => next.find((y) => !used.has(y) && x.id !== undefined && y.id === x.id) ?? next.find((y) => !used.has(y) && x.date !== undefined && y.date === x.date);
  const units = old.filter(named).map((x): ChangedUnit => { const y = partner(x); if (y) used.add(y); return { title: nameOf(x, null), fields: y ? fields(x, y) : [], state: y ? "changed" : "dropped" }; });
  return [...units, ...next.filter((y) => !used.has(y) && named(y) && (y.date || y.id) && !old.some((x) => !named(x))).map((y): ChangedUnit => ({ title: nameOf(y, null), fields: [], state: "added" }))];
}
