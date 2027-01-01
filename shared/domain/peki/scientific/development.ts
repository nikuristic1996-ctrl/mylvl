import type { Activity } from "../../activity/activity.ts";
import { normalizeExperience, type PekiPlan, type PekiProfile, type PlannedWorkout } from "../pekiEngine.ts";
import { pekiAddDays, pekiMondayOf } from "../pekiRunEligibility.ts";
import { H, scientificPolicyStatus, type GoalKey, type ScientificContext } from "./config.ts";
import { negativeFeedback } from "./feedback.ts";
import { canonicalRuns, repeatedLongMinutes, type CanonicalRun } from "./observation.ts";
import { riegelMinutes } from "./package4Core.ts";
import { estimateRaceMinutes, PACE_RULES, trainingPacing, type TrainingPacing } from "./trainingPace.ts";
import type { BasisSummary, SciPhase } from "./types.ts";
import { pekiLocalDay } from "../pekiRunEligibility.ts";

/**
 * Development plan, stage 4 (docs/scientific-training/CP_SCIENTIFIC_DEVELOPMENT_STAGE4.md).
 *
 * Until now a plan repeated today's load in every week and could only grow by single later steps. With this stage the
 * planner gets a week-by-week path from the runner's present load to the race: weekly minutes, long run, number of runs and
 * the kind of the week. Everything ahead is PROVISIONAL and is anchored again every Monday to what was really run; a planned
 * future week is never used as evidence of an ability.
 *
 * NOTHING HERE IS ACTIVE. All numbers are Coach Peki drafts without a sports-science or medical approval; no approval is
 * documented, and while DEVELOPMENT_DRAFT.status is "draft" only a synthetic `test_only` context can use them. Production
 * and the pilot keep the plan rules they had (`developmentOpen` is false).
 *
 *  SW-S4-1  week path: +10 % back to a volume that was run repeatedly, beyond it +5 % (small weeks: +8 % / +10 min), two
 *           growth weeks per block, deload weeks counted back from the taper.
 *  SW-S4-2  long run: at most +10 % and +15 min (beyond the longest run done twice +10 min), at most half of the week. One
 *           longer run alone counts up to +10 % above that, only within 30 days and with a positive answer.
 *  SW-S4-3  quality ladder per race and phase, at most 15 % of the week, one session in seven days.
 *  SW-S4-4  planning category from records, long-term history or a plausible own report; the evidence stays separate.
 *  SW-S4-5  graded validity of performances and pace estimates (trainingPace.ts).
 *  SW-S4-6 + MED-S4-1  weekly decision: single misses neutral, repeated misses reduce, three nearly empty weeks count as a break.
 *  MED-S4-2 rebuild after a break (healthy reason +20 %, otherwise +10 %).
 */
export type S4ApprovalId = "SW-S4-1" | "SW-S4-2" | "SW-S4-3" | "SW-S4-4" | "SW-S4-5" | "SW-S4-6" | "MED-S4-1" | "MED-S4-2";
export const S4_ALL_APPROVALS: readonly S4ApprovalId[] = ["SW-S4-1", "SW-S4-2", "SW-S4-3", "SW-S4-4", "SW-S4-5", "SW-S4-6", "MED-S4-1", "MED-S4-2"];
export const STAGE4_DOCUMENTED_APPROVALS: ReadonlySet<S4ApprovalId> = new Set<S4ApprovalId>();
export type Category = "I" | "E" | "X";
export const DEVELOPMENT_VERSION = "cp-dev-1";
export const DEVELOPMENT_DRAFT = Object.freeze({
  status: "draft" as "draft" | "approved",
  /** Weekly growth. `provenWeeks`: window for a repeatedly run weekly volume. */
  week: { returnRatio: 1.10, growRatio: 1.05, midRatio: 1.08, midBelow: 180, smallBelow: 80, smallStep: 10, growthPerBlock: 2, loadingPerBlock: 3, provenWeeks: 26 },
  /** Upper end of the usual weekly distance (km): growth stops there; more only if the runner already runs more. */
  weekKm: { "5k": 35, "10k": 45, hm: 50, m: 60 } as Record<GoalKey, number>,
  long: { ratio: 1.10, returnMinutes: 15, growMinutes: 10, tolerance: 1, stepsPerBlock: 2, /** One longer run alone (positive answer needed): days it counts and its largest credit. */ singleDays: 30, singleRatio: 1.10 },
  /** Upper end of the usual long run (km) and its largest share of the week. The absolute caps of config.ts apply as well. */
  longKm: { "5k": 14, "10k": 18, hm: 22, m: 32 } as Record<GoalKey, number>,
  longShare: { "5k": 0.4, "10k": 0.42, hm: 0.45, m: 0.5 } as Record<GoalKey, number>,
  /** A beginner changes to the caps of regular runners after this many tolerated loading weeks and weekly minutes. */
  graduate: { weeks: 6, minutes: 100 },
  quality: { share: 0.145, capMinutes: { I: 9, E: 25, X: 30 } as Record<Category, number>, introMinutes: 9, startWork: 10, workStep: 6 },
  /** Own report: only this share of the stated volume is planned at first; less when the statements do not fit together. */
  selfReport: { share: 0.9, unclear: 0.7 },
  review: { counts: 0.7, longDone: 0.9, more: 1.15, /** Smallest week after repeated gaps without a complaint (a two-week break restarts with half). */ floor: 0.6, /** Three weeks in a row below half of the usual running are treated like a break. */ partial: 0.5, partialWeeks: 3 },
  rebuild: {
    gapDays: 14, start: { short: 0.5, medium: 0.4, long: 0.3 }, shortDays: 27, mediumDays: 41,
    healthy: { ratio: 1.2, maxStep: 40, longRatio: 1.2, longStep: 10 }, careful: { ratio: 1.10, maxStep: 20, longRatio: 1.1, longStep: 5, start: 0.7 },
    doneShare: 0.85, noQualityWeeks: { healthy: 1, careful: 3 },
  },
});
const D = DEVELOPMENT_DRAFT;
export type DevelopmentContext = { scientific: ScientificContext; approvals?: ReadonlySet<S4ApprovalId> };
/** All rules of this stage belong together: they are open as a whole or not at all. */
export function developmentOpen(ctx: DevelopmentContext | undefined): boolean {
  if (!ctx || !scientificPolicyStatus(ctx.scientific).active || (D.status === "draft" && ctx.scientific.mode !== "test_only")) return false;
  const docs = ctx.approvals ?? STAGE4_DOCUMENTED_APPROVALS;
  return S4_ALL_APPROVALS.every((id) => docs.has(id));
}

