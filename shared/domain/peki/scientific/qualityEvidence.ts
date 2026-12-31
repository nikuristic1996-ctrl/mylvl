import type { PlannedWorkout } from "../pekiEngine.ts";
import { pekiAddDays } from "../pekiRunEligibility.ts";
import { negativeFeedback } from "./feedback.ts";
import type { CanonicalRun } from "./observation.ts";

/**
 * What was really run in a quality session, how sure that is, and which part of it may carry a next step (stage 4,
 * SW-S4-3; locked in production). Three sources, never mixed up:
 *   recorded  sections of the watch (laps). No caller has them today: MYLVL stores only sums of a Garmin activity.
 *   reported  the optional answer of the runner.
 *   assumed   neither: a run took place, the session counts as planned, exactly as before. More is never assumed.
 * The length and the average pace of a whole run prove no fast part. They can only refute an answer that does not fit.
 */
export const QUALITY_RULES = Object.freeze({
  /** Existing rule of this stage: 90 % counts as run (as for the long run). */
  complete: 0.9,
  /** Matching of watch sections (technical): length of a repetition, recovery, sum against the run. */
  matchLength: 0.15, matchRest: 0.25, matchSum: 0.05, matchSumMinutes: 2,
});
const Q = QUALITY_RULES;

/** Optional answer after a quality session. `each`: metres for distance repetitions, otherwise seconds. */
export type QualityAnswer = { done: "planned" | "different" | "none"; reps?: number; each?: number; pace?: "slower" | "planned" | "faster" };
const isInt = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
export function qualityAnswerOk(v: unknown): v is QualityAnswer {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const a = v as Record<string, unknown>;
  if (Object.keys(a).some((k) => !["done", "reps", "each", "pace"].includes(k)) || !["planned", "different", "none"].includes(a.done as string)) return false;
  if (a.done !== "different") return a.reps === undefined && a.each === undefined && a.pace === undefined;
  return (a.reps === undefined || isInt(a.reps, 1, 40)) && (a.each === undefined || isInt(a.each, 10, 10_000)) && (a.pace === undefined || ["slower", "planned", "faster"].includes(a.pace as string));
}

/**
 * One section of a recorded run. Names follow the lap message of the FIT profile (intensity, lap_trigger, wkt_step_index);
 * any provider can fill it. `step`: the section belongs to a step of a structured workout.
 */
export type RecordedSection = { seconds: number; meters?: number; intensity?: "active" | "interval" | "rest" | "recovery" | "warmup" | "cooldown" | "other"; trigger?: "manual" | "time" | "distance" | "session_end" | "other"; step?: number };

/** Kinds of quality work: evidence of one session helps the next one of the same kind. Strides are technique, not load. */
export type QualityKind = "fast" | "threshold" | "race" | "moderate";
const KIND: Record<string, QualityKind> = { F: "fast", G: "fast", T: "threshold", U: "threshold", A: "race", B: "race", H: "race", K: "race", M: "moderate" };
export const kindOfZone = (zone = ""): QualityKind | undefined => KIND[zone];

/** Work part of a planned unit. `zone` is the letter of its key: lengths of repetitions are only compared inside it. */
export type PlannedWork = { zone: string; reps: number; seconds: number; meters?: number; minutes: number; rest: number; /** Minutes before the first fast part. */ before: number; uniform: boolean };
const ZONE = /(?:^|_)(?:\d+x(?:\d+m)?\d+s?|L[\d-]+)?([A-Z])(?:\d{1,3})?(?=\.|_|$)/;
export const zoneOfKey = (key: string): string | undefined => ZONE.exec(key)?.[1];
export function plannedWork(w: Pick<PlannedWorkout, "scientific">): PlannedWork | null {
  const s = w.scientific, work = s?.segments.filter((x) => x.part === "work") ?? [], zone = s ? zoneOfKey(s.variant) : undefined;
  if (!s || !work.length || !zone) return null;
  const rest = s.segments.filter((x) => x.part === "recover");
  return { zone, reps: work.length, seconds: work[0].seconds, ...(work[0].meters ? { meters: work[0].meters } : {}), minutes: work.reduce((n, x) => n + x.seconds, 0) / 60,
    rest: rest.length ? rest.reduce((n, x) => n + x.seconds, 0) / rest.length : 0, before: s.segments.slice(0, s.segments.findIndex((x) => x.part === "work")).reduce((n, x) => n + x.seconds, 0) / 60, uniform: work.every((x) => x.seconds === work[0].seconds && x.meters === work[0].meters && x.zone === work[0].zone) };
}

