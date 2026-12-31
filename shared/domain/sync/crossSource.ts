import { activityIdentity, type ExternalActivity } from "./externalActivity.ts";

/**
 * Suggestions only. The tolerances include everything the server rule for EXP (PR #100: 15 minutes, 5 minutes of
 * duration, 2 % distance) treats as the same workout, so this module never calls such a pair separate.
 */
const START_WINDOW_MS = 15 * 60_000;
const RELATIVE_TOLERANCE = 0.1;

const close = (a: number, b: number, absolute: number) => Math.abs(a - b) <= Math.max(absolute, Math.max(a, b) * RELATIVE_TOLERANCE);

/**
 * Whether two records may describe the same workout. Compared in instants, so time zones and midnight do not
 * matter. A health store can hold one run several times (written by the watch app and by a training app), so records
 * of the same source are compared too, unless the same app wrote both: those are two workouts.
 */
export function mayBeSameWorkout(a: ExternalActivity, b: ExternalActivity): boolean {
  if (activityIdentity(a) === activityIdentity(b)) return false;
  if (a.source === b.source && a.originApp !== null && a.originApp === b.originApp) return false;
  const sameType = a.type === b.type || a.type === "Other" || b.type === "Other";
  if (!sameType || Math.abs(Date.parse(a.startedAt) - Date.parse(b.startedAt)) > START_WINDOW_MS) return false;
  if (a.distanceMeters !== null && b.distanceMeters !== null) return close(a.distanceMeters, b.distanceMeters, 100);
  // Without two distances the active time decides; pauses are counted differently, so it is only a suggestion.
  return close(a.durationSeconds, b.durationSeconds, 300);
}

/**
 * Possible duplicates of every record (identity → identities). Only a suggestion: AGENTS.md allows a link only after
 * the user confirmed it. Until then a record with an entry here must not be booked (see ./expRelease.ts).
 */
export function possibleDuplicates(activities: readonly ExternalActivity[]): Map<string, string[]> {
  const sorted = [...activities].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const matches = new Map<string, string[]>();
  const add = (from: ExternalActivity, to: ExternalActivity) => {
    const key = activityIdentity(from);
    matches.set(key, [...(matches.get(key) ?? []), activityIdentity(to)]);
  };
  for (let i = 0; i < sorted.length; i += 1) {
    for (let j = i + 1; j < sorted.length && Date.parse(sorted[j].startedAt) - Date.parse(sorted[i].startedAt) <= START_WINDOW_MS; j += 1) {
      if (mayBeSameWorkout(sorted[i], sorted[j])) { add(sorted[i], sorted[j]); add(sorted[j], sorted[i]); }
    }
  }
  return matches;
}
