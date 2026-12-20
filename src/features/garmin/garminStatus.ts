export type GarminExpSafetyStatus = {
  expAwardsEnabled: boolean;
  automaticExpAwardsEnabled: boolean;
  automaticExpAwardsActivationPending: boolean;
  automaticExpAwardsActivatedAt: string | null;
};

export type GarminSyncExpMode =
  | "history_only"
  | "manual_historical_awards"
  | "automatic_activation_pending"
  | "automatic_awards_active";

export const GARMIN_STATUS_MAX_AGE_MS = 60_000;

export function isGarminExpSafetyStatus(value: unknown): value is GarminExpSafetyStatus {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  const activatedAt = row.automaticExpAwardsActivatedAt;
  if (typeof row.expAwardsEnabled !== "boolean"
    || typeof row.automaticExpAwardsEnabled !== "boolean"
    || typeof row.automaticExpAwardsActivationPending !== "boolean"
    || !(activatedAt === null || (typeof activatedAt === "string" && Number.isFinite(Date.parse(activatedAt))))) {
    return false;
  }

  // These combinations mirror the server state machine. An activation boundary
  // remains valid after auto-awards are later switched off.
  if (row.automaticExpAwardsEnabled && (activatedAt === null || row.automaticExpAwardsActivationPending)) return false;
  if (row.automaticExpAwardsActivationPending && (row.automaticExpAwardsEnabled || activatedAt !== null)) return false;
  return true;
}

export function getGarminSyncExpMode(value: unknown): GarminSyncExpMode | null {
  if (!isGarminExpSafetyStatus(value)) return null;
  if (value.automaticExpAwardsActivationPending) return "automatic_activation_pending";
  if (value.automaticExpAwardsEnabled) return "automatic_awards_active";
  if (value.expAwardsEnabled) return "manual_historical_awards";
  return "history_only";
}

export function isGarminStatusFresh(checkedAt: number | null, now: number, maxAgeMs = GARMIN_STATUS_MAX_AGE_MS): boolean {
  return checkedAt !== null && Number.isFinite(checkedAt) && checkedAt <= now
    && Number.isFinite(now) && Number.isFinite(maxAgeMs) && maxAgeMs >= 0
    && now - checkedAt <= maxAgeMs;
}

/** Why a Garmin sync is blocked. Each value is also a catalog key, so the UI shows it translated (Phase 9.5b). */
export type GarminSyncBlockReason =
  | "server status is being checked"
  | "server safety status is unavailable"
  | "server safety status is stale; refresh it";

/** Catalog key of the visible label of each sync EXP mode (Phase 9.5b: no raw mode names in the UI). */
export const GARMIN_SYNC_EXP_MODE_LABELS = {
  history_only: "History only",
  manual_historical_awards: "Manual historical awards",
  automatic_activation_pending: "Automatic activation pending",
  automatic_awards_active: "Automatic awards active",
} as const satisfies Record<GarminSyncExpMode, string>;

export function getGarminSyncBlockReason(input: {
  status: unknown;
  checkedAt: number | null;
  refreshing: boolean;
  now: number;
  maxAgeMs?: number;
}): GarminSyncBlockReason | null {
  if (input.refreshing) return "server status is being checked";
  if (!isGarminExpSafetyStatus(input.status)) return "server safety status is unavailable";
  if (!isGarminStatusFresh(input.checkedAt, input.now, input.maxAgeMs)) return "server safety status is stale; refresh it";
  return null;
}
