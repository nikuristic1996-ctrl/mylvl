import { corsHeaders, isOriginAllowed, type CorsSettings } from "../_shared/cors.ts";
import { FitFileError, readFitFile, readLimited, type FitSdk } from "../_shared/fitFile.ts";
import { normalizeGarminTokenResponse } from "../_shared/garmin.ts";
import { detectSections } from "../../../shared/domain/activitySections/detect.ts";
import { belongsTo, toStored } from "../../../shared/domain/activitySections/handover.ts";

/**
 * Edge Function `garmin-sections`: recognises the fast sections of one recorded run. PREPARED, NOT DEPLOYED.
 *
 *   ?action=file      The owner sends a FIT file (or ZIP) of their own. No access to Garmin.
 *   ?action=activity  Downloads the file of one already imported activity from Garmin. Locked: needs
 *                     GARMIN_FIT_DOWNLOAD_ENABLED=true, a new use of the Garmin access that needs its own approval.
 *   ?id=<number>      Garmin activity id. Needed for `activity`; for `file` it checks that the file belongs to that import.
 *
 * Saving is a second lock: GARMIN_SECTIONS_STORAGE_ENABLED=true and the proposal garmin_activity_sections.sql. Without it the
 * result is only returned. Files are read in memory, never stored, never logged. No EXP, activity or plan is touched.
 */
// deno-lint-ignore no-explicit-any
type QueryBuilder = any;
export type SectionsDbClient = {
  from(table: string): QueryBuilder;
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
  auth: { getUser(token: string): PromiseLike<{ data: { user: { id: string } | null }; error: unknown }> };
};
export type GarminSectionsDeps = { env: (key: string) => string | undefined; createClient: (url: string, key: string, options: Record<string, unknown>) => SectionsDbClient; fetch: (url: string, init: RequestInit) => Promise<Response>; sdk: FitSdk };

const HOST = "https://personal.connectapi.garmin.com", ID = /^[0-9]{1,20}$/;
/** Route of Garmin's own Personal API client: GET /download-service/files/activity/{id}, a ZIP with the original file. */
export function garminFileRequest(providerActivityId: string, token: string): { url: string; init: RequestInit } {
  if (!ID.test(providerActivityId) || !token.trim()) throw new Error("invalid_garmin_file_request");
  return { url: `${HOST}/download-service/files/activity/${providerActivityId}`, init: { method: "GET", headers: { Authorization: `Bearer ${token}`, Accept: "application/zip, application/x-zip-compressed, application/octet-stream" } } };
}
class Refused extends Error { readonly status: number; readonly code: string; constructor(status: number, code: string) { super(code); this.status = status; this.code = code; } }

/** The time limit covers the whole answer, body included. */
async function garmin<T>(deps: GarminSectionsDeps, url: string, init: RequestInit, read: (r: Response) => Promise<T>): Promise<T> {
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 20_000);
  try {
    const response = await deps.fetch(url, { ...init, signal: abort.signal, redirect: "error" });
    if (!response.ok) { await response.body?.cancel().catch(() => undefined); throw new Refused(502, [401, 403].includes(response.status) ? "garmin_auth_failed" : response.status === 429 ? "garmin_rate_limited" : response.status === 404 ? "garmin_file_missing" : "garmin_unavailable"); }
    return await read(response);
  } catch (e) { throw e instanceof Refused || e instanceof FitFileError ? e : new Refused(502, abort.signal.aborted ? "garmin_timeout" : "garmin_network_error"); }
  finally { clearTimeout(timer); }
}
async function download(deps: GarminSectionsDeps, id: string): Promise<Uint8Array> {
  const key = deps.env("GARMIN_PERSONAL_API_KEY"); if (!key) throw new Refused(503, "configuration_missing");
  const answer = await garmin(deps, `${HOST}/personalapitoken-service/personal-api/personal-api-key/token`, { method: "POST", headers: { Authorization: "ApiKey " + key, Accept: "*/*" } }, async (r) => new TextDecoder().decode(await readLimited(r.body, 20_000)));
  const token = normalizeGarminTokenResponse(answer); if (!token) throw new Refused(502, "garmin_response_shape");
  const file = garminFileRequest(id, token);
  return garmin(deps, file.url, file.init, (r) => readLimited(r.body));
}

