import { SCIENTIFIC_TEMPLATES_VERSION, SCIENTIFIC_TEMPLATES_VERSION_P2, type GoalKey } from "./config.ts";
import { DEVELOPMENT_TEMPLATES_VERSION, developmentTemplate, developmentVariant, isDevelopmentTemplate } from "./developmentLibrary.ts";
import type { LoadClass, SciPhase, SciSegment } from "./types.ts";

/**
 * S4 §4 workout library: 24 H templates (W01–W24) plus the parametrised W21-X variant of W21.
 * Every template is composed deterministically from segments in seconds; the total and the demanding main work are
 * computed from the segments, never typed in by hand. Repetition blocks have n work segments and n−1 recoveries
 * (S4 §3.1); only the walk-run templates W02/W03 have a walk break after every block, including the last one.
 * Values are start examples and dose steps of S4 (H candidates), not minimum doses and not validated prescriptions.
 */
export type Family = "rest" | "walkRun" | "easy" | "recovery" | "longEasy" | "strides" | "threshold" | "aerobicIntervals" | "racePace" | "progression" | "race";
export type QualityType = "threshold" | "fastAerobic" | "racePace" | "moderate" | "strides";
export type Variant = { key: string; segments: SciSegment[] };
export type Template = {
  id: string; family: Family; minBase: "I" | "E" | "X"; phases: SciPhase[]; goals: GoalKey[];
  load: LoadClass; qualityType?: QualityType;
  /** Never the first quality test (S4 §5.3: W20/W21 only for quality-tolerant E/X). */
  requiresToleratedQuality?: boolean;
  /** Race-pace templates need a suitable same-distance reference (C06). */
  requiresRaceReference?: GoalKey;
  name: { en: string; de: string };
  purpose: { en: string; de: string };
  variants: Variant[];
  /** Index of the S4 start example inside `variants`. */
  startIndex: number;
};

const M = 60;
const seg = (part: SciSegment["part"], minutes: number, zone: SciSegment["zone"], rpe: [number, number]): SciSegment => ({ part, seconds: Math.round(minutes * M), zone, rpe });
const wu = (minutes: number) => seg("warmup", minutes, "easy", [2, 3]);
const cd = (minutes: number) => seg("cooldown", minutes, "easy", [2, 3]);
const easy = (minutes: number, rpe: [number, number] = [2, 3]) => seg("easy", minutes, "easy", rpe);
/** n work segments with n−1 recoveries (S4 §3.1). */
function reps(n: number, workMinutes: number, recoverMinutes: number, zone: SciSegment["zone"], rpe: [number, number]): SciSegment[] {
  const out: SciSegment[] = [];
  for (let i = 1; i <= n; i += 1) {
    out.push({ ...seg("work", workMinutes, zone, rpe), rep: i });
    if (i < n) out.push(seg("recover", recoverMinutes, "easy", [1, 3]));
  }
  return out;
}
/** Walk-run: walk after every jog block, including the last one (S4 §4.1 Spezifik W02/W03). */
function walkRun(blocks: number, jogMinutes: number, walkMinutes: number): SciSegment[] {
  const out: SciSegment[] = [seg("walk", 5, "walk", [1, 2])];
  for (let i = 1; i <= blocks; i += 1) {
    out.push({ ...seg("work", jogMinutes, "easy", [2, 3]), rep: i });
    out.push(seg("walk", walkMinutes, "walk", [1, 2]));
  }
  out.push(seg("walk", 5, "walk", [1, 2]));
  return out;
}
const easyRun = (mainMinutes: number, edge = 5): SciSegment[] => [seg("warmup", edge, "easy", [1, 2]), easy(mainMinutes), seg("cooldown", edge, "easy", [1, 2])];
const ALL: GoalKey[] = ["5k", "10k", "hm", "m"];
const v = (key: string, segments: SciSegment[]): Variant => ({ key, segments });

