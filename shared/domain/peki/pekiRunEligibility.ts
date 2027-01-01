import type { Activity } from "../activity/activity.ts";
import type { PekiPlan } from "./pekiEngine.ts";

/**
 * Shared PEKI run eligibility (Phase 6.14).
 *
 * One classification for the browser (PekiPage, analysis, paces, adaptation preview)
 * and the peki-adaptive Edge Function, which bundles this file. Sporting usability is
 * independent of EXP: a complete Garmin record counts even when it never earned EXP.
 * Stored validation states and EXP rules are not changed here; this is read-only.
 */
export type PekiRunQuality = "trusted" | "context_only" | "unusable";
export type PekiRunExclusion =
  | "rejected_or_demo"
  | "invalid_data"
  | "implausible_pace"
  | "unresolved_duplicate"
  | "possible_same_run"
  | "repeated_entry"
  | "partial_record"
  | "unconfirmed";
export type PekiRunDecision = {
  activity: Activity;
  day: string | null;
  quality: PekiRunQuality;
  reason: PekiRunExclusion | null;
  /** For `possible_same_run`: the id of the counted record it resembles (traceability). */
  matchedWithId?: string;
};

export const PEKI_TIME_ZONE = "Europe/Zurich";
const DAY_MS = 86_400_000;

/**
 * The three day functions below depend on nothing but their arguments and are asked for the same few hundred days again
 * and again (more than half of the time of a simulated preparation). A bounded memo returns the known answer; a call that
 * throws is not kept.
 */
const MEMO_LIMIT = 5_000;
function memo<T>(calculate: (key: string) => T): (key: string) => T {
  const known = new Map<string, T>();
  return (key) => {
    const hit = known.get(key);
    if (hit !== undefined) return hit;
    const value = calculate(key);
    if (known.size >= MEMO_LIMIT) known.clear();
    known.set(key, value);
    return value;
  };
}

/** One formatter for all calls: creating it is by far the most expensive part, and it holds no state. */
const localDayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: PEKI_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
function localDay(value: string | Date): string | null {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = localDayFormat.formatToParts(date);
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return fields.year && fields.month && fields.day ? `${fields.year}-${fields.month}-${fields.day}` : null;
}
const localDayOfText = memo(localDay);
export const pekiLocalDay = (value: string | Date): string | null => typeof value === "string" ? localDayOfText(value) : localDay(value);
const startOf = memo((day) => new Date(day + "T00:00:00.000Z").getTime());
const dayOf = memo((ms) => new Date(Number(ms)).toISOString().slice(0, 10));
export const pekiAddDays = (day: string, days: number) => dayOf(String(startOf(day) + days * DAY_MS));
export const pekiMondayOf = memo((day) => pekiAddDays(day, -((new Date(day + "T00:00:00.000Z").getUTCDay() + 6) % 7)));

/**
 * The analysis window: eight completed Monday–Sunday weeks in Europe/Zurich before
 * the current week, plus the running current week (Monday to today) shown separately.
 */
export function pekiAnalysisWindow(asOf: string | Date) {
  const today = pekiLocalDay(asOf);
  if (!today) throw new Error("A valid analysis timestamp is required.");
  const currentMonday = pekiMondayOf(today);
  return { today, currentMonday, windowStart: pekiAddDays(currentMonday, -56), windowEnd: pekiAddDays(currentMonday, -1) };
}

/**
 * A confirmed screenshot/manual ↔ Garmin link is a resolved duplicate: the timeline
 * merges the Garmin record into the MYLVL activity and marks it `linkConfirmed`.
 * Any other duplicate signal stays unresolved and is excluded.
 */
function hasUnresolvedDuplicate(activity: Activity): boolean {
  const details = activity.providerDetails;
  if (!details || details.linkConfirmed === true) return false;
  return details.awardStatus === "duplicate_review" || details.awardStatus === "duplicate_suppressed" ||
    (details.possibleDuplicateCount ?? 0) > 0;
}

