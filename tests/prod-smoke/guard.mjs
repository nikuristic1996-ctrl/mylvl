// Phase 7.2d (Codex review P1): request guard of the production smoke test, as a pure function so every
// rule is unit-tested (tests/productionSmokeGuard.test.mjs). Default: block. Only requests that cannot
// change data reach a server; the one write the app starts on its own (season archive on the first cloud
// load of a sign-in) is answered inside the browser and never sent.

/** Edge Function actions that only read (checked in the handlers: no insert/update/RPC). */
export const READ_FUNCTION_ACTIONS = Object.freeze({ "garmin-personal": "status", "peki-adaptive": "status" });
/** Database RPCs that only read: `get_my_progression_stats` is `language sql stable security invoker`. */
export const READ_RPCS = Object.freeze(["get_my_progression_stats"]);
/**
 * Writing RPCs the app calls by itself while loading; answered locally with a neutral result instead of
 * being sent (archive_my_ended_seasons may insert into season_history; `0` = "nothing archived").
 */
export const LOCAL_ANSWERS = Object.freeze({ "/rest/v1/rpc/archive_my_ended_seasons": "0" });

/**
 * Decides what happens to one browser request.
 * @returns {{ decision: "continue" } | { decision: "answer", body: string, reason: string } | { decision: "block", reason: string }}
 */
export function classifyRequest({ method, url, postData }, { appOrigin, supabaseOrigin }) {
  const verb = String(method || "").toUpperCase();
  let label = `${verb} (unparsable URL)`;
  const block = (reason) => ({ decision: "block", reason: `${reason}: ${label}` });
  let parsed;
  try { parsed = new URL(url); } catch { return block("unparsable URL"); }
  // Only origin and path are reported (never query strings, bodies or headers).
  label = `${verb} ${parsed.origin === supabaseOrigin || parsed.origin === appOrigin ? parsed.pathname : parsed.origin}`;
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return block("non-HTTP request");

  // Supabase API paths (`/<service>/v<n>/…`). Other paths on the Supabase origin are blocked as well, unless the
  // app is served from the same origin (local dry run only); then they follow the app rules below.
  const backendPath = /^\/[a-z-]+\/v\d+(\/|$)/.test(parsed.pathname);
  if (parsed.origin === supabaseOrigin && (backendPath || parsed.origin !== appOrigin)) {
    const path = parsed.pathname;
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
    if (path.startsWith("/rest/v1/")) return verb === "GET" || verb === "HEAD" ? { decision: "continue" } : block("table write");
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
  if (parsed.origin === appOrigin) return verb === "GET" || verb === "HEAD" ? { decision: "continue" } : block("app write");
  return block("foreign host");
}
