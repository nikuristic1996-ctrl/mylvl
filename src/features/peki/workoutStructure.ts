import type { PlannedWorkout } from "../../../shared/domain/peki/pekiEngine.ts";
import type { PaceBand, SciSegment } from "../../../shared/domain/peki/scientific/types.ts";
import { shownPlannedKm } from "./pekiDisplay.ts";
import { estimateSegments, segmentPace, type PaceTable } from "../../../shared/domain/peki/scientific/trainingPace.ts";

/**
 * View model of one planned session: its sections, repetitions and totals. Pure and read-only. Everything comes from the
 * stored session (segments, distance, time, effort) and the existing pace estimate; nothing is planned, changed or saved.
 * Missing information stays missing (`null`), and every total says whether it is the target or an estimate.
 */
export type SessionType = "rest" | "race" | "walkRun" | "easy" | "recovery" | "long" | "longFast" | "intervals" | "fartlek" | "threshold" | "tempo" | "racePace" | "strides" | "progression" | "controlled";
export type BlockRole = "warmup" | "work" | "recover" | "easy" | "cooldown" | "walk" | "walkRun" | "race";
export type Section = "warmup" | "main" | "cooldown";
export type StructureBlock = {
  role: BlockRole; section: Section; zone?: SciSegment["zone"] | "controlled";
  /** Time of the block; `estimatedTime` when its distance is the target. */
  seconds?: number; maxSeconds?: number; estimatedTime?: boolean;
  meters?: number; km?: number;
  rpe?: [number, number]; pace?: PaceBand;
};
/** One line of the description: a single block, or repetitions with their recovery. */
export type StructureGroup = { block: StructureBlock; count: number; /** Repetitions of different length. */ varied?: StructureBlock[]; recover?: { block: StructureBlock; count: number } };
export type SectionTotal = { section: Section; seconds: number; km?: number };
export type WorkoutStructure = {
  type: SessionType;
  /** segments = stored parts; text = the fixed description of the earlier engine; total = only the whole run is planned. */
  source: "segments" | "text" | "total" | "none";
  /** What the widths of the graphic mean. */
  basis: "time" | "distance"; timeEstimated: boolean;
  blocks: StructureBlock[]; groups: StructureGroup[]; sections: SectionTotal[];
  duration: { minutes: number; maxMinutes?: number; estimated: boolean } | null;
  distance: { km: number; maxKm?: number; estimated: boolean; rough?: boolean } | null;
  /** The dimension the runner follows. */
  guide: "time" | "repetitions" | "distance" | null;
  hasPace: boolean;
  /** The stored effort no longer matches the described structure (adjusted session of the earlier engine). */
  adapted: boolean;
};

const TYPE_BY_TEMPLATE: Record<string, SessionType> = {
  W01: "rest", W02: "walkRun", W03: "walkRun", W04: "easy", W05: "easy", W06: "recovery", W07: "long", W08: "long", W09: "long", W10: "long", W11: "strides",
  W12: "tempo", W13: "threshold", W14: "threshold", W15: "intervals", W16: "intervals", W17: "intervals", W18: "racePace", W19: "racePace", W20: "racePace", W21: "racePace",
  W22: "progression", W23: "progression", W24: "race", W25: "intervals", W26: "intervals", W27: "fartlek", W28: "threshold", W29: "tempo", W30: "progression", W31: "racePace",
  W32: "longFast", W33: "easy", W34: "strides",
};
const LEGACY_QUALITY = /^(\d+)(?:–(\d+))? min easy warm-up · (\d+) × (\d+) min controlled effort with (\d+) min easy recovery · (\d+) min cool-down\b/;
/** Effort of an unchanged quality session of the earlier engine; an adjustment replaces this text. */
const LEGACY_QUALITY_EFFORT = /^Controlled, RPE 6–7\b/;
const isAdaptedLegacy = (w: PlannedWorkout) => !w.scientific && w.kind === "quality" && LEGACY_QUALITY.test(w.structure) && !LEGACY_QUALITY_EFFORT.test(w.effort);

