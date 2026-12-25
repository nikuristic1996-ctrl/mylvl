// Phase 7.2d (Codex review P1): request guard of the production smoke test. Default block; only requests
// that cannot change data pass; the season archive is answered locally and never sent.
import assert from "node:assert/strict";
import test from "node:test";
import { LOCAL_ANSWERS, READ_FUNCTION_ACTIONS, READ_RPCS, classifyRequest } from "./prod-smoke/guard.mjs";

const APP = "https://app.example.test";
const SB = "https://project.supabase.example.test";
const origins = { appOrigin: APP, supabaseOrigin: SB };
const classify = (method, url, postData) => classifyRequest({ method, url, postData }, origins);
const decision = (...args) => classify(...args).decision;
const fn = (name, body) => decision("POST", `${SB}/functions/v1/${name}`, typeof body === "string" ? body : JSON.stringify(body));

test("only proven read-only RPCs and Edge actions are allowed; the archive is the only local answer", () => {
  assert.deepEqual(READ_RPCS, ["get_my_progression_stats", "peki_health_status"]);
  assert.deepEqual(READ_FUNCTION_ACTIONS, { "garmin-personal": "status", "peki-adaptive": "status", "peki-scientific": "status" });
  assert.deepEqual(Object.keys(LOCAL_ANSWERS), ["/rest/v1/rpc/archive_my_ended_seasons"]);
});

test("the season archive is answered in the browser and never sent to the server", () => {
  const outcome = classify("POST", `${SB}/rest/v1/rpc/archive_my_ended_seasons`, "{}");
  assert.equal(outcome.decision, "answer");
  assert.equal(outcome.body, "0");
  assert.equal(decision("GET", `${SB}/rest/v1/rpc/archive_my_ended_seasons`), "block", "GET variant is not answered");
});

test("writing or unknown RPCs are blocked, read RPC only as POST", () => {
  for (const name of ["peki_save_coach_state", "peki_complete_linked_workout", "award_activity_exp", "unknown_rpc", "archive_my_ended_seasons_v2"]) {
    assert.equal(decision("POST", `${SB}/rest/v1/rpc/${name}`, "{}"), "block", name);
  }
  assert.equal(decision("POST", `${SB}/rest/v1/rpc/get_my_progression_stats`, "{}"), "continue");
  assert.equal(decision("GET", `${SB}/rest/v1/rpc/get_my_progression_stats`), "block");
  assert.equal(decision("POST", `${SB}/rest/v1/rpc/get_my_progression_stats/`, "{}"), "block", "no path tricks");
});

test("EXP, Garmin and PEKI writes through Edge Functions are blocked", () => {
  assert.equal(fn("award-activity", { activity: {} }), "block");
  assert.equal(fn("award-activity", { action: "status" }), "block", "status only where proven read-only");
  for (const action of ["sync", "connect", "clear", "award_pending", "preview_awards", "disconnect"]) assert.equal(fn("garmin-personal", { action }), "block", action);
  for (const action of ["evaluate", "revert", "preview"]) assert.equal(fn("peki-adaptive", { action }), "block", action);
  assert.equal(fn("garmin-personal", { action: "status", force: true }), "block", "no extra keys");
  assert.equal(fn("peki-adaptive", { action: "status", userId: "x" }), "block");
  assert.equal(fn("peki-adaptive", "not json"), "block");
  assert.equal(fn("peki-adaptive", [{ action: "status" }]), "block");
  assert.equal(decision("GET", `${SB}/functions/v1/peki-adaptive`), "block");
  assert.equal(fn("garmin-personal", { action: "status" }), "continue");
  assert.equal(fn("peki-adaptive", { action: "status" }), "continue");
  // Phase 9.5d.5: scientific pilot – only the read-only status passes; previews and confirmations are writes.
  for (const action of ["preview", "confirm", "checkin", "health_confirm"]) assert.equal(fn("peki-scientific", { action, requestId: "smoke-0001", clientEngine: "2.0.0" }), "block", action);
  assert.equal(fn("peki-scientific", { action: "status", clientEngine: "2.0.0" }), "block", "no extra keys");
  assert.equal(fn("peki-scientific", { action: "status" }), "continue");
});