export const TEMPLATES: readonly Template[] = Object.freeze([
  { id: "W01", family: "rest", minBase: "I", phases: ["base", "build", "specific", "taper", "race"], goals: ALL, load: "none",
    name: { en: "Rest day", de: "Ruhetag" }, purpose: { en: "Recovery is part of the plan; no replacement session is required.", de: "Erholung gehört zum Plan; keine Ersatzeinheit nötig." },
    variants: [v("rest", [])], startIndex: 0 },
  { id: "W02", family: "walkRun", minBase: "I", phases: ["base"], goals: ALL, load: "low",
    name: { en: "Walk-run 1/2", de: "Gehen-Laufen 1/2" }, purpose: { en: "Gentle start: short easy jogging blocks with walk breaks.", de: "Sanfter Einstieg: kurze lockere Laufblöcke mit Gehpausen." },
    variants: [v("5x1/2", walkRun(5, 1, 2)), v("6x1/2", walkRun(6, 1, 2))], startIndex: 0 },
  { id: "W03", family: "walkRun", minBase: "I", phases: ["base"], goals: ALL, load: "low",
    name: { en: "Walk-run 2/1", de: "Gehen-Laufen 2/1" }, purpose: { en: "Longer jogging blocks after a tolerated W02; reached through an intermediate step.", de: "Längere Laufblöcke nach vertragenem W02; nur über eine Zwischenstufe." },
    variants: [v("5x1.5/1.5", walkRun(5, 1.5, 1.5)), v("5x2/1", walkRun(5, 2, 1))], startIndex: 1 },
  { id: "W04", family: "easy", minBase: "I", phases: ["base", "build", "specific", "taper"], goals: ALL, load: "low",
    name: { en: "Short easy run", de: "Kurzer lockerer Lauf" }, purpose: { en: "Easy, conversational running.", de: "Lockeres Laufen im Plaudertempo." },
    variants: [v("20", easyRun(10)), v("25", easyRun(15)), v("30", easyRun(20))], startIndex: 1 },
  { id: "W05", family: "easy", minBase: "E", phases: ["base", "build", "specific", "taper"], goals: ALL, load: "low",
    name: { en: "Easy run", de: "Lockerer Lauf" }, purpose: { en: "Repeatable easy running that leaves room to recover.", de: "Wiederholbares lockeres Laufen mit Raum für Erholung." },
    variants: [v("30", easyRun(20)), v("35", easyRun(25)), v("40", easyRun(30)), v("45", easyRun(35)), v("50", easyRun(40)), v("55", easyRun(45)), v("60", easyRun(50))], startIndex: 2 },
  { id: "W06", family: "recovery", minBase: "E", phases: ["build", "specific", "taper"], goals: ALL, load: "low",
    name: { en: "Recovery run", de: "Erholungslauf" }, purpose: { en: "Very easy movement after a demanding day; optional when tired.", de: "Sehr lockere Bewegung nach einem anspruchsvollen Tag; bei Müdigkeit optional." },
    variants: [v("20", [seg("warmup", 5, "easy", [1, 2]), easy(10, [1, 2]), seg("cooldown", 5, "easy", [1, 2])]),
      v("25", [seg("warmup", 5, "easy", [1, 2]), easy(15, [1, 2]), seg("cooldown", 5, "easy", [1, 2])])], startIndex: 0 },
  { id: "W07", family: "longEasy", minBase: "I", phases: ["base"], goals: ALL, load: "demanding",
    name: { en: "Longer easy run", de: "Längerer lockerer Lauf" }, purpose: { en: "Build endurance in small steps within your tolerated duration.", de: "Ausdauer in kleinen Schritten innerhalb der vertragenen Dauer aufbauen." },
    variants: [30, 35, 40, 45].map((t) => v(String(t), easyRun(t - 10))), startIndex: 1 },
  { id: "W08", family: "longEasy", minBase: "E", phases: ["base", "build", "taper"], goals: ALL, load: "demanding",
    name: { en: "Long easy run", de: "Langer lockerer Lauf" }, purpose: { en: "Endurance at an easy, conversational effort.", de: "Ausdauer bei lockerer Anstrengung im Plaudertempo." },
    variants: [50, 55, 60, 65, 70, 75].map((t) => v(String(t), easyRun(t - 10))), startIndex: 1 },
  { id: "W09", family: "longEasy", minBase: "E", phases: ["build", "specific", "taper"], goals: ALL, load: "demanding",
    name: { en: "Long run", de: "Langer Lauf" }, purpose: { en: "Specific endurance within your personal time and distance caps.", de: "Spezifische Ausdauer innerhalb deiner persönlichen Zeit- und Distanzdeckel." },
    variants: [80, 85, 90, 95, 100, 105, 110, 115, 120, 125, 130, 135, 140, 145, 150].map((t) => v(String(t), [seg("warmup", 10, "easy", [1, 2]), easy(t - 20), seg("cooldown", 10, "easy", [1, 2])])), startIndex: 2 },
  { id: "W10", family: "longEasy", minBase: "X", phases: ["build", "specific", "taper"], goals: ["hm", "m"], load: "demanding",
    name: { en: "Long run (experienced)", de: "Langer Lauf (erfahren)" }, purpose: { en: "Long endurance for a confirmed specific long-run base.", de: "Lange Ausdauer bei bestätigter spezifischer Langstreckenbasis." },
    variants: [110, 115, 120, 125, 130, 135, 140, 145, 150, 155, 160, 165, 170, 175, 180].map((t) => v(String(t), [seg("warmup", 10, "easy", [1, 2]), easy(t - 20), seg("cooldown", 10, "easy", [1, 2])])), startIndex: 2 },
  { id: "W11", family: "strides", minBase: "E", phases: ["base", "build", "specific", "taper"], goals: ALL, load: "demanding", qualityType: "strides",
    name: { en: "Easy run with strides", de: "Lockerer Lauf mit Steigerungen" }, purpose: { en: "Controlled accelerations for form; never sprints.", de: "Kontrollierte Steigerungen für die Technik; keine Sprints." },
    variants: [v("4x15s", [easy(10), ...reps(4, 0.25, 1.25, "strides", [5, 6]), easy(10)]), v("5x15s", [easy(10), ...reps(5, 0.25, 1.25, "strides", [5, 6]), easy(10)])], startIndex: 0 },
  { id: "W12", family: "threshold", minBase: "E", phases: ["build", "specific"], goals: ALL, load: "high", qualityType: "threshold",
    name: { en: "Continuous threshold run", de: "Kontinuierlicher Schwellenlauf" }, purpose: { en: "Controlled, comfortably hard running; not a race.", de: "Kontrolliert zügiges Laufen; kein Rennen." },
    variants: [8, 10, 12, 14, 16, 18, 20].map((w) => v(String(w), [wu(10), { ...seg("work", w, "threshold", [6, 7]), rep: 1 }, cd(10)])), startIndex: 0 },
  { id: "W13", family: "threshold", minBase: "E", phases: ["build", "specific"], goals: ALL, load: "high", qualityType: "threshold",
    name: { en: "Threshold intervals", de: "Schwellenintervalle" }, purpose: { en: "Comfortably hard repeats with easy recoveries.", de: "Zügige Wiederholungen mit lockeren Pausen." },
    variants: [v("2x3", [wu(10), ...reps(2, 3, 2, "threshold", [6, 7]), cd(10)]), v("3x3", [wu(10), ...reps(3, 3, 2, "threshold", [6, 7]), cd(10)]), v("4x3", [wu(10), ...reps(4, 3, 2, "threshold", [6, 7]), cd(10)])], startIndex: 1 },
  { id: "W14", family: "threshold", minBase: "X", phases: ["build", "specific"], goals: ["5k", "10k", "hm", "m"], load: "high", qualityType: "threshold", requiresToleratedQuality: true,
    name: { en: "Long threshold intervals", de: "Lange Schwellenintervalle" }, purpose: { en: "Longer threshold repeats after well-tolerated W13 steps.", de: "Längere Schwellenblöcke nach gut vertragenen W13-Stufen." },
    variants: [v("3x6", [wu(12), ...reps(3, 6, 2, "threshold", [6, 7]), cd(10)]), v("4x6", [wu(12), ...reps(4, 6, 2, "threshold", [6, 7]), cd(10)])], startIndex: 0 },
  { id: "W15", family: "aerobicIntervals", minBase: "E", phases: ["build", "specific"], goals: ALL, load: "high", qualityType: "fastAerobic",
    name: { en: "Short aerobic intervals", de: "Kurze aerobe Intervalle" }, purpose: { en: "Short controlled repeats; not sprint intervals.", de: "Kurze kontrollierte Wiederholungen; keine Sprintintervalle." },
    variants: [6, 7, 8].map((n) => v(n + "x30s", [wu(10), ...reps(n, 0.5, 1.5, "fastAerobic", [6, 7]), cd(10)])), startIndex: 0 },
  { id: "W16", family: "aerobicIntervals", minBase: "E", phases: ["build", "specific"], goals: ALL, load: "high", qualityType: "fastAerobic",
    name: { en: "Aerobic intervals", de: "Aerobe Intervalle" }, purpose: { en: "Hard but controlled repeats with equal effort.", de: "Harte, aber kontrollierte Wiederholungen mit gleicher Anstrengung." },
    variants: [v("4x2", [wu(10), ...reps(4, 2, 2, "fastAerobic", [7, 8]), cd(10)]), v("5x2", [wu(10), ...reps(5, 2, 2, "fastAerobic", [7, 8]), cd(10)]), v("4x2.5", [wu(10), ...reps(4, 2.5, 2, "fastAerobic", [7, 8]), cd(10)])], startIndex: 0 },
  { id: "W17", family: "aerobicIntervals", minBase: "X", phases: ["build", "specific"], goals: ALL, load: "high", qualityType: "fastAerobic", requiresToleratedQuality: true,
    name: { en: "Longer aerobic intervals", de: "Längere aerobe Intervalle" }, purpose: { en: "For proven tolerance of medium stimuli only.", de: "Nur bei nachgewiesener Verträglichkeit mittlerer Reize." },
    variants: [v("4x3", [wu(12), ...reps(4, 3, 2.5, "fastAerobic", [7, 8]), cd(10)]), v("5x3", [wu(12), ...reps(5, 3, 2.5, "fastAerobic", [7, 8]), cd(10)])], startIndex: 0 },
  { id: "W18", family: "racePace", minBase: "E", phases: ["specific", "taper"], goals: ["5k"], load: "high", qualityType: "racePace", requiresRaceReference: "5k",
    name: { en: "5 km pace segments", de: "5-km-Tempoabschnitte" }, purpose: { en: "Current 5 km effort in manageable portions.", de: "Aktuelles 5-km-Tempo in kontrollierbaren Portionen." },
    variants: [v("4x2", [wu(10), ...reps(4, 2, 2, "racePace", [7, 8]), cd(10)]), v("5x2", [wu(10), ...reps(5, 2, 2, "racePace", [7, 8]), cd(10)])], startIndex: 0 },
  { id: "W19", family: "racePace", minBase: "E", phases: ["specific", "taper"], goals: ["10k"], load: "high", qualityType: "racePace", requiresRaceReference: "10k",
    name: { en: "10 km pace segments", de: "10-km-Tempoabschnitte" }, purpose: { en: "Current 10 km effort in controlled blocks.", de: "Aktuelles 10-km-Tempo in kontrollierten Blöcken." },
    variants: [v("3x4", [wu(10), ...reps(3, 4, 2, "racePace", [6, 7]), cd(10)]), v("4x4", [wu(10), ...reps(4, 4, 2, "racePace", [6, 7]), cd(10)])], startIndex: 0 },
  { id: "W20", family: "racePace", minBase: "E", phases: ["specific"], goals: ["hm"], load: "high", qualityType: "racePace", requiresToleratedQuality: true, requiresRaceReference: "hm",
    name: { en: "Half-marathon pace segments", de: "HM-Tempoabschnitte" }, purpose: { en: "Estimated sustainable HM effort; never a first quality test.", de: "Geschätztes nachhaltiges HM-Tempo; nie erster Qualitätstest." },
    variants: [v("2x8", [wu(10), ...reps(2, 8, 3, "racePace", [5, 6]), cd(10)]), v("2x9", [wu(10), ...reps(2, 9, 3, "racePace", [5, 6]), cd(10)])], startIndex: 0 },
  { id: "W21", family: "racePace", minBase: "E", phases: ["specific"], goals: ["m"], load: "high", qualityType: "racePace", requiresToleratedQuality: true, requiresRaceReference: "m",
    name: { en: "Marathon effort segments", de: "Marathon-Anstrengungsabschnitte" }, purpose: { en: "Controlled marathon effort; only for quality-tolerant runners.", de: "Kontrollierte Marathon-Anstrengung; nur bei Qualitätsverträglichkeit." },
    variants: [v("2x10", [wu(10), ...reps(2, 10, 3, "racePace", [4, 5]), cd(10)]),
      /** W21-X (S4 §4.4): long-run variant, replaces the normal long run or the separate quality in that week, never both. */
      v("X-2x10-in-long", [seg("warmup", 10, "easy", [1, 2]), easy(40), ...reps(2, 10, 5, "racePace", [4, 5]), easy(40), cd(10)])], startIndex: 0 },
  { id: "W22", family: "progression", minBase: "E", phases: ["base", "build", "specific"], goals: ALL, load: "demanding", qualityType: "moderate",
    name: { en: "Progression run", de: "Progressionslauf" }, purpose: { en: "Finish a few minutes moderately while staying in control.", de: "Einige Minuten moderat beenden und kontrolliert bleiben." },
    variants: [v("5", [seg("warmup", 5, "easy", [1, 2]), easy(20), { ...seg("work", 5, "moderate", [4, 5]), rep: 1 }, seg("cooldown", 5, "easy", [1, 2])]),
      v("7", [seg("warmup", 5, "easy", [1, 2]), easy(18), { ...seg("work", 7, "moderate", [4, 5]), rep: 1 }, seg("cooldown", 5, "easy", [1, 2])])], startIndex: 0 },
  { id: "W23", family: "progression", minBase: "X", phases: ["build", "specific"], goals: ALL, load: "high", qualityType: "threshold", requiresToleratedQuality: true,
    name: { en: "Fast progression run", de: "Zügiger Progressionslauf" }, purpose: { en: "Gradually faster finish up to controlled threshold effort.", de: "Zunehmend zügiger bis kontrollierte Schwellenanstrengung." },
    variants: [v("8", [wu(10), easy(15), { ...seg("work", 8, "threshold", [5, 7]), rep: 1 }, cd(10)]), v("10", [wu(10), easy(13), { ...seg("work", 10, "threshold", [5, 7]), rep: 1 }, cd(10)])], startIndex: 0 },
  { id: "W24", family: "race", minBase: "I", phases: ["race"], goals: ALL, load: "high",
    name: { en: "Race", de: "Wettkampf" }, purpose: { en: "Your target event. No finish time is calculated or guaranteed.", de: "Dein Zielevent. Keine Zielzeit wird berechnet oder garantiert." },
    variants: [v("race", [{ part: "event", seconds: 0, zone: "race", rpe: [7, 10] }])], startIndex: 0 },
] as Template[]);

