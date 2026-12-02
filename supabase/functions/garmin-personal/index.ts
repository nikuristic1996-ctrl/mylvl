import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, isOriginAllowed } from "../_shared/cors.ts";
import { buildGarminActivitySearchRequest, findPotentialDuplicateCandidates, GarminPersonalProvider, normalizeGarminActivity, normalizeGarminTokenResponse, unwrapGarminActivityList } from "../_shared/garmin.ts";
import { GarminStageError, isGarminDiagnosticCode, safeGarminDiagnostic, type GarminSyncStage } from "../_shared/garminDiagnostics.ts";
import { diagnoseGarminActivitySearch, isGarminDurationDiagnosticsEnabled } from "../_shared/garminDurationDiagnostics.ts";

const cors = {
  allowedOrigins: Deno.env.get("ALLOWED_ORIGINS") ?? "",
  allowLocalhost: Deno.env.get("ALLOW_LOCALHOST_ORIGINS") !== "false",
  vercelPreviewProject: Deno.env.get("VERCEL_PREVIEW_PROJECT_SLUG") ?? "mylvl",
  vercelPreviewTeam: Deno.env.get("VERCEL_PREVIEW_TEAM_SLUG") ?? "nikuristic1996-5844s-projects",
};
const codes = new Set(["garmin_auth_failed","garmin_rate_limited","garmin_unavailable","garmin_response_shape","garmin_result_limit","configuration_missing","garmin_token_unavailable","garmin_activity_unavailable","garmin_network_error","garmin_timeout","garmin_storage_error","garmin_processing_error"]);
const json = (body: unknown, status: number, origin: string | null) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders(origin, cors), "Content-Type": "application/json", "Cache-Control": "no-store" },
});
const isDate = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const date = new Date(v + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === v;
};
const shiftDate = (value: string, days: number) =>
  new Date(Date.parse(value + "T00:00:00Z") + days * 86_400_000).toISOString().slice(0, 10);
