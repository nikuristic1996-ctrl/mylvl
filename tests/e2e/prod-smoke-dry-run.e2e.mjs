// Phase 7.2d: dry run of the (disabled) authenticated production smoke test against the local Supabase test
// double – proves the script works end to end, stays read-only (guard + checksum), binds to the exact Auth user ID,
// always logs out after a sign-in (also on wrong identity, network/browser failure and timeout) and prints nothing
// personal. Cross-origin like production: the app is opened on http://localhost:<port>, Supabase is
// http://127.0.0.1:<port> (two origins, real CORS). No network, synthetic accounts only.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { after, afterEach, before, test } from "node:test";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { E2E_ORIGIN, E2E_PORT, localDay, skipReason, startApp } from "./support/harness.mjs";
import { E2E_PASSWORD } from "./support/supabaseDouble.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const SCRIPT = new URL("../prod-smoke/production-smoke.mjs", import.meta.url).pathname;
/** App origin of the dry run: same server, other host name = another origin than the Supabase double (E2E_ORIGIN). */
const APP_ORIGIN = `http://localhost:${E2E_PORT}`;
/**
 * Runs the smoke script against the double for `user` (expected ID = that user unless overridden), in the local
 * test-double mode (command-line flag) unless `args` says otherwise.
 */
function runSmoke(user, extra = {}, onStart = () => undefined, args = ["--local-test-double"]) {
  return new Promise((resolveRun) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], {
      env: { PATH: process.env.PATH, HOME: process.env.HOME, PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH ?? "",
        PROD_SMOKE_ENABLED: "1", PROD_SMOKE_BASE_URL: APP_ORIGIN, PROD_SMOKE_SUPABASE_URL: E2E_ORIGIN,
        PROD_SMOKE_PUBLISHABLE_KEY: "sb_publishable_e2e", PROD_SMOKE_EMAIL: user.email, PROD_SMOKE_PASSWORD: E2E_PASSWORD,
        PROD_SMOKE_EXPECTED_USER_ID: user.id ?? "", ...extra },
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    child.on("close", (code) => resolveRun({ code, output }));
    onStart(child);
  });
}
const MARKER = "MYLVL Smoke Test";
let counter = 0;
const smokeUser = (username = MARKER) => app.double.addUser({ email: `smoke-${++counter}@example.test`, username });
const requestsSince = (start) => app.double.requests.slice(start);
/** Requests that can change data (everything except reads, the token refresh and the logout of the run). */
const writesBy = (requests, userId) => requests.filter((item) => item.userId === userId && item.method !== "GET" && item.method !== "HEAD"
  && !["/rest/v1/rpc/get_my_progression_stats", "/rest/v1/rpc/peki_health_status", "/auth/v1/token", "/auth/v1/logout"].includes(item.path)
  && !(item.path.startsWith("/functions/v1/") && item.body?.action === "status"));
/** The session was logged out and the script verified it (a refresh with its token was refused afterwards). */
function assertLoggedOut(requests, user, output) {
  const logout = requests.findIndex((item) => item.path === "/auth/v1/logout" && item.userId === user.id);
  assert.ok(logout >= 0, "the session was logged out");
  assert.ok(requests.slice(logout).some((item) => item.path === "/auth/v1/token" && item.search.includes("refresh_token")), "the logout was verified");
  assert.match(output, /ok {3}session logged out and refresh tokens revoked/);
}
const loadedApp = (requests, user) => requests.some((item) => item.path === "/rest/v1/activities" && item.userId === user.id);

afterEach(() => {
  Object.assign(app.double.config, { delays: {}, networkErrors: {}, pekiServerEnabled: false, pekiEvaluateState: null, maxRows: 1000,
    passwordSessionSeconds: 3600, refreshErrors: null, inflateCount: {}, redirects: {} });
});

