// Phase 7.2d (Codex review P1): request guard of the production smoke test, as a pure function so every
// rule is unit-tested (tests/productionSmokeGuard.test.mjs). Default: block. Only requests that cannot
// change data reach a server; the one write the app starts on its own (season archive on the first cloud
// load of a sign-in) is answered inside the browser and never sent.

/** Edge Function actions that only read (checked in the handlers: no insert/update/RPC). */
export const READ_FUNCTION_ACTIONS = Object.freeze({ "garmin-personal": "status", "peki-adaptive": "status", "peki-scientific": "status" });
/**
 * Database RPCs that only read: `get_my_progression_stats` is `language sql stable security invoker`; `peki_health_status`
 * is `stable` and returns the caller's own open health entries (supabase/migrations/20261227210000_peki_health_events.sql, requested only
 * by pilot builds or for a scientific plan). Writing health functions are not callable by a browser and stay blocked.
 */
export const READ_RPCS = Object.freeze(["get_my_progression_stats", "peki_health_status"]);
/**
 * Writing RPCs the app calls by itself while loading; answered locally with a neutral result instead of
 * being sent (archive_my_ended_seasons may insert into season_history; `0` = "nothing archived").
 */
export const LOCAL_ANSWERS = Object.freeze({ "/rest/v1/rpc/archive_my_ended_seasons": "0" });

/** Headers supabase-js (auth, postgrest, functions) may announce in a CORS preflight; nothing else is accepted. */
export const PREFLIGHT_HEADERS = Object.freeze(["accept", "accept-profile", "apikey", "authorization", "content-profile", "content-type",
  "prefer", "range", "x-client-info", "x-retry-count", "x-supabase-api-version"]);

/**
 * Methods a real (non-preflight) request to this Supabase path may use under the rules below, or null for a
 * path that is never allowed. Edge Function bodies are checked on the real request, not here.
 */
function allowedMethods(parsed) {
  const path = parsed.pathname;
  if (path === "/auth/v1/user") return ["GET"];
  if (path === "/auth/v1/token") return parsed.searchParams.get("grant_type") === "refresh_token" ? ["POST"] : null;
  if (path.startsWith("/auth/v1/")) return null;
  if (path.startsWith("/rest/v1/rpc/")) {
    const name = path.slice("/rest/v1/rpc/".length);
    return READ_RPCS.includes(name) || LOCAL_ANSWERS[path] !== undefined ? ["POST"] : null;
  }
  if (/^\/rest\/v1\/[a-z_]+$/.test(path)) return ["GET", "HEAD"];
  if (path.startsWith("/functions/v1/")) return Object.hasOwn(READ_FUNCTION_ACTIONS, path.slice("/functions/v1/".length)) ? ["POST"] : null;
  return null;
}

/**
 * Decides what happens to one browser request.
 * - "continue": may be sent (still without following redirects, see production-smoke.mjs);
 * - "answer": answered inside the browser with `body`, never sent;
 * - "preflight": a CORS preflight for an allowed Supabase request, answered inside the browser with `headers`,
 *   never sent. It grants nothing: the real request that follows is classified again on its own;
 * - "block": aborted and counted as a violation.
 * @param {{ method: string, url: string, postData?: string | null, headers?: Record<string, string> }} request
 * @param {{ appOrigin: string, supabaseOrigin: string }} origins two different origins (checked by the caller)
 */
export function classifyRequest({ method, url, postData, headers = {} }, { appOrigin, supabaseOrigin }) {
  const verb = String(method || "").toUpperCase();
  let label = `${verb} (unparsable URL)`;
  const block = (reason) => ({ decision: "block", reason: `${reason}: ${label}` });
  if (!appOrigin || !supabaseOrigin || appOrigin === supabaseOrigin) return block("guard misconfigured");
  let parsed;
  try { parsed = new URL(url); } catch { return block("unparsable URL"); }
  // Only origin and path are reported (never query strings, bodies or headers).
  label = `${verb} ${parsed.origin === supabaseOrigin || parsed.origin === appOrigin ? parsed.pathname : parsed.origin}`;
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return block("non-HTTP request");
  if (parsed.username || parsed.password) return block("credentials in URL");

  if (parsed.origin === supabaseOrigin) {
    const path = parsed.pathname;
    if (verb === "OPTIONS") {
      const header = (name) => String(Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1] ?? "");
      const requestedMethod = header("access-control-request-method").toUpperCase();
      const requestedHeaders = header("access-control-request-headers").toLowerCase().split(",").map((item) => item.trim()).filter(Boolean);
      const methods = allowedMethods(parsed);
      if (header("origin") !== appOrigin) return block("preflight from a foreign origin");
      if (!methods || !methods.includes(requestedMethod)) return block("preflight for a forbidden method or path");
      if (requestedHeaders.some((name) => !PREFLIGHT_HEADERS.includes(name))) return block("preflight with an unexpected header");
      return { decision: "preflight", reason: `preflight answered locally: ${label}`, headers: {
        "access-control-allow-origin": appOrigin, "access-control-allow-methods": requestedMethod,
        "access-control-allow-headers": requestedHeaders.join(", "), "access-control-max-age": "0", vary: "Origin" } };
    }
    if (path === "/auth/v1/user") return verb === "GET" ? { decision: "continue" } : block("auth write");
    // supabase-js renews its access token here; this changes only the Auth session, never app data.
    if (path === "/auth/v1/token") {
      return verb === "POST" && parsed.searchParams.get("grant_type") === "refresh_token" ? { decision: "continue" } : block("auth grant");
    }
    if (path.startsWith("/auth/v1/")) return block("auth endpoint");
    if (path.startsWith("/rest/v1/rpc/")) {
      if (verb === "POST" && LOCAL_ANSWERS[path] !== undefined) return { decision: "answer", body: LOCAL_ANSWERS[path], reason: `answered locally (write never sent): ${label}` };
      return verb === "POST" && READ_RPCS.includes(path.slice("/rest/v1/rpc/".length)) ? { decision: "continue" } : block("RPC");
    }
    if (/^\/rest\/v1\/[a-z_]+$/.test(path)) return verb === "GET" || verb === "HEAD" ? { decision: "continue" } : block("table write");
    if (path.startsWith("/functions/v1/")) {
      const name = path.slice("/functions/v1/".length);
      if (verb !== "POST" || !Object.hasOwn(READ_FUNCTION_ACTIONS, name)) return block("Edge Function");
      let body;
      try { body = JSON.parse(postData ?? ""); } catch { return block("Edge Function body"); }
      const keys = body && typeof body === "object" && !Array.isArray(body) ? Object.keys(body) : [];
      return keys.length === 1 && keys[0] === "action" && body.action === READ_FUNCTION_ACTIONS[name]
        ? { decision: "continue" } : block(`Edge Function action ${JSON.stringify(body?.action ?? null)}`);
    }
    return block("backend path");
  }
  if (parsed.origin === appOrigin) return verb === "GET" || verb === "HEAD" ? { decision: "continue" } : block("app request");
  return block("foreign host");
}
