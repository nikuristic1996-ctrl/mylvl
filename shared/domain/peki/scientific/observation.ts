import type { Activity } from "../../activity/activity.ts";
import type { PekiProfile, PekiPlan, PlannedWorkout } from "../pekiEngine.ts";
import { normalizeExperience } from "../pekiEngine.ts";
import { pekiAddDays, pekiLocalDay, pekiMondayOf, selectPekiRuns, trainingOnly, trainingOnlyLink } from "../pekiRunEligibility.ts";
import { H, type BaseLevel, type ReasonCode } from "./config.ts";
import type { Axis, BasisSummary, PaceBasis, PaceReference, ToleratedQuality, WeekBlock } from "./types.ts";

/**
 * S5 AD-01–05 / S6 C01–C02: observation adapter. Uses the shared run eligibility (dedupe across Garmin/screenshot,
 * unresolved duplicates excluded, EXP-independent) and builds the canonical windows:
 *   week block k = the k-th complete calendar week (Monday–Sunday, Europe/Zurich) before the current week (k = 0…3,
 *   four disjoint completed calendar weeks = W28; B-3: the weekly basis and the weekly budget use the same calendar weeks),
 *   L30 = [today−29, today] with runs completed before `now`.
 * A block without any run is `unknown` (never 0 km) unless the user confirmed a break.
 */
const DAY_MS = 86_400_000;
const median = (values: number[]) => {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
/** n-th largest value; undefined with fewer than n values (one mechanism for plan start and Package 2 reviews, SW-P2-03). */
export const nthLargest = (values: number[], n: number): number | undefined => values.length >= n ? [...values].sort((a, b) => b - a)[n - 1] : undefined;
export const dayDiff = (from: string, to: string) => Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / DAY_MS);

export type ObservedRun = { trainingOnly?: boolean; id: string; day: string; at: string; minutes: number; km?: number };

/** Trusted, deduplicated runs completed on or before `now` (AD-01: future activities never count). */
export function observedRuns(activities: Activity[], from: string, to: string, now: string): { runs: ObservedRun[]; duplicates: number; unusable: number } {
  const nowMs = Date.parse(now);
  const { decisions, used } = selectPekiRuns(activities, { from, to });
  const runs = used.filter(({ activity }) => Date.parse(activity.date) <= nowMs)
    .map(({ activity, day }) => ({ ...(trainingOnly(activity) ? { trainingOnly: true } : {}), id: activity.id, day, at: activity.date, minutes: activity.duration, km: Number.isFinite(activity.distance) ? activity.distance : undefined }));
  return {
    runs,
    duplicates: decisions.filter((d) => d.reason === "possible_same_run" || d.reason === "unresolved_duplicate" || d.reason === "repeated_entry").length,
    unusable: decisions.filter((d) => d.quality === "unusable" && d.reason !== "possible_same_run" && d.reason !== "repeated_entry" && d.reason !== "unresolved_duplicate").length,
  };
}

export type CanonicalRun = { trainingOnly?: boolean; id: string; day: string; minutes: number; km?: number };
/**
 * The one run basis of every load calculation (loadState.ts, stage3.ts, package2.ts, package3.ts): exactly the runs
 * `selectPekiRuns` trusts, no further rule. `byId` finds the run of a linked activity; a record recognised as the same run
 * leads to the one that counts. Rejected, demo, unresolved duplicate and unconfirmed records are neither load nor evidence.
 */
export function canonicalRuns(activities: Activity[], from: string, to: string): { runs: CanonicalRun[]; byId: Map<string, CanonicalRun> } {
  const { decisions, used } = selectPekiRuns(activities, { from, to });
  const runs = used.map(({ activity, day }) => ({ ...(trainingOnly(activity) ? { trainingOnly: true } : {}), id: activity.id, day, minutes: activity.duration, ...(Number.isFinite(activity.distance) ? { km: activity.distance } : {}) }));
  const byId = new Map(runs.map((run) => [run.id, run]));
  for (const d of decisions) if (d.matchedWithId && byId.has(d.matchedWithId)) byId.set(d.activity.id, byId.get(d.matchedWithId)!);
  return { runs, byId };
}

