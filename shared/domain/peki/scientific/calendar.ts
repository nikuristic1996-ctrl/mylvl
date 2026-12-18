import type { PekiProfile } from "../pekiEngine.ts";
import { pekiAddDays } from "../pekiRunEligibility.ts";
import type { LoadClass } from "./types.ts";

/**
 * S5 AD-09–12 / S6 C07: multidimensional load and the conflict resolver. No sport is converted into running
 * kilometres. A football match is `high`; football training without confirmed light intensity is `unknown` and is
 * placed like demanding/high; other sports are `unknown`. External events are never moved or deleted.
 * A new demanding/high run must not be on the same day or a directly adjacent local day (including Sun→Mon across
 * the week boundary) as any demanding/high/unknown load.
 */
export const weekday = (day: string) => new Date(day + "T00:00:00Z").getUTCDay();
export type ExternalEvent = { date: string; label: "football_match" | "football_training" | "other_sport" | "race"; load: LoadClass };

export function externalEventsOn(profile: PekiProfile, day: string): ExternalEvent[] {
  const wd = weekday(day);
  const out: ExternalEvent[] = [];
  if ((profile.footballMatchDays ?? []).includes(wd)) out.push({ date: day, label: "football_match", load: "high" });
  else if ((profile.footballDays ?? []).includes(wd)) out.push({ date: day, label: "football_training", load: "unknown" });
  if ((profile.otherSportDays ?? []).includes(wd)) out.push({ date: day, label: "other_sport", load: "unknown" });
  if (day === profile.eventDate) out.push({ date: day, label: "race", load: "high" });
  return out;
}
export const isHardLoad = (load: LoadClass) => load === "demanding" || load === "high" || load === "unknown";
export const hasExternalHardLoad = (profile: PekiProfile, day: string) => externalEventsOn(profile, day).some((event) => isHardLoad(event.load));
export const isSportDay = (profile: PekiProfile, day: string) => externalEventsOn(profile, day).some((event) => event.label !== "race");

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
/** Day directly before or after an external demanding/high/unknown event (football, other sport, race). */
export const nextToExternalHardLoad = (profile: PekiProfile, day: string) =>
  hasExternalHardLoad(profile, pekiAddDays(day, -1)) || hasExternalHardLoad(profile, pekiAddDays(day, 1));
