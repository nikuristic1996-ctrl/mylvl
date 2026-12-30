// Phase 7.2d – authenticated READ-ONLY production smoke test (template; NOT active, NOT part of npm test).
//
// Runs only when PROD_SMOKE_ENABLED=1 and the credentials are supplied from the outside (GitHub environment
// `production-smoke` of a manually started workflow; see docs/PRODUCTION_SMOKE_TESTS.md).
// Safety design (both Codex reviews of PR #64 included):
// - fixed targets: the password is only ever sent to the production Supabase origin, compared as an exact
//   string before any request; the app origin is fixed as well. A local mode for the test-double dry run needs
//   the command-line flag --local-test-double (not settable through environment configuration) and accepts
//   loopback origins only, so even then nothing leaves the machine. No request follows a redirect;
// - identity: the signed-in Auth user ID must equal PROD_SMOKE_EXPECTED_USER_ID (token answer and server)
//   AND the profile must carry the marker username; checked before the app is opened. No default ID;
// - real sign-in through Supabase Auth with the publishable key only: no service_role, no RLS/JWT bypass;
// - request guard (./guard.mjs): everything is blocked unless it provably cannot change data; the season
//   archive RPC is answered inside the browser; allowed CORS preflights are answered inside the browser; any
//   blocked request, redirect or failed token refresh fails the run;
// - data checksum (secondary check, not an atomic snapshot): every RLS-readable table, fully paginated, hashed
//   before and after; any difference or incomplete read fails the run;
// - cleanup: the session is always logged out once a sign-in succeeded (wrong identity, timeout, cancel,
//   browser or network failure included) and the logout is verified (refresh tokens no longer work);
// - nothing secret or personal is printed: tokens/IDs/e-mail are masked in GitHub logs, page text and
//   response bodies are never logged; no traces, screenshots, videos or artifacts.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { chromium } from "playwright";
import { canonical, resolveOrigins } from "./config.mjs";
import { classifyRequest } from "./guard.mjs";

