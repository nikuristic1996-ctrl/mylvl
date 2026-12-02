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

/** Returns only an allowlisted duration field shape. Never returns field values or arbitrary keys. */
export function summarizeGarminDurationFields(payload: unknown): GarminDurationFieldShape[] {
  if (!isRecord(payload)) return DURATION_FIELDS.map((key) => describeField(key, undefined, false));
  const roots: Array<{ path: string; value: Record<string, unknown> }> = [{ path: "", value: payload }];
  if (isRecord(payload.summaryDTO)) roots.push({ path: "summaryDTO.", value: payload.summaryDTO });

  return roots.flatMap(({ path, value }) =>
    DURATION_FIELDS.map((key) => describeField(path + key, value[key], Object.prototype.hasOwnProperty.call(value, key)))
  );
}

export type GarminDurationDiagnosticDependencies = {
  hasImportedActivity: (userId: string, providerActivityId: string) => Promise<boolean>;
  fetchActivityDetails: (providerActivityId: string) => Promise<unknown>;
};

/**
 * Read-only diagnostic for one invocation. This does not provide global one-time semantics across Edge Function instances; that requires a durable atomic claim. Dependencies deliberately expose only an import
 * existence read and a single detail fetch; there is no database write capability.
 */
export async function diagnoseGarminActivityDuration(input: {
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
  if (!/^\d{1,20}$/.test(input.providerActivityId)) {
    throw new Error("garmin_diagnostic_invalid_activity");
  }
  const exists = await input.dependencies.hasImportedActivity(input.authenticatedUserId, input.providerActivityId);
  if (!exists) throw new Error("garmin_diagnostic_activity_not_imported");

  const payload = await input.dependencies.fetchActivityDetails(input.providerActivityId);
  return {
    success: true,
    endpoint: "activity-service/activity/{activityId}",
    providerActivityIdReturned: false,
    durationFields: summarizeGarminDurationFields(payload),
  };
}
