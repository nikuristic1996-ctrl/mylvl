import type { Activity } from "../../activity/activity.ts";
import { averageFromSplits, hardZoneShare, RUN_DETAIL_LIMITS, recordedSummary, runDetailsOk, type StoredRunDetails } from "../../activity/runDetails.ts";
import type { PekiPlan, PlannedWorkout } from "../pekiEngine.ts";
import { pekiAddDays } from "../pekiRunEligibility.ts";
import { SCIENTIFIC_APPROVAL, scientificPolicyStatus, type ScientificContext } from "./config.ts";
import { negativeFeedback } from "./feedback.ts";
import { canonicalRuns, dayDiff } from "./observation.ts";

/**
 * Longer-term performance trend (order 83623, docs/scientific-training/CP_SCIENTIFIC_PERFORMANCE_TREND.md): external load
 * (distance, time, pace) against internal load (heart rate, RPE) over several comparable runs of ONE runner.
 *
 * LOCKED. No approval is documented; while TREND_DRAFT.status is "draft" only a synthetic `test_only` context opens it. Open, it
 * is one more input of the weekly review (`internalLoad`): it can hold a planned increase and it decides whether more than
 * planned counts. It never lifts a protective rule, never delays a reduction, and the runner still confirms every change.
 *
 *  SW-HR-1   which runs are comparable: same kind of session, similar duration, pace and climb
 *  SW-HR-2   window of 6 to 10 such runs within 8 weeks, and when a difference counts
 *  SW-HR-3   individual references of the heart rate and "easy run too hard"
 *  MED-HR-1  use of heart rate at all (medication, illness, arrhythmia change it without a change of fitness)
 */
export type TrendApprovalId = "SW-HR-1" | "SW-HR-2" | "SW-HR-3" | "MED-HR-1";
export const TREND_ALL_APPROVALS: readonly TrendApprovalId[] = ["SW-HR-1", "SW-HR-2", "SW-HR-3", "MED-HR-1"];
export const TREND_DOCUMENTED_APPROVALS: ReadonlySet<TrendApprovalId> = new Set<TrendApprovalId>();
export const TREND_DRAFT = Object.freeze({
  status: "draft" as "draft" | "approved",
  /** Six is the smallest number at which three against three can be told from chance at 5 % (1 of 20 orders). */
  window: { minRuns: 6, maxRuns: 10, days: 56, chance: 0.05 },
  /** Smaller differences lie inside the day-to-day variation of the heart rate at the same pace, even in the laboratory. */
  minChange: 0.02,
  comparable: { durationRatio: 1.35, paceSpread: 0.08, climbPerKm: 10 },
  /** Share of an INDIVIDUAL maximum. Never an absolute heart rate. */
  hardShare: 0.85,
  /** Without such a limit: share of the run in zones 4 and 5 of the runner's own app. */
  hardZoneShare: 0.5, hardDays: 2, hardWindowDays: 14, referenceDays: 365,
  /** Two sources of the same run may differ by this much; beyond it nobody knows which one is right. */
  sourceSpreadBpm: 5,
});
const D = TREND_DRAFT;
export type TrendContext = { scientific: ScientificContext; approvals?: ReadonlySet<TrendApprovalId> };
/** Production and pilot: always false (draft, no documented approval). */
export function trendOpen(ctx: TrendContext | undefined): boolean {
  if (!ctx || !scientificPolicyStatus(ctx.scientific).active) return false;
  const docs = ctx.approvals ?? TREND_DOCUMENTED_APPROVALS;
  return (D.status === "approved" && SCIENTIFIC_APPROVAL.clinicalSafetyCopy === "APPROVED" || ctx.scientific.mode === "test_only") && TREND_ALL_APPROVALS.every((id) => docs.has(id));
}