const MARKER = "MYLVL Smoke Test";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Every table the test account can read under RLS, with its primary key as a stable pagination order. */
export const CHECKSUM_TABLES = Object.freeze({
  profiles: "id", activities: "id", experience_transactions: "id", user_progress: "user_id",
  season_history: "user_id,season_id", season_progress: "user_id,season_id", user_cosmetic_rewards: "user_id,reward_key",
  activity_award_attempts: "id", daily_step_settlements: "id", permanent_level_history: "id",
  garmin_activity_imports: "user_id,provider_activity_id", garmin_sync_state: "user_id", peki_coach_state: "user_id",
  peki_adaptation_events: "id", peki_activity_links: "user_id,activity_id", peki_race_forecast_snapshots: "id",
});
const PAGE_SIZE = 500;
const MAX_ROWS_PER_TABLE = 20_000;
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
  const origins = resolveOrigins(process.argv.slice(2), env);
  if (origins.error) return origins;
  const missing = ["PROD_SMOKE_EMAIL", "PROD_SMOKE_PASSWORD", "PROD_SMOKE_EXPECTED_USER_ID", "PROD_SMOKE_PUBLISHABLE_KEY"].filter((name) => !env[name]);
  if (missing.length) return { error: "missing configuration: " + missing.join(", ") };
  const expectedUserId = env.PROD_SMOKE_EXPECTED_USER_ID.trim().toLowerCase();
  if (!UUID.test(expectedUserId)) return { error: "PROD_SMOKE_EXPECTED_USER_ID is not a UUID" };
  const apikey = env.PROD_SMOKE_PUBLISHABLE_KEY;
  if (/service_role|sb_secret_/.test(apikey)) return { error: "refusing a secret key: only the publishable key is allowed" };
  const timeout = Number(env.PROD_SMOKE_TIMEOUT_MS || 180_000);
  if (!Number.isFinite(timeout) || timeout < 1_000 || timeout > 600_000) return { error: "PROD_SMOKE_TIMEOUT_MS out of range" };
  return { expectedUserId, apikey, ...origins, timeout };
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
  // Only ever the fixed Supabase origin, and never following a redirect: a 3xx answer throws instead of re-sending
  // the request (with password or token) somewhere else.
  const api = (path, init = {}, signal = state.deadline.signal) =>
    fetch(config.supabaseOrigin + path, { ...init, redirect: "error", signal, headers: { apikey: config.apikey, ...init.headers } });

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

  // 3. Data checksum before the browser run (see checksum() for what it can and cannot prove).
  const before = await checksum(api, authorization);

  // 4. Browser with the real production build; the session is handed over the way supabase-js stores it.
  // CI/cloud workspaces may provide system Chromium without Playwright's downloaded browser.
  // Keep this local-only smoke harness runnable in either supported setup.
  const playwrightBinary = chromium.executablePath();
  const systemChromium = ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome"].find((path) => existsSync(path));
  const launchOptions = process.env.PLAYWRIGHT_BROWSERS_PATH
    ? { executablePath: playwrightBinary }
    : systemChromium && !existsSync(playwrightBinary) ? { executablePath: systemChromium } : {};
  state.browser = await chromium.launch(launchOptions);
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
  const counts = { answered: 0, preflights: 0, refreshes: 0, refreshFailures: 0 };
  await context.route("**/*", async (route) => {
    const request = route.request();
    let outcome;
    try { outcome = classifyRequest({ method: request.method(), url: request.url(), postData: request.postData(), headers: request.headers() }, { appOrigin, supabaseOrigin }); }
    catch { outcome = { decision: "block", reason: "guard error" }; }
    try {
      if (outcome.decision === "continue") {
        // Sent by Playwright without following redirects: a redirect target would bypass this guard.
        const response = await route.fetch({ maxRedirects: 0 });
        if (response.status() >= 300 && response.status() < 400) {
          violations.push(`redirect blocked: ${request.method()} ${new URL(request.url()).pathname}`);
          return void await route.abort("blockedbyclient");
        }
        if (new URL(request.url()).pathname === "/auth/v1/token") {
          // Token renewal by supabase-js: every renewal must succeed; the newest tokens are the ones to revoke.
          counts.refreshes += 1;
          const renewed = response.ok() ? await response.json().catch(() => null) : null;
          if (renewed?.access_token && renewed?.refresh_token) {
            mask(renewed.access_token); mask(renewed.refresh_token);
            state.session = { access_token: renewed.access_token, refresh_token: renewed.refresh_token, original: state.session.original ?? state.session };
          } else counts.refreshFailures += 1;
        }
        await route.fulfill({ response });
      } else if (outcome.decision === "answer") {
        counts.answered += 1;
        await route.fulfill({ status: 200, body: outcome.body, headers: { "content-type": "application/json", "access-control-allow-origin": appOrigin } });
      } else if (outcome.decision === "preflight") {
        counts.preflights += 1;
        await route.fulfill({ status: 204, body: "", headers: outcome.headers });
      } else { violations.push(outcome.reason); await route.abort("blockedbyclient"); }
    } catch {
      // The request failed on the network (or the page is gone): end it as a network error instead of leaving it open.
      await route.abort("failed").catch(() => undefined);
    }
  });
  await context.routeWebSocket(/.*/, (socket) => { violations.push("WebSocket blocked"); void socket.close(); });

  let pageErrors = 0;
  context.on("page", (opened) => opened.on("pageerror", () => { pageErrors += 1; }));
  const page = await context.newPage();
  for (const [path, name] of PAGES) {
    await page.goto(appOrigin + path, { waitUntil: "domcontentloaded" });
    // Stop after the first failed refresh instead of waiting through every page's render timeout.
    if (counts.refreshFailures > 0) { check(`${name} page renders signed in`, false); break; }
    const shown = await page.locator(".content-wrap h1").first().waitFor({ timeout: 20_000 }).then(() => true, () => false);
    const failed = await page.locator(".page-error, [data-testid=chunk-load-error]").count();
    check(`${name} page renders signed in`, shown && failed === 0 && new URL(page.url()).origin === appOrigin);
    // Stay until the page is quiet, so requests a page starts late (e.g. an automatic PEKI review) still meet the guard.
    await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
  }
  // The settings page shows the sync state once the cloud load has finished (it may still be loading here).
  check("cloud profile is active (signed in, not demo)", counts.refreshFailures === 0 &&
    await page.getByText("Cloud sync active").first().waitFor({ timeout: 20_000 }).then(() => true, () => false));
  if (counts.refreshFailures === 0) await page.waitForLoadState("networkidle").catch(() => undefined);
  await state.browser.close();
  state.browser = null;
  check("no uncaught errors in the app", pageErrors === 0 && unexpectedErrors === 0);
  check("no write, unknown request or redirect was attempted (all blocked)", violations.length === 0);
  if (violations.length) console.log("blocked: " + [...new Set(violations)].join(", "));
  check("every token renewal in the browser succeeded", counts.refreshFailures === 0);
  console.log(`answered in the browser, never sent: season archive ${counts.answered}, CORS preflights ${counts.preflights}; auth refreshes ${counts.refreshes}`);

  // 6. Data checksum after the run: nothing of the test account may have changed.
  check("no data of the test account changed (checksum of all readable tables)", (await checksum(api, { Authorization: `Bearer ${state.session.access_token}` })) === before);
  return 0;
}