export const TEMPLATE_IDS = TEMPLATES.map((t) => t.id);
export function template(id: string): Template {
  const found = TEMPLATES.find((t) => t.id === id) ?? developmentTemplate(id);
  if (!found) throw new Error("Unknown template " + id);
  return found;
}
export function variant(id: string, key: string, templateVersion: string = SCIENTIFIC_TEMPLATES_VERSION): Variant {
  const found = findVariant(id, key, templateVersion);
  if (!found) throw new Error("Unknown variant " + id + "/" + key);
  return found;
}

/** A stored variant by its key. Development units (developmentLibrary.ts) are rebuilt from the key itself. */
export const findVariant = (id: string, key: string, templateVersion: string): Variant | undefined =>
  isDevelopmentTemplate(id) || templateVersion === DEVELOPMENT_TEMPLATES_VERSION ? (templateVersion === DEVELOPMENT_TEMPLATES_VERSION ? developmentVariant(id, key) : undefined)
    : variantsOf(id, templateVersion).find((item) => item.key === key);

/**
 * Package 2B (SW-P2-09): fine W07 variants of library version SCIENTIFIC_TEMPLATES_VERSION_P2 – whole minutes between
 * the existing 5-min variants (31–34, 36–39, 41–44), composed exactly like W07 (5 min in, main part, 5 min out). The
 * regular planner never selects them; only a confirmed beginner step with the open SW-P2-09 option does.
 * Load model stage 2 (E3): the same version holds whole-minute variants of W08, W09 and W10 for confirmed Package 3
 * doses; they close the gaps between the templates (46–49, 76–79 min) and are composed like their template.
 */
