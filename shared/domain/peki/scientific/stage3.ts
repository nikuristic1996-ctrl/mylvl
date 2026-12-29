import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan, PekiReadiness, PlannedWorkout } from "../pekiEngine.ts";
import { pekiAddDays, pekiLocalDay, pekiMondayOf } from "../pekiRunEligibility.ts";
import { H, scientificPolicyStatus, type ScientificContext } from "./config.ts";
import { isProtectedWeek } from "./evidence.ts";
import { storedBasis } from "./package2Core.ts";
import { negativeFeedback } from "./protection.ts";

/**
 * Load model, stage 3 (docs/scientific-training/CP_SCIENTIFIC_LOAD_MODEL_STAGE3_PROPOSAL.md).
 *
 * NOTHING HERE IS ACTIVE, except the plain reading of a break (`lastBreak`, `breakReasonHealthy`). The rules are Coach Peki
 * drafts without a sports-science or medical approval: no approval is documented, and while STAGE3_DRAFT.status is "draft"
 * only a synthetic `test_only` context can evaluate them – production and the pilot always get `undefined` (stage 2).
 *
 *  SW-S3-1            small weeks: the week limit follows the runner's own weeks (+10 min) instead of a flat 75 min.
 *  SW-S3-2 + MED-S3-2 rebuild after a healthy break by successful units, week and long run together, one limit per step.
 *  SW-S3-3            long-run steps of at least 3 min; the distance limit is computed with the runner's own pace.
 *  SW-S3-4 + MED-S3-1 small volumes: one single 5-min step where 5 % is below one library unit – the larger the step
 *                     relative to the week, the longer the stabilisation before it. No minimum load. Below three runs per week
 *                     the third easy run comes before quality; a lost long run starts again from a tolerated 30-min run.
 */
export type S3ApprovalId = "SW-S3-1" | "SW-S3-2" | "SW-S3-3" | "SW-S3-4" | "MED-S3-1" | "MED-S3-2";
export const S3_ALL_APPROVALS: readonly S3ApprovalId[] = ["SW-S3-1", "SW-S3-2", "SW-S3-3", "SW-S3-4", "MED-S3-1", "MED-S3-2"];
export const STAGE3_DOCUMENTED_APPROVALS: ReadonlySet<S3ApprovalId> = new Set<S3ApprovalId>();
export const STAGE3_DRAFT = Object.freeze({
  status: "draft" as "draft" | "approved",
  /** SW-S3-1: up to `topMinutes` a week may be `stepMinutes` longer than the highest of the last four; above it +10 %. */
  smallWeek: { stepMinutes: 10, topMinutes: 75 },
  /** SW-S3-2/MED-S3-2: healthy break of 14–35 days. */
  rebuild: {
    maxDays: 35,
    /** Share of the earlier load in the first weeks: up to 21 days / longer. Never more than `startMinutes`. */
    startShare: { short: 0.5, long: 0.35, shortDays: 21 }, startMinutes: 90, startLong: 45, smallStart: 40,
    /** One step: week at most +20 % (small weeks +10 min); long run at most +20 % and +10 min (at least +5 min). */
    stepRatio: 1.2, weekStepMinutes: 10, longStep: { min: 5, max: 10 },
    /** Successful units per step (fewer when the week holds fewer runs); a unit counts from 80 % of its minutes. */
    unitsPerStep: 3, successShare: 0.8,
    /** No quality before the second step. A second week with negative feedback ends the rebuild (existing rules). */
    qualityFromStep: 2, maxSetbacks: 2,
  },
  /** SW-S3-3 */
  minLongStep: 3,
  /** SW-S3-4/MED-S3-1: tolerated weeks before a 5-min step above +5 %: up to +10 % / above. */
  stable: { stepMinutes: 5, weeks: { upTo10: 3, above10: 4 }, maxUnitMinutes: 35, longFromEasy: 30, minRuns: 3, deviation: { ratio: 1.05, minutes: 1 } },
});