export type QualityNote =
  /** The answer and the watch disagree in number, length or pace: the smaller value counts, and nothing above the plan. */
  | "CONFLICT"
  /** The answer does not fit into the linked run, or there is no usable run: nothing above the plan counts. */
  | "IMPLAUSIBLE" | "NO_RUN"
  /** Sections exist but say nothing reliable about the repetitions. */
  | "AUTO_LAPS" | "SECTIONS_UNCLEAR" | "SECTIONS_DO_NOT_FIT"
  | "LONGER_REST";
type Done = { reps: number; each: number; minutes: number; pace: "slower" | "planned" | "faster" | "unknown"; longerRest?: boolean;
  /** Recorded only: measured length, and the side of the pace range on which a pace lies that still counts as planned. */
  measured?: number; edge?: "slower" | "faster" };
/** Reads the repetitions out of the sections. Every doubt ends in a note, never in an estimate. */
export function readSections(sections: readonly RecordedSection[], plan: PlannedWork, run: Pick<CanonicalRun, "minutes">, band?: { min: number; max: number }): { done: Done } | { note: QualityNote } {
  const sum = sections.reduce((n, s) => n + s.seconds, 0) / 60;
  if (!sections.length || sections.some((s) => !(s.seconds > 0) || (s.meters !== undefined && !(s.meters >= 0))) || Math.abs(sum - run.minutes) > Math.max(Q.matchSumMinutes, run.minutes * Q.matchSum)) return { note: "SECTIONS_DO_NOT_FIT" };
  const paceOf = (s: RecordedSection) => s.meters ? s.seconds * 1000 / s.meters : undefined, mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const typed = sections.some((s) => s.intensity && !["active", "interval", "other"].includes(s.intensity)) && sections.some((s) => s.step !== undefined);
  let fast: number[];
  if (typed) fast = sections.flatMap((s, i) => s.step !== undefined && (s.intensity === "active" || s.intensity === "interval") ? [i] : []);
  else {
    if (sections.slice(0, -1).every((s) => s.trigger === "distance" || s.trigger === "time")) return { note: "AUTO_LAPS" };
    // Lap key: only sections pressed by hand, and only when their paces fall into two clearly separate groups.
    if (!band || sections.slice(0, -1).some((s) => s.trigger !== "manual") || sections.some((s) => !paceOf(s))) return { note: "SECTIONS_UNCLEAR" };
    fast = sections.flatMap((s, i) => paceOf(s)! <= band.max * (1 + Q.matchSum) ? [i] : []);
  }
  if (!fast.length || fast.some((x, i) => i > 0 && x - fast[i - 1] < 2)) return { note: "SECTIONS_UNCLEAR" };
  const work = fast.map((i) => sections[i]), size = (s: RecordedSection) => plan.meters ? s.meters ?? 0 : s.seconds, each = mean(work.map(size));
  if (plan.uniform ? !each || work.some((s) => Math.abs(size(s) / each - 1) > Q.matchLength) : work.length !== plan.reps) return { note: "SECTIONS_UNCLEAR" };
  const paces = work.map(paceOf), pace = paces.every((p) => p !== undefined) ? mean(paces as number[]) : undefined;
  const rests = fast.slice(1).map((x, i) => sections.slice(fast[i] + 1, x).reduce((n, s) => n + s.seconds, 0));
  // A length close to the plan is the plan (GPS, reaction time at the lap key).
  const planned = plan.meters ?? plan.seconds, used = !plan.uniform || Math.abs(each / planned - 1) <= Q.matchLength ? planned : Math.round(each);
  const edge = !band || pace === undefined ? undefined : pace < band.min ? "faster" as const : pace > band.max ? "slower" as const : undefined;
  return { done: { reps: work.length, each: used, measured: each, ...(edge ? { edge } : {}), minutes: plan.uniform ? work.length * used * (plan.meters ? plan.seconds / plan.meters : 1) / 60 : work.reduce((n, s) => n + s.seconds, 0) / 60,
    pace: !band || pace === undefined ? "unknown" : pace < band.min * (1 - Q.matchSum / 2) ? "faster" : pace > band.max * (1 + Q.matchSum) ? "slower" : "planned",
    ...(plan.rest && rests.length && mean(rests) > plan.rest * (1 + Q.matchRest) ? { longerRest: true } : {}) } };
}