export function sessionType(w: PlannedWorkout): SessionType {
  if (w.kind === "race") return "race";
  const s = w.scientific;
  if (s) {
    if (s.templateId === "W21" && String(s.variant).endsWith("in-long")) return "longFast";
    return TYPE_BY_TEMPLATE[s.templateId] ?? (w.kind === "long" ? "long" : w.kind === "quality" ? "controlled" : "easy");
  }
  if (!(w.distanceKm > 0) && !((w.durationMinutes ?? 0) > 0)) return "rest";
  if (w.runWalkIntervals) return "walkRun";
  if (w.kind === "long") return "long";
  return w.kind === "quality" && !isAdaptedLegacy(w) ? "controlled" : "easy";
}

const roleOf = (s: SciSegment): BlockRole => s.part === "event" ? "race" : s.part === "rest" ? "recover" : s.part;
const sectionOf = (role: BlockRole): Section => role === "warmup" || role === "cooldown" ? role : "main";

/** The stored range of a session applies to its main part only: the faster sections, or the easy running. */
function storedBand(w: PlannedWorkout, s: SciSegment, faster: boolean): PaceBand | undefined {
  const band = w.scientific!.paceBand;
  if (!band || band.source === "development") return undefined;
  if (band.source === "race_reference") return s.part === "work" && s.zone === "racePace" ? band : undefined;
  return (faster ? s.part === "work" : s.part === "easy") ? band : undefined;
}

const sameRpe = (a?: [number, number], b?: [number, number]) => a?.[0] === b?.[0] && a?.[1] === b?.[1];
const sameLength = (a: StructureBlock, b: StructureBlock) => a.seconds === b.seconds && a.meters === b.meters;
const sameKind = (a: StructureBlock, b: StructureBlock) => a.role === b.role && a.zone === b.zone && sameRpe(a.rpe, b.rpe) && Boolean(a.meters) === Boolean(b.meters);
const isPause = (b?: StructureBlock) => b?.role === "recover" || b?.role === "walk";

/** Repetitions with equal recoveries become one line; every other block keeps its own. No block is lost. */
export function groupBlocks(blocks: readonly StructureBlock[]): StructureGroup[] {
  const groups: StructureGroup[] = [];
  let i = 0;
  while (i < blocks.length) {
    const first = blocks[i];
    if (first.role !== "work") { groups.push({ block: first, count: 1 }); i += 1; continue; }
    const work = [first];
    let pause: StructureBlock | undefined, pauses = 0, j = i + 1;
    while (j + 1 < blocks.length && isPause(blocks[j]) && blocks[j + 1].role === "work" && sameKind(blocks[j + 1], first)
      && (!pause || pause.role === blocks[j].role && sameLength(pause, blocks[j]))) { pause = blocks[j]; pauses += 1; work.push(blocks[j + 1]); j += 2; }
    // Walk-run: the walk after the last block belongs to the repetitions as well.
    if (pause?.role === "walk" && blocks[j]?.role === "walk" && sameLength(pause, blocks[j])) { pauses += 1; j += 1; }
    const varied = work.some((b) => !sameLength(b, first));
    groups.push({ block: first, count: work.length, ...(varied ? { varied: work } : {}), ...(pause ? { recover: { block: pause, count: pauses } } : {}) });
    i = j;
  }
  return groups;
}
const sumSeconds = (blocks: readonly StructureBlock[]) => blocks.reduce((s, b) => s + (b.seconds ?? 0), 0);

/**
 * `paces`: ranges to show per section (development plan with a known pace basis).
 * `estimates`: paces of the existing distance estimate; without them only a stored distance range is used.
 */
