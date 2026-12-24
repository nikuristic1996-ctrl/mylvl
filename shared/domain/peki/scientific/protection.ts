import { withPacing } from "./package4Core.ts";
import { package3Limits } from "./package3Core.ts";
import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan, PekiReadiness, PlannedWorkout } from "../pekiEngine.ts";
import type { SavedPekiState } from "../pekiState.ts";
import { pekiAddDays, pekiLocalDay, pekiMondayOf } from "../pekiRunEligibility.ts";
import { H, SCIENTIFIC_RULES_MARKER, SCIENTIFIC_TEMPLATES_VERSION, type ReasonCode } from "./config.ts";
import { externalEventsOn, isHardLoad } from "./calendar.ts";
import { template } from "./library.ts";
import { calendarWeekRuns, dayDiff, observedRuns, singleRunSpikeReview } from "./observation.ts";
import { buildWorkout, goalKey } from "./planner.ts";
import { evaluateSafety, type SafetyResult } from "./safety.ts";

/**
 * B-2 (rule set `cp-b2-1`, spec docs/scientific-training/CP_SCIENTIFIC_9_5D8B4A1_B2_FINAL_SPEC.md): no adaptive load
 * increase on protected days (deload weeks, taper, race). Pure functions shared by the proposal filter (adapt.ts,
 * stage 1), the authoritative validation (revision.ts, stage 2) and the undo re-evaluation. Nothing here adds a
 * scientific parameter: only H.taper (read), H.reviewHorizonDays and the existing reduction steps are used.
 *
 * Every input of the classification comes from the previous, trusted state and the server-side context; the next state
 * never influences which day is protected or what counts as an authoritative safety replacement.
 */
export type AdaptAction = "safety_overlay" | "drop" | "reduce" | "intro_quality" | "progress_quality" | "progress_long" | "info";
export type AdaptProposal = { action: AdaptAction; reason: ReasonCode; workoutId?: string; date?: string; before?: string; after?: string; requiresConfirmation: boolean };

const canonical = (value: unknown): string => JSON.stringify(value, (_key, item) =>
  item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
const workoutsOf = (plan: PekiPlan) => (plan.weeks ?? []).flatMap((week) => week.workouts ?? []);

export const isDemanding = (w: PlannedWorkout) => w.kind !== "race" && (w.scientific?.load === "demanding" || w.scientific?.load === "high");
export const negativeFeedback = (w: PlannedWorkout) => Boolean(w.feedback && (w.feedback.pain !== "none" || w.feedback.recovery === "tired" || w.feedback.recovery === "very_tired" ||
  (w.kind === "easy" && w.feedback.rpe >= 7) || w.feedback.rpe >= 9));
export const workoutLabel = (w: PlannedWorkout) => (w.scientific ? w.scientific.templateId + " " + w.scientific.variant : w.kind) + " · " + Math.round((w.scientific?.durationSeconds ?? (w.durationMinutes ?? 0) * 60) / 60) + " min";

/** Server-side context (§3.3). Computed from the trusted previous state, the server data basis, the clock and the sanitised check-in only. */
export type B2Context = {
  rulesId: typeof SCIENTIFIC_RULES_MARKER;
  today: string; now: string;
  safety: SafetyResult;
  /** Same computation as adapt.ts step 3 (negative feedback, single-run spike, weekly envelope). */
  loadSignal: ReasonCode | null;
  /** Running Only (E-K1): the only calendar load is the race day. */
  calendarHard: (day: string) => boolean;
  /** B-3: Sunday of the current calendar week; the weekly-budget reaction stays inside this week. */
  weekEnd: string;
  /**
   * B-3 (short-term check, separate from the calendar-week budget): demanding units actually completed in the last 7
   * local days, on the day they were run (linked activity, Europe/Zurich) – a moved unit counts on its real day, also
   * across the turn of a calendar week. Unlinked activities have no known intensity and are not classified.
   */
  executedHard: Array<{ id: string; day: string; quality: boolean }>;
};

/** A completed or linked demanding unit (scientific load demanding/high, or a kept legacy quality/long session). */
const executedDemanding = (w: PlannedWorkout) => w.kind !== "race" && (w.status === "completed" || Boolean(w.linkedActivityId)) &&
  (w.scientific ? w.scientific.load === "demanding" || w.scientific.load === "high" : w.kind === "quality" || w.kind === "long");
export function executedHardUnits(plan: PekiPlan, activities: Activity[], today: string): B2Context["executedHard"] {
  const byId = new Map(activities.map((a) => [a.id, a]));
  return workoutsOf(plan).filter(executedDemanding).map((w) => {
    const activity = w.linkedActivityId ? byId.get(w.linkedActivityId) : undefined;
    const day = (activity && pekiLocalDay(activity.date)) || w.date;
    return { id: w.id, day, quality: (w.scientific?.qualityWorkSeconds ?? 0) > 0 || (!w.scientific && w.kind === "quality") };
  }).filter((e) => e.day >= pekiAddDays(today, -7) && e.day <= today).sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id));
}

