import { internalLoad, type PerformanceReview } from "./performanceTrend.ts";
import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan, PekiReadiness, PlannedWorkout, TrainingWeek } from "../pekiEngine.ts";
import type { SavedPekiState } from "../pekiState.ts";
import { pekiAddDays, pekiLocalDay, pekiMondayOf } from "../pekiRunEligibility.ts";
import { SCIENTIFIC_SCOPE_MARKER, type ScientificContext } from "./config.ts";
import { DEVELOPMENT_DRAFT, developmentReference, familyOfUnit, feedbackOf, plannedCaps, provenLoad, toleranceOf, HISTORY_DAYS, MIN_LONG, NOVICE_AFTER, openingLimits, rebuildAnchor, type Anchor, type DevelopmentState, type ProvenLoad, type QualityFamily, type UnitFeedback } from "./development.ts";
import { canonicalRuns, observedRuns, type CanonicalRun } from "./observation.ts";
import { generateScientificPlan } from "./planner.ts";
import { executedHardUnits, negativeFeedback } from "./protection.ts";
import { qualityBasis, qualityReasons, qualityResult, type QualityBasis, type QualityResult, type RecordedSection } from "./qualityEvidence.ts";
import { workoutsOf } from "./revision.ts";
import { evaluateSafety, withReadiness } from "./safety.ts";

/**
 * Weekly review of a development plan (SW-S4-6, MED-S4-1/-2; locked in production). Compares every week with what was
 * really run, decides once and plans the days from tomorrow on again. Minutes that were not run are never counted: a good
 * week keeps the PLANNED path (small deviations are normal), and the limits below always look at real runs.
 */
export const DEVELOPMENT_ENTRY = "peki-revision:dev-";
const D = DEVELOPMENT_DRAFT;
export type DevelopmentInput = {
  /** Set only while the performance trend is open (performanceTrend.ts, own approvals). */
  performanceReview?: PerformanceReview; state: SavedPekiState; activities: Activity[]; history: Activity[]; now: string; readiness?: PekiReadiness; healthyBreak?: boolean;
  /** Day on which the runner last confirmed that a health interruption is over (health.ts healthClosedOn). */
  healthClosedOn?: string; performance?: DevelopmentState["performances"][number];
  /** Sections of recorded runs by activity id (qualityEvidence.ts). No caller has them today: MYLVL stores no laps. */
  sections?: ReadonlyMap<string, readonly RecordedSection[]> };
type Reviewed = { monday: string; target: number; long: number; planned: number; done: number; plannedLong: number; doneLong: number };
export type DevelopmentReview = { decision: DevelopmentState["decision"]; anchor: Anchor; ladder: DevelopmentState["ladder"]; bestWork: number; weeks: Reviewed[]; blocked?: string;
  /** What was really run in the quality sessions, and what of it carries the next one. */
  results: QualityResult[]; quality: QualityBasis;
  /** The same review had only the plan been run (explanation only): what the extra running changed. */
  asPlanned?: { proven: ProvenLoad; limit: { week: number; long: number } } };
const minutesOf = (w: PlannedWorkout) => (w.scientific?.durationSeconds ?? 0) / 60;
const isUnit = (w: PlannedWorkout) => w.kind !== "race" && Boolean(w.scientific);
const runMinutes = (runs: CanonicalRun[], from: string, to: string) => runs.filter((r) => r.day >= from && r.day <= to);
/** Answers of this plan and of the plans it replaced. */
export const stateFeedback = (state: SavedPekiState): UnitFeedback[] => feedbackOf([state.plan, ...(state.history ?? [])]);
/** What was really run (development.ts developmentReference): the limits of every growth. */
export function realLimits(plan: PekiPlan, history: Activity[], today: string) {
  const { runs, byId } = canonicalRuns(history, pekiAddDays(today, -HISTORY_DAYS), today);
  return { runs, byId, ...developmentReference(plan, runs, today, undefined, byId)! };
}