test("table writes with any method are blocked, reads pass", () => {
  for (const method of ["POST", "PATCH", "PUT", "DELETE", "OPTIONS", "TRACE", "", "patch"]) {
    assert.equal(decision(method, `${SB}/rest/v1/profiles?id=eq.1`, "{}"), "block", method || "(empty)");
  }
  assert.equal(decision("GET", `${SB}/rest/v1/activities?select=*`), "continue");
  assert.equal(decision("HEAD", `${SB}/rest/v1/activities`), "continue");
});

test("Auth: only reading the user and refreshing the token pass; logout, sign-up and password grants are blocked", () => {
  assert.equal(decision("GET", `${SB}/auth/v1/user`), "continue");
  assert.equal(decision("PUT", `${SB}/auth/v1/user`, "{}"), "block", "no user update");
  assert.equal(decision("POST", `${SB}/auth/v1/token?grant_type=refresh_token`, "{}"), "continue");
  assert.equal(decision("POST", `${SB}/auth/v1/token?grant_type=password`, "{}"), "block");
  assert.equal(decision("GET", `${SB}/auth/v1/token?grant_type=refresh_token`), "block");
  for (const path of ["logout", "signup", "otp", "recover", "factors", "admin/users"]) assert.equal(decision("POST", `${SB}/auth/v1/${path}`, "{}"), "block", path);
});

test("foreign hosts, WebSockets, other backend paths and app-origin writes are blocked", () => {
  assert.equal(decision("GET", "https://evil.example.test/x"), "block");
  assert.equal(decision("GET", "wss://project.supabase.example.test/realtime/v1/websocket"), "block");
  assert.equal(decision("GET", `${SB}/storage/v1/object/x`), "block");
  assert.equal(decision("GET", `${SB}/realtime/v1/api`), "block");
  assert.equal(decision("GET", "not a url"), "block");
  assert.equal(decision("GET", "http://project.supabase.example.test/rest/v1/profiles"), "block", "other scheme = other origin");
  assert.equal(decision("POST", `${APP}/api/anything`, "{}"), "block");
  assert.equal(decision("GET", `${APP}/assets/index.js`), "continue");
});

test("reasons name only method and path, never query strings or bodies", () => {
  const outcome = classify("PATCH", `${SB}/rest/v1/profiles?id=eq.secret-id&apikey=abc`, JSON.stringify({ token: "eyJsecret" }));
  assert.match(outcome.reason, /PATCH \/rest\/v1\/profiles/);
  assert.doesNotMatch(outcome.reason, /secret|apikey|eyJ/);
  assert.doesNotMatch(classify("GET", "https://evil.example.test/p?q=secret").reason, /secret|\/p/);
});

test("app and backend must be two different origins (as in production)", () => {
  const same = { appOrigin: APP, supabaseOrigin: APP };
  for (const [method, path] of [["GET", "/"], ["GET", "/rest/v1/activities"], ["POST", "/rest/v1/rpc/get_my_progression_stats"]]) {
    const outcome = classifyRequest({ method, url: APP + path, postData: "{}" }, same);
    assert.equal(outcome.decision, "block", path);
    assert.match(outcome.reason, /guard misconfigured/);
  }
  assert.equal(classifyRequest({ method: "GET", url: `${APP}/` }, { appOrigin: APP, supabaseOrigin: "" }).decision, "block");
});

test("REST reads only on plain table paths; credentials in URLs are refused", () => {
  assert.equal(decision("GET", `${SB}/rest/v1/`), "block", "OpenAPI root");
  assert.equal(decision("GET", `${SB}/rest/v1/activities/extra`), "block");
  assert.equal(decision("GET", `${SB}/rest/v1/Activities`), "block");
  assert.equal(decision("GET", "https://user:pw@project.supabase.example.test/rest/v1/activities"), "block");
  assert.equal(decision("GET", `${SB}/`), "block", "non-API path on the Supabase origin");
});