export function b2Context(state: SavedPekiState, activities: Activity[], now: string, readiness?: PekiReadiness): B2Context {
  const plan = state.plan;
  const today = pekiLocalDay(now)!;
  const profile = readiness ? { ...plan.profile, readiness } : plan.profile;
  const safety = evaluateSafety(profile, activities, today, now);
  const workouts = workoutsOf(plan);
  const recentRuns = observedRuns(activities, pekiAddDays(today, -7), today, now).runs;
  const negative = workouts.some((w) => w.feedback && w.date >= pekiAddDays(today, -7) && w.date <= today && negativeFeedback(w));
  const spike = recentRuns.some((run) => {
    if (run.km === undefined) return false;
    const before = observedRuns(activities, pekiAddDays(run.day, -29), pekiAddDays(run.day, -1), now).runs.filter((r) => r.km !== undefined);
    const l30 = before.length ? Math.max(...before.map((r) => r.km!)) : undefined;
    return singleRunSpikeReview(run.km, l30) === true;
  });
  const weekly = plan.scientific?.basis.weeklyMinutes;
  // B-3: the weekly budget is the current calendar week (Monday–today, completed runs only), the same unit as the basis
  // (complete calendar weeks, observation.ts). Short-term peaks are a separate check (spike, executedHard spacing).
  const w7 = calendarWeekRuns(activities, today, now).reduce((s, r) => s + r.minutes, 0);
  // Package 3: a confirmed dose is planned up to its stored week ceiling (B-5 by default, identical; + 5 min only with
  // SW-P3-10 + MED-P3-1), so the budget signal uses that ceiling – never a lower one, and only for such a plan.
  const p3 = package3Limits(plan);
  const overBudget = weekly !== undefined && w7 > Math.max(weekly * H.weeklyEnvelopeReviewRatio.value, p3?.weekCeiling ?? 0);
  const loadSignal: ReasonCode | null = negative ? "RECOVERY_REDUCE" : spike ? "DISTANCE_SPIKE_REVIEW" : overBudget ? "WEEK_BUDGET_REVIEW" : null;
  return { rulesId: SCIENTIFIC_RULES_MARKER, today, now, safety, loadSignal, calendarHard: (day) => externalEventsOn(plan.profile, day).some((e) => isHardLoad(e.load)),
    weekEnd: pekiAddDays(pekiMondayOf(today), 6), executedHard: executedHardUnits(plan, activities, today) };
}

export type ReductionPlan = { stop: boolean; replace: Map<string, PlannedWorkout | null>; proposals: AdaptProposal[] };
/**
 * G-5: steps 1–3 of the plan check (safety, race-day calendar, load signal), unchanged in content. Shared by the plan
 * check, the K2 check of the validator (an authoritative safety replacement is exactly what this function builds) and the
 * undo dry run R-4.
 */
