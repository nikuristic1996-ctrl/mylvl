import { H, type BaseLevel, type GoalKey } from "./config.ts";
import type { Package4Pacing, Package4PlanState, Package4Reference, Package4ReferenceClass, Package4Zones, PaceBand, PaceBasis } from "./types.ts";

/**
 * Package 4 core rules shared by package4.ts (review, previews), planner.ts (pace bands, race-specific quality),
 * package2.ts (re-plans carry the state) and revision.ts (validation). Free of planner, revision, package1 and package2
 * imports, so there is no import cycle and exactly one place that turns a performance into paces.
 *
 * Model: one number, the INDEX = pace (s/km) the runner could race for about 60 minutes, derived from ONE performance
 * with the Riegel power law (exponent 1.06, S1 riegel-endurance-1981; error grows with the distance ratio, Q11/Q12).
 * Every zone is a RANGE relative to that index. The factors are common coaching practice and product heuristics [K/P];
 * they are no lactate or VO2max measurement and not scientifically validated values. The goal time never enters.
 */
export const PACKAGE4_ENTRY = "peki-revision:p4-";
export const P4_PACE_ENTRY = PACKAGE4_ENTRY + "pace:";
export const P4_REJECT_ENTRY = PACKAGE4_ENTRY + "reject:";

const RIEGEL = 1.06;
export const riegelMinutes = (refKm: number, refMinutes: number, targetKm: number, k = RIEGEL) => refMinutes * Math.pow(targetKm / refKm, k);

export const P4_RULES = Object.freeze({
  indexMinutes: 60,
  /** A performance without a matching recorded run: paces 1 % slower (uncertain entry). */
  selfReportedShift: 0.01,
  maxReferenceAgeDays: 56,
  /** Zone factors relative to the index (fast, slow). `interval` relative to the derived 5 km pace. */
  zones: { easy: [1.12, 1.32], long: [1.14, 1.34], recovery: [1.25, 1.45], steady: [1.07, 1.14], tempo: [1.02, 1.06], threshold: [1.00, 1.04], interval: [0.97, 1.01] },
  roundTo: 5,
  /** Race pace: same distance 0 %, one step up or down 2 %, half marathon → marathon 5 % slower; never more than one step. */
  raceDiscount: { same: 0, step: 0.02, marathon: 0.05 },
  /** Faster paces: at most 3 % (recorded performance) or 2 % (own entry only) per confirmed step. */
  fasterStep: { documented: 0.03, self_reported: 0.02 },
  /** Race-specific work: at most this share of the effective weekly minutes (product heuristic against concentration). */
  maxSpecificShare: 0.15,
});

const LADDER = [5, 10, 21.0975, 42.195];
const rung = (km: number) => LADDER.findIndex((d) => Math.abs(d - km) < 0.01);
const isDocumented = (c: Package4ReferenceClass) => c !== "self_reported_race";
const round1 = (x: number) => Math.round(x * 10) / 10;

/** Pace (s/km) sustainable for about 60 minutes, from one performance. */
export function indexOf(ref: { distanceKm: number; timeMinutes: number; class: Package4ReferenceClass }): number {
  const km60 = ref.distanceKm * Math.pow(P4_RULES.indexMinutes / ref.timeMinutes, 1 / RIEGEL);
  return round1(P4_RULES.indexMinutes * 60 / km60 * (1 + (isDocumented(ref.class) ? 0 : P4_RULES.selfReportedShift)));
}
/** Race pace (s/km) over `km` that corresponds to an index (inverse of indexOf without shift). */
export function racePaceOfIndex(index: number, km: number): number {
  return riegelMinutes(P4_RULES.indexMinutes * 60 / index, P4_RULES.indexMinutes, km) * 60 / km;
}
const outward = (min: number, max: number): PaceBand => ({ min: Math.floor(min / P4_RULES.roundTo) * P4_RULES.roundTo, max: Math.ceil(max / P4_RULES.roundTo) * P4_RULES.roundTo });

/**
 * Easy range: the reference range; the observed easy pace (±4 %) narrows it when it lies inside. Observed easy runs that
 * are faster than the range are not adopted (the range starts at its fast end); slower ones are respected.
 */
