import type { GoalKey } from "./config.ts";
import type { Template, Variant } from "./library.ts";
import type { SciSegment } from "./types.ts";

/**
 * Units of the development plan (development.ts, approval-locked). Templates W25–W34 exist only in this library version.
 * Their variants are not a fixed list: the KEY itself describes the unit completely and `developmentVariant` rebuilds the
 * segments from it. So a stored unit is checked exactly like every other one (segments must equal the key), although the
 * seconds of a distance repetition depend on the runner's own pace.
 *
 * Key = tokens joined by "_":
 *   w12 / c10 / e25        warm-up / cool-down / easy running in minutes
 *   M10, T8 …              one continuous block in minutes
 *   6x400m126F.400m190     six repetitions of 400 m in 126 s, 400 m easy in 190 s between them
 *   5x180sF.120            five repetitions of 180 s, 120 s easy between them
 *   L60-120-60G.90         ladder of 60, 120 and 60 s with 90 s easy between them
 * Zones: F fast interval, G fast by feel (fartlek), T threshold, U tempo, M moderate, S strides, A/B/H/K race effort of
 * 5 km / 10 km / half marathon / marathon.
 */
export const DEVELOPMENT_TEMPLATES_VERSION = "s4-draft-1+dev-1";
type Zone = { zone: SciSegment["zone"]; rpe: [number, number] };
const ZONES: Record<string, Zone> = {
  F: { zone: "fastAerobic", rpe: [7, 8] }, G: { zone: "fastAerobic", rpe: [6, 7] }, T: { zone: "threshold", rpe: [6, 7] }, U: { zone: "threshold", rpe: [5, 6] },
  M: { zone: "moderate", rpe: [4, 5] }, S: { zone: "strides", rpe: [5, 6] },
  A: { zone: "racePace", rpe: [7, 8] }, B: { zone: "racePace", rpe: [6, 7] }, H: { zone: "racePace", rpe: [5, 6] }, K: { zone: "racePace", rpe: [4, 5] },
};
export const RACE_LETTER: Record<GoalKey, string> = { "5k": "A", "10k": "B", hm: "H", m: "K" };
const ALL: GoalKey[] = ["5k", "10k", "hm", "m"];
type Dev = Template & { /** Allowed zones of the work blocks. */ letters: string; needsReps?: boolean };
const t = (id: string, family: Template["family"], letters: string, load: Template["load"], qualityType: Template["qualityType"], en: string, de: string, pen: string, pde: string, minBase: Template["minBase"] = "E"): Dev =>
  ({ id, family, letters, minBase, phases: ["base", "build", "specific", "taper"], goals: ALL, load, ...(qualityType ? { qualityType } : {}), name: { en, de }, purpose: { en: pen, de: pde }, variants: [], startIndex: 0 });
export const DEVELOPMENT_TEMPLATES: readonly Dev[] = Object.freeze([
  t("W25", "aerobicIntervals", "F", "high", "fastAerobic", "Distance intervals", "Distanzintervalle", "Fast, even repetitions over a fixed distance; stop when the form breaks down.", "Schnelle, gleichmässige Wiederholungen über eine feste Distanz; aufhören, wenn die Technik nachlässt."),
  t("W26", "aerobicIntervals", "F", "high", "fastAerobic", "Time intervals", "Zeitintervalle", "Hard but controlled repetitions by time and feel.", "Harte, aber kontrollierte Wiederholungen nach Zeit und Gefühl."),
  t("W27", "aerobicIntervals", "G", "high", "fastAerobic", "Fartlek", "Fahrtspiel", "Playful change between faster and easy running, steered by feel.", "Spielerischer Wechsel zwischen zügigem und lockerem Laufen nach Gefühl.", "I"),
  t("W28", "threshold", "T", "high", "threshold", "Threshold blocks", "Schwellenblöcke", "Comfortably hard blocks that raise the pace you can hold for a long time.", "Angenehm harte Blöcke, die dein Dauertempo verbessern."),
  t("W29", "threshold", "U", "high", "threshold", "Tempo run", "Tempolauf", "One continuous, controlled and brisk block; not a race.", "Ein durchgehender, kontrolliert zügiger Abschnitt; kein Rennen."),
  t("W30", "progression", "MT", "demanding", "moderate", "Build-up run", "Steigerungslauf", "Start easy, continue moderately and finish in control a little faster.", "Locker beginnen, moderat weiterlaufen und kontrolliert etwas schneller beenden."),
  t("W31", "racePace", "ABHK", "high", "racePace", "Race-pace blocks", "Renntempo-Blöcke", "Practise the effort of your race in manageable portions.", "Das Tempo deines Rennens in gut machbaren Portionen üben."),
  t("W32", "longEasy", "KHBAMU", "demanding", undefined, "Long run with faster sections", "Langer Lauf mit schnelleren Abschnitten", "Endurance for the race: faster sections inside an otherwise easy long run.", "Ausdauer für das Rennen: schnellere Abschnitte in einem sonst lockeren langen Lauf."),
  t("W33", "easy", "", "low", undefined, "Extended easy run", "Ausgedehnter lockerer Lauf", "A longer easy run during the week that adds endurance without speed.", "Ein längerer lockerer Lauf unter der Woche für mehr Ausdauer ohne Tempo."),
  t("W34", "strides", "S", "demanding", "strides", "Easy run with strides", "Lockerer Lauf mit Steigerungen", "Easy running with short, relaxed accelerations for form.", "Lockeres Laufen mit kurzen, entspannten Steigerungen für die Technik.", "I"),
]);
const byId = new Map(DEVELOPMENT_TEMPLATES.map((x) => [x.id, x]));
export const isDevelopmentTemplate = (id: string) => byId.has(id);
export const developmentTemplate = (id: string): Template | undefined => byId.get(id);