/**
 * B-3: running time of the current calendar week (Monday of `today` up to `today`, local days), completed runs only
 * (observedRuns: before `now`). Runs of the previous calendar week never count.
 */
export function calendarWeekRuns(activities: Activity[], today: string, now: string): ObservedRun[] {
  return observedRuns(activities, pekiMondayOf(today), today, now).runs;
}

export function weekBlocks(runs: ObservedRun[], today: string, confirmedBreakSince?: string): WeekBlock[] {
  // B-3: complete calendar weeks (Monday–Sunday, local days) before the current week; the current week is never part of
  // the basis. Local days are calendar strings, so DST changes and the turn of the year need no special case.
  const monday = pekiMondayOf(today);
  return [0, 1, 2, 3].map((index) => {
    const from = pekiAddDays(monday, -7 * (index + 1)), to = pekiAddDays(monday, -7 * index - 1);
    const inBlock = runs.filter((run) => run.day >= from && run.day <= to);
    const inBreak = Boolean(confirmedBreakSince && confirmedBreakSince <= from);
    return {
      index, from, to, runs: inBlock.length,
      minutes: inBlock.reduce((sum, run) => sum + run.minutes, 0),
      km: Math.round(inBlock.reduce((sum, run) => sum + (run.km ?? 0), 0) * 100) / 100,
      kmComplete: inBlock.every((run) => run.km !== undefined),
      coverage: inBlock.length ? "observed" : inBreak ? "confirmedBreak" : "unknown",
    };
  });
}

/** TR-10: single-run spike review strictly above 1.10 × L30 (22.0 vs 20 → no, 22.1 → yes). Unknown L30 → undefined. */
export function singleRunSpikeReview(candidateKm: number, l30Km: number | undefined): boolean | undefined {
  if (l30Km === undefined || !(l30Km > 0) || !Number.isFinite(candidateKm)) return undefined;
  return candidateKm / l30Km > H.singleRunSpikeReviewRatio.value;
}

/** The tolerated quality workouts themselves (same filter as toleratedQuality); B-4 records their ids as evidence. */
export function toleratedQualityUnits(plan: PekiPlan | null | undefined, today: string, activities: Activity[] = []): PlannedWorkout[] {
  if (!plan) return [];
  const from = pekiAddDays(today, -H.toleranceWindowDays.value + 1);
  return plan.weeks.flatMap((week) => week.workouts)
    .filter((w) => !trainingOnlyLink(w.linkedActivityId, activities) && w.status === "completed" && w.date >= from && w.date <= today && (w.kind === "quality" || w.scientific?.qualityWorkSeconds))
    .filter((w) => w.feedback && w.feedback.rpe <= 8 && (w.feedback.recovery === "fresh" || w.feedback.recovery === "normal") && w.feedback.pain === "none");
}

/** AD-10: arbitrary units = minutes × CP session RPE. Missing RPE or duration → unknown (undefined), never 0 or km. */
export function sessionLoadAU(minutes: number | undefined, rpe: number | undefined): number | undefined {
  if (!Number.isFinite(minutes) || !Number.isFinite(rpe) || minutes! <= 0 || rpe! < 0 || rpe! > 10) return undefined;
  return Math.round(minutes! * rpe!);
}

/**
 * Tolerated quality executions (AD-15): completed, with feedback (RPE ≤ 8, recovery normal/fresh, no pain),
 * in the last 28 local days. Completed without feedback is no evidence.
 */
export function toleratedQuality(plan: PekiPlan | null | undefined, today: string, activities: Activity[] = []): ToleratedQuality[] {
  return toleratedQualityUnits(plan, today, activities)
    .map((w) => ({ date: w.date, family: w.scientific ? familyOf(w.scientific.templateId) : "legacyQuality", templateId: w.scientific?.templateId ?? "legacy", workSeconds: w.scientific?.qualityWorkSeconds ?? 0 }));
}
const familyOf = (id: string) => ({ W11: "strides", W12: "threshold", W13: "threshold", W14: "threshold", W15: "aerobicIntervals", W16: "aerobicIntervals", W17: "aerobicIntervals",
  W18: "racePace", W19: "racePace", W20: "racePace", W21: "racePace", W22: "progression", W23: "progression" } as Record<string, string>)[id] ?? "other";

