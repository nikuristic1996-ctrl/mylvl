import { corsHeaders, isOriginAllowed, type CorsSettings } from "../_shared/cors.ts";
import { analyzePekiTraining } from "../../../src/pekiAnalysis.ts";
import { previewPekiAdaptations, preparePekiAppliedState } from "../../../src/pekiAdaptation.ts";
import { recommendPekiPaces } from "../../../src/pekiPace.ts";
import { decodePekiState } from "../../../src/pekiState.ts";
import type { Activity } from "../../../src/domain.ts";
import { activityFromDatabaseRow, type DatabaseActivityRow } from "../../../src/activityRow.ts";
import { buildActivityTimeline, GARMIN_TIMELINE_COLUMNS, type GarminTimelineImport } from "../../../src/activityTimeline.ts";
import { pekiAddDays, pekiAnalysisWindow } from "../../../src/pekiRunEligibility.ts";
import { simulatePekiAdaptation } from "../../../src/pekiSimulation.ts";

/**
 * Access model (least privilege):
 * - Every read of the user's own data (plan, activities, Garmin imports) runs
 *   through a client that carries the caller's verified JWT, so the existing
 *   owner-only RLS policies and `authenticated` grants decide what is visible.
 *   The service role has no SELECT on `activities` or `peki_coach_state` in
 *   production and is not given any.
 * - The service role is used only for the narrowly scoped SECURITY DEFINER
 *   RPCs `peki_apply_adaptation` / `peki_revert_adaptation` and the hash-only
 *   `peki_activity_basis_fingerprint`, whose EXECUTE is granted to service_role
 *   alone. Their user id comes from `auth.getUser`.
 *   The service-role client is created only for `revert` and `evaluate`; `status`
 *   and the read-only `preview` simulation never create it.
 * - Activities and Garmin imports are mapped with the browser's own functions
 *   (activityFromDatabaseRow, buildActivityTimeline) and classified by the shared
 *   pekiRunEligibility module, so browser and server see the same runs.
 * - A failed read is reported as an error (503), never as "no plan" or
 *   "disabled", so a permission problem cannot look like a normal state.
 */

// deno-lint-ignore no-explicit-any
type QueryBuilder = any;
type RpcResult = { data: unknown; error: unknown };
export type PekiDbClient = {
  from(table: string): QueryBuilder;
  rpc(name: string, args: Record<string, unknown>): PromiseLike<RpcResult>;
  auth: { getUser(token: string): PromiseLike<{ data: { user: { id: string } | null }; error: unknown }> };
};
export type PekiAdaptiveDeps = {
  env: (key: string) => string | undefined;
  createClient: (url: string, key: string, options: Record<string, unknown>) => PekiDbClient;
  now?: () => Date;
};

const allowedTriggers = new Set(["app_open","activity_saved","workout_feedback","workout_missed","sport_saved","scheduled_review"]);

export class PekiReadError extends Error {
  readonly code: "plan_read_failed" | "activity_read_failed";
  constructor(code: "plan_read_failed" | "activity_read_failed") { super(code); this.code = code; }
}

/** Columns read per table; the database tests use exactly these lists. */
export const ACTIVITY_COLUMNS = "id,activity_type,activity_date,duration_minutes,distance_km,source,source_key,validation_status,metadata";
export const GARMIN_IMPORT_COLUMNS = GARMIN_TIMELINE_COLUMNS;
export const PLAN_COLUMNS = "state,updated_at";

/**
 * Earliest record read: the start of the eight completed Europe/Zurich calendar weeks,
 * with a two-day margin for time-zone offsets. Exact day filtering happens in the
 * shared eligibility module, so a run on the first window day is never cut off.
 */
export function activityReadCutoff(now: Date): string {
  const { windowStart } = pekiAnalysisWindow(now);
  return pekiAddDays(windowStart, -2) + "T00:00:00.000Z";
}