export function reviewDevelopment(input: DevelopmentInput): DevelopmentReview | null {
  const { state, now } = input, plan = state.plan, dev = plan.scientific?.development, today = pekiLocalDay(now);
  if (!dev || !today) return null;
  const monday = pekiMondayOf(today), limits = realLimits(plan, input.history, today), { runs, byId } = limits, caps = plannedCaps(plan), start = plan.scientific!.today;
  const units = workoutsOf(plan).filter(isUnit), byMonday = new Map(dev.weeks.map((w) => [w.monday, w]));
  // Weeks of this plan that are over, with the part of them that belonged to the plan.
  const past: Reviewed[] = [...byMonday.values()].filter((w) => w.monday < monday && w.kind === "load").sort((a, b) => a.monday.localeCompare(b.monday)).map((w) => {
    const from = w.monday < start ? start : w.monday, mine = units.filter((u) => u.date >= w.monday && u.date <= pekiAddDays(w.monday, 6)), real = runMinutes(runs, from, pekiAddDays(w.monday, 6));
    return { monday: w.monday, target: w.minutes, long: w.long, planned: mine.reduce((s, u) => s + minutesOf(u), 0), done: real.reduce((s, r) => s + r.minutes, 0),
      plannedLong: Math.max(0, ...mine.filter((u) => u.kind === "long").map(minutesOf)), doneLong: Math.max(0, ...real.map((r) => r.minutes)) };
  });
  // Quality: a unit counts for the ladder when a run took place on its day, unless it is known to be cut short, clearly
  // slower or badly tolerated; then the same step comes again.
  let bestWork = D.quality.startWork;
  const ladder: DevelopmentState["ladder"] = {}, restart = dev.anchor.rebuild?.since ?? "", runDays = new Set(runs.map((r) => r.day)), taken = new Set<string>();
  const results: QualityResult[] = [], stepped: QualityResult[] = [], runOf = new Map<string, CanonicalRun>();
  for (const u of units) {
    const family: QualityFamily | undefined = familyOfUnit(u.scientific!.templateId, u.scientific!.variant);
    if (!family || u.date >= today || u.status === "missed" || (u.status !== "completed" && !runDays.has(u.date))) continue;
    const week = byMonday.get(pekiMondayOf(u.date)), sameDay = runs.filter((r) => r.day === u.date);
    // The linked run (also through a known duplicate) or the only run of the day; one run proves one session.
    const found = u.linkedActivityId ? byId.get(u.linkedActivityId) : sameDay.length === 1 ? sameDay[0] : undefined, run = found && !taken.has(found.id) ? found : undefined;
    if (run) { taken.add(run.id); runOf.set(u.id, run); }
    const result = qualityResult({ unit: u, ...(run ? { run } : {}), ...(run && input.sections?.get(run.id) ? { sections: input.sections.get(run.id)! } : {}), protectedWeek: week?.kind !== "load" || week.step === "rebuild" });
    if (result && u.date >= restart) results.push(result);
    if (week?.kind !== "load") continue;
    if (!result || result.counts) ladder[family] = (ladder[family] ?? 0) + 1;
    if (u.date < restart) continue;
    if (result) stepped.push(result);
    if (result?.tolerance !== "negative") bestWork = Math.max(bestWork, Math.min(u.scientific!.qualityWorkSeconds / 60, result?.done?.minutes ?? Infinity));
  }
  const basis = qualityBasis(stepped), seen = qualityReasons(results, runOf, new Map(units.map((u) => [u.id, u])), basis, today);
  // More quality than planned carries a next step only while nothing speaks against it; a step back always holds.
  const carries = (kind: string, reasons: string[]) => kind === "continue" || kind === "more" || kind === "hold" && reasons.includes("WEEK_INCOMPLETE");
  const answer = (kind: DevelopmentState["decision"]["kind"], reasons: string[], anchor: Anchor, blocked?: string): DevelopmentReview => ({ decision: { kind, reasons: [...reasons, ...(kind === "rebuild" ? [] : seen)], on: today }, anchor, ladder, results,
    quality: carries(kind, reasons) ? basis : { zones: kind === "rebuild" ? {} : Object.fromEntries(Object.entries(basis.zones).map(([zone, s]) => [zone, { steps: s!.steps, ...(s!.back ? { back: true as const } : {}) }])), lift: {} }, bestWork: kind === "rebuild" ? D.quality.startWork : bestWork, weeks: past, ...(blocked ? { blocked } : {}),
    ...(kind === "continue" || kind === "more" ? { asPlanned: { proven: provenLoad(runs, stateFeedback(state), today, caps, byId), limit: openingLimits(developmentReference(plan, runs, today, caps, byId)!, dev) } } : {}) });
  const safety = evaluateSafety(withReadiness(plan.profile, input.readiness), input.activities, today, now);
  if (safety.state === "stopEmergency" || safety.state === "stopMedical") return answer("hold", ["SAFETY_FIRST"], dev.anchor, "SAFETY_FIRST");
  // A way back never aims above the planned load where the running was rated badly.
  const tolerance = toleranceOf(runs, stateFeedback(state), byId);
  const weekLoad = (m: string, list: CanonicalRun[]) => Math.min(list.reduce((s, r) => s + r.minutes, 0), tolerance.week(m) === "negative" ? caps.week(m) : Infinity), runLoad = (r: CanonicalRun) => Math.min(r.minutes, tolerance.blocked(r) ? caps.long(r.day) : Infinity);
  // 1) A break: no run for two weeks or more. The way back starts from the load before it, never from the plan.
  const lastRun = runs.reduce((a, r) => r.day > a ? r.day : a, ""), gap = lastRun ? Math.round((Date.parse(today) - Date.parse(lastRun)) / 864e5) : Math.round((Date.parse(today) - Date.parse(start)) / 864e5);
  // The load before an interruption: the two best weeks of the five up to the last run, and the second longest run of six weeks.
  const carriedBefore = () => {
    const end = pekiMondayOf(lastRun), before = [0, 1, 2, 3, 4].map((i) => weekLoad(pekiAddDays(end, -7 * i), runMinutes(runs, pekiAddDays(end, -7 * i), pekiAddDays(end, -7 * i + 6))));
    const longs = runMinutes(runs, pekiAddDays(lastRun, -41), lastRun).map(runLoad).sort((a, b) => b - a);
    const was = [...before].sort((a, b) => b - a).slice(0, 2);
    return { week: (was[0] + was[1]) / 2, long: longs[1] ?? longs[0] ?? 30 };
  };
  if (gap >= D.rebuild.gapDays) {
    if (!lastRun) return answer("hold", ["NO_RUNS_YET"], { ...dev.anchor, grow: false, growLong: false });
    const was = carriedBefore(), healthy = input.healthyBreak === true && safety.state !== "reduced";
    const anchor = rebuildAnchor(was.week, was.long, gap, healthy, today);
    // The first break decision stays while the pause goes on; a second look on the same pause changes only its reason.
    return answer("rebuild", [healthy ? "HEALTHY_BREAK" : "CAREFUL_RETURN"], anchor);
  }
  // 1b) Complaints, illness or a stop, and since the week of the confirmation (or the one before it) no week was run as planned,
  // whatever kind of week it was. The confirmation says that the complaints are gone, not that the load of before is carried
  // again: the same careful way back, but never below what was really run in the last week. Without a health entry nothing changes.
  const closed = input.healthClosedOn;
  if (closed && lastRun && safety.state !== "hold" && !(dev.anchor.rebuild && dev.anchor.rebuild.since >= closed)) {
    const affected = [...byMonday.values()].filter((w) => w.monday < monday && w.monday >= pekiAddDays(pekiMondayOf(closed), -7)).sort((a, b) => a.monday.localeCompare(b.monday))
      .map((w) => ({ target: w.minutes, done: weekLoad(w.monday, runMinutes(runs, w.monday, pekiAddDays(w.monday, 6))) }));
    if (affected.length && affected.every((w) => w.done < w.target * D.review.counts)) {
      const was = carriedBefore(), anchor = rebuildAnchor(was.week, was.long, gap, false, today);
      return answer("rebuild", ["CAREFUL_RETURN"], { ...anchor, week: Math.min(Math.max(anchor.week, affected.at(-1)!.done), Math.max(was.week, anchor.week)) });
    }
  }
  const loads = past.filter((w) => !dev.anchor.rebuild || w.monday >= pekiMondayOf(dev.anchor.rebuild.since) || dev.anchor.mode === "normal"), last = loads.at(-1);
  if (!last) { const { frozen: _f, ...start } = dev.anchor; return answer("continue", [], start); }
  const share = (w: Reviewed) => w.planned > 0 ? w.done / w.planned : 1, ran = units.filter((u) => u.date >= pekiAddDays(today, -14) && u.date < today && u.feedback);
  const negative = ran.filter(negativeFeedback).length, weak = loads.slice(-3).filter((w) => share(w) < D.review.counts).length;
  const since = [...byMonday.values()].filter((w) => w.monday < monday).sort((a, b) => a.monday.localeCompare(b.monday)), lastDeload = since.filter((w) => w.kind === "deload").at(-1)?.monday ?? "";
  const block = since.filter((w) => w.kind === "load" && w.monday > lastDeload), stored = byMonday.get(last.monday)!;
  const base: Anchor = {
    ...dev.anchor, week: stored.novice === undefined ? last.target : NOVICE_AFTER * stored.runs, long: stored.novice === undefined ? last.plannedLong || stored.long || dev.anchor.long : NOVICE_AFTER, grow: share(last) >= D.review.counts, growLong: last.plannedLong === 0 ? stored.long < MIN_LONG : last.doneLong >= last.plannedLong * D.review.longDone,
    grown: block.filter((w) => w.step === "growth").length, longGrown: block.filter((w) => w.longStep && w.step !== "return" && w.step !== "rebuild").length,
    // How many loading weeks the runner has really completed so far.
    loads: past.filter((w) => share(w) >= D.review.counts).length,
    limit: openingLimits(limits, dev),
    ...(stored.novice === undefined ? { novice: dev.anchor.novice === undefined ? undefined : 99 } : { novice: stored.novice }),
  };
  if (base.novice === undefined) delete base.novice;
  delete base.frozen;
  if (base.rebuild && last.target >= base.rebuild.week * D.rebuild.doneShare) base.mode = "normal";
  // The long run was missed or shortened: the same length again, at most one step above the longest run of the last 30 days.
  if (!base.growLong) base.long = Math.min(base.long, limits.longLimit);
  if (safety.state === "hold" || safety.state === "reduced") return answer("hold", ["SAFETY_FIRST"], { ...base, grow: false, growLong: false, frozen: true });
  // Hardly any running for three weeks or more is a break as well: the way back starts from the load before it.
  const real = Array.from({ length: 8 }, (_, i) => { const from = pekiAddDays(monday, -7 * (i + 1)), list = runMinutes(runs, from, pekiAddDays(from, 6)); return { minutes: weekLoad(from, list), longest: Math.max(0, ...list.map(runLoad)) }; });
  const second = (v: number[]) => [...v].sort((a, b) => b - a)[1] ?? 0, usual = second(real.map((w) => w.minutes)), idle = real.findIndex((w) => w.minutes >= usual * D.review.partial);
  if (dev.anchor.mode === "normal" && usual >= 60 && idle >= D.review.partialWeeks) {
    const healthy = input.healthyBreak === true;
    return answer("rebuild", [healthy ? "HEALTHY_BREAK" : "CAREFUL_RETURN"], rebuildAnchor(usual, second(real.map((w) => w.longest)) || 30, 7 * idle, healthy, today));
  }
  // 2) Repeated: two negative answers in two weeks, or two of the last three loading weeks clearly incomplete.
  if (negative >= 2) return answer("reduce", ["NEGATIVE_FEEDBACK"], { ...base, week: Math.max(40, base.week * 0.9), long: Math.max(20, base.long * 0.9), grow: false, growLong: false });
  if (weak >= 2 && base.novice === undefined || weak >= 2 && base.novice! >= 99) {
    const done = loads.slice(-3).reduce((s, w) => s + Math.min(1, share(w)) * w.target, 0) / Math.min(3, loads.length);
    return answer("reduce", ["REPEATED_INCOMPLETE"], { ...base, week: Math.max(40, done, base.week * D.review.floor), long: Math.max(20, Math.min(base.long, limits.longLimit)), grow: false, growLong: false });
  }
  if (negative === 1) return answer("hold", ["ONE_NEGATIVE_FEEDBACK"], { ...base, grow: false, growLong: false });
  // Locked (performanceTrend.ts): several runs show a rising internal load. The load stays for a week; nothing is added.
  const internal = input.performanceReview ? internalLoad(input.performanceReview) : undefined;
  if (internal === "strained") return answer("hold", ["INTERNAL_LOAD_HIGH"], { ...base, grow: false, growLong: false });
  // 3) Clearly more than planned twice in a row and not rated badly: the plan may follow, one step above the smaller week.
  // With the performance trend open, more minutes alone do not: several runs must show the same internal load at a better pace.
  const two = loads.slice(-2), further = two.length === 2 && two.every((w) => share(w) >= D.review.more && w.planned >= 60 && tolerance.week(w.monday) !== "negative");
  if (further && (internal === undefined || internal === "improved")) return answer("more", ["MORE_THAN_PLANNED"], { ...base, week: Math.min(base.week * D.week.returnRatio, ...two.map((w) => w.done)), grow: false });
  if (!base.grow) return answer("hold", ["WEEK_INCOMPLETE"], base);
  return answer("continue", [...(base.growLong ? [] : ["LONG_RUN_MISSED"]), ...(further ? ["MORE_NOT_CONFIRMED"] : [])], base);
}