export async function handleGarminSections(request: Request, deps: GarminSectionsDeps): Promise<Response> {
  const cors: CorsSettings = { allowedOrigins: deps.env("ALLOWED_ORIGINS") ?? "", allowLocalhost: deps.env("ALLOW_LOCALHOST_ORIGINS") !== "false", vercelPreviewProject: deps.env("VERCEL_PREVIEW_PROJECT_SLUG") ?? "mylvl", vercelPreviewTeam: deps.env("VERCEL_PREVIEW_TEAM_SLUG") ?? "nikuristic1996-5844s-projects" };
  const origin = request.headers.get("Origin"), json = (body: unknown, status: number) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(origin, cors), "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (request.method === "OPTIONS") return isOriginAllowed(origin, cors) ? new Response(null, { status: 204, headers: corsHeaders(origin, cors) }) : new Response(null, { status: 403, headers: { Vary: "Origin" } });
  if (!isOriginAllowed(origin, cors)) return json({ code: "origin_not_allowed" }, 403);
  if (request.method !== "POST") return json({ code: "method_not_allowed" }, 405);
  try {
    const jwt = (request.headers.get("Authorization") ?? "").replace(/^Bearer /, ""); if (!jwt) throw new Refused(401, "sign_in_required");
    const url = deps.env("SUPABASE_URL"), anon = deps.env("SUPABASE_ANON_KEY") ?? deps.env("SUPABASE_PUBLISHABLE_KEY"), owner = deps.env("GARMIN_OWNER_USER_ID");
    if (!url || !anon || !owner) throw new Refused(503, "configuration_missing");
    const options = { auth: { persistSession: false, autoRefreshToken: false } }, user = deps.createClient(url, anon, { ...options, global: { headers: { Authorization: "Bearer " + jwt } } });
    const { data, error } = await user.auth.getUser(jwt);
    if (error || !data.user) throw new Refused(401, "session_invalid");
    if (data.user.id !== owner) throw new Refused(403, "owner_only");

    const query = new URL(request.url).searchParams, action = query.get("action"), id = query.get("id");
    if ((action !== "file" && action !== "activity") || (id !== null && !ID.test(id)) || (action === "activity" && id === null)) throw new Refused(400, "invalid_request");
    if (action === "activity" && deps.env("GARMIN_FIT_DOWNLOAD_ENABLED") !== "true") throw new Refused(409, "garmin_download_locked");
    let activity: { started_at: string; duration_seconds: number | null; distance_meters: number | string | null } | null = null;
    if (id !== null) {
      // Read with the JWT of the owner: row level security decides.
      const found = await user.from("garmin_activity_imports").select("started_at,duration_seconds,distance_meters").eq("provider_activity_id", id).eq("activity_type", "running").maybeSingle();
      if (found.error) throw new Refused(503, "storage_unavailable");
      if (!found.data) throw new Refused(404, "activity_unknown");
      activity = found.data;
    }
    const detection = detectSections(await readFitFile(action === "file" ? await readLimited(request.body) : await download(deps, id!), deps.sdk));
    if (activity && !belongsTo(detection.total, { startedAt: activity.started_at, durationSeconds: activity.duration_seconds, distanceMeters: activity.distance_meters === null ? null : Number(activity.distance_meters) })) throw new Refused(409, "file_does_not_belong_to_activity");
    const sections = toStored(detection); let stored = false;
    if (id !== null && deps.env("GARMIN_SECTIONS_STORAGE_ENABLED") === "true") {
      const service = deps.env("SUPABASE_SERVICE_ROLE_KEY"); if (!service) throw new Refused(503, "configuration_missing");
      const saved = await deps.createClient(url, service, options).rpc("store_garmin_activity_sections", { p_user_id: owner, p_provider_activity_id: id, p_sections: sections });
      if (saved.error) throw new Refused(503, "storage_unavailable");
      stored = true;
    }
    return json({ sections, summary: detection.summary, stored }, 200);
  } catch (e) {
    if (e instanceof Refused) return json({ code: e.code }, e.status);
    if (e instanceof FitFileError) return json({ code: e.code }, e.code === "file_too_large" ? 413 : 422);
    console.error("garmin_sections_failure"); // no details: they could quote the file or the token
    return json({ code: "processing_failed" }, 500);
  }
}