export async function loadActivities(user: PekiDbClient, userId: string, now: Date): Promise<Activity[]> {
  const cutoff = activityReadCutoff(now);
  const [regular, imported] = await Promise.all([
    user.from("activities").select(ACTIVITY_COLUMNS)
      .eq("user_id", userId).gte("activity_date", cutoff).order("activity_date", { ascending: false }).limit(500),
    user.from("garmin_activity_imports").select(GARMIN_IMPORT_COLUMNS)
      .eq("user_id", userId).gte("started_at", cutoff).order("started_at", { ascending: false }).limit(500),
  ]);
  if (regular.error || imported.error) throw new PekiReadError("activity_read_failed");
  const activities = ((regular.data ?? []) as DatabaseActivityRow[]).map((row) => activityFromDatabaseRow(row));
  return buildActivityTimeline(activities, (imported.data ?? []) as GarminTimelineImport[]);
}

/** Returns null only when the caller genuinely has no saved plan; read errors throw. */
async function readSaved(user: PekiDbClient, userId: string) {
  const { data, error } = await user.from("peki_coach_state").select(PLAN_COLUMNS).eq("user_id", userId).maybeSingle();
  if (error) throw new PekiReadError("plan_read_failed");
  const state = decodePekiState(data?.state);
  return state && data ? { state, updatedAt: data.updated_at as string } : null;
}