/**
 * Calculating again is no shortcut and no step back (order 83606): while a development plan is running, a new one goes on
 * exactly where the weekly review of the running one would – same load, same reduction or way back, same quality steps – as
 * soon as a loading week is over. For the same race it also keeps the start, so the lighter weeks stay where they belong.
 */
export function previousCourse(state: SavedPekiState | null | undefined, input: Omit<DevelopmentInput, "state">, race: { eventDate: string; distanceKm: number }): { wayBack?: true; anchor?: Anchor; ladder?: DevelopmentState["ladder"]; bestWork?: number; planStart?: string } {
  const plan = state?.plan, dev = plan?.scientific?.development, today = pekiLocalDay(input.now);
  if (!state || !plan || !dev || !today || today > plan.profile.eventDate) return {};
  const review = reviewDevelopment({ ...input, state });
  return { ...(review?.decision.kind === "rebuild" ? { wayBack: true as const } : {}), ...(review && (review.weeks.length || review.decision.kind === "rebuild") ? { anchor: review.anchor, ladder: review.ladder, bestWork: review.bestWork } : {}), ...(plan.profile.eventDate === race.eventDate && plan.profile.distanceKm === race.distanceKm ? { planStart: dev.planStart } : {}) };
}

export type DevelopmentPreview =
  | { ok: true; next: SavedPekiState; effectiveFrom: string; decision: DevelopmentState["decision"]; changedUnits: number; weeks: Array<{ startsOn: string; beforeMinutes: number; afterMinutes: number }>; before: DevelopmentState["weeks"]; after: DevelopmentState["weeks"] }
  | { ok: false; reason: "locked" | "no_change" | "not_reviewable" | "planner_rejected" | "blocked"; detail: string[] };