/**
 * SHA-256 over every table the test account can read under RLS. Each table is read completely: ordered by its
 * primary key, page by page, with `Prefer: count=exact`; the Content-Range of every page must match the rows
 * received and the final row count must equal the reported total. A failed, short or inconsistent read throws
 * (the run fails). Rows are hashed as canonical JSON, so the result does not depend on key or row order.
 * NOT an atomic snapshot (tables are read one after another, outside one transaction) and no proof that no
 * production data changed: it only sees the test account's RLS-readable rows. The request guard stays the
 * primary protection; this is a second, independent check.
 */
async function checksum(api, authorization) {
  const started = Date.now();
  let requests = 0;
  let rowCount = 0;
  const readTable = async ([table, order]) => {
    const rows = [];
    for (let offset = 0; ;) {
      const response = await api(`/rest/v1/${table}?select=*&order=${order.split(",").map((column) => column + ".asc").join(",")}&limit=${PAGE_SIZE}&offset=${offset}`,
        { headers: { ...authorization, Prefer: "count=exact" } });
      requests += 1;
      if (!response.ok) throw new SmokeError(`checksum read of ${table} failed (HTTP ${response.status})`);
      const range = /^(?:\*|(\d+)-(\d+))\/(\d+)$/.exec(response.headers.get("content-range") ?? "");
      const page = await response.json().catch(() => null);
      if (!range || !Array.isArray(page)) throw new SmokeError(`checksum read of ${table} incomplete (no row count)`);
      const [, first, last, totalText] = range;
      const consistent = page.length === 0 ? first === undefined : Number(first) === offset && Number(last) - Number(first) + 1 === page.length;
      if (!consistent) throw new SmokeError(`checksum read of ${table} incomplete (page does not match its range)`);
      rows.push(...page);
      offset += page.length;
      const total = Number(totalText);
      if (offset >= total) {
        if (rows.length !== total) throw new SmokeError(`checksum read of ${table} incomplete (row count changed)`);
        rowCount += rows.length;
        return `${table}:${createHash("sha256").update(rows.map(canonical).sort().join("\n")).digest("hex")}`;
      }
      if (page.length === 0) throw new SmokeError(`checksum read of ${table} incomplete (empty page before the end)`);
      if (rows.length > MAX_ROWS_PER_TABLE) throw new SmokeError(`checksum read of ${table} stopped (more than ${MAX_ROWS_PER_TABLE} rows)`);
    }
  };
  // Four tables at a time: a few seconds at most for the small test account, bounded load on the database.
  const entries = Object.entries(CHECKSUM_TABLES);
  const parts = [];
  for (let index = 0; index < entries.length; index += 4) parts.push(...await Promise.all(entries.slice(index, index + 4).map(readTable)));
  // Counts only (no content): shows the cost of the check in the log.
  console.log(`checksum: ${entries.length} tables, ${requests} requests, ${rowCount} rows, ${Date.now() - started} ms`);
  return createHash("sha256").update(parts.join("|")).digest("hex");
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
      // Only a clear refusal proves the revocation; a server error or anything else proves nothing.
      if (refresh.status !== 400 && refresh.status !== 401) return false;
    }
    return true;
  } catch { return false; }
}

process.exitCode = await main().catch(() => 1);
