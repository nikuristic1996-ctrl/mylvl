import { corsHeaders, isOriginAllowed, type CorsSettings } from "../_shared/cors.ts";
import { activityFromDatabaseRow, type DatabaseActivityRow } from "../../../shared/domain/activity/activityRow.ts";
import { buildActivityTimeline, type GarminTimelineImport } from "../../../shared/domain/activity/activityTimeline.ts";
import {
  handleScientificAction, ScientificReadError,
  type CommitResult, type PreviewRow, type ScientificAccess, type ScientificServerDeps,
  type HealthConfirmResult,
} from "../../../shared/domain/peki/scientific/server.ts";
import { detailsByActivity, type RunDetailsRow } from "../../../shared/domain/activity/runDetails.ts";
import { parseHealthStatus } from "../../../shared/domain/peki/scientific/health.ts";

/**
 * Phase 9.5d.5: Edge Function `peki-scientific` – the only write path for scientific (2.x) Coach Peki plans.
 * PREPARED, NOT DEPLOYED. It needs the proposal supabase/proposals/peki_scientific_server_9_5d5.sql first.
 *
 * Access model (least privilege, same pattern as peki-adaptive):
 * - Every read of the caller's data runs through a client carrying the caller's verified JWT, so owner-only RLS
 *   decides what is visible: the saved state (`peki_coach_state`), the link table (`peki_activity_links`), the
 *   activity basis with its fingerprint in one snapshot (`peki_read_activity_basis`, SECURITY INVOKER) and the
 *   access state (`peki_scientific_status`, own row only).
 * - Health interruptions (E10–E12, migration supabase/migrations/20261228161929_peki_health_events.sql – must be applied before this
 *   version is deployed): read with the JWT (`peki_health_status`), written by the service role only
 *   (`peki_health_record`, `peki_health_confirm`). If they cannot be read, no preview is computed (fail-closed).
 * - Apart from those, the service role is used only for the two SECURITY DEFINER RPCs `peki_scientific_store_preview` and
 *   `peki_scientific_commit` (EXECUTE granted to service_role alone). Their user id comes from `auth.getUser`.
 * - All plan computation and validation happen in the shared core (handleScientificAction); the browser never
 *   sends a plan document. No environment flag activates anything: activation is database state (global mode,
 *   per-account grant, opt-in) and can be switched off at any time (kill switch).
 */

// deno-lint-ignore no-explicit-any
type QueryBuilder = any;
type RpcResult = { data: unknown; error: { code?: string; message?: string } | null };
export type ScientificDbClient = {
  from(table: string): QueryBuilder;
  rpc(name: string, args: Record<string, unknown>): PromiseLike<RpcResult>;
  auth: { getUser(token: string): PromiseLike<{ data: { user: { id: string; app_metadata?: Record<string, unknown> } | null }; error: unknown }> };
};
export type PekiScientificDeps = {
  env: (key: string) => string | undefined;
  createClient: (url: string, key: string, options: Record<string, unknown>) => ScientificDbClient;
  now?: () => Date;
  newPlanId?: () => string;
};

/**
 * Preview-only access of one account: `app_metadata.peki_scientific_preview_only = true`. Users cannot write app_metadata
 * (service role only), and `auth.getUser` reads it from the auth server with every request, never from the token, so a
 * withdrawal applies to the next request. Only the exact value `true` counts.
 */
export const PREVIEW_ONLY_KEY = "peki_scientific_preview_only";

/**
 * `peki_read_activity_basis` refuses a start more than 120 days back (migration 20261210120000). The development history
 * asks for up to a year and gets what the database releases. Two days of reserve: start of the day, differing clocks.
 */
export const BASIS_WINDOW_DAYS = 118;
const withinBasisWindow = (since: string, now: Date) => {
  const oldest = new Date(now.getTime() - BASIS_WINDOW_DAYS * 864e5).toISOString().slice(0, 10) + "T00:00:00.000Z";
  return since < oldest ? oldest : since;
};

const COMMIT_CODES = new Set(["not_found", "expired", "stale_state", "stale_basis", "stale_links", "not_enabled", "engine_version", "medical_stop", "rejected"]);