/** An explicit exclusion survives repair and applies to any source. Local OCR
 * stays training-only even on older rows where the flag is absent. */
export const trainingOnly = (activity: Activity) =>
  activity.pekiObjective === false ||
  (activity.source === "screenshot" && activity.sourceKey?.startsWith("screenshot:v2:") === true);

export function trainingOnlyLink(id: string | undefined, activities: Activity[]): boolean {
  return !!id && activities.some((a) => a.id === id && trainingOnly(a));
}

/** Per-record classification without date range or cross-record deduplication. */
export function classifyPekiRun(activity: Activity): { quality: PekiRunQuality; reason: PekiRunExclusion | null } {
  if (activity.demo || activity.validationStatus === "rejected" || activity.validationStatus === "demo") {
    return { quality: "unusable", reason: "rejected_or_demo" };
  }
  if (hasUnresolvedDuplicate(activity)) return { quality: "unusable", reason: "unresolved_duplicate" };
  const distance = activity.distance, duration = activity.duration;
  if (!Number.isFinite(Date.parse(activity.date)) || !Number.isFinite(distance) || distance! < 0.2 || distance! > 100 ||
      !Number.isFinite(duration) || duration <= 0 || duration > 600) {
    return { quality: "unusable", reason: "invalid_data" };
  }
  const pace = duration / distance!;
  if (!Number.isFinite(pace) || pace < 2.5 || pace > 20) return { quality: "unusable", reason: "implausible_pace" };
  if (activity.providerDetails?.dataQuality === "partial") return { quality: "context_only", reason: "partial_record" };
  if (activity.source === "provider") {
    // A complete Garmin summary from the authenticated server sync is a verified
    // record, whether or not EXP was awarded (history_only, pre_registration, …).
    return activity.providerDetails?.dataQuality === "complete"
      ? { quality: "trusted", reason: null }
      : { quality: "context_only", reason: "unconfirmed" };
  }
  if ((activity.source === "screenshot" || activity.source === "manual") && activity.validationStatus === "user_confirmed") {
    return { quality: "trusted", reason: null };
  }
  return { quality: "context_only", reason: "unconfirmed" };
}

const isRunning = (activity: Activity) => String(activity.type).toLowerCase() === "running";

/**
 * Same local day, distance within 3 % (min. 0.15 km) and duration within 5 % (min. 2 min).
 * Used only between a MYLVL record and a Garmin record that the database has neither linked
 * nor flagged (Codex review 6.14):
 *  - two records of the same source family are never merged (two Garmin activities have
 *    distinct provider ids; two MYLVL records distinct source keys), so two real runs on
 *    the same day both count;
 *  - a record that already has a confirmed link has its counterpart and cannot be the copy
 *    of a further run, so both count;
 *  - otherwise the pair is a possible duplicate: it is counted once so the same run is not
 *    counted twice, and the other record is marked `possible_same_run` with the id of the
 *    counted one, visible in the run log, until the user links or confirms it in import review.
 * Start times are not used: MYLVL records may carry an entered rather than recorded time.
 */
function probableSameRun(a: { activity: Activity; day: string }, b: { activity: Activity; day: string }): boolean {
  if (a.day !== b.day) return false;
  const da = a.activity.distance!, db = b.activity.distance!;
  const ta = a.activity.duration, tb = b.activity.duration;
  return Math.abs(da - db) <= Math.max(0.15, 0.03 * Math.max(da, db)) &&
    Math.abs(ta - tb) <= Math.max(2, 0.05 * Math.max(ta, tb));
}
const isLinked = (activity: Activity) => activity.providerDetails?.linkConfirmed === true;
const sourceFamily = (activity: Activity) => activity.source === "provider" ? "garmin" : "mylvl";
/** Typed in and saved by the runner ("Log an activity"). It stays "unverified", earns no EXP and proves nothing. */
const isOwnEntry = (activity: Activity) => activity.source === "manual" && activity.validationStatus === "unverified";
const priority = (activity: Activity) => (isOwnEntry(activity) ? 3 : trainingOnly(activity) ? 2 : activity.id.startsWith("garmin-import:") ? 1 : 0);