/**
 * Sustained long run: the duration reached on at least H.longRunReferenceRepeats days of the given runs (longest run per
 * day). A single historical maximum proves capacity (d30/l30: caps, spike reference) but is no regular training load.
 */
export function repeatedLongMinutes(runs: readonly Pick<ObservedRun, "day" | "minutes">[]): number | undefined {
  const perDay = new Map<string, number>();
  for (const run of runs) perDay.set(run.day, Math.max(perDay.get(run.day) ?? 0, run.minutes));
  return nthLargest([...perDay.values()], H.longRunReferenceRepeats.value);
}

export type BasisInput = { initialPlan?: boolean; profile: PekiProfile; activities: Activity[]; today: string; now: string; tolerated?: ToleratedQuality[] };

/**
 * Base status U/I/R/E/X (S4 §3.4) and three independent confidence axes (AD-05). Implementation thresholds are
 * H candidates listed in config (establishedBase, experiencedBase, selfReportMinutesPerKm).
 * E and X need documented regular running (consistencyHint: trusted runs of the last four complete calendar weeks, by the
 * day of the run – imported history counts at once, whenever it was imported). Self-report alone gives level I at most.
 * `repeatedLongMinutes` (not stored in the plan) is the sustained long run; `d30Minutes`/`l30Km` stay the 30-day maximum.
 */
