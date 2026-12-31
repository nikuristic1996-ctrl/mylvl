import { SECTION_RULES, type Reliability, type SectionDetection, type SectionKind, type SectionPattern, type SectionReason } from "./detect.ts";
import type { LapIntensity, LapTrigger } from "./recording.ts";

/**
 * Hands the recognised sections over: to the storage (few numbers, no health file), to the evaluation of quality sessions of
 * Coach Peki, and as a plain comparison with the plan. Nothing here decides about training.
 */

// ---------------------------------------------------------------------------------------------------------------
// Which recording belongs to which run
// ---------------------------------------------------------------------------------------------------------------
export type ActivitySummary = { startedAt: string; durationSeconds?: number | null; distanceMeters?: number | null };
/** The file must be the recording of exactly this activity: start within two minutes, duration and distance within 5 %. */
export function belongsTo(total: SectionDetection["total"], activity: ActivitySummary): boolean {
  if (!total.startedAt || !(Math.abs(Date.parse(total.startedAt) - Date.parse(activity.startedAt)) <= 120_000)) return false;
  const near = (a: number | undefined, b: number | null | undefined, least: number) => a === undefined || b === null || b === undefined || Math.abs(a - b) <= Math.max(least, b * 0.05);
  return near(total.seconds, activity.durationSeconds, 30) && near(total.meters, activity.distanceMeters, 100);
}

// ---------------------------------------------------------------------------------------------------------------
// Storage: the smallest document that Coach Peki needs
// ---------------------------------------------------------------------------------------------------------------
/** One section as stored: kind, timer seconds, elapsed seconds, metres. No heart rate, position, time of day or file. */
export type StoredSection = { k: SectionKind; s: number; e: number; m?: number; cut?: true; int?: true; tr?: LapTrigger; st?: number; ts?: number; tm?: number };
export type StoredSections = { v: number; status: SectionDetection["status"]; source: SectionDetection["source"]; reliability: Reliability; pattern: SectionPattern; reasons: SectionReason[]; sections: StoredSection[] };
export const toStored = (d: SectionDetection): StoredSections => ({ v: d.version, status: d.status, source: d.source, reliability: d.reliability, pattern: d.pattern, reasons: d.reasons,
  sections: d.sections.map((x) => ({ k: x.kind, s: x.seconds, e: x.elapsedSeconds, ...(x.meters !== undefined ? { m: x.meters } : {}), ...(x.cut ? { cut: true as const } : {}), ...(x.interrupted ? { int: true as const } : {}), ...(x.trigger ? { tr: x.trigger } : {}), ...(x.step !== undefined ? { st: x.step } : {}),
    ...(x.target?.seconds ? { ts: Math.round(x.target.seconds) } : {}), ...(x.target?.meters ? { tm: Math.round(x.target.meters) } : {}) })) });