export const FINE_LONG_RUN_VARIANTS: readonly Variant[] = Object.freeze(
  [31, 32, 33, 34, 36, 37, 38, 39, 41, 42, 43, 44].map((t) => v(String(t), easyRun(t - 10))));
const longEdge = (t: number) => [seg("warmup", 10, "easy", [1, 2]), easy(t - 20), seg("cooldown", 10, "easy", [1, 2])];
const fineRange = (from: number, to: number, build: (t: number) => SciSegment[]): Variant[] =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((t) => t % 5 !== 0).map((t) => v(String(t), build(t)));
const FINE_VARIANTS: Readonly<Record<string, readonly Variant[]>> = Object.freeze({
  W07: FINE_LONG_RUN_VARIANTS, W08: fineRange(46, 79, (t) => easyRun(t - 10)), W09: fineRange(81, 149, longEdge), W10: fineRange(111, 179, longEdge),
});
/** Variants of a template in a library version; unknown versions have none (fail-closed). */
export function variantsOf(id: string, templateVersion: string = SCIENTIFIC_TEMPLATES_VERSION): Variant[] {
  const base = template(id).variants;
  if (templateVersion === SCIENTIFIC_TEMPLATES_VERSION) return base;
  if (templateVersion === SCIENTIFIC_TEMPLATES_VERSION_P2) {
    return FINE_VARIANTS[id] ? [...base, ...FINE_VARIANTS[id]].sort((a, b) => totalSeconds(a.segments) - totalSeconds(b.segments)) : base;
  }
  return [];
}
export const totalSeconds = (segments: SciSegment[]) => segments.reduce((sum, item) => sum + item.seconds, 0);
const DEMANDING_ZONES = new Set<SciSegment["zone"]>(["threshold", "fastAerobic", "racePace", "moderate", "strides"]);
/** Demanding main work (S4 §5.3): threshold, fast aerobic, race pace, moderate and strides work segments. */
export const workSeconds = (segments: SciSegment[]) => segments.filter((s) => s.part === "work" && DEMANDING_ZONES.has(s.zone)).reduce((sum, s) => sum + s.seconds, 0);
/** Seconds of jogging inside walk-run templates (walk minutes are not running). */
export const jogSeconds = (segments: SciSegment[]) => segments.filter((s) => s.part === "work" && s.zone === "easy").reduce((sum, s) => sum + s.seconds, 0);
export const typedWorkSeconds = (segments: SciSegment[], zone: SciSegment["zone"]) => segments.filter((s) => s.part === "work" && s.zone === zone).reduce((sum, s) => sum + s.seconds, 0);
export const isQualityTemplate = (t: Template) => t.qualityType !== undefined;
/**
 * Long-run variants (W07–W10) ordered by duration. E starts at W07 when its recent longest run is below 50 min (no
 * long run would exist otherwise), then W08/W09; X uses W10 from 110 min.
 */