export type QualityResult = {
  id: string; day: string; plan: PlannedWork;
  source: "recorded" | "reported" | "assumed";
  /** Undefined while only assumed: then nobody knows what was run. */
  done?: Done;
  outcome: "as_planned" | "more" | "less" | "unknown";
  tolerance: "positive" | "unknown" | "negative";
  /** The session was an easier one on purpose (deload, taper, way back, complaint): extra work carries nothing. */
  protectedWeek: boolean;
  /** The step of the sequence counts as done. */
  counts: boolean;
  /** Work (minutes) and length of a repetition (seconds) that may carry a next step; 0 = none. */
  credit: { minutes: number; each: number };
  notes: QualityNote[];
};
export type QualityInput = { unit: PlannedWorkout; run?: CanonicalRun; sections?: readonly RecordedSection[]; protectedWeek?: boolean };
export function qualityResult({ unit, run, sections, protectedWeek = false }: QualityInput): QualityResult | null {
  const plan = plannedWork(unit);
  if (!plan) return null;
  const notes: QualityNote[] = [], answer = unit.feedback?.quality, perUnit = plan.meters ? plan.seconds / plan.meters : 1, band = unit.scientific!.paceBand;
  let recorded: Done | undefined, reported: Done | undefined;
  if (run && sections) { const r = readSections(sections, plan, run, band); if ("done" in r) recorded = r.done; else notes.push(r.note); }
  if (answer) {
    const reps = answer.done === "none" ? 0 : answer.reps ?? plan.reps, each = plan.uniform && answer.each !== undefined ? answer.each : plan.meters ?? plan.seconds;
    reported = { reps, each, minutes: plan.uniform ? reps * each * perUnit / 60 : plan.minutes * Math.min(1, reps / plan.reps), pace: answer.pace ?? "unknown" };
  }
  const outcomeOf = (d: Done): QualityResult["outcome"] => d.minutes < plan.minutes * Q.complete ? "less"
    // More means: nothing smaller and one thing larger. Ten short repetitions instead of five long ones are something else.
    : plan.uniform && d.reps >= plan.reps && d.each >= (plan.meters ?? plan.seconds) && d.minutes > plan.minutes * 1.02 ? "more" : "as_planned";
  let done = recorded ?? reported;
  if (recorded && reported) {
    // Normal differences of a measurement are none: a length inside the matching tolerance, a pace at the edge of its range.
    // A pace that was not given contradicts nothing; one that was given is never ignored.
    const near = (each: number) => Math.abs(each / reported!.each - 1) <= Q.matchLength;
    const size = recorded.reps === reported.reps && (!plan.uniform || near(recorded.each) || near(recorded.measured!));
    const pace = reported.pace === "unknown" || recorded.pace === "unknown" || reported.pace === recorded.pace || (recorded.pace === "planned" && reported.pace === recorded.edge);
    if (!size || !pace) notes.push("CONFLICT");
    const slowest = (["slower", "planned", "faster"] as const).find((p) => p === reported!.pace || p === recorded!.pace) ?? "unknown";
    done = { ...(reported.minutes < recorded.minutes ? reported : recorded), pace: pace && reported.pace !== "unknown" ? reported.pace : pace ? recorded.pace : slowest, ...(recorded.longerRest ? { longerRest: true } : {}) };
  }
  let outcome: QualityResult["outcome"] = done ? outcomeOf(done) : "unknown";
  if (!recorded && outcome === "more") {
    // An answer above the plan needs a run it fits into, with the planned warm-up and recoveries (the cool-down may be shorter).
    const need = plan.before + done!.minutes + (done!.reps - 1) * plan.rest / 60;
    if (!run) notes.push("NO_RUN");
    else if (need > run.minutes + Math.max(Q.matchSumMinutes, run.minutes * Q.matchSum) || (plan.meters && run.km !== undefined && done!.reps * done!.each / 1000 > run.km * (1 + Q.matchSum))) notes.push("IMPLAUSIBLE");
    if (notes.includes("NO_RUN") || notes.includes("IMPLAUSIBLE")) outcome = "unknown";
  }
  // Evidence that contradicts itself shows nothing above the plan.
  if (outcome === "more" && notes.includes("CONFLICT")) outcome = "as_planned";
  if (done?.longerRest) notes.push("LONGER_REST");
  const tolerance = !unit.feedback ? "unknown" : negativeFeedback(unit) ? "negative" : "positive", slower = done?.pace === "slower";
  const counts = tolerance !== "negative" && outcome !== "less" && !slower;
  // Above the plan only when really shown: not slower, not with longer recoveries, not in a week that was meant to be easy.
  const full = outcome === "more" && !done!.longerRest && !protectedWeek && Boolean(kindOfZone(plan.zone)), each = plan.uniform ? plan.seconds : 0;
  return { id: unit.id, day: unit.date, plan, source: recorded ? "recorded" : reported && outcome !== "unknown" ? "reported" : "assumed", ...(done && outcome !== "unknown" ? { done } : {}), outcome, tolerance, protectedWeek, counts,
    credit: !counts ? { minutes: 0, each: 0 } : full ? { minutes: done!.minutes, each: done!.each * perUnit } : { minutes: Math.min(plan.minutes, done?.minutes ?? plan.minutes), each: Math.min(each, (done?.each ?? each / perUnit) * perUnit) }, notes };
}

/** Per intensity: work shown above the plan, steps that are done, and a step back after two failures. */
export type QualityStanding = { /** Shown on two days. One session above the plan is named, but changes nothing yet. */
  proven?: { minutes: number; each: number }; steps: Array<{ minutes: number; each: number }>; back?: true };
