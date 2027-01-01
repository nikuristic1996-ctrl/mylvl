import { pekiAddDays } from "../pekiRunEligibility.ts";
import { weekday } from "./calendar.ts";
import type { GoalKey, ReasonCode } from "./config.ts";
import { DEVELOPMENT_DRAFT, familyOfUnit, MIN_LONG, NOVICE, type Category, type DevWeek, type QualityFamily } from "./development.ts";
import { DEVELOPMENT_TEMPLATES_VERSION, developmentSegments, RACE_LETTER } from "./developmentLibrary.ts";
import { longVariantsFine, totalSeconds, variant, workSeconds } from "./library.ts";
import { kindOfZone, zoneOfKey, type QualityBasis } from "./qualityEvidence.ts";
import type { TrainingPacing } from "./trainingPace.ts";
import type { SciPhase } from "./types.ts";

/**
 * Units of one week of the development path (development.ts): the long run, at most one quality stimulus and easy runs on
 * the runner's chosen days. Deterministic. The week keeps every chosen day as long as an easy run has at least 20 minutes.
 */
export type DevUnit = { date: string; id: string; key: string; version?: string; reasons: ReasonCode[] };
type Step = { id: string; key: string };
const mid = (b: { min: number; max: number }) => (b.min + b.max) / 2;
const to5 = (x: number) => Math.round(x / 5) * 5;
const D = DEVELOPMENT_DRAFT;

/** Repetitions over a fixed distance at the runner's own pace, with an easy jog between them. */
function distanceReps(p: TrainingPacing, n: number, meters: number, letter: string, jog = 400): string {
  const z = p.zones, pace = letter === "F" ? mid(z.interval) * (meters <= 400 ? 0.98 : meters >= 1600 ? 1.03 : 1) : mid(p.race.band);
  return `${n}x${meters}m${Math.round(pace * meters / 1000)}${letter}.${jog}m${Math.min(300, to5(mid(z.recovery) * 1.03 * jog / 1000))}`;
}
const session = (id: string, work: string, warm = 12, cool = 10): Step => ({ id, key: `w${warm}_${work}_c${cool}` });
/** Ladder of a family, smallest step first: more repetitions, then longer ones, then more total work – one change at a time. */
export function ladderOf(family: QualityFamily, goal: GoalKey, category: Category, p: TrainingPacing): Step[] {
  const letter = RACE_LETTER[goal], dist = (list: Array<[number, number]>, l = "F", id = "W25") => list.map(([n, m]) => session(id, distanceReps(p, n, m, l)));
  // Without a known pace nobody can run a distance in a given time: the same stimulus by time and effort.
  const byFeel = p.confidence === "rough";
  switch (family) {
    case "strides": return ["4x15sS.75", "5x15sS.75", "6x20sS.70"].map((r) => ({ id: "W34", key: `e15_${r}_e10` }));
    case "fartlek": return (category === "I" ? ["6x30sG.90", "6x45sG.75", "6x60sG.90", "8x60sG.75"] : ["8x60sG.60", "L60-120-180-120-60G.90", "10x60sG.60", "6x120sG.90", "L60-120-180-180-120-60G.90"]).map((r) => session("W27", r));
    case "progression": return ["e25_M10", "e20_M10_T5", "e20_M15_T5", "e20_M12_T10"].map((r) => ({ id: "W30", key: `w5_${r}_c5` }));
    case "distance":
      if (byFeel) return ladderOf("time", goal, category, p);
      return dist(goal === "5k" ? [[5, 400], [6, 400], [8, 400], [5, 600], [6, 600], [5, 800], [5, 1000]]
        : goal === "10k" ? [[5, 400], [8, 400], [6, 600], [5, 800], [5, 1000], [6, 1000]] : [[5, 400], [5, 600], [4, 800], [5, 800], [5, 1000], [3, 1600]]);
    case "time": return ["5x120sF.120", "6x120sF.120", "4x180sF.120", "5x180sF.120", "4x240sF.150"].map((r) => session("W26", r));
    case "threshold": return ["3x300sT.120", "3x360sT.120", "3x480sT.120", "2x720sT.180", "3x600sT.120"].map((r) => session("W28", r));
    case "tempo": return ["U15", "U20", "U25", "U30"].map((r) => session("W29", r));
    case "race":
      if (byFeel) return (goal === "5k" ? ["5x120s", "5x180s"] : goal === "10k" ? ["3x300s", "4x300s"] : ["2x600s", "2x720s", "3x600s"]).map((r) => session("W31", `${r}${letter}.120`));
      return dist(goal === "5k" ? [[5, 600], [5, 800], [4, 1000], [5, 1000]] : goal === "10k" ? [[4, 1000], [5, 1000], [3, 1600], [3, 2000]] : goal === "hm" ? [[3, 1600], [2, 3000], [4, 1600], [5, 1600]] : [[3, 1600], [2, 3000], [4, 1600], [2, 4000]], letter, "W31");
    default: return [];
  }
}
/** The last small session at race effort, ten days or so before the race. */
const sharpener = (goal: GoalKey, p: TrainingPacing): Step => session("W31", p.confidence === "rough" ? `3x240s${RACE_LETTER[goal]}.120` : distanceReps(p, { "5k": 4, "10k": 3, hm: 2, m: 2 }[goal], { "5k": 400, "10k": 1000, hm: 1600, m: 1600 }[goal], RACE_LETTER[goal]));
/** Faster sections inside a long run of `minutes`: race effort in blocks or a moderate last part. */
function longLadder(family: "longRace" | "longFast", goal: GoalKey, minutes: number): Step[] {
  const letter = RACE_LETTER[goal], list = family === "longFast" ? [10, 15, 20].map((m) => ({ work: m, text: `M${m}` }))
    : [[2, 480], [2, 600], [3, 480], [2, 720], [3, 600], [2, 900]].map(([n, s]) => ({ work: n * s / 60 + (n - 1) * 5, text: `${n}x${s}s${letter}.300` }));
  return list.flatMap(({ work, text }) => {
    const after = family === "longFast" ? 5 : 15, before = minutes - work - after - 10;
    return before >= 20 ? [{ id: "W32", key: after === 5 ? `w10_e${before}_${text}_c5` : `w10_e${before}_${text}_e10_c5` }] : [];
  });
}
const workOf = (s: Step) => workSeconds(developmentSegments(s.id, s.key) ?? []) / 60;
const eachOf = (s: Step) => Math.max(0, ...(developmentSegments(s.id, s.key) ?? []).filter((x) => x.part === "work").map((x) => x.seconds));
const minutesOf = (s: Step) => totalSeconds(developmentSegments(s.id, s.key) ?? []) / 60;

