import type { PekiProfile } from "../pekiEngine.ts";
import type { LoadClass } from "./types.ts";

/**
 * Phase 9.5d.8b.1 (Running First, PO-D18/D19): layer B input of the scientific engine.
 *
 * The running core (layer A: planner, plan check, templates) plans running only. Known additional loads – today the
 * optional football and other-sport days of the profile – are handed to the general safety and recovery layer
 * (layer B: calendar conflict rules) through this adapter only. It is the single place in the engine that reads
 * sport-specific profile fields.
 *
 * - Nothing is converted into running kilometres, and no new sport-specific rule exists here (multisport module:
 *   backlog). The classification is unchanged from 2.0.0: a football match is `high`; football training without a
 *   confirmed light intensity and any other sport are `unknown` and are treated as conservatively as demanding load.
 * - A missing field and an empty list mean the same: no additional load. Missing data never creates load.
 * - Stored values are never changed or removed; the adapter only reads them.
 */
export type AdditionalLoadSource = "football_match" | "football_training" | "other_sport";
export type KnownAdditionalLoad = { weekday: number; source: AdditionalLoadSource; load: LoadClass };
type LoadFields = Pick<PekiProfile, "footballDays" | "footballMatchDays" | "otherSportDays">;

const listed = (values: readonly number[] | undefined, weekday: number) => Array.isArray(values) && values.includes(weekday);

/** Known additional loads on one weekday (0 = Sunday … 6 = Saturday), in the order the 2.0.0 calendar used. */
export function additionalLoadsOnWeekday(profile: LoadFields, weekday: number): KnownAdditionalLoad[] {
  const out: KnownAdditionalLoad[] = [];
  if (listed(profile.footballMatchDays, weekday)) out.push({ weekday, source: "football_match", load: "high" });
  else if (listed(profile.footballDays, weekday)) out.push({ weekday, source: "football_training", load: "unknown" });
  if (listed(profile.otherSportDays, weekday)) out.push({ weekday, source: "other_sport", load: "unknown" });
  return out;
}

/** All known additional loads of a profile, Monday first (display order). */
export function knownAdditionalLoads(profile: LoadFields): KnownAdditionalLoad[] {
  return [1, 2, 3, 4, 5, 6, 0].flatMap((weekday) => additionalLoadsOnWeekday(profile, weekday));
}

export const hasKnownAdditionalLoads = (profile: LoadFields) => knownAdditionalLoads(profile).length > 0;

/**
 * The same profile without additional loads, for checks that must look at planned runs only (for example the
 * conflict between a new and a kept workout of the same plan). The stored profile is not changed.
 */
export const withoutAdditionalLoads = <T extends PekiProfile>(profile: T): T => ({ ...profile, footballDays: [], footballMatchDays: [], otherSportDays: [] });