export function reductionPlan(state: SavedPekiState, ctx: B2Context): ReductionPlan {
  const plan = state.plan;
  const proposals: AdaptProposal[] = [];
  const replace = new Map<string, PlannedWorkout | null>();
  const { safety, today } = ctx;
  if (!plan.scientific) return { stop: false, replace, proposals };
  const horizonEnd = pekiAddDays(today, H.reviewHorizonDays.value);
  const open = workoutsOf(plan).filter((w) => w.date > today && w.date <= horizonEnd && w.status === "planned" && !w.linkedActivityId && !w.feedback && w.kind !== "race");
  const level = plan.scientific.basis.level;
  const rev = plan.scientific.revision + 1;
  const easyReplacement = (w: PlannedWorkout, reasons: ReasonCode[]) => buildWorkout({ id: "sci" + rev + "-" + w.date + "-w06", date: w.date, week: w.week,
    templateId: level === "E" || level === "X" ? "W06" : "W04", variant: "20", status: "active", reasons, pace: withPacing(plan.scientific!.pace, plan.scientific!.package4, plan.profile.distanceKm, today), profile: plan.profile });

  // 1) Safety (TR-01/AD-08): stop → overlay only, no plan mutation; hold → drop demanding; reduced → easy only.
  if (safety.state === "stopEmergency" || safety.state === "stopMedical") {
    proposals.push({ action: "safety_overlay", reason: "SAFETY_STOP", requiresConfirmation: false });
    return { stop: true, replace, proposals };
  }
  if (safety.state === "hold") {
    proposals.push({ action: "safety_overlay", reason: "RECOVERY_HOLD", requiresConfirmation: false });
    for (const w of open.filter(isDemanding)) { replace.set(w.id, null); proposals.push({ action: "drop", reason: "RECOVERY_HOLD", workoutId: w.id, date: w.date, before: workoutLabel(w), requiresConfirmation: true }); }
  } else if (safety.state === "reduced") {
    for (const w of open.filter(isDemanding)) {
      const r = easyReplacement(w, ["RECOVERY_REDUCE"]); replace.set(w.id, r);
      proposals.push({ action: "reduce", reason: "RECOVERY_REDUCE", workoutId: w.id, date: w.date, before: workoutLabel(w), after: workoutLabel(r), requiresConfirmation: true });
    }
  } else if (safety.state === "unknown") {
    if (open.some(isDemanding)) proposals.push({ action: "safety_overlay", reason: "READINESS_UNKNOWN", requiresConfirmation: false });
  }

  // 2) Calendar conflict with the race day (AD-11/12): a demanding run on or next to the race day is reduced.
  for (const w of open.filter(isDemanding)) {
    if (replace.has(w.id)) continue;
    if ([-1, 0, 1].some((o) => ctx.calendarHard(pekiAddDays(w.date, o)))) {
      // Running Only (E-7/E-14): MATCH_RECOVERY_UNCONFIRMED stays in the catalogue for historical documents but is no
      // longer produced; the only remaining external hard day is the race.
      const r = easyReplacement(w, ["SAME_OR_ADJACENT_HARD_DAY"]); replace.set(w.id, r);
      proposals.push({ action: "reduce", reason: "SAME_OR_ADJACENT_HARD_DAY", workoutId: w.id, date: w.date, before: workoutLabel(w), after: workoutLabel(r), requiresConfirmation: true });
    }
  }

  // 2b) B-3 short-term spacing against units actually run (also moved ones and across the week boundary), existing
  // rules only: no demanding run on the same or an adjacent day of another demanding day, ≤ 1 quality per rolling 7 days.
  for (const w of open.filter(isDemanding).sort((a, b) => a.date.localeCompare(b.date))) {
    if (replace.has(w.id)) continue;
    const adjacent = ctx.executedHard.some((e) => e.id !== w.id && Math.abs(dayDiff(e.day, w.date)) <= 1);
    const quality = (w.scientific?.qualityWorkSeconds ?? 0) > 0;
    const spacing = quality && ctx.executedHard.some((e) => e.id !== w.id && e.quality && Math.abs(dayDiff(e.day, w.date)) < 7);
    if (!adjacent && !spacing) continue;
    const reason: ReasonCode = adjacent ? "SAME_OR_ADJACENT_HARD_DAY" : "QUALITY_SPACING";
    const r = easyReplacement(w, [reason]); replace.set(w.id, r);
    proposals.push({ action: "reduce", reason, workoutId: w.id, date: w.date, before: workoutLabel(w), after: workoutLabel(r), requiresConfirmation: true });
  }

  // 3) Load signals: negative feedback, single-run spike (TR-10), weekly envelope → the earliest open demanding run.
  // B-3: the weekly-budget signal concerns the current calendar week only; it never reduces a run of the next week.
  if (ctx.loadSignal) {
    const inScope = (w: PlannedWorkout) => ctx.loadSignal !== "WEEK_BUDGET_REVIEW" || w.date <= ctx.weekEnd;
    const next = open.filter((w) => isDemanding(w) && !replace.has(w.id) && inScope(w)).sort((a, b) => a.date.localeCompare(b.date))[0];
    if (next) {
      const r = easyReplacement(next, [ctx.loadSignal]); replace.set(next.id, r);
      proposals.push({ action: "reduce", reason: ctx.loadSignal, workoutId: next.id, date: next.date, before: workoutLabel(next), after: workoutLabel(r), requiresConfirmation: true });
    } else proposals.push({ action: "info", reason: ctx.loadSignal, requiresConfirmation: false });
  }
  return { stop: false, replace, proposals };
}