/**
 * The stimulus of a loading week, counted BACK from the last loading week of its phase (0 = last). Counting back keeps the
 * order stable when the plan is anchored again, and the most race-specific weeks always end up right before the taper.
 */
const ROTATION: Record<"base" | "build" | "specific", Record<GoalKey, QualityFamily[]>> = {
  base: { "5k": ["fartlek", "progression", "strides"], "10k": ["fartlek", "progression", "strides"], hm: ["progression", "fartlek", "strides"], m: ["progression", "fartlek", "strides"] },
  build: {
    "5k": ["distance", "threshold", "fartlek", "distance", "progression"], "10k": ["distance", "threshold", "fartlek", "distance", "tempo"],
    hm: ["tempo", "distance", "threshold", "progression", "distance", "threshold"], m: ["tempo", "distance", "threshold", "progression", "distance", "threshold"],
  },
  specific: {
    "5k": ["race", "distance", "race", "threshold"], "10k": ["race", "distance", "race", "tempo", "threshold"],
    hm: ["longRace", "race", "threshold", "longFast", "race", "tempo"], m: ["longRace", "longRace", "threshold", "longRace", "race", "distance"],
  },
};
export type DevWeekInput = {
  week: DevWeek; goal: GoalKey; category: Category; pacing: TrainingPacing; phase: SciPhase;
  /** Free training days of the week (after today, without the race day). */
  days: string[]; longRunDay?: number;
  /** Position of this loading week counted back inside its phase; loading weeks since the plan started. */
  back: number; loads: number;
  /** Completed (and planned so far) units per family; increased here. */
  ladder: Partial<Record<QualityFamily, number>>;
  /** Largest quality work so far (minutes, completed or planned earlier); the next session adds at most six minutes. */
  bestWork: number;
  /** What was shown in earlier sessions, per intensity (qualityEvidence.ts); planned steps are added here. */
  quality?: QualityBasis;
  /** Enough evidence of faster running for the normal ladder (performances, long history); otherwise two small first units. */
  established: boolean; noQuality: boolean; reducedUntil?: string;
  lastQuality?: string; hardOk: (day: string) => boolean;
  /** Running already done or kept in this calendar week. */
  done: { minutes: number; runs: number; long: boolean };
  /** Training days of this week that are already over (or today) without a run: never made up for. */
  passed: number;
  raceDay: string;
};
export function developmentWeek(input: DevWeekInput): { units: DevUnit[]; quality?: string; work?: number; /** The session is another one because of what the runner has shown. */ lifted?: boolean } {
  const { week, goal, category, pacing, days, ladder } = input, units: DevUnit[] = [];
  if (!days.length) return { units };
  const spread = (list: string[], n: number) => {
    const picks: string[] = [];
    for (const d of list) if (picks.length < n && !picks.some((p) => Math.abs(gap(p, d)) <= 1)) picks.push(d);
    for (const d of list) if (picks.length < n && !picks.includes(d)) picks.push(d);
    return picks.sort();
  };
  // Complete beginners: the same walk-run unit on up to three days.
  if (week.novice !== undefined && week.novice < NOVICE.length) {
    const [id, key] = NOVICE[week.novice];
    // A runner still on walk-run steps when the taper begins: fewer of the same units, never more than the lighter week allows
    // (the limit of validateDevelopmentRevision, which would otherwise reject the whole review).
    const each = totalSeconds(variant(id, key).segments) / 60, fits = week.kind === "taper" ? Math.floor((Math.max(week.minutes, week.runs * 20) + 5) / each) : Infinity;
    return { units: spread(days, Math.max(0, Math.min(week.runs, fits) - input.done.runs)).map((date) => ({ date, id, key, reasons: [] })) };
  }
  const reduced = (d: string) => input.reducedUntil !== undefined && d <= input.reducedUntil;
  const share = (week.minutes - week.long) / Math.max(1, week.runs - (week.long >= MIN_LONG ? 1 : 0));
  const left = Math.max(0, week.minutes - input.done.minutes - input.passed * share);
  const count = Math.min(days.length, Math.max(0, week.runs - input.done.runs));
  // 1) Long run
  let longDay: string | undefined, long = input.done.long ? 0 : week.long;
  if (long >= MIN_LONG) {
    const pref = (d: string) => (input.longRunDay !== undefined && weekday(d) === input.longRunDay ? -10 : 0) - (weekday(d) === 0 || weekday(d) === 6 ? 1 : 0);
    longDay = days.filter((d) => input.hardOk(d) && !reduced(d)).sort((a, b) => pref(a) - pref(b) || b.localeCompare(a))[0];
    if (longDay && left < long) long = Math.floor(left / 5) * 5;
  }
  if (!longDay || long < MIN_LONG) { longDay = undefined; long = 0; }
  // 2) One quality stimulus: its own session, or inside the long run.
  const dayOk = (d: string) => input.hardOk(d) && !reduced(d) && (!input.lastQuality || gap(input.lastQuality, d) >= 7);
  const pickDay = () => days.filter((d) => dayOk(d) && d !== longDay && (!longDay || Math.abs(gap(d, longDay)) > 1) && gap(d, input.raceDay) >= 3)
    // A day whose next day is free comes first: no recovery run is squeezed in behind it. Then far away from the long run.
    .sort((a, b) => Number(days.includes(pekiAddDays(a, 1))) - Number(days.includes(pekiAddDays(b, 1))) || (longDay ? Math.abs(gap(b, longDay)) - Math.abs(gap(a, longDay)) : 0) || a.localeCompare(b))[0];
  let quality: (Step & { date: string; family: QualityFamily }) | undefined, longStep: (Step & { family: QualityFamily }) | undefined;
  // Three completed sessions of any kind also move the other families one step on: the work grows, not only the variety.
  const total = Math.max(week.minutes, 1), experienceUnits = Object.values(ladder).reduce((s, n) => s + (n ?? 0), 0), established = input.established || experienceUnits >= 2;
  const full = Math.min(D.quality.capMinutes[category], Math.max(D.quality.introMinutes, total * (week.kind === "taper" ? 0.9 : 1) * D.quality.share));
  const capOf = (best: number) => Math.min(full, established ? Math.max(D.quality.introMinutes, best + D.quality.workStep) : D.quality.introMinutes), cap = capOf(input.bestWork);
  let lifted = false;
  const choose = (list: Step[], family: QualityFamily, room: number): Step | undefined => {
    const plain = pick(list, family, room), step = input.quality ? pick(list, family, room, input.quality) : plain;
    lifted = Boolean(step && step.key !== plain?.key && workOf(step) >= workOf(plain!));
    return step;
  };
  const pick = (list: Step[], family: QualityFamily, room: number, basis?: QualityBasis): Step | undefined => {
    const zone = zoneOfKey(list[0]?.key ?? "") ?? "", shown = basis?.zones[zone], lift = basis?.lift ?? {}, gained = Object.values(lift).reduce((s, n) => s + (n ?? 0), 0);
    const cap = capOf(Math.max(input.bestWork, shown?.proven?.minutes ?? 0)), fit = list.filter((s) => workOf(s) <= cap + 1e-6 && minutesOf(s) <= room + 1e-6);
    // Repeatedly shown above the plan: further steps, counted exactly like completed sessions.
    const own = (ladder[family] ?? 0) + Math.floor(experienceUnits / 3);
    let n = (ladder[family] ?? 0) + (lift[kindOfZone(zone)!] ?? 0) + Math.floor((experienceUnits + gained) / 3);
    // Two failed sessions in a row: one step back. Steps that ask for no more work and no longer repetition
    // than repeatedly shown at the same intensity are skipped: the next one asks for one thing more, inside the same limits.
    if (shown?.back) n = Math.max(0, n - 1);
    else if (shown?.proven) while (n < fit.length && [shown.proven!, ...shown.steps].some((x) => workOf(fit[n]) <= x.minutes + 1e-6 && eachOf(fit[n]) <= x.each * 1.02)) n += 1;
    // What was shown moves the ladder up to its last step, never past it into the lighter one of the two that alternate there.
    if (n > own && n >= fit.length) n = Math.max(own, fit.length - 1);
    // Held back only by the step size: the largest step so far. Past the last step of the ladder the two largest ones alternate.
    if (n >= fit.length && list.some((s) => workOf(s) > cap && workOf(s) <= full)) return fit.at(-1);
    return fit[n < fit.length ? n : Math.max(0, fit.length - 1 - (n - fit.length + 1) % 2)];
  };
  const room = left - long - 20 * Math.max(0, count - (longDay ? 1 : 0) - 1);
  const place = (families: QualityFamily[]) => {
    for (const family of families) {
      if (family === "longRace" || family === "longFast") {
        if (!longDay || !dayOk(longDay) || long < 60) continue;
        longStep = Object.assign({ family }, choose(longLadder(family, goal, long), family, long)); if (!longStep.id) { longStep = undefined; continue; }
        return;
      }
      const date = pickDay(), step = date && count > (longDay ? 1 : 0) ? choose(ladderOf(family, goal, category, pacing), family, room) : undefined;
      if (date && step) { quality = { ...step, date, family }; return; }
    }
  };
  if (!input.noQuality) {
    if (week.kind === "load") {
      if (category === "I" && week.cap === "I") { if (input.loads >= 4 && week.runs >= 3 && input.loads % 2 === 0) place([input.loads % 4 === 0 ? "strides" : "fartlek"]); }
      else if (!established) place([(ladder.strides ?? 0) === 0 ? "strides" : "fartlek", "strides"]);
      else {
        const phase = input.phase === "specific" || input.phase === "build" ? input.phase : "base", list = ROTATION[phase][goal], want = list[input.back % list.length];
        place([want, ...(want === "longRace" ? ["longFast" as const, "race" as const] : []), "threshold", "fartlek", "strides"]);
      }
    } else if (category !== "I" || input.loads >= 6) {
      // Lighter weeks: a touch of speed only. The taper keeps one small race-specific session about ten days before the race.
      const small = week.kind === "taper" && established && category !== "I" && days.some((d) => gap(d, input.raceDay) >= 8);
      const date = pickDay();
      if (date && count > (longDay ? 1 : 0)) {
        const first = small ? sharpener(goal, pacing) : undefined, step = first && workOf(first) <= cap && minutesOf(first) <= room ? first : ladderOf("strides", goal, category, pacing)[week.kind === "taper" ? 0 : 1];
        if (minutesOf(step) <= room) quality = { ...step, date, family: familyOfUnit(step.id, step.key)! };
      }
    }
  }
  if (longDay) {
    if (longStep) units.push({ date: longDay, id: longStep.id, key: longStep.key, version: DEVELOPMENT_TEMPLATES_VERSION, reasons: [] });
    else { const v = longUnit(long, category); if (v) units.push({ date: longDay, id: v.id, key: v.key, ...(v.version ? { version: v.version } : {}), reasons: [] }); }
  }
  if (quality) units.push({ date: quality.date, id: quality.id, key: quality.key, version: DEVELOPMENT_TEMPLATES_VERSION, reasons: [] });
  if (week.kind === "load") for (const q of [quality, longStep]) if (q) { ladder[q.family] = (ladder[q.family] ?? 0) + 1; input.quality?.zones[zoneOfKey(q.key) ?? ""]?.steps.push({ minutes: workOf(q), each: eachOf(q) }); }
  // 3) Easy runs share the rest: shorter on the day after a demanding one, whole 5-minute steps, nothing above the week.
  const hard = new Set(units.map((u) => u.date)), free = days.filter((d) => !hard.has(d)), planned = units.reduce((s, u) => s + totalSeconds(variant(u.id, u.key, u.version).segments) / 60, 0);
  let budget = left - planned, n = Math.min(free.length, Math.max(0, count - units.length));
  while (n > 0 && budget / n < 20 - 1e-6) n -= 1;
  const picks = spread(free, n);
  // One easy run in the middle of the week is a little longer than the others, the one after a demanding day shorter.
  const medium = week.kind === "load" && long >= 60 && n >= 2 ? [...picks].filter((d) => !hard.has(pekiAddDays(d, -1)) && !hard.has(pekiAddDays(d, 1))).sort((a, b) => Math.abs(gap(b, longDay!)) - Math.abs(gap(a, longDay!)) || a.localeCompare(b))[0] : undefined;
  const weight = (d: string) => hard.has(pekiAddDays(d, -1)) ? 0.75 : d === medium ? 1.25 : 1;
  /** Short runs only in the last days before the race. */
  const raceMax = (d: string) => gap(d, input.raceDay) <= 3 ? 25 : gap(d, input.raceDay) <= 7 ? 40 : 99;
  const maxEasy = category === "I" ? 45 : category === "E" ? 75 : 90;
  const order = [...picks].sort((a, b) => weight(a) - weight(b) || a.localeCompare(b));
  let weights = order.reduce((s, d) => s + weight(d), 0);
  for (const [i, d] of order.entries()) {
    const rest = order.length - i - 1, raw = i === order.length - 1 ? budget : budget * weight(d) / weights;
    const minutes = Math.max(20, Math.min(maxEasy, raceMax(d), longDay ? Math.max(30, Math.floor(long * (long < 60 ? 1 : 0.8) / 5) * 5) : maxEasy, budget - 20 * rest, Math.floor((raw + 1.5) / 5) * 5));
    const m = Math.floor(minutes / 5) * 5, recovery = weight(d) < 1;
    const unit = m <= 25 && recovery ? { id: "W06", key: String(m) } : m <= 30 ? { id: "W04", key: String(m) } : m <= 60 ? { id: "W05", key: String(m) } : { id: "W33", key: `w5_e${m - 10}_c5`, version: DEVELOPMENT_TEMPLATES_VERSION };
    units.push({ date: d, ...unit, reasons: reduced(d) ? ["RECOVERY_REDUCE"] : [] });
    budget -= m; weights -= weight(d);
  }
  const stimulus = quality?.date ?? (longStep ? longDay : undefined);
  const work = week.kind === "load" ? Math.max(quality ? workOf(quality) : 0, longStep ? workOf(longStep) : 0) : 0;
  return { units: units.sort((a, b) => a.date.localeCompare(b.date)), work, ...(stimulus ? { quality: stimulus } : {}), ...(lifted && (quality || longStep) ? { lifted } : {}) };
}
const gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
/** The library long run of exactly these minutes (or the next shorter one). */
function longUnit(minutes: number, category: Category) {
  const list = [...longVariantsFine("E"), ...longVariantsFine("X")].filter((v) => category === "X" || v.id !== "W10");
  return list.filter((v) => v.seconds <= minutes * 60 + 1e-6).sort((a, b) => a.seconds - b.seconds || a.id.localeCompare(b.id)).at(-1);
}
