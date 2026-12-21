import type { PekiProfile } from "../../../shared/domain/peki/pekiEngine.ts";
import { knownAdditionalLoads, type AdditionalLoadSource } from "../../../shared/domain/peki/scientific/additionalLoad.ts";
import { t, type TranslationKey } from "../../i18n/i18n";

/** Phase 9.5d.8b.1 (Running First, D19 C): pure display helpers for optional additional loads. They never write. */
type LoadFields = Pick<PekiProfile, "footballDays" | "footballMatchDays" | "otherSportDays">;
export type DayLabel = (weekday: number) => string;

export const sourceLabel: Record<AdditionalLoadSource, TranslationKey> = {
  football_training: "Football training",
  football_match: "Football match",
  other_sport: "Other sport",
};

/** Number of weekdays with any entered additional load (each weekday counted once). */
export const extraLoadDayCount = (profile: LoadFields) => new Set(knownAdditionalLoads(profile).map((l) => l.weekday)).size;

/** Stable key of the entries a preview relies on; the D19 question is asked again only when they change. */
export const extraLoadFingerprint = (profile: LoadFields & Pick<PekiProfile, "otherSportLabel">) =>
  JSON.stringify([knownAdditionalLoads(profile).map((l) => [l.weekday, l.source]), profile.otherSportLabel ?? ""]);

/** "Football training: Tue, Thu" per source, in the user's language; the other sport uses its own name when given. */
export function extraLoadSummary(profile: LoadFields & Pick<PekiProfile, "otherSportLabel">, dayLabel: DayLabel): string[] {
  const loads = knownAdditionalLoads(profile);
  const order: AdditionalLoadSource[] = ["football_training", "football_match", "other_sport"];
  return order.flatMap((source) => {
    const days = loads.filter((l) => l.source === source).map((l) => dayLabel(l.weekday));
    if (!days.length) return [];
    return [loadName(source, profile.otherSportLabel) + ": " + days.join(", ")];
  });
}
export const loadName = (source: AdditionalLoadSource, otherSportLabel?: string) => source === "other_sport" && otherSportLabel ? otherSportLabel : t(sourceLabel[source]);