const canonical = (v: unknown) => JSON.stringify(v);

export function previewDevelopment(input: DevelopmentInput & { requestId: string; context: ScientificContext }): DevelopmentPreview {
  const { state, now } = input, plan = state.plan, dev = plan.scientific?.development, today = pekiLocalDay(now);
  if (!dev || !today) return { ok: false, reason: "not_reviewable", detail: ["NO_DEVELOPMENT_PLAN"] };
  const review = reviewDevelopment(input)!;
  if (review.blocked) return { ok: false, reason: "blocked", detail: [review.blocked] };
  const from = pekiAddDays(today, 1), monday = pekiMondayOf(today), revision = (plan.scientific!.revision ?? 0) + 1;
  // What stays in the current week: units up to today that are still open and not yet run (a finished run counts as run).
  const weekRuns = new Set(observedRuns(input.activities, monday, today, now).runs.map((r) => r.day));
  const kept = workoutsOf(plan).filter((w) => isUnit(w) && w.date === today && w.status === "planned" && !weekRuns.has(today));
  const open = workoutsOf(plan).filter((w) => w.date === today && w.status === "planned" && w.kind !== "easy").map((w) => w.date);
  const quality = workoutsOf(plan).filter((w) => w.date <= today && w.date >= pekiAddDays(today, -7) && w.status !== "missed" && (w.scientific?.qualityWorkSeconds ?? 0) > 0 && (w.status === "completed" || w.date === today)).map((w) => w.date).sort();
  const performances = [...dev.performances, ...(input.performance ? [input.performance] : [])];
  const result = generateScientificPlan({
    profile: input.readiness ? withReadiness(plan.profile, input.readiness) : plan.profile, activities: input.activities, now, context: input.context, planId: plan.planId, createdAt: plan.createdAt, firstDay: from, idPrefix: "dev" + (state.history?.length ? state.history.length + "r" : "") + revision,
    priorHardDays: [...new Set([...open, ...executedHardUnits(plan, input.activities, today).map((e) => e.day)])], ...(quality.length ? { priorQualityDay: quality.at(-1)! } : {}),
    development: { history: input.history, feedback: stateFeedback(state), ...(review.asPlanned ? { asPlanned: review.asPlanned } : {}), anchor: review.anchor, decision: input.performance ? { ...review.decision, kind: "pace", reasons: [...review.decision.reasons, "NEW_PERFORMANCE"] } : review.decision, planStart: dev.planStart, ladder: review.ladder, bestWork: review.bestWork, quality: review.quality, category: dev.ability.category, pacing: dev.pacing, performances,
      keep: { minutes: kept.reduce((s, w) => s + minutesOf(w), 0), runs: kept.length, long: kept.some((w) => w.kind === "long") } },
  });
  if (result.status !== "planCandidate") return { ok: false, reason: "planner_rejected", detail: [result.status, ...result.reasons] };
  const fresh = result.plan, freshWeeks = new Map(fresh.weeks.map((w) => [w.startsOn, w]));
  const used = new Set([...workoutsOf(plan), ...(state.history ?? []).flatMap((h) => workoutsOf(h))].map((w) => w.id));
  const protectedIds = new Set(workoutsOf(plan).filter((w) => w.date > today && (w.status !== "planned" || w.linkedActivityId || w.feedback)).map((w) => w.date));
  const weeks: TrainingWeek[] = plan.weeks.map((w) => {
    if (w.startsOn < monday) return w;
    const next = freshWeeks.get(w.startsOn), stay = w.workouts.filter((x) => x.date <= today || protectedIds.has(x.date) && (x.status !== "planned" || x.linkedActivityId || x.feedback));
    const added = (next?.workouts ?? []).filter((x) => !used.has(x.id) && !protectedIds.has(x.date)).map((x) => ({ ...x, week: w.number }));
    const all = [...stay, ...added].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)), own = all.filter(isUnit), minutes = own.reduce((s, x) => s + minutesOf(x), 0), long = Math.max(0, ...own.filter((x) => x.kind === "long").map(minutesOf));
    // Sums of the week describe what the week shows now (kept and new units).
    return { ...w, ...(next ? { phase: next.phase, objective: next.objective } : {}), workouts: all, plannedKm: Math.round(own.reduce((s, x) => s + x.distanceKm, 0) * 10) / 10,
      ...(next?.scientific ? { scientific: { ...next.scientific, plannedMinutes: Math.round(minutes * 100) / 100, qualityMinutes: Math.round(own.reduce((s, x) => s + x.scientific!.qualityWorkSeconds, 0) / 60 * 100) / 100, longShare: minutes && long ? Math.round(long / minutes * 1000) / 1000 : undefined } } : {}) };
  });
  const sameUnits = (p: TrainingWeek[]) => canonical(p.flatMap((w) => w.workouts).filter((w) => w.date > today && w.scientific).map((w) => [w.date, w.scientific!.templateId, w.scientific!.variant, w.scientific!.paceBand ?? null]));
  if (sameUnits(weeks) === sameUnits(plan.weeks)) return { ok: false, reason: "no_change", detail: [review.decision.kind, ...review.decision.reasons] };
  // Finished weeks keep the target they had; the path from this week on is the new one.
  const state4 = fresh.scientific!.development!, path = [...dev.weeks.filter((w) => w.monday < monday), ...state4.weeks];
  const { readiness: _r, ...planProfile } = plan.profile;
  const nextPlan: PekiPlan = {
    ...plan, profile: plan.profile.readiness ? plan.profile : planProfile, weeks, warnings: fresh.warnings,
    scientific: { ...fresh.scientific!, engineVersion: plan.scientific!.engineVersion, revision, today: plan.scientific!.today, generatedAt: plan.scientific!.generatedAt, phases: plan.scientific!.phases.some((p) => p.phase !== "base" && p.phase !== "taper" && p.phase !== "race") ? plan.scientific!.phases : fresh.scientific!.phases, development: { ...state4, weeks: path } },
    adjustments: [...plan.adjustments, { id: DEVELOPMENT_ENTRY + input.requestId, createdAt: now, reason: "Confirmed weekly development review.",
      change: JSON.stringify({ scope: SCIENTIFIC_SCOPE_MARKER, decision: state4.decision.kind, reasons: state4.decision.reasons, effectiveFrom: from, before: [], after: [] }) }],
  };
  const sums = (p: TrainingWeek[]) => new Map(p.map((w) => [w.startsOn, Math.round(w.workouts.filter((x) => isUnit(x)).reduce((s, x) => s + minutesOf(x), 0))])), a = sums(plan.weeks), b = sums(weeks);
  const before = new Set(workoutsOf(plan).filter((w) => w.date > today && w.scientific).map((w) => w.date + w.scientific!.templateId + w.scientific!.variant));
  return { ok: true, next: { ...state, plan: nextPlan, history: state.history ?? [] }, effectiveFrom: from, decision: state4.decision, changedUnits: weeks.flatMap((w) => w.workouts).filter((w) => w.date > today && w.scientific && !before.has(w.date + w.scientific.templateId + w.scientific.variant)).length,
    weeks: [...b].filter(([m]) => m >= monday).map(([m, n]) => ({ startsOn: m, beforeMinutes: a.get(m) ?? 0, afterMinutes: n })), before: dev.weeks, after: path };
}
export const developmentHistorySince = (today: string) => pekiAddDays(today, -HISTORY_DAYS - 2) + "T00:00:00.000Z";