function easyBand([fast, slow]: readonly number[], index: number, observed?: PaceBand): PaceBand {
  const min = index * fast, max = index * slow;
  if (!observed) return outward(min, max);
  if (observed.min >= max) return outward(observed.min, observed.max);
  const lo = Math.max(min, observed.min);
  return outward(lo, Math.max(lo * 1.06, Math.min(max, observed.max)));
}
export function zonesOf(index: number, observedEasy?: PaceBand): Package4Zones {
  const z = P4_RULES.zones;
  const p5 = racePaceOfIndex(index, 5);
  const easy = easyBand(z.easy, index, observedEasy);
  const band = ([a, b]: readonly number[], base = index) => outward(base * a, base * b);
  return {
    recovery: { min: Math.max(easy.min, band(z.recovery).min), max: Math.max(easy.max, band(z.recovery).max) },
    easy, long: { min: Math.max(easy.min, band(z.long).min), max: Math.max(easy.max, Math.min(band(z.long).max, easy.max + 10)) },
    steady: band(z.steady), tempo: band(z.tempo), threshold: band(z.threshold), interval: band(z.interval, p5),
  };
}
/** Whether the observed easy runs are clearly faster than the reference range (information for the runner). */
export const easyRunsFast = (index: number, observed?: PaceBand) => Boolean(observed && (observed.min + observed.max) / 2 < index * P4_RULES.zones.easy[0]);

/** Race pace of the goal from the confirmed index, supported by a performance at most one distance step away. */
export function racePacing(index: number, goalKm: number, support: Package4Reference): Package4Pacing["race"] | undefined {
  const g = rung(goalKm), s = rung(support.distanceKm);
  if (g < 0 || s < 0 || Math.abs(g - s) > 1) return undefined;
  const discount = g === s ? P4_RULES.raceDiscount.same : g === 3 ? P4_RULES.raceDiscount.marathon : P4_RULES.raceDiscount.step;
  const pace = racePaceOfIndex(index, goalKm) * (1 + discount);
  const b = H.racePaceBand.value;
  return { band: { min: Math.round(pace * (1 - b)), max: Math.round(pace * (1 + b)) }, support, conversion: g === s ? "same_distance" : "one_step" };
}
const plusDays = (day: string, n: number) => new Date(Date.parse(day + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
export const validUntilOf = (date: string) => plusDays(date, P4_RULES.maxReferenceAgeDays);

export function pacingOf(index: number, reference: Package4Reference, goalKm: number, support: Package4Reference | undefined, observedEasy?: PaceBand): Package4Pacing {
  const race = support ? racePacing(index, goalKm, support) : undefined;
  return { index, reference, validUntil: validUntilOf(reference.date), zones: zonesOf(index, observedEasy), ...(race ? { race } : {}) };
}

// ---------------------------------------------------------------------------------------------------------------
// Carry over, planner and workout options
// ---------------------------------------------------------------------------------------------------------------
/** Key order never matters: a state read back from jsonb has reordered keys. */
const sorted = (v: unknown): unknown => Array.isArray(v) ? v.map(sorted) : v && typeof v === "object"
  ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).sort(([a], [b]) => a < b ? -1 : 1).map(([k, x]) => [k, sorted(x)])) : v;
export const same = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
/**
 * State of a re-planned plan under a (possibly new) level and observed easy pace. Never faster: level R (interruption)
 * removes the paces (an old performance says little after a break); below level E race-specific quality is switched off.
 * The index and its reference stay exactly as confirmed.
 */
export function carryState(state: Package4PlanState, level: BaseLevel, observedEasy?: PaceBand): Package4PlanState {
  const lvlOk = level === "E" || level === "X";
  const pacing = level === "R" || !state.pacing ? null : { ...state.pacing, zones: zonesOf(state.pacing.index, observedEasy) };
  const next: Package4PlanState = { ...state, pacing, raceSpecific: state.raceSpecific && lvlOk && pacing !== null };
  return same(next, state) ? state : next;
}
/** Pace basis seen by buildWorkout/chooseQuality: the confirmed Package 4 state replaces the race pace of assessPace. */
export type WorkoutPace = PaceBasis & { training?: Package4Pacing | null };
export function withPacing(pace: PaceBasis, state: Package4PlanState | undefined, goalKm: number, today: string): WorkoutPace {
  if (!state) return pace;
  const { raceReference: _r, racePaceBand: _b, ...rest } = pace;
  // An outdated performance supports no race pace and no race-pace session any more.
  const race = state.pacing?.race && today <= validUntilOf(state.pacing.race.support.date) ? state.pacing.race : undefined;
  const sameDistance = race && race.conversion === "same_distance" && Math.abs(race.support.distanceKm - goalKm) < 0.01;
  return {
    ...rest, training: state.pacing,
    ...(sameDistance ? { raceReference: { distanceKm: race.support.distanceKm, timeMinutes: race.support.timeMinutes, date: race.support.date, ageDays: Math.round((Date.parse(today) - Date.parse(race.support.date)) / 864e5) } } : {}),
    ...(race ? { racePaceBand: race.band } : {}),
    reasons: [...pace.reasons.filter((c) => c !== "PACE_REFERENCE_MISSING"), ...(race ? [] : ["PACE_REFERENCE_MISSING" as const])],
  };
}
const ZONE_OF: Record<string, keyof Package4Zones> = { W04: "easy", W05: "easy", W06: "recovery", W07: "long", W08: "long", W09: "long", W10: "long", W12: "tempo", W13: "threshold", W14: "threshold", W15: "interval", W16: "interval", W17: "interval", W22: "steady", W23: "threshold" };
export type P4Band = PaceBand & { source: "performance_reference"; zone: string };
/**
 * Pace range of one unit: only while the performance is at most 56 days old on the day of the unit; later units are
 * steered by effort (RPE) until a newer performance is confirmed. Walk-run, strides and the race never get a pace.
 */