export function longVariants(level: "I" | "E" | "X") {
  const all = (id: string) => template(id).variants.map((item) => ({ id, key: item.key, seconds: totalSeconds(item.segments) }));
  const list = level === "I" ? all("W07") : level === "E" ? [...all("W07"), ...all("W08"), ...all("W09")]
    : [...all("W08"), ...all("W09").filter((item) => item.seconds < 110 * 60), ...all("W10")];
  return list.sort((a, b) => a.seconds - b.seconds);
}
/** Package 2B (SW-P2-09): W07 variants of the fine library version, ordered by duration, tagged with their version. */
export function longVariantsP2() {
  return variantsOf("W07", SCIENTIFIC_TEMPLATES_VERSION_P2).map((item) => ({ id: "W07", key: item.key, seconds: totalSeconds(item.segments), version: SCIENTIFIC_TEMPLATES_VERSION_P2 }))
    .sort((a, b) => a.seconds - b.seconds);
}
/** Load model stage 2 (E3): long-run units of a level in whole minutes; the regular 5-min units keep their version. */
export function longVariantsFine(level: "I" | "E" | "X"): Array<{ id: string; key: string; seconds: number; version?: string }> {
  const regular = longVariants(level);
  const ids = level === "I" ? ["W07"] : level === "E" ? ["W07", "W08", "W09"] : ["W08", "W09", "W10"];
  const fine = ids.flatMap((id) => (FINE_VARIANTS[id] ?? []).map((item) => ({ id, key: item.key, seconds: totalSeconds(item.segments), version: SCIENTIFIC_TEMPLATES_VERSION_P2 })))
    .filter((item) => item.seconds >= regular[0].seconds && (level !== "X" || (item.id === "W09" ? item.seconds < 110 * 60 : true)));
  return [...regular, ...fine].sort((a, b) => a.seconds - b.seconds);
}
/** RPE range of a whole session (max over its segments). */
export function sessionRpe(segments: SciSegment[]): [number, number] {
  if (!segments.length) return [0, 0];
  const work = segments.filter((s) => s.part === "work" || s.part === "event");
  const pick = work.length ? work : segments;
  return [Math.min(...pick.map((s) => s.rpe[0])), Math.max(...pick.map((s) => s.rpe[1]))];
}
