import { permanentProgressForXp } from "./gameEngine.ts";

/** Permanent level for a total EXP value (same rules as the server's permanent progression). */
export function levelForXp(xp: number) {
  const progress = permanentProgressForXp(xp);
  return { ...progress, total: progress.totalXp };
}