export function bandFor(pacing: Package4Pacing | null | undefined, templateId: string, date: string): P4Band | undefined {
  if (!pacing) return undefined;
  if (P4_RACE_TEMPLATES.includes(templateId)) {
    return pacing.race && date <= pacing.validUntil && date <= validUntilOf(pacing.race.support.date) ? { ...pacing.race.band, source: "performance_reference", zone: "racePace" } : undefined;
  }
  const zone = ZONE_OF[templateId];
  return zone && date <= pacing.validUntil ? { ...pacing.zones[zone], source: "performance_reference", zone } : undefined;
}
/** Goal- and level-specific quality of the specific phase (existing templates only; replaces the choice, adds no unit). */
export const P4_RACE_TEMPLATES: readonly string[] = ["W18", "W19", "W20", "W21"];
export const P4_SPECIFIC_ORDER: Record<"E" | "X", Record<GoalKey, string[]>> = {
  E: { "5k": ["W18", "W16", "W15", "W13"], "10k": ["W19", "W13", "W16", "W12"], hm: ["W20", "W13", "W12", "W22"], m: ["W21", "W12", "W13", "W22"] },
  X: { "5k": ["W18", "W17", "W16", "W15"], "10k": ["W19", "W14", "W13", "W16"], hm: ["W20", "W14", "W13", "W12"], m: ["W21", "W14", "W12", "W13"] },
};

// ---------------------------------------------------------------------------------------------------------------
// Structural check of a stored state (defence in depth, used by the revision validator)
// ---------------------------------------------------------------------------------------------------------------
const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const only = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).every((k) => keys.includes(k));
const day = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const fin = (v: unknown, a: number, b: number) => typeof v === "number" && Number.isFinite(v) && v >= a && v <= b;
const entryOk = (r: unknown): r is Record<string, unknown> => isObj(r) && rung(r.distanceKm as number) >= 0 && fin(r.timeMinutes, 10, 1440) && day(r.date);
const refOk = (r: unknown) => entryOk(r) && only(r, ["distanceKm", "timeMinutes", "date", "class"]) && ["documented_race", "documented_test", "self_reported_race"].includes(r.class as string);
export const P4_DECISIONS = ["start", "record", "refresh", "faster", "slower", "suspend", "race_specific"] as const;
export function package4StateValid(s: unknown, goalKm: number, observedEasy?: PaceBand): s is Package4PlanState {
  if (!isObj(s) || !only(s, ["performances", "pacing", "raceSpecific", "step", "lastFasterFrom"]) || typeof s.raceSpecific !== "boolean") return false;
  if (!Array.isArray(s.performances) || s.performances.length > 8 || !s.performances.every((p) => entryOk(p) && only(p, ["distanceKm", "timeMinutes", "date", "kind", "source"]) && (p.kind === "race_best" || p.kind === "training_test") && p.source === "self_reported")) return false;
  if (!isObj(s.step) || !only(s.step, ["decision", "confirmedOn", "effectiveFrom"]) || !(P4_DECISIONS as readonly string[]).includes(s.step.decision as string) || !day(s.step.confirmedOn) || !day(s.step.effectiveFrom)) return false;
  if (s.lastFasterFrom !== undefined && !day(s.lastFasterFrom)) return false;
  if (s.pacing === null) return s.raceSpecific === false;
  const p = s.pacing as Package4Pacing;
  if (!isObj(s.pacing) || !fin(p.index, 120, 900) || !refOk(p.reference) || (p.race !== undefined && (!isObj(p.race) || !refOk(p.race.support)))) return false;
  // Zones and race pace are never free values: they must be exactly what the rules derive from index and reference.
  return same(p, pacingOf(p.index, p.reference, goalKm, p.race?.support, observedEasy));
}
