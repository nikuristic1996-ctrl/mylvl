// In-memory test double for the Supabase HTTP surface the MYLVL browser app uses.
//
// SIMULATED BACKEND: this double is for browser behaviour tests only. It reproduces the
// request/response contract (Auth, PostgREST, RPC, Edge Functions) so the real, built app
// can run end-to-end without a network, real accounts or production data. Award amounts are
// not re-implemented here: the double calls the real shared server code (`prepareAward`,
// `normalizeActivityType` from supabase/functions/_shared). The real Deno handler, SQL
// reservation functions and RLS are covered by tests/phase2.integration.test.mjs against a
// local Supabase stack in CI ("integration" job of phase6-camera.yml).
import { randomUUID } from "node:crypto";
import { prepareAward } from "../../../shared/domain/exp/awardService.ts";
import { normalizeActivityType } from "../../../shared/domain/exp/gameEngine.ts";
import { pekiLocalDay } from "../../../shared/domain/peki/pekiRunEligibility.ts";
import { detailsByActivity, runDetailsOk } from "../../../shared/domain/activity/runDetails.ts";
import { handleScientificAction } from "../../../shared/domain/peki/scientific/server.ts";
import { activityFromDatabaseRow } from "../../../shared/domain/activity/activityRow.ts";
import { buildActivityTimeline } from "../../../shared/domain/activity/activityTimeline.ts";
import { createScientificDb, guardPlanReturn, guardStateWrite, GuardError } from "../../support/scientificDbFake.mjs";

/** Clock of the double's auth layer; tests replaying a dated plan state shift it together with the page clock. */
export const e2eClock = { offsetMs: 0 };
const nowMs = () => Date.now() + e2eClock.offsetMs;
const b64url = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

/**
 * A JWT-shaped, unsigned test token. Never valid against a real Supabase project. Like Supabase, it carries a
 * `session_id` claim: every sign-in is a new session, a token refresh keeps it.
 */
export function fakeAccessToken(user, expiresInSeconds = 3600, sessionId = randomUUID()) {
  const exp = Math.floor(nowMs() / 1000) + expiresInSeconds;
  return [b64url({ alg: "HS256", typ: "JWT" }), b64url({ sub: user.id, email: user.email, aud: "authenticated", role: "authenticated", exp, session_id: sessionId }), "e2e-test-signature"].join(".");
}

/** Refresh token of the double: `e2e-refresh-<user id>~<session id>` (the session id part is optional). */
/** Password of every synthetic account for the password grant (smoke-test dry run only). */
export const E2E_PASSWORD = "e2e-password-not-secret";
export const fakeRefreshToken = (user, sessionId) => `e2e-refresh-${user.id}~${sessionId}`;

export function fakeSession(user, sessionId = randomUUID(), expiresIn = 3600) {
  return {
    access_token: fakeAccessToken(user, expiresIn, sessionId),
    refresh_token: fakeRefreshToken(user, sessionId),
    token_type: "bearer",
    expires_in: expiresIn,
    expires_at: Math.floor(nowMs() / 1000) + expiresIn,
    user: authUser(user),
  };
}

