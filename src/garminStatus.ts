export type GarminExpSafetyStatus = {
  expAwardsEnabled: boolean;
  automaticExpAwardsEnabled: boolean;
  automaticExpAwardsActivationPending: boolean;
  automaticExpAwardsActivatedAt: string | null;
};

export const GARMIN_STATUS_MAX_AGE_MS = 60_000;

export function isGarminExpSafetyStatus(value: unknown): value is GarminExpSafetyStatus {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  const activatedAt = row.automaticExpAwardsActivatedAt;
  return typeof row.expAwardsEnabled === "boolean"
    && typeof row.automaticExpAwardsEnabled === "boolean"
    && typeof row.automaticExpAwardsActivationPending === "boolean"
    && (activatedAt === null || (typeof activatedAt === "string" && Number.isFinite(Date.parse(activatedAt))));
}

export function isGarminStatusFresh(checkedAt: number | null, now: number, maxAgeMs = GARMIN_STATUS_MAX_AGE_MS): boolean {
  return checkedAt !== null && Number.isFinite(checkedAt) && checkedAt <= now
    && Number.isFinite(now) && Number.isFinite(maxAgeMs) && maxAgeMs >= 0
    && now - checkedAt <= maxAgeMs;
}

export function getGarminSyncBlockReason(input: {
  status: unknown;
  checkedAt: number | null;
  refreshing: boolean;
  now: number;
  maxAgeMs?: number;
}): string | null {
  if (input.refreshing) return "server status is being checked";
  if (!isGarminExpSafetyStatus(input.status)) return "server safety status is unavailable";
  if (!isGarminStatusFresh(input.checkedAt, input.now, input.maxAgeMs)) return "server safety status is stale; refresh it";
  const status = input.status;
  if (status.expAwardsEnabled || status.automaticExpAwardsEnabled
    || status.automaticExpAwardsActivationPending || status.automaticExpAwardsActivatedAt !== null) {
    return "an EXP mode is enabled, activation is pending, or an activation boundary exists";
  }
  return null;
}