export function assessBasis({ initialPlan = false, profile, activities, today, now, tolerated = [] }: BasisInput): BasisSummary & { repeatedLongMinutes?: number } {
  const reasons: ReasonCode[] = [];
  const breakSince = profile.readiness?.confirmedBreakSince;
  const { runs, duplicates, unusable } = observedRuns(activities, pekiAddDays(today, -60), today, now);
  // Blocks and recency describe actual load. Derive performance and progression
  // references from independently eligible runs within that same selection.
  const objective = runs.filter((run) => !run.trainingOnly);
  const w28 = objective.filter((run) => run.day >= pekiAddDays(today, -28) && run.day <= pekiAddDays(today, -1));
  const l30Runs = (initialPlan ? runs : objective).filter((run) => run.day >= pekiAddDays(today, -29));
  const blocks = weekBlocks(runs, today, breakSince);
  const evidenceBlocks = objective.length === runs.length ? blocks : weekBlocks(objective, today, breakSince);
  const covered = evidenceBlocks.filter((block) => block.coverage === "observed");
  const consistencyHint = evidenceBlocks.filter((block) => block.runs >= H.consistencyHint.value.runsPerBlock).length >= H.consistencyHint.value.blocks;
  if (duplicates > 0) reasons.push("DUPLICATE_UNRESOLVED");
  if (blocks.some((block) => block.coverage === "unknown")) reasons.push("HISTORY_PARTIAL");

  // Only a new plan takes its starting volume from all completed training.
  // Pace, advancement and subsequent reviews keep the independent evidence requirements.
  const loadWeeks = initialPlan ? blocks.filter((b) => b.coverage === "observed") : covered;
  const observedWeekly = loadWeeks.length >= 2 ? median(loadWeeks.map((b) => b.minutes)) : undefined;
  const evidenceWeekly = covered.length >= 2 ? median(covered.map((block) => block.minutes)) : undefined;
  const observedL30 = l30Runs.filter((run) => run.km !== undefined).reduce<number | undefined>((max, run) => Math.max(max ?? 0, run.km!), undefined);
  const observedD30 = l30Runs.length ? Math.max(...l30Runs.map((run) => run.minutes)) : undefined;

  const repeatedLong = repeatedLongMinutes(l30Runs.filter((run) => !run.trainingOnly));

  const perKm = H.selfReportMinutesPerKm.value;
  const selfWeekly = profile.currentWeeklyKm > 0 ? profile.currentWeeklyKm * perKm : undefined;
  const selfLongestKm = profile.recentLongestKm > 0 ? profile.recentLongestKm : undefined;
  const selfConsistency = profile.recentConsistencyWeeks;
  const experience = (() => { try { return normalizeExperience(profile.experience); } catch { return "beginner" as const; } })();

  const weeklyMinutes = observedWeekly ?? selfWeekly;
  const l30Km = observedL30 ?? selfLongestKm;
  const d30Minutes = observedD30 ?? (selfLongestKm ? selfLongestKm * perKm : undefined);
  const source: BasisSummary["source"] = observedWeekly !== undefined && selfWeekly !== undefined ? "combined" : observedWeekly !== undefined ? "observed" : selfWeekly !== undefined ? "self_reported" : runs.length ? "observed" : "none";
  reasons.push(observedWeekly !== undefined ? "BASIS_OBSERVED" : selfWeekly !== undefined ? "BASIS_SELF_REPORTED" : "BASELINE_REQUIRED");

  const lastRunDay = runs.length ? runs[runs.length - 1].day : undefined;
  const daysSinceLastRun = lastRunDay ? dayDiff(lastRunDay, today) : undefined;
  const est = H.establishedBase.value, exp = H.experiencedBase.value;
  const observedEstablished = consistencyHint && (evidenceWeekly ?? 0) >= est.weeklyMinutes && (repeatedLong ?? 0) >= est.longestMinutes;
  const breakDays = breakSince ? dayDiff(breakSince, today) : undefined;
  let level: BaseLevel;
  if ((breakDays !== undefined && breakDays >= H.interruptionReviewDays.value.noOldQuality) ||
      (daysSinceLastRun !== undefined && daysSinceLastRun >= H.interruptionReviewDays.value.noOldQuality && observedWeekly === undefined)) {
    level = "R"; reasons.push("INTERRUPTION_REVIEW");
  } else if (observedEstablished) {
    // E and X need their endurance as a REPEATED long run; one outlier never raises the level.
    const toleratedHistory = tolerated.length >= H.progressAfterToleratedOccurrences.value;
    const xBySelf = experience !== "beginner" && (selfConsistency ?? (consistencyHint ? 4 : 0)) >= exp.consistencyWeeks && (repeatedLong ?? 0) >= exp.longestMinutes;
    // RC-08 (9.5d.8b.2a): a missing self-report is not 12 consistent weeks. Without it, only the weeks actually observed
    // in the four W28 blocks count (at most 4), so the existing 12-week requirement is applied to real data.
    const observedConsistentWeeks = evidenceBlocks.filter((block) => block.runs >= H.consistencyHint.value.runsPerBlock).length;
    const xByObserved = experience !== "beginner" && consistencyHint && (repeatedLong ?? 0) >= exp.longestMinutes && (selfConsistency ?? observedConsistentWeeks) >= exp.consistencyWeeks;
    level = (toleratedHistory && (repeatedLong ?? 0) >= exp.longestMinutes) || xBySelf || xByObserved ? "X" : "E";
  } else if (runs.length || selfWeekly !== undefined || (selfLongestKm ?? 0) > 0) {
    level = "I";
  } else {
    level = "U";
  }
  const volume: Axis = consistencyHint && covered.length >= 3 ? "supported" : covered.length || selfWeekly !== undefined ? "limited" : "unknown";
  const recovery: Axis = readinessAxis(profile, today, now, runs);
  const easyPace = median(w28.filter((run) => run.km && run.km >= 2).map((run) => run.minutes * 60 / run.km!));
  return {
    level, source, axes: { volume, pace: "unknown", recovery }, blocks, consistencyHint,
    weeklyMinutes: weeklyMinutes === undefined ? undefined : Math.round(weeklyMinutes),
    weeklyMinutesSource: observedWeekly !== undefined ? "observed" : selfWeekly !== undefined ? "self_reported" : undefined,
    l30Km: l30Km === undefined ? undefined : Math.round(l30Km * 100) / 100,
    d30Minutes: d30Minutes === undefined ? undefined : Math.round(d30Minutes),
    referenceSource: observedL30 !== undefined || observedD30 !== undefined ? "observed" : selfLongestKm ? "self_reported" : undefined,
    easyPaceSecondsPerKm: w28.length >= 3 && easyPace ? Math.round(easyPace) : undefined,
    ...(repeatedLong !== undefined ? { repeatedLongMinutes: Math.round(repeatedLong) } : {}),
    lastRunDay, daysSinceLastRun, duplicatesExcluded: duplicates, unusableRuns: unusable, reasons,
  };
}