/** Maps the documented commit errors (SQLSTATE MP4xx, message = code) to the core's result codes. */
export function commitErrorCode(error: { code?: string; message?: string } | null): Extract<CommitResult, { ok: false }>["code"] {
  const code = String(error?.code ?? "");
  const message = String(error?.message ?? "").trim();
  if (/^MP4\d\d$/.test(code) && COMMIT_CODES.has(message)) return message as Extract<CommitResult, { ok: false }>["code"];
  return "failed";
}

export function scientificDeps(user: ScientificDbClient, admin: () => ScientificDbClient, userId: string, clock: () => Date, newPlanId: () => string, previewOnly = false): ScientificServerDeps {
  return {
    now: () => clock().toISOString(),
    newPlanId,
    async readAccess(): Promise<ScientificAccess> {
      const { data, error } = await user.rpc("peki_scientific_status", {});
      const row = data as { mode?: unknown; granted?: unknown; opted_in?: unknown; personal_plan?: unknown } | null;
      if (error || !row || (row.mode !== "off" && row.mode !== "pilot")) throw new ScientificReadError("access_read_failed");
      return { mode: row.mode, granted: row.granted === true, optedIn: row.opted_in === true, ...(row.personal_plan === true ? { personalPlan: true } : {}), ...(previewOnly ? { previewOnly: true } : {}) };
    },
    async readState() {
      const { data, error } = await user.from("peki_coach_state").select("state").eq("user_id", userId).maybeSingle();
      if (error) throw new ScientificReadError("plan_read_failed");
      return data?.state ?? null;
    },
    async readBasis(since: string) {
      const { data, error } = await user.rpc("peki_read_activity_basis", { p_user_id: userId, p_since: withinBasisWindow(since, clock()) });
      const result = data as { fingerprint?: unknown; activities?: unknown; imports?: unknown } | null;
      if (error || !result || typeof result.fingerprint !== "string" || !Array.isArray(result.activities) || !Array.isArray(result.imports)) {
        throw new ScientificReadError("activity_read_failed");
      }
      const activities = (result.activities as DatabaseActivityRow[]).map((row) => activityFromDatabaseRow(row));
      return { fingerprint: result.fingerprint, activities: buildActivityTimeline(activities, result.imports as GarminTimelineImport[]) };
    },
    async readLinkedWorkoutIds() {
      const { data, error } = await user.from("peki_activity_links").select("workout_id").eq("user_id", userId);
      if (error || !Array.isArray(data)) throw new ScientificReadError("link_read_failed");
      return data.map((row: { workout_id: string }) => row.workout_id);
    },
    /**
     * Confirmed or typed values of the runs (heart rate, zones, splits, effort; docs/RUN_DETAILS.md), own rows only (RLS). They are
     * voluntary: before the migration there is no table, and then nobody has any. Any other failure is a failed read as above:
     * values that exist must not look missing. A watch needs no row here, its summary is part of the activity basis.
     */
    async readRunDetails(since: string) {
      const { data, error } = await user.from("activity_run_details").select("activity_id, origin, details").eq("user_id", userId)
        .in("origin", ["screenshot", "entered"]).gte("created_at", since).order("created_at", { ascending: false }).limit(1000);
      if (error && ["42P01", "PGRST205"].includes(String(error.code))) return new Map();
      if (error || !Array.isArray(data)) throw new ScientificReadError("run_details_read_failed");
      return detailsByActivity(data as RunDetailsRow[]);
    },
    async readHealth() {
      const { data, error } = await user.rpc("peki_health_status", {});
      const health = error ? null : parseHealthStatus(data);
      if (!health) throw new ScientificReadError("health_read_failed");
      return health;
    },
    async recordHealth(kinds, reportId) {
      const { data, error } = await admin().rpc("peki_health_record", { p_user_id: userId, p_kinds: kinds, p_report_id: reportId ?? null });
      const health = error ? null : parseHealthStatus(data);
      if (!health) throw new ScientificReadError("health_write_failed");
      return health;
    },
    async confirmHealth(kind, reportedAt): Promise<HealthConfirmResult> {
      const { data, error } = await admin().rpc("peki_health_confirm", { p_user_id: userId, p_kind: kind, p_reported_at: reportedAt });
      if (error) {
        const message = String(error.message ?? "").trim();
        return { ok: false, code: /^MP4\d\d$/.test(String(error.code ?? "")) && (message === "not_found" || message === "stale_health") ? message : "failed" };
      }
      const health = parseHealthStatus(data);
      return health ? { ok: true, health } : { ok: false, code: "failed" };
    },
    async storePreview(row: PreviewRow) {
      const { data, error } = await admin().rpc("peki_scientific_store_preview", {
        p_user_id: userId, p_request_id: row.requestId, p_kind: row.kind, p_expected_state: row.expectedState, p_next_state: row.nextState,
        p_basis_since: row.basisSince, p_basis_fingerprint: row.basisFingerprint, p_engine_version: row.engineVersion,
        p_preview_day: row.previewDay, p_expires_at: row.expiresAt,
      });
      if (error?.code === "MP409" && String(error.message ?? "").trim() === "medical_stop") throw new ScientificReadError("medical_stop");
      if (error?.code === "MP403" && String(error.message ?? "").trim() === "not_enabled") throw new ScientificReadError("not_enabled");
      if (error || (data !== "stored" && data !== "duplicate")) throw new ScientificReadError("preview_store_failed");
      return data;
    },
    async commit(requestId: string, engineVersion: string): Promise<CommitResult> {
      const { data, error } = await admin().rpc("peki_scientific_commit", { p_user_id: userId, p_request_id: requestId, p_engine_version: engineVersion });
      if (error) return { ok: false, code: commitErrorCode(error) };
      const result = data as { state?: unknown; replayed?: unknown } | null;
      if (!result || !result.state || typeof result.replayed !== "boolean") return { ok: false, code: "failed" };
      return { ok: true, state: result.state as Extract<CommitResult, { ok: true }>["state"], replayed: result.replayed };
    },
  };
}