// ---------------------------------------------------------------------------------------------------------------
// Ability: six separate questions, each with its own source
// ---------------------------------------------------------------------------------------------------------------
/** Where the planning values come from. Never mixed up with the planning category itself. */
export type EvidenceKind = "recorded" | "history" | "self_reported" | "none";
export type AbilityNote = "LONGEST_ABOVE_WEEK" | "EXPERIENCE_VS_VOLUME" | "RESULT_VS_LONGEST" | "CONSISTENCY_VS_VOLUME" | "YEARS_VS_RACES" | "RESULT_IMPLAUSIBLE" | "SELF_ABOVE_RECORDS";
export type Ability = {
  category: Category; evidence: EvidenceKind;
  /** 1 Training experience (own report). */
  experience: { self: "beginner" | "experienced" | "pro"; years?: number; races?: string; regularWeeks?: number };
  /** 2 Endurance of all confirmed runs of the last twelve months: completed training, not a proof of performance. Only `weeks` (regular weeks, they open
   *  the full quality dose) counts independent records alone. */
  endurance: { runs: number; weeks: number; longestMinutes: number; longestKm: number; repeatedLongMinutes: number; over90: number; over120: number; over20km: number; repeatedWeekMinutes: number; bestWeekMinutes: number };
  /** Load the plan may build on (provenLoad): not what was run once, but what was run repeatedly and not rated badly. */
  proven?: ProvenLoad;
  /** 3 Speed: performances with their age. */
  speed: { performances: number; best?: { distanceKm: number; timeMinutes: number; date: string; recorded: boolean } };
  /** 5 Present load. */
  load: { weekMinutes: number; longMinutes: number; longest30: number; daysSinceLastRun?: number };
  /** Own statements (minutes estimated from km), kept apart from the records. */
  stated?: { weekKm: number; longestKm: number; weekMinutes: number; longMinutes: number };
  notes: AbilityNote[];
};
const nth = (v: number[], n: number) => [...v].sort((a, b) => b - a)[n - 1] ?? 0;
const r0 = Math.round, r1 = (x: number) => Math.round(x * 10) / 10;
export const HISTORY_DAYS = 365;
/** Weekly running minutes of the complete calendar weeks before `today`, newest first. */
export function completeWeeks(runs: readonly CanonicalRun[], today: string, count: number): Array<{ monday: string; minutes: number; runs: number; longest: number }> {
  const monday = pekiMondayOf(today), map = new Map<string, CanonicalRun[]>();
  for (const run of runs) { const m = pekiMondayOf(run.day); if (m < monday) map.set(m, [...(map.get(m) ?? []), run]); }
  return Array.from({ length: count }, (_, i) => { const m = pekiAddDays(monday, -7 * (i + 1)), list = map.get(m) ?? []; return { monday: m, minutes: list.reduce((s, r) => s + r.minutes, 0), runs: list.length, longest: Math.max(0, ...list.map((r) => r.minutes)) }; });
}

// --- What was run and what was tolerated are two answers -------------------------------------------------------
/** A missing answer is "unknown": no reason to reduce and no confirmation either. */
export type Tolerance = "positive" | "unknown" | "negative";
/** One answered unit: its day, the linked run and its planned length. */
export type UnitFeedback = { day: string; runId?: string; planned: number; ran: boolean; negative: boolean };
const plannedMinutes = (w: PlannedWorkout) => w.scientific ? w.scientific.durationSeconds / 60 : w.durationMinutes ?? 0;
/** All answers of the given plans (the current one and replaced ones). A race is judged by its result, not as training. */
export const feedbackOf = (plans: readonly Pick<PekiPlan, "weeks">[]): UnitFeedback[] => plans.flatMap((p) => p.weeks ?? []).flatMap((w) => w.workouts ?? []).filter((w) => w.feedback && w.kind !== "race")
  .map((w) => ({ day: w.date, ...(w.linkedActivityId ? { runId: w.linkedActivityId } : {}), planned: plannedMinutes(w), ran: w.status === "completed" || Boolean(w.linkedActivityId), negative: negativeFeedback(w) }));
/** `canonicalRuns().byId`: a record recognised as the same run leads to the one that counts. */
export type RunAliases = ReadonlyMap<string, CanonicalRun>;
/**
 * An answer belongs to exactly one run: the linked one (also through a known duplicate) or, without a link, the only run of
 * its day. A link that leads nowhere never falls back to another run of that day. An answer without a clear run confirms
 * nothing; a bad one still counts for its week, and `blocked` keeps the unanswered runs of its day from carrying a growth.
 */
export function toleranceOf(runs: readonly CanonicalRun[], feedback: readonly UnitFeedback[], aliases?: RunAliases) {
  const ids = new Set(runs.map((r) => r.id)), byRun = new Map<string, UnitFeedback[]>(), byWeek = new Map<string, UnitFeedback[]>(), openBad = new Map<string, UnitFeedback[]>();
  const add = (map: Map<string, UnitFeedback[]>, key: string, f: UnitFeedback) => map.set(key, [...(map.get(key) ?? []), f]);
  const runOf = (f: UnitFeedback): string | undefined => {
    if (f.runId) return [f.runId, aliases?.get(f.runId)?.id].find((id) => id !== undefined && ids.has(id));
    const day = runs.filter((r) => r.day === f.day);
    return day.length === 1 ? day[0].id : undefined;
  };
  for (const f of feedback) {
    add(byWeek, pekiMondayOf(f.day), f);
    if (!f.ran) continue;
    const id = runOf(f);
    if (id) add(byRun, id, f); else if (f.negative) add(openBad, f.day, f);
  }
  const verdict = (list: UnitFeedback[]): Tolerance => list.some((f) => f.negative) ? "negative" : list.length ? "positive" : "unknown";
  const own = (r: CanonicalRun) => byRun.get(r.id) ?? [], answers = (r: CanonicalRun) => own(r).length ? own(r) : openBad.get(r.day) ?? [];
  return { run: (r: CanonicalRun) => verdict(own(r)), week: (monday: string) => verdict(byWeek.get(monday) ?? []),
    blocked: (r: CanonicalRun) => verdict(answers(r)) === "negative", planned: (r: CanonicalRun) => Math.max(0, ...answers(r).map((f) => f.planned)) };
}
/** `confirmed`: every week and long run behind these values has a positive answer (otherwise they are only repeated). */
export type ProvenLoad = { week: number; long: number; confirmed: boolean };
/** Upper bounds for the comparison "had only the plan been run" (explanation of a change, never a dose). */
export type PlannedCaps = { week: (monday: string) => number; long: (day: string) => number };
/**
 * Load that may carry a growth: the second largest week of 26 and the second longest long run (two different days). Weeks
 * and runs with a bad answer do not count here; they stay in every sum, limit and protection rule. One longer run alone
 * counts only while it is less than 30 days old (29 days: inside, exactly 30 days: outside), with a positive answer and at most +10 % above the repeated one.
 * Runs that count as training only (confirmed screenshots) never carry a growth; `completed` includes them to hold what was run.
 */
