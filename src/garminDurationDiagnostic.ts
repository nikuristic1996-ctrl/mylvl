export type DurationDiagnosticStatus = {
  durationDiagnosticsVersion?: unknown;
  durationDiagnosticsEnabled?: unknown;
};

export type SafeDurationField = {
  fieldName: string;
  nesting: "root" | "nested";
  nestingDepth: number;
  present: boolean;
  dataType: "missing" | "null" | "number" | "string" | "object" | "array" | "boolean";
  numericForm?: "negative" | "zero" | "positive_integer" | "positive_fraction" | "non_finite";
  stringForm?: "numeric_integer" | "numeric_fraction" | "non_numeric";
  unit: "not_inferred";
};

const fieldNames = new Set([
  "duration",
  "durationInSeconds",
  "elapsedDuration",
  "elapsedDurationInSeconds",
  "movingDuration",
  "movingDurationInSeconds",
]);
const dataTypes = new Set(["missing", "null", "number", "string", "object", "array", "boolean"]);
const numericForms = new Set(["negative", "zero", "positive_integer", "positive_fraction", "non_finite"]);
const stringForms = new Set(["numeric_integer", "numeric_fraction", "non_numeric"]);

export function canShowDurationDiagnostic(status: DurationDiagnosticStatus | null | undefined): boolean {
  return status?.durationDiagnosticsVersion === 1 && status.durationDiagnosticsEnabled === true;
}

export function isDurationDiagnosticStatusAvailable(
  status: DurationDiagnosticStatus | null | undefined,
  statusOwnerId: string | null,
  currentUserId: string | null,
  refreshing: boolean,
  successfullyLoaded: boolean,
): boolean {
  return successfullyLoaded && !refreshing && Boolean(currentUserId)
    && statusOwnerId === currentUserId && canShowDurationDiagnostic(status);
}

export function isCurrentDurationStatusResponse(
  requestId: number,
  latestRequestId: number,
  responseUserId: string,
  currentUserId: string | null,
): boolean {
  return requestId === latestRequestId && Boolean(currentUserId) && responseUserId === currentUserId;
}

export function durationDiagnosticAttemptKey(userId: string): string {
  return "mylvl:garmin-duration-diagnostic-attempted:" + userId;
}

export function wasDurationDiagnosticAttempted(storage: Pick<Storage, "getItem"> | null, userId: string): boolean {
  if (!storage || !userId) return false;
  try {
    return storage.getItem(durationDiagnosticAttemptKey(userId)) === "true";
  } catch {
    return false;
  }
}

export function markDurationDiagnosticAttempted(storage: Pick<Storage, "setItem"> | null, userId: string): void {
  if (!storage || !userId) return;
  try {
    storage.setItem(durationDiagnosticAttemptKey(userId), "true");
  } catch {
    // The in-memory button lock remains active if sessionStorage is unavailable.
  }
}

export function sanitizeDurationDiagnostic(value: unknown): SafeDurationField[] | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const payload = value as Record<string, unknown>;
  if (payload.success !== true || !Array.isArray(payload.durationFields) || payload.durationFields.length > 24) return null;

  const result: SafeDurationField[] = [];
  const allowedKeys = new Set(["path", "present", "valueType", "numericShape", "stringShape", "unit"]);
  for (const item of payload.durationFields) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const field = item as Record<string, unknown>;
    if (Object.keys(field).some((key) => !allowedKeys.has(key))) return null;
    if (typeof field.path !== "string" || field.path.length > 80 || typeof field.present !== "boolean"
      || typeof field.valueType !== "string" || !dataTypes.has(field.valueType)
      || field.unit !== "not_inferred") return null;
    const match = /^(root|nested_depth_([1-4]))\.([A-Za-z]+)$/.exec(field.path);
    if (!match || !fieldNames.has(match[3])) return null;
    if (!field.present && field.valueType !== "missing") return null;
    if (field.present && field.valueType === "missing") return null;
    if (field.numericShape !== undefined && (typeof field.numericShape !== "string" || !numericForms.has(field.numericShape))) return null;
    if (field.stringShape !== undefined && (typeof field.stringShape !== "string" || !stringForms.has(field.stringShape))) return null;

    result.push({
      fieldName: match[3],
      nesting: match[1] === "root" ? "root" : "nested",
      nestingDepth: match[1] === "root" ? 0 : Number(match[2]),
      present: field.present,
      dataType: field.valueType as SafeDurationField["dataType"],
      ...(field.numericShape ? { numericForm: field.numericShape as SafeDurationField["numericForm"] } : {}),
      ...(field.stringShape ? { stringForm: field.stringShape as SafeDurationField["stringForm"] } : {}),
      unit: "not_inferred",
    });
  }
  return result;
}

export function copyableDurationDiagnostic(fields: SafeDurationField[]): string {
  return JSON.stringify({ durationFields: fields }, null, 2);
}