/**
 * §2.1 protected day: union of P-a (taper window recomputed from the immutable profile and H.taper), P-b (stored phases
 * taper/race) and P-c (week marked deload, TAPER_PROTECT or phase taper/race). Returns the info code for stage 1.
 */
export function protectionOf(plan: PekiPlan, day: string): "TAPER_PROTECT" | "DELOAD_WEEK" | null {
  const event = plan.profile.eventDate;
  const goal = goalKey(plan.profile.distanceKm);
  if (goal && day <= event && day >= pekiAddDays(event, -H.taper.value[goal].days)) return "TAPER_PROTECT";
  if ((plan.scientific?.phases ?? []).some((p) => (p.phase === "taper" || p.phase === "race") && day >= p.from && day <= p.to)) return "TAPER_PROTECT";
  const week = (plan.weeks ?? []).find((w) => day >= w.startsOn && day <= w.endsOn);
  if (week) {
    if (week.phase === "taper" || week.phase === "race" || week.scientific?.reasonCodes?.includes("TAPER_PROTECT")) return "TAPER_PROTECT";
    if (week.scientific?.deload) return "DELOAD_WEEK";
  }
  return null;
}
export const isProtectedDay = (plan: PekiPlan, day: string) => protectionOf(plan, day) !== null;

/** §2.4: a unit is deterministic when it equals the library build from its template, variant and the immutable plan pace. */
export function isDeterministic(plan: PekiPlan, w: PlannedWorkout): boolean {
  const s = w.scientific;
  if (!s || !plan.scientific || s.templateVersion !== SCIENTIFIC_TEMPLATES_VERSION) return false;
  try {
    const built = buildWorkout({ id: w.id, date: w.date, week: w.week, templateId: s.templateId, variant: s.variant, status: s.status as "active", reasons: s.reasonCodes as ReasonCode[], pace: plan.scientific.pace, profile: plan.profile });
    return canonical(built) === canonical(w);
  } catch { return false; }
}

