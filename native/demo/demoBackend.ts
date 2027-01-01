import { prepareAward } from "../../shared/domain/exp/awardService.ts";
import { normalizeActivityType } from "../../shared/domain/exp/gameEngine.ts";

/**
 * Synthetic backend of the native demo build (VITE_NATIVE_PROFILE=demo). It lives outside src/ because it is a
 * test double, not app code: only src/native/index.tsx of a demo bundle imports it, never the web build.
 * - No request leaves the device; the bundle does not even know a Supabase project.
 * - One synthetic account; its tokens are unsigned and worthless anywhere else.
 * - EXP comes from the shared server rule (`prepareAward`), not from a second calculator.
 * - Everything is kept in memory: closing the app resets the demo data (nothing entered here is stored).
 */
export const DEMO_URL = "https://demo.mylvl.invalid";
export const DEMO_EMAIL = "demo@mylvl.test";
export const DEMO_PASSWORD = "demo-mylvl";
const USER_ID = "00000000-0000-4000-8000-00000000d3e0";

type Row = Record<string, unknown>;
const base64url = (value: unknown) => btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function createDemoBackend(now: () => number = Date.now): typeof fetch {
  const user = { id: USER_ID, aud: "authenticated", role: "authenticated", email: DEMO_EMAIL, email_confirmed_at: "2026-01-01T00:00:00Z",
    app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
  const session = (sessionId: string) => {
    const expires = Math.floor(now() / 1000) + 3600;
    return { access_token: [base64url({ alg: "none", typ: "JWT" }), base64url({ sub: USER_ID, email: DEMO_EMAIL, aud: "authenticated", role: "authenticated", exp: expires, session_id: sessionId, app_metadata: user.app_metadata, amr: [{ method: "password", timestamp: Math.floor(now() / 1000) }] }), "demo"].join("."),
      refresh_token: `demo-refresh~${sessionId}`, token_type: "bearer", expires_in: 3600, expires_at: expires, user };
  };
  const day = (daysAgo: number, hour: number) => { const date = new Date(now() - daysAgo * 86_400_000); date.setHours(hour, 15, 0, 0); return date.toISOString(); };
  const tables: Record<string, Row[]> = {
    profiles: [{ id: USER_ID, username: "Demo", avatar_configuration: { hair: "#b7f56a", skin: "#d89b73", outfit: "#a893ff", heightCm: 178 } }],
    user_progress: [{ user_id: USER_ID, total_exp: 0 }], activities: [], experience_transactions: [], seasons: [], season_history: [],
    season_progress: [], season_reward_catalog: [], user_cosmetic_rewards: [], garmin_activity_imports: [], garmin_sync_state: [],
    peki_coach_state: [], peki_adaptation_events: [], peki_race_forecast_snapshots: [],
  };
  const awards = new Map<string, Row>();
  let deleted = false;

  function award(requestKey: string, input: Row): [number, unknown] {
    const known = awards.get(requestKey);
    if (known) return [200, { ...known, duplicate: true }];
    const type = normalizeActivityType(input.type);
    if (!type) return [400, { error: "Unknown or unsupported activity type." }];
    const source = String(input.source);
    if (input.sourceKey && tables.activities.some((row) => row.source_key === input.sourceKey)) return [409, { error: "This activity already exists." }];
    const local = String(input.date).slice(0, 10);
    const before = tables.experience_transactions.filter((row) => { const meta = row.metadata as Row; return meta.activity_type === type && meta.local_date === local; })
      .reduce((sum, row) => sum + Number((row.metadata as Row).measured_amount ?? 0), 0);
    const id = crypto.randomUUID();
    const row: Row = { id, user_id: USER_ID, activity_type: type, activity_date: input.date, duration: input.duration, duration_minutes: input.duration,
      distance: input.distance ?? null, distance_km: input.distance ?? null, distance_meters: input.distanceMeters ?? null, steps: input.steps ?? null,
      calories: input.calories ?? null, active_calories: input.activeCalories ?? null, repetitions: input.reps ?? null, hold_seconds: input.holdSeconds ?? null,
      notes: input.notes ?? null, source, source_key: input.sourceKey ?? null,
      validation_status: source === "camera" ? "pose_validated" : input.screenshotConfirmed || input.noseCounterConfirmed ? "user_confirmed" : "unverified",
      metadata: { demo: false, nose_counter_confirmed: source === "nose_counter", exercise_validation: input.exerciseSession } };
    const result = prepareAward({ duplicate: false, activity_id: id, status: "pending", xp: 0, daily_metric_before: before, activity: row }, requestKey);
    if (!result) return [500, { error: "Demo award failed." }];
    row.validation_status = result.validationStatus;
    tables.activities.push(row);
    if (result.xp > 0) {
      tables.experience_transactions.push({ id: crypto.randomUUID(), user_id: USER_ID, activity_id: id, exp_amount: result.xp, transaction_type: "activity_award",
        created_at: new Date(now()).toISOString(), metadata: { ...result.metadata, activity_type: type, local_date: local } });
      tables.user_progress[0].total_exp = Number(tables.user_progress[0].total_exp) + result.xp;
    }
    const answer = { activity_id: id, duplicate: false, xp: result.xp, status: result.status === "eligible" ? "awarded" : result.status === "requires-review" ? "requires_review" : "ineligible" };
    awards.set(requestKey, answer);
    return [200, answer];
  }
  award("demo-seed-1", { type: "Running", date: day(1, 7), duration: 36, distance: 6.2, calories: 430, source: "screenshot", screenshotConfirmed: true, notes: "Demo" });
  award("demo-seed-2", { type: "Cycling", date: day(3, 17), duration: 65, distance: 24.5, calories: 560, source: "screenshot", screenshotConfirmed: true, notes: "Demo" });
  award("demo-seed-3", { type: "Running", date: day(5, 18), duration: 52, distance: 9.1, calories: 640, source: "screenshot", screenshotConfirmed: true, notes: "Demo" });

  /** Same fields as the SQL function get_my_progression_stats. */
  function stats(): Row {
    const list = tables.activities, xpOf = (row: Row) => Number(tables.experience_transactions.find((entry) => entry.activity_id === row.id)?.exp_amount ?? 0);
    const trend = (periods: string[]) => periods.map((period) => {
      const inside = list.filter((row) => new Date(String(row.activity_date)).toISOString().startsWith(period));
      return { period, activities: inside.length, xp: inside.reduce((sum, row) => sum + xpOf(row), 0) };
    });
    const today = new Date(now());
    const week = Array.from({ length: 7 }, (_, index) => new Date(now() - (6 - index) * 86_400_000).toISOString().slice(0, 10));
    const months = Array.from({ length: 6 }, (_, index) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 5 + index, 1)).toISOString().slice(0, 7));
    const xpByActivityType: Record<string, number> = {};
    for (const row of list) { const name = String(row.activity_type).replace(/^./, (first) => first.toUpperCase()); xpByActivityType[name] = (xpByActivityType[name] ?? 0) + xpOf(row); }
    return { totalActivities: list.length, measuredRunningSteps: 0, estimatedRunningSteps: 0, xpByActivityType, weeklyTrend: trend(week), monthlyTrend: trend(months),
      runningDistanceKm: list.filter((row) => row.activity_type === "running").reduce((sum, row) => sum + Number(row.distance_km ?? 0), 0) };
  }

  function rows(table: string, params: URLSearchParams): Row[] {
    let found = [...tables[table]];
    params.forEach((raw, column) => {
      if (["select", "order", "limit", "offset", "columns"].includes(column)) return;
      const operator = raw.slice(0, raw.indexOf(".")), value = raw.slice(raw.indexOf(".") + 1);
      if (operator === "eq") found = found.filter((row) => String(row[column]) === value);
      if (operator === "lte") found = found.filter((row) => String(row[column]) <= value);
      if (operator === "gt") found = found.filter((row) => String(row[column]) > value);
    });
    const [column, direction] = (params.get("order") ?? "").split(".");
    if (column) found.sort((a, b) => String(a[column]).localeCompare(String(b[column])) * (direction === "desc" ? -1 : 1));
    const start = Number(params.get("offset") ?? 0);
    return found.slice(start, params.has("limit") ? start + Number(params.get("limit")) : undefined)
      .map((row) => ({ ...row, demo: (row.metadata as Row | undefined)?.demo ?? null }));
  }

  function answer(method: string, url: URL, body: Row, signedIn: boolean): [number, unknown] {
    const [area, , name, detail] = url.pathname.split("/").filter(Boolean);
    if (area === "auth") {
      if (name === "token") {
        const grant = url.searchParams.get("grant_type");
        if (grant === "password") {
          return !deleted && body.email === DEMO_EMAIL && body.password === DEMO_PASSWORD ? [200, session(crypto.randomUUID())]
            : [400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }];
        }
        const sessionId = /^demo-refresh~([0-9a-f-]{36})$/.exec(String(body.refresh_token ?? ""))?.[1];
        return grant === "refresh_token" && sessionId && !deleted ? [200, session(sessionId)] : [400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" }];
      }
      if (name === "logout") return [204, null];
      if (name === "user" && method === "GET") return signedIn && !deleted ? [200, user] : [401, { msg: "invalid token" }];
      return [403, { msg: "Not available in the demo." }];
    }
    if (!signedIn) return [401, { message: "JWT required" }];
    if (deleted) return [401, { message: "account deleted" }];
    if (area === "functions") {
      if (name === "delete-account" && body.action === "delete" && body.confirmUserId === USER_ID) {
        for (const table of Object.values(tables)) table.length = 0;
        awards.clear();
        deleted = true;
        return [200, { deleted: true }];
      }
      if (name === "award-activity" && typeof body.requestKey === "string" && body.activity) return award(body.requestKey, body.activity as Row);
      if (name === "garmin-personal" && body.action === "status") {
        return [200, { configured: false, lastSuccessfulSyncAt: null, importedActivityCount: 0, keyExpiresAt: null, expAwardsEnabled: false,
          automaticExpAwardsEnabled: false, automaticExpAwardsActivationPending: false, automaticExpAwardsActivatedAt: null }];
      }
      if (name === "peki-adaptive" && body.action === "status") return [200, { enabled: false }];
      return [403, { error: "Not available in the demo." }];
    }
    if (area === "rest" && name === "rpc") {
      if (detail === "archive_my_ended_seasons") return [200, null];
      if (detail === "get_my_progression_stats") return [200, stats()];
      if (detail === "peki_health_status") return [200, { open: [], closed: {} }];
      if (detail === "peki_save_coach_state") {
        const stored = tables.peki_coach_state[0]?.state ?? null;
        if (JSON.stringify(body.p_expected_state ?? null) !== JSON.stringify(stored)) return [400, { code: "MP409", message: "The plan changed; reload before saving." }];
        tables.peki_coach_state = [{ user_id: USER_ID, state: body.p_state }];
        return [200, { state: body.p_state }];
      }
      return [403, { message: "Not available in the demo." }];
    }
    if (area === "rest" && name in tables) {
      if (method === "GET" || method === "HEAD") return [200, rows(name, url.searchParams)];
      if (method === "PATCH" && name === "profiles") { Object.assign(tables.profiles[0], body, { id: USER_ID }); return [204, null]; }
      if (method === "POST" && name === "peki_race_forecast_snapshots") return [201, null];
    }
    return [403, { message: "Not available in the demo." }];
  }

  return async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    // Fail closed: a demo build must never talk to a real project, whatever asks for it.
    if (url.origin !== DEMO_URL) throw new TypeError("The demo build does not contact any server.");
    let body: Row = {};
    try { body = JSON.parse(await request.text()) as Row; } catch { /* no JSON body */ }
    const signedIn = (request.headers.get("authorization") ?? "").endsWith(".demo");
    const [status, payload] = answer(request.method, url, body ?? {}, signedIn);
    return new Response(status === 204 ? null : JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
  };
}
