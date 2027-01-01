import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan, PlannedWorkout, TrainingWeek } from "../pekiEngine.ts";
import { trainingOnlyLink, pekiAddDays, pekiLocalDay, pekiMondayOf } from "../pekiRunEligibility.ts";
import { H } from "./config.ts";
import { toleratedQualityUnits } from "./observation.ts";
import { negativeFeedback } from "./protection.ts";

/**
 * B-4: the same performance is the basis of at most one progression.
 *
 * Mechanism (spec §9, identity N-1 = completed plan workout id, consumption marker M-1 = change entry, no migration):
 * every confirmed growth revision (progress_quality, progress_long) records the workout ids it was based on in its
 * change entry (`"evidence":{"kind","templateId"?,"units":[…]}`). Consumed = the union of these records over all revision
 * entries of the plan. The entries are append-only and covered by the CAS digest, so a new request id, a repeated
 * refresh/confirm or a parallel request cannot reuse a record (the second confirm of the same base state is stale).
 * An undo does not release evidence (the original entry stays). Only new completed, tolerated units count again.
 *
 * Revision entries written before B-4 carry no record: their growth units are reconstructed conservatively (every
 * qualifying unit up to the entry day counts as consumed). No progression rate, minimum or threshold is added: the
 * criteria are exactly those of adapt.ts step 4 (H.toleranceWindowDays, H.progressAfterToleratedOccurrences).
 */
/** Package 2B: "beginner" records the completed units of the tolerated weeks a confirmed beginner step was based on. */
/** Package 3: "progression" records the completed units of the tolerated weeks a confirmed progression step was based on. */
export type GrowthEvidence = { kind: "quality" | "long" | "beginner" | "progression"; templateId?: string; units: string[] };

/** Same prefix as revision.ts REVISION_PREFIX (kept local to avoid an import cycle). */
const REVISION_ENTRY = "peki-revision:";
const GROWTH_CODES = ["QUALITY_PROGRESSION_CANDIDATE", "LONG_RUN_STEP_CANDIDATE"];
const workoutsOf = (plan: PekiPlan) => (plan.weeks ?? []).flatMap((week) => week.workouts ?? []);

/** Tolerated long runs as in adapt.ts step 4: completed, with non-negative feedback, in the tolerance window. */
export function toleratedLongUnits(plan: PekiPlan, today: string): PlannedWorkout[] {
  const from = pekiAddDays(today, -H.toleranceWindowDays.value + 1);
  return workoutsOf(plan).filter((w) => w.kind === "long" && w.status === "completed" && w.date >= from && w.date <= today && w.feedback && !negativeFeedback(w));
}

export const isGrowthUnit = (w: PlannedWorkout | null | undefined) => Boolean(w?.scientific?.reasonCodes.some((c) => GROWTH_CODES.includes(c)));

export function parseEvidence(change: string): { evidence?: GrowthEvidence; after: PlannedWorkout[]; undo: boolean } | null {
  try {
    const c = JSON.parse(change) as { evidence?: GrowthEvidence; after?: PlannedWorkout[]; undo?: unknown };
    const e = c.evidence;
    const valid = e && (e.kind === "quality" || e.kind === "long" || e.kind === "beginner" || e.kind === "progression") && Array.isArray(e.units) && e.units.every((u) => typeof u === "string");
    return { evidence: valid ? e : undefined, after: Array.isArray(c.after) ? c.after : [], undo: c.undo !== undefined };
  } catch { return null; }
}

/** Workout ids already used as the basis of a confirmed progression in this plan. */
export function consumedEvidence(plan: PekiPlan): Set<string> {
  const consumed = new Set<string>();
  const all = workoutsOf(plan);
  for (const entry of plan.adjustments ?? []) {
    if (!String(entry.id).startsWith(REVISION_ENTRY)) continue;
    const parsed = parseEvidence(entry.change);
    if (!parsed || parsed.undo) continue;
    if (parsed.evidence) { for (const id of parsed.evidence.units) consumed.add(id); continue; }
    // Entry before B-4: reconstruct conservatively from its growth units.
    const day = pekiLocalDay(entry.createdAt) ?? "9999-12-31";
    for (const g of parsed.after.filter(isGrowthUnit)) {
      const longStep = g.scientific!.reasonCodes.includes("LONG_RUN_STEP_CANDIDATE");
      for (const w of all) {
        if (w.status !== "completed" || w.date > day) continue;
        if (longStep ? w.kind === "long" : w.scientific?.templateId === g.scientific!.templateId) consumed.add(w.id);
      }
    }
  }
  return consumed;
}

/** Fresh (unconsumed) tolerated quality units and long runs on `today`. */
export function freshEvidence(plan: PekiPlan, today: string, activities: Activity[] = []) {
  const consumed = consumedEvidence(plan);
  const quality = toleratedQualityUnits(plan, today, activities);
  const longs = toleratedLongUnits(plan, today).filter((w) => !trainingOnlyLink(w.linkedActivityId, activities));
  return { consumed, quality, longs, freshQuality: quality.filter((w) => !consumed.has(w.id)), freshLongs: longs.filter((w) => !consumed.has(w.id)) };
}