async function requestText(url: string, init: RequestInit, stage: GarminSyncStage): Promise<string> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 20_000);
  try {
    const response = await fetch(url, { ...init, signal: abort.signal, redirect: "error" });
    if (!response.ok) throw new GarminStageError(stage, response.status);
    return await response.text();
  } catch (e) {
    if (e instanceof Error && codes.has(e.message)) throw e;
    throw new GarminStageError(stage, null, e instanceof Error ? e.name : undefined);
  } finally { clearTimeout(timer); }
}
async function requestJson(url: string, init: RequestInit, stage: GarminSyncStage): Promise<unknown> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 20_000);
  try {
    const response = await fetch(url, { ...init, signal: abort.signal, redirect: "error" });
    if (!response.ok) throw new GarminStageError(stage, response.status);
    try { return await response.json(); }
    catch { throw new Error("garmin_response_shape"); }
  } catch (e) {
    if (e instanceof Error && codes.has(e.message)) throw e;
    throw new GarminStageError(stage, null, e instanceof Error ? e.name : undefined);
  } finally { clearTimeout(timer); }
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") {
    if (!isOriginAllowed(origin, cors)) return new Response(null, { status: 403, headers: { "Vary": "Origin" } });
    return new Response(null, { status: 204, headers: corsHeaders(origin, cors) });
  }
  if (!isOriginAllowed(origin, cors)) return json({ error: "Origin is not allowed." }, 403, origin);
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, origin);
  const jwt = (request.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
  if (!jwt) return json({ error: "Sign in is required." }, 401, origin);

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const ownerId = Deno.env.get("GARMIN_OWNER_USER_ID");
  if (!url || !anon || !serviceKey || !ownerId) return json({ error: "Server-side Garmin owner configuration is incomplete.", code: "configuration_missing" }, 503, origin);

  const userClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: "Bearer " + jwt } } });
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: auth, error: authError } = await userClient.auth.getUser(jwt);
  if (authError || !auth.user) return json({ error: "Your session is invalid or expired." }, 401, origin);
  if (auth.user.id !== ownerId) return json({ error: "Garmin Personal API is restricted to its configured MYLVL owner." }, 403, origin);

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json({ error: "Invalid request body." }, 400, origin);
    body = parsed as Record<string, unknown>;
  } catch { return json({ error: "Invalid request body." }, 400, origin); }
  if (body.action === "status") {
    const [stateResult, countResult] = await Promise.all([
      admin.from("garmin_sync_state").select("last_successful_sync_at,last_error_code").eq("user_id", ownerId).maybeSingle(),
      admin.from("garmin_activity_imports").select("provider_activity_id", { count: "exact", head: true }).eq("user_id", ownerId),
    ]);
    if (stateResult.error || countResult.error) return json({ error: "Garmin storage is not deployed yet.", code: "configuration_missing" }, 503, origin);
    return json({
      configured: Boolean(Deno.env.get("GARMIN_PERSONAL_API_KEY")),
      lastSuccessfulSyncAt: stateResult.data?.last_successful_sync_at ?? null,
      lastErrorCode: stateResult.data?.last_error_code ?? null,
      importedActivityCount: countResult.count ?? 0,
      keyExpiresAt: Deno.env.get("GARMIN_PERSONAL_KEY_EXPIRES_AT") ?? null,
      automaticSync: false,
      expAwardsEnabled: false,
      durationDiagnosticsVersion: 1,
      durationDiagnosticsEnabled: isGarminDurationDiagnosticsEnabled(Deno.env.get("GARMIN_DURATION_DIAGNOSTICS_ENABLED")),
    }, 200, origin);
  }
  if (body.action === "diagnose_duration") {
    if (!isGarminDurationDiagnosticsEnabled(Deno.env.get("GARMIN_DURATION_DIAGNOSTICS_ENABLED"))) {
      return json({ error: "Garmin duration diagnostics are disabled." }, 404, origin);
    }
    const providerActivityId = typeof body.providerActivityId === "string" ? body.providerActivityId : "";
    const apiKey = Deno.env.get("GARMIN_PERSONAL_API_KEY");
    if (!apiKey) return json({ error: "Garmin duration diagnostics are not configured.", code: "configuration_missing" }, 503, origin);
    try {
      const diagnostic = await diagnoseGarminActivitySearch({
        enabled: true,
        authenticatedUserId: auth.user.id,
        configuredOwnerId: ownerId,
        providerActivityId,
        dependencies: {
          findImportedActivityStart: async (userId, importedProviderId) => {
            const { data, error } = await admin.from("garmin_activity_imports")
              .select("provider_activity_id,started_at")
              .eq("user_id", userId)
              .eq("provider_activity_id", importedProviderId)
              .maybeSingle();
            if (error) throw new Error("garmin_storage_error");
            return typeof data?.started_at === "string" ? data.started_at : null;
          },
          fetchActivitySearch: async (fromDate, untilDate) => {
            const tokenResponse = await requestText("https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token", {
              method: "POST", headers: { Authorization: "ApiKey " + apiKey, Accept: "*/*" },
            }, "token_request");
            const token = normalizeGarminTokenResponse(tokenResponse);
            if (!token) throw new GarminStageError("token_request", 502);
            const searchRequest = buildGarminActivitySearchRequest(0, 100, fromDate, untilDate, token);
            return requestJson(searchRequest.url, {
              method: searchRequest.method, headers: searchRequest.headers,
            }, "activity_search");
          },
          normalizeActivity: normalizeGarminActivity,
          unwrapActivities: unwrapGarminActivityList,
        },
      });
      return json(diagnostic, 200, origin);
    } catch (e) {
      const candidate = e instanceof GarminStageError ? e.code : e instanceof Error ? e.message : "";
      if (candidate === "garmin_diagnostic_owner_required") return json({ error: "Garmin duration diagnostics are owner-only." }, 403, origin);
      if (candidate === "garmin_diagnostic_invalid_activity") return json({ error: "Choose one valid imported Garmin activity." }, 400, origin);
      if (candidate === "garmin_diagnostic_activity_not_imported") return json({ error: "The Garmin activity is not in this owner\u0027s imported summaries." }, 404, origin);
      if (candidate === "garmin_diagnostic_search_match_missing") return json({ error: "The imported activity was not found in this one-page Activity Search response." }, 404, origin);
      if (candidate === "garmin_diagnostic_search_match_ambiguous") return json({ error: "Activity Search returned more than one matching entry; no duration fields were exposed." }, 409, origin);
      const code = isGarminDiagnosticCode(candidate) ? candidate : "garmin_processing_error";
      const stage = e instanceof GarminStageError ? e.stage : candidate === "garmin_storage_error" ? "database_read" : "activity_search";
      const httpStatus = e instanceof GarminStageError ? e.httpStatus : null;
      return json({
        error: "The read-only Garmin Activity Search diagnostic could not complete.",
        code,
        diagnostic: { code, stage, ...(httpStatus === null ? {} : { httpStatus }) },
      }, 502, origin);
    }
  }
  if (body.action === "clear") {
    if (Deno.env.get("GARMIN_PERSONAL_API_KEY")) {
      return json({ error: "Remove the Garmin Personal API key from Supabase Edge Function secrets and revoke it in Garmin Connect before clearing imported data." }, 409, origin);
    }
    const { data: deleted, error: clearError } = await admin.rpc("clear_garmin_data", { p_user_id: ownerId });
    if (clearError) return json({ error: "Garmin imported data could not be cleared safely." }, 500, origin);
    return json({ success: true, deletedSummaries: deleted ?? 0, activitiesChanged: false, expChanged: false }, 200, origin);
  }
  if (body.action === "link") {
    const providerId = typeof body.providerActivityId === "string" ? body.providerActivityId : "";
    const activityId = typeof body.activityId === "string" ? body.activityId : "";
    if (!providerId || !activityId) return json({ error: "Choose an imported summary and a possible existing activity." }, 400, origin);
    const { data: linked, error: linkError } = await admin.rpc("link_garmin_activity", {
      p_user_id: ownerId, p_provider_activity_id: providerId, p_activity_id: activityId,
    });
    if (linkError) return json({ error: "The selected match could not be linked safely." }, 409, origin);
    if (!linked) return json({ error: "The selected activity is no longer an eligible match." }, 409, origin);
    return json({ success: true, linked: true, expChanged: false, activityChanged: false }, 200, origin);
  }
  if (body.action !== "sync") return json({ error: "Unsupported action." }, 400, origin);
  const from = body.fromDate, until = body.untilDate;
  if (!isDate(from) || !isDate(until) || from > until) return json({ error: "Select a valid date range." }, 400, origin);
  const days = (Date.parse(until + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86_400_000;
  const inclusiveDays = days + 1;
  if (inclusiveDays > 365 || until > new Date().toISOString().slice(0,10)) return json({ error: "The inclusive date range must be up to 365 days and cannot be in the future." }, 400, origin);
  const apiKey = Deno.env.get("GARMIN_PERSONAL_API_KEY");
  if (!apiKey) return json({ error: "Add the Garmin key to Supabase Edge Function secrets before syncing.", code: "configuration_missing" }, 503, origin);
  const timeZone = Deno.env.get("GARMIN_OWNER_TIME_ZONE") ?? "Europe/Zurich";
  try { new Intl.DateTimeFormat("en-GB", { timeZone }).format(new Date()); }
  catch { return json({ error: "The configured Garmin owner time zone is invalid.", code: "configuration_missing" }, 503, origin); }
  let lockToken: unknown;
  try {
    const result = await admin.rpc("claim_garmin_sync", { p_user_id: ownerId });
    lockToken = result.data;
    if (result.error) throw new Error("lease_storage");
  } catch {
    console.warn(JSON.stringify(safeGarminDiagnostic("garmin_storage_error", "lease")));
    return json({ error: "Garmin sync could not acquire its database lease.", code: "garmin_storage_error", diagnostic: safeGarminDiagnostic("garmin_storage_error", "lease") }, 503, origin);
  }
  if (typeof lockToken !== "string") return json({ error: "A sync is already running. Try again shortly.", code: "sync_in_progress" }, 409, origin);

  let failure: string | null = null;
  let stage: GarminSyncStage = "token_request";
  try {
    // Garmin's Personal API token endpoint returns the bearer JWT as plain text.
    const tokenResponse = await requestText("https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token", {
      method: "POST", headers: { Authorization: "ApiKey " + apiKey, Accept: "*/*" },
    }, "token_request");
    const token = normalizeGarminTokenResponse(tokenResponse);
    if (!token) throw new Error("garmin_response_shape");
    // Use the official paginated Activity Search endpoint; dates are inclusive.
    const items: unknown[] = [];
    const pageSize = 100;
    const maxPages = 10;
    let allPagesMayBeFull = true;
    stage = "activity_search";
    for (let page = 0; page < maxPages; page++) {
      const start = page * pageSize;
      const endpoint = buildGarminActivitySearchRequest(start, pageSize, from, until, token);
      const payload = await requestJson(endpoint.url, { method: endpoint.method, headers: endpoint.headers }, "activity_search");
      const batch = unwrapGarminActivityList(payload);
      items.push(...batch);
      if (batch.length < pageSize) { allPagesMayBeFull = false; break; }
    }
    // Distinguish an exact 1,000-result boundary from an over-limit result set
    // without downloading or storing a second full page.
    if (items.length === maxPages * pageSize && allPagesMayBeFull) {
      const probeRequest = buildGarminActivitySearchRequest(maxPages * pageSize, 1, from, until, token);
      const probe = await requestJson(
        probeRequest.url,
        { method: probeRequest.method, headers: probeRequest.headers },
        "activity_search",
      );
      if (unwrapGarminActivityList(probe).length > 0) throw new Error("garmin_result_limit");
    }
    stage = "normalization";
    const provider = new GarminPersonalProvider();
    const normalizedCandidates = items.flatMap((item) => provider.normalizeActivities([item]));
    const normalized = [...new Map(normalizedCandidates.map((item) => [item.providerActivityId, item])).values()];
    // Widen one day on each side so UTC dates and the owner's local activity date
    // around midnight are both available to the cross-source matcher.
    const lower = shiftDate(from, -1) + "T00:00:00.000Z";
    const upperDate = shiftDate(until, 2) + "T00:00:00.000Z";
    stage = "database_read";
    const { data: existingRows, error: existingError } = await admin.rpc("garmin_activity_match_candidates", {
      p_user_id: ownerId, p_from: lower, p_until: upperDate,
    });
    if (existingError) throw new Error("garmin_storage_error");
    const rows = normalized.map((x) => {
      const candidates = findPotentialDuplicateCandidates(x, existingRows ?? [], timeZone);
      return {
        provider_activity_id: x.providerActivityId, activity_type: x.activityType,
        started_at: x.startedAt, duration_seconds: x.durationSeconds, moving_duration_seconds: x.movingDurationSeconds,
        distance_meters: x.distanceMeters, average_heart_rate_bpm: x.averageHeartRateBpm,
        maximum_heart_rate_bpm: x.maximumHeartRateBpm, calories_kcal: x.caloriesKcal,
        elevation_gain_meters: x.elevationGainMeters, average_cadence_steps_per_minute: x.averageCadenceStepsPerMinute,
        data_quality: x.dataQuality,
        possible_duplicate_activity_id: candidates.length === 1 ? candidates[0] : null,
        possible_duplicate_activity_ids: candidates,
        possible_duplicate_count: candidates.length,
        updated_at: new Date().toISOString(),
      };
    });
    if (rows.length) {
      stage = "database_save";
      const { error } = await admin.rpc("upsert_garmin_activity_imports", { p_user_id: ownerId, p_lock_token: lockToken, p_rows: rows });
      if (error) throw new Error("garmin_storage_error");
    }
    return json({
      success: true, processed: rows.length, skippedUnsupported: items.length - normalizedCandidates.length, duplicateResponseItems: normalizedCandidates.length - normalized.length,
      expAwarded: 0, expStatus: "disabled_pending_owner_approval",
      note: "Summaries are stored for review and future PEKI use only. This build does not create MYLVL activities or award EXP.",
    }, 200, origin);
  } catch (e) {
    const candidate = e instanceof Error ? e.message : "";
    failure = isGarminDiagnosticCode(candidate) || candidate === "garmin_unavailable" || candidate === "garmin_result_limit"
      ? candidate : "garmin_processing_error";
    const safeCode = isGarminDiagnosticCode(failure) ? failure : "garmin_processing_error";
    const diagnostic = safeGarminDiagnostic(safeCode, e instanceof GarminStageError ? e.stage : stage, e instanceof GarminStageError ? e.httpStatus : null);
    console.warn(JSON.stringify(diagnostic));
    const message = failure === "garmin_auth_failed" ? "Garmin rejected the key or access token."
      : failure === "garmin_rate_limited" ? "Garmin rate limit reached. Wait before retrying."
      : failure === "garmin_response_shape" ? "Garmin returned a response this version cannot safely import."
      : failure === "garmin_result_limit" ? "This range contains more than 1,000 activities. Choose a shorter date range."
      : failure === "garmin_token_unavailable" ? "Garmin token request failed. Check the Personal API key and Garmin token service."
      : failure === "garmin_activity_unavailable" ? "Garmin activity search failed. Retry later."
      : failure === "garmin_timeout" ? "Garmin request timed out. Retry later."
      : failure === "garmin_network_error" ? "A network error interrupted Garmin sync. Retry later."
      : failure === "garmin_storage_error" ? "Garmin data could not be read or saved in Supabase."
      : failure === "garmin_processing_error" ? "Garmin data could not be processed safely."
      : "Garmin could not be reached. Retry later.";
    return json({ error: message, code: failure, diagnostic }, failure === "garmin_auth_failed" ? 401 : failure === "garmin_rate_limited" ? 429 : failure === "garmin_result_limit" ? 413 : 502, origin);
  } finally {
    stage = "sync_finalize";
    try {
      const { data: finished, error: finishError } = await admin.rpc("finish_garmin_sync", {
        p_user_id: ownerId, p_lock_token: lockToken, p_success: failure === null, p_error_code: failure,
      });
      if (finishError || finished !== true) {
        console.warn(JSON.stringify(safeGarminDiagnostic("garmin_storage_error", "sync_finalize")));
        if (failure === null) return json({
          error: "Garmin sync could not safely finalize its database lease.",
          code: "garmin_storage_error",
          diagnostic: safeGarminDiagnostic("garmin_storage_error", "sync_finalize"),
        }, 502, origin);
      }
    } catch {
      console.warn(JSON.stringify(safeGarminDiagnostic("garmin_storage_error", "sync_finalize")));
      if (failure === null) return json({
        error: "Garmin sync could not safely finalize its database lease.",
        code: "garmin_storage_error",
        diagnostic: safeGarminDiagnostic("garmin_storage_error", "sync_finalize"),
      }, 502, origin);
    }
  }
});