const EDGE = /^([wce])(\d{1,3})$/, BLOCK = /^([A-Z])(\d{1,3})$/, REPS = /^(\d{1,2})x(?:(\d{3,5})m)?(\d{2,4})(s?)([A-Z])\.(?:(\d{2,4})m)?(\d{2,3})$/, LADDER = /^L(\d{2,3}(?:-\d{2,3}){2,8})([A-Z])\.(\d{2,3})$/;
/** Segments of a key; undefined for every key this library would not write itself (fail-closed). */
export function developmentSegments(id: string, key: string): SciSegment[] | undefined {
  const def = byId.get(id);
  if (!def || typeof key !== "string" || key.length > 80) return undefined;
  const out: SciSegment[] = [];
  const work = (letter: string, seconds: number, rep: number, meters?: number): boolean => {
    if (!def.letters.includes(letter)) return false;
    out.push({ part: "work", seconds, zone: ZONES[letter].zone, rpe: ZONES[letter].rpe, rep, ...(meters ? { meters } : {}) });
    return true;
  };
  const rest = (seconds: number, meters?: number) => out.push({ part: "recover", seconds, zone: "easy", rpe: [1, 3], ...(meters ? { meters } : {}) });
  for (const token of key.split("_")) {
    let m: RegExpExecArray | null;
    if ((m = EDGE.exec(token))) {
      const seconds = Number(m[2]) * 60;
      if (!seconds) return undefined;
      out.push(m[1] === "e" ? { part: "easy", seconds, zone: "easy", rpe: [2, 3] } : { part: m[1] === "w" ? "warmup" : "cooldown", seconds, zone: "easy", rpe: m[1] === "w" ? [2, 3] : [1, 3] });
    } else if ((m = BLOCK.exec(token))) {
      if (!Number(m[2]) || !work(m[1], Number(m[2]) * 60, 1)) return undefined;
    } else if ((m = REPS.exec(token))) {
      const n = Number(m[1]), meters = m[2] ? Number(m[2]) : undefined, seconds = Number(m[3]);
      // A distance repetition carries its distance, a time repetition the "s": never both, never neither.
      if (n < 2 || n > 20 || Boolean(meters) === (m[4] === "s") || (meters && (seconds * 1000 / meters < 120 || seconds * 1000 / meters > 900))) return undefined;
      for (let i = 1; i <= n; i += 1) { if (!work(m[5], seconds, i, meters)) return undefined; if (i < n) rest(Number(m[7]), m[6] ? Number(m[6]) : undefined); }
    } else if ((m = LADDER.exec(token))) {
      const steps = m[1].split("-").map(Number);
      for (const [i, seconds] of steps.entries()) { if (!work(m[2], seconds, i + 1)) return undefined; if (i < steps.length - 1) rest(Number(m[3])); }
    } else return undefined;
  }
  // A quality template without its quality part is no such session.
  if (def.letters.length && !out.some((s) => s.part === "work")) return undefined;
  const total = out.reduce((s, x) => s + x.seconds, 0);
  return out.length && out.length <= 60 && total >= 600 && total <= 180 * 60 ? out : undefined;
}
export function developmentVariant(id: string, key: string): Variant | undefined {
  const segments = developmentSegments(id, key);
  return segments ? { key, segments } : undefined;
}
