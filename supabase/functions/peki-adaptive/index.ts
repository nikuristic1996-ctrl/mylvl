import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, isOriginAllowed } from "../_shared/cors.ts";
import { analyzePekiTraining } from "../../../src/pekiAnalysis.ts";
import { previewPekiAdaptations, preparePekiAppliedState } from "../../../src/pekiAdaptation.ts";
import { recommendPekiPaces } from "../../../src/pekiPace.ts";
import { decodePekiState } from "../../../src/pekiState.ts";
import type { Activity } from "../../../src/domain.ts";

const corsConfig = {
  allowedOrigins: Deno.env.get("ALLOWED_ORIGINS") ?? "",
  allowLocalhost: Deno.env.get("ALLOW_LOCALHOST_ORIGINS") !== "false",
  vercelPreviewProject: Deno.env.get("VERCEL_PREVIEW_PROJECT_SLUG") ?? "mylvl",
  vercelPreviewTeam: Deno.env.get("VERCEL_PREVIEW_TEAM_SLUG") ?? "nikuristic1996-5844s-projects",
};
const response = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin, corsConfig), "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
const allowedTriggers = new Set(["app_open","activity_saved","workout_feedback","workout_missed","sport_saved","scheduled_review"]);
const enabled = Deno.env.get("PEKI_AUTO_APPLY_ENABLED") === "true";