export type HeartRateNote = "HEART_RATE_MISSING" | "HEART_RATE_IMPLAUSIBLE" | "HEART_RATE_SOURCES_DIFFER";
export type RunFacts = {
  id: string; day: string; minutes: number; km?: number;
  /** Kind of the planned session; `free` = run without one (compared only with other free runs). */
  kind: string; demanding: boolean;
  heartRate?: number; maximumHeartRate?: number; zoneFourFrom?: number; hardZoneShare?: number; climbPerKm?: number; rpe?: number; negative: boolean; note?: HeartRateNote;
};
const workoutsOf = (plan: PekiPlan) => plan.weeks.flatMap((w) => w.workouts);
/**
 * The same values give the same result whatever their origin (order 83624): watch, screenshot and own entry are read alike.
 * One heart rate per run, or none with the reason. Nothing is estimated or averaged between sources.
 */
function heartRateOf(rows: readonly StoredRunDetails[], seconds: number): { value?: number; note?: HeartRateNote } {
  const [min, max] = RUN_DETAIL_LIMITS.bpm, all = rows.flatMap((r) => {
    const average = r.details.averageHeartRateBpm ?? averageFromSplits(r.details, seconds);
    return average === undefined ? [] : [{ ...r.details, averageHeartRateBpm: average }];
  }), peaks = rows.flatMap((r) => r.details.maximumHeartRateBpm ?? []);
  if (!all.length) return { note: "HEART_RATE_MISSING" };
  if (all.some((d) => d.averageHeartRateBpm < min || d.averageHeartRateBpm > max || peaks.some((p) => p < d.averageHeartRateBpm))) return { note: "HEART_RATE_IMPLAUSIBLE" };
  const values = all.map((d) => d.averageHeartRateBpm);
  if (Math.max(...values) - Math.min(...values) > D.sourceSpreadBpm) return { note: "HEART_RATE_SOURCES_DIFFER" };
  return { value: values[0] };
}
/**
 * The runs every load calculation counts (canonicalRuns: each run once, whatever source), with what is known about the effort.
 * `details` holds the stored rows by activity id; the Garmin summary comes from the activity itself.
 */
export function runFacts(input: { plans: readonly PekiPlan[]; activities: Activity[]; details?: ReadonlyMap<string, readonly StoredRunDetails[]>; from: string; today: string }): RunFacts[] {
  const { runs, byId } = canonicalRuns(input.activities, input.from, input.today), units = input.plans.flatMap(workoutsOf), unitOf = new Map<string, PlannedWorkout>();
  for (const u of units) { const run = u.linkedActivityId ? byId.get(u.linkedActivityId) : undefined; if (run && !unitOf.has(run.id)) unitOf.set(run.id, u); }
  const rowsOf = new Map<string, StoredRunDetails[]>();
  for (const a of input.activities) {
    const run = byId.get(a.id); if (!run) continue;
    const own = recordedSummary(a), rows = [...(own ? [own] : []), ...(input.details?.get(a.id) ?? []).filter((r) => runDetailsOk(r.details, r.origin))];
    if (rows.length) rowsOf.set(run.id, [...(rowsOf.get(run.id) ?? []), ...rows]);
  }
  return runs.map((run) => {
    const unit = unitOf.get(run.id), rows = rowsOf.get(run.id) ?? [], heart = heartRateOf(rows, run.minutes * 60), find = <T>(pick: (d: StoredRunDetails["details"]) => T | undefined) => rows.map((r) => pick(r.details)).find((v) => v !== undefined);
    const climb = find((d) => d.elevationGainMeters), rpe = unit?.feedback?.rpe ?? find((d) => d.rpe), recovery = find((d) => d.recovery), maximum = heart.note ? undefined : find((d) => d.maximumHeartRateBpm);
    const zoneFour = find((d) => d.zones?.find((z) => z.zone === 4)?.fromBpm), hardZones = heart.note && heart.note !== "HEART_RATE_MISSING" ? undefined : find((d) => hardZoneShare(d, run.minutes * 60, D.hardZoneShare));
    return { id: run.id, day: run.day, minutes: run.minutes, ...(run.km !== undefined ? { km: run.km } : {}), kind: unit?.kind ?? "free", demanding: unit?.kind === "race" || (unit?.scientific?.qualityWorkSeconds ?? 0) > 0 || (!unit?.scientific && unit?.kind === "quality"),
      ...(heart.value !== undefined ? { heartRate: heart.value } : {}), ...(heart.note ? { note: heart.note } : {}), ...(maximum !== undefined ? { maximumHeartRate: maximum } : {}), ...(zoneFour !== undefined ? { zoneFourFrom: zoneFour } : {}), ...(hardZones !== undefined ? { hardZoneShare: hardZones } : {}),
      ...(climb !== undefined && run.km ? { climbPerKm: climb / run.km } : {}), ...(rpe !== undefined ? { rpe } : {}),
      negative: unit?.feedback ? negativeFeedback(unit) : (rpe ?? 0) >= 9 || recovery === "tired" || recovery === "very_tired" };
  }).sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id));
}