export async function handlePekiAdaptiveRequest(request: Request, deps: PekiAdaptiveDeps): Promise<Response> {
  const origin = request.headers.get("Origin");
  const corsConfig: CorsSettings = {
    allowedOrigins: deps.env("ALLOWED_ORIGINS") ?? "",
    allowLocalhost: deps.env("ALLOW_LOCALHOST_ORIGINS") !== "false",
    vercelPreviewProject: deps.env("VERCEL_PREVIEW_PROJECT_SLUG") ?? "mylvl",
    vercelPreviewTeam: deps.env("VERCEL_PREVIEW_TEAM_SLUG") ?? "nikuristic1996-5844s-projects",
  };
  const response = (body: unknown, status: number) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders(origin, corsConfig), "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  const enabled = deps.env("PEKI_AUTO_APPLY_ENABLED") === "true";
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

  // Reads go through the caller's JWT and therefore through owner-only RLS.
  const user = deps.createClient(url, anon, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: auth, error: authError } = await user.auth.getUser(token);
  if (authError || !auth.user) return response({ error: "invalid_session" }, 401);
  const userId = auth.user.id;
  // The service role is used only for the two SECURITY DEFINER RPCs below and is
  // created lazily, so `status` and `preview` never hold a service-role client.
  const adminClient = () => deps.createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return response({ error: "invalid_request" }, 400);
    body = parsed as Record<string, unknown>;
    if (Object.keys(body).some((key) => !["action","trigger","eventId"].includes(key))) return response({ error: "invalid_request" }, 400);
  } catch { return response({ error: "invalid_json" }, 400); }

  if (body.action === "status") {
    try {
      const saved = await readSaved(user, userId);
      return response({ enabled, userEnabled: saved?.state.plan.profile.automaticAdaptationEnabled === true, ruleVersion: "6.10.9.2" }, 200);
    } catch (error) {
      return response({ error: error instanceof PekiReadError ? error.code : "status_failed" }, 503);
    }
  }
  if (body.action === "preview") {
    // Read-only simulation: same data basis and decision logic as `evaluate`, usable
    // while the automatic adaptation is off. Only JWT-scoped SELECTs; no RPC, no write.
    if (body.trigger !== undefined || body.eventId !== undefined) return response({ error: "invalid_request" }, 400);
    try {
      const clock = deps.now?.() ?? new Date();
      const saved = await readSaved(user, userId);
      const activities = saved ? await loadActivities(user, userId, clock) : [];
      return response(simulatePekiAdaptation(saved?.state ?? null, activities, clock.toISOString(), { enabled }), 200);
    } catch (error) {
      if (error instanceof PekiReadError) return response({ error: error.code }, 503);
      return response({ error: "simulation_failed" }, 500);
    }
  }
  if (body.action === "revert") {
    if (typeof body.eventId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.eventId)) return response({ error: "invalid_event" }, 400);
    const { data, error } = await adminClient().rpc("peki_revert_adaptation", { p_user_id: userId, p_event_id: body.eventId });
    if (error) return response({ error: "revert_failed" }, 409);
    return response(data, 200);
  }
  if (body.action !== "evaluate" || typeof body.trigger !== "string" || !allowedTriggers.has(body.trigger)) {
    return response({ error: "invalid_request" }, 400);
  }
  if (!enabled) return response({ status: "disabled" }, 200);
  const trigger = body.trigger;

  try {
    const clock = deps.now?.() ?? new Date();
    const now = clock.toISOString();
    const current = await readSaved(user, userId);
    if (!current) return response({ status: "no_plan" }, 200);
    if (current.state.plan.profile.automaticAdaptationEnabled !== true) return response({ status: "user_disabled" }, 200);
    const activities = await loadActivities(user, userId, clock);
    const analysis = analyzePekiTraining(activities, current.state.plan, now);
    const paces = recommendPekiPaces(current.state.plan.profile, activities, current.state.plan, now);
    const preview = previewPekiAdaptations(activities, analysis, paces, current.state.plan, now);
    const proposal = preview.proposals[0];
    if (!proposal) return response({ status: preview.status, reason: preview.reasonKey }, 200);

    // Re-read both the plan and training inputs immediately before apply. The
    // database CAS is the final arbiter for concurrent edits/completions.
    const fresh = await readSaved(user, userId);
    if (!fresh || fresh.state.plan.profile.automaticAdaptationEnabled !== true ||
        fresh.updatedAt !== current.updatedAt || JSON.stringify(fresh.state) !== JSON.stringify(current.state)) {
      return response({ status: "stale" }, 409);
    }
    // The fingerprint is taken BEFORE the activities are read again: a change after
    // this point makes the database's own recomputation under the plan lock differ,
    // so apply answers `stale`. (Taken after the read, a change in between would go
    // unnoticed.)
    const admin = adminClient();
    const basisSince = activityReadCutoff(clock);
    const basis = await admin.rpc("peki_activity_basis_fingerprint", { p_user_id: userId, p_since: basisSince });
    if (basis.error || typeof basis.data !== "string") return response({ error: "activity_basis_failed" }, 503);
    const freshActivities = await loadActivities(user, userId, clock);
    const freshAnalysis = analyzePekiTraining(freshActivities, fresh.state.plan, now);
    const freshPaces = recommendPekiPaces(fresh.state.plan.profile, freshActivities, fresh.state.plan, now);
    const freshPreview = previewPekiAdaptations(freshActivities, freshAnalysis, freshPaces, fresh.state.plan, now);
    const freshProposal = freshPreview.proposals.find((item) => item.idempotencyKey === proposal.idempotencyKey);
    if (!freshProposal) return response({ status: "stale" }, 409);
    const nextState = preparePekiAppliedState(fresh.state, freshProposal, now);
    if (!nextState) return response({ status: "ineligible" }, 200);
    const event = {
      idempotencyKey: freshProposal.idempotencyKey, ruleVersion: freshProposal.ruleVersion, trigger,
      action: freshProposal.action, targetWorkoutId: freshProposal.targetWorkoutId, reasonKey: freshProposal.reasonKey,
      confidence: freshProposal.confidence, before: freshProposal.before, after: freshProposal.after,
      dataBasisKeys: freshProposal.dataBasisKeys.slice(0,12), heuristicKeys: freshProposal.heuristicKeys.slice(0,12),
      evidenceClaimIds: freshProposal.evidenceClaimIds.slice(0,12), basePlanFingerprint: freshProposal.basePlanFingerprint,
      activityBasis: { since: basisSince, fingerprint: basis.data },
    };
    const { data, error } = await admin.rpc("peki_apply_adaptation", {
      p_user_id: userId, p_expected_state: fresh.state, p_expected_updated_at: fresh.updatedAt,
      p_idempotency_key: freshProposal.idempotencyKey, p_next_state: nextState, p_event: event,
    });
    if (error) return response({ error: "apply_failed" }, 409);
    return response(data, 200);
  } catch (error) {
    if (error instanceof PekiReadError) return response({ error: error.code }, 503);
    return response({ error: "evaluation_failed" }, 500);
  }
}
