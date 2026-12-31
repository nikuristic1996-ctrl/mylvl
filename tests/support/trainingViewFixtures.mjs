// Synthetic sessions for the training view. The structures come from the real libraries; no personal data.
import { template, totalSeconds, variantsOf, workSeconds } from "../../shared/domain/peki/scientific/library.ts";
import { developmentSegments } from "../../shared/domain/peki/scientific/developmentLibrary.ts";
import { estimateSegments, trainingPacing } from "../../shared/domain/peki/scientific/trainingPace.ts";

const pacing = trainingPacing({ goalKm: 42.195, today: "2027-03-01", performances: [{ distanceKm: 10, timeMinutes: 50, date: "2027-02-15", recorded: true, race: true }], runs: [], category: "E" });
/** Paces of a synthetic runner (10 km in 50:00, two weeks ago). */
export const PACES = { zones: pacing.zones, race: pacing.race.band, rough: false };
const familyKind = (t) => t.family === "race" ? "race" : t.family === "longEasy" ? "long" : t.qualityType ? "quality" : "easy";
export function unit(templateId, key, extra = {}) {
  const t = template(templateId), segments = developmentSegments(templateId, key) ?? variantsOf(templateId).find((v) => v.key === key)?.segments;
  if (!segments) throw new Error(`Unknown session ${templateId}/${key}`);
  const seconds = totalSeconds(segments), kind = familyKind(t), hard = segments.filter((s) => s.part === "work"), rpe = (hard.length ? hard : segments).reduce((a, s) => [Math.min(a[0], s.rpe[0]), Math.max(a[1], s.rpe[1])], [10, 0]);
  return { id: `${templateId}-${key}`, date: "2027-03-02", week: 1, kind, title: t.name.en, distanceKm: kind === "race" ? 10 : estimateSegments(PACES, templateId, segments).km, durationMinutes: kind === "race" ? undefined : seconds / 60,
    structure: "", effort: `CP-RPE ${rpe[0]}–${rpe[1]}`, purpose: t.purpose.en, status: "planned",
    scientific: { templateId, templateVersion: "test", variant: key, durationSeconds: seconds, segments, qualityWorkSeconds: workSeconds(segments), load: "low", status: "active", reasonCodes: [], rpe: { min: rpe[0], max: rpe[1], scale: "cp-0-10-v1" } }, ...extra };
}
/** The sessions named in the order of the training view, plus the remaining kinds. */
export const SESSIONS = {
  easy: unit("W05", "40"), recovery: unit("W06", "20"), long: unit("W09", "90"),
  "5x400": unit("W25", "w12_5x400m108F.200m90_c10"), "8x400": unit("W25", "w12_8x400m108F.200m90_c10"), "4x800": unit("W25", "w15_4x800m222F.400m160_c10"),
  "3x3min": unit("W13", "3x3"), "2x12min": unit("W28", "w12_2x720sT.180_c10"), tempo25: unit("W29", "w12_U25_c10"),
  fartlek: unit("W27", "w10_L60-120-180-120-60G.90_c10"), longMarathon: unit("W32", "e40_2x900sK.300_e20"),
  strides: unit("W34", "e25_4x20sS.70_e10"), racePace: unit("W31", "w12_3x600sH.180_c10"), progression: unit("W30", "e20_M10_T8_c5"), walkRun: unit("W02", "5x1/2"), race: unit("W24", "race"),
};