type DbActivity = {
  id: string; activity_type: string; activity_date: string; duration_minutes: number | null;
  distance_km: number | null; source: string | null; source_key: string | null;
  validation_status: string | null; metadata: Record<string, unknown> | null;
};
type GarminActivity = {
  provider_activity_id: string; activity_type: string; started_at: string; duration_seconds: number | null;
  distance_meters: number | null; data_quality: string; linked_activity_id: string | null;
};
function fromActivity(row: DbActivity): Activity | null {
  const typeMap: Record<string, Activity["type"]> = {
    running:"Running", walking:"Walking", strength:"Strength", bodyweight:"Bodyweight",
    yoga:"Yoga", pilates:"Pilates", cycling:"Cycling", swimming:"Swimming", other:"Other",
    pushups:"Push-ups", squats:"Squats", situps:"Sit-ups", plank:"Plank", pullups:"Pull-ups",
  };
  const type = typeMap[String(row.activity_type).toLowerCase()];
  if (!type || !row.activity_date || !Number.isFinite(Number(row.duration_minutes))) return null;
  const metadata = row.metadata ?? {};
  const source = ["manual","screenshot","provider","camera","nose_counter"].includes(String(row.source))
    ? row.source as Activity["source"] : "manual";
  return {
    id: row.id, type, date: row.activity_date, duration: Number(row.duration_minutes),
    ...(row.distance_km == null ? {} : { distance: Number(row.distance_km) }),
    xp: 0, source, sourceKey: row.source_key ?? undefined,
    validationStatus: row.validation_status as Activity["validationStatus"],
    demo: metadata.demo === true,
    providerDetails: metadata.providerDetails as Activity["providerDetails"],
  };
}
type AdminClient = SupabaseClient<any, "public", any>;
async function loadActivities(admin: AdminClient, userId: string): Promise<Activity[]> {
  const cutoff = new Date(Date.now() - 56 * 86_400_000).toISOString();
  const [regular, imported] = await Promise.all([
    admin.from("activities").select("id,activity_type,activity_date,duration_minutes,distance_km,source,source_key,validation_status,metadata")
      .eq("user_id", userId).gte("activity_date", cutoff).order("activity_date", { ascending: false }).limit(500),
    admin.from("garmin_activity_imports").select("provider_activity_id,activity_type,started_at,duration_seconds,distance_meters,data_quality,linked_activity_id")
      .eq("user_id", userId).gte("started_at", cutoff).order("started_at", { ascending: false }).limit(500),
  ]);
  if (regular.error || imported.error) throw new Error("activity_read_failed");
  const result = (regular.data ?? []).map((row) => fromActivity(row as DbActivity)).filter((row): row is Activity => row !== null);
  const represented = new Set((regular.data ?? []).map((row) => String((row as DbActivity).id)));
  for (const raw of imported.data ?? []) {
    const row = raw as GarminActivity;
    if (row.linked_activity_id && represented.has(row.linked_activity_id)) continue;
    if (String(row.activity_type).toLowerCase() !== "running" || !row.started_at ||
        !Number.isFinite(Number(row.duration_seconds)) || !Number.isFinite(Number(row.distance_meters))) continue;
    result.push({
      id: "garmin-import:" + row.provider_activity_id, type: "Running", date: row.started_at,
      duration: Number(row.duration_seconds) / 60, distance: Number(row.distance_meters) / 1000,
      xp: 0, source: "provider", sourceKey: row.provider_activity_id,
      validationStatus: row.data_quality === "complete" ? "provider_verified" : "legacy_unreviewed",
      providerDetails: {
        timerDurationSeconds: Number(row.duration_seconds), elapsedDurationSeconds: null, movingDurationSeconds: null,
        paceSecondsPerKm: null, averageHeartRateBpm: null, maximumHeartRateBpm: null, caloriesKcal: null,
        elevationGainMeters: null, averageCadenceStepsPerMinute: null,
        dataQuality: row.data_quality === "complete" ? "complete" : "partial",
        awardStatus: "history_only", awardReason: null, possibleDuplicateCount: 0,
      },
    });
  }
  return result;
}
async function readSaved(admin: AdminClient, userId: string) {
  const { data, error } = await admin.from("peki_coach_state").select("state,updated_at").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("plan_read_failed");
  const state = decodePekiState(data?.state);
  return state && data ? { state, updatedAt: data.updated_at as string } : null;
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") {
    if (!isOriginAllowed(origin, corsConfig)) return new Response(null, { status: 403, headers: { "Vary": "Origin" } });
    return new Response(null, { status: 204, headers: corsHeaders(origin, corsConfig) });
  }
  if (!isOriginAllowed(origin, corsConfig)) return response({ error: "origin_not_allowed" }, 403, origin);
  if (request.method !== "POST") return response({ error: "method_not_allowed" }, 405, origin);
  const bearer = request.headers.get("Authorization") ?? "";
  const token = bearer.startsWith("Bearer ") ? bearer.slice(7) : "";
  if (!token) return response({ error: "authentication_required" }, 401, origin);
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return response({ error: "configuration_missing" }, 503, origin);

  const userClient = createClient(url, anon, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: auth, error: authError } = await userClient.auth.getUser(token);
  if (authError || !auth.user) return response({ error: "invalid_session" }, 401, origin);
  const userId = auth.user.id;
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return response({ error: "invalid_request" }, 400, origin);
    body = parsed as Record<string, unknown>;
    if (Object.keys(body).some((key) => !["action","trigger","eventId"].includes(key))) return response({ error: "invalid_request" }, 400, origin);
  } catch { return response({ error: "invalid_json" }, 400, origin); }

  if (body.action === "status") {
    const saved = await readSaved(admin, userId).catch(() => null);
    return response({ enabled, userEnabled: saved?.state.plan.profile.automaticAdaptationEnabled === true, ruleVersion: "6.10.9.2" }, 200, origin);
  }
  if (body.action === "revert") {
    if (typeof body.eventId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.eventId)) return response({ error: "invalid_event" }, 400, origin);
    const { data, error } = await admin.rpc("peki_revert_adaptation", { p_user_id: userId, p_event_id: body.eventId });
    if (error) return response({ error: "revert_failed" }, 409, origin);
    return response(data, 200, origin);
  }
  if (body.action !== "evaluate" || typeof body.trigger !== "string" || !allowedTriggers.has(body.trigger)) {
    return response({ error: "invalid_request" }, 400, origin);
  }
  if (!enabled) return response({ status: "disabled" }, 200, origin);
  const trigger = body.trigger;
  const current = await readSaved(admin, userId).catch(() => null);
  if (!current) return response({ status: "no_plan" }, 200, origin);
  if (current.state.plan.profile.automaticAdaptationEnabled !== true) return response({ status: "user_disabled" }, 200, origin);

  try {
    const activities = await loadActivities(admin, userId);
    const now = new Date().toISOString();
    const analysis = analyzePekiTraining(activities, current.state.plan);
    const paces = recommendPekiPaces(current.state.plan.profile, activities, current.state.plan, now);
    const preview = previewPekiAdaptations(activities, analysis, paces, current.state.plan, now);
    const proposal = preview.proposals[0];
    if (!proposal) return response({ status: preview.status, reason: preview.reasonKey }, 200, origin);

    // Re-read both the plan and training inputs immediately before apply. The
    // database CAS is the final arbiter for concurrent edits/completions.
    const fresh = await readSaved(admin, userId);
    if (!fresh || fresh.state.plan.profile.automaticAdaptationEnabled !== true ||
        fresh.updatedAt !== current.updatedAt || JSON.stringify(fresh.state) !== JSON.stringify(current.state)) {
      return response({ status: "stale" }, 409, origin);
    }
    const freshActivities = await loadActivities(admin, userId);
    const freshAnalysis = analyzePekiTraining(freshActivities, fresh.state.plan);
    const freshPaces = recommendPekiPaces(fresh.state.plan.profile, freshActivities, fresh.state.plan, now);
    const freshPreview = previewPekiAdaptations(freshActivities, freshAnalysis, freshPaces, fresh.state.plan, now);
    const freshProposal = freshPreview.proposals.find((item) => item.idempotencyKey === proposal.idempotencyKey);
    if (!freshProposal) return response({ status: "stale" }, 409, origin);
    const nextState = preparePekiAppliedState(fresh.state, freshProposal, now);
    if (!nextState) return response({ status: "ineligible" }, 200, origin);
    const event = {
      idempotencyKey: freshProposal.idempotencyKey, ruleVersion: freshProposal.ruleVersion, trigger,
      action: freshProposal.action, targetWorkoutId: freshProposal.targetWorkoutId, reasonKey: freshProposal.reasonKey,
      confidence: freshProposal.confidence, before: freshProposal.before, after: freshProposal.after,
      dataBasisKeys: freshProposal.dataBasisKeys.slice(0,12), heuristicKeys: freshProposal.heuristicKeys.slice(0,12),
      evidenceClaimIds: freshProposal.evidenceClaimIds.slice(0,12), basePlanFingerprint: freshProposal.basePlanFingerprint,
    };
    const { data, error } = await admin.rpc("peki_apply_adaptation", {
      p_user_id: userId, p_expected_state: fresh.state, p_expected_updated_at: fresh.updatedAt,
      p_idempotency_key: freshProposal.idempotencyKey, p_next_state: nextState, p_event: event,
    });
    if (error) return response({ error: "apply_failed" }, 409, origin);
    return response(data, 200, origin);
  } catch {
    return response({ error: "evaluation_failed" }, 500, origin);
  }
});
