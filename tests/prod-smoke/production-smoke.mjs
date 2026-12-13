// Phase 7.2d – authenticated READ-ONLY production smoke test (template; NOT active, NOT part of npm test).
//
// Runs only when PROD_SMOKE_ENABLED=1 and every value is supplied from the outside (GitHub environment
// `production-smoke` of a manually started workflow; see docs/PRODUCTION_SMOKE_TESTS.md).
// Safety design (Codex review of PR #64 included):
// - identity: the signed-in Auth user ID must equal PROD_SMOKE_EXPECTED_USER_ID (both in the token answer and
//   in the server's /auth/v1/user answer) AND the account's own profile must carry the marker username;
//   checked before the app is opened. There is no default ID.
// - real sign-in through Supabase Auth with the publishable key only: no service_role, no RLS/JWT bypass;
// - request guard (./guard.mjs): everything is blocked unless it provably cannot change data; the season
//   archive RPC the app starts by itself is answered inside the browser and never sent; any blocked request
//   fails the run;
// - data checksum: all tables the test account can read are hashed before and after; any difference fails;
// - cleanup: the session is always logged out once a sign-in succeeded (also after a wrong identity,
//   timeout, browser or network failure) and the logout is verified (refresh tokens no longer work);
// - nothing secret or personal is printed: tokens/IDs/e-mail are masked in GitHub logs, page text and
//   response bodies are never logged; no traces, screenshots, videos or artifacts.
import { createHash } from "node:crypto";
import { chromium } from "playwright";
import { classifyRequest } from "./guard.mjs";

const MARKER = "MYLVL Smoke Test";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Every table the test account can read under RLS; hashed before and after the browser run. */
export const CHECKSUM_TABLES = Object.freeze([
  "profiles", "activities", "experience_transactions", "user_progress", "season_history", "season_progress",
  "user_cosmetic_rewards", "activity_award_attempts", "daily_step_settlements", "permanent_level_history",
  "garmin_activity_imports", "garmin_sync_state", "peki_coach_state", "peki_adaptation_events", "peki_activity_links",
  "peki_race_forecast_snapshots",
]);
const PAGES = [["/", "overview"], ["/activities", "activities"], ["/progress", "progress"], ["/avatar", "avatar"],
  ["/import", "import"], ["/peki", "PEKI"], ["/settings", "settings"]];

const env = process.env;
const mask = (value) => { if (env.GITHUB_ACTIONS && value) console.log(`::add-mask::${value}`); };
const results = [];
const check = (name, ok) => { results.push({ name, ok: Boolean(ok) }); console.log(`${ok ? "ok  " : "FAIL"} ${name}`); };
let unexpectedErrors = 0;
/** Errors raised by this script; their messages contain only status codes and fixed text and may be printed. */
class SmokeError extends Error {}
process.on("unhandledRejection", () => { unexpectedErrors += 1; });

/** Validates the configuration without any network access. Returns the config or a reason. */
function readConfig() {
  const missing = ["PROD_SMOKE_EMAIL", "PROD_SMOKE_PASSWORD", "PROD_SMOKE_EXPECTED_USER_ID", "PROD_SMOKE_SUPABASE_URL",
    "PROD_SMOKE_PUBLISHABLE_KEY"].filter((name) => !env[name]);
  if (missing.length) return { error: "missing configuration: " + missing.join(", ") };
  const expectedUserId = env.PROD_SMOKE_EXPECTED_USER_ID.trim().toLowerCase();
  if (!UUID.test(expectedUserId)) return { error: "PROD_SMOKE_EXPECTED_USER_ID is not a UUID" };
  const apikey = env.PROD_SMOKE_PUBLISHABLE_KEY;
  if (/service_role|sb_secret_/.test(apikey)) return { error: "refusing a secret key: only the publishable key is allowed" };
  let base; let supabase;
  try { base = new URL(env.PROD_SMOKE_BASE_URL || "https://mylvl-chi.vercel.app"); supabase = new URL(env.PROD_SMOKE_SUPABASE_URL); }
  catch { return { error: "invalid URL configuration" }; }
  const local = (url) => url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname);
  if (![base, supabase].every((url) => url.protocol === "https:" || local(url))) return { error: "URLs must use HTTPS" };
  const timeout = Number(env.PROD_SMOKE_TIMEOUT_MS || 180_000);
  if (!Number.isFinite(timeout) || timeout < 1_000 || timeout > 600_000) return { error: "PROD_SMOKE_TIMEOUT_MS out of range" };
  return { expectedUserId, apikey, appOrigin: base.origin, supabaseOrigin: supabase.origin, timeout };
}

