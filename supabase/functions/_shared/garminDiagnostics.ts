export type GarminSyncStage =
  | "token_request"
  | "activity_search"
  | "database"
  | "database_read"
  | "database_save"
  | "sync_finalize"
  | "award_processing"
  | "normalization"
  | "lease";

export type GarminDiagnosticCode =
  | "garmin_auth_failed"
  | "garmin_rate_limited"
  | "garmin_response_shape"
  | "garmin_result_limit"
  | "garmin_token_unavailable"
  | "garmin_activity_unavailable"
  | "garmin_network_error"
  | "garmin_timeout"
  | "garmin_storage_error"
  | "garmin_processing_error";

const CODE_SET = new Set<GarminDiagnosticCode>([
  "garmin_auth_failed",
  "garmin_rate_limited",
  "garmin_response_shape",
  "garmin_result_limit",
  "garmin_token_unavailable",
  "garmin_activity_unavailable",
  "garmin_network_error",
  "garmin_timeout",
  "garmin_storage_error",
  "garmin_processing_error",
]);

export function isGarminDiagnosticCode(value: unknown): value is GarminDiagnosticCode {
  return typeof value === "string" && CODE_SET.has(value as GarminDiagnosticCode);
}

export class GarminStageError extends Error {
  readonly code: GarminDiagnosticCode;
  readonly stage: GarminSyncStage;
  readonly httpStatus: number | null;

  constructor(stage: GarminSyncStage, status: number | null, errorName?: string) {
    const code = classifyGarminFailure(stage, status, errorName);
    super(code);
    this.name = "GarminStageError";
    this.code = code;
    this.stage = stage;
    this.httpStatus = status !== null && status >= 100 && status <= 599 ? status : null;
  }
}

export function classifyGarminFailure(
  stage: GarminSyncStage,
  status: number | null,
  errorName?: string,
): GarminDiagnosticCode {
  if (status === 401 || status === 403) return "garmin_auth_failed";
  if (status === 429) return "garmin_rate_limited";
  if (status === 408 || status === 504 || errorName === "AbortError" || errorName === "TimeoutError") return "garmin_timeout";
  if (stage === "database" || stage === "database_read" || stage === "database_save" || stage === "sync_finalize" || stage === "award_processing" || stage === "lease") return "garmin_storage_error";
  if (stage === "normalization") return "garmin_processing_error";
  if (status === null) return "garmin_network_error";
  if (stage === "token_request") return "garmin_token_unavailable";
  if (stage === "activity_search") return "garmin_activity_unavailable";
  return "garmin_processing_error";
}

/** Only low-risk operational fields; never pass provider payloads or exception messages here. */
export function safeGarminDiagnostic(
  code: GarminDiagnosticCode,
  stage: GarminSyncStage,
  status: number | null = null,
) {
  return {
    event: "garmin_sync_failed",
    code,
    stage,
    ...(status !== null && status >= 100 && status <= 599 ? { httpStatus: status } : {}),
  };
}