test("the marked test account passes every check, read-only, logged out, and nothing personal is printed", { skip: skipReason }, async () => {
  const user = smokeUser();
  // A slow backend (as in production): the checks must wait for the cloud load, not race it (CI run on 4469ac3).
  app.double.config.delays = { "/rest/v1/experience_transactions": (userId) => (userId === user.id ? 1500 : 0) };
  const start = app.double.requests.length;
  const { code, output } = await runSmoke(user);
  const requests = requestsSince(start);
  assert.equal(code, 0, output);
  assert.match(output, /15\/15 checks passed/);
  assert.deepEqual(writesBy(requests, user.id), [], "no write reached the backend");
  assert.ok(!requests.some((item) => item.path === "/rest/v1/rpc/archive_my_ended_seasons"), "the season archive never reached the server");
  assert.match(output, /season archive [1-9]/, "the app did try to archive and got the local answer");
  assert.ok(loadedApp(requests, user), "the app really loaded data");
  assertLoggedOut(requests, user, output);
  assert.doesNotMatch(output, new RegExp(`${user.email}|${user.id}|e2e-refresh|eyJ|${E2E_PASSWORD}`), "no email, ID, password or token in the log");
  // Real cross-origin setup: the browser's Supabase requests carry the app origin; no CORS preflight left the browser.
  const fromBrowser = requests.filter((item) => item.origin === APP_ORIGIN);
  assert.ok(fromBrowser.some((item) => item.path === "/rest/v1/activities"), "the app called Supabase cross-origin");
  assert.ok(fromBrowser.some((item) => item.path === "/functions/v1/garmin-personal" && item.body?.action === "status"), "Edge status cross-origin");
  assert.deepEqual(requests.filter((item) => item.method === "OPTIONS"), [], "preflights are answered inside the browser");
  assert.match(output, /CORS preflights \d+; auth refreshes 0/);
});

test("missing or invalid expected user ID: refused before any sign-in request", { skip: skipReason }, async () => {
  const user = smokeUser();
  for (const expected of ["", "not-a-uuid", "00000000-0000-0000-0000-00000000000"]) {
    const start = app.double.requests.length;
    const { code, output } = await runSmoke(user, { PROD_SMOKE_EXPECTED_USER_ID: expected });
    assert.equal(code, 2, output);
    assert.match(output, /PROD_SMOKE_EXPECTED_USER_ID/);
    assert.deepEqual(requestsSince(start), [], "no request at all");
  }
});

test("a personal-like account with the marker username but another Auth ID is refused and logged out", { skip: skipReason }, async () => {
  const personal = smokeUser(MARKER); // misconfigured personal account that carries the same username
  const start = app.double.requests.length;
  const { code, output } = await runSmoke(personal, { PROD_SMOKE_EXPECTED_USER_ID: randomUUID() });
  const requests = requestsSince(start);
  assert.equal(code, 3, output);
  assert.match(output, /wrong account \(Auth user ID\)/);
  assert.ok(!loadedApp(requests, personal), "the app never loaded this account's data");
  assert.ok(!requests.some((item) => item.path.startsWith("/rest/v1/") && item.userId === personal.id), "not even the profile was read");
  assertLoggedOut(requests, personal, output);
});

test("the expected ID with a wrong profile marker is refused and logged out", { skip: skipReason }, async () => {
  const user = smokeUser("Alpha Runner");
  const start = app.double.requests.length;
  const { code, output } = await runSmoke(user);
  const requests = requestsSince(start);
  assert.equal(code, 3, output);
  assert.match(output, /not the marked smoke-test account/);
  assert.ok(!loadedApp(requests, user), "the app never loaded this account's data");
  assertLoggedOut(requests, user, output);
});

test("a PEKI review the app starts by itself is blocked, fails the run and the session is logged out", { skip: skipReason }, async () => {
  const user = smokeUser();
  const plan = generatePekiPlan({ eventName: "E2E 10K", eventDate: localDay(60), distanceKm: 10, currentWeeklyKm: 20, recentLongestKm: 8,
    experience: "experienced", trainingDays: [1, 2, 3, 4, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-8) });
  plan.profile = { ...plan.profile, automaticAdaptationEnabled: true };
  app.double.setCoachState(user, { schemaVersion: 1, plan, history: [] });
  app.double.config.pekiServerEnabled = true;
  const start = app.double.requests.length;
  const { code, output } = await runSmoke(user);
  const requests = requestsSince(start);
  assert.equal(code, 1, output);
  assert.match(output, /FAIL no write, unknown request or redirect was attempted/);
  assert.match(output, /blocked: .*POST \/functions\/v1\/peki-adaptive/);
  assert.deepEqual(writesBy(requests, user.id), [], "the evaluate request never reached the server");
  assertLoggedOut(requests, user, output);
});

