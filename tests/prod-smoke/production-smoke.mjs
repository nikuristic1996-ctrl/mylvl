// Phase 7.2d – authenticated READ-ONLY production smoke test (template; NOT active, NOT part of npm test).
//
// Runs only when PROD_SMOKE_ENABLED=1 and every credential is supplied from the outside (GitHub environment
// secrets of a manually started, approval-protected workflow; see docs/PRODUCTION_SMOKE_TESTS.md).
// Safety design:
// - a dedicated test account only: the run aborts before opening the app unless the account's own profile
//   carries the marker username PROD_SMOKE_PROFILE_MARKER (default "MYLVL Smoke Test");
// - real sign-in through Supabase Auth with the public publishable key: no service_role, no RLS/JWT bypass;
// - a request guard aborts every write except the two RPCs the app's own cloud load needs
//   (archive_my_ended_seasons acts on the test account's own ended seasons only; get_my_progression_stats is
//   read-only) and read-only Edge Function actions; any other write fails the run (no EXP award, no Garmin
//   sync, no PEKI save/evaluate/revert, no profile change);
// - nothing secret or personal is printed: tokens are masked in GitHub logs, page text is never logged, no
//   traces, screenshots, videos or artifacts; the session is revoked at the end.
import { chromium } from "playwright";

const env = process.env;
if (env.PROD_SMOKE_ENABLED !== "1") {
  console.log("production smoke test disabled (PROD_SMOKE_ENABLED is not 1) – nothing was run");
  process.exit(0);
}
const required = ["PROD_SMOKE_EMAIL", "PROD_SMOKE_PASSWORD", "PROD_SMOKE_SUPABASE_URL", "PROD_SMOKE_PUBLISHABLE_KEY"];
const missing = required.filter((name) => !env[name]);
if (missing.length) { console.error("missing configuration: " + missing.join(", ")); process.exit(2); }
const baseUrl = new URL(env.PROD_SMOKE_BASE_URL || "https://mylvl-chi.vercel.app").origin;
const supabaseUrl = new URL(env.PROD_SMOKE_SUPABASE_URL).origin;
const apikey = env.PROD_SMOKE_PUBLISHABLE_KEY;
if (/service_role|sb_secret_/.test(apikey)) { console.error("refusing a secret key: only the publishable key is allowed"); process.exit(2); }
const marker = env.PROD_SMOKE_PROFILE_MARKER || "MYLVL Smoke Test";
const mask = (value) => { if (env.GITHUB_ACTIONS && value) console.log(`::add-mask::${value}`); };

const results = [];
const check = (name, ok) => { results.push({ name, ok }); console.log(`${ok ? "ok  " : "FAIL"} ${name}`); };

// 1. Real sign-in (password grant of the dedicated test account).
const tokenResponse = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
  method: "POST", headers: { apikey, "Content-Type": "application/json" },
  body: JSON.stringify({ email: env.PROD_SMOKE_EMAIL, password: env.PROD_SMOKE_PASSWORD }),
});
if (!tokenResponse.ok) { console.error(`sign-in failed (HTTP ${tokenResponse.status})`); process.exit(1); }
const session = await tokenResponse.json();
mask(session.access_token); mask(session.refresh_token); mask(session.user?.id); mask(session.user?.email);
const authorization = `Bearer ${session.access_token}`;
const revoke = () => fetch(`${supabaseUrl}/auth/v1/logout?scope=local`, { method: "POST", headers: { apikey, Authorization: authorization } }).catch(() => undefined);

let browser;
try {
  // 2. Guard: never run against an account without the test marker (e.g. the personal account).
  const profileResponse = await fetch(`${supabaseUrl}/rest/v1/profiles?select=username&id=eq.${encodeURIComponent(session.user.id)}`,
    { headers: { apikey, Authorization: authorization } });
  const [profile] = profileResponse.ok ? await profileResponse.json() : [];
  if (profile?.username !== marker) { console.error("account is not the marked smoke-test account – aborted before opening the app"); process.exit(3); }
  check("dedicated test account confirmed by its profile marker", true);

  // 3. Browser with the real production build; the session is handed over like supabase-js stores it.
  browser = await chromium.launch();
  const context = await browser.newContext({ locale: "en-US", serviceWorkers: "block" });
  const storageKey = `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
  await context.addInitScript(({ key, value, origin }) => {
    if (location.origin !== origin) return;
    localStorage.setItem("mylvl.locale", "en");
    if (!sessionStorage.getItem("smoke-seeded")) { sessionStorage.setItem("smoke-seeded", "1"); localStorage.setItem(key, value); }
  }, { key: storageKey, value: JSON.stringify(session), origin: baseUrl });

  // 4. Write guard for every request to the backend.
  const violations = [];
  const READ_RPCS = new Set(["get_my_progression_stats", "archive_my_ended_seasons"]);
  const READ_FUNCTION_ACTIONS = { "garmin-personal": new Set(["status"]), "peki-adaptive": new Set(["status"]) };
  await context.route((url) => url.origin === supabaseUrl, async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();
    let allowed = method === "GET" || method === "HEAD" || method === "OPTIONS";
    if (pathname.startsWith("/auth/v1/")) allowed = allowed || pathname === "/auth/v1/token"; // token refresh
    else if (pathname.startsWith("/rest/v1/rpc/")) allowed = allowed || (method === "POST" && READ_RPCS.has(pathname.slice("/rest/v1/rpc/".length)));
    else if (pathname.startsWith("/functions/v1/")) {
      const name = pathname.slice("/functions/v1/".length);
      let action;
      try { action = JSON.parse(request.postData() || "{}").action; } catch { action = undefined; }
      allowed = method === "OPTIONS" || Boolean(READ_FUNCTION_ACTIONS[name]?.has(action));
    }
    if (!allowed) { violations.push(`${method} ${pathname}`); await route.abort("blockedbyclient"); return; }
    await route.continue();
  });

  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", () => pageErrors.push(1));
  const pages = [["/", "overview"], ["/activities", "activities"], ["/progress", "progress"], ["/avatar", "avatar"],
    ["/import", "import"], ["/peki", "PEKI"], ["/settings", "settings"]];
  for (const [path, name] of pages) {
    await page.goto(baseUrl + path, { waitUntil: "domcontentloaded" });
    const shown = await page.locator(".content-wrap h1").first().waitFor({ timeout: 20_000 }).then(() => true, () => false);
    const failed = await page.locator(".page-error, [data-testid=chunk-load-error]").count();
    check(`${name} page renders signed in`, shown && failed === 0);
  }
  // The settings page shows the sync state once the cloud load has finished (it may still be loading here).
  check("cloud profile is active (signed in, not demo)",
    await page.getByText("Cloud sync active").first().waitFor({ timeout: 20_000 }).then(() => true, () => false));
  await page.waitForLoadState("networkidle").catch(() => undefined);
  check("no uncaught errors in the app", pageErrors.length === 0);
  check("no write request was attempted", violations.length === 0);
  if (violations.length) console.log("blocked: " + [...new Set(violations)].join(", "));
} finally {
  await browser?.close();
  await revoke();
}
const failed = results.filter((item) => !item.ok).length;
console.log(`${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