export function workoutStructure(w: PlannedWorkout, options: { paces?: PaceTable; estimates?: PaceTable & { rough?: boolean } } = {}): WorkoutStructure {
  const type = sessionType(w);
  const base = { type, basis: "time" as const, timeEstimated: false, blocks: [], groups: [], sections: [], duration: null, distance: null, guide: null, hasPace: false, adapted: false };
  if (type === "race") {
    const blocks: StructureBlock[] = w.distanceKm > 0 ? [{ role: "race", section: "main", km: w.distanceKm }] : [];
    return { ...base, source: blocks.length ? "total" : "none", basis: "distance", blocks, groups: groupBlocks(blocks), distance: blocks.length ? { km: w.distanceKm, estimated: false } : null, guide: blocks.length ? "distance" : null };
  }
  const s = w.scientific;
  if (s) {
    if (!s.segments?.length) return { ...base, source: "none" };
    const faster = type !== "walkRun" && s.segments.some((x) => x.part === "work");
    const blocks = s.segments.map((x): StructureBlock => {
      const role = roleOf(x), pace = role === "walk" || role === "recover" ? undefined : options.paces ? segmentPace(options.paces, s.templateId, x) : storedBand(w, x, faster);
      return { role, section: sectionOf(role), zone: x.zone, seconds: x.seconds, ...(x.rpe[1] > 0 ? { rpe: x.rpe } : {}), ...(x.meters ? { meters: x.meters, estimatedTime: true } : {}), ...(pace ? { pace: { min: pace.min, max: pace.max } } : {}) };
    });
    const estimate = options.estimates ? estimateSegments(options.estimates, s.templateId, s.segments) : null, timeEstimated = blocks.some((b) => b.estimatedTime);
    const sections = (["warmup", "main", "cooldown"] as const).flatMap((section): SectionTotal[] => {
      const parts = s.segments.filter((x) => sectionOf(roleOf(x)) === section);
      return parts.length ? [{ section, seconds: parts.reduce((sum, x) => sum + x.seconds, 0), ...(options.estimates ? { km: estimateSegments(options.estimates, s.templateId, parts).km } : {}) }] : [];
    });
    const band = s.distanceBandKm;
    return { ...base, source: "segments", timeEstimated, blocks, groups: groupBlocks(blocks), sections, guide: timeEstimated ? "repetitions" : "time", hasPace: blocks.some((b) => b.pace),
      duration: { minutes: sumSeconds(blocks) / 60, estimated: timeEstimated },
      distance: estimate ? { km: estimate.km, estimated: true, ...(options.estimates!.rough ? { rough: true } : {}) } : band ? { km: band.min, maxKm: band.max, estimated: true } : null };
  }
  // Plans of the earlier engine: a distance (or, for beginners, a time) and one fixed description per kind of session.
  // Rounded exactly like the rows and the week total (display only).
  const distance = w.distanceKm > 0 ? { km: shownPlannedKm(w), estimated: false } : null;
  const minutes = (w.durationMinutes ?? 0) > 0 ? w.durationMinutes! : null;
  const guide = distance ? "distance" as const : minutes ? "time" as const : null;
  const planned = minutes ? { minutes, estimated: Boolean(distance) } : null;
  if (type === "rest") return { ...base, source: "none" };
  const text = type === "controlled" ? LEGACY_QUALITY.exec(w.structure) : null;
  if (text) {
    const [, warm, warmMax, count, work, rest, cool] = text.map((x) => x === undefined ? undefined : Number(x)) as Array<number | undefined>;
    const blocks: StructureBlock[] = [{ role: "warmup", section: "warmup", seconds: warm! * 60, ...(warmMax ? { maxSeconds: warmMax * 60 } : {}) }];
    for (let i = 0; i < count!; i += 1) {
      if (i) blocks.push({ role: "recover", section: "main", seconds: rest! * 60 });
      blocks.push({ role: "work", section: "main", zone: "controlled", seconds: work! * 60, rpe: [6, 7] });
    }
    blocks.push({ role: "cooldown", section: "cooldown", seconds: cool! * 60 });
    const min = sumSeconds(blocks) / 60;
    return { ...base, source: "text", blocks, groups: groupBlocks(blocks), distance, guide, duration: planned ?? { minutes: min, ...(warmMax ? { maxMinutes: min + warmMax - warm! } : {}), estimated: true } };
  }
  const block: StructureBlock = { role: type === "walkRun" ? "walkRun" : "easy", section: "main", ...(distance ? { km: distance.km } : { seconds: minutes! * 60 }) };
  return { ...base, source: "total", basis: distance ? "distance" : "time", blocks: [block], groups: [{ block, count: 1 }], distance, duration: planned, guide, adapted: isAdaptedLegacy(w) };
}

/** Relative width of a block on the one basis of its session (seconds or kilometres). */
export const blockWidth = (b: StructureBlock, basis: WorkoutStructure["basis"]) => (basis === "distance" ? b.km : b.seconds) ?? 0;
const ROLE_EFFORT: Record<BlockRole, number> = { warmup: 2.5, cooldown: 2.5, easy: 3, recover: 2, walk: 1.5, walkRun: 2.5, work: 6.5, race: 8 };
/** Height of a block in percent: the middle of its stored effort (RPE 0–10); sessions without one use a fixed order per kind. */
export const blockHeight = (b: StructureBlock) => Math.round(20 + 8 * (b.rpe ? (b.rpe[0] + b.rpe[1]) / 2 : ROLE_EFFORT[b.role]));