async function main() {
  if (env.PROD_SMOKE_ENABLED !== "1") {
    console.log("production smoke test disabled (PROD_SMOKE_ENABLED is not 1) – nothing was run");
    return 0;
  }
  const config = readConfig();
  if (config.error) { console.error(config.error); return 2; }
  mask(config.expectedUserId);

  // Shared run state: the cleanup below needs the tokens and the browser whatever happens in run().
  const state = { session: null, browser: null, deadline: new AbortController() };
  const stop = () => { state.deadline.abort(); void state.browser?.close().catch(() => undefined); };
  const timer = setTimeout(stop, config.timeout);
  // A cancelled workflow (SIGINT, then SIGTERM) ends the run the same way as the timeout, so the logout still runs.
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  const api = (path, init = {}, signal = state.deadline.signal) =>
    fetch(config.supabaseOrigin + path, { ...init, signal, headers: { apikey: config.apikey, ...init.headers } });

  let code;
  try {
    code = await run(config, state, api);
  } catch (error) {
    // Only fixed texts: foreign error messages could contain URLs, tokens or page content.
    const reason = state.deadline.signal.aborted ? "timeout or cancelled" : error instanceof SmokeError ? error.message : error?.name ?? "error";
    console.error(`run aborted: ${reason}`);
    code = 1;
  } finally {
    clearTimeout(timer);
    await state.browser?.close().catch(() => undefined);
  }
  // Cleanup: once a sign-in succeeded the session is always ended (own short timeout), whatever the outcome.
  if (state.session) {
    const revoked = await revoke(api, state.session);
    check("session logged out and refresh tokens revoked", revoked);
    if (!revoked) code = code || 1;
  }
  if (code === 0) {
    const failed = results.filter((item) => !item.ok).length;
    console.log(`${results.length - failed}/${results.length} checks passed`);
    if (failed || unexpectedErrors) code = 1;
  }
  return code;
}

