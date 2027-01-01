import { tokenClaims } from "../_shared/previewLock.ts";
// deno-lint-ignore no-import-prefix -- Supabase Edge Runtime resolves npm: imports natively.
import { createClient } from "npm:@supabase/supabase-js@2";
import { finishAward, prepareAward, type ReservedActivity } from "../../../shared/domain/exp/awardService.ts";
import { activityPlausibility } from "../../../shared/domain/exp/activityPlausibility.ts";
import { normalizeActivityType } from "../../../shared/domain/exp/gameEngine.ts";
import { parseCameraExerciseSubmission, type CameraExerciseType } from "../../../shared/domain/camera/cameraValidation.ts";

import { corsHeaders, isOriginAllowed } from "../_shared/cors.ts";
const corsSettings = {
  allowedOrigins: Deno.env.get("ALLOWED_ORIGINS") ?? "",
  allowLocalhost: Deno.env.get("ALLOW_LOCALHOST_ORIGINS") !== "false",
  vercelPreviewProject: Deno.env.get("VERCEL_PREVIEW_PROJECT_SLUG") ?? "mylvl",
  vercelPreviewTeam: Deno.env.get("VERCEL_PREVIEW_TEAM_SLUG") ?? "nikuristic1996-5844s-projects",
};
const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin, corsSettings), "Content-Type": "application/json" },
  });

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") {
    if (!isOriginAllowed(origin, corsSettings)) return new Response(null, { status: 403, headers: { "Vary": "Origin" } });
    return new Response(null, { status: 204, headers: corsHeaders(origin, corsSettings) });
  }
  if (!isOriginAllowed(origin, corsSettings)) return new Response(JSON.stringify({ error: "Origin is not allowed." }), {
    status: 403,
    headers: { ...corsHeaders(origin, corsSettings), "Content-Type": "application/json" },
  });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405, origin);

  const authorization = request.headers.get("Authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return json({ error: "Sign in is required." }, 401, origin);

  const url = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !publishableKey || !serviceRoleKey) {
    return json({ error: "Secure award service is not configured." }, 503, origin);
  }

  const userClient = createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const adminClient = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "Your session is invalid or expired." }, 401, origin);

    const limit = 64 * 1024;
    if (Number(request.headers.get("content-length")) > limit) return json({ error:"Request too large" },413,origin);
    const reader = request.body?.getReader();
    const bytes = new Uint8Array(limit);
    let used = 0;
    while (reader) {
      const {value,done} = await reader.read();
      if (done) break;
      if (used + value.length > limit) {
        await reader.cancel();
        return json({error:"Request too large"},413,origin);
      }
      bytes.set(value,used);
      used += value.length;
    }
    let body;
    try { body = JSON.parse(new TextDecoder().decode(bytes.subarray(0,used))); }
    catch { return json({error:"Invalid JSON"},400,origin); }
    const requestKey = typeof body?.requestKey === "string" ? body.requestKey : "";
    const incoming = body?.activity;
    if (!requestKey || !incoming || typeof incoming !== "object") {
      return json({ error: "An idempotency key and activity are required." }, 400, origin);
    }
    const activityType = normalizeActivityType(incoming.type);
    if (!activityType) return json({ error: "Unknown or unsupported activity type." }, 400, origin);

    // Whitelist client fields. Any client-submitted XP, validation status, or level is ignored.
    const cameraResult = incoming.source === "camera" ? parseCameraExerciseSubmission(incoming.exerciseSession, activityType as CameraExerciseType) : null;
    const isNoseCounter = incoming.source === "nose_counter";
    if (isNoseCounter) {
      const reps = Number(incoming.reps ?? incoming.repetitions);
      const sessionDate = new Date(String(incoming.date ?? ""));
      const duration = Number(incoming.duration);
      if (activityType !== "pushups" || incoming.noseCounterConfirmed !== true || !Number.isInteger(reps) || reps < 1 || reps > 500) {
        return json({ error: "Nose Counter submissions require a confirmed set of 1–500 push-ups." }, 400, origin);
      }
      if (!Number.isFinite(duration) || duration < 1 || duration > 180 || !Number.isFinite(sessionDate.getTime()) || Math.abs(Date.now() - sessionDate.getTime()) > 3 * 60 * 60_000) {
        return json({ error: "Nose Counter sets must have a valid duration and recent session time." }, 400, origin);
      }
      if (incoming.sourceKey !== requestKey) return json({ error: "The Nose Counter session and idempotency keys must match." }, 400, origin);
    }
    let cameraData = null;
    if (incoming.source === "camera") {
      if (!["pushups", "squats", "situps", "plank"].includes(activityType) || !cameraResult?.ok) {
        return json({ error: cameraResult && !cameraResult.ok ? cameraResult.error : "Camera sessions support push-ups, squats, sit-ups and planks." }, 400, origin);
      }
      cameraData = cameraResult.value;
      if (requestKey !== cameraData.sessionId || incoming.sourceKey !== cameraData.sessionId) {
        return json({ error: "Camera session and idempotency keys must match." }, 400, origin);
      }
      const sessionDate = new Date(String(incoming.date ?? ""));
      if (!Number.isFinite(sessionDate.getTime()) || Math.abs(Date.now() - sessionDate.getTime()) > 15 * 60_000) {
        return json({ error: "Camera exercise sessions must be submitted close to their recording time." }, 400, origin);
      }
    }
    if (incoming.source !== "manual" && incoming.source !== "screenshot" && incoming.source !== "camera" && !isNoseCounter) {
      return json({ error: "Provider activities must enter through their authenticated server integration." }, 400, origin);
    }
    const bundle = incoming.proofDigests;
    if (bundle !== undefined) {
      if (incoming.source !== "screenshot" || incoming.proofDigest !== undefined || !Array.isArray(bundle)
        || bundle.length < 2 || bundle.length > 5 || new Set(bundle).size !== bundle.length
        || bundle.some((h: unknown) => typeof h !== "string" || !/^[0-9a-f]{64}$/.test(h))) {
        return json({error:"Invalid screenshot bundle."},422,origin);
      }
      incoming.proofDigest = [...bundle].sort()[0];
    }
    const activity = {
      edge_session: tokenClaims(authorization).session_id,
      activity_type: activityType,
      activity_date: incoming.date,
      duration_minutes: incoming.duration,
      distance_km: incoming.distance,
      distance_meters: incoming.distanceMeters,
      steps: incoming.steps,
      calories: incoming.calories,
      active_calories: incoming.activeCalories,
      repetitions: cameraData?.metricType === "repetitions" ? cameraData.detectedAmount : incoming.repetitions ?? incoming.reps,
      hold_seconds: cameraData?.metricType === "hold_seconds" ? cameraData.detectedAmount : incoming.holdSeconds,
      notes: incoming.notes,
      source: incoming.source,
      source_key: incoming.sourceKey,
      ...(incoming.source === "screenshot" ? {
        proof_digest: incoming.proofDigest,
        proof_digests: bundle,
        target_id: incoming.targetId,
        resting_calories: incoming.restingCalories,
        duration_seconds: incoming.durationSeconds,
        // Client provenance is untrusted.
        proof_details: incoming.proofDetails,
        review_origin: incoming.reviewOrigin,
      } : {}),
      screenshot_confirmed: incoming.source === "screenshot" && incoming.screenshotConfirmed === true,
      demo: incoming.demo === true,
      exercise_validation: cameraData ?? undefined,
      nose_counter_confirmed: isNoseCounter,
    };
    if (activity.source === "screenshot") {
      const date = new Date(String(activity.activity_date ?? ""));
      const duration = Number(activity.duration_minutes);
      const distance = Number(activity.distance_km);
      if (!Number.isFinite(date.getTime()) || date.getTime() > Date.now() + 120_000 || date.getTime() < Date.UTC(2000, 0, 1)) {
        return json({ error: "Enter a valid activity date and start time that is not in the future." }, 400, origin);
      }
      if (!Number.isFinite(duration) || duration <= 0 || duration > 1440) {
        return json({ error: "Activity duration must be between 1 minute and 24 hours." }, 400, origin);
      }
      const requiresDistance = activity.activity_type === "running" || activity.activity_type === "cycling" || activity.activity_type === "swimming";
      if ((requiresDistance && (!Number.isFinite(distance) || distance <= 0)) || (Number.isFinite(distance) && distance > 1000)) {
        return json({ error: "Activity distance must be greater than 0 and no more than 1,000 km." }, 400, origin);
      }
    }
    if (activity.source === "screenshot") {
      const check = activityPlausibility(activityType, activity);
      if (!check.ok) return json({ error: "Activity measurements require review.", reason: check.reason }, 422, origin);
    }
    if (activity.source === "screenshot") {
      if (!incoming.proofDigest) return json({error:"Bitte MYLVL aktualisieren und den Screenshot erneut importieren.",code:"update_required"},426,origin);
      if (used > 16384) return json({error:"Screenshot request too large"},413,origin);
      if (typeof incoming.proofDigest !== "string" || !/^[0-9a-f]{64}$/.test(incoming.proofDigest)
        || !activity.screenshot_confirmed || activity.demo
        || (incoming.targetId != null && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(incoming.targetId))
        || (incoming.restingCalories != null && (!Number.isSafeInteger(incoming.restingCalories) || incoming.restingCalories < 0))
        || (incoming.durationSeconds != null && (!Number.isSafeInteger(incoming.durationSeconds)
          || Math.abs(incoming.durationSeconds / 60 - Number(activity.duration_minutes)) > 0.005))
        || JSON.stringify(incoming.proofDetails ?? {}).length > 512
        || JSON.stringify(incoming.reviewOrigin ?? {}).length > 2048) {
        return json({ error: "Invalid screenshot evidence." }, 422, origin);
      }
      // Only this versioned RPC can book screenshots. No legacy fallback.
      let result: Record<string, unknown> | null = null;
      for (let i=0; i<6; i++) {
        const {data, error}: {data: (ReservedActivity & {quote?:boolean;request_key:string}) | null;error:{code:string}|null} = await adminClient.rpc(bundle ? "book_screenshot_bundle" : "book_screenshot_v2", {
          p_user_id:authData.user.id, p_activity:activity, p_result:result,
        });
        if (error) {
          if (error.code==="MP403") return json({error:"Personal Preview ist schreibgeschützt."},403,origin);
          if (error.code==="MP410") return json({error:"Mindestens ein Bild wurde bereits verwendet. Bitte Auswahl prüfen."},409,origin);
          if (error.code==="MP409") return json({error:"Aktivität prüfen und Zuordnung erneut wählen."},409,origin);
          if (error.code==="MP429") return json({error:"Nachweislimit erreicht."},429,origin);
          return json({error:"Screenshot-Buchung pausiert. Bitte später erneut versuchen."},503,origin);
        }
        if (!data?.quote) return json(data,200,origin);
        result = {...prepareAward(data,data.request_key), before:data.daily_metric_before};
      }
      return json({error:"Buchung wiederholen."},503,origin);
    }
    const reserveFunction = activity.source === "camera" ? "reserve_camera_exercise_award"
      : activity.source === "nose_counter" ? "reserve_nose_counter_award" : "reserve_screenshot_activity_award";
    const { data: rawReservation, error: reserveError } = await adminClient.rpc(reserveFunction, {
      p_user_id: authData.user.id,
      p_request_key: requestKey,
      p_activity: activity,
    });
    if (reserveError) {
      if (reserveError.code === "MP403") return json({error:"Personal Preview ist schreibgeschützt."},403,origin);
      if (reserveError.code === "MP409") return json({ error: "Evidence or activity conflict." }, 409, origin);
      if (["MP503", "55P03", "40001"].includes(reserveError.code)) {
        return json({ error: "Activity booking is temporarily unavailable. Please retry." }, 503, origin);
      }
      console.error("Activity reservation failed", reserveError.code);
      return json({ error: "Could not reserve this activity safely." }, 500, origin);
    }
    const reservation = (Array.isArray(rawReservation) ? rawReservation[0] : rawReservation) as ReservedActivity;
    if (!reservation?.activity_id) return json({ error: "Activity matching requires review." }, 409, origin);
    if (reservation.status !== "pending") {
      return json(reservation, 200, origin);
    }

    const reservedKey = (reservation as ReservedActivity & { request_key?: string }).request_key ?? requestKey;
    const prepared = prepareAward(reservation, reservedKey);
    const finalized = await finishAward(reservation, prepared, async (result) => {
      const { data, error } = await adminClient.rpc("finalize_activity_award", {
        p_user_id: authData.user.id,
        p_request_key: result.requestKey,
        p_result_status: result.status,
        p_exp_amount: result.xp,
        p_validation_status: result.validationStatus,
        p_rule_version: result.ruleVersion,
        p_result_metadata: result.metadata,
      });
      if (error) throw error;
      return Array.isArray(data) ? data[0] : data;
    });
    return json(finalized, 200, origin);
  } catch (error) {
    console.error("Award processing failed", error instanceof Error ? error.message : "unknown error");
    return json({ error: "Could not finish processing this activity. You can safely retry." }, 500, origin);
  }
});

