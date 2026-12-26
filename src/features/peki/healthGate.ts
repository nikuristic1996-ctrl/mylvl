import type { HealthStatus } from "../../../shared/domain/peki/scientific/health.ts";

/**
 * Whether a legacy plan may be created or adapted. "off" is not a state of its own: without the health function (build
 * without the pilot and no scientific plan, or a database without it) there can be no entry, so it is "clear".
 */
export type HealthGate = "clear" | "loading" | "unknown" | "stopped";
export const healthGateOf = (enabled: boolean, health: HealthStatus | null | undefined, pendingStop: boolean): HealthGate =>
  pendingStop ? "stopped" : !enabled ? "clear" : health === undefined ? "loading" : health === null ? "unknown" : health.open.length ? "stopped" : "clear";