/** Recovery axis: supported only for a fresh structured check-in (same day, ≤ 24 h, after the last run). */
function readinessAxis(profile: PekiProfile, today: string, now: string, runs: ObservedRun[]): Axis {
  const r = profile.readiness;
  if (r && isReadinessFresh(r.reportedAt, today, now, lastActivityAt(runs))) return "supported";
  return profile.recoveryBaseline ? "limited" : "unknown";
}
export const lastActivityAt = (runs: ObservedRun[]) => runs.reduce<string | undefined>((max, run) => !max || Date.parse(run.at) > Date.parse(max) ? run.at : max, undefined);
/** AD-07: same local day, ≤ 24 h old and after the last relevant activity (a newer activity invalidates it). */
export function isReadinessFresh(reportedAt: string | undefined, today: string, now: string, lastActivity?: string): boolean {
  if (!reportedAt || !Number.isFinite(Date.parse(reportedAt))) return false;
  const age = Date.parse(now) - Date.parse(reportedAt);
  if (age < 0 || age > H.readinessFreshnessHours.value * 3_600_000) return false;
  if (pekiLocalDay(reportedAt) !== today) return false;
  if (lastActivity && Date.parse(lastActivity) >= Date.parse(reportedAt)) return false;
  return true;
}

/**
 * Pace basis (S4 §3.3, C06). Race pace only from a same-distance reference ≤ 56 days old; the goal time is never a
 * pace source. Threshold/interval work is RPE-guided (no VDOT/lactate/HR model in the new path).
 */
export function assessPace(profile: PekiProfile, basis: BasisSummary, today: string): PaceBasis {
  const reasons: ReasonCode[] = [];
  const refs: PaceReference[] = [...(profile.performanceResults ?? []).map((r) => ({ distanceKm: r.distanceKm as number, timeMinutes: r.timeMinutes, date: r.date })),
    ...(profile.performanceDistanceKm && profile.performanceTimeMinutes && profile.performanceDate ? [{ distanceKm: profile.performanceDistanceKm, timeMinutes: profile.performanceTimeMinutes, date: profile.performanceDate }] : [])]
    .filter((r) => Number.isFinite(r.timeMinutes) && r.timeMinutes > 0 && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date <= today)
    .map((r) => ({ ...r, ageDays: dayDiff(r.date, today) }))
    .filter((r) => r.ageDays <= H.referenceReviewDays.value && !(basis.level === "R"))
    .sort((a, b) => a.ageDays - b.ageDays);
  const raceReference = refs.find((r) => Math.abs(r.distanceKm - profile.distanceKm) < 0.01);
  const recentReference = refs[0];
  const band = H.racePaceBand.value;
  const racePace = raceReference ? raceReference.timeMinutes * 60 / raceReference.distanceKm : undefined;
  if (!raceReference) reasons.push("PACE_REFERENCE_MISSING");
  const easy = basis.easyPaceSecondsPerKm;
  const easyBand = easy ? { min: Math.round(easy * (1 - H.observedEasyPaceBand.value)), max: Math.round(easy * (1 + H.observedEasyPaceBand.value)) } : undefined;
  return {
    raceReference, recentReference, reasons,
    racePaceBand: racePace ? { min: Math.round(racePace * (1 - band)), max: Math.round(racePace * (1 + band)) } : undefined,
    easyBand,
  };
}
export const paceAxis = (pace: PaceBasis, basis: BasisSummary): Axis => pace.raceReference ? "supported" : pace.recentReference || basis.easyPaceSecondsPerKm ? "limited" : "unknown";