const paceOf = (r: RunFacts) => r.minutes / r.km!;
const median = (values: number[]) => { const s = [...values].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/**
 * Chance that the later runs rank at least this high without any change: exact test over all orders of the ranks (ties share
 * a rank). One outstanding day is only one rank, however far it lies off.
 */
export function chanceOfOrder(values: readonly number[], later: number): number {
  const sorted = [...values].sort((a, b) => a - b), rank = values.map((v) => (sorted.indexOf(v) + sorted.lastIndexOf(v)) / 2), n = values.length;
  const seen = rank.slice(n - later).reduce((a, b) => a + b, 0);
  let all = 0, high = 0;
  const walk = (from: number, left: number, sum: number) => {
    if (!left) { all += 1; if (sum >= seen - 1e-9) high += 1; return; }
    for (let i = from; i <= n - left; i += 1) walk(i + 1, left - 1, sum + rank[i]);
  };
  walk(0, later, 0);
  return high / all;
}

export type TrendNote = HeartRateNote | "RPE_DISAGREES" | "FEEDBACK_NEGATIVE" | "CLIMB_UNKNOWN" | "BREAK_IN_BETWEEN";
export type Trend = {
  kind: string;
  /** What the internal load was read from. Without usable heart rate the same question is asked with RPE. */
  basis: "heart_rate" | "effort" | "none";
  status: "improved" | "more_strain" | "no_clear_change" | "unclear" | "too_few";
  /** improved: lower heart rate at the same pace, faster at the same internal load, or both. */
  form?: "lower_heart_rate" | "faster" | "both";
  runs: string[]; from?: string; to?: string;
  /** Later half against earlier half: pace (negative = faster), heart rate and RPE. */
  change?: { paceShare: number; heartRateBpm?: number; rpe?: number };
  notes: TrendNote[];
};
/** Runs comparable with the newest one of their kind, newest last. Never across a break of 14 days: a new start is no trend. */
export function comparableRuns(facts: readonly RunFacts[], kind: string, today: string, since = ""): { runs: RunFacts[]; notes: TrendNote[] } {
  const C = D.comparable, notes: TrendNote[] = [], days = [...new Set(facts.map((f) => f.day))].sort();
  let start = [since, pekiAddDays(today, -D.window.days)].sort().pop()!;
  const back = days.filter((d, i) => i > 0 && dayDiff(days[i - 1], d) >= 14).pop();
  if (back && back > start) { start = back; notes.push("BREAK_IN_BETWEEN"); }
  const list = facts.filter((f) => f.kind === kind && !f.demanding && f.km && f.day >= start && f.day <= today), last = list.at(-1);
  if (!last) return { runs: [], notes };
  const runs = list.filter((f) => f.minutes <= last.minutes * C.durationRatio && f.minutes >= last.minutes / C.durationRatio && Math.abs(paceOf(f) / paceOf(last) - 1) <= C.paceSpread &&
    (f.climbPerKm === undefined || last.climbPerKm === undefined || Math.abs(f.climbPerKm - last.climbPerKm) <= C.climbPerKm));
  if (runs.some((f) => f.climbPerKm === undefined)) notes.push("CLIMB_UNKNOWN");
  return { runs, notes };
}
export function performanceTrend(facts: readonly RunFacts[], kind: string, today: string, since?: string): Trend {
  const { runs, notes } = comparableRuns(facts, kind, today, since), W = D.window;
  const withHeart = runs.filter((r) => r.heartRate !== undefined), withRpe = runs.filter((r) => r.rpe !== undefined);
  const basis = withHeart.length >= W.minRuns ? "heart_rate" as const : withRpe.length >= W.minRuns ? "effort" as const : "none" as const;
  const used = (basis === "heart_rate" ? withHeart : basis === "effort" ? withRpe : runs).slice(-W.maxRuns);
  for (const n of ["HEART_RATE_MISSING", "HEART_RATE_IMPLAUSIBLE", "HEART_RATE_SOURCES_DIFFER"] as const) if (runs.some((r) => r.note === n)) notes.push(n);
  const head = { kind, basis, runs: used.map((r) => r.id), ...(used.length ? { from: used[0].day, to: used.at(-1)!.day } : {}) };
  if (basis === "none") return { ...head, status: "too_few", notes };
  const size = Math.floor(used.length / 2), early = used.slice(0, used.length - size), late = used.slice(-size);
  const diff = (pick: (r: RunFacts) => number | undefined) => { const a = early.flatMap((r) => pick(r) ?? []), b = late.flatMap((r) => pick(r) ?? []); return a.length && b.length ? { from: median(a), to: median(b) } : undefined; };
  const pace = diff(paceOf)!, heart = basis === "heart_rate" ? diff((r) => r.heartRate) : undefined, rpe = diff((r) => r.rpe);
  const change = { paceShare: pace.to / pace.from - 1, ...(heart ? { heartRateBpm: heart.to - heart.from } : {}), ...(rpe ? { rpe: rpe.to - rpe.from } : {}) };
  const clear = (values: number[]) => chanceOfOrder(values, size) <= W.chance;
  const answer = (status: Trend["status"], form?: Trend["form"]): Trend => ({ ...head, status, ...(form ? { form } : {}), change, notes });
  const negative = late.filter((r) => r.negative).length >= 2, harder = (change.rpe ?? 0) >= 1, easier = (change.rpe ?? 0) <= -1;
  if (basis === "heart_rate") {
    // Metres per heartbeat: pace and heart rate in one value of the same person.
    const perBeat = used.map((r) => r.km! * 1000 / (r.minutes * r.heartRate!)), gain = median(perBeat.slice(-size)) / median(perBeat.slice(0, -size)) - 1;
    if (gain >= D.minChange && clear(perBeat)) {
      if (harder) notes.push("RPE_DISAGREES");
      if (negative) notes.push("FEEDBACK_NEGATIVE");
      if (harder || negative) return answer("unclear");
      const faster = change.paceShare <= -D.minChange, lower = heart!.to / heart!.from - 1 <= -D.minChange;
      return answer("improved", faster === lower ? "both" : faster ? "faster" : "lower_heart_rate");
    }
    if (gain <= -D.minChange && clear(perBeat.map((v) => -v))) { if (easier) { notes.push("RPE_DISAGREES"); return answer("unclear"); } return answer("more_strain"); }
    return answer("no_clear_change");
  }
  const faster = change.paceShare <= -D.minChange && clear(used.map((r) => -paceOf(r)));
  if (faster && (change.rpe ?? 0) <= 0) { if (negative) { notes.push("FEEDBACK_NEGATIVE"); return answer("unclear"); } return answer("improved", "faster"); }
  if (harder && change.paceShare > -D.minChange && clear(used.map((r) => r.rpe!))) return answer("more_strain");
  return answer("no_clear_change");
}

/** Individual heart-rate reference: a value the runner knows, or the second highest maximum of hard sessions. */
export type HeartRateReference = { maximum: number; source: "entered" | "observed" };
export function heartRateReference(facts: readonly RunFacts[], today: string, entered?: number): HeartRateReference | null {
  if (entered !== undefined && entered >= 100 && entered <= RUN_DETAIL_LIMITS.bpm[1]) return { maximum: entered, source: "entered" };
  // Easy running never shows a maximum, and a single peak is often a measuring error.
  const peaks = facts.filter((f) => f.demanding && f.maximumHeartRate !== undefined && f.day > pekiAddDays(today, -D.referenceDays) && f.day <= today), byDay = new Map<string, number>();
  for (const f of peaks) byDay.set(f.day, Math.max(byDay.get(f.day) ?? 0, f.maximumHeartRate!));
  const second = [...byDay.values()].sort((a, b) => b - a)[1];
  return second === undefined ? null : { maximum: second, source: "observed" };
}
export type EasyStrain = { status: "repeated" | "once" | "none" | "unknown"; days: string[]; /** Heart rate and RPE of an easy run say different things: no conclusion from that run. */ disagree: string[] };
/** Easy runs that were not easy: only the last two weeks, only against the runner's own zones or maximum. */
export function easyStrain(facts: readonly RunFacts[], today: string, reference: HeartRateReference | null): EasyStrain {
  const easy = facts.filter((f) => f.kind === "easy" && !f.demanding && f.day > pekiAddDays(today, -D.hardWindowDays) && f.day <= today);
  const limit = (f: RunFacts) => f.zoneFourFrom ?? (reference ? reference.maximum * D.hardShare : undefined), high = (f: RunFacts) => f.heartRate !== undefined && limit(f) !== undefined ? f.heartRate >= limit(f)! : f.hardZoneShare !== undefined ? f.hardZoneShare >= D.hardZoneShare : undefined;
  const known = easy.filter((f) => f.rpe !== undefined || high(f) !== undefined), hardRpe = (f: RunFacts) => f.rpe === undefined ? undefined : f.rpe >= 7;
  const disagree = known.filter((f) => high(f) === true && f.rpe !== undefined && f.rpe <= 4 || high(f) === false && hardRpe(f) === true);
  const hard = known.filter((f) => !disagree.includes(f) && (high(f) === true || hardRpe(f) === true)), days = [...new Set(hard.map((f) => f.day))];
  return { status: !known.length ? "unknown" : days.length >= D.hardDays ? "repeated" : days.length ? "once" : "none", days, disagree: disagree.map((f) => f.id) };
}

export type PerformanceReview = { trends: Trend[]; easy: EasyStrain; reference: HeartRateReference | null };
export function performanceReview(facts: readonly RunFacts[], today: string, options: { enteredMaximum?: number; since?: string } = {}): PerformanceReview {
  const reference = heartRateReference(facts, today, options.enteredMaximum), kinds = [...new Set(facts.filter((f) => !f.demanding && f.day >= pekiAddDays(today, -D.window.days)).map((f) => f.kind))].sort();
  return { trends: kinds.map((kind) => performanceTrend(facts, kind, today, options.since)), easy: easyStrain(facts, today, reference), reference };
}

/**
 * What several runs say about the internal load, for the weekly review (developmentReview.ts). It works in two places only:
 *  - `strained`: a planned increase waits one week. Nothing is taken away, and a reduction or a way back is decided before.
 *  - `improved`: the one condition under which more than planned may raise the plan. Without it the planned progression simply
 *    goes on: more kilometres or minutes alone are external load and no proof of adaptation.
 * One run can cause neither: a trend needs six comparable runs, "too hard" two days within two weeks.
 */
export function internalLoad(review: PerformanceReview): "strained" | "improved" | "open" {
  if (review.easy.status === "repeated" || review.trends.some((t) => t.status === "more_strain")) return "strained";
  return review.trends.some((t) => t.status === "improved") && !review.trends.some((t) => t.status === "unclear") ? "improved" : "open";
}