const preflight = (path, method, requestHeaders = "authorization,apikey,content-type,x-client-info", origin = APP) =>
  classifyRequest({ method: "OPTIONS", url: SB + path, headers: { Origin: origin, "Access-Control-Request-Method": method,
    "Access-Control-Request-Headers": requestHeaders } }, origins);

test("CORS preflights for the allowed requests are answered locally with narrow headers", () => {
  const allowed = [
    ["/rest/v1/activities?select=*", "GET"], ["/rest/v1/profiles", "HEAD"], ["/rest/v1/rpc/get_my_progression_stats", "POST"],
    ["/rest/v1/rpc/archive_my_ended_seasons", "POST"], ["/auth/v1/user", "GET"], ["/auth/v1/token?grant_type=refresh_token", "POST"],
    ["/functions/v1/garmin-personal", "POST"], ["/functions/v1/peki-adaptive", "POST"],
  ];
  for (const [path, method] of allowed) {
    const outcome = preflight(path, method, "authorization, apikey, content-type, x-client-info, prefer, accept-profile, x-supabase-api-version");
    assert.equal(outcome.decision, "preflight", `${method} ${path}`);
    assert.equal(outcome.headers["access-control-allow-origin"], APP, "only the app origin, never *");
    assert.equal(outcome.headers["access-control-allow-methods"], method, "only the requested, allowed method");
    assert.doesNotMatch(outcome.headers["access-control-allow-headers"], /cookie|x-evil/);
    assert.equal(outcome.headers["access-control-allow-credentials"], undefined);
  }
  // A preflight grants nothing: the real request is classified on its own afterwards.
  assert.equal(preflight("/functions/v1/peki-adaptive", "POST").decision, "preflight");
  assert.equal(fn("peki-adaptive", { action: "evaluate" }), "block");
});

test("CORS preflights for forbidden methods, paths, headers or origins are blocked", () => {
  const refused = [
    ["/rest/v1/activities", "PATCH"], ["/rest/v1/activities", "POST"], ["/rest/v1/activities", "DELETE"], ["/rest/v1/activities", "PUT"],
    ["/rest/v1/rpc/peki_save_coach_state", "POST"], ["/rest/v1/rpc/get_my_progression_stats", "GET"], ["/rest/v1/rpc/unknown", "POST"],
    ["/auth/v1/logout", "POST"], ["/auth/v1/token?grant_type=password", "POST"], ["/auth/v1/user", "PUT"], ["/auth/v1/signup", "POST"],
    ["/functions/v1/award-activity", "POST"], ["/functions/v1/garmin-personal", "GET"], ["/storage/v1/object/x", "GET"],
    ["/rest/v1/", "GET"], ["/rest/v1/activities", ""], ["/rest/v1/activities", "OPTIONS"],
  ];
  for (const [path, method] of refused) assert.equal(preflight(path, method).decision, "block", `${method} ${path}`);
  assert.equal(preflight("/rest/v1/activities", "GET", "authorization,x-evil").decision, "block", "unexpected header");
  assert.equal(preflight("/rest/v1/activities", "GET", "cookie").decision, "block");
  assert.equal(preflight("/rest/v1/activities", "GET", undefined, "https://evil.example.test").decision, "block", "foreign origin");
  assert.equal(preflight("/rest/v1/activities", "GET", undefined, "").decision, "block", "no origin");
  assert.equal(classifyRequest({ method: "OPTIONS", url: `${APP}/`, headers: { Origin: APP, "Access-Control-Request-Method": "GET" } }, origins).decision, "block", "app origin");
  assert.equal(classifyRequest({ method: "OPTIONS", url: "https://evil.example.test/x", headers: { Origin: APP, "Access-Control-Request-Method": "GET" } }, origins).decision, "block");
});
