import { normalizeGarminActivity, unwrapGarminActivityList, type NormalizedFitnessActivity } from "./garmin.ts";

export function isGarminDurationDiagnosticsEnabled(value: string | undefined): boolean {
  return value === "true";
}

export type GarminDurationFieldShape = {
  path: string;
  present: boolean;
  valueType: "missing" | "null" | "number" | "string" | "object" | "array" | "boolean";
  numericShape?: "negative" | "zero" | "positive_integer" | "positive_fraction" | "non_finite";
  stringShape?: "numeric_integer" | "numeric_fraction" | "non_numeric";
  unit: "not_inferred";
};

const DURATION_FIELDS = [
  "duration",
  "durationInSeconds",
  "elapsedDuration",
  "elapsedDurationInSeconds",
  "movingDuration",
  "movingDurationInSeconds",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function describeField(path: string, value: unknown, present: boolean): GarminDurationFieldShape {
  if (!present) return { path, present: false, valueType: "missing", unit: "not_inferred" };
  if (value === null) return { path, present: true, valueType: "null", unit: "not_inferred" };
  if (typeof value === "number") {
    const numericShape = !Number.isFinite(value) ? "non_finite"
      : value < 0 ? "negative"
      : value === 0 ? "zero"
      : Number.isInteger(value) ? "positive_integer"
      : "positive_fraction";
    return { path, present: true, valueType: "number", numericShape, unit: "not_inferred" };
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    const parsed = trimmed ? Number(trimmed) : NaN;
    const stringShape = !Number.isFinite(parsed) ? "non_numeric"
      : parsed < 0 ? "non_numeric"
      : Number.isInteger(parsed) ? "numeric_integer"
      : "numeric_fraction";
    return { path, present: true, valueType: "string", stringShape, unit: "not_inferred" };
  }
  if (Array.isArray(value)) return { path, present: true, valueType: "array", unit: "not_inferred" };
  if (typeof value === "object") return { path, present: true, valueType: "object", unit: "not_inferred" };
  return { path, present: true, valueType: "boolean", unit: "not_inferred" };
}

/** Returns only duration field names and coarse shapes; values and arbitrary keys are never returned. */
export function summarizeGarminDurationFields(payload: unknown): GarminDurationFieldShape[] {
  if (!isRecord(payload)) return DURATION_FIELDS.map((key) => describeField(`root.${key}`, undefined, false));
  const found: GarminDurationFieldShape[] = [];
  const pending: Array<{ value: unknown; depth: number }> = [{ value: payload, depth: 0 }];
  let visited = 0;
  while (pending.length && visited < 2_000) {
    const item = pending.pop()!;
    if (item.depth > 4) continue;
    if (Array.isArray(item.value)) {
      visited++;
      for (const child of item.value.slice(0, 100)) pending.push({ value: child, depth: item.depth + 1 });
      continue;
    }
    if (!isRecord(item.value)) continue;
    visited++;
    const pathPrefix = item.depth === 0 ? "root" : `nested_depth_${item.depth}`;
    for (const key of DURATION_FIELDS) {
      const present = Object.prototype.hasOwnProperty.call(item.value, key);
      if (present) found.push(describeField(`${pathPrefix}.${key}`, item.value[key], true));
    }
    for (const value of Object.values(item.value).reverse()) {
      if (value !== null && typeof value === "object") pending.push({ value, depth: item.depth + 1 });
    }
  }
  if (found.length === 0) return DURATION_FIELDS.map((key) => describeField(`root.${key}`, undefined, false));
  return found;
}

export type GarminDurationDiagnosticDependencies = {
  findImportedActivityStart: (userId: string, providerActivityId: string) => Promise<string | null>;
  fetchActivitySearch: (fromDate: string, untilDate: string) => Promise<unknown>;
  normalizeActivity: (value: unknown) => NormalizedFitnessActivity | null;
  unwrapActivities: (value: unknown) => unknown[];
};

function shiftUtcDate(value: string, days: number): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error("garmin_diagnostic_invalid_import_timestamp");
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days)).toISOString().slice(0, 10);
}

/** One manually invoked, read-only Activity Search inspection. No global once-only guarantee is claimed. */
export async function diagnoseGarminActivitySearch(input: {
  enabled: boolean;
  authenticatedUserId: string;
  configuredOwnerId: string;
  providerActivityId: string;
  dependencies: GarminDurationDiagnosticDependencies;
}) {
  if (!input.enabled) throw new Error("garmin_diagnostic_disabled");
  if (!input.authenticatedUserId || input.authenticatedUserId !== input.configuredOwnerId) {
    throw new Error("garmin_diagnostic_owner_required");
  }
  if (!/^\d{1,20}$/.test(input.providerActivityId)) throw new Error("garmin_diagnostic_invalid_activity");
  const startedAt = await input.dependencies.findImportedActivityStart(input.authenticatedUserId, input.providerActivityId);
  if (!startedAt) throw new Error("garmin_diagnostic_activity_not_imported");
  const fromDate = shiftUtcDate(startedAt, -1);
  const untilDate = shiftUtcDate(startedAt, 1);
  const payload = await input.dependencies.fetchActivitySearch(fromDate, untilDate);
  const matches = input.dependencies.unwrapActivities(payload).filter((item) =>
    input.dependencies.normalizeActivity(item)?.providerActivityId === input.providerActivityId
  );
  if (matches.length === 0) throw new Error("garmin_diagnostic_search_match_missing");
  if (matches.length !== 1) throw new Error("garmin_diagnostic_search_match_ambiguous");
  return {
    success: true,
    endpoint: "activitylist-service/activities/search/activities",
    matchedExactlyOneImportedActivity: true,
    dateWindow: "imported activity date, plus/minus one UTC day",
    durationFields: summarizeGarminDurationFields(matches[0]),
  };
}
