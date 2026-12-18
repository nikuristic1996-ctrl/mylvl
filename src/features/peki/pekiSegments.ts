import type { PekiPaceRecommendations } from "../../../shared/domain/peki/pekiPace.ts";
import { activeSegments, type PekiSegmentZone, type PekiWorkoutSegment } from "../../../shared/domain/peki/pekiWorkoutLibrary.ts";
import { formatLocaleNumber } from "../../i18n/i18n.ts";
import { formatPaceSeconds } from "./pekiDisplay.ts";

type Locale = "de" | "en";
const ZONE: Record<Locale, Record<PekiSegmentZone, string>> = {
  en: { recovery: "very easy", easy: "easy", long: "easy", steady: "steady", tempo: "threshold effort", interval: "interval effort", race: "race effort", strides: "strides", fartlek: "faster surges" },
  de: { recovery: "sehr locker", easy: "locker", long: "locker", steady: "zügig", tempo: "Schwellenbelastung", interval: "Intervallbelastung", race: "Wettkampfbelastung", strides: "Steigerungen", fartlek: "schnellere Abschnitte" },
};
const PART: Record<Locale, { warmup: string; cooldown: string; recovery: string; inside: string; seconds: string; adapted: string }> = {
  en: { warmup: "warm-up", cooldown: "cool-down", recovery: "easy jog between repeats", inside: "within the easy part", seconds: "s",
    adapted: "Adapted: run this session easy. The original structure no longer applies." },
  de: { warmup: "Einlaufen", cooldown: "Auslaufen", recovery: "lockeres Traben zwischen den Wiederholungen", inside: "im lockeren Teil", seconds: "s",
    adapted: "Angepasst: diese Einheit locker laufen. Die ursprüngliche Struktur gilt nicht mehr." },
};

export type SegmentLine = { text: string; rpe: string; pace: string | null };
const km = (value: number) => formatLocaleNumber(value, { maximumFractionDigits: 1 }) + " km";

/**
 * Localized steps of an engine 1.2.0 session (warm-up, work, recovery, cool-down). A pace band is added only
 * for zones the pace model estimated; strides and fartlek stay effort-only. Returns null for older plans, and
 * `adapted` when an adaptation turned the session into easy running.
 */
export function segmentLines(
  workout: { distanceKm: number; effort: string; segments?: PekiWorkoutSegment[] },
  locale: Locale,
  paces: PekiPaceRecommendations | null,
): { lines: SegmentLine[]; adapted: false } | { lines: null; adapted: true; note: string } | null {
  if (!workout.segments?.length) return null;
  const segments = activeSegments(workout);
  if (!segments) return { lines: null, adapted: true, note: PART[locale].adapted };
  const band = (zone: PekiSegmentZone) => {
    if (paces?.status !== "estimated" || zone === "strides" || zone === "fartlek") return null;
    const pace = paces.zones.find((entry) => entry.id === zone)?.pace;
    return pace ? `${formatPaceSeconds(pace.minSecondsPerKm)}–${formatPaceSeconds(pace.maxSecondsPerKm)} min/km` : null;
  };
  const words = PART[locale], zones = ZONE[locale];
  return {
    adapted: false,
    lines: segments.map((segment) => {
      if (segment.distanceKm === 0 && segment.durationSeconds) {
        return { text: `${segment.repetitions ?? 1} × ${segment.durationSeconds} ${words.seconds} ${zones[segment.zone]} ${words.inside}`, rpe: segment.rpe, pace: null };
      }
      const reps = segment.repetitions && segment.repetitions > 1 ? `${segment.repetitions} × ` : "";
      const label = segment.part === "warmup" ? words.warmup : segment.part === "cooldown" ? words.cooldown : segment.part === "recovery" ? words.recovery : zones[segment.zone];
      return { text: `${reps}${km(segment.distanceKm)} ${label}`, rpe: segment.rpe, pace: segment.part === "work" || segment.part === "main" ? band(segment.zone) : null };
    }),
  };
}