test("a data change the guard cannot see (server side) fails the run through the checksum", { skip: skipReason }, async () => {
  const user = smokeUser();
  let reads = 0;
  // The first activities read is the checksum before the run; during the app load a row appears.
  app.double.config.delays = { "/rest/v1/activities": (userId) => {
    if (userId === user.id && ++reads === 2) app.double.db.season_history.push({ user_id: user.id, season_id: "s-1", final_exp: 1 });
    return 0;
  } };
  const start = app.double.requests.length;
  const { code, output } = await runSmoke(user);
  assert.equal(code, 1, output);
  assert.match(output, /FAIL no data of the test account changed/);
  assertLoggedOut(requestsSince(start), user, output);
});

test("a network failure after the sign-in fails the run and still logs out", { skip: skipReason }, async () => {
  const user = smokeUser();
  app.double.config.networkErrors = { "/rest/v1/peki_coach_state": (userId) => userId === user.id };
  const start = app.double.requests.length;
  const { code, output } = await runSmoke(user);
  assert.equal(code, 1, output);
  assert.match(output, /run aborted: TypeError/);
  assertLoggedOut(requestsSince(start), user, output);
});

test("a network failure inside the browser during the app load fails the run and still logs out", { skip: skipReason }, async () => {
  const user = smokeUser();
  let reads = 0;
  // The first read is the checksum before the run (succeeds); every later one of the app load is dropped.
  app.double.config.networkErrors = { "/rest/v1/activities": (userId) => userId === user.id && ++reads > 1 && reads < 50 };
  const start = app.double.requests.length;
  const { code, output } = await runSmoke(user);
  assert.equal(code, 1, output);
  assert.match(output, /FAIL /);
  assertLoggedOut(requestsSince(start), user, output);
});

test("a browser that cannot start fails the run and still logs out", { skip: skipReason }, async () => {
  const user = smokeUser();
  const start = app.double.requests.length;
  const { code, output } = await runSmoke(user, { PLAYWRIGHT_BROWSERS_PATH: "/nonexistent-browsers" });
  assert.equal(code, 1, output);
  assert.match(output, /run aborted/);
  assertLoggedOut(requestsSince(start), user, output);
});

test("the global timeout closes the browser, fails the run and still logs out", { skip: skipReason }, async () => {
  const user = smokeUser();
  app.double.config.delays = { "/rest/v1/activities": (userId) => (userId === user.id ? 30_000 : 0) };
  const start = app.double.requests.length;
  const { code, output } = await runSmoke(user, { PROD_SMOKE_TIMEOUT_MS: "4000" });
  assert.equal(code, 1, output);
  assert.match(output, /run aborted: timeout/);
  assertLoggedOut(requestsSince(start), user, output);
});

test("a cancelled run (SIGTERM, as on a cancelled workflow) still logs out and fails", { skip: skipReason }, async () => {
  const user = smokeUser();
  let loading = false;
  app.double.config.delays = { "/rest/v1/activities": (userId) => { if (userId !== user.id) return 0; if (loading) return 30_000; loading = true; return 0; } };
  const start = app.double.requests.length;
  const { code, output } = await runSmoke(user, {}, (child) => {
    const timer = setInterval(() => { if (requestsSince(start).filter((item) => item.path === "/rest/v1/activities").length >= 2) { clearInterval(timer); child.kill("SIGTERM"); } }, 50);
  });
  assert.equal(code, 1, output);
  assert.match(output, /run aborted: timeout/);
  assertLoggedOut(requestsSince(start), user, output);
});

