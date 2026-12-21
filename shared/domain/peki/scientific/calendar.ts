import type { PekiProfile } from "../pekiEngine.ts";
import { pekiAddDays } from "../pekiRunEligibility.ts";
import type { LoadClass } from "./types.ts";
import { additionalLoadsOnWeekday, type AdditionalLoadSource } from "./additionalLoad.ts";

/**
 * S5 AD-09–12 / S6 C07: general safety and recovery layer (layer B) – the conflict resolver for demanding days.
 * Known additional loads come only through the adapter in `additionalLoad.ts` (Running First, 9.5d.8b.1); this file
 * does not read sport-specific profile fields. No load is converted into running kilometres. External events are
 * never moved or deleted.
 * A new demanding/high run must not be on the same day or a directly adjacent local day (including Sun→Mon across
 * the week boundary) as any demanding/high/unknown load.
 */
export const weekday = (day: string) => new Date(day + "T00:00:00Z").getUTCDay();
export type ExternalEvent = { date: string; label: AdditionalLoadSource | "race"; load: LoadClass };

export function externalEventsOn(profile: PekiProfile, day: string): ExternalEvent[] {
  const wd = weekday(day);
  const out: ExternalEvent[] = [];
  for (const load of additionalLoadsOnWeekday(profile, wd)) out.push({ date: day, label: load.source, load: load.load });
  if (day === profile.eventDate) out.push({ date: day, label: "race", load: "high" });
  return out;
}
export const isHardLoad = (load: LoadClass) => load === "demanding" || load === "high" || load === "unknown";
export const hasExternalHardLoad = (profile: PekiProfile, day: string) => externalEventsOn(profile, day).some((event) => isHardLoad(event.load));
/** Day with a known additional load (not the race): no run is planned on it. */
export const isSportDay = (profile: PekiProfile, day: string) => additionalLoadsOnWeekday(profile, weekday(day)).length > 0;

/** Same or adjacent day with external demanding/high/unknown load or an already planned demanding run. */
export function hardDayConflict(profile: PekiProfile, day: string, plannedHard: ReadonlySet<string>): "external" | "planned" | null {
  for (const offset of [-1, 0, 1]) {
    const other = pekiAddDays(day, offset);
    if (hasExternalHardLoad(profile, other)) return "external";
    if (plannedHard.has(other)) return "planned";
  }
  return null;
}
/** Day after a demanding/high day (external or planned): an easy run there is a recovery run (W06). */
export const followsHardDay = (profile: PekiProfile, day: string, plannedHard: ReadonlySet<string>) =>
  hasExternalHardLoad(profile, pekiAddDays(day, -1)) || plannedHard.has(pekiAddDays(day, -1));
/** Day directly before or after an external demanding/high/unknown event (known additional load or race). */
export const nextToExternalHardLoad = (profile: PekiProfile, day: string) =>
  hasExternalHardLoad(profile, pekiAddDays(day, -1)) || hasExternalHardLoad(profile, pekiAddDays(day, 1));