export function provenLoad(runs: readonly CanonicalRun[], feedback: readonly UnitFeedback[], today: string, caps?: PlannedCaps, aliases?: RunAliases, completed = false): ProvenLoad {
  const tolerance = toleranceOf(runs, feedback, aliases), days = new Map<string, { minutes: number; day: string; tolerance: Tolerance }>();
  const objective = completed ? runs : runs.filter((r) => !r.trainingOnly);
  const weeks = completeWeeks(objective, today, D.week.provenWeeks).map((w) => ({ minutes: Math.min(w.minutes, caps?.week(w.monday) ?? Infinity), tolerance: tolerance.week(w.monday) }))
    .filter((w) => w.tolerance !== "negative").sort((a, b) => b.minutes - a.minutes);
  for (const r of objective) {
    const t = tolerance.run(r), minutes = Math.min(r.minutes, caps?.long(r.day) ?? Infinity);
    if (!tolerance.blocked(r) && minutes > (days.get(r.day)?.minutes ?? 0)) days.set(r.day, { minutes, day: r.day, tolerance: t });
  }
  const [first, second] = [...days.values()].sort((a, b) => b.minutes - a.minutes);
  const alone = Boolean(second && first.tolerance === "positive" && first.day > pekiAddDays(today, -D.long.singleDays));
  return { week: r0(weeks[1]?.minutes ?? 0), long: r0(second ? alone ? Math.min(first.minutes, second.minutes * D.long.singleRatio) : second.minutes : 0),
    confirmed: [...weeks.slice(0, 2), ...[first, second].filter(Boolean)].length === 4 && [...weeks.slice(0, 2), first, second].every((x) => x.tolerance === "positive") };
}
/** What the units of the plan asked for; days outside of the plan stay as they were run. */
export function plannedCaps(plan: Pick<PekiPlan, "weeks" | "scientific">): PlannedCaps {
  const start = plan.scientific!.today, by = new Map<string, number[]>();
  for (const u of plan.weeks.flatMap((w) => w.workouts)) if (u.scientific && u.kind !== "race") { const m = pekiMondayOf(u.date); by.set(m, [...(by.get(m) ?? []), plannedMinutes(u)]); }
  const list = (m: string) => m >= start ? by.get(m) : undefined;
  return { week: (m) => list(m)?.reduce((s, x) => s + x, 0) ?? Infinity, long: (day) => Math.max(...(list(pekiMondayOf(day)) ?? [Infinity])) };
}
/**
 * The load a plan may be built on. Every confirmed run stays completed training (sums, recovery, protection rules). But a run
 * that proves no performance counts here at most as the plan followed on its day asked for, so running more on screenshots
 * alone never becomes the start of a higher plan – not by calculating again, not by changing the plan, not by changing the
 * source in between. Independent records always count in full. `plans`: the current and all replaced plans.
 */
export function creditedRuns(runs: readonly CanonicalRun[], plans: readonly PekiPlan[] = []): CanonicalRun[] {
  const list = plans.flatMap((p) => { const from = p.scientific?.today ?? pekiLocalDay(p.createdAt); return from ? [{ p, from }] : []; }).sort((a, b) => a.from.localeCompare(b.from) || String(a.p.createdAt).localeCompare(String(b.p.createdAt)));
  /** The plan followed on a day: the latest one made before it, until its race. */
  const on = (day: string) => { const at = list.filter((x) => x.from < day).at(-1); return at && day <= at.p.profile.eventDate ? at.p : undefined; };
  if (!list.length || !runs.some((r) => r.trainingOnly)) return [...runs];
  const asked = new Map<string, number[]>(), paceIn = new Map([...new Set(runs.map((r) => pekiMondayOf(r.day)))].flatMap((m) => {
    const list = runs.filter((r) => pekiMondayOf(r.day) === m && (r.km ?? 0) > 0), km = list.reduce((s, r) => s + r.km!, 0); return km > 0 ? [[m, list.reduce((s, r) => s + r.minutes, 0) / km] as const] : [];
  }));
  for (const p of new Set(list.map((x) => x.p))) for (const u of p.weeks.flatMap((w) => w.workouts)) if (u.kind !== "race" && on(u.date) === p) {
    // A session of the former plan has kilometres only: the minutes follow from the runner's own pace of that week.
    const m = pekiMondayOf(u.date), minutes = u.scientific || u.durationMinutes ? plannedMinutes(u) : u.distanceKm * (paceIn.get(m) ?? Infinity); asked.set(m, [...(asked.get(m) ?? []), minutes]);
  }
  const room = new Map<string, number>(), counts = new Map<string, number>();
  for (const [m, units] of asked) room.set(m, units.reduce((s, x) => s + x, 0) - runs.filter((r) => !r.trainingOnly && pekiMondayOf(r.day) === m && on(r.day)).reduce((s, r) => s + r.minutes, 0));
  // The longest run first: the long run keeps its length, the extra minutes are left out at the short ones.
  for (const r of runs.filter((x) => x.trainingOnly && on(x.day) && asked.has(pekiMondayOf(x.day))).sort((a, b) => b.minutes - a.minutes || a.day.localeCompare(b.day) || a.id.localeCompare(b.id))) {
    const m = pekiMondayOf(r.day), minutes = Math.max(0, Math.min(r.minutes, room.get(m)!, Math.max(...asked.get(m)!)));
    counts.set(r.id, minutes); room.set(m, room.get(m)! - minutes);
  }
  return runs.map((r) => counts.has(r.id) ? { ...r, minutes: counts.get(r.id)! } : r);
}
/**
 * Three questions that are never mixed up: what is run now (the anchor), what was tolerated before (`earlier`: the way back may
 * lead there with every confirmed run) and whether more than that may be planned (`free`). New growth needs the recent load
 * itself on independent records, at least the share with which a week counts as run.
 */
export type GrowthBasis = { free: boolean; earlier: { week: number; long: number } };
export function growthBasis(runs: readonly CanonicalRun[], credited: readonly CanonicalRun[], feedback: readonly UnitFeedback[], today: string, aliases?: RunAliases): GrowthBasis {
  const last = runs.reduce((a, r) => r.day > a ? r.day : a, ""), since = pekiAddDays(last || today, -28), recent = credited.filter((r) => r.day > since), sum = (l: readonly CanonicalRun[]) => l.reduce((s, r) => s + r.minutes, 0);
  const { week, long } = provenLoad(credited, feedback, today, undefined, aliases, true);
  const shown = sum(recent.filter((r) => !r.trainingOnly));
  return { free: !recent.length || shown > 0 && shown >= sum(recent) * D.review.counts, earlier: { week, long } };
}
/** Below this share of a load the way back to it is not finished (the same share as in developmentPath). */
const REACHED = 0.98;
export const belowEarlier = (now: number, earlier: number) => now < earlier * REACHED;
/**
 * Stores the way back and the end of the path in an anchor. `restore`: the load tolerated before a reduction, kept until the
 * plan is there again, whatever lowered it. `upTo`: without independent records the path ends there.
 */
