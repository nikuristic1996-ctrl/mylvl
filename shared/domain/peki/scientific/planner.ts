import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan, PekiProfile, PlannedWorkout, TrainingPhase, TrainingWeek } from "../pekiEngine.ts";
import { pekiAddDays, pekiLocalDay, pekiMondayOf } from "../pekiRunEligibility.ts";
import {
  CP_RPE_SCALE, H, SCIENTIFIC_APPROVAL, SCIENTIFIC_CONFIG_VERSION, SCIENTIFIC_ENGINE_VERSION, SCIENTIFIC_TEMPLATES_VERSION,
  scientificPolicyStatus, type BaseLevel, type GoalKey, type ReasonCode, type ScientificContext,
} from "./config.ts";
import { followsHardDay, hardDayConflict, nextToExternalHardLoad, weekday } from "./calendar.ts";
import { longVariants, longVariantsFine, longVariantsP2, sessionRpe, template, totalSeconds, typedWorkSeconds, variant as variantOf, workSeconds, type Template } from "./library.ts";
import { assessBasis, assessPace, calendarWeekRuns, dayDiff, paceAxis } from "./observation.ts";
import { allowsDemanding, evaluateSafety } from "./safety.ts";
import { DEVELOPMENT_DRAFT, DEVELOPMENT_VERSION, assessAbility, assessGoal, developmentPath, firstAnchor, type Anchor, type DevelopmentDecision, type DevelopmentState, type DevWeek, type ProvenLoad, type QualityFamily, type UnitFeedback } from "./development.ts";
import { developmentWeek } from "./developmentPlan.ts";
import { estimateSegments, segmentPace, type PaceTable } from "./trainingPace.ts";
import { bandFor, carryState, P4_RACE_TEMPLATES, P4_RULES, P4_SPECIFIC_ORDER, withPacing, type WorkoutPace } from "./package4Core.ts";
import type { BasisSummary, Package4PlanState, PaceBasis, PlanScience, SciPhase, ScientificResult, ToleratedQuality } from "./types.ts";

/**
 * S6 §3 single decision path: normalize → safety → basis/coverage → phase/target → templates/pace → dose →
 * running calendar (race day, spacing of demanding runs) → validate the whole candidate → reason codes. Pure: no persistence, no clock, no randomness.
 *
 * Volume principle (C04/C09, AD-16): every week is planned at the confirmed representative basis (flat), reduced in
 * deload and taper weeks. Planned load is never used as evidence for later growth; dose increases are proposals of
 * the adaptation (AD-15) and need explicit confirmation. today+6 is the concrete review horizon; later weeks are
 * marked provisional and pass all gates again before they are executed.
 */
export type PlannerInput = {
  profile: PekiProfile; activities: Activity[]; now: string; context: ScientificContext;
  /** Load model stage 2 (R2, R8), re-plans only: tolerated quality of the plan. A confirmed larger variant that was tolerated
   *  stays the regular one of its template (inside the existing dose caps); it opens no template and no pace. */
  /** Stage 3 (stage3.ts, closed in production; only set by re-plans): no quality yet in a rebuild; small weeks are filled
   *  with the runs that fit instead of losing whole runs; `runsFirst`: below three runs per week no quality outside the taper. */
  stage3?: Readonly<{ noQuality?: boolean; runsFirst?: boolean; fillSmallWeeks?: boolean }>;
  sustainedQuality?: readonly ToleratedQuality[];
  tolerated?: ToleratedQuality[]; planId?: string; createdAt?: string;
  /** First day that may receive new workouts (default: tomorrow, C11). */
  firstDay?: string;
  /**
   * Re-plans only (final validation): demanding days before `firstDay` that stay in the plan (kept open hard units and hard
   * units completed in the last 7 days) and the latest kept quality day. The planner places new hard units around them
   * (no hard day next to a kept one, quality ≥ 7 days apart) instead of the caller dropping a placed unit afterwards.
   */
  priorHardDays?: readonly string[];
  priorQualityDay?: string;
  /** Prefix for new workout ids; never reuses ids of booked history. */
  idPrefix?: string;
  /**
   * Package 2 (package2.ts, draft, approval-locked): a confirmed stored basis replaces the values derived from the
   * activities, so level, basis and plan never contradict each other. Undefined in every existing caller (server,
   * adaptation, revision): their behaviour is unchanged.
   */
  basisOverride?: Readonly<Pick<BasisSummary, "level" | "weeklyMinutes" | "d30Minutes" | "l30Km"> & Partial<Pick<BasisSummary, "source" | "weeklyMinutesSource">>>;
  /**
   * Package 2B (package2.ts, approval-locked; only set by its server-built previews). Undefined in every other caller.
   * - beginnerDose: confirmed level-I dose (W04 key per easy session, long-run minutes); never above the B-5 envelope,
   *   deload/taper factors still apply (no progression in protected weeks).
   * - fineLongRunGrid: long runs may use the whole-minute W07 variants of SCIENTIFIC_TEMPLATES_VERSION_P2 (SW-P2-09).
   * - envelopeRatio: the separately locked I exception (SW-P2-08) instead of H.weeklyEnvelopeReviewRatio.
   * - buildUp: build-up plan, no race-specific quality W18–W21 (SW-P2-10).
   */
  package2?: Readonly<{ beginnerDose?: Readonly<{ easy: readonly string[]; longMinutes?: number }>; fineLongRunGrid?: boolean; envelopeRatio?: number; buildUp?: boolean;
    /** Deload Mondays of the plan being re-planned: the deload rhythm is kept (a re-plan never turns a deload into a loading week). */
    deloadMondays?: readonly string[];
    /** Protected weeks (deload/taper/race) of the plan being re-planned and their current planned minutes: a confirmed
     *  re-plan never makes such a week longer than it already is (reduction only). */
    protectedWeekCaps?: Readonly<Record<string, number>>;
    /** Regular long run of the plan being re-planned (minutes): the start rule for a single historical maximum never
     *  shortens the confirmed long run of an active plan; the confirmed basis and all caps still apply. */
    regularLongMinutes?: number }>;
  /**
   * Package 3 (package3.ts, approval-locked; only set by its server-built previews and by Package 2 re-plans while a
   * confirmed Package 3 dose exists). Undefined in every other caller. The regular dose of every LOADING week:
   * - level I: `easy` = W04 minutes per easy session (largest first) plus the long run;
   * - level E/X: `weeklyMinutes` and `runs` (the planner chooses quality and easy units; when a quality unit would leave
   *   less than two easy units of ≥ 20 min, the quality unit is left out so the tolerated number of runs is kept);
   * - `long`: regular long-run minutes (null: no long run), never above `longCap` or the absolute caps;
   * - `weekCeiling` replaces the B-5 envelope (weekly basis × 1.05) in loading and deload weeks; `fineLong` allows the
   *   whole-minute long runs of the P2 library version for smaller steps under the distance limit.
   * Deload weeks are derived from this regular week (≤ (1 − deloadReduction) × it); taper and race weeks are unchanged.
   */
  package3?: Readonly<{ easy?: readonly number[]; long: number | null; weeklyMinutes: number; runs: number; weekCeiling: number; longCap: number; fineLong?: boolean }>;
  /**
   * Package 4 (package4.ts, approval-locked; only set by its server-built previews and by re-plans of a plan that has a
   * confirmed Package 4 state). Pace ranges of the units and – with `raceSpecific` – the goal-specific choice of the one
   * quality session the week has anyway. No additional unit and no dose of its own.
   */
  package4?: Readonly<Package4PlanState>;
  /** Stage 4: the plan so far and the replaced ones; what they asked for limits runs that prove no performance (creditedRuns). */
  plans?: readonly PekiPlan[];
  /**
   * Stage 4 (development.ts, approval-locked; only set by the server while the rules are open). The weeks follow the
   * development path instead of repeating today's load. `history`: the runner's runs of the last twelve months. A re-plan
   * passes the anchor of the weekly decision and what stays in the current week.
   */
  development?: Readonly<{ history: Activity[]; anchor?: Anchor; decision?: DevelopmentState["decision"]; planStart?: string; ladder?: DevelopmentState["ladder"]; bestWork?: number; category?: DevelopmentState["ability"]["category"]; pacing?: DevelopmentState["pacing"];
    performances?: DevelopmentState["performances"]; keep?: Readonly<{ minutes: number; runs: number; long: boolean }>;
    /** Answers to earlier units; and the same review had only the plan been run, to explain what extra running changed. */
    feedback?: readonly UnitFeedback[]; asPlanned?: Readonly<{ proven: ProvenLoad; limit: { week: number; long: number } }> }>;
};
const RACE_SPECIFIC = new Set(["W18", "W19", "W20", "W21"]);

export const goalKey = (distanceKm: number): GoalKey | null =>
  distanceKm === 5 ? "5k" : distanceKm === 10 ? "10k" : Math.abs(distanceKm - 21.0975) < 0.01 ? "hm" : Math.abs(distanceKm - 42.195) < 0.01 ? "m" : null;
const capLevel = (level: BaseLevel): "I" | "E" | "X" => level === "X" ? "X" : level === "E" ? "E" : "I";
const LEVEL_RANK: Record<BaseLevel, number> = { U: 0, R: 1, I: 1, E: 2, X: 3 };
const baseAllows = (t: Template, level: BaseLevel) => LEVEL_RANK[level] >= (t.minBase === "X" ? 3 : t.minBase === "E" ? 2 : 1);
const MAX_RUNS: Record<"I" | "E" | "X", number> = { I: 3, E: 5, X: 6 };

/** S4 §5.1 + §5.2 + C08: the long-run caps are an intersection (minutes and km), never a maximum. */
export function longRunCaps(goal: GoalKey, level: BaseLevel, basis: Pick<BasisSummary, "d30Minutes" | "l30Km">, easyPace?: { min: number; max: number }) {
  const [absMin, absKm] = H.longRunAbsoluteCaps.value[goal][capLevel(level)];
  const personalMinutes = basis.d30Minutes !== undefined ? basis.d30Minutes * H.personalDurationFactor.value : undefined;
  const personalKm = basis.l30Km !== undefined ? basis.l30Km * H.personalDistanceFactor.value : undefined;
  let kmCap = Math.min(absKm, personalKm ?? absKm);
  if (goal === "m") kmCap = Math.min(kmCap, H.marathonTrainingOuterDistanceKm.value - 0.001);
  let minutesCap = personalMinutes === undefined ? undefined : Math.min(absMin, personalMinutes);
  // With a pace band the fastest plausible pace must still stay below the km cap; without one the km cap is a stop
  // instruction on the device (S4 §5.2) and no distance is invented.
  if (minutesCap !== undefined && easyPace) minutesCap = Math.min(minutesCap, kmCap * easyPace.min / 60);
  return { minutesCap, kmCap, absoluteMinutes: absMin, absoluteKm: absKm };
}

