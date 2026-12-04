export type FitnessProviderId = "garmin-personal" | "garmin-business";

export type ProviderCapabilities = {
  activities: boolean;
  historicalActivities: boolean;
  healthSummaries: boolean;
  pushDelivery: boolean;
  oauthPerUser: boolean;
  pullSync: boolean;
};

export type NormalizedFitnessActivity = {
  provider: FitnessProviderId;
  providerActivityId: string;
  activityType: string;
  startedAt: string;
  durationSeconds: number | null;
  elapsedDurationSeconds: number | null;
  movingDurationSeconds: number | null;
  distanceMeters: number | null;
  averageHeartRateBpm: number | null;
  maximumHeartRateBpm: number | null;
  caloriesKcal: number | null;
  elevationGainMeters: number | null;
  averageCadenceStepsPerMinute: number | null;
  dataQuality: "complete" | "partial";
};

export interface FitnessProvider {
  readonly id: FitnessProviderId;
  readonly capabilities: ProviderCapabilities;
  normalizeActivities(payload: unknown): NormalizedFitnessActivity[];
}

export type NormalizedHealthSummary = {
  provider: FitnessProviderId;
  date: string;
  steps: number | null;
  restingHeartRateBpm: number | null;
  hrvMilliseconds: number | null;
  sleepSeconds: number | null;
  bodyBattery: number | null;
  dataQuality: "complete" | "partial";
};

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;

function firstValue(source: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (source[key] !== undefined && source[key] !== null && source[key] !== "") return source[key];
  }
  return undefined;
}

function finiteNumber(value: unknown): number | null {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(number) && number >= 0 ? number : null;
}
/** Garmin Personal Activity Search duration values are seconds.
 * Preserve the field's meaning and round fractional seconds to nearest second.
 */
export function normalizeGarminDurationSeconds(value: unknown): number | null {
  const seconds = finiteNumber(value);
  if (seconds === null || seconds <= 0 || seconds > 172_800) return null;
  const rounded = Math.round(seconds);
  return rounded >= 1 && rounded <= 172_800 ? rounded : null;
}
export function calculateAveragePaceSecondsPerKm(durationSeconds: number | null, distanceMeters: number | null): number | null {
  if (durationSeconds === null || distanceMeters === null || durationSeconds <= 0 || distanceMeters <= 0) return null;
  const pace = durationSeconds / (distanceMeters / 1000);
  return Number.isFinite(pace) && pace > 0 ? Math.round(pace) : null;
}
function boundedInteger(value: unknown, min: number, max: number): number | null {
  const number = finiteNumber(value);
  return number !== null && Number.isInteger(number) && number >= min && number <= max ? number : null;
}
function boundedMeasure(value: unknown, max: number): number | null {
  const number = finiteNumber(value);
  return number !== null && number <= max ? number : null;
}
export function normalizeGarminTokenResponse(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const token = value.trim();
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) return null;
  try {
    const encoded = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(encoded + "=".repeat((4 - encoded.length % 4) % 4))) as { exp?: unknown };
    return typeof payload.exp === "number" && Number.isFinite(payload.exp) && payload.exp > 0 ? token : null;
  } catch {
    return null;
  }
}
export function buildGarminActivitySearchUrl(start: number, limit: number, fromDate: string, untilDate: string): string {
  if (!Number.isInteger(start) || start < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100
    || !/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(untilDate) || fromDate > untilDate) {
    throw new Error("invalid_garmin_search");
  }
  const url = new URL("https://personal.connectapi.garmin.com/activitylist-service/activities/search/activities");
  url.searchParams.set("start", String(start));
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("startDate", fromDate);
  url.searchParams.set("endDate", untilDate);
  return url.toString();
}

export function buildGarminActivitySearchRequest(
  start: number,
  limit: number,
  fromDate: string,
  untilDate: string,
  bearerToken: string,
): { url: string; method: "GET"; headers: { Authorization: string; Accept: "application/json" } } {
  if (!bearerToken.trim()) throw new Error("invalid_garmin_search");
  return {
    url: buildGarminActivitySearchUrl(start, limit, fromDate, untilDate),
    method: "GET",
    headers: { Authorization: `Bearer ${bearerToken}`, Accept: "application/json" },
  };
}