/** The checks; returns an exit code and never ends the process itself (cleanup stays in main()). */
async function run({ expectedUserId, appOrigin, supabaseOrigin }, state, api) {
  // 1. Real sign-in with the dedicated test account.
  const signIn = await api("/auth/v1/token?grant_type=password", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: env.PROD_SMOKE_EMAIL, password: env.PROD_SMOKE_PASSWORD }),
  });
  const signInBody = await signIn.json().catch(() => null);
  if (signInBody?.access_token) {
    state.session = { access_token: signInBody.access_token, refresh_token: signInBody.refresh_token };
    mask(signInBody.access_token); mask(signInBody.refresh_token); mask(signInBody.user?.id); mask(signInBody.user?.email);
  }
  if (!signIn.ok || !state.session) { console.error(`sign-in failed (HTTP ${signIn.status})`); return 1; }
  const authorization = { Authorization: `Bearer ${signInBody.access_token}` };

  // 2. Identity, before the app is opened: fixed Auth user ID (token answer AND server) plus profile marker.
  const serverUser = await api("/auth/v1/user", { headers: authorization });
  const serverUserId = serverUser.ok ? (await serverUser.json().catch(() => null))?.id : null;
  const identityOk = signInBody.user?.id === expectedUserId && serverUserId === expectedUserId;
  check("signed-in Auth user ID equals the configured test account", identityOk);
  if (!identityOk) { console.error("wrong account (Auth user ID) – aborted before opening the app"); return 3; }
  const profile = await api(`/rest/v1/profiles?select=username&id=eq.${expectedUserId}`, { headers: authorization });
  const [row] = profile.ok ? await profile.json().catch(() => []) : [];
  check("profile carries the smoke-test marker", row?.username === MARKER);
  if (row?.username !== MARKER) { console.error("account is not the marked smoke-test account – aborted before opening the app"); return 3; }

  // 3. Data checksum before the browser run.
  const checksum = async () => {
    const parts = [];
    for (const table of CHECKSUM_TABLES) {
      const response = await api(`/rest/v1/${table}?select=*`, { headers: authorization });
      if (!response.ok) throw new SmokeError(`checksum read of ${table} failed (HTTP ${response.status})`);
      const rows = (await response.json()).map((item) => JSON.stringify(item)).sort();
      parts.push(table + ":" + createHash("sha256").update(rows.join("\n")).digest("hex"));
    }
    return createHash("sha256").update(parts.join("|")).digest("hex");
  };
  const before = await checksum();

  // 4. Browser with the real production build; the session is handed over the way supabase-js stores it.
  state.browser = await chromium.launch();
  if (state.deadline.signal.aborted) throw new SmokeError("timeout");
  const context = await state.browser.newContext({ locale: "en-US", serviceWorkers: "block" });
  const storageKey = `sb-${new URL(supabaseOrigin).hostname.split(".")[0]}-auth-token`;
  await context.addInitScript(({ key, value, origin }) => {
    if (location.origin !== origin) return;
    localStorage.setItem("mylvl.locale", "en");
    if (!sessionStorage.getItem("smoke-seeded")) { sessionStorage.setItem("smoke-seeded", "1"); localStorage.setItem(key, value); }
  }, { key: storageKey, value: JSON.stringify(signInBody), origin: appOrigin });

  // 5. Request guard (./guard.mjs): default block; any blocked request fails the run.
  const violations = [];
  let answeredLocally = 0;
  await context.route("**/*", async (route) => {
    const request = route.request();
    let outcome;
    try { outcome = classifyRequest({ method: request.method(), url: request.url(), postData: request.postData() }, { appOrigin, supabaseOrigin }); }
    catch { outcome = { decision: "block", reason: "guard error" }; }
    try {
      if (outcome.decision === "continue") await route.continue();
      else if (outcome.decision === "answer") {
        answeredLocally += 1;
        await route.fulfill({ status: 200, body: outcome.body, headers: { "content-type": "application/json",
          "access-control-allow-origin": appOrigin } });
      } else { violations.push(outcome.reason); await route.abort("blockedbyclient"); }
    } catch { /* page or browser already closed */ }
  });
  await context.routeWebSocket(/.*/, (socket) => { violations.push("WebSocket blocked"); void socket.close(); });

  let pageErrors = 0;
  context.on("page", (opened) => opened.on("pageerror", () => { pageErrors += 1; }));
  const page = await context.newPage();
  for (const [path, name] of PAGES) {
    await page.goto(appOrigin + path, { waitUntil: "domcontentloaded" });
    const shown = await page.locator(".content-wrap h1").first().waitFor({ timeout: 20_000 }).then(() => true, () => false);
    const failed = await page.locator(".page-error, [data-testid=chunk-load-error]").count();
    check(`${name} page renders signed in`, shown && failed === 0);
  }
  // The settings page shows the sync state once the cloud load has finished (it may still be loading here).
  check("cloud profile is active (signed in, not demo)",
    await page.getByText("Cloud sync active").first().waitFor({ timeout: 20_000 }).then(() => true, () => false));
  await page.waitForLoadState("networkidle").catch(() => undefined);
  // supabase-js may have renewed the tokens meanwhile; the latest ones are revoked as well.
  const stored = await page.evaluate((key) => localStorage.getItem(key), storageKey).catch(() => null);
  try {
    const latest = stored ? JSON.parse(stored) : null;
    if (latest?.access_token && latest?.refresh_token && latest.refresh_token !== state.session.refresh_token) {
      mask(latest.access_token); mask(latest.refresh_token);
      state.session = { access_token: latest.access_token, refresh_token: latest.refresh_token, original: state.session };
    }
  } catch { /* keep the original tokens */ }
  await state.browser.close();
  state.browser = null;
  check("no uncaught errors in the app", pageErrors === 0 && unexpectedErrors === 0);
  check("no write or unknown request was attempted (all blocked)", violations.length === 0);
  if (violations.length) console.log("blocked: " + [...new Set(violations)].join(", "));
  console.log(`writing calls answered in the browser, never sent (season archive): ${answeredLocally}`);

  // 6. Data checksum after the run: nothing of the test account may have changed.
  check("no data of the test account changed (checksum of all readable tables)", (await checksum()) === before);
  return 0;
}

/** Logs the session out and proves it: every known refresh token must be rejected afterwards. */
async function revoke(api, session) {
  const signal = () => AbortSignal.timeout(15_000);
  try {
    const tokens = [session, session.original].filter(Boolean);
    let loggedOut = false;
    for (const tokenSet of tokens) {
      const response = await api("/auth/v1/logout?scope=local", { method: "POST", headers: { Authorization: `Bearer ${tokenSet.access_token}` } }, signal());
      if (response.ok) { loggedOut = true; break; }
    }
    if (!loggedOut) return false;
    for (const tokenSet of tokens) {
      const refresh = await api("/auth/v1/token?grant_type=refresh_token", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: tokenSet.refresh_token }) }, signal());
      if (refresh.ok) {
        // Still usable: not revoked. End the session the check has just renewed as well, then fail.
        const renewed = await refresh.json().catch(() => null);
        if (renewed?.access_token) {
          mask(renewed.access_token); mask(renewed.refresh_token);
          await api("/auth/v1/logout?scope=local", { method: "POST", headers: { Authorization: `Bearer ${renewed.access_token}` } }, signal()).catch(() => undefined);
        }
        return false;
      }
    }
    return true;
  } catch { return false; }
}

process.exitCode = await main().catch(() => 1);