const KINDS = ["warmup", "work", "recovery", "cooldown", "easy"], TRIGGERS = ["manual", "time", "distance", "session_end", "other"];
const count = (v: unknown, max: number, min = 0) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
/** Reads a stored document strictly; anything unexpected is no evidence. */
export function readStored(value: unknown): StoredSections | null {
  const o = value as StoredSections, one = <T extends string>(v: unknown, list: readonly T[]) => list.includes(v as T);
  if (!o || typeof o !== "object" || !count(o.v, 1000, 1) || !one(o.status, ["detected", "suspected", "none", "unclear"]) || !one(o.source, ["workout", "lap_key", "speed", "none"]) || !one(o.reliability, ["high", "medium", "low", "none"])
    || !Array.isArray(o.reasons) || !o.reasons.every((r) => typeof r === "string" && /^[A-Z_]{3,40}$/.test(r)) || typeof o.pattern !== "string" || !Array.isArray(o.sections) || o.sections.length > SECTION_RULES.maxSections) return null;
  const ok = o.sections.every((x) => x && typeof x === "object" && Object.keys(x).every((k) => ["k", "s", "e", "m", "cut", "int", "tr", "st", "ts", "tm"].includes(k)) && one(x.k, KINDS) && count(x.s, 172_800) && count(x.e, 172_800) && x.e >= x.s
    && [x.m, x.ts, x.tm].every((n) => n === undefined || count(n, 1_000_000)) && (x.st === undefined || count(x.st, 1000)) && (x.tr === undefined || one(x.tr, TRIGGERS)));
  return ok ? o : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Coach Peki: input of the evaluation of quality sessions (PR 101, `RecordedSection`)
// ---------------------------------------------------------------------------------------------------------------
/** Same shape as `RecordedSection` of shared/domain/peki/scientific/qualityEvidence.ts. */
export type PekiSection = { seconds: number; meters?: number; intensity?: LapIntensity; trigger?: LapTrigger; step?: number };
/**
 * Only reliable sections are evidence. A suspicion from the speed, an interrupted or a damaged recording gives undefined, and
 * the session stays "unknown". A cut repetition is handed over as "other": it is no completed repetition.
 */
export function toPekiSections(d: Pick<StoredSections, "status" | "reliability" | "sections">): PekiSection[] | undefined {
  if (d.status !== "detected" || !["high", "medium"].includes(d.reliability)) return undefined;
  const intensity = (x: StoredSection): LapIntensity => x.k === "work" ? x.cut ? "other" : "active" : x.k === "easy" ? "other" : x.k;
  // Every part gets a step: the kind of each section was decided here, once, and is not guessed again from paces.
  return d.sections.map((x, i) => ({ seconds: x.k === "recovery" ? x.e : x.s, ...(x.m !== undefined ? { meters: x.m } : {}), intensity: intensity(x), trigger: x.tr ?? "other", step: x.st ?? 1000 + i }));
}
export type SectionRow = { providerActivityId: string; linkedActivityId?: string | null; startedAt: string; durationSeconds?: number | null; sections: unknown };
/**
 * Sections by activity id, as Coach Peki names runs: the linked MYLVL activity and the Garmin history import. The same run
 * imported twice counts once; two different recordings linked to one activity prove nothing.
 */
export function sectionsByActivity(rows: readonly SectionRow[]): Map<string, PekiSection[]> {
  const out = new Map<string, PekiSection[]>(), clash = new Set<string>(), byKey = new Map<string, string>();
  for (const row of [...rows].sort((a, b) => a.providerActivityId.localeCompare(b.providerActivityId))) {
    const stored = readStored(row.sections), sections = stored && toPekiSections(stored); if (!sections) continue;
    for (const key of [`garmin-import:${row.providerActivityId}`, ...(row.linkedActivityId ? [row.linkedActivityId] : [])]) {
      const mark = JSON.stringify(sections), before = byKey.get(key);
      if (before !== undefined && before !== mark) clash.add(key); else { byKey.set(key, mark); out.set(key, sections); }
    }
  }
  for (const key of clash) out.delete(key);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Planned against recorded: facts only
// ---------------------------------------------------------------------------------------------------------------
export type PlannedQuality = { reps: number; /** One of both is the target. */ meters?: number; seconds?: number; restSeconds?: number; pace?: { min: number; max: number }; warmupSeconds?: number; cooldownSeconds?: number };
/** Same shape as the optional answer of PR 101 (`QualityAnswer`). "planned" and "none" state a number as well. */
export type RunnerAnswer = { done?: "planned" | "different" | "none"; reps?: number; pace?: "slower" | "planned" | "faster"; each?: number };
export type Comparison = {
  usable: boolean; reliability: Reliability;
  reps?: { planned: number; done: number; cut: number }; length?: "shorter" | "planned" | "longer" | "unequal"; pace?: "slower" | "planned" | "faster"; rest?: "shorter" | "planned" | "longer";
  /** The session ended before the planned number of repetitions, or a repetition was cut. */
  aborted?: boolean; workSeconds?: number; workMeters?: number; /** Easy running (warm-up, cool-down, easy parts) above the plan. */ extraEasySeconds?: number;
  /** Differences between the answer of the runner and the recording. Neither is rewritten. */
  conflicts: Array<"reps" | "length" | "pace">;
  /** What may be used: on a conflict the smaller number of repetitions, and never as proof of more than planned. */
  proof?: { reps: number; above: boolean };
};
const step = <A extends string, B extends string>(ratio: number, low: number, high: number, below: A, above: B) => ratio < low ? below : ratio > high ? above : "planned" as const;
export function compareWithPlan(plan: PlannedQuality, d: SectionDetection, answer?: RunnerAnswer): Comparison {
  const usable = d.status === "detected" && (d.reliability === "high" || d.reliability === "medium");
  if (!usable) return { usable, reliability: d.reliability, conflicts: [] };
  const s = d.summary, each = plan.meters ? s.eachMeters : s.eachSeconds, target = plan.meters ?? plan.seconds, length = each === undefined || !target ? "unequal" as const : step(each / target, 0.9, 1.1, "shorter", "longer");
  const pace = plan.pace && s.workPace ? s.workPace < plan.pace.min * 0.975 ? "faster" as const : s.workPace > plan.pace.max * 1.05 ? "slower" as const : "planned" as const : undefined;
  const easy = plan.warmupSeconds !== undefined && plan.cooldownSeconds !== undefined ? s.easySeconds - plan.warmupSeconds - plan.cooldownSeconds : undefined, conflicts: Comparison["conflicts"] = [];
  // Every difference in the number counts, also when both are above the plan (3 planned, 5 answered, 8 recorded).
  const said = answer?.done === "none" ? 0 : answer?.done === "planned" ? plan.reps : answer?.reps, saidEach = answer?.done === "planned" ? target : answer?.each;
  if (said !== undefined && said !== s.reps) conflicts.push("reps");
  if (saidEach !== undefined && (each === undefined || Math.abs(saidEach / each - 1) > SECTION_RULES.equal)) conflicts.push("length");
  if (answer?.pace !== undefined && pace !== undefined && answer.pace !== pace) conflicts.push("pace");
  return { usable, reliability: d.reliability, reps: { planned: plan.reps, done: s.reps, cut: s.cutReps }, length, ...(pace ? { pace } : {}), ...(plan.restSeconds && s.recoverySeconds ? { rest: step(s.recoverySeconds / plan.restSeconds, 0.75, 1.25, "shorter", "longer") } : {}),
    aborted: s.reps < plan.reps || s.cutReps > 0, workSeconds: s.workSeconds, ...(s.workMeters !== undefined ? { workMeters: s.workMeters } : {}), ...(easy !== undefined ? { extraEasySeconds: Math.max(0, easy) } : {}), conflicts,
    proof: { reps: Math.min(s.reps, said ?? s.reps), above: !conflicts.length && s.reps >= plan.reps && (length === "longer" || (length === "planned" && s.reps > plan.reps)) } };
}