/** `lift`: steps gained per kind. The first session above the plan gives none, every further one gives one step. */
export type QualityBasis = { zones: Partial<Record<string, QualityStanding>>; lift: Partial<Record<QualityKind, number>> };
export function qualityBasis(results: readonly QualityResult[]): QualityBasis {
  const out: QualityBasis = { zones: {}, lift: {} };
  for (const zone of new Set(results.map((r) => r.plan.zone))) {
    const list = results.filter((r) => r.plan.zone === zone).sort((a, b) => a.day.localeCompare(b.day)), good = list.filter((r) => r.counts), more = good.filter((r) => r.outcome === "more" && r.credit.minutes > r.plan.minutes);
    const known = list.filter((r) => r.outcome !== "unknown"), failed = (r?: QualityResult) => Boolean(r && (r.outcome === "less" || r.done?.pace === "slower"));
    // Repeated = shown on two days. The smaller of the two counts, for the work and for the length of a repetition.
    const top = [...more].sort((a, b) => b.credit.minutes - a.credit.minutes || b.credit.each - a.credit.each);
    const proven = top[1] ? { minutes: top[1].credit.minutes, each: Math.min(top[0].credit.each, top[1].credit.each) } : undefined;
    const kind = kindOfZone(zone);
    if (kind && more.length) out.lift[kind] = (out.lift[kind] ?? 0) + more.length;
    out.zones[zone] = { ...(proven ? { proven } : {}), steps: good.map((r) => ({ minutes: Math.min(r.credit.minutes, r.plan.minutes), each: Math.min(r.credit.each, r.plan.seconds) })),
      ...(failed(known.at(-1)) && failed(known.at(-2)) ? { back: true as const } : {}) };
  }
  for (const kind of Object.keys(out.lift) as QualityKind[]) out.lift[kind]! -= 1;
  return out;
}

/** Reasons for the weekly decision: what was seen in the week before `today` and why it changes nothing (or the step back). */
export type QualityReason = "QUALITY_MORE_ONCE" | "QUALITY_MORE_PROTECTED" | "QUALITY_NEGATIVE" | "QUALITY_INCOMPLETE" | "QUALITY_INCOMPLETE_REPEATED" | "QUALITY_SLOWER" | "QUALITY_FASTER" | "QUALITY_UNCLEAR" | "QUALITY_LONGER_REST" | "QUALITY_NOT_KNOWN" | "QUALITY_PROVEN";
export function qualityReasons(results: readonly QualityResult[], runs: ReadonlyMap<string, CanonicalRun>, units: ReadonlyMap<string, PlannedWorkout>, basis: QualityBasis, today: string): QualityReason[] {
  const out = new Set<QualityReason>(), sorted = [...results].sort((a, b) => a.day.localeCompare(b.day));
  for (const r of sorted.filter((x) => x.day >= pekiAddDays(today, -7))) {
    const kind = kindOfZone(r.plan.zone), same = sorted.filter((x) => x.day <= r.day && (kind ? kindOfZone(x.plan.zone) === kind : x.plan.zone === r.plan.zone)), more = same.filter((x) => x.counts && x.outcome === "more" && x.credit.minutes > x.plan.minutes);
    if (r.notes.some((n) => ["CONFLICT", "IMPLAUSIBLE", "NO_RUN", "SECTIONS_UNCLEAR", "SECTIONS_DO_NOT_FIT", "AUTO_LAPS"].includes(n)) && r.source !== "reported") out.add("QUALITY_UNCLEAR");
    if (r.tolerance === "negative") { out.add("QUALITY_NEGATIVE"); continue; }
    if (r.outcome === "less") out.add(basis.zones[r.plan.zone]?.back ? "QUALITY_INCOMPLETE_REPEATED" : "QUALITY_INCOMPLETE");
    else if (r.done?.pace === "slower") out.add("QUALITY_SLOWER");
    if (r.outcome === "more" && r.counts && kind) { if (r.protectedWeek) out.add("QUALITY_MORE_PROTECTED"); else if (r.done?.longerRest) out.add("QUALITY_LONGER_REST"); else if (more.length === 1) out.add("QUALITY_MORE_ONCE"); }
    if (r.done?.pace === "faster" && same.filter((x) => x.counts && x.done?.pace === "faster").length >= 2) out.add("QUALITY_FASTER");
    // The run was clearly longer and nobody knows why: say so instead of guessing.
    const run = runs.get(r.id), unit = units.get(r.id);
    if (r.outcome === "unknown" && !r.notes.length && run && unit && run.minutes > unit.scientific!.durationSeconds / 60 * 1.15) out.add("QUALITY_NOT_KNOWN");
  }
  return [...out];
}
