import type { PekiProfile } from "../pekiEngine.ts";
import { pekiAddDays } from "../pekiRunEligibility.ts";
import type { LoadClass } from "./types.ts";

/**
 * S5 AD-09–12 / S6 C07: conflict resolver for demanding days of the running calendar.
 *
 * Running Only (PO scope decision, E-K1, audit marker `cp-ro-1`): Coach Peki plans running only. The calendar knows
 * exactly two sources, both authoritative on the server: the race day (`profile.eventDate`, stored in the profile) and
 * the demanding runs already planned in the plan. Other sports, external events and the historical profile fields
 * `footballDays`, `footballMatchDays` and `otherSportDays` are not read here and never create calendar load. Other
 * physical demands reach the engine only through the check-in (fatigue, complaints, recovery).
 *
 * A new demanding/high run must not be on the same day or a directly adjacent local day (including Sun→Mon across the
 * week boundary) as the race or another planned demanding run.
 */
export const weekday = (day: string) => new Date(day + "T00:00:00Z").getUTCDay();
export type ExternalEvent = { date: string; label: "race"; load: LoadClass };

/** Calendar load on a day: only the race day. */
export function externalEventsOn(profile: Pick<PekiProfile, "eventDate">, day: string): ExternalEvent[] {
  return day === profile.eventDate ? [{ date: day, label: "race", load: "high" }] : [];
}
export const isHardLoad = (load: LoadClass) => load === "demanding" || load === "high" || load === "unknown";
export const hasExternalHardLoad = (profile: Pick<PekiProfile, "eventDate">, day: string) => externalEventsOn(profile, day).some((event) => isHardLoad(event.load));

/** Same or adjacent day with the race or an already planned demanding run. */
export function hardDayConflict(profile: Pick<PekiProfile, "eventDate">, day: string, plannedHard: ReadonlySet<string>): "external" | "planned" | null {
  for (const offset of [-1, 0, 1]) {
    const other = pekiAddDays(day, offset);
    if (hasExternalHardLoad(profile, other)) return "external";
    if (plannedHard.has(other)) return "planned";
  }
  return null;
}
/** Day after a demanding/high day (race or planned run): an easy run there is a recovery run (W06). */
export const followsHardDay = (profile: Pick<PekiProfile, "eventDate">, day: string, plannedHard: ReadonlySet<string>) =>
  hasExternalHardLoad(profile, pekiAddDays(day, -1)) || plannedHard.has(pekiAddDays(day, -1));
/** Day directly before or after the race. */
export const nextToExternalHardLoad = (profile: Pick<PekiProfile, "eventDate">, day: string) =>
  hasExternalHardLoad(profile, pekiAddDays(day, -1)) || hasExternalHardLoad(profile, pekiAddDays(day, 1));
