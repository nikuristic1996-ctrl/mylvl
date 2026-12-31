import type { SyncSource } from "./externalActivity.ts";

/**
 * EXP release per source of the Universal Sync. Health stores are NOT released: mapping, deduplication, privacy and
 * the product decision are open (docs/MOBILE_NATIVE.md). This is a hint for clients only. The server decides:
 * `award-activity` accepts only its own list of sources, and the EXP rule (`prepareAward`) answers "ineligible" for
 * "apple_health" and "health_connect", although the database column already allows both names.
 */
const RELEASED_FOR_SYNC: ReadonlySet<SyncSource> = new Set<SyncSource>();

export type ExpDecision = { eligible: boolean; reason: "source_not_released" | "possible_duplicate" | null };

export function syncExpDecision(source: SyncSource, unresolvedDuplicates: number, released: ReadonlySet<SyncSource> = RELEASED_FOR_SYNC): ExpDecision {
  if (!released.has(source)) return { eligible: false, reason: "source_not_released" };
  if (unresolvedDuplicates > 0) return { eligible: false, reason: "possible_duplicate" };
  return { eligible: true, reason: null };
}