/**
 * The first Monday whose weeks may be the reason of a further reduction: weeks before the last confirmed reduction
 * (Package 2 `lower`/`interruption`, Package 3 `reduce` or one run less) were already answered by it. Read from the
 * append-only entries by Package 2 and Package 3 alike, nothing is stored. A re-plan starts next Monday, so the week of
 * the confirmation still ran under the old dose and does not count either.
 */
export function reductionAnsweredUntil(plan: PekiPlan): string | null {
  let from: string | null = null;
  for (const entry of plan.adjustments ?? []) {
    if (!String(entry.id).startsWith(REVISION_ENTRY)) continue;
    let c: { decision?: unknown; effectiveFrom?: unknown; doseBefore?: { runs?: number }; doseAfter?: { runs?: number } };
    try { c = JSON.parse(entry.change); } catch { continue; }
    const fewer = c?.decision === "change_frequency" && (c.doseAfter?.runs ?? 0) < (c.doseBefore?.runs ?? 0);
    if ((c?.decision === "lower" || c?.decision === "interruption" || c?.decision === "reduce" || fewer) && typeof c.effectiveFrom === "string" && (!from || c.effectiveFrom > from)) from = c.effectiveFrom;
  }
  return from;
}

/** A deload, taper or race week: never a regular training week (no evidence for a Package 3 step, never grows). */
export function isProtectedWeek(plan: PekiPlan, monday: string, container?: TrainingWeek): boolean {
  const c = container ?? plan.weeks.find((w) => pekiMondayOf(w.startsOn) === monday);
  const taperFrom = plan.scientific?.phases.find((p) => p.phase === "taper")?.from ?? plan.profile.eventDate;
  return Boolean(c?.scientific?.deload || c?.phase === "taper" || c?.phase === "race" || pekiAddDays(monday, 6) >= taperFrom
    || workoutsOf(plan).some((w) => pekiMondayOf(w.date) === monday && (w.kind === "race" || (w.scientific?.reasonCodes ?? []).some((r) => r === "DELOAD_WEEK" || r === "TAPER_PROTECT"))));
}

/**
 * Whether a growth step is really in the plan: in the next regular weeks (at most three from `from`) the highest value of
 * its axis (long run, week minutes, runs) is above the plan before the step. A step that only raises the stored dose
 * consumes evidence and time without a training effect; the decision skips it and the server refuses it.
 */
export function stepReachesPlan(before: PekiPlan, after: PekiPlan, from: string, axis: "long" | "volume" | "frequency"): boolean {
  const highest = (plan: PekiPlan) => {
    const mondays = [...new Set(workoutsOf(plan).filter((w) => w.date >= from).map((w) => pekiMondayOf(w.date)))].sort().filter((m) => !isProtectedWeek(plan, m)).slice(0, 3);
    return Math.max(0, ...mondays.map((m) => {
      const ws = workoutsOf(plan).filter((w) => w.scientific && w.kind !== "race" && pekiMondayOf(w.date) === m);
      return axis === "frequency" ? ws.length : (axis === "long" ? ws.filter((w) => w.kind === "long") : ws).reduce((s, w) => s + w.scientific!.durationSeconds, 0);
    }));
  };
  return highest(after) > highest(before);
}

/**
 * Frequency evidence (P1 finding of the final review), separate from the general training tolerance (SW-P3-11): one more
 * run per week rests only on weeks in which the previous frequency was really run – every planned unit completed and
 * tolerated, and not fewer units than the current dose has. A missed unit stays a normal deviation for every other axis.
 * `weeks`: the latest `need` complete regular weeks since `from`; `ok`: there are `need` of them and all are full;
 * `shortfall`: at least one of them is not. Used by the decision (package3.ts) and the server validation (revision.ts).
 */
export function frequencyEvidence(plan: PekiPlan, input: { today: string; from: string; runs: number; need: number }): { ok: boolean; shortfall: boolean; weeks: string[] } {
  const weeks: string[] = [];
  let shortfall = false, fewer = false;
  for (let m = pekiAddDays(pekiMondayOf(input.today), -7); m >= input.from && weeks.length < input.need; m = pekiAddDays(m, -7)) {
    if (isProtectedWeek(plan, m)) continue;
    const units = workoutsOf(plan).filter((w) => w.scientific && w.kind !== "race" && pekiMondayOf(w.date) === m);
    if (!units.length || !units.every((w) => w.status === "completed" && w.feedback && !negativeFeedback(w))) shortfall = true;
    if (units.length < input.runs) fewer = true;
    weeks.push(m);
  }
  return { ok: weeks.length >= input.need && !shortfall && !fewer, shortfall, weeks };
}