export type Stage3Context = { scientific: ScientificContext; approvals?: ReadonlySet<S3ApprovalId> };
/** Rules open for one request. `healthyBreak`: the runner names a healthy reason in this very request (false: takes it back). */
export type Stage3Rules = Readonly<{ small: boolean; rebuild: boolean; steps: boolean; stable: boolean; healthyBreak?: boolean }>;
export function stage3Rules(ctx: Stage3Context | undefined, healthyBreak?: boolean): Stage3Rules | undefined {
  if (!ctx || !scientificPolicyStatus(ctx.scientific).active || (STAGE3_DRAFT.status === "draft" && ctx.scientific.mode !== "test_only")) return undefined;
  const docs = ctx.approvals ?? STAGE3_DOCUMENTED_APPROVALS, has = (...ids: S3ApprovalId[]) => ids.every((id) => docs.has(id));
  const rules = { small: has("SW-S3-1"), rebuild: has("SW-S3-2", "MED-S3-2"), steps: has("SW-S3-3"), stable: has("SW-S3-4", "MED-S3-1") };
  return Object.values(rules).some(Boolean) ? { ...rules, ...(healthyBreak === undefined ? {} : { healthyBreak }) } : undefined;
}

// ---------------------------------------------------------------------------------------------------------------
// Break and its reason (not gated: reading only)
// ---------------------------------------------------------------------------------------------------------------
export const BREAK_REASONS = ["everyday", "illness", "injury", "other", "unspecified"] as const;
export type BreakReason = typeof BREAK_REASONS[number];
export const isBreakReason = (v: unknown): v is BreakReason => BREAK_REASONS.includes(v as BreakReason);
/**
 * Only holidays, everyday life or lack of time is a healthy break, and only without a complaint, an illness or an open
 * health entry in the same check-in. Every other or missing answer keeps the careful return.
 */
export const breakReasonHealthy = (reason: BreakReason | undefined, r?: PekiReadiness) => reason === "everyday" && !r?.warningSigns && !r?.medicalStop
  && (r?.complaints ?? "none") === "none" && (r?.illness ?? "none") === "none" && !r?.guard?.stop && !r?.guard?.hold && !r?.guard?.returnPhase;

const dayDiff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export type TrainingBreak = { lastRun: string; back?: string; days: number };
/** Latest gap of at least H.interruptionReviewDays.noOldQuality days without a run that reaches into the plan. */
export function lastBreak(plan: PekiPlan, activities: Activity[], today: string): TrainingBreak | null {
  if (!plan.scientific) return null;
  const days = [...new Set(activities.filter((a) => String(a.type).toLowerCase() === "running" && a.duration > 0 && !a.demo && a.validationStatus !== "rejected")
    .map((a) => pekiLocalDay(a.date)).filter((d): d is string => d !== undefined && d !== null && d <= today))].sort();
  let found: TrainingBreak | null = null;
  days.forEach((day, i) => {
    const next = days[i + 1] ?? today;
    if (next > plan.scientific!.today && dayDiff(day, next) >= H.interruptionReviewDays.value.noOldQuality) found = { lastRun: day, ...(days[i + 1] ? { back: days[i + 1] } : {}), days: dayDiff(day, next) };
  });
  return found;
}
/** The break that still shapes the training: running since then has not resumed, or for at most 28 days. */
export function relevantBreak(plan: PekiPlan, activities: Activity[], today: string): TrainingBreak | null {
  const gap = lastBreak(plan, activities, today);
  return gap && (!gap.back || gap.back > pekiAddDays(today, -28)) ? gap : null;
}
/**
 * Note of this request for the plan change. true: healthy reason. false: an earlier healthy answer for the same break is
 * corrected to illness, injury or another reason. undefined: nothing to note – the reason itself is never stored.
 */
export function breakNote(plan: PekiPlan, activities: Activity[], today: string, reason: BreakReason | undefined, readiness?: PekiReadiness): boolean | undefined {
  const gap = reason === undefined ? null : relevantBreak(plan, activities, today);
  if (!gap) return undefined;
  if (breakReasonHealthy(reason, readiness)) return true;
  return reason !== "everyday" && reason !== "unspecified" && notedHealthy(notesSince(plan, gap.lastRun)) ? false : undefined;
}
const notedHealthy = (notes: RevisionNote[]) => notes.map((n) => n.healthyBreak).filter((v) => typeof v === "boolean").at(-1) === true;
type RevisionNote = { healthyBreak?: unknown; rebuild?: { finished?: unknown }; basisBefore?: { level?: string } };
/** Confirmed plan changes since the last run before the break (append-only entries, oldest first). */
const notesSince = (plan: PekiPlan, day: string): RevisionNote[] => (plan.adjustments ?? []).filter((a) => String(a.id).startsWith("peki-revision:") && (pekiLocalDay(a.createdAt) ?? "") > day)
  .sort((a, b) => a.createdAt.localeCompare(b.createdAt)).flatMap((a) => { try { return [JSON.parse(a.change) as RevisionNote]; } catch { return []; } });