export function withTargets(anchor: Anchor, basis: GrowthBasis, on: string, reason: string, stored?: Anchor["restore"]): Anchor {
  const { upTo: _u, restore: _r, ...rest } = anchor, next = { week: Math.min(anchor.week, anchor.limit?.week ?? Infinity), long: Math.min(anchor.long, anchor.limit?.long ?? Infinity) };
  const target = { week: Math.max(basis.earlier.week, stored?.week ?? 0), long: Math.max(basis.earlier.long, stored?.long ?? 0) };
  const back = anchor.novice === undefined || anchor.novice >= NOVICE.length ? belowEarlier(next.week, target.week) : false;
  return { ...rest, ...(back ? { restore: { ...target, since: stored?.since ?? on, reason: stored?.reason ?? reason } } : {}), ...(basis.free ? {} : { upTo: back ? target : basis.earlier }) };
}
const experienceOf = (p: PekiProfile) => { try { return normalizeExperience(p.experience); } catch { return "beginner" as const; } };
type Perf = { distanceKm: number; timeMinutes: number; date: string; kind?: string };
export const statedPerformances = (p: PekiProfile, extra: readonly Perf[] = []): Perf[] => {
  const all: Perf[] = [...(p.performanceResults ?? []), ...extra, ...(p.performanceDistanceKm && p.performanceTimeMinutes && p.performanceDate ? [{ distanceKm: p.performanceDistanceKm, timeMinutes: p.performanceTimeMinutes, date: p.performanceDate }] : [])];
  return all.filter((x, i) => x.timeMinutes > 0 && all.findIndex((y) => y.date === x.date && Math.abs(y.distanceKm - x.distanceKm) < 0.01) === i);
};

export type AssessInput = { profile: PekiProfile; history: Activity[]; basis: BasisSummary & { repeatedLongMinutes?: number }; today: string; performances?: readonly Perf[];
  /** Category of the plan so far: a plan does not lose it because only few own weeks are recorded yet. */
  category?: Category; previous?: Pick<TrainingPacing, "zones" | "index">; feedback?: readonly UnitFeedback[]; /** The plan so far and the replaced ones (creditedRuns). */ plans?: readonly PekiPlan[] };
/** What only independently recorded runs may open (never confirmed screenshots), and the long run that was really completed. */
export type GrowthEvidence = { firstLong: boolean; heldLong?: number; basis: GrowthBasis };
const enduranceOf = (runs: readonly CanonicalRun[], today: string) => {
  const weeks = completeWeeks(runs, today, 52), recent = weeks.slice(0, D.week.provenWeeks).map((w) => w.minutes), minutes = runs.map((r) => r.minutes), kms = runs.map((r) => r.km ?? 0);
  return { weeks, recent, endurance: { runs: runs.length, weeks: weeks.filter((w) => w.runs >= 2).length, longestMinutes: r0(Math.max(0, ...minutes)), longestKm: r1(Math.max(0, ...kms)), repeatedLongMinutes: r0(nth(minutes, 2)),
    over90: minutes.filter((m) => m >= 90).length, over120: minutes.filter((m) => m >= 120).length, over20km: kms.filter((k) => k >= 20).length, repeatedWeekMinutes: r0(nth(recent, 2)), bestWeekMinutes: r0(nth(recent, 1)) } };
};
/**
 * Every confirmed run is completed training: it counts for the present load, the long-run base and the continuity,
 * whoever recorded it. Runs for training only (confirmed screenshots) prove no pace and no performance, never give the
 * category "experienced" and open no growth (`growth`, provenLoad).
 */