function timestamp(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const numeric = typeof value === "number" ? value : /^\d{10,13}$/.test(value) ? Number(value) : NaN;
  const date = Number.isFinite(numeric)
    ? new Date(numeric < 10_000_000_000 ? numeric * 1000 : numeric)
    : new Date(String(value));
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function activityType(value: unknown): string | null {
  const nested = record(value);
  const raw = typeof value === "string"
    ? value
    : nested ? firstValue(nested, ["typeKey", "typeName", "name", "key"]) : undefined;
  if (typeof raw !== "string") return null;
  const normalized = raw.toLowerCase().replace(/[\s_-]+/g, "");
  const types: Record<string, string> = {
    running: "running", trailrunning: "running", treadmillrunning: "running",
    walking: "walking", hiking: "walking", cycling: "cycling", biking: "cycling",
    swimming: "swimming", lapswimming: "swimming", poolswimming: "swimming",
    strengthtraining: "strength", strength: "strength", yoga: "yoga",
  };
  return types[normalized] ?? "other";
}

/** Maps only explicitly present Garmin fields; absent measures remain null. */
export function normalizeGarminActivity(input: unknown): NormalizedFitnessActivity | null {
  const source = record(input);
  if (!source) return null;
  const idValue = firstValue(source, ["activityId", "activity_id", "id"]);
  const providerActivityId = typeof idValue === "string" || typeof idValue === "number" ? String(idValue) : "";
  const startedAt = timestamp(firstValue(source, ["startTimeGMT", "startTimeInSeconds", "startTime"]));
  const type = activityType(firstValue(source, ["activityTypeDTO", "activityType", "sportType", "type"])) ?? "other";
  if (!providerActivityId || providerActivityId.length > 128 || !startedAt) return null;

  // Confirmed root metrics are distinct. Do not substitute elapsed or moving time
  // for timer duration, and ignore unverified nested duration lookalikes.
  const durationSeconds = normalizeGarminDurationSeconds(source.duration);
  const elapsedDurationSeconds = normalizeGarminDurationSeconds(source.elapsedDuration);
  const movingDurationSeconds = normalizeGarminDurationSeconds(source.movingDuration);
  const distanceMeters = boundedMeasure(firstValue(source, ["distance", "distanceInMeters", "distanceMeters"]), 1_000_000);
  const averageHeartRateBpm = boundedInteger(firstValue(source, ["averageHR", "averageHeartRate", "avgHeartRate"]), 1, 300);
  const maximumHeartRateBpm = boundedInteger(firstValue(source, ["maxHR", "maximumHeartRate", "maxHeartRate"]), 1, 300);
  const caloriesKcal = boundedInteger(firstValue(source, ["calories", "caloriesKiloCalories"]), 0, 100_000);
  const elevationGainMeters = boundedMeasure(firstValue(source, ["elevationGain", "totalElevationGain", "elevationGainInMeters"]), 100_000);
  const averageCadenceStepsPerMinute = boundedMeasure(firstValue(source, ["averageRunningCadenceInStepsPerMinute"]), 300);

  return {
    provider: "garmin-personal",
    providerActivityId,
    activityType: type,
    startedAt,
    durationSeconds,
    elapsedDurationSeconds,
    movingDurationSeconds,
    distanceMeters,
    averageHeartRateBpm,
    maximumHeartRateBpm,
    caloriesKcal,
    elevationGainMeters,
    averageCadenceStepsPerMinute,
    dataQuality: durationSeconds !== null && distanceMeters !== null ? "complete" : "partial",
  };
}

function zonedDateKey(value: string, timeZone: string): string | null {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  const year = part("year"), month = part("month"), day = part("day");
  return year && month && day ? `${year}-${month}-${day}` : null;
}

function hasDateOnlyMidnight(value: string, timeZone: string): boolean {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return false;
  if (date.toISOString().slice(11, 19) === "00:00:00") return true;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  return ["hour", "minute", "second"].every((type) => parts.find((part) => part.type === type)?.value === "00");
}

export function findPotentialDuplicateCandidates(
  imported: NormalizedFitnessActivity,
  existing: Array<{ id: string; activity_type: string; activity_date: string; distance_km: number | null; distance: number | null }>,
  timeZone = "UTC",
): string[] {
  const importedKm = imported.distanceMeters === null ? NaN : imported.distanceMeters / 1000;
  const importedTime = Date.parse(imported.startedAt);
  if (!Number.isFinite(importedKm) || importedKm <= 0 || !Number.isFinite(importedTime)) return [];
  try { new Intl.DateTimeFormat("en-GB", { timeZone }).format(new Date(importedTime)); }
  catch { return []; }

  return existing.filter((row) => {
    const rowKm = Number(row.distance_km ?? row.distance);
    const rowTime = Date.parse(row.activity_date);
    const sameType = row.activity_type.toLowerCase().replace(/[\s_-]+/g, "") === imported.activityType.toLowerCase().replace(/[\s_-]+/g, "");
    const sameDistance = Number.isFinite(rowKm) && rowKm > 0
      && Math.abs(rowKm - importedKm) <= Math.max(0.05, Math.min(rowKm, importedKm) * 0.02);
    if (!sameType || !sameDistance || !Number.isFinite(rowTime)) return false;

    // Real timestamps tolerate small source rounding. Date-only records use the owner's
    // local calendar day when either source carries the midnight sentinel.
    if (Math.abs(rowTime - importedTime) <= 15 * 60_000) return true;
    const sameLocalDate = zonedDateKey(row.activity_date, timeZone) === zonedDateKey(imported.startedAt, timeZone);
    return sameLocalDate && hasDateOnlyMidnight(row.activity_date, timeZone);
  }).map((row) => row.id);
}

export function unwrapGarminActivityList(input: unknown): unknown[] {
  if (Array.isArray(input)) return input;
  const source = record(input);
  if (!source) throw new Error("garmin_response_shape");
  for (const key of ["activities", "activitySummaries", "wellnessActivities", "items"]) {
    if (Array.isArray(source[key])) return source[key] as unknown[];
  }
  throw new Error("garmin_response_shape");
}


export class GarminPersonalProvider implements FitnessProvider {
  readonly id = "garmin-personal" as const;
  readonly capabilities: ProviderCapabilities = {
    activities: true,
    historicalActivities: true,
    healthSummaries: false,
    pushDelivery: false,
    oauthPerUser: false,
    pullSync: true,
  };

  normalizeActivities(payload: unknown): NormalizedFitnessActivity[] {
    return unwrapGarminActivityList(payload)
      .map(normalizeGarminActivity)
      .filter((item): item is NormalizedFitnessActivity => item !== null);
  }
}