const zoneSeconds = (w: PlannedWorkout) => {
  const out = new Map<string, number>();
  for (const s of w.scientific?.segments ?? []) out.set(s.zone, (out.get(s.zone) ?? 0) + s.seconds);
  return out;
};
/**
 * Checked downgrade table (K3/K4): a lower library variant is a proven reduction only when no zone (easy, walk,
 * threshold, fastAerobic, racePace, …) gains seconds. No intensity hierarchy is needed; pairs that trade demanding for
 * easy seconds (e.g. W22 "7"→"5") stay "not comparable". Tested against the full library (tests/pekiB2Protection.test.mjs).
 */
export function zonewiseNotHigher(next: PlannedWorkout, prev: PlannedWorkout): boolean {
  const a = zoneSeconds(next), b = zoneSeconds(prev);
  for (const [zone, seconds] of a) if (seconds > (b.get(zone) ?? 0)) return false;
  return true;
}
/**
 * Pairs the B-2 spec (§2.5) lists as NOT proven although no zone gains seconds under the plain rule: W21 X-2x10-in-long →
 * 2x10 changes the session type (long-run variant → separate quality session). Kept out conservatively, so the checked
 * table has exactly the 281 of 286 pairs of the spec.
 */
const UNPROVEN_DOWNGRADES = new Set(["W21|X-2x10-in-long|2x10"]);
const LONG_FAMILY = new Set(["W07", "W08", "W09", "W10"]);
const variantIndex = (w: PlannedWorkout) => { try { return template(w.scientific!.templateId).variants.findIndex((v) => v.key === w.scientific!.variant); } catch { return -1; } };

/** Checked downgrade table entry (pure, without plan context): zone-wise not higher and not longer. */
export const downgradeProven = (n: PlannedWorkout, p: PlannedWorkout) =>
  !UNPROVEN_DOWNGRADES.has(p.scientific?.templateId + "|" + p.scientific?.variant + "|" + n.scientific?.variant) &&
  zonewiseNotHigher(n, p) && (n.scientific?.durationSeconds ?? Infinity) <= (p.scientific?.durationSeconds ?? -1);
/** K3: lower variant of the same template, current template version, deterministic build, in the checked table. */
export function isTemplateDowngrade(plan: PekiPlan, n: PlannedWorkout, p: PlannedWorkout): boolean {
  if (!n.scientific || !p.scientific || n.scientific.templateId !== p.scientific.templateId) return false;
  if (p.scientific.templateVersion !== SCIENTIFIC_TEMPLATES_VERSION) return false;
  const ni = variantIndex(n), pi = variantIndex(p);
  if (UNPROVEN_DOWNGRADES.has(p.scientific.templateId + "|" + p.scientific.variant + "|" + n.scientific.variant)) return false;
  return ni >= 0 && pi >= 0 && ni < pi && isDeterministic(plan, n) && downgradeProven(n, p);
}
/** K4: shorter long run inside the long-run family W07–W10. */
export function isShorterLongRun(plan: PekiPlan, n: PlannedWorkout, p: PlannedWorkout): boolean {
  if (!n.scientific || !p.scientific || !LONG_FAMILY.has(n.scientific.templateId) || !LONG_FAMILY.has(p.scientific.templateId)) return false;
  if (p.scientific.templateVersion !== SCIENTIFIC_TEMPLATES_VERSION) return false;
  return n.scientific.durationSeconds < p.scientific.durationSeconds && isDeterministic(plan, n) && zonewiseNotHigher(n, p);
}

/**
 * §4.2 plan reference ref(d): the units of day d before the first revision on d, rebuilt from the trusted previous state
 * by rewinding every revision and undo entry (change.after → change.before) back to the plan start or the upgrade.
 * null = not reconstructable (unreadable entry, missing mapping) → K5 unavailable (fail-closed, V-5).
 */
