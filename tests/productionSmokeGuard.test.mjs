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
  assert.deepEqual(READ_RPCS, ["get_my_progression_stats"]);
  assert.deepEqual(READ_FUNCTION_ACTIONS, { "garmin-personal": "status", "peki-adaptive": "status" });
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

test("same origin for app and backend (local dry run): API paths keep the backend rules", () => {
  const same = { appOrigin: APP, supabaseOrigin: APP };
  const local = (method, path, body) => classifyRequest({ method, url: APP + path, postData: body }, same).decision;
  assert.equal(local("GET", "/"), "continue");
  assert.equal(local("GET", "/settings"), "continue");
  assert.equal(local("POST", "/rest/v1/rpc/peki_save_coach_state", "{}"), "block");
  assert.equal(local("PATCH", "/rest/v1/profiles", "{}"), "block");
  assert.equal(local("POST", "/auth/v1/logout"), "block");
  assert.equal(local("GET", "/storage/v1/object/x"), "block");
  assert.equal(local("POST", "/settings", "{}"), "block");
  // In production (different origins) a non-API path on the Supabase origin is still blocked.
  assert.equal(decision("GET", `${SB}/`), "block");
});