test("a logout that fails turns an otherwise green run red", { skip: skipReason }, async () => {
  const user = smokeUser();
  app.double.config.networkErrors = { "/auth/v1/logout": true };
  const { code, output } = await runSmoke(user);
  assert.equal(code, 1, output);
  assert.match(output, /FAIL session logged out and refresh tokens revoked/);
  assert.doesNotMatch(output, /checks passed/);
});

test("wrong Supabase or app URLs are refused before any request, so the password never leaves", { skip: skipReason }, async () => {
  const user = smokeUser();
  const cases = [
    // production mode (no flag): only the exact production origins are accepted
    [[], { PROD_SMOKE_SUPABASE_URL: E2E_ORIGIN }],
    [[], { PROD_SMOKE_SUPABASE_URL: "https://evil.example.test" }],
    [[], { PROD_SMOKE_SUPABASE_URL: "https://frkkkzzippiaklonpkuw.supabase.co.evil.test" }],
    [[], { PROD_SMOKE_SUPABASE_URL: "https://evil.frkkkzzippiaklonpkuw.supabase.co" }],
    [[], { PROD_SMOKE_SUPABASE_URL: "https://frkkkzzippiaklonpkuw.supabase.co:8443" }],
    [[], { PROD_SMOKE_SUPABASE_URL: "https://user:pw@frkkkzzippiaklonpkuw.supabase.co" }],
    [[], { PROD_SMOKE_SUPABASE_URL: "https://frkkkzzippiaklonpkuw.supabase.co@evil.example.test" }],
    [[], { PROD_SMOKE_BASE_URL: "https://mylvl-chi.vercel.app.evil.example.test" }],
    // local mode: loopback origins only (never the production backend, never a foreign host)
    [["--local-test-double"], { PROD_SMOKE_SUPABASE_URL: "https://frkkkzzippiaklonpkuw.supabase.co" }],
    [["--local-test-double"], { PROD_SMOKE_SUPABASE_URL: "http://127.0.0.1:4799@evil.example.test" }],
    [["--local-test-double"], { PROD_SMOKE_BASE_URL: E2E_ORIGIN }], // same origin as Supabase
  ];
  for (const [args, extra] of cases) {
    const start = app.double.requests.length;
    const { code, output } = await runSmoke(user, extra, undefined, args);
    assert.equal(code, 2, `${JSON.stringify(extra)}: ${output}`);
    assert.match(output, /must be|different origins/);
    assert.deepEqual(requestsSince(start), [], "not a single request");
  }
});

test("a redirect on the password grant is not followed: the password is never re-sent", { skip: skipReason }, async () => {
  const user = smokeUser();
  app.double.config.redirects = { "/auth/v1/token": "/auth/v1/capture" };
  const start = app.double.requests.length;
  const { code, output } = await runSmoke(user);
  assert.equal(code, 1, output);
  assert.match(output, /run aborted: TypeError/);
  assert.ok(!requestsSince(start).some((item) => item.path === "/auth/v1/capture"), "the redirect target never received anything");
});

test("a redirect during the app load is blocked and fails the run; the session is logged out", { skip: skipReason }, async () => {
  const user = smokeUser();
  let reads = 0;
  app.double.config.delays = { "/rest/v1/peki_coach_state": (userId) => { if (userId === user.id && ++reads === 2) app.double.config.redirects = { "/rest/v1/activities": "/auth/v1/capture" }; return 0; } };
  const start = app.double.requests.length;
  const { code, output } = await runSmoke(user);
  const requests = requestsSince(start);
  app.double.config.redirects = {};
  assert.equal(code, 1, output);
  assert.match(output, /blocked: .*redirect blocked: GET \/rest\/v1\/activities/);
  assert.ok(!requests.some((item) => item.path === "/auth/v1/capture"), "the redirect target was never called");
});