type Phase = { phase: SciPhase; from: string; to: string };
/** S4 §6.1: phases backwards from the race; no compression – a short horizon shows a preparation gap. */
export function phaseCalendar(goal: GoalKey, level: BaseLevel, firstDay: string, eventDate: string): { phases: Phase[]; gap: boolean } {
  const taperDays = H.taper.value[goal].days;
  const { ref, min } = H.phaseWindows.value[goal];
  const raceDay = eventDate;
  const taperFrom = pekiAddDays(raceDay, -taperDays);
  const available = Math.max(0, dayDiff(firstDay, taperFrom));
  const phases: Phase[] = [];
  let gap = false;
  if (level !== "E" && level !== "X") {
    // Phase change needs a fitting base, not a date (S4 §6.1/6.2): introductory profiles stay in base.
    gap = goal === "hm" || goal === "m" || available < (ref[0] + ref[1] + ref[2]) * 7;
    if (available > 0) phases.push({ phase: "base", from: firstDay, to: pekiAddDays(taperFrom, -1) });
  } else {
    let specific = ref[2] * 7, build = ref[1] * 7;
    const needed = (ref[0] + ref[1] + ref[2]) * 7;
    if (available < needed) {
      // Shrink base first, then build and specific down to their minimum windows – never below (no crash build-up).
      let rest = available;
      specific = Math.min(specific, Math.max(0, rest)); rest -= specific;
      build = Math.min(build, Math.max(0, rest));
      if (available < (min[0] + min[1] + min[2]) * 7) gap = true;
      if (specific < min[2] * 7) gap = true;
    }
    const specificFrom = pekiAddDays(taperFrom, -specific);
    const buildFrom = pekiAddDays(specificFrom, -build);
    if (dayDiff(firstDay, buildFrom) > 0) phases.push({ phase: "base", from: firstDay, to: pekiAddDays(buildFrom, -1) });
    if (build > 0) phases.push({ phase: "build", from: buildFrom < firstDay ? firstDay : buildFrom, to: pekiAddDays(specificFrom, -1) });
    if (specific > 0) phases.push({ phase: "specific", from: specificFrom < firstDay ? firstDay : specificFrom, to: pekiAddDays(taperFrom, -1) });
  }
  phases.push({ phase: "taper", from: taperFrom < firstDay ? firstDay : taperFrom, to: pekiAddDays(raceDay, -1) });
  phases.push({ phase: "race", from: raceDay, to: raceDay });
  return { phases: phases.filter((p) => p.from <= p.to), gap };
}
/**
 * F6 (variant C, spec CP_SCIENTIFIC_9_5D8B4A_F6_B2_SPEC.md §2.1): taper factor of a calendar day, anchored to the race
 * date instead of calendar weeks. `daysToRace` k = race − day (race − 1 → 1). For k ≤ T: 1 − r[last] if r has one value
 * or k ≤ 7, else 1 − r[0] (marathon k = 8…17); for k > T: 1 (transition days, decision E-2). Only H.taper is read; the
 * durations and reductions are unchanged and not scientifically approved (SW-12).
 */
export function taperDayFactor(goal: GoalKey, daysToRace: number): number {
  const { days, reductions } = H.taper.value[goal];
  if (daysToRace > days) return 1;
  return 1 - (reductions.length === 1 || daysToRace <= 7 ? reductions[reductions.length - 1] : reductions[0]);
}

export const phaseOn = (phases: Phase[], day: string): SciPhase => phases.find((p) => day >= p.from && day <= p.to)?.phase ?? "base";

const QUALITY_ORDER: Record<Exclude<SciPhase, "taper" | "race">, Record<GoalKey, string[]>> = {
  base: { "5k": ["W22", "W11"], "10k": ["W22", "W11"], hm: ["W22", "W11"], m: ["W22", "W11"] },
  build: { "5k": ["W15", "W16", "W13", "W12", "W22"], "10k": ["W13", "W15", "W12", "W16", "W22"], hm: ["W13", "W12", "W22", "W15"], m: ["W22", "W13", "W12"] },
  specific: { "5k": ["W18", "W16", "W15", "W13"], "10k": ["W19", "W13", "W16", "W12"], hm: ["W20", "W13", "W12", "W22"], m: ["W21", "W22", "W13", "W12"] },
};

export type QualityContext = { goal: GoalKey; level: BaseLevel; phase: SciPhase; tolerated: ToleratedQuality[]; pace: PaceBasis; weekInPhase: number; familiar: Set<string>; fatigueCaution: boolean; exclude?: readonly string[]; sustained?: readonly ToleratedQuality[];
  /** Package 4 with confirmed race-specific quality: weekly minutes for the concentration limit. */
  raceSpecific?: { weeklyMinutes: number | undefined } };
/** Dose caps of S4 §5.3 for a candidate variant; intro ≤ 9 min until two tolerated executions exist (AD-15, C05). */
export function qualityDoseAllowed(_template: Template, segments: ReturnType<typeof variantOf>["segments"], level: BaseLevel, toleratedCount: number, fatigueCaution: boolean): boolean {
  const work = workSeconds(segments) / 60;
  const established = toleratedCount >= H.progressAfterToleratedOccurrences.value && !fatigueCaution;
  const caps = H.qualityTimeCaps.value;
  const [perWorkout] = !established ? caps.introE : level === "X" ? caps.X : caps.establishedE;
  if (work > perWorkout + 1e-9) return false;
  const types = level === "X" && established ? H.typeCaps.value.X : H.typeCaps.value.E;
  if (typedWorkSeconds(segments, "threshold") / 60 > types.threshold + 1e-9) return false;
  if (typedWorkSeconds(segments, "fastAerobic") / 60 > types.fastAerobic + 1e-9) return false;
  return true;
}
/** Package 4: the demanding work of the start example stays a small part of the week (no intensity concentration). */
const specificShareOk = (id: string, weekly: number | undefined) => {
  const t = template(id);
  return weekly !== undefined && workSeconds(t.variants[t.startIndex].segments) / 60 <= Math.max(H.qualityIntroWorkMinutes.value, weekly * P4_RULES.maxSpecificShare) + 1e-9;
};
/** Deterministic quality choice (S4 §7): goal/phase priority, eligibility, references and dose; stable tie-break by id. */
export function chooseQuality(ctx: QualityContext): { id: string; key: string; reasons: ReasonCode[] } | null {
  const reasons: ReasonCode[] = [];
  if (ctx.level !== "E" && ctx.level !== "X") return null;
  if (ctx.phase === "race") return null;
  const toleratedCount = ctx.tolerated.length;
  const eligible = (id: string) => {
    const t = template(id);
    if (!baseAllows(t, ctx.level) || !t.goals.includes(ctx.goal)) return null;
    if (t.requiresToleratedQuality && toleratedCount < H.progressAfterToleratedOccurrences.value) return null;
    if (ctx.raceSpecific && ctx.phase === "specific" && !specificShareOk(id, ctx.raceSpecific.weeklyMinutes)) return null;
    if (t.requiresRaceReference && !(ctx.raceSpecific ? ctx.pace.racePaceBand : ctx.pace.raceReference)) { reasons.push("PACE_REFERENCE_MISSING"); return null; }
    // R2/R8: the largest variant already tolerated stays (its executions count for the dose cap), else the start example.
    const own = (ctx.sustained ?? []).filter((q) => q.templateId === id), reached = Math.max(0, ...own.map((q) => q.workSeconds));
    const kept = reached > workSeconds(t.variants[t.startIndex].segments) ? t.variants.filter((item) => workSeconds(item.segments) <= reached
      && qualityDoseAllowed(t, item.segments, ctx.level, ctx.sustained!.length, ctx.fatigueCaution)).sort((a, b) => workSeconds(a.segments) - workSeconds(b.segments)).pop() : undefined;
    if (kept && workSeconds(kept.segments) > workSeconds(t.variants[t.startIndex].segments)) return { id, key: kept.key };
    const v = t.variants[t.startIndex];
    if (qualityDoseAllowed(t, v.segments, ctx.level, toleratedCount, ctx.fatigueCaution)) return { id, key: v.key };
    // A smaller variant of the same template when the start example exceeds the intro cap.
    const smaller = t.variants.slice(0, t.startIndex).reverse().find((item) => qualityDoseAllowed(t, item.segments, ctx.level, toleratedCount, ctx.fatigueCaution));
    return smaller ? { id, key: smaller.key } : null;
  };
  if (ctx.phase === "taper") {
    // Taper: only familiar stimuli in their smallest variant; never a new template (S4 §6.2/6.3).
    for (const id of ["W11", "W13", "W12", "W15", "W16", "W22", "W18", "W19"]) {
      if (!ctx.familiar.has(id) || ctx.exclude?.includes(id)) continue;
      const t = template(id);
      if (!baseAllows(t, ctx.level)) continue;
      return { id, key: t.variants[0].key, reasons: ["TAPER_PROTECT"] };
    }
    return null;
  }
  const base = ctx.raceSpecific && ctx.phase === "specific" ? P4_SPECIFIC_ORDER[capLevel(ctx.level) === "X" ? "X" : "E"][ctx.goal] : QUALITY_ORDER[ctx.phase][ctx.goal];
  const order = base.filter((id) => !ctx.exclude?.includes(id));
  const options = order.map(eligible).filter((item): item is { id: string; key: string } => item !== null);
  if (!options.length) return null;
  // Package 4: every regular week of the specific phase keeps the goal-specific session while it is allowed.
  if (ctx.raceSpecific && ctx.phase === "specific" && P4_RACE_TEMPLATES.includes(options[0].id)) return { ...options[0], reasons: ["QUALITY_INTRO_ELIGIBLE"] };
  // Repetition helps to master a stimulus: the first option for two weeks, then alternate with the second.
  const pick = options.length > 1 && Math.floor(ctx.weekInPhase / 2) % 2 === 1 ? options[1] : options[0];
  return { ...pick, reasons: [...new Set([...reasons, toleratedCount >= H.progressAfterToleratedOccurrences.value ? "QUALITY_PROGRESSION_CANDIDATE" as const : "QUALITY_INTRO_ELIGIBLE" as const])].filter((r) => r !== "QUALITY_PROGRESSION_CANDIDATE") };
}