export async function handlePekiScientificRequest(request: Request, deps: PekiScientificDeps): Promise<Response> {
  const origin = request.headers.get("Origin");
  const corsConfig: CorsSettings = {
    allowedOrigins: deps.env("ALLOWED_ORIGINS") ?? "",
    allowLocalhost: deps.env("ALLOW_LOCALHOST_ORIGINS") !== "false",
    vercelPreviewProject: deps.env("VERCEL_PREVIEW_PROJECT_SLUG") ?? "mylvl",
    vercelPreviewTeam: deps.env("VERCEL_PREVIEW_TEAM_SLUG") ?? "nikuristic1996-5844s-projects",
  };
  const response = (body: unknown, status: number) => new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders(origin, corsConfig), "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
  if (request.method === "OPTIONS") {
    if (!isOriginAllowed(origin, corsConfig)) return new Response(null, { status: 403, headers: { "Vary": "Origin" } });
    return new Response(null, { status: 204, headers: corsHeaders(origin, corsConfig) });
  }
  if (!isOriginAllowed(origin, corsConfig)) return response({ error: "origin_not_allowed" }, 403);
  if (request.method !== "POST") return response({ error: "method_not_allowed" }, 405);
  const bearer = request.headers.get("Authorization") ?? "";
  const token = bearer.startsWith("Bearer ") ? bearer.slice(7) : "";
  if (!token) return response({ error: "authentication_required" }, 401);
  const url = deps.env("SUPABASE_URL");
  const anon = deps.env("SUPABASE_ANON_KEY") ?? deps.env("SUPABASE_PUBLISHABLE_KEY");
  const service = deps.env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return response({ error: "configuration_missing" }, 503);
  const length = Number(request.headers.get("Content-Length") ?? "0");
  if (Number.isFinite(length) && length > 32_768) return response({ error: "payload_too_large" }, 413);

  const user = deps.createClient(url, anon, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: auth, error: authError } = await user.auth.getUser(token);
  if (authError || !auth.user) return response({ error: "invalid_session" }, 401);
  const userId = auth.user.id;
  let adminClient: ScientificDbClient | null = null;
  const admin = () => adminClient ??= deps.createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > 32_768) return response({ error: "payload_too_large" }, 413);
    body = JSON.parse(text);
  } catch { return response({ error: "invalid_json" }, 400); }
  const clock = deps.now ?? (() => new Date());
  const newPlanId = deps.newPlanId ?? (() => crypto.randomUUID());
  const result = await handleScientificAction(body, scientificDeps(user, admin, userId, clock, newPlanId, auth.user.app_metadata?.[PREVIEW_ONLY_KEY] === true));
  return response(result.body, result.status);
}