test("token rotation in the browser: the renewed session is logged out and every refresh token is revoked", { skip: skipReason }, async () => {
  const user = smokeUser();
  app.double.config.passwordSessionSeconds = 60; // expires within supabase-js' 90 s margin: renewed right after loading
  const start = app.double.requests.length;
  const { code, output } = await runSmoke(user);
  const requests = requestsSince(start);
  assert.equal(code, 0, output);
  assert.match(output, /auth refreshes [1-9]/);
  const renewals = requests.filter((item) => item.path === "/auth/v1/token" && item.origin === APP_ORIGIN);
  assert.ok(renewals.length >= 1, "the browser renewed the token");
  const logout = requests.find((item) => item.path === "/auth/v1/logout");
  assert.ok(logout.at > renewals.at(-1).at, "logout after the last renewal");
  const verifications = requests.filter((item) => item.path === "/auth/v1/token" && item.at >= logout.at);
  assert.ok(verifications.length >= 2, "the renewed and the original refresh token were both checked");
  assertLoggedOut(requests, user, output);
});

test("a failed token renewal fails the run and the session is still logged out", { skip: skipReason }, async () => {
  const user = smokeUser();
  app.double.config.passwordSessionSeconds = 60;
  let failing = true;
  app.double.config.refreshErrors = (userId) => userId === user.id && failing;
  const start = app.double.requests.length;
  const { code, output } = await runSmoke(user, {}, (child) => child.stdout.on("data", (chunk) => { if (/every token renewal/.test(chunk)) failing = false; }));
  assert.equal(code, 1, output);
  assert.match(output, /FAIL every token renewal in the browser succeeded/);
  assert.match(output, /ok {3}session logged out/);
  assert.ok(requestsSince(start).some((item) => item.path === "/auth/v1/logout"));
});

test("a session ended elsewhere during the run (concurrent change) fails the run", { skip: skipReason }, async () => {
  const user = smokeUser();
  app.double.config.passwordSessionSeconds = 60;
  // Right after the identity check, another device ends this session; the browser's token renewal then fails.
  app.double.config.delays = { "/rest/v1/profiles": (userId) => {
    if (userId === user.id) for (const item of app.double.requests) if (item.userId === user.id && item.sessionId) app.double.revokeSession(item.sessionId);
    return 0;
  } };
  const { code, output } = await runSmoke(user);
  assert.equal(code, 1, output);
  assert.match(output, /FAIL/);
});

test("the checksum reads every table completely, page by page", { skip: skipReason }, async () => {
  const user = smokeUser();
  app.double.config.maxRows = 2; // the server answers at most 2 rows, like a small PostgREST max-rows
  for (let index = 0; index < 5; index += 1) app.double.db.daily_step_settlements.push({ id: `00000000-0000-4000-8000-00000000000${index}`, user_id: user.id, steps: index });
  const start = app.double.requests.length;
  const { code, output } = await runSmoke(user);
  assert.equal(code, 0, output);
  const pages = requestsSince(start).filter((item) => item.path === "/rest/v1/daily_step_settlements");
  assert.equal(pages.length, 6, "3 pages before and 3 after the run");
  assert.deepEqual(pages.slice(0, 3).map((item) => new URLSearchParams(item.search).get("offset")), ["0", "2", "4"]);
  assert.match(pages[0].search, /order=id\.asc/);
});

test("an incomplete or inconsistent checksum read fails the run", { skip: skipReason }, async () => {
  const user = smokeUser();
  app.double.config.inflateCount = { daily_step_settlements: 1 }; // reports one row more than it delivers
  const start = app.double.requests.length;
  const { code, output } = await runSmoke(user);
  assert.equal(code, 1, output);
  assert.match(output, /run aborted: checksum read of daily_step_settlements incomplete/);
  assertLoggedOut(requestsSince(start), user, output);
});

test("a secret key is refused and the script does nothing without PROD_SMOKE_ENABLED", { skip: skipReason }, async () => {
  const user = { email: "x@example.test", id: randomUUID() };
  const start = app.double.requests.length;
  const refused = await runSmoke(user, { PROD_SMOKE_PUBLISHABLE_KEY: "sb_secret_abc" });
  assert.equal(refused.code, 2);
  const disabled = await runSmoke(user, { PROD_SMOKE_ENABLED: "0" });
  assert.equal(disabled.code, 0);
  assert.match(disabled.output, /disabled/);
  assert.deepEqual(requestsSince(start), []);
});