export function planReference(plan: PekiPlan, day: string): PlannedWorkout[] | null {
  let units = workoutsOf(plan).filter((w) => w.date === day);
  const entries = plan.adjustments ?? [];
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const id = String(entries[i].id);
    if (id.startsWith("peki-upgrade:")) break;
    if (!id.startsWith("peki-revision:")) continue;
    let change: { before?: unknown; after?: unknown };
    try { change = JSON.parse(entries[i].change); } catch { return null; }
    if (!Array.isArray(change.before) || !Array.isArray(change.after)) return null;
    const after = (change.after as PlannedWorkout[]).filter((w) => w?.date === day);
    const before = (change.before as PlannedWorkout[]).filter((w) => w?.date === day);
    for (const a of after) {
      const at = units.findIndex((u) => u.id === a.id);
      if (at < 0) return null;
      units = [...units.slice(0, at), ...units.slice(at + 1)];
    }
    units = [...units, ...before];
  }
  return units;
}

export type DayVerdict = "unchanged" | "reduction" | "growth" | "not_comparable";
export type DayCheck = {
  plan: PekiPlan;
  ctx?: B2Context;
  /** Authoritative replacements (reductionPlan of the previous state); undefined without ctx (K2 unavailable). */
  authoritative?: Map<string, PlannedWorkout | null>;
  undo: boolean;
  /** ref(d) for K5; null/undefined = unavailable. */
  reference?: PlannedWorkout[] | null;
  /** Undo dry run R-4 on the resulting plan: ids the safety logic would immediately reduce again. */
  undoReduced?: Set<string>;
};

/** §2.2/2.3: verdict of one protected day; every new unit needs its own old unit via K0, K2, K3, K4 or K5 (K1 = leftover old units). */
export function classifyProtectedDay(prevUnits: PlannedWorkout[], nextUnits: PlannedWorkout[], c: DayCheck): DayVerdict {
  const sort = (xs: PlannedWorkout[]) => xs.map(canonical).sort();
  if (canonical(sort(prevUnits)) === canonical(sort(nextUnits))) return "unchanged";
  const allowed = (n: PlannedWorkout, p: PlannedWorkout) => {
    if (canonical(n) === canonical(p)) return true; // K0
    if (c.authoritative && isDemanding(p) && c.authoritative.has(p.id)) { // K2
      const r = c.authoritative.get(p.id);
      if (r && canonical(r) === canonical(n)) return true;
    }
    if (isTemplateDowngrade(c.plan, n, p)) return true; // K3
    if (isShorterLongRun(c.plan, n, p)) return true; // K4
    if (c.undo && c.ctx && c.reference && !c.undoReduced?.has(n.id)) { // K5
      if (c.reference.some((r) => canonical({ ...r, id: n.id }) === canonical(n))) return true;
    }
    return false;
  };
  // Bipartite assignment (days hold one or two units, so a plain backtracking search is enough).
  const used = new Set<number>();
  const assign = (i: number): boolean => {
    if (i === nextUnits.length) return true;
    for (let j = 0; j < prevUnits.length; j += 1) {
      if (used.has(j) || !allowed(nextUnits[i], prevUnits[j])) continue;
      used.add(j);
      if (assign(i + 1)) return true;
      used.delete(j);
    }
    return false;
  };
  if (assign(0)) return "reduction";
  // Diagnostic only (violation code): visible growth vs. anything else.
  if (nextUnits.length > prevUnits.length) return "growth";
  const growth = nextUnits.some((n) => prevUnits.length === 0 || prevUnits.every((p) => {
    const sn = n.scientific, sp = p.scientific;
    if (!sn || !sp) return false;
    if (sn.templateId === sp.templateId && variantIndex(n) > variantIndex(p)) return true;
    if (LONG_FAMILY.has(sn.templateId) && LONG_FAMILY.has(sp.templateId) && sn.durationSeconds > sp.durationSeconds) return true;
    if (!isDemanding(p) && isDemanding(n)) return true;
    return sn.durationSeconds > sp.durationSeconds || sn.qualityWorkSeconds > sp.qualityWorkSeconds;
  }));
  return growth ? "growth" : "not_comparable";
}