/**
 * The runs a scientific plan is built on (order 83606): the source alone never decides. Watch, confirmed screenshot and own
 * entry count alike as long as distance and duration are complete and plausible. What a record PROVES is a different question
 * and stays with the record (`trainingOnly`, `validationStatus`): nothing here turns it into a verified one. An own entry that
 * looks like any other run of its day counts once. Everything else (EXP, pace analysis, the former plan) keeps `selectPekiRuns`.
 */
export const selectPlanningRuns = (activities: Activity[], range: { from: string; to: string }) => selectPekiRuns(activities, range, { ownEntries: true });
/** Plans of the scientific engine 2.x; the plan type of the former engine has no such field. */
export const isScientificPlan = (plan: PekiPlan) => Boolean((plan as { scientific?: unknown }).scientific) || /^2\./.test(String(plan.engineVersion ?? ""));
/** The runs that count for this plan: a scientific plan also counts own entries, so they can be linked to it. */
export const selectRunsOf = (plan: PekiPlan | null | undefined) => plan && isScientificPlan(plan) ? selectPlanningRuns : selectPekiRuns;

/**
 * Classifies all running activities whose Europe/Zurich day lies in [from, to].
 * Returns every decision so the UI can show used and excluded runs; `used` holds
 * the unique trusted runs in date order.
 */
export function selectPekiRuns(activities: Activity[], range: { from: string; to: string }, options: { ownEntries?: boolean } = {}) {
  const decisions: PekiRunDecision[] = [];
  const seenIds = new Set<string>(), seenSourceKeys = new Set<string>();
  const ordered = activities.filter(isRunning).map((activity) => ({ activity, day: pekiLocalDay(activity.date) }))
    .filter(({ day }) => day === null || (day >= range.from && day <= range.to))
    .sort((a, b) => priority(a.activity) - priority(b.activity) || String(a.activity.id).localeCompare(String(b.activity.id)));
  const trusted: Array<{ activity: Activity; day: string; decision: PekiRunDecision }> = [];
  for (const { activity, day } of ordered) {
    const sourceKey = activity.sourceKey?.trim();
    if (!activity.id || seenIds.has(activity.id) || (sourceKey && seenSourceKeys.has(sourceKey))) {
      decisions.push({ activity, day, quality: "unusable", reason: "repeated_entry" });
      continue;
    }
    seenIds.add(activity.id);
    if (sourceKey) seenSourceKeys.add(sourceKey);
    if (!day) { decisions.push({ activity, day, quality: "unusable", reason: "invalid_data" }); continue; }
    const own = options.ownEntries === true && isOwnEntry(activity), classified = classifyPekiRun(activity);
    const { quality, reason } = own && classified.reason === "unconfirmed" ? { quality: "trusted" as const, reason: null } : classified;
    const decision: PekiRunDecision = { activity, day, quality, reason };
    if (quality === "trusted") {
      const twin = isLinked(activity) ? undefined : trusted.find((item) => !isLinked(item.activity) &&
        (own || sourceFamily(item.activity) !== sourceFamily(activity)) && probableSameRun(item, { activity, day }));
      if (twin) { decision.quality = "unusable"; decision.reason = "possible_same_run"; decision.matchedWithId = twin.activity.id; }
      else trusted.push({ activity, day, decision });
    }
    decisions.push(decision);
  }
  const used = trusted.map(({ activity, day }) => ({ activity, day }))
    .sort((a, b) => a.day.localeCompare(b.day) || a.activity.id.localeCompare(b.activity.id));
  return { decisions, used, objective: used.filter(({ activity }) => !trainingOnly(activity)) };
}

export function countExclusions(decisions: PekiRunDecision[]): Partial<Record<PekiRunExclusion, number>> {
  const counts: Partial<Record<PekiRunExclusion, number>> = {};
  for (const decision of decisions) if (decision.reason) counts[decision.reason] = (counts[decision.reason] ?? 0) + 1;
  return counts;
}