// ---------------------------------------------------------------------------------------------------------------
// SW-S3-1 and SW-S3-4: small weeks
// ---------------------------------------------------------------------------------------------------------------
/** Highest allowed current week after `highest` minutes in the last four weeks; an upper limit, never a target. */
export const smallWeekLimit = (highest: number, ratio: number) => Math.max(highest * ratio, Math.min(STAGE3_DRAFT.smallWeek.topMinutes, highest + STAGE3_DRAFT.smallWeek.stepMinutes));
/** Tolerated weeks needed before the week may rise from `weekly` to `after`. A load carried before needs no longer series. */
export function stableWeeksRequired(weekly: number, after: number, earlier: number, need: number): number {
  const ratio = after / weekly, S = STAGE3_DRAFT.stable.weeks;
  return ratio <= H.weeklyEnvelopeReviewRatio.value + 0.002 || after <= earlier + 1e-6 ? need : Math.max(need, ratio <= 1.10 + 1e-9 ? S.upTo10 : S.above10);
}
const unitsOf = (plan: PekiPlan) => plan.weeks.flatMap((w) => w.workouts).filter((w) => w.scientific && w.kind !== "race");
const minutesOf = (w: PlannedWorkout) => w.scientific!.durationSeconds / 60;
/** Weekly minutes carried at least twice in this plan without negative feedback (orientation, never a dose). */
export function carriedBefore(plan: PekiPlan): number {
  const weeks = new Map<string, number>(), bad = new Set<string>();
  for (const w of unitsOf(plan)) {
    const m = pekiMondayOf(w.date);
    if (w.feedback && negativeFeedback(w)) bad.add(m);
    if (w.status === "completed" && w.feedback) weeks.set(m, (weeks.get(m) ?? 0) + minutesOf(w));
  }
  return [...weeks].filter(([m]) => !bad.has(m)).map(([, v]) => v).sort((a, b) => b - a)[1] ?? 0;
}
/** MED-S3-1: a planned short unit run as planned, at most 5 min longer than the longest run of the 30 days before it. */
export function smallStepAsPlanned(unit: PlannedWorkout | undefined, ranMinutes: number, longestBefore: number): boolean {
  const S = STAGE3_DRAFT.stable;
  if (!unit?.scientific || unit.status !== "completed" || negativeFeedback(unit)) return false;
  const planned = minutesOf(unit);
  return planned <= S.maxUnitMinutes && planned <= longestBefore + S.stepMinutes + S.deviation.minutes && ranMinutes <= planned * S.deviation.ratio + S.deviation.minutes;
}

// ---------------------------------------------------------------------------------------------------------------
// SW-S3-2 + MED-S3-2: rebuild after a healthy break
// ---------------------------------------------------------------------------------------------------------------
const R = STAGE3_DRAFT.rebuild;
export const rebuildWeekStep = (week: number) => Math.max(week * R.stepRatio, week + R.weekStepMinutes);
export const rebuildLongStep = (long: number) => long + Math.max(R.longStep.min, Math.min(R.longStep.max, long * (R.stepRatio - 1)));
const times = (n: number, f: (v: number) => number, v: number) => { for (let i = 0; i < n; i += 1) v = f(v); return v; };
export type Rebuild = {
  returned: boolean; steps: number; longSteps: number;
  /** Load for the weeks from the next Monday. */
  weekly: number; long: number;
  /** Limits of the current week: one step above what was really carried since the return (undefined before the return). */
  weekLimit?: number; longLimit?: number;
  quality: boolean; finished: boolean;
  /** Level of the plan before the break. */
  level?: string;
};
/**
 * COMPUTED from runs, feedback and confirmed changes, never stored. null: the existing rules apply – no healthy reason
 * confirmed, a break of more than 35 days, pain, repeated negative feedback, or the rebuild is complete.
 *
 * One step needs three successful units (completed, rated without negative feedback, at least 80 % of the minutes), not a
 * faultless calendar week: a missed unit only delays. At most one step per week, lighter weeks give none, a week with
 * negative feedback takes one step back. The week is planned seven days ahead; it is never more than two steps, and the
 * current week never more than one step above the highest week and long run really carried since the return.
 */