export function assessAbility({ profile, history, basis, today, performances = [], category: planned, previous, feedback = [], plans = [] }: AssessInput): { ability: Ability; pacing: TrainingPacing; runs: CanonicalRun[]; growth: GrowthEvidence } {
  const { runs: training, byId } = canonicalRuns(history, pekiAddDays(today, -HISTORY_DAYS), today);
  const runs = training.filter((r) => !r.trainingOnly), credited = creditedRuns(training, plans);
  const objectiveOnly = training.length === runs.length, { endurance } = enduranceOf(training, today), { weeks, endurance: recordedEndurance } = enduranceOf(runs, today);
  const self = experienceOf(profile), years = profile.trainingYears, races = profile.raceExperience, regularWeeks = profile.recentConsistencyWeeks;
  const stated = statedPerformances(profile, performances).filter((p) => p.date <= today);
  const known = stated.map((p) => ({ ...p, race: p.kind === "race_best", recorded: runs.some((r) => r.day === p.date && r.km !== undefined && Math.abs(r.km / p.distanceKm - 1) <= 0.05 && Math.abs(r.minutes / p.timeMinutes - 1) <= 0.05) }));
  const sound = known.filter((p) => { const i = riegelMinutes(p.distanceKm, p.timeMinutes, 10) * 6; return i >= 155 && i <= 720; });
  // --- Do the own statements fit together? ---
  const notes: AbilityNote[] = [], weekKm = profile.currentWeeklyKm, longestKm = profile.recentLongestKm;
  if (weekKm > 0 && longestKm > weekKm * 0.9) notes.push("LONGEST_ABOVE_WEEK");
  if (self !== "beginner" && (weekKm < 12 || longestKm < 6)) notes.push("EXPERIENCE_VS_VOLUME");
  if (sound.some((p) => (Date.parse(today) - Date.parse(p.date)) / 864e5 <= 56 && p.distanceKm > longestKm * 1.5)) notes.push("RESULT_VS_LONGEST");
  if (regularWeeks !== undefined && regularWeeks < 4 && weekKm >= 30) notes.push("CONSISTENCY_VS_VOLUME");
  if (years !== undefined && years < 1 && races === "marathon" && self !== "beginner") notes.push("YEARS_VS_RACES");
  if (sound.length < known.length) notes.push("RESULT_IMPLAUSIBLE");
  // --- Planning category ---
  const observed = basis.blocks.filter((b) => b.coverage === "observed"), recorded = observed.length >= 2;
  const longRaces = races === "hm" || races === "marathon" || sound.some((p) => p.distanceKm > 21);
  const plausible = !notes.length && weekKm >= 18 && longestKm >= 8;
  const categoryOf = (e: Ability["endurance"], any: boolean, covered: number, regular: boolean): { category: Category; evidence: EvidenceKind } => {
    const history8 = e.weeks >= 8 && e.repeatedWeekMinutes >= 100;
    if (covered >= 2 || history8) {
      const established = regular || history8 || (e.repeatedWeekMinutes >= 100 && e.repeatedLongMinutes >= 45 && self !== "beginner");
      // Experienced: a long run of two hours or 20 km is on record, or the report of long races is supported by a solid volume.
      const deep = e.over120 > 0 || e.over20km > 0 || e.repeatedLongMinutes >= 90;
      return { evidence: covered >= 2 ? "recorded" : "history", category: basis.level === "X" || (established && self !== "beginner" && e.repeatedWeekMinutes >= 180 && (deep || longRaces)) ? "X" : established ? "E" : "I" };
    }
    const steady = (years ?? 0) >= 2 || (regularWeeks ?? 0) >= 12, deep = weekKm >= 35 && longestKm >= 16 && (longRaces || steady) || weekKm >= 45 && steady;
    return { evidence: weekKm > 0 || longestKm > 0 ? "self_reported" : any ? "recorded" : "none", category: plausible ? self !== "beginner" && deep ? "X" : self !== "beginner" || (weekKm >= 25 && longestKm >= 10) ? "E" : "I"
      : self !== "beginner" && weekKm >= 25 && longestKm >= 8 ? "E" : "I" };
  };
  const order: Category[] = ["I", "E", "X"], established = basis.level === "E" || basis.level === "X";
  let weekMedian = basis.weeklyMinutes ?? 0, { category, evidence } = categoryOf(endurance, training.length > 0, observed.length, established);
  if (!objectiveOnly) {
    // The same continuity as for level E (assessBasis), taken from every confirmed run; "experienced" stays with independent records or statements.
    const perWeek = observed.map((b) => credited.filter((r) => r.day >= b.from && r.day <= b.to).reduce((s, r) => s + r.minutes, 0)).sort((a, b) => a - b), mid = Math.floor(perWeek.length / 2), E = H.establishedBase.value, C = H.consistencyHint.value;
    weekMedian = perWeek.length ? r0(perWeek.length % 2 ? perWeek[mid] : (perWeek[mid - 1] + perWeek[mid]) / 2) : 0;
    const regular = basis.level !== "R" && basis.blocks.filter((b) => b.runs >= C.runsPerBlock).length >= C.blocks && weekMedian >= E.weeklyMinutes && (repeatedLongMinutes(training.filter((r) => r.day >= pekiAddDays(today, -29))) ?? 0) >= E.longestMinutes;
    const independent = categoryOf(recordedEndurance, runs.length > 0, basis.blocks.filter((b) => runs.some((r) => r.day >= b.from && r.day <= b.to)).length, established).category;
    category = categoryOf(endurance, true, observed.length, established || regular).category;
    if (category === "X" && independent !== "X") category = "E";
  }
  if (planned && order.indexOf(planned) > order.indexOf(category)) category = planned;
  const pacing = trainingPacing({ goalKm: profile.distanceKm, goalMinutes: profile.goalTimeMinutes, today, category, performances: sound, runs: runs.map((r) => ({ day: r.day, minutes: r.minutes, km: r.km })),
    observedEasy: basis.easyPaceSecondsPerKm ?? profile.easyPaceSecondsPerKm, weeklyKm: Math.max(weekKm, 20), ...(previous ? { previous } : {}),
    trainedSince: (day) => { const since = weeks.filter((w) => w.monday >= day); return since.length >= 4 && since.filter((w) => w.runs >= 2).length >= since.length * 0.8; } });
  const easy = (pacing.zones.easy.min + pacing.zones.easy.max) / 2 / 60, statedWeek = r0(weekKm * easy), statedLong = r0(longestKm * easy);
  // --- Present load ---
  const minutesSince = (list: readonly CanonicalRun[], days: number) => list.filter((r) => r.day >= pekiAddDays(today, -days)).map((r) => r.minutes);
  const longOf = (list: readonly CanonicalRun[]) => evidence === "history" ? nth(minutesSince(list, 41), 1) : nth(minutesSince(list, 41), 2) || r0(Math.max(0, ...minutesSince(list, 29)));
  const last = training.length ? training.reduce((a, r) => r.day > a ? r.day : a, "") : undefined;
  let weekMinutes = 0, longMinutes = 0, longest30 = r0(Math.max(0, ...minutesSince(training, 29)));
  const fromRuns = recorded || evidence === "history";
  if (recorded) {
    weekMinutes = weekMedian; longMinutes = longOf(credited);
    if (weekKm > 0 && statedWeek > weekMinutes * 1.5 && statedWeek - weekMinutes > 40) notes.push("SELF_ABOVE_RECORDS");
  } else if (evidence === "history") { weekMinutes = nth(completeWeeks(credited, today, 8).map((w) => w.minutes), 2); longMinutes = longOf(credited); }
  else if (evidence === "self_reported") {
    const share = notes.length ? D.selfReport.unclear : D.selfReport.share;
    weekMinutes = statedWeek * share; longMinutes = Math.min(statedLong * share, weekMinutes * 0.6); longest30 = Math.max(longest30, r0(statedLong));
  }
  const basis28 = growthBasis(training, credited, feedback, today, byId);
  // While only an own statement describes the load, a few runs without proof take nothing away from it and add nothing to it.
  if (!fromRuns && !basis28.free) basis28.earlier = { week: Math.max(basis28.earlier.week, r0(weekMinutes), notes.length ? 0 : statedWeek), long: Math.max(basis28.earlier.long, r0(longMinutes), notes.length ? 0 : statedLong) };
  return {
    pacing, runs: training,
    growth: { basis: basis28, firstLong: objectiveOnly || !fromRuns || longOf(runs) >= longMinutes - 0.5, ...(objectiveOnly ? {} : { heldLong: provenLoad(credited, feedback, today, undefined, byId, true).long }) },
    ability: {
      category, evidence, experience: { self, ...(years === undefined ? {} : { years }), ...(races ? { races } : {}), ...(regularWeeks === undefined ? {} : { regularWeeks }) }, endurance: { ...endurance, weeks: recordedEndurance.weeks }, proven: provenLoad(runs, feedback, today, undefined, byId),
      speed: { performances: sound.length, ...(pacing.source === "performance" && pacing.reference ? { best: pacing.reference } : {}) },
      load: { weekMinutes: r0(weekMinutes), longMinutes: r0(longMinutes), longest30, ...(last ? { daysSinceLastRun: r0((Date.parse(today) - Date.parse(last)) / 864e5) } : {}) },
      ...(weekKm > 0 || longestKm > 0 ? { stated: { weekKm, longestKm, weekMinutes: statedWeek, longMinutes: statedLong } } : {}), notes,
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Week path
// ---------------------------------------------------------------------------------------------------------------
export type DevWeek = {
  monday: string; kind: "load" | "deload" | "taper";
  minutes: number; long: number; runs: number;
  /** Which absolute caps apply; a beginner reaches "E" only after tolerated weeks. */
  cap: Category; step: "start" | "return" | "growth" | "hold" | "rebuild" | "deload" | "taper";
  /** The long run of this week is longer than the one of the loading week before. */
  longStep: boolean;
  /** Walk-run week of a complete beginner (index of NOVICE). */
  novice?: number;
};
/** A run counts as the long run of its week from this length on (shortest long run of the library). */
export const MIN_LONG = 30;
/** Where the path starts: the last loading week that counts. Rewritten every Monday from what was really run. */
export type Anchor = {
  week: number; long: number; grow: boolean; growLong: boolean;
  /** Growth steps already used in the running block. */
  grown: number; longGrown: number;
  mode: "normal" | "rebuild"; rebuild?: { week: number; long: number; since: string; healthy: boolean };
  novice?: number; loads: number;
  /** Largest next loading week and long run (openingLimits), so the path never starts above what the server accepts. */
  limit?: { week: number; long: number };
  /** A reported illness or complaint: nothing grows until a later review sees a normal state again. */
  frozen?: boolean;
  /** Load tolerated before it was lowered (break, tiredness, complaint, missed training): the plan may return there, step by step. */
  restore?: { week: number; long: number; since: string; reason: string };
  /** Without independent records of the recent load the path ends here (`restore`, or what was tolerated before); absent: free. */
  upTo?: { week: number; long: number };
};
/** Walk-run start of a complete beginner: one step per tolerated week, then continuous easy runs. */
export const NOVICE_AFTER = 20;
export const NOVICE = [["W02", "5x1/2"], ["W02", "6x1/2"], ["W03", "5x1.5/1.5"], ["W03", "5x2/1"], ["W04", "20"]] as const;
/** Minutes of one such run (warm-up walk included) and the continuous running after the last step. */
const NOVICE_RUN = { minutes: 30, after: NOVICE_AFTER };
const grid = (m: number) => m < 50 ? Math.floor(m + 1e-9) : Math.floor(m / 5 + 1e-9) * 5;

export type PathInput = {
  goal: GoalKey; category: Category; days: number; start: string; planStart: string; raceDay: string; taperFrom: string; anchor: Anchor;
  proven: { week: number; long: number };
  /** Long run completed repeatedly, including runs that carry no growth: it is held, never exceeded, above the usual length of the goal. */
  heldLong?: number; pacing: Pick<TrainingPacing, "zones">; taperFactor: (daysToRace: number) => number; previous?: readonly DevWeek[];
};
export function developmentPath(input: PathInput): DevWeek[] {
  const { goal, anchor, proven, planStart, raceDay, taperFrom } = input, z = input.pacing.zones;
  const easy = (z.easy.min + z.easy.max) / 2 / 60, longPace = (z.long.min + z.long.max) / 2 / 60;
  const mondays: string[] = [];
  for (let m = pekiMondayOf(input.start); m <= raceDay; m = pekiAddDays(m, 7)) mondays.push(m);
  const loads = mondays.filter((m) => pekiAddDays(m, 6) < taperFrom), lastLoad = loads.at(-1);
  const block = D.week.loadingPerBlock + 1, back = (m: string) => r0((Date.parse(lastLoad!) - Date.parse(m)) / 6048e5);
  const since = anchor.rebuild?.since;
  // Deload weeks are counted back from the taper, so the last weeks before it are the highest ones. Never in the first two
  // weeks of a plan and not while the load after a break is still low.
  const isDeload = (m: string) => back(m) % block === block - 1 && m >= pekiAddDays(planStart, 14) && !(anchor.mode === "rebuild" && since && m < pekiAddDays(pekiMondayOf(since), 21));
  // Without proof of the recent load the path leads back to what was tolerated before and ends there; it never grows beyond.
  const upTo = anchor.upTo && { week: Math.max(anchor.upTo.week, anchor.week), long: Math.max(anchor.upTo.long, anchor.long) }, target = upTo ?? proven;
  const ceiling = upTo?.week ?? Math.max(D.weekKm[goal] * easy, proven.week, anchor.week);
  const out: DevWeek[] = [];
  let week = anchor.week, long = anchor.long, grown = anchor.grown, longGrown = anchor.longGrown, first = true, novice = anchor.novice, count = anchor.loads, rebuilding = anchor.mode === "rebuild", opened = false;
  const runsOf = (minutes: number, l: number, cap: Category) => {
    const most = Math.min(input.days, cap === "I" ? 4 : cap === "E" ? 5 : 6);
    let n = most;
    while (n > Math.min(2, most) && (minutes - l) / Math.max(1, n - 1) < 20 - 1e-6) n -= 1;
    return n;
  };
  for (const monday of mondays) {
    if (!lastLoad || monday > lastLoad) {
      // Taper: the daily factors of config.ts applied to the last regular week.
      const day = (d: string) => input.taperFactor(r0((Date.parse(raceDay) - Date.parse(d)) / 864e5));
      const list = Array.from({ length: 7 }, (_, i) => pekiAddDays(monday, i)).filter((d) => d < raceDay);
      const minutes = Math.floor(list.reduce((s, d) => s + week / 7 * day(d), 0)), cap = out.at(-1)?.cap ?? input.category;
      const l = list.length === 7 ? grid(long * day(list[6])) : 0;
      out.push({ monday, kind: "taper", minutes, long: l >= MIN_LONG ? l : 0, runs: runsOf(minutes, l, cap), cap, step: "taper", longStep: false, ...(novice !== undefined && novice < NOVICE.length ? { novice: Math.max(0, novice - 1) } : {}) });
      continue;
    }
    const cap: Category = input.category !== "I" ? input.category : count >= D.graduate.weeks && week >= D.graduate.minutes ? "E" : "I";
    if (isDeload(monday) && novice !== undefined && novice < NOVICE.length) {
      // A lighter walk-run week: one run less, one step easier.
      const runs = Math.max(2, Math.min(input.days, 3) - 1);
      out.push({ monday, kind: "deload", minutes: Math.min(input.days, runs) * NOVICE_RUN.minutes, long: 0, runs: Math.min(input.days, runs), cap, step: "deload", longStep: false, novice: Math.max(0, novice - 1) });
      grown = 0; longGrown = 0; first = false;
      continue;
    }
    if (isDeload(monday)) {
      out.push({ monday, kind: "deload", minutes: Math.floor(week * (1 - H.deloadReduction.value)), long: grid(long * (1 - H.deloadReduction.value)), runs: runsOf(week, long, cap), cap, step: "deload", longStep: false });
      grown = 0; longGrown = 0; first = false;
      continue;
    }
    if (novice !== undefined && novice < NOVICE.length) {
      if (!first || anchor.grow) novice += first && anchor.loads === 0 ? 0 : 1;
      if (novice < NOVICE.length) {
        const runs = Math.min(input.days, 3), minutes = NOVICE_RUN.minutes * runs;
        out.push({ monday, kind: "load", minutes, long: 0, runs, cap: "I", step: first ? "start" : "growth", longStep: false, novice }); week = NOVICE_RUN.after * runs; long = NOVICE_RUN.after; first = false; count += 1;
        continue;
      }
    }
    // --- week ---
    // A week that has to be repeated stays the next LOADING week, also when a lighter week comes first.
    const opening = !opened, mayGrow = !anchor.frozen && (opening ? anchor.grow : true), R = anchor.rebuild?.healthy ? D.rebuild.healthy : D.rebuild.careful;
    let step: DevWeek["step"] = first && anchor.loads === 0 ? "start" : "hold";
    if (mayGrow) {
      const before = week;
      if (rebuilding && anchor.rebuild && week < anchor.rebuild.week * D.rebuild.doneShare) { week = Math.min(week * R.ratio, week + R.maxStep, anchor.rebuild.week); step = "rebuild"; }
      else {
        rebuilding = false;
        if (belowEarlier(week, target.week)) { week = Math.min(week * D.week.returnRatio, Math.max(target.week, week * D.week.growRatio)); step = "return"; }
        else if (!upTo && grown < D.week.growthPerBlock && week < ceiling) {
          week = week < D.week.smallBelow ? week + D.week.smallStep : week * (week < D.week.midBelow ? D.week.midRatio : D.week.growRatio); step = "growth"; grown += 1;
        }
      }
      week = Math.min(week, ceiling, opening && anchor.limit ? anchor.limit.week : Infinity);
      if (week <= before + 0.5) { week = before; step = "hold"; }
    }
    // --- long run ---
    const [absMinutes, absKm] = H.longRunAbsoluteCaps.value[goal][cap], runs = runsOf(week, 0, cap);
    const share = runs >= 3 ? D.longShare[goal] : runs === 2 ? 0.6 : 1;
    // The distance cap holds at the fast end of the long-run pace, also with faster sections in it.
    const longCap = Math.min(absMinutes, absKm * z.long.min * 0.96 / 60, Math.max(D.longKm[goal] * longPace, Math.min(Math.max(proven.long, input.heldLong ?? 0), anchor.long)), week * share);
    const beforeLong = long;
    if (!anchor.frozen && (opening ? anchor.growLong : true)) {
      if (rebuilding && anchor.rebuild && long < anchor.rebuild.long * D.rebuild.doneShare) long = Math.min(long * R.longRatio, long + R.longStep, anchor.rebuild.long);
      else if (long < target.long) long = Math.min(long * D.long.ratio + D.long.tolerance, long + D.long.returnMinutes, upTo?.long ?? Infinity);
      else if (!upTo && longGrown < D.long.stepsPerBlock) { long = Math.min(long * D.long.ratio + D.long.tolerance, long + D.long.growMinutes); longGrown += 1; }
    }
    if (opening && anchor.limit) { week = Math.min(week, anchor.limit.week); long = Math.min(long, anchor.limit.long); }
    opened = true;
    long = grid(Math.min(long, longCap));
    out.push({ monday, kind: "load", minutes: r0(week), long, runs: runsOf(week, long, cap), cap, step, longStep: long > beforeLong });
    first = false; count += 1;
  }
  return out;
}

/** The first anchor of a plan. `growLong`: false while the long-run base rests on runs that carry no growth; its length is held. `basis`: what growth may rest on. */
export function firstAnchor(ability: Ability, today: string, growLong = true, basis?: GrowthBasis): Anchor {
  const anchor = startAnchor(ability, today, growLong, basis);
  return basis ? withTargets(anchor, basis, today, anchor.mode === "rebuild" ? "CAREFUL_RETURN" : "EARLIER_LOAD") : anchor;
}
function startAnchor(ability: Ability, today: string, firstLong: boolean, basis?: GrowthBasis): Anchor {
  const L = ability.load, limited = basis && !basis.free ? basis.earlier : undefined, growLong = firstLong || Boolean(limited && L.longMinutes < limited.long);
  const base = { grow: false, growLong, grown: 0, longGrown: 0, loads: 0 }, gap = L.daysSinceLastRun, before = Math.max(limited?.week ?? ability.endurance.repeatedWeekMinutes, L.weekMinutes);
  if (ability.evidence !== "self_reported" && gap !== undefined && gap >= D.rebuild.gapDays && before >= 60) return rebuildAnchor(before, Math.max(limited?.long ?? ability.endurance.repeatedLongMinutes, 30), gap, false, today);
  if (L.weekMinutes < 45 && L.longMinutes < 20 && ability.endurance.repeatedLongMinutes < 20) return { ...base, week: 0, long: 0, novice: 0, mode: "normal" };
  // The first long run takes the first step at once (at most +10 % on a duration that was run twice), the week does not.
  const long = Math.max(20, L.longMinutes || L.weekMinutes * 0.35);
  return { ...base, week: Math.max(40, L.weekMinutes), long, grow: belowEarlier(L.weekMinutes, limited?.week ?? ability.proven?.week ?? ability.endurance.repeatedWeekMinutes), mode: "normal" };
}
export function rebuildAnchor(week: number, long: number, gap: number, healthy: boolean, since: string): Anchor {
  const s = D.rebuild.start, share = (gap <= D.rebuild.shortDays ? s.short : gap <= D.rebuild.mediumDays ? s.medium : s.long) * (healthy ? 1 : D.rebuild.careful.start);
  return { week: Math.max(40, week * share), long: Math.max(20, Math.min(60, long * share)), grow: false, growLong: false, grown: 0, longGrown: 0, loads: 0, mode: "rebuild", rebuild: { week: r0(week), long: r0(long), since, healthy } };
}

// ---------------------------------------------------------------------------------------------------------------
// Goal: base, realism of the time and uncertainty are separate answers
// ---------------------------------------------------------------------------------------------------------------
export type GoalRealism = "realistic" | "ambitious" | "very_ambitious" | "not_realistic_now" | "not_assessable" | "no_goal";
export type GoalBase = "not_recorded" | "solid" | "building" | "thin";
export type GoalView = {
  /** Estimated race time from today's paces (range); never a promise and not a proven performance. */
  estimate: { minutes: number; from: number; to: number; confidence: TrainingPacing["confidence"] } | null;
  goalMinutes?: number; realism: GoalRealism;
  /** Assumed development until the race if the training succeeds (assumption, provisional). */
  expected?: { from: number; to: number };
  /** Running volume and long run compared with what is usual for the distance: shown by records so far, and once the plan is done. */
  baseNow: GoalBase; basePlanned: GoalBase;
  weeksToRace: number; timeShort: boolean;
  planned: { peakWeekMinutes: number; longestMinutes: number };
};
/** Usual lower ends of the peak (weekly km, long-run km): orientation for the base only, never a target for the plan. */
const ORIENTATION: Record<GoalKey, [number, number]> = { "5k": [20, 8], "10k": [25, 12], hm: [30, 16], m: [40, 25] };
export function assessGoal(ability: Ability, pacing: TrainingPacing, weeks: readonly DevWeek[], profile: PekiProfile, goal: GoalKey, today: string, timeShort: boolean): GoalView {
  const peak = Math.max(0, ...weeks.map((w) => w.minutes)), longest = Math.max(0, ...weeks.map((w) => w.long)), easy = (pacing.zones.easy.min + pacing.zones.easy.max) / 2 / 60;
  const E = ability.endurance, own = ability.evidence === "self_reported" ? { week: 0, long: 0 } : { week: E.repeatedWeekMinutes, long: E.longestMinutes };
  const known = pacing.confidence !== "rough", spread = PACE_RULES.widen[pacing.confidence] + (goal === "m" ? 0.05 : goal === "hm" ? 0.03 : 0.02);
  const minutes = estimateRaceMinutes(pacing.index, profile.distanceKm, Math.max(20, Math.max(peak, own.week) / easy * 0.8)), goalMinutes = profile.goalTimeMinutes;
  const toRace = Math.floor((Date.parse(profile.eventDate) - Date.parse(today)) / 6048e5), loads = weeks.filter((w) => w.kind === "load").length;
  const gain = Math.min(0.05, loads * (ability.category === "I" ? 0.004 : ability.category === "E" ? 0.0025 : 0.002));
  const d = goalMinutes ? minutes / goalMinutes - 1 : 0;
  const [wKm, lKm] = ORIENTATION[goal], longPace = (pacing.zones.long.min + pacing.zones.long.max) / 120;
  const baseOf = (week: number, long: number): GoalBase => { const share = Math.min(week / easy / wKm, long / longPace / lKm); return share >= 0.95 ? "solid" : share >= 0.7 ? "building" : "thin"; };
  return {
    estimate: known ? { minutes: r0(minutes), from: r0(minutes * (1 - spread / 2)), to: r0(minutes * (1 + spread)), confidence: pacing.confidence } : null,
    ...(goalMinutes ? { goalMinutes } : {}), realism: !goalMinutes ? "no_goal" : !known ? "not_assessable" : d <= 0.01 ? "realistic" : d <= 0.05 ? "ambitious" : d <= 0.1 ? "very_ambitious" : "not_realistic_now",
    ...(known ? { expected: { from: r0(minutes * (1 - gain)), to: r0(minutes) } } : {}),
    baseNow: own.week || own.long ? baseOf(own.week, own.long) : "not_recorded", basePlanned: baseOf(Math.max(peak, own.week), Math.max(longest, own.long)), weeksToRace: toRace, timeShort,
    planned: { peakWeekMinutes: peak, longestMinutes: longest },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Stored state
// ---------------------------------------------------------------------------------------------------------------
export type DevelopmentDecision = "start" | "continue" | "hold" | "reduce" | "rebuild" | "more" | "pace";
export type DevelopmentState = {
  version: typeof DEVELOPMENT_VERSION; planStart: string; ability: Ability; pacing: TrainingPacing; anchor: Anchor; weeks: DevWeek[]; goal: GoalView;
  decision: { kind: DevelopmentDecision; reasons: string[]; on: string };
  /** Completed quality units per family: the ladder continues where the runner really is. */
  ladder: Partial<Record<QualityFamily, number>>;
  /** Largest quality work completed so far in this plan (minutes; since the last break). */
  bestWork?: number;
  /** Performances entered after the plan was created (the profile is immutable). */
  performances: Array<{ distanceKm: number; timeMinutes: number; date: string; kind?: string }>;
};
export type QualityFamily = "strides" | "fartlek" | "progression" | "distance" | "time" | "threshold" | "tempo" | "race" | "longRace" | "longFast";
export const TEMPLATE_FAMILY: Readonly<Record<string, QualityFamily>> = { W25: "distance", W26: "time", W27: "fartlek", W28: "threshold", W29: "tempo", W30: "progression", W31: "race", W34: "strides" };
export const familyOfUnit = (templateId: string, variant: string): QualityFamily | undefined => templateId === "W32" ? /x\d+s/.test(variant) ? "longRace" : "longFast" : TEMPLATE_FAMILY[templateId];
/**
 * What counts as run (SW-S4-6), used by the weekly decision, the plan check and the server validation alike, so none of
 * them blocks what another one planned. A week counts with its target when at least 70 % of the plan was run and a long
 * run when at least 90 % was run: small deviations are normal. Everything else counts with the minutes really run.
 * Load that was rated badly counts at most as planned: the extra part of it opens no larger step. The same holds for runs
 * that count as training only (confirmed screenshots): they are completed load, but no more than the plan asked for.
 * `weekLimit` / `longLimit`: one step above it (after a break: one step of the way back).
 */
export type DevelopmentReference = { week: number; long: number; weekLimit: number; longLimit: number };
export function developmentReference(plan: Pick<PekiPlan, "weeks" | "scientific">, runs: readonly CanonicalRun[], today: string, caps?: PlannedCaps, aliases?: RunAliases): DevelopmentReference | undefined {
  const s = plan.scientific?.development;
  if (!s) return undefined;
  const monday = pekiMondayOf(today), since = s.anchor.rebuild ? s.anchor.rebuild.since : "", start = plan.scientific!.today;
  const units = plan.weeks.flatMap((w) => w.workouts).filter((w) => w.scientific && w.kind !== "race"), length = (w: { scientific?: { durationSeconds: number } }) => w.scientific!.durationSeconds / 60;
  // The next long run may be up to a week away and still has to look back on 30 days.
  const real = runs.filter((r) => r.day <= today && r.day >= since), in30 = real.filter((r) => r.day >= pekiAddDays(today, -23));
  const tolerance = toleranceOf(real, feedbackOf([plan]), aliases), asked = plannedCaps(plan);
  const credit = (r: CanonicalRun) => Math.min(r.minutes, tolerance.blocked(r) ? tolerance.planned(r) : Infinity, r.trainingOnly ? asked.long(r.day) : Infinity, caps?.long(r.day) ?? Infinity);
  let week = 0, long = Math.max(0, ...in30.map(credit));
  for (let i = 1; i <= 4; i += 1) {
    const from = pekiAddDays(monday, -7 * i), to = pekiAddDays(from, 6), own = s.weeks.find((w) => w.monday === from), done = real.filter((r) => r.day >= from && r.day <= to);
    const minutes = done.reduce((n, r) => n + r.minutes, 0), objective = done.reduce((n, r) => n + (r.trainingOnly ? 0 : r.minutes), 0), mine = units.filter((u) => u.date >= from && u.date <= to), planned = mine.reduce((n, u) => n + length(u), 0);
    const counts = own?.kind === "load" && from >= start && planned > 0 && minutes >= planned * D.review.counts;
    week = Math.max(week, Math.min(minutes, tolerance.week(from) === "negative" ? asked.week(from) : Infinity, objective < minutes ? Math.max(objective, asked.week(from)) : Infinity, caps?.week(from) ?? Infinity), counts ? Math.min(own!.minutes, planned * 1.1 + 5) : 0);
    const longest = Math.max(0, ...mine.filter((u) => u.kind === "long").map(length));
    if (longest && Math.max(0, ...done.map((r) => r.minutes)) >= longest * D.review.longDone) long = Math.max(long, longest);
  }
  const back = s.anchor.rebuild && s.anchor.mode === "rebuild" ? s.anchor.rebuild : undefined, R = back?.healthy ? D.rebuild.healthy : D.rebuild.careful;
  const weekLimit = back ? Math.max(Math.min(week * R.ratio, week + R.maxStep), s.anchor.week) : Math.max(week * D.week.returnRatio, week < D.week.smallBelow ? week + D.week.smallStep : 0);
  const longLimit = back ? Math.max(Math.min(long * R.longRatio, long + R.longStep), s.anchor.long) : long * D.long.ratio;
  return { week, long, weekLimit: weekLimit + 2, longLimit: Math.max(MIN_LONG, longLimit + D.long.tolerance) };
}
/** The next loading week and its long run: one step above what counts as run, or the start of the plan while nothing is recorded. */
export function openingLimits(ref: DevelopmentReference, previous: DevelopmentState): { week: number; long: number } {
  const start = previous.anchor, own = previous.ability.evidence === "self_reported" || start.loads === 0;
  return { week: Math.max(ref.weekLimit, 50, own ? start.week * D.week.returnRatio : 0), long: Math.max(ref.longLimit, own ? start.long * D.long.ratio + D.long.tolerance : 0) };
}
/** A run of the development plan that was run about as planned: known in advance, no warning sign. */
export function runAsPlanned(plan: Pick<PekiPlan, "weeks" | "scientific">, run: { day: string; minutes: number }): boolean {
  if (!plan.scientific?.development) return false;
  return plan.weeks.some((w) => w.workouts.some((u) => u.date === run.day && u.scientific && u.kind !== "race" && u.status !== "missed" && run.minutes <= u.scientific.durationSeconds / 60 * 1.08 + 2));
}
/** Limits for the shared validators; undefined for every plan without a development state. */
export function developmentLimits(plan: Pick<PekiPlan, "scientific">) {
  const s = plan.scientific?.development;
  if (!s) return undefined;
  const byMonday = new Map(s.weeks.map((w) => [w.monday, w]));
  return { qualityMinutes: D.quality.capMinutes[s.ability.category === "I" ? "E" : s.ability.category], weekOf: (day: string) => byMonday.get(pekiMondayOf(day)) };
}
export type { SciPhase };