function authUser(user) {
  return { id: user.id, aud: "authenticated", role: "authenticated", email: user.email,
    email_confirmed_at: user.emailConfirmed === false ? null : "2026-01-01T00:00:00Z",
    app_metadata: { provider: "email", ...(user.appMetadata ?? {}) }, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
}

const USER_TABLES = {
  profiles: "id", activities: "user_id", experience_transactions: "user_id", user_progress: "user_id",
  season_history: "user_id", user_cosmetic_rewards: "user_id", season_progress: "user_id",
  garmin_activity_imports: "user_id", peki_coach_state: "user_id", peki_adaptation_events: "user_id", peki_race_forecast_snapshots: "user_id",
  // Read only by the production smoke-test dry run (data checksum before/after); the app does not use them.
  // Proposal supabase/proposals/activity_run_details.sql; `config.missingTables` shows the state before the migration.
  activity_run_details: "user_id",
  garmin_sync_state: "user_id", peki_activity_links: "user_id", activity_award_attempts: "user_id",
  daily_step_settlements: "user_id", permanent_level_history: "user_id",
};
const PUBLIC_TABLES = new Set(["seasons", "season_reward_catalog"]);

export function createSupabaseDouble() {
  const db = Object.fromEntries([...Object.keys(USER_TABLES), ...PUBLIC_TABLES].map((name) => [name, []]));
  const users = new Map();
  const passwords = new Map();
  /** Sessions ended by /auth/v1/logout: their refresh token and /auth/v1/user stop working (like GoTrue). */
  const revokedSessions = new Set();
  /** Refresh-token state per session id: { userId, current, previous, rotatedAt }. */
  const refreshSessions = new Map();
  let refreshCounter = 0;
  const sessionIdOf = (refreshToken) => refreshToken.replace("e2e-refresh-", "").split("~")[1];
  const awardAttempts = new Map(); // `${userId}:${requestKey}` → response body
  /** Every request the app sent, for assertions (method, path, body). */
  const requests = [];
  const config = {
    // Package 2B: a synthetic test_only context for the Package 2 blocks (null = production default: everything locked).
    package2Context: null,
    /** Fixed server time of the scientific double (ISO), for replayed plan states; null = real time. */
    scientificNow: null,
    /** Stage A/B: synthetic approvals (tests only); null = as in production, everything closed. Then the update in place is locked too. */
    developmentContext: null,
    /** Package 3: same rule (null = locked, as in production). */
    package3Context: null,
    /** Package 4: same rule (null = locked, as in production). */
    package4Context: null,
    garminStatus: "ok", // "ok" | "error" | "invalid"
    /** Garmin server key configured (manual historical EXP awards on); false = setup required (default). */
    garminConfigured: false,
    /** Extra fields of the Garmin status answer (last sync, last error code, automatic EXP state), e.g. for screenshots. */
    garminStatusExtra: null,
    /** Answer of get_my_progression_stats per user id (default: empty object, as for an account without statistics). */
    progressionStats: {},
    pekiServerEnabled: false, // fail-closed default; tests switch it on explicitly
    pekiStatusError: false,
    pekiEvaluateState: null, // state document returned by an "evaluate" call; an array answers call by call
    pekiEvaluateError: false, // evaluate answers 500 (server or network failure); 409 answers like a refused apply RPC
    pekiRevertResult: "reverted", // "reverted" | "stale"
    /**
     * Phase 9.5d.5: scientific pilot state of the simulated database (supabase/proposals/peki_scientific_server_9_5d5.sql).
     * Default off. Tests change it only through `scientific.setMode` / `scientific.setGrant` (service-role actions).
     */
    otpEmails: [],
    signupEmails: [],
    recoveryEmails: [],
    recoveryRedirects: [],
    oauthRequests: [],
    /** Tables that do not exist yet (PostgREST: PGRST205). */
    missingTables: {},
    /** Trend of several runs: synthetic approvals (tests only); null = closed as in production. */
    trendContext: null,
    /** REST tables that answer 500 (simulated database outage), e.g. { activities: true }, or only for one user id. */
    restErrors: {},
    /** Artificial response delays in ms, keyed by path or "path:action", to reproduce races. An array delays call by call. */
    delays: {},
    /**
     * Like `delays`, but the answer is computed on arrival and only sent late (a slow network on the way
     * back): the late answer shows the data as it was when the request arrived.
     */
    responseDelays: {},
    /**
     * Edge Function actions that answer 500, keyed by "name:action": true for every user or one user id,
     * e.g. { "garmin-personal:preview_awards": userId }.
     */
    functionErrors: {},
    /** Requests whose connection is dropped without an answer (network failure), keyed like `delays`; truthy = drop. */
    networkErrors: {},
    /** Paths answered with a 307 redirect to the given location (smoke-test dry run). */
    redirects: {},
    /** Tables whose reported row count (Content-Range total) is too high by n, e.g. { activities: 1 } (inconsistent answer). */
    inflateCount: {},
    /** Most rows one REST answer returns (PostgREST `max-rows`; Supabase default 1000). */
    maxRows: 1000,
    /** Lifetime in seconds of sessions from the password grant (short = supabase-js refreshes right after loading). */
    passwordSessionSeconds: 3600,
    /** Window in ms in which the previous refresh token may be reused (concurrent refreshes), like GoTrue. */
    refreshReuseIntervalMs: 10_000,
    /** Refresh grants that fail with 500, e.g. (userId) => userId === x. */
    refreshErrors: null,
  };

  /**
   * Refresh-token rotation like GoTrue: every refresh issues a new refresh token and retires the old one. The
   * previous token may be reused within `refreshReuseIntervalMs` (concurrent refreshes get the current pair);
   * any other reuse is treated as token theft and revokes the whole session. Logout revokes the session.
   * Tokens the tests seed directly (`fakeRefreshToken`) are registered on first use.
   */
  function refresh(token) {
    const [id, sessionPart] = token.replace("e2e-refresh-", "").split("~");
    const user = users.get(id);
    if (!user || !token.startsWith("e2e-refresh-")) return [400, { error: "invalid_grant", error_description: "Invalid Refresh Token" }];
    const sessionId = sessionPart || randomUUID(); // legacy token without session: a new session
    if (revokedSessions.has(sessionId)) return [400, { error: "invalid_grant", error_description: "Invalid Refresh Token: Session Expired" }];
    if (typeof config.refreshErrors === "function" && config.refreshErrors(id)) return [500, { error: "simulated_failure" }];
    let state = refreshSessions.get(sessionId);
    if (!state) { state = { userId: id, current: token, previous: null, rotatedAt: 0 }; refreshSessions.set(sessionId, state); }
    if (state.userId !== id) return [400, { error: "invalid_grant", error_description: "Invalid Refresh Token" }];
    if (token === state.current) {
      state.previous = token;
      state.current = `${fakeRefreshToken(user, sessionId)}~${++refreshCounter}`;
      state.rotatedAt = nowMs();
    } else if (!(token === state.previous && nowMs() - state.rotatedAt <= config.refreshReuseIntervalMs)) {
      revokedSessions.add(sessionId); // reuse of a retired token: revoke the session (GoTrue reuse detection)
      return [400, { error: "invalid_grant", error_description: "Invalid Refresh Token: Already Used" }];
    }
    return [200, { ...fakeSession(user, sessionId), refresh_token: state.current }];
  }

  function addUser({ id = randomUUID(), email, username = "E2E Athlete" }) {
    const user = { id, email, emailConfirmed: true };
    users.set(id, user);
    passwords.set(id, E2E_PASSWORD);
    db.profiles.push({ id, username, avatar_configuration: { hair: "#b7f56a", skin: "#d89b73", outfit: "#a893ff", heightCm: 178 } });
    db.user_progress.push({ user_id: id, total_exp: 0, current_level: 1 });
    return user;
  }

  /** Valid claims of the request's bearer token (fake signature, not expired), or null. */
  function claimsFromRequest(req) {
    const header = req.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    const parts = token.split(".");
    if (parts.length !== 3 || parts[2] !== "e2e-test-signature") return null;
    try {
      const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString());
      return claims.exp * 1000 < nowMs() ? null : claims;
    } catch { return null; }
  }
  function userFromRequest(req) {
    const claims = claimsFromRequest(req);
    return claims ? users.get(claims.sub) ?? null : null;
  }

  function filterRows(table, params, user) {
    let rows = db[table];
    const owner = USER_TABLES[table];
    if (owner) rows = rows.filter((row) => user && row[owner] === user.id); // RLS: own rows only
    for (const [key, raw] of params) {
      if (["select", "order", "limit", "offset", "columns"].includes(key)) continue;
      const [op, ...rest] = raw.split(".");
      const value = rest.join(".");
      if (op === "eq") rows = rows.filter((row) => String(row[key]) === value);
      else if (op === "in") { const set = new Set(value.replace(/^\(|\)$/g, "").split(",").map((item) => item.replace(/^"|"$/g, ""))); rows = rows.filter((row) => set.has(String(row[key]))); }
      else if (op === "lte") rows = rows.filter((row) => String(row[key]) <= value);
      else if (op === "gt") rows = rows.filter((row) => String(row[key]) > value);
      else if (op === "is" && value === "null") rows = rows.filter((row) => row[key] == null);
      else throw new Error(`Unsupported filter ${key}=${raw}`);
    }
    const order = params.get("order");
    if (order) {
      // Several columns (`a.asc,b.desc`) are compared in turn, like ORDER BY a, b.
      const keys = order.split(",").map((part) => part.split("."));
      rows = [...rows].sort((a, b) => {
        for (const [column, direction] of keys) {
          const compared = String(a[column]).localeCompare(String(b[column])) * (direction === "desc" ? -1 : 1);
          if (compared) return compared;
        }
        return 0;
      });
    }
    return rows;
  }

  /** limit/offset and the server-side row cap (PostgREST `max-rows`); returns the page and the total before paging. */
  function paginate(rows, params) {
    const offset = Number(params.get("offset") ?? 0);
    const limit = Math.min(params.has("limit") ? Number(params.get("limit")) : Infinity, config.maxRows);
    return { page: rows.slice(offset, offset + limit), offset, total: rows.length };
  }

  /**
   * Like PostgREST, answers only the selected columns (Phase 7.2d): a page that reads a column it did not
   * select gets nothing here, as in production. `*` (or no select) returns whole rows; `alias:column->key`
   * reads one key of a JSON column (PostgREST JSON path, value as JSON).
   */
  function project(rows, select) {
    if (!select || select.split(",").some((column) => column.trim() === "*")) return rows;
    const columns = select.split(",").map((column) => column.trim()).filter(Boolean).map((spec) => {
      const path = /^(\w+):(\w+)->(\w+)$/.exec(spec);
      if (path) return { name: path[1], read: (row) => row[path[2]]?.[path[3]] ?? null };
      if (!/^\w+$/.test(spec)) throw new Error(`Unsupported select ${select}`);
      return { name: spec, read: (row) => row[spec] ?? null };
    });
    return rows.map((row) => Object.fromEntries(columns.map((column) => [column.name, column.read(row)])));
  }

  function award(user, body) {
    const requestKey = typeof body?.requestKey === "string" ? body.requestKey : "";
    const incoming = body?.activity;
    if (!requestKey || !incoming) return [400, { error: "An idempotency key and activity are required." }];
    const existing = awardAttempts.get(user.id + ":" + requestKey);
    if (existing) return [200, { ...existing, duplicate: true }];
    const activityType = normalizeActivityType(incoming.type);
    if (!activityType) return [400, { error: "Unknown or unsupported activity type." }];
    const source = incoming.source;
    if (!["manual", "screenshot", "camera", "nose_counter"].includes(source)) return [400, { error: "Provider activities must enter through their authenticated server integration." }];
    const validation_status = source === "screenshot" && incoming.screenshotConfirmed === true ? "user_confirmed"
      : source === "nose_counter" && incoming.noseCounterConfirmed === true ? "user_confirmed"
        : source === "camera" ? "pose_validated" : "unverified";
    const localDate = String(incoming.date ?? "").slice(0, 10);
    const sameDay = db.experience_transactions.filter((tx) => tx.user_id === user.id && tx.metadata.activity_type === activityType && tx.metadata.local_date === localDate);
    const dailyMetricBefore = sameDay.reduce((sum, tx) => sum + Number(tx.metadata.measured_amount ?? 0), 0);
    const activityId = randomUUID();
    const row = {
      id: activityId, user_id: user.id, activity_type: activityType, activity_date: incoming.date,
      duration: incoming.duration, duration_minutes: incoming.duration, distance: incoming.distance ?? null,
      distance_km: incoming.distance ?? null, distance_meters: incoming.distanceMeters ?? null, steps: incoming.steps ?? null,
      calories: incoming.calories ?? null, active_calories: incoming.activeCalories ?? null,
      repetitions: incoming.reps ?? null, hold_seconds: incoming.holdSeconds ?? null, notes: incoming.notes ?? null,
      source, source_key: incoming.sourceKey ?? null, validation_status,
      metadata: { demo: incoming.demo === true, nose_counter_confirmed: source === "nose_counter", exercise_validation: incoming.exerciseSession },
    };
    const result = prepareAward({ duplicate: false, activity_id: activityId, status: "pending", xp: 0, daily_metric_before: dailyMetricBefore, activity: row }, requestKey);
    row.validation_status = result.validationStatus;
    db.activities.push(row);
    if (result.xp > 0) {
      db.experience_transactions.push({ id: randomUUID(), user_id: user.id, activity_id: activityId, exp_amount: result.xp, transaction_type: "activity_award", created_at: new Date().toISOString(), metadata: { ...result.metadata, activity_type: activityType, local_date: localDate } });
      const progress = db.user_progress.find((item) => item.user_id === user.id);
      progress.total_exp += result.xp;
    }
    const status = result.status === "eligible" ? "awarded" : result.status === "requires-review" ? "requires_review" : "ineligible";
    const response = { activity_id: activityId, duplicate: false, xp: result.xp, status };
    awardAttempts.set(user.id + ":" + requestKey, response);
    return [200, response];
  }

  /**
   * garmin-personal: status, and (only with `garminConfigured`) the owner actions. Actions that would write on
   * the real server are recorded in `garminWrites` with the user whose token was used; nothing calls Garmin.
   */
  const garminWrites = [];
  function garmin(user, body) {
    const imported = db.garmin_activity_imports.filter((row) => row.user_id === user.id).length;
    if (body?.action === "status") {
      if (config.garminStatus === "error") return [500, { error: "garmin_status_unavailable" }];
      if (config.garminStatus === "invalid") return [200, { configured: true, expAwardsEnabled: true }];
      const configured = config.garminConfigured === true;
      return [200, { configured, lastSuccessfulSyncAt: null, importedActivityCount: imported, keyExpiresAt: null,
        expAwardsEnabled: config.garminExpAwardsEnabled ?? configured, automaticExpAwardsEnabled: false, automaticExpAwardsActivationPending: false, automaticExpAwardsActivatedAt: null,
        ...(config.garminStatusExtra ?? {}) }];
    }
    if (config.garminConfigured !== true) return [400, { error: "Garmin is not configured in the browser test double." }];
    if (body?.action === "preview_awards") {
      const activities = config.garminPreviewActivities ?? [{ providerActivityId: "e2e-run-1", selectable: true, date: "2026-01-05", type: "running", distanceKm: 5, durationMinutes: 30, estimatedXp: 50, reason: "eligible" }];
      const eligible = activities.filter((item) => item.estimatedXp > 0);
      const duplicates = activities.filter((item) => ["duplicate_suppressed", "duplicate_review"].includes(item.reason)).length;
      return [200, { activities, readOnly: true, expAwardsEnabled: true,
        summary: { eligibleCount: eligible.length, estimatedXp: eligible.reduce((sum, item) => sum + item.estimatedXp, 0), historyOnly: activities.length - eligible.length - duplicates, duplicates } }];
    }
    if (body?.action === "award_pending" || body?.action === "sync" || body?.action === "link" || body?.action === "clear") {
      garminWrites.push({ action: body.action, userId: user.id, at: Date.now(), body });
      if (body.action === "award_pending") {
        // Mirrors the server contract: only provider ids are read; EXP comes from the server's own preview.
        const ids = Array.isArray(body.providerActivityIds) ? body.providerActivityIds : null;
        if (!ids || !ids.length) return [400, { error: "Select up to 100 eligible Garmin activities to confirm.", code: "selection_required" }];
        if (ids.length > 100) return [400, { error: "Select up to 100 eligible Garmin activities to confirm.", code: "selection_too_large" }];
        const preview = config.garminPreviewActivities ?? [{ providerActivityId: "e2e-run-1", estimatedXp: 50, reason: "eligible" }];
        const results = ids.map((id) => {
          const forced = config.garminAwardOutcomes?.[id];
          if (forced) return { providerActivityId: id, xp: 0, reason: null, ...forced };
          const row = preview.find((item) => item.providerActivityId === id);
          if (!row) return { providerActivityId: id, outcome: "skipped", xp: 0, reason: "not_found" };
          if (row.reason !== "eligible" && row.reason !== "pending") return { providerActivityId: id, outcome: "skipped", xp: 0, reason: row.reason };
          return { providerActivityId: id, outcome: "awarded", xp: row.estimatedXp, reason: null };
        });
        const awarded = results.filter((item) => item.outcome === "awarded");
        const summary = { awarded: awarded.length, skipped: results.filter((item) => item.outcome === "skipped").length,
          failed: results.filter((item) => item.outcome === "failed").length, notAttempted: results.filter((item) => item.outcome === "not_attempted").length,
          expAwarded: awarded.reduce((sum, item) => sum + item.xp, 0) };
        summary.status = summary.failed + summary.notAttempted === 0 ? "completed" : summary.awarded ? "partial" : "failed";
        return [200, { success: summary.status !== "failed", results, summary, processed: results.length, expAwarded: summary.expAwarded }];
      }
      if (body.action === "sync") return [200, { processed: 0, expAwarded: config.garminSyncAward?.expAwarded ?? 0, expStatus: config.garminSyncAward ? "automatic_since_activation" : "disabled", award: config.garminSyncAward ?? { status: "disabled" } }];
      if (body.action === "clear") return [200, { deletedSummaries: 0 }];
      return [200, { linked: true }];
    }
    return [400, { error: "unsupported action" }];
  }

  const isScientificPlan = (plan) => Boolean(plan && (plan.scientific || /^2\./.test(String(plan.engineVersion ?? ""))));
  function pekiAdaptive(user, body, evaluateState = config.pekiEvaluateState) {
    if (body?.action === "status") return config.pekiStatusError ? [503, { error: "unavailable" }] : [200, { enabled: config.pekiServerEnabled }];
    if (body?.action === "evaluate") {
      if (!config.pekiServerEnabled) return [200, { status: "disabled" }];
      if (config.pekiEvaluateError === 409) return [409, { error: "apply_failed" }];
      if (config.pekiEvaluateError) return [500, { error: "evaluate_failed" }];
      // Mirrors the handler (9.5d.5): the legacy rules never evaluate a scientific 2.x plan.
      if (isScientificPlan(coachState(user)?.plan)) return [200, { status: "not_applicable", reason: "scientific_plan" }];
      if (config.healthStatusError) return [503, { error: "health_read_failed" }];
      if (scientificDb(user).healthStatus().open.length) return [200, { status: "health_stop" }];
      const state = evaluateState;
      if (!state) return [200, { status: "no_change" }];
      setCoachState(user, state);
      return [200, { status: "applied", state }];
    }
    if (body?.action === "revert") {
      if (scientificDb(user).healthStatus().open.length) return [200, { status: "health_stop" }];
      if (isScientificPlan(coachState(user)?.plan)) return [200, { status: "not_applicable", reason: "scientific_plan" }];
      const event = db.peki_adaptation_events.find((item) => item.user_id === user.id && item.id === body.eventId);
      if (!event || event.reverted_at || config.pekiRevertResult === "stale") return [200, { status: "stale" }];
      event.reverted_at = new Date().toISOString();
      return [200, { status: "reverted", state: coachState(user) }];
    }
    if (body?.action === "preview") {
      return [200, { status: "simulated", readOnly: true, applied: false, ruleVersion: "e2e", generatedAt: new Date().toISOString(),
        enabled: config.pekiServerEnabled, userEnabled: coachState(user)?.plan?.profile?.automaticAdaptationEnabled === true,
        reasonKey: "No plan changes were needed.", dataBasis: null, proposals: [], blockers: [], safetyLimits: [] }];
    }
    return [400, { error: "unsupported action" }];
  }

  // Phase 9.5d.5: the real shared server core (`handleScientificAction`) runs against an in-memory mirror of the
  // proposal (tests/support/scientificDbFake.mjs). Settings, grants and the access log are shared by all users;
  // state, activities and links of each user map onto the tables of this double, so every write path sees them.
  const scientificShared = { settings: { mode: "off" }, access: new Map(), accessLog: [] };
  const scientificDbs = new Map();
  function scientificDb(user) {
    let sdb = scientificDbs.get(user.id);
    if (sdb) return sdb;
    sdb = createScientificDb({ userId: user.id, now: () => config.scientificNow ?? new Date().toISOString() });
    Object.assign(sdb, scientificShared);
    Object.defineProperty(sdb, "state", { get: () => coachState(user), set: (value) => setCoachState(user, value) });
    Object.defineProperty(sdb, "activities", { get: () => buildActivityTimeline(
      db.activities.filter((row) => row.user_id === user.id).map((row) => activityFromDatabaseRow(row)),
      db.garmin_activity_imports.filter((row) => row.user_id === user.id)) });
    Object.defineProperty(sdb, "links", { get: () => db.peki_activity_links.filter((row) => row.user_id === user.id) });
    scientificDbs.set(user.id, sdb);
    return sdb;
  }
  /** Service-role administration of the simulated pilot (never reachable from the browser). */
  const scientific = {
    setMode: (mode) => { scientificShared.settings.mode = mode; scientificShared.accessLog.push({ event: "mode:" + mode, actor: "service" }); },
    setGrant: (userId, granted) => scientificDb({ id: userId }).setGrant(userId, granted),
    /** Test setup shortcut for the user's own opt-in (the app does it through peki_scientific_set_opt_in). */
    optIn: (userId) => scientificDb({ id: userId }).setOptIn(true),
    /** Preview-only marker in app_metadata (service role; the Edge Function reads it through auth.getUser). */
    setPreviewOnly: (user, on) => { user.appMetadata = on ? { peki_scientific_preview_only: true } : {}; },
    /** Stage A for one account (service role), on top of the pilot grant. */
    setPersonalPlan: (userId, granted) => { const sdb = scientificDb({ id: userId }); sdb.personalGuard = true; return sdb.setPersonalPlan(userId, granted); },
    accessOf: (userId) => scientificDb({ id: userId }).accessOf(userId),
    /** A stop saved from another device (what the Edge Function records). */
    reportHealth: (userId, kinds) => scientificDb({ id: userId }).recordHealth(kinds),
    health: (userId) => scientificDb({ id: userId }).healthStatus(),
    previews: (userId) => [...scientificDb({ id: userId }).previews.values()],
  };
  const guardError = (error) => ["medical_stop", "return_mismatch"].includes(error.code) ? [400, { code: "MP409", message: error.code, details: null, hint: null }] : [400, { code: "22023", message: "invalid scientific write: " + error.code, details: null, hint: null }];
  const zurichToday = () => pekiLocalDay(new Date().toISOString());

  const coachState = (user) => db.peki_coach_state.find((row) => row.user_id === user.id)?.state ?? null;
  function setCoachState(user, state) {
    const row = db.peki_coach_state.find((item) => item.user_id === user.id);
    if (row) row.state = state; else db.peki_coach_state.push({ user_id: user.id, state });
  }

  function rpc(name, user, body) {
    if (name === "archive_my_ended_seasons") return [200, null];
    if (name === "get_my_progression_stats") return [200, config.progressionStats?.[user.id] ?? {}];
    if (name === "peki_save_coach_state") {
      // Optimistic concurrency: the expected document must equal the stored one.
      if (JSON.stringify(body.p_expected_state ?? null) !== JSON.stringify(coachState(user))) {
        // Like production after 20261213205420: HTTP 400 with the non-retryable SQLSTATE MP409 (never 40001,
        // which PostgREST would retry endlessly inside the server).
        return [400, { code: "MP409", message: "PEKI state changed on another device; reload before saving", details: null, hint: null }];
      }
      // The guard trigger of the 9.5d.5 proposal runs on every write of peki_coach_state.
      try {
        scientificDb(user).guardLegacyHealth(coachState(user), body.p_state);
        guardStateWrite(coachState(user), body.p_state, scientificDb(user).links, zurichToday(), {
          imports: db.garmin_activity_imports.filter((row) => row.user_id === user.id), activities: db.activities.filter((row) => row.user_id === user.id) });
        guardPlanReturn(coachState(user), body.p_state, scientificDb(user).activities, config.scientificNow ?? new Date().toISOString());
      }
      catch (error) { if (error instanceof GuardError) return guardError(error); throw error; }
      setCoachState(user, body.p_state);
      return [200, { state: body.p_state }];
    }
    if (name === "peki_scientific_set_opt_in") {
      if (typeof body.p_opt_in !== "boolean") return [400, { code: "22023", message: "opt-in must be true or false", details: null, hint: null }];
      try { const access = scientificDb(user).setOptIn(body.p_opt_in); return [200, { mode: access.mode, granted: access.granted, opted_in: access.optedIn }]; }
      catch (error) { if (error instanceof GuardError) return [400, { code: "MP403", message: "not_granted", details: null, hint: null }]; throw error; }
    }
    if (name === "peki_scientific_status") {
      const access = scientificDb(user).accessOf(user.id);
      return [200, { mode: access.mode, granted: access.granted, opted_in: access.optedIn, personal_plan: access.personalPlan === true }];
    }
    if (name === "peki_health_status" && config.healthStatusError) return [500, { code: "XX000", message: "simulated outage", details: null, hint: null }];
    if (name === "peki_health_status") return [200, scientificDb(user).healthStatus()];
    if (["peki_health_record", "peki_health_confirm", "peki_scientific_store_preview", "peki_scientific_commit", "peki_scientific_set_grant", "peki_scientific_set_mode"].includes(name)) {
      // EXECUTE granted to service_role only: an authenticated browser call is refused like PostgREST does.
      return [401, { code: "42501", message: `permission denied for function ${name}`, details: null, hint: null }];
    }
    if (name === "peki_complete_linked_workout") {
      const state = structuredClone(coachState(user));
      const activity = db.activities.find((row) => row.user_id === user.id && row.id === body.p_activity_id);
      const workouts = state?.plan.weeks.flatMap((week) => week.workouts) ?? [];
      const workout = workouts.find((item) => item.id === body.p_workout_id);
      if (!activity || !workout || workout.status !== "planned" || workouts.some((item) => item.linkedActivityId === activity.id)) {
        return [400, { code: "P0001", message: "Could not securely link the run.", details: "", hint: "" }];
      }
      Object.assign(workout, { status: "completed", linkedActivityId: activity.id, feedback: { ...body.p_feedback, savedAt: new Date().toISOString() } });
      // Link row first, then the guarded state update in the same transaction (rolled back together on a guard error).
      const link = { user_id: user.id, activity_id: activity.id, workout_id: workout.id };
      db.peki_activity_links.push(link);
      try {
        guardStateWrite(coachState(user), state, scientificDb(user).links, zurichToday(), {
          imports: db.garmin_activity_imports.filter((row) => row.user_id === user.id), activities: db.activities.filter((row) => row.user_id === user.id) });
      }
      catch (error) { db.peki_activity_links.splice(db.peki_activity_links.indexOf(link), 1); if (error instanceof GuardError) return guardError(error); throw error; }
      setCoachState(user, state);
      return [200, state];
    }
    return [404, { code: "PGRST202", message: `Unknown function ${name}` }];
  }

  /**
   * Delay for this request from a `delays`-style map: a number, an array consumed call by call, or a
   * function of the requesting user id (to delay one account only).
   */
  function takeDelay(map, path, action, userId) {
    const configured = map[`${path}:${action ?? ""}`] ?? map[path];
    if (typeof configured === "function") return configured(userId);
    return Array.isArray(configured) ? configured.shift() : configured;
  }

  /** Handles a request under /auth, /rest or /functions. Returns false if the path is not ours. */
  async function handle(req, res, url, rawBody) {
    if (!/^\/(auth|rest|functions)\/v1\//.test(url.pathname)) return false;
    const body = rawBody ? (() => { try { return JSON.parse(rawBody); } catch { return rawBody; } })() : undefined;
    // userId/sessionId: the identity of the Authorization header the request was actually sent with.
    const claims = claimsFromRequest(req);
    requests.push({ method: req.method, path: url.pathname, search: url.search, body, at: Date.now(), origin: req.headers.origin ?? null,
      userId: userFromRequest(req)?.id ?? null, sessionId: claims?.session_id ?? null });
    // Simulated network failure (connection dropped without an answer), e.g. { "/rest/v1/profiles": (userId) => … }.
    if (takeDelay(config.networkErrors, url.pathname, body?.action, userFromRequest(req)?.id ?? null)) {
      req.socket.destroy();
      return true;
    }
    // Simulated redirect (e.g. a misconfigured proxy), keyed by path: { "/rest/v1/activities": "/auth/v1/capture" }.
    const redirect = config.redirects[url.pathname];
    if (redirect) { res.writeHead(307, { location: redirect, ...(req.headers.origin ? { "access-control-allow-origin": "*" } : {}) }); return res.end(), true; }
    const lateBy = takeDelay(config.responseDelays, url.pathname, body?.action, userFromRequest(req)?.id ?? null);
    // Like Supabase, every API answer allows any origin (the smoke-test dry run calls it cross-origin).
    const cors = req.headers.origin ? { "access-control-allow-origin": "*", "access-control-expose-headers": "content-range, x-total-count" } : {};
    const send = (status, payload, extraHeaders = {}) => {
      const text = payload === undefined || payload === null ? (status === 204 ? "" : "null") : JSON.stringify(payload);
      const write = () => { res.writeHead(status, { "content-type": "application/json", ...cors, ...extraHeaders }); res.end(text); };
      if (lateBy) setTimeout(write, lateBy); else write();
    };
    const user = userFromRequest(req);
    const path = url.pathname;
    // A list of evaluate answers is assigned in request order (before any delay), like a server that reads the plan on arrival.
    const evaluateState = path === "/functions/v1/peki-adaptive" && body?.action === "evaluate" && Array.isArray(config.pekiEvaluateState)
      ? config.pekiEvaluateState.shift() ?? null : config.pekiEvaluateState;
    const delay = takeDelay(config.delays, path, body?.action, user?.id ?? null);
    if (delay) await new Promise((resolveDelay) => setTimeout(resolveDelay, delay));

    if (req.method === "OPTIONS") {
      // A real CORS preflight (recorded above, so a test can prove none arrives while the smoke guard is active).
      res.writeHead(204, { ...cors, "access-control-allow-methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
        "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "" });
      return res.end(), true;
    }
    if (path === "/auth/v1/signup" && req.method === "POST") {
      const existing = [...users.values()].find((candidate) => candidate.email?.toLowerCase() === String(body?.email ?? "").toLowerCase());
      if (existing) return send(400, { code: "user_already_exists", msg: "User already registered" }), true;
      const created = addUser({ email: body?.email, username: body?.data?.username ?? "E2E Athlete" });
      created.emailConfirmed = false;
      passwords.set(created.id, String(body?.password ?? ""));
      config.signupEmails.push(created.email);
      // Simulate Supabase with email confirmation enabled: user exists, but no session is issued yet.
      return send(200, { user: authUser(created), session: null }), true;
    }
    if (path === "/auth/v1/recover" && req.method === "POST") {
      config.recoveryEmails.push(body?.email);
      config.recoveryRedirects.push(url.searchParams.get("redirect_to") ?? body?.redirect_to);
      return send(200, {}), true;
    }
    if (path === "/auth/v1/authorize" && req.method === "GET") {
      config.oauthRequests.push({ provider: url.searchParams.get("provider"), redirectTo: url.searchParams.get("redirect_to") });
      res.writeHead(302, { location: "https://accounts.google.com/o/oauth2/v2/auth", ...cors });
      return res.end(), true;
    }
    if (path === "/auth/v1/otp") { config.otpEmails.push(body?.email); return send(200, {}), true; }
    if (path === "/auth/v1/user" && req.method === "PUT") {
      if (!user || revokedSessions.has(claims?.session_id)) return send(401, { code: 401, msg: "invalid token" }), true;
      if (body?.password) passwords.set(user.id, String(body.password));
      return send(200, authUser(user)), true;
    }
    if (path === "/auth/v1/user") {
      return user && !revokedSessions.has(claims?.session_id) ? send(200, authUser(user)) : send(401, { code: 401, msg: "invalid token" }), true;
    }
    if (path === "/auth/v1/logout") {
      if (!user) return send(401, { code: 401, msg: "invalid token" }), true;
      if (claims?.session_id) revokedSessions.add(claims.session_id);
      return send(204), true;
    }
    if (path === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
      // Only for the dry run of the production smoke-test template (synthetic accounts, fixed test password).
      const known = [...users.values()].find((candidate) => candidate.email === body?.email);
      if (!known || body?.password !== passwords.get(known.id)) return send(400, { error: "invalid_grant", msg: "Invalid login credentials" }), true;
      if (known.emailConfirmed === false) return send(400, { error: "invalid_grant", msg: "Email not confirmed" }), true;
      const session = fakeSession(known, randomUUID(), config.passwordSessionSeconds);
      refreshSessions.set(sessionIdOf(session.refresh_token), { userId: known.id, current: session.refresh_token, previous: null, rotatedAt: 0 });
      return send(200, session), true;
    }
    if (path === "/auth/v1/token") {
      const [status, payload] = refresh(String(body?.refresh_token ?? ""));
      return send(status, payload), true;
    }
    if (path.startsWith("/functions/v1/")) {
      if (!user) return send(401, { error: "Unauthorized" }), true;
      const name = path.slice("/functions/v1/".length);
      const failing = config.functionErrors[`${name}:${body?.action ?? ""}`];
      if (failing === true || failing === user.id) return send(500, { error: "simulated_failure" }), true;
      if (name === "peki-scientific") {
        const result = await handleScientificAction(body, { ...scientificDb(user).deps(), readRunDetails: async () => detailsByActivity(db.activity_run_details.filter((row) => row.user_id === user.id)), ...(config.trendContext ? { trendContext: () => config.trendContext } : {}), ...(user.appMetadata?.peki_scientific_preview_only === true ? { readAccess: async () => ({ ...scientificDb(user).accessOf(user.id), previewOnly: true }) } : {}), ...(config.developmentContext ? { developmentContext: () => config.developmentContext, upgradeInPlace: false } : {}), ...(config.package2Context ? { package2Context: () => config.package2Context } : {}), ...(config.package3Context ? { package3Context: () => config.package3Context } : {}), ...(config.package4Context ? { package4Context: () => config.package4Context } : {}) });
        return send(result.status, result.body), true;
      }
      const [status, payload] = name === "award-activity" ? award(user, body)
        : name === "garmin-personal" ? garmin(user, body)
          : name === "peki-adaptive" ? pekiAdaptive(user, body, evaluateState) : [404, { error: "unknown function" }];
      return send(status, payload), true;
    }
    if (path.startsWith("/rest/v1/rpc/")) {
      if (!user) return send(401, { message: "JWT required" }), true;
      const [status, payload] = rpc(path.slice("/rest/v1/rpc/".length), user, body ?? {});
      return send(status, payload), true;
    }
    if (path.startsWith("/rest/v1/")) {
      const table = path.slice("/rest/v1/".length);
      if (config.missingTables[table]) return send(404, { code: "PGRST205", message: `Could not find the table public.${table} in the schema cache` }), true;
      if (!(table in db)) return send(404, { code: "42P01", message: `relation ${table} does not exist` }), true;
      if (USER_TABLES[table] && !user) return send(401, { message: "JWT required" }), true;
      if (config.restErrors[table] === true || (user && config.restErrors[table] === user.id)) return send(500, { code: "XX000", message: "simulated outage" }), true;
      if (req.method === "GET") {
        const { page, offset, total } = paginate(filterRows(table, url.searchParams, user), url.searchParams);
        // `Prefer: count=exact` → Content-Range "first-last/total" (or "*/total" for an empty page), like PostgREST.
        const counted = /count=exact/.test(String(req.headers.prefer ?? ""))
          ? { "content-range": `${page.length ? `${offset}-${offset + page.length - 1}` : "*"}/${total + (config.inflateCount[table] ?? 0)}` } : {};
        return send(200, project(page, url.searchParams.get("select")), counted), true;
      }
      if (req.method === "PATCH" && table === "profiles") {
        for (const row of filterRows(table, url.searchParams, user)) Object.assign(row, body);
        return send(204), true;
      }
      if (req.method === "POST" && table === "activity_run_details") {
        // The policies and the CHECK of the proposal: own activity, no recording from a browser, same contract.
        const own = body.user_id === user.id && ["screenshot", "entered"].includes(body.origin) && db.activities.some((row) => row.id === body.activity_id && row.user_id === user.id);
        if (!own) return send(403, { code: "42501", message: "row-level security" }), true;
        if (!runDetailsOk(body.details, body.origin)) return send(400, { code: "23514", message: "check constraint" }), true;
        const known = db[table].find((row) => row.activity_id === body.activity_id && row.origin === body.origin);
        if (known) Object.assign(known, body); else db[table].push({ id: randomUUID(), created_at: new Date().toISOString(), ...body });
        return send(201, null), true;
      }
      if (req.method === "POST" && table === "peki_race_forecast_snapshots") {
        const rows = (Array.isArray(body) ? body : [body]).map((row) => ({ id: randomUUID(), ...row }));
        if (rows.some((row) => row.user_id !== user.id)) return send(403, { code: "42501", message: "row-level security" }), true;
        db[table].push(...rows);
        return send(201, null), true;
      }
      return send(405, { message: `${req.method} ${table} is not simulated` }), true;
    }
    return send(404, { message: "not simulated" }), true;
  }

  return { db, users, requests, garminWrites, config, addUser, handle, scientific, setCoachState: (user, state) => setCoachState(user, state),
    /** Ends a session from outside (another device logging out), for concurrency tests. */
    revokeSession: (sessionId) => revokedSessions.add(sessionId), sessionIdOf };
}