export function rebuildOf(plan: PekiPlan, activities: Activity[], today: string, s3?: Stage3Rules): Rebuild | null {
  if (!s3?.rebuild || !plan.scientific) return null;
  const gap = lastBreak(plan, activities, today);
  if (!gap || gap.days > R.maxDays) return null;
  const notes = notesSince(plan, gap.lastRun);
  if (!(s3.healthyBreak ?? notedHealthy(notes)) || notes.some((n) => n.rebuild?.finished === true)) return null;
  const level = notes.find((n) => n.rebuild)?.basisBefore?.level;
  const units = unitsOf(plan), badWeek = new Set(units.filter((w) => w.feedback && negativeFeedback(w)).map((w) => pekiMondayOf(w.date)));
  const runs = activities.filter((a) => String(a.type).toLowerCase() === "running" && a.duration > 0).map((a) => ({ id: a.id, day: pekiLocalDay(a.date) ?? "", minutes: a.duration })).filter((r) => r.day && r.day <= today);
  // Earlier load: week and long run carried at least twice in the eight weeks before the break, never above the stored basis.
  const weeks = new Map<string, number>(), longs: number[] = [];
  for (const r of runs) if (r.day <= gap.lastRun && r.day >= pekiAddDays(gap.lastRun, -56) && !badWeek.has(pekiMondayOf(r.day))) { const m = pekiMondayOf(r.day); weeks.set(m, (weeks.get(m) ?? 0) + r.minutes); longs.push(r.minutes); }
  const twice = (v: number[]) => v.sort((a, b) => b - a)[1] ?? v[0] ?? 0, basis = storedBasis(plan);
  const earlierWeek = Math.min(basis.weeklyMinutes ?? Infinity, twice([...weeks.values()])), earlierLong = Math.min(basis.d30Minutes ?? Infinity, twice(longs));
  if (!(earlierWeek > 0)) return null;
  const share = gap.days <= R.startShare.shortDays ? R.startShare.short : R.startShare.long;
  const start = Math.min(earlierWeek, R.startMinutes, Math.max(R.smallStart, share * earlierWeek)), startLong = Math.min(earlierLong, R.startLong);
  const base = { ...(level ? { level } : {}) };
  if (!gap.back) return { ...base, returned: false, steps: 0, longSteps: 0, weekly: start, long: startLong, quality: false, finished: false };
  const byId = new Map(runs.map((r) => [r.id, r]));
  let steps = 0, longSteps = 0, open = 0, setbacks = 0, highest = 0, longest = 0;
  for (let m = pekiMondayOf(gap.back); pekiAddDays(m, 7) <= today; m = pekiAddDays(m, 7)) {
    const week = units.filter((w) => pekiMondayOf(w.date) === m);
    if (week.some((w) => w.feedback?.pain && w.feedback.pain !== "none")) return null;
    if (badWeek.has(m)) {
      setbacks += 1; open = 0; steps = Math.max(0, steps - 1); longSteps = Math.max(0, longSteps - 1);
      if (setbacks >= R.maxSetbacks) return null;
      continue;
    }
    const good = week.filter((w) => w.status === "completed" && w.feedback && (byId.get(w.linkedActivityId ?? "")?.minutes ?? 0) >= R.successShare * minutesOf(w));
    highest = Math.max(highest, runs.filter((r) => pekiMondayOf(r.day) === m).reduce((s, r) => s + r.minutes, 0));
    longest = Math.max(longest, ...good.map((w) => Math.min(byId.get(w.linkedActivityId!)!.minutes, minutesOf(w))));
    if (isProtectedWeek(plan, m)) continue;
    const need = Math.min(R.unitsPerStep, Math.max(1, week.length));
    open += good.length;
    if (open >= need) { steps += 1; open = Math.min(open - need, need - 1); }
    if (good.some((w) => w.kind === "long")) longSteps += 1;
  }
  const ahead = (v: number, step: (x: number) => number) => v > 0 ? step(step(v)) : Infinity;
  const weekly = Math.min(earlierWeek, times(steps, rebuildWeekStep, start), ahead(highest, rebuildWeekStep));
  const long = Math.min(earlierLong, times(longSteps, rebuildLongStep, startLong), Math.max(startLong, ahead(longest, rebuildLongStep)));
  return { ...base, returned: true, steps, longSteps, weekly, long, ...(highest > 0 ? { weekLimit: rebuildWeekStep(highest) } : {}), ...(longest > 0 ? { longLimit: Math.max(startLong, rebuildLongStep(longest)) } : {}),
    quality: steps >= R.qualityFromStep, finished: steps > 0 && weekly >= earlierWeek - 1 && long >= earlierLong - 2.5 };
}