/** Package 3: long-run units – whole minutes on every level when `fine` (load model stage 2, E3), else the regular grid. */
export function p3LongList(level: "I" | "E" | "X", fine: boolean): Array<{ id: string; key: string; seconds: number; version?: string }> {
  return fine ? longVariantsFine(level) : longVariants(level);
}
/** The basis with the sustained long run (not stored); `d30Minutes`/`l30Km` are the proven maximum. */
type PlannerBasis = BasisSummary & { repeatedLongMinutes?: number };
/** Regular long-run load the dose starts from: the repeated duration, never above the reference. Without a repeated value
 *  (fewer than two running days, or only self-report) there is none: the plan starts like one without a known long run
 *  (walk-run introduction, no long run); the reference only stays a cap. */
const sustainedLong = (basis: PlannerBasis): number | undefined =>
  basis.d30Minutes === undefined || basis.repeatedLongMinutes === undefined ? undefined : Math.min(basis.d30Minutes, basis.repeatedLongMinutes);
function chooseLong(goal: GoalKey, level: BaseLevel, basis: PlannerBasis, pace: PaceBasis, factor = 1, p2?: { minutes?: number; fine?: boolean }, p3?: { minutes: number; cap: number; fine?: boolean }): { id: string; key: string; seconds: number; reasons: ReasonCode[]; version?: string } | null {
  if (level === "U") return null;
  const caps = longRunCaps(goal, level, basis, pace.easyBand);
  if (caps.minutesCap === undefined || basis.d30Minutes === undefined) return null;
  // Flat at the sustained (repeated) duration, not at a single maximum (no planned progression); taper/deload factor below 1. Package 2B: a confirmed
  // beginner long-run dose replaces the tolerated duration, never above the caps. Package 3: the confirmed regular long
  // run, never above the Package 3 long-run cap (computed by package3.ts) and the absolute caps.
  const absByKm = pace.easyBand ? caps.absoluteKm * pace.easyBand.min / 60 : Infinity;
  const regular = p3?.minutes ?? p2?.minutes ?? sustainedLong(basis);
  if (regular === undefined) return null;
  const target = p3 ? Math.min(p3.cap, caps.absoluteMinutes, absByKm, regular) * factor : Math.min(caps.minutesCap, regular) * factor;
  const list = p3 ? p3LongList(capLevel(level), Boolean(p3.fine)) : p2?.fine ? longVariantsP2() : longVariants(capLevel(level));
  const options = list.filter((item) => item.seconds <= target * 60 + 1e-6);
  if (!options.length) return null;
  const best = options[options.length - 1];
  const reasons: ReasonCode[] = [];
  if (caps.minutesCap < basis.d30Minutes || best.seconds < basis.d30Minutes * 60 - 5 * 60) reasons.push("LONG_RUN_CAP");
  return { ...best, reasons };
}

function easyChoice(level: BaseLevel, minutes: number, recovery: boolean): { id: string; key: string } | null {
  if (level === "U") return null;
  if (recovery && (level === "E" || level === "X")) {
    const options = template("W06").variants.filter((v) => totalSeconds(v.segments) <= minutes * 60 + 1e-6);
    return { id: "W06", key: (options[options.length - 1] ?? template("W06").variants[0]).key };
  }
  const ids = level === "E" || level === "X" ? ["W04", "W05"] : ["W04"];
  const options = ids.flatMap((id) => template(id).variants.map((v) => ({ id, key: v.key, s: totalSeconds(v.segments) })))
    .filter((item) => item.s <= minutes * 60 + 1e-6).sort((a, b) => a.s - b.s);
  return options.length ? options[options.length - 1] : { id: "W04", key: template("W04").variants[0].key };
}
/** Introductory sessions: walk-run without continuous tolerance, else short easy runs (S4 §4.1). */
function introChoice(basis: PlannerBasis): { id: string; key: string } {
  const d30 = sustainedLong(basis) ?? 0;
  if (d30 * H.personalDurationFactor.value >= 25) return { id: "W04", key: "25" };
  if (d30 * H.personalDurationFactor.value >= 20) return { id: "W04", key: "20" };
  if (d30 >= 15) return { id: "W03", key: "5x1.5/1.5" };
  return { id: "W02", key: "5x1/2" };
}

const familyKind = (t: Template): PlannedWorkout["kind"] =>
  t.family === "race" ? "race" : t.family === "longEasy" ? "long" : t.qualityType ? "quality" : "easy";
/** English structure line; repetition blocks are shown as n × work / recovery (the UI localises from segments). */
export function describe(segments: ReturnType<typeof variantOf>["segments"]): string {
  const out: string[] = [];
  let i = 0;
  while (i < segments.length) {
    const s = segments[i];
    if (s.part === "work" && s.rep === 1) {
      let j = i, n = 0;
      let rec: typeof s | undefined;
      while (j < segments.length && segments[j].part === "work" && segments[j].seconds === s.seconds && segments[j].zone === s.zone) {
        n += 1; j += 1;
        const next = segments[j];
        if (next && (next.part === "recover" || next.part === "walk")) {
          const more = segments[j + 1]?.part === "work" && segments[j + 1].seconds === s.seconds;
          if (more || (next.part === "walk" && rec && next.seconds === rec.seconds)) { rec = rec ?? next; j += 1; }
          else if (!rec && next.part === "walk" && segments[j + 1]?.part === "walk") { rec = next; j += 1; }
        }
      }
      out.push((n > 1 ? n + " × " : "") + fmt(s.seconds) + " " + (s.zone === "easy" ? "jog" : s.zone) + " RPE " + s.rpe[0] + "–" + s.rpe[1] +
        (rec ? " / " + fmt(rec.seconds) + " " + (rec.part === "walk" ? "walk" : "easy") : ""));
      i = j;
      continue;
    }
    out.push(fmt(s.seconds) + " " + (s.part === "walk" ? "walk" : s.part === "event" ? "race" : s.zone === "easy" ? "easy" : s.zone));
    i += 1;
  }
  return out.join(" · ");
}
const fmt = (seconds: number) => seconds % 60 === 0 ? seconds / 60 + " min" : seconds >= 60 ? Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0") + " min" : seconds + " s";

export function buildWorkout(args: { id: string; date: string; week: number; templateId: string; variant: string; status: "active" | "provisional" | "reviewRequired"; reasons: ReasonCode[]; pace: WorkoutPace; profile: PekiProfile; templateVersion?: string; table?: PaceTable & { rough: boolean } }): PlannedWorkout {
  const t = template(args.templateId);
  const templateVersion = args.templateVersion ?? SCIENTIFIC_TEMPLATES_VERSION;
  const v = variantOf(args.templateId, args.variant, templateVersion);
  const seconds = totalSeconds(v.segments);
  const kind = familyKind(t);
  const rpe = sessionRpe(v.segments);
  const easyLike = kind === "easy" || kind === "long";
  // Package 4: the confirmed range of the unit (undefined without a Package 4 state or after its validity).
  const trained = bandFor(args.pace.training, t.id, args.date);
  const easyPace = args.pace.easyBand && trained ? trained : args.pace.easyBand;
  // Development plan: every segment is estimated with its own pace, so all units have a distance next to their time.
  const estimate = args.table && kind !== "race" ? estimateSegments(args.table, t.id, v.segments) : undefined;
  const main = v.segments.find((x) => x.part === "work" && t.family !== "walkRun") ?? v.segments.find((x) => x.part === "easy") ?? v.segments[0];
  const target = args.table && !args.table.rough && kind !== "race" && t.family !== "walkRun" ? segmentPace(args.table, t.id, main) : undefined;
  const band = estimate ? { min: estimate.kmMin, max: estimate.kmMax } : easyLike && easyPace && t.family !== "walkRun" && seconds > 0
    ? { min: Math.round(seconds / easyPace.max * 10) / 10, max: Math.round(seconds / easyPace.min * 10) / 10 } : undefined;
  const racePaceBand = t.qualityType === "racePace" && args.pace.racePaceBand && args.pace.training === undefined ? { ...args.pace.racePaceBand, source: "race_reference" as const, zone: "racePace" } : undefined;
  const paceBand = args.table ? target ? { min: Math.round(target.min), max: Math.round(target.max), source: "development" as const, zone: main.part === "work" ? main.zone : "easy" } : undefined : trained ?? racePaceBand ?? (easyLike && args.pace.easyBand && t.family !== "walkRun" ? { ...args.pace.easyBand, source: "observed_easy" as const, zone: "easy" } : undefined);
  return {
    id: args.id, date: args.date, week: args.week, kind, title: t.name.en,
    distanceKm: kind === "race" ? args.profile.distanceKm : estimate ? estimate.km : band ? Math.round((band.min + band.max) / 2 * 10) / 10 : 0,
    durationMinutes: kind === "race" ? undefined : Math.round(seconds / 60 * 100) / 100,
    structure: describe(v.segments), effort: rpe[1] ? "CP-RPE " + rpe[0] + "–" + rpe[1] : "Rest",
    purpose: t.purpose.en, status: "planned",
    scientific: {
      templateId: t.id, templateVersion, variant: v.key, durationSeconds: seconds, segments: v.segments,
      qualityWorkSeconds: workSeconds(v.segments), load: t.load === "none" ? "low" : t.load === "unknown" ? "demanding" : t.load,
      status: args.status, reasonCodes: [...new Set(args.reasons)], distanceBandKm: band,
      rpe: { min: rpe[0], max: rpe[1], scale: CP_RPE_SCALE }, paceBand,
    },
  };
}

const LEGACY_PHASE: Record<SciPhase, TrainingPhase> = { base: "base", build: "build", specific: "specific", taper: "taper", race: "race" };

/** Main entry: plan candidate, needsInput, blocked or policyUnapproved (S6 §3). */
export function generateScientificPlan(input: PlannerInput): ScientificResult {
  const policy = scientificPolicyStatus(input.context);
  if (!policy.active) return { status: "policyUnapproved", reasons: ["POLICY_NOT_APPROVED"] };
  const { profile, activities, now } = input;
  const today = pekiLocalDay(now);
  const goal = goalKey(profile.distanceKm);
  const missing: string[] = [];
  if (!today) missing.push("now");
  if (!goal) missing.push("distanceKm");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(profile.eventDate ?? "") || (today && profile.eventDate <= today)) missing.push("eventDate");
  if (!Array.isArray(profile.trainingDays) || profile.trainingDays.length === 0) missing.push("trainingDays");
  if (missing.length) return { status: "needsInput", reasons: ["BASELINE_REQUIRED"], missing };
  const safety = evaluateSafety(profile, activities, today!, now);
  if (safety.state === "stopEmergency" || safety.state === "stopMedical" || safety.state === "hold") {
    return { status: "blocked", reasons: safety.reasons, safety: safety.state };
  }
  const tolerated = input.tolerated ?? [];
  const basis: PlannerBasis = assessBasis({ profile, activities, today: today!, now, tolerated, initialPlan: Boolean(input.development) || input.createdAt === undefined && input.firstDay === undefined });
  if (input.basisOverride) Object.assign(basis, input.basisOverride);
  if (input.package2?.regularLongMinutes !== undefined)
    basis.repeatedLongMinutes = Math.max(basis.repeatedLongMinutes ?? 0, input.package2.regularLongMinutes);
  const assessed = assessPace(profile, basis, today!);
  const p4 = input.package4 ? carryState(input.package4, basis.level, assessed.easyBand) : undefined;
  const pace = withPacing(assessed, p4, profile.distanceKm, today!);
  basis.axes.pace = paceAxis(pace, basis);
  const dev = input.development ? { ...input.development, ...assessAbility({ profile, history: input.development.history, basis, today: today!, performances: input.development.performances, category: input.development.category, previous: input.development.pacing, feedback: input.development.feedback, plans: input.plans }) } : undefined;
  let level = basis.level;
  const planReasons: ReasonCode[] = [...safety.reasons, ...basis.reasons, ...pace.reasons];
  if (dev && level === "U") level = "I";
  else if (level === "U") {
    // S4 §3.4: a short walk-run start only with a confirmed normal state; otherwise ask instead of dosing.
    if (safety.state === "normal") { level = "I"; planReasons.push("BASELINE_REQUIRED"); }
    else return { status: "needsInput", reasons: [...new Set([...planReasons, "BASELINE_REQUIRED" as const])], missing: ["runningBase", "readiness"] };
  }
  if (level === "R") planReasons.push("INTERRUPTION_REVIEW");
  const firstDay = input.firstDay ?? pekiAddDays(today!, 1);
  const horizonEnd = pekiAddDays(today!, H.reviewHorizonDays.value);
  // Stage 4: the week path decides the caps and with them whether build and specific phases fit the runner.
  const devTaperFrom = pekiAddDays(profile.eventDate, -H.taper.value[goal!].days), planStart = dev?.planStart ?? pekiMondayOf(firstDay);
  const frozen = safety.state === "reduced";
  const anchor = dev ? { ...(dev.anchor ?? firstAnchor(dev.ability, today!, dev.growth.firstLong, dev.growth.basis)), ...(frozen ? { frozen } : {}) } : undefined;
  const devPathOf = (from: Anchor, proven: { week: number; long: number }): DevWeek[] => dev ? developmentPath({ goal: goal!, category: dev.ability.category, days: new Set(profile.trainingDays).size, start: firstDay, planStart, raceDay: profile.eventDate, taperFrom: devTaperFrom, anchor: from,
    proven, ...(dev.growth.heldLong === undefined ? {} : { heldLong: dev.growth.heldLong }), pacing: dev.pacing, taperFactor: (n) => taperDayFactor(goal!, n) }) : [];
  const path = dev ? devPathOf(anchor!, dev.ability.proven!) : [];
  // Explanation: does the plan rise because more was run than planned? Only a difference a runner can see in the plan counts.
  const extra: string[] = [];
  if (dev?.asPlanned && dev.decision) {
    const plain = devPathOf({ ...anchor!, limit: dev.asPlanned.limit }, dev.asPlanned.proven), loads = path.map((w, i) => [w, plain[i]] as const).filter(([w]) => w.kind === "load");
    if (!dev.decision.reasons.includes("MORE_THAN_PLANNED") && loads.some(([a, b]) => a.minutes >= b.minutes + 5)) extra.push("REPEATED_EXTRA_WEEK");
    if (loads.some(([a, b]) => a.long > b.long)) extra.push("EXTRA_LONG_RUN");
  }
  const devTable = dev ? { zones: dev.pacing.zones, race: dev.pacing.race.band, rough: dev.pacing.confidence === "rough" } : undefined;
  const { phases, gap } = phaseCalendar(goal!, dev ? path.some((w) => w.cap !== "I") ? "E" : "I" : level, dev ? planStart > firstDay ? firstDay : planStart : firstDay, profile.eventDate);
  if (gap) planReasons.push("RACE_PREPARATION_GAP");
  const cap = capLevel(level);
  const lvlForTemplates: BaseLevel = level === "R" ? "I" : level;
  const weeklyBase = basis.weeklyMinutes ?? (cap === "I" ? 75 : undefined);
  // Package 2B options (undefined for every regular caller).
  const p2Fine = Boolean(input.package2?.fineLongRunGrid) && cap === "I";
  const p2Long = input.package2 ? { minutes: input.package2.beginnerDose?.longMinutes, fine: p2Fine } : undefined;
  const p2Exclude = input.package2?.buildUp ? [...RACE_SPECIFIC] : undefined;
  const p3 = input.package3;
  if (p2Exclude) planReasons.push("BUILD_UP_NO_RACE_SPECIFIC");
  const trimList = (protectedWeek: boolean): Array<{ id: string; key: string; seconds: number; version?: string }> => protectedWeek ? longVariants(cap) : p2Fine ? longVariantsP2() : p3?.fineLong ? longVariantsFine(cap) : longVariants(cap);
  const workouts: PlannedWorkout[] = [];
  const plannedHard = new Set<string>(input.priorHardDays ?? []);
  const familiar = new Set<string>();
  let lastQuality: string | undefined = input.priorQualityDay;
  const idPrefix = input.idPrefix ?? "sci";
  const firstMonday = pekiMondayOf(firstDay);
  // B-5 (calendar-week budget, B-3): running time already completed in the current calendar week before the plan starts
  // counts against the budget of that week; the remaining plan days never receive a full weekly budget on top of it.
  const currentMonday = pekiMondayOf(today!);
  const doneRuns = calendarWeekRuns(activities, today!, now);
  const doneThisWeek = doneRuns.reduce((sum, run) => sum + run.minutes, 0);
  const raceMonday = pekiMondayOf(profile.eventDate);
  // B-5: minutes planned on taper days so far (date-exact taper budget of the phase from the current week on).
  let taperPlanned = 0;
  const weeks: TrainingWeek[] = [];
  let loadingWeeks = 0;
  const phaseWeekCounter = new Map<SciPhase, number>();
  const ladder: Partial<Record<QualityFamily, number>> = { ...(dev?.ladder ?? {}) };
  let bestWork = dev?.bestWork ?? DEVELOPMENT_DRAFT.quality.startWork;
  const devPhase = (monday: string): SciPhase => phaseOn(phases, pekiAddDays(monday, 3));
  for (let monday = firstMonday, number = 1; monday <= raceMonday; monday = pekiAddDays(monday, 7), number += 1) {
    const sunday = pekiAddDays(monday, 6);
    const days = Array.from({ length: 7 }, (_, i) => pekiAddDays(monday, i)).filter((d) => d >= firstDay && d <= profile.eventDate);
    const weekPhase = days.includes(profile.eventDate) ? "race" : phaseOn(phases, days[0] ?? monday);
    const inPhase = phaseWeekCounter.get(weekPhase) ?? 0; phaseWeekCounter.set(weekPhase, inPhase + 1);
    const weekReasons: ReasonCode[] = [];
    const taperWeek = days.some((d) => phaseOn(phases, d) === "taper") || weekPhase === "race";
    const loading = !taperWeek && (weekPhase === "base" || weekPhase === "build" || weekPhase === "specific");
    if (loading) loadingWeeks += 1;
    const deload = input.package2?.deloadMondays ? loading && input.package2.deloadMondays.includes(monday)
      : loading && loadingWeeks > 1 && loadingWeeks % H.deloadEveryLoadingWeeks.value === 0;
    if (deload) weekReasons.push("DELOAD_WEEK");
    // Taper reduction relative to the representative basis (S4 §6.3); marathon: first vs last taper week.
    // F6 (variant C): in weeks with a taper day each calendar day before the race gets its own factor f(k); the week
    // budget is the sum of the prorated day budgets (no full weekly budget on a shortened race week). Deload counting is
    // unchanged (F-5): such weeks are still taper weeks for the loading/deload sequence.
    let factor = deload ? 1 - H.deloadReduction.value : 1;
    const dayFactor = (d: string) => taperDayFactor(goal!, dayDiff(d, profile.eventDate));
    const beforeRace = days.filter((d) => d < profile.eventDate);
    const taperFrom = pekiAddDays(profile.eventDate, -H.taper.value[goal!].days);
    // 2.0.0 week factor, kept only to bound the number of sessions in taper/transition weeks (K-Z: never more units).
    let legacyFactor = factor;
    if (taperWeek) {
      const reductions = H.taper.value[goal!].reductions;
      const lastWeek = weekPhase === "race" || pekiAddDays(monday, 7) > profile.eventDate;
      legacyFactor = 1 - (lastWeek ? reductions[reductions.length - 1] : reductions[0]);
      // Long-run choice before placement: the highest factor of the possible run days; re-chosen for its day below.
      factor = Math.max(0, ...days.filter((d) => d !== profile.eventDate && profile.trainingDays.includes(weekday(d))).map(dayFactor));
      weekReasons.push("TAPER_PROTECT");
    }
    const proratedBudget = (list: string[]) => weeklyBase === undefined ? undefined : list.reduce((sum, d) => sum + weeklyBase / 7 * dayFactor(d), 0);
    // Running Only (E-K1, cp-ro-1): every available running day except the race day is a run day. Other sports and the
    // historical profile fields footballDays/footballMatchDays/otherSportDays are no planning factor. The reason code
    // CONGESTED_CALENDAR is no longer produced; it stays in the catalogue so historical plans remain valid.
    const runDays = days.filter((d) => d !== profile.eventDate && profile.trainingDays.includes(weekday(d)));
    const weekWorkouts: PlannedWorkout[] = [];
    const statusOf = (d: string): "active" | "provisional" => d <= horizonEnd ? "active" : "provisional";
    const demandingAllowedOn = (d: string) => d > horizonEnd ? safety.state === "normal" || safety.state === "unknown" || safety.state === "reduced" : allowsDemanding(safety.state) || Boolean(dev && safety.state === "unknown"); // Stage 4: a missing optional check-in is neutral.
    const make = (d: string, id: string, key: string, reasons: ReasonCode[], templateVersion?: string) =>
      buildWorkout({ id: idPrefix + "-" + d + "-" + id.toLowerCase(), date: d, week: number, templateId: id, variant: key,
        status: statusOf(d), reasons: [...reasons, ...(statusOf(d) === "provisional" ? ["PROVISIONAL" as const] : [])], pace, profile, ...(templateVersion ? { templateVersion } : {}), ...(devTable ? { table: devTable } : {}) });
    const pushWeek = (isDeload: boolean) => {
      weekWorkouts.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
      const training = weekWorkouts.filter((w) => w.kind !== "race");
      const minutes = training.reduce((sum, w) => sum + w.scientific!.durationSeconds / 60, 0);
      const longMinutes = training.filter((w) => w.kind === "long").reduce((sum, w) => sum + w.scientific!.durationSeconds / 60, 0);
      const longShare = minutes > 0 && longMinutes > 0 ? longMinutes / minutes : undefined;
      if (longShare !== undefined && longShare > H.longRunShareReview.value) weekReasons.push("LONG_SHARE_REVIEW");
      const allBands = training.every((w) => w.scientific!.distanceBandKm);
      workouts.push(...weekWorkouts);
      weeks.push({
        number, startsOn: monday, endsOn: sunday, planStartsOn: days[0], planEndsOn: days[days.length - 1],
        phase: LEGACY_PHASE[weekPhase], plannedKm: allBands ? Math.round(training.reduce((sum, w) => sum + w.distanceKm, 0) * 10) / 10 : 0,
        objective: weekPhase, workouts: weekWorkouts,
        scientific: { plannedMinutes: Math.round(minutes * 100) / 100, qualityMinutes: Math.round(training.reduce((s, w) => s + w.scientific!.qualityWorkSeconds, 0) / 60 * 100) / 100,
          longShare: longShare === undefined ? undefined : Math.round(longShare * 1000) / 1000, deload: isDeload, provisional: (days[0] ?? monday) > horizonEnd, reasonCodes: [...new Set(weekReasons)] },
      });
    };
    // Race (W24) is a separate event load; it sits outside the training caps but inside the safety gates.
    if (days.includes(profile.eventDate)) { const race = make(profile.eventDate, "W24", "race", gap ? ["RACE_PREPARATION_GAP"] : []); weekWorkouts.push(race); plannedHard.add(profile.eventDate); }
    const hardOk = (d: string) => demandingAllowedOn(d) && hardDayConflict(profile, d, plannedHard) === null && d < pekiAddDays(profile.eventDate, -1);
    if (dev) {
      // Stage 4: the week comes from the development path (developmentPlan.ts); the rules below stay for every other plan.
      const own = path.find((w) => w.monday === monday)!, loads = path.filter((w) => w.kind === "load"), at = loads.indexOf(own), same = loads.filter((w) => devPhase(w.monday) === devPhase(monday));
      const current = monday === currentMonday, back = dev.anchor?.rebuild ?? anchor!.rebuild, done = current ? calendarWeekRuns(activities, today!, now) : [], keep = current ? dev.keep : undefined;
      weekReasons.splice(0, weekReasons.length, ...(own.kind === "deload" ? ["DELOAD_WEEK" as const] : own.kind === "taper" ? ["TAPER_PROTECT" as const] : []));
      const over = Array.from({ length: 7 }, (_, i) => pekiAddDays(monday, i)).filter((d) => d < firstDay && profile.trainingDays.includes(weekday(d))).length, runsDone = done.length + (keep?.runs ?? 0);
      const result = developmentWeek({
        week: own, goal: goal!, category: dev.ability.category, pacing: dev.pacing, phase: devPhase(monday), days: runDays, longRunDay: profile.longRunDay,
        back: same.length - 1 - same.indexOf(own), loads: anchor!.loads + Math.max(0, at), ladder, bestWork,
        established: dev.ability.category === "X" || (dev.ability.category === "E" && (dev.ability.endurance.weeks >= 8 || (dev.ability.speed.performances > 0 && dev.ability.experience.self !== "beginner"))),
        noQuality: Boolean(back && monday < pekiAddDays(pekiMondayOf(back.since), 7 * (back.healthy ? DEVELOPMENT_DRAFT.rebuild.noQualityWeeks.healthy : DEVELOPMENT_DRAFT.rebuild.noQualityWeeks.careful))),
        ...(frozen ? { reducedUntil: horizonEnd } : {}), ...(lastQuality ? { lastQuality } : {}), hardOk: hardOk, raceDay: profile.eventDate,
        done: { minutes: done.reduce((s, r) => s + r.minutes, 0) + (keep?.minutes ?? 0), runs: runsDone, long: Boolean(keep?.long) || done.some((r) => own.long > 0 && r.minutes >= own.long * 0.9) }, passed: Math.max(0, over - runsDone),
      });
      for (const u of result.units) {
        const w = make(u.date, u.id, u.key, u.reasons, u.version);
        weekWorkouts.push(w);
        if (w.scientific!.load === "demanding" || w.scientific!.load === "high") plannedHard.add(u.date);
      }
      if (result.quality) lastQuality = result.quality;
      bestWork = Math.max(bestWork, result.work ?? 0);
      pushWeek(own.kind === "deload");
      // Without proof of the recent load a planned session is no step on the quality ladder either.
      if (anchor!.upTo) { bestWork = dev.bestWork ?? DEVELOPMENT_DRAFT.quality.startWork; for (const f of Object.keys(ladder) as QualityFamily[]) delete ladder[f]; Object.assign(ladder, dev.ladder); }
      continue;
    }
    const maxRuns = MAX_RUNS[cap];
    let used = new Set<string>();
    // 1) Long run and quality candidates for this week.
    // Package 3: the confirmed regular dose applies to loading weeks and is the reference of deload weeks; taper and race
    // weeks keep their own rules.
    const p3Week = p3 && !taperWeek ? p3 : undefined;
    const p3Long = p3Week && p3Week.long !== null ? { minutes: p3Week.long, cap: p3Week.longCap, fine: p3Week.fineLong && !deload } : undefined;
    // Level-I deload (defect fix, Package 3 §7): the week is first built like a regular loading week and then reduced
    // below it (step 4b), so library steps can never make a deload week longer than the regular week.
    const iDeload = cap === "I" && deload;
    let long = cap === "I" || (p3Week && p3Week.long === null) ? null : chooseLong(goal!, lvlForTemplates, basis, pace, taperWeek || deload ? factor : 1, undefined, p3Long);
    // Introductory/restart profiles: a short W07 only when time AND distance caps allow it (no fixed 35 min, TR-11).
    // Package 2B: the confirmed beginner dose never applies in taper or race weeks; a deload week is reduced from it below.
    const p2Week = taperWeek ? undefined : p2Long;
    if (cap === "I" && weekPhase !== "race") long = p3Week && p3Week.long === null ? null : chooseLong(goal!, "I", basis, pace, taperWeek ? factor : 1, p3Long ? undefined : p2Week, p3Long);
    if (weekPhase === "race") long = null;
    // Package 4: confirmed race-specific quality belongs to regular weeks; never as the main load of a shortened week.
    const p4Exclude = p4?.raceSpecific && weekPhase === "specific" && (deload || taperWeek) ? P4_RACE_TEMPLATES : undefined;
    let quality = chooseQuality({ goal: goal!, level: lvlForTemplates, phase: weekPhase, tolerated, pace, weekInPhase: inPhase, familiar, fatigueCaution: safety.fatigueCaution, ...(input.sustainedQuality && !deload ? { sustained: input.sustainedQuality } : {}), ...(p2Exclude || p4Exclude ? { exclude: [...(p2Exclude ?? []), ...(p4Exclude ?? [])] } : {}), ...(p4?.raceSpecific && !deload && !taperWeek ? { raceSpecific: { weeklyMinutes: weeklyBase } } : {}) });
    if (quality && (weekPhase === "race" || input.stage3?.noQuality || (input.stage3?.runsFirst && !taperWeek))) quality = null;
    const preferLong = goal === "m" || (goal === "hm" && number % 2 === 0);
    // W21-X: replaces the long run and the separate quality in this week, never both (S4 §4.4).
    if (quality?.id === "W21" && level === "X" && long && tolerated.length >= H.progressAfterToleratedOccurrences.value) {
      const xSeconds = totalSeconds(variantOf("W21", "X-2x10-in-long").segments);
      const caps = longRunCaps(goal!, level, basis, pace.easyBand);
      if (caps.minutesCap !== undefined && xSeconds <= caps.minutesCap * 60 && xSeconds <= (sustainedLong(basis) ?? 0) * 60 * H.personalDurationFactor.value) {
        long = { id: "W21", key: "X-2x10-in-long", seconds: xSeconds, reasons: [] }; quality = null;
      }
    }
    // 2) Place demanding sessions on conflict-free days (same/adjacent day rule incl. week boundary).
    const longDayPref = (d: string) => (profile.longRunDay !== undefined && weekday(d) === profile.longRunDay ? -10 : 0) - (weekday(d) === 0 || weekday(d) === 6 ? 1 : 0);
    const placeLong = () => {
      if (!long) return null;
      const options = runDays.filter((d) => hardOk(d) && !used.has(d)).sort((a, b) => longDayPref(a) - longDayPref(b) || b.localeCompare(a));
      return options[0] ?? null;
    };
    const placeQuality = (longDay: string | null) => {
      if (!quality) return null;
      // Fatigue caution (tired check-in): no new intensity inside the review horizon (TR-03, A-T18).
      const options = runDays.filter((d) => hardOk(d) && !used.has(d) && d !== longDay && !(safety.fatigueCaution && d <= horizonEnd) &&
        (!longDay || Math.abs(dayDiff(d, longDay)) > 1) && (!lastQuality || dayDiff(lastQuality, d) >= 7))
        .sort((a, b) => (longDay ? Math.abs(dayDiff(b, longDay)) - Math.abs(dayDiff(a, longDay)) : 0) || a.localeCompare(b));
      return options[0] ?? null;
    };
    const order: Array<"long" | "quality"> = preferLong ? ["long", "quality"] : ["quality", "long"];
    let longDay: string | null = null, qualityDay: string | null = null;
    for (const item of order) {
      if (item === "long") {
        longDay = placeLong();
        if (longDay) { plannedHard.add(longDay); used.add(longDay); }
      } else {
        qualityDay = placeQuality(longDay);
        if (qualityDay) { plannedHard.add(qualityDay); used.add(qualityDay); }
      }
    }
    // F6 / F-7: the long run follows f(k) of its own day (caps unchanged, rounded down); W21 is excluded.
    if (taperWeek && long && longDay && long.id !== "W21") {
      const own = chooseLong(goal!, cap === "I" ? "I" : lvlForTemplates, basis, pace, dayFactor(longDay), cap === "I" ? p2Week : undefined);
      if (own) long = own;
      else { plannedHard.delete(longDay); used.delete(longDay); long = null; longDay = null; }
    }
    // Load model stage 2 (R8): a long run on a taper day that no library long run fits (F6 day budget) is left out here,
    // before the easy runs are planned. It used to hold the budget of the whole week and was removed afterwards, so the
    // last week before the taper kept a single session.
    if (taperWeek && weekPhase !== "race" && weeklyBase !== undefined && long && longDay && long.id !== "W21" && longDay >= taperFrom
      && trimList(true)[0].seconds / 60 > proratedBudget(beforeRace.filter((d) => d >= taperFrom))! + 1e-6) {
      plannedHard.delete(longDay); long = null; longDay = null;
    }
    // F6 / F-8: a quality session placed on a taper day of a transition week is a taper session (date, not week start):
    // only a familiar stimulus in its smallest variant (TAPER_PROTECT); none → no quality that day (a reduction).
    let taperQualityDropped = false;
    const weekQuality = qualityDay ? quality : null; // as chosen by the week phase (2.0.0), for the K-Z bound below
    if (taperWeek && quality && qualityDay && weekPhase !== "taper" && phaseOn(phases, qualityDay) === "taper") {
      const own = chooseQuality({ goal: goal!, level: lvlForTemplates, phase: "taper", tolerated, pace, weekInPhase: inPhase, familiar, fatigueCaution: safety.fatigueCaution, ...(p2Exclude ? { exclude: p2Exclude } : {}) });
      if (own) quality = own;
      else { plannedHard.delete(qualityDay); used.delete(qualityDay); quality = null; qualityDay = null; taperQualityDropped = true; }
    }
    // Package 3 (E/X): when the quality unit would leave fewer than the tolerated number of runs with easy units of ≥ 20
    // min, the quality unit is left out (frequency first, e.g. at the I → E transition: long run + two easy runs). The test
    // uses the regular dose, so a deload week follows its regular week (never a quality unit the regular week does not have).
    let p3QualityLeftOut = false;
    if (p3Week && cap !== "I" && quality && qualityDay) {
      // Deload week: the regular week's long run decides (the deload long run may be shorter or left out).
      const hasLong = deload ? p3Week.long !== null : Boolean(long && longDay);
      const longMin = deload ? p3Week.long ?? 0 : long && longDay ? long.seconds / 60 : 0;
      const qMin = totalSeconds(variantOf(quality.id, quality.key).segments) / 60;
      const free = runDays.filter((d) => !used.has(d)).length + (deload && !longDay && hasLong ? -1 : 0);
      const easyWithQ = Math.min(free, p3Week.runs - (hasLong ? 1 : 0) - 1);
      const easyNoQ = Math.min(free + 1, p3Week.runs - (hasLong ? 1 : 0));
      const fits = (n: number, budget: number) => n <= 0 || budget / n >= 20 - 1e-6;
      const runsWithQ = (hasLong ? 1 : 0) + 1 + (fits(easyWithQ, p3Week.weeklyMinutes - longMin - qMin) ? easyWithQ : Math.max(0, Math.floor((p3Week.weeklyMinutes - longMin - qMin) / 20)));
      if (runsWithQ < p3Week.runs && fits(easyNoQ, p3Week.weeklyMinutes - longMin) && (hasLong ? 1 : 0) + easyNoQ > runsWithQ) {
        plannedHard.delete(qualityDay); used.delete(qualityDay); quality = null; qualityDay = null; p3QualityLeftOut = true;
      }
    }
    if (long && !longDay) weekReasons.push("SAME_OR_ADJACENT_HARD_DAY");
    if (quality && !qualityDay) weekReasons.push("SAME_OR_ADJACENT_HARD_DAY");
    if (!quality && !taperQualityDropped && !p3QualityLeftOut && (lvlForTemplates === "E" || lvlForTemplates === "X") && weekPhase !== "race" && weekPhase !== "taper") weekReasons.push(tolerated.length ? "QUALITY_EVIDENCE_MISSING" : "NO_QUALITY_PHASE");
    const plannedMinutes = { value: 0 };
    if (longDay && long) {
      const w = make(longDay, long.id, long.key, [...long.reasons, ...(preferLong ? [] : ["CONGESTED_CALENDAR" as const]).filter(() => !qualityDay && Boolean(quality))], long.version);
      weekWorkouts.push(w); plannedMinutes.value += long.seconds / 60;
      if (long.id === "W21") lastQuality = longDay; // W21-X carries the week's quality inside the long run (7-day spacing)
    }
    // B-5 final budget check: restore the quality bookkeeping if the session is removed again below.
    const qualityBefore = { lastQuality, familiar: quality ? familiar.has(quality.id) : true };
    if (qualityDay && quality) {
      const w = make(qualityDay, quality.id, quality.key, quality.reasons);
      weekWorkouts.push(w); familiar.add(quality.id); lastQuality = qualityDay; plannedMinutes.value += (w.scientific!.durationSeconds) / 60;
    }
    // 3) Easy runs fill the remaining time budget; no forced frequency, no fictitious kilometres.
    const remainingDays = runDays.filter((d) => !used.has(d));
    // B-5: in the week that contains today, minutes already run this calendar week are deducted from its budget. In a
    // taper/transition week the budget of the calendar week is the prorated budget of all its days before the race
    // (also the days already past), so the completed minutes are counted against the date-exact taper budget too.
    const currentWeek = monday === currentMonday;
    const alreadyRun = currentWeek ? doneThisWeek : 0;
    const weekDaysBeforeRace = Array.from({ length: 7 }, (_, i) => pekiAddDays(monday, i)).filter((d) => d < profile.eventDate);
    const fullTaperBudget = (list: string[]) => proratedBudget(list)! - (currentWeek ? doneRuns.filter((r) => list.includes(r.day)).reduce((sum, r) => sum + r.minutes, 0) : 0);
    const regularWeek = p3Week ? p3Week.weeklyMinutes : weeklyBase;
    const target = taperWeek ? (weeklyBase === undefined ? undefined : Math.max(0, Math.min(proratedBudget(beforeRace)!, fullTaperBudget(weekDaysBeforeRace))))
      : regularWeek !== undefined ? Math.max(0, regularWeek * factor - alreadyRun) : undefined;
    let slots = Math.min(remainingDays.length, Math.max(0, Math.min(maxRuns, p3Week ? p3Week.runs : maxRuns) - weekWorkouts.filter((w) => w.kind !== "race").length));
    if (cap === "I") {
      // Introductory: up to three sessions on non-adjacent days where possible.
      const picks: string[] = [];
      for (const d of remainingDays) if (picks.length < slots && !picks.some((p) => Math.abs(dayDiff(p, d)) <= 1) && !(longDay && Math.abs(dayDiff(longDay, d)) <= 1)) picks.push(d);
      for (const d of remainingDays) if (picks.length < Math.min(slots, 2) && !picks.includes(d)) picks.push(d);
      const intro = introChoice(basis);
      // Package 2B: a confirmed beginner dose fixes the number and W04 dose of the easy sessions (largest first).
      const dose = taperWeek ? undefined : input.package2?.beginnerDose;
      // Package 3: the confirmed level-I dose (W04 minutes per easy session) replaces the Package 2 dose.
      const sessions = p3Week?.easy ? p3Week.easy.map((m) => String(Math.round(m))).sort((a, b) => Number(b) - Number(a))
        : dose ? [...dose.easy].sort((a, b) => Number(b) - Number(a)) : null;
      const chosen = sessions ? picks.sort().slice(0, sessions.length) : picks.sort();
      for (const [i, d] of chosen.entries()) {
        const pick = sessions ? { id: "W04", key: sessions[i] } : intro;
        const w = make(d, pick.id, pick.key, safety.state === "reduced" && d <= horizonEnd ? ["RECOVERY_REDUCE"] : []);
        weekWorkouts.push(w); plannedMinutes.value += w.scientific!.durationSeconds / 60; used.add(d);
      }
    } else if (target !== undefined) {
      let easyBudget = target - plannedMinutes.value;
      const minEasy = 20;
      while (slots > 0 && easyBudget / slots < minEasy) slots -= 1;
      if (taperWeek && weeklyBase !== undefined) {
        // K-Z: no more easy sessions than the 2.0.0 week budget (week factor, 2.0.0 long-run duration) would allow.
        const legacyLong = long && long.id !== "W21" && longDay ? chooseLong(goal!, lvlForTemplates, basis, pace, legacyFactor) : null;
        const qMinutes = (q: { id: string; key: string } | null) => q ? totalSeconds(variantOf(q.id, q.key).segments) / 60 : 0;
        const legacyPlanned = plannedMinutes.value - (legacyLong && long ? long.seconds / 60 - legacyLong.seconds / 60 : 0)
          - qMinutes(qualityDay ? quality : null) + qMinutes(weekQuality);
        const extra = taperQualityDropped ? 1 : 0;
        let legacySlots = Math.min(remainingDays.length - extra, Math.max(0, maxRuns - weekWorkouts.filter((w) => w.kind !== "race").length - extra));
        while (legacySlots > 0 && (weeklyBase * legacyFactor - legacyPlanned) / legacySlots < minEasy) legacySlots -= 1;
        slots = Math.min(slots, legacySlots);
      }
      const spread = (n: number) => {
        // Prefer days that are not directly next to each other; deterministic by date.
        const picks: string[] = [];
        for (const d of remainingDays) if (picks.length < n && !picks.some((p) => Math.abs(dayDiff(p, d)) <= 1)) picks.push(d);
        for (const d of remainingDays) if (picks.length < n && !picks.includes(d)) picks.push(d);
        return picks.sort();
      };
      // Load model stage 2 (R5): short recovery runs first, the other easy runs share what is left – so a confirmed week
      // reaches the plan instead of losing the minutes a recovery run cannot take.
      const isRecovery = (d: string) => followsHardDay(profile, d, plannedHard) || (nextToExternalHardLoad(profile, d) && d !== pekiAddDays(profile.eventDate, -1));
      // SW-S3-4: the only easy run of a week takes a day without a recovery run where there is one.
      const single = input.stage3?.fillSmallWeeks && slots === 1 ? remainingDays.filter((d) => !isRecovery(d))[0] : undefined;
      const picks = single ? [single] : p3Week ? [...spread(slots)].sort((a, b) => Number(isRecovery(b)) - Number(isRecovery(a)) || a.localeCompare(b)) : spread(slots);
      for (const d of picks) {
        // SW-S3-4: strides units last 24.8 min; the easy run that takes their place is the 25-min one, not the 20-min one.
        const per = easyBudget / Math.max(1, picks.length - picks.indexOf(d)) + (input.stage3?.fillSmallWeeks && p3Week && !taperWeek && !deload ? 0.25 : 0);
        const recovery = isRecovery(d);
        const choice = easyChoice(lvlForTemplates, Math.min(per, H.easyMinutesRange.value[cap][1]), recovery);
        if (!choice) continue;
        const reduced = safety.state === "reduced" && d <= horizonEnd;
        const pick = reduced ? { id: "W04", key: "20" } : choice;
        const w = make(d, pick.id, pick.key, reduced ? ["RECOVERY_REDUCE"] : recovery ? ["SAME_OR_ADJACENT_HARD_DAY"].filter(() => false) as ReasonCode[] : []);
        weekWorkouts.push(w); easyBudget -= w.scientific!.durationSeconds / 60; plannedMinutes.value += w.scientific!.durationSeconds / 60; used.add(d);
      }
    }
    /** B-5: removes a demanding unit `w` (a reduction; its quality bookkeeping is restored). Returns the minutes removed. */
    const dropUnit = (w: PlannedWorkout): number => {
      weekWorkouts.splice(weekWorkouts.indexOf(w), 1); plannedHard.delete(w.date);
      if (w.date === qualityDay) {
        lastQuality = qualityBefore.lastQuality;
        if (!qualityBefore.familiar && quality) familiar.delete(quality.id);
      }
      return w.scientific!.durationSeconds / 60;
    };
    /**
     * Load model stage 2 (O5): a demanding unit that does not fit the budget becomes the longest easy run that does (W04,
     * never longer than the unit) instead of leaving an empty week. A reduction like dropUnit. Returns the minutes removed.
     */
    const easeUnit = (w: PlannedWorkout, room: number): number => {
      const fit = template("W04").variants.filter((v) => totalSeconds(v.segments) / 60 <= Math.min(room, w.scientific!.durationSeconds / 60) + 1e-6).pop();
      const removed = dropUnit(w);
      // B-5: in a week that already holds completed minutes the unit is left out and never replaced.
      if (!fit || alreadyRun > 0) return removed;
      weekWorkouts.push(make(w.date, "W04", fit.key, []));
      return removed - totalSeconds(fit.segments) / 60;
    };
    // 4) Weekly envelope review (C04): +5 % is a review ratio, never a target; trim the week instead of exceeding it.
    const protectedCap = input.package2?.protectedWeekCaps?.[monday];
    if (weeklyBase !== undefined || p3Week) {
      // F-3: in taper/transition weeks the envelope applies to the prorated budget of the week.
      // B-5: final check of completed + planned minutes of the calendar week against the valid budget (taper: the
      // prorated budget of all days of the week before the race; otherwise the weekly basis).
      const capMinutes = taperWeek
        ? Math.min(proratedBudget(beforeRace)! * H.weeklyEnvelopeReviewRatio.value, proratedBudget(weekDaysBeforeRace)! * H.weeklyEnvelopeReviewRatio.value - alreadyRun)
        : p3Week ? p3Week.weekCeiling - alreadyRun
        : weeklyBase! * ((deload ? undefined : input.package2?.envelopeRatio) ?? H.weeklyEnvelopeReviewRatio.value) - alreadyRun;
      // A protected week of a re-planned plan never grows (the level-I deload applies it in step 4b instead).
      const capWithProtection = protectedCap !== undefined && !iDeload ? Math.min(capMinutes, protectedCap - alreadyRun) : capMinutes;
      let total = weekWorkouts.filter((w) => w.kind !== "race").reduce((sum, w) => sum + w.scientific!.durationSeconds / 60, 0);
      // SW-S3-1: a small level-I week keeps the runs that fit best (at least 20 min each), a long run where it costs at most 10 min.
      if (input.stage3?.fillSmallWeeks && cap === "I" && !p3Week && !taperWeek && !deload && alreadyRun === 0 && weeklyBase! < 75 && total > capWithProtection + 1e-6 && weekWorkouts.every((w) => w.kind === "easy" || w.kind === "long")) {
        const units = [...weekWorkouts].sort((a, b) => a.date.localeCompare(b.date)), longUnit = units.find((w) => w.kind === "long"), easy = units.filter((w) => w !== longUnit);
        const most = Math.max(20, ...easy.map((w) => w.scientific!.durationSeconds / 60));
        let best: { t: number; n: number; m: number; long: boolean } | null = null;
        for (const long of longUnit ? [true, false] : [false]) for (let n = long ? easy.length : units.length; n >= 1; n -= 1) for (const m of [30, 25, 20]) {
          const t = n * m + (long ? longUnit!.scientific!.durationSeconds / 60 : 0);
          if (m <= most && t <= capWithProtection + 1e-6 && (!best || t > best.t + (best.long && !long ? 10 : 0))) best = { t, n, m, long };
        }
        if (best) {
          const days = (best.long ? easy : units).map((w) => w.date), spread = days.filter((_, i) => i % 2 === 0), order = [...spread, ...days.filter((d) => !spread.includes(d))].slice(0, best.n);
          if (!best.long && longUnit) plannedHard.delete(longUnit.date);
          weekWorkouts.splice(0, weekWorkouts.length, ...(best.long ? [longUnit!] : []), ...order.map((d) => make(d, "W04", String(best!.m), [])));
          total = best.t;
        }
      }
      while (total > capWithProtection + 1e-6) {
        const easyRuns = weekWorkouts.filter((w) => w.kind === "easy" && !w.scientific!.qualityWorkSeconds);
        const longRun = weekWorkouts.find((w) => w.kind === "long" && w.scientific!.templateId !== "W21");
        if (easyRuns.length > 1 || (easyRuns.length === 1 && !longRun)) {
          const drop = easyRuns[easyRuns.length - 1];
          // Load model stage 2: in a re-planned lighter week a few minutes too many shorten the easy run, the run itself stays.
          // O5: the same for the only run of a small week, which was left empty although 20 minutes were allowed.
          const keep = drop.scientific!.durationSeconds - (total - capWithProtection) * 60;
          const same = template(drop.scientific!.templateId).variants.filter((v) => totalSeconds(v.segments) <= keep + 1e-6).pop();
          const other = template("W04").variants.filter((v) => totalSeconds(v.segments) <= keep + 1e-6).pop();
          const shorter = protectedCap === undefined && weekWorkouts.some((w) => w !== drop && w.kind !== "race") ? undefined : same ? { id: drop.scientific!.templateId, key: same.key } : other ? { id: "W04", key: other.key } : undefined;
          if (shorter) {
            const w = make(drop.date, shorter.id, shorter.key, (drop.scientific!.reasonCodes as ReasonCode[]).filter((c) => c !== "PROVISIONAL"));
            weekWorkouts[weekWorkouts.indexOf(drop)] = w; total -= (drop.scientific!.durationSeconds - w.scientific!.durationSeconds) / 60;
          } else { weekWorkouts.splice(weekWorkouts.indexOf(drop), 1); total -= drop.scientific!.durationSeconds / 60; }
        } else if (longRun) {
          const smaller = trimList(taperWeek || deload).filter((v) => v.seconds < longRun.scientific!.durationSeconds).pop();
          // R8: the long run of a lighter week is not lost to a quality unit that does not fit.
          const hard = !smaller && !taperWeek ? weekWorkouts.find((w) => w.kind === "quality") : undefined;
          const room = hard ? capWithProtection - (total - hard.scientific!.durationSeconds / 60) : 0;
          if (hard && room >= H.easyMinutesRange.value.E[0]) total -= easeUnit(hard, room);
          // SW-S3-4: in a re-planned lighter week the long run becomes the longest easy run that fits instead of being lost.
          else if (!smaller && input.stage3?.fillSmallWeeks && protectedCap !== undefined && capWithProtection - (total - longRun.scientific!.durationSeconds / 60) >= H.easyMinutesRange.value.E[0]) {
            plannedHard.delete(longRun.date); total -= easeUnit(longRun, capWithProtection - (total - longRun.scientific!.durationSeconds / 60));
          } else if (!smaller) { weekWorkouts.splice(weekWorkouts.indexOf(longRun), 1); plannedHard.delete(longRun.date); total -= longRun.scientific!.durationSeconds / 60; }
          else { const w = make(longRun.date, smaller.id, smaller.key, ["LONG_RUN_CAP", "WEEK_BUDGET_REVIEW"], (smaller as { version?: string }).version); weekWorkouts[weekWorkouts.indexOf(longRun)] = w; total -= (longRun.scientific!.durationSeconds - smaller.seconds) / 60; }
        } else if (easyRuns.length === 1) {
          weekWorkouts.splice(weekWorkouts.indexOf(easyRuns[0]), 1); total -= easyRuns[0].scientific!.durationSeconds / 60;
        } else {
          // B-5: a quality session (or W21) is not exempt from the budget: it is left out (a reduction, never moved to a
          // later week, replaced by at most an easy run inside the budget of a week without completed minutes).
          const rest = weekWorkouts.find((w) => w.kind !== "race");
          if (!rest) break;
          total -= easeUnit(rest, capWithProtection);
        }
        weekReasons.push("WEEK_BUDGET_REVIEW");
      }
    }
    // 4b) Level-I deload (defect fix): reduce the regular week built above to ≤ (1 − deloadReduction) × its minutes. The
    // largest unit is shortened one library step at a time (a long run that cannot get shorter becomes an easy W04 unit);
    // a unit is dropped only when every unit is at its smallest dose and the week is still above 1 − deloadReduction / 2
    // of the regular week (the 5-min library cannot always reach −20 % exactly). Never above the regular week.
    if (iDeload) {
      const units = () => weekWorkouts.filter((w) => w.kind !== "race");
      const regular = units().reduce((sum, w) => sum + w.scientific!.durationSeconds / 60, 0);
      const goalMinutes = Math.min(regular * (1 - H.deloadReduction.value), protectedCap ?? Infinity);
      const floor = Math.min(regular * (1 - H.deloadReduction.value / 2), protectedCap ?? Infinity);
      const w04 = template("W04").variants.map((v) => ({ key: v.key, seconds: totalSeconds(v.segments) })).sort((a, b) => a.seconds - b.seconds);
      let total = regular;
      for (let guard = 0; total > goalMinutes + 1e-6 && guard < 40; guard++) {
        const sorted = units().sort((a, b) => b.scientific!.durationSeconds - a.scientific!.durationSeconds || (a.kind === "long" ? -1 : 1));
        let changed = false;
        for (const u of sorted) {
          const sec = u.scientific!.durationSeconds;
          let repl: PlannedWorkout | null = null;
          if (u.kind === "long") {
            const smaller = trimList(true).filter((v) => v.seconds < sec).pop();
            if (smaller) repl = make(u.date, smaller.id, smaller.key, ["DELOAD_WEEK"], (smaller as { version?: string }).version);
            else { const e = w04.filter((v) => v.seconds < sec).pop(); if (e) { repl = make(u.date, "W04", e.key, ["DELOAD_WEEK"]); plannedHard.delete(u.date); } }
          } else if (u.kind === "easy" && u.scientific!.templateId === "W04") {
            const e = w04.filter((v) => v.seconds < sec).pop();
            if (e) repl = make(u.date, "W04", e.key, (u.scientific!.reasonCodes as ReasonCode[]).filter((c) => c !== "PROVISIONAL"));
          }
          if (!repl) continue;
          weekWorkouts[weekWorkouts.indexOf(u)] = repl; total -= (sec - repl.scientific!.durationSeconds) / 60; changed = true;
          break;
        }
        if (changed) continue;
        if (total <= floor + 1e-6) break;
        // The last unit of a deload week is never dropped (a 1-unit week at its smallest dose is already the lightest
        // week; ≤ the regular week), unless a protected-week cap of the re-planned plan requires less.
        if (units().length <= 1 && (protectedCap === undefined || total <= protectedCap + 1e-6)) break;
        const easyRuns = units().filter((w) => w.kind === "easy");
        const drop = easyRuns[easyRuns.length - 1] ?? units()[units().length - 1];
        if (!drop) break;
        total -= drop.kind === "easy" ? (weekWorkouts.splice(weekWorkouts.indexOf(drop), 1), drop.scientific!.durationSeconds / 60) : dropUnit(drop);
        weekReasons.push("WEEK_BUDGET_REVIEW");
      }
    }
    // F6 variant C hard cap: the planned minutes on taper days never exceed the sum of their prorated budgets (per week,
    // hence also for the whole taper phase). Trimmed like the envelope: last easy run first, then a shorter long run.
    if (taperWeek && weeklyBase !== undefined) {
      const taperDays = beforeRace.filter((d) => d >= taperFrom);
      // B-5: in the week that contains today, the taper days already past and the minutes run on them count as well.
      // The whole taper phase from the current week on: completed taper minutes of this week and taper minutes already
      // planned in earlier weeks count against its date-exact budget (an overshoot is never planned on top).
      const phaseDays: string[] = [];
      for (let d = taperFrom > currentMonday ? taperFrom : currentMonday; d < profile.eventDate; d = pekiAddDays(d, 1)) phaseDays.push(d);
      const phaseLeft = proratedBudget(phaseDays)! - doneRuns.filter((r) => r.day >= taperFrom).reduce((sum, r) => sum + r.minutes, 0) - taperPlanned;
      const capMinutes = Math.min(proratedBudget(taperDays)!, fullTaperBudget(weekDaysBeforeRace.filter((d) => d >= taperFrom)), phaseLeft);
      const onTaper = () => weekWorkouts.filter((w) => w.kind !== "race" && w.date >= taperFrom);
      let total = onTaper().reduce((sum, w) => sum + w.scientific!.durationSeconds / 60, 0);
      while (total > capMinutes + 1e-6) {
        const easyRuns = onTaper().filter((w) => w.kind === "easy" && !w.scientific!.qualityWorkSeconds);
        const longRun = onTaper().find((w) => w.kind === "long" && w.scientific!.templateId !== "W21");
        if (easyRuns.length) {
          // Round the last easy run down to the largest variant of its template that fits; drop it only if none does.
          const last = easyRuns[easyRuns.length - 1];
          const keep = last.scientific!.durationSeconds - (total - capMinutes) * 60;
          const same = template(last.scientific!.templateId).variants.filter((v) => totalSeconds(v.segments) <= keep + 1e-6).pop();
          const other = easyChoice(lvlForTemplates, keep / 60, false);
          const shorter = same ? { id: last.scientific!.templateId, key: same.key } : other && totalSeconds(variantOf(other.id, other.key).segments) <= keep + 1e-6 ? other : null;
          if (shorter) {
            const w = make(last.date, shorter.id, shorter.key, (last.scientific!.reasonCodes as ReasonCode[]).filter((c) => c !== "PROVISIONAL"));
            weekWorkouts[weekWorkouts.indexOf(last)] = w; total -= (last.scientific!.durationSeconds - w.scientific!.durationSeconds) / 60;
          } else { weekWorkouts.splice(weekWorkouts.indexOf(last), 1); total -= last.scientific!.durationSeconds / 60; }
        } else if (longRun) {
          const smaller = trimList(taperWeek || deload).filter((v) => v.seconds < longRun.scientific!.durationSeconds).pop();
          if (!smaller) { weekWorkouts.splice(weekWorkouts.indexOf(longRun), 1); plannedHard.delete(longRun.date); total -= longRun.scientific!.durationSeconds / 60; }
          else { const w = make(longRun.date, smaller.id, smaller.key, ["LONG_RUN_CAP", "WEEK_BUDGET_REVIEW"], (smaller as { version?: string }).version); weekWorkouts[weekWorkouts.indexOf(longRun)] = w; total -= (longRun.scientific!.durationSeconds - smaller.seconds) / 60; }
        } else {
          // Only a demanding session is left above the cap: it is dropped (a reduction), never kept above the budget.
          const rest = onTaper().pop();
          if (!rest) break;
          total -= easeUnit(rest, capMinutes);
        }
        weekReasons.push("WEEK_BUDGET_REVIEW");
      }
      taperPlanned += onTaper().reduce((sum, w) => sum + w.scientific!.durationSeconds / 60, 0);
    }
    pushWeek(deload);
    used = new Set();
  }
  const { training: _training, ...storedPace } = pace;
  const { repeatedLongMinutes: _repeated, ...storedBasis } = basis;
  const science: PlanScience = {
    engineVersion: SCIENTIFIC_ENGINE_VERSION, configVersion: SCIENTIFIC_CONFIG_VERSION, templatesVersion: SCIENTIFIC_TEMPLATES_VERSION, rpeScale: CP_RPE_SCALE,
    policy: policy.basis, generatedAt: now, today: today!, reviewHorizonEnd: horizonEnd, goal: goal!, basis: { ...storedBasis, level }, pace: storedPace, safety: safety.state,
    phases, preparationGap: gap, reasonCodes: [...new Set(planReasons)],
    approval: { releaseApproval: SCIENTIFIC_APPROVAL.releaseApproval, clinicalSafetyCopy: SCIENTIFIC_APPROVAL.clinicalSafetyCopy, newPolicyAutoApply: false },
    revision: 0, ...(p4 ? { package4: p4 } : {}),
    ...(dev ? { development: { version: DEVELOPMENT_VERSION, planStart, ability: dev.ability, pacing: dev.pacing, anchor: anchor!, weeks: path, goal: assessGoal(dev.ability, dev.pacing, path, profile, goal!, today!, gap),
      decision: dev.decision ? { ...dev.decision, reasons: [...dev.decision.reasons, ...extra] } : { kind: "start" as DevelopmentDecision, reasons: [], on: today! }, ladder: dev.ladder ?? {}, ...(dev.bestWork === undefined ? {} : { bestWork: dev.bestWork }), performances: dev.performances ?? [] } } : {}),
  };
  const plan: PekiPlan = {
    planId: input.planId, engineVersion: SCIENTIFIC_ENGINE_VERSION, createdAt: input.createdAt ?? now, profile,
    racePaceSecondsPerKm: pace.racePaceBand ? Math.round((pace.racePaceBand.min + pace.racePaceBand.max) / 2) : undefined,
    weeks, warnings: planWarnings(science), adjustments: [], scientific: science,
  };
  if (!input.planId) delete plan.planId;
  if (plan.racePaceSecondsPerKm === undefined) delete plan.racePaceSecondsPerKm;
  return { status: "planCandidate", plan, reasons: science.reasonCodes };
}

/** Short English plan notes (localised in the UI by reason code). */
function planWarnings(science: PlanScience): string[] {
  const out: string[] = [];
  if (science.preparationGap) out.push("Preparation time is short for this goal; the plan does not compress training. Consider another date or goal.");
  if (science.safety === "unknown") out.push("No current check-in: demanding sessions in the next seven days need a fresh readiness check.");
  if (science.safety === "reduced") out.push("Recovery is reduced: the next seven days contain only easy sessions.");
  if (science.basis.reasons.includes("HISTORY_PARTIAL")) out.push("Some recent weeks have no recorded runs; they are treated as unknown, not as zero.");
  if (science.basis.reasons.includes("DUPLICATE_UNRESOLVED")) out.push("Possible duplicate runs are not counted until they are resolved.");
  return out;
}
