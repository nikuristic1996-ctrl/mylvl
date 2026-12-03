import assert from "node:assert/strict";
import { chromium } from "playwright";

const appUrl = process.env.MYLVL_TEST_APP_URL;
const supabaseUrl = process.env.MYLVL_TEST_SUPABASE_URL;
const anonKey = process.env.MYLVL_TEST_ANON_KEY;
const adminKey = process.env.MYLVL_TEST_ADMIN_KEY;
const edgeUrl = process.env.MYLVL_TEST_GARMIN_EDGE_URL;
const ownerEmail = process.env.GARMIN_TEST_OWNER_EMAIL;
const ownerPassword = process.env.GARMIN_TEST_OWNER_PASSWORD;
const otherEmail = process.env.GARMIN_TEST_OTHER_EMAIL;
const otherPassword = process.env.GARMIN_TEST_OTHER_PASSWORD;
for (const [key, value] of Object.entries({ appUrl, supabaseUrl, anonKey, adminKey, edgeUrl, ownerEmail, ownerPassword, otherEmail, otherPassword })) {
  assert.ok(value, `${key} is required by this disposable browser test`);
}

const preflight = await fetch(edgeUrl, {
  method: "OPTIONS",
  headers: {
    Origin: appUrl,
    "Access-Control-Request-Method": "POST",
    "Access-Control-Request-Headers": "authorization,apikey,content-type,x-client-info",
  },
});
assert.equal(preflight.status, 204, "Production-shaped localhost CORS preflight must be accepted.");
assert.equal(preflight.headers.get("access-control-allow-origin"), appUrl, "CORS must echo the exact allowed app origin.");

const login = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: { apikey: anonKey, "content-type": "application/json" },
  body: JSON.stringify({ email: otherEmail, password: otherPassword }),
});
assert.equal(login.status, 200, "The second local user must authenticate for owner-isolation testing.");
const outsider = await login.json();
const denied = await fetch(edgeUrl, {
  method: "POST",
  headers: { Origin: appUrl, apikey: anonKey, authorization: `Bearer ${outsider.access_token}`, "content-type": "application/json" },
  body: JSON.stringify({ action: "status" }),
});
assert.equal(denied.status, 403, "A different authenticated account must be rejected by the owner-only Edge Function.");

const noAuth = await fetch(edgeUrl, {
  method: "POST", headers: { Origin: appUrl, apikey: anonKey, "content-type": "application/json" },
  body: JSON.stringify({ action: "status" }),
});
assert.equal(noAuth.status, 401, "Unauthenticated requests must be rejected.");

const browser = await chromium.launch({ headless: true });
const errors = [];
try {
  const desktop = await browser.newContext({ viewport: { width: 1365, height: 900 } });
  const nonStatusActions = [];
  const page = await desktop.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/functions/v1/garmin-personal*", async (route) => {
    let body = {};
    try { body = route.request().postDataJSON() ?? {}; } catch {}
    if (body.action !== "status") nonStatusActions.push(body.action ?? "missing");
    await route.continue({ url: edgeUrl });
  });
  await page.goto(`${appUrl}/settings`);
  await page.getByLabel("Email address").fill(ownerEmail);
  await page.getByRole("button", { name: /Email me a sign-in link/i }).click();
  await page.getByRole("status").filter({ hasText: /Check your email/i }).waitFor();
  const magic = await createMagicLink(supabaseUrl, adminKey, ownerEmail, appUrl);
  await page.goto(magic);
  await page.waitForURL((url) => url.origin === new URL(appUrl).origin, { timeout: 15000 });
  await page.waitForFunction(() => Object.entries(localStorage).some(([key, value]) => {
    if (!key.includes("auth-token")) return false;
    try { return Boolean(JSON.parse(value)?.access_token); } catch { return false; }
  }), { timeout: 15000 });
  await page.goto(`${appUrl}/settings`);
  const card = page.locator(".garmin-card");
  await card.waitFor({ timeout: 15000 });
  await card.getByText("Setup required", { exact: true }).waitFor();
  await card.getByText("1", { exact: true }).waitFor();
  assert.equal(await card.getByRole("button", { name: "Sync Garmin now" }).isDisabled(), true, "Sync stays disabled without a configured key.");
  assert.equal(await page.getByText(/duration diagnostics|diagnose starten|dauerdiagnose/i).count(), 0, "Temporary diagnostic UI must be absent.");
  assert.deepEqual(nonStatusActions, [], "Settings load must not invoke a diagnostic or a Garmin write action.");
  const browserStorage = await page.evaluate(() => JSON.stringify(Object.values(localStorage)));
  assert.ok(!browserStorage.includes(adminKey), "Service-role key must never reach browser storage.");

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true,
    hasTouch: true, storageState: await desktop.storageState(),
  });
  const mobilePage = await mobile.newPage();
  mobilePage.on("pageerror", (error) => errors.push(error.message));
  await mobile.route("**/functions/v1/garmin-personal*", async (route) => {
    let body = {};
    try { body = route.request().postDataJSON() ?? {}; } catch {}
    if (body.action !== "status") nonStatusActions.push(body.action ?? "missing");
    await route.continue({ url: edgeUrl });
  });
  await mobilePage.goto(`${appUrl}/settings`);
  const mobileCard = mobilePage.locator(".garmin-card");
  await mobileCard.waitFor({ timeout: 15000 });
  await mobileCard.getByText("Setup required", { exact: true }).waitFor();
  assert.equal(await mobilePage.getByText(/duration diagnostics|diagnose starten|dauerdiagnose/i).count(), 0);
  const dimensions = await mobilePage.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
  assert.ok(dimensions.content <= dimensions.viewport + 2, `Mobile page overflow: ${JSON.stringify(dimensions)}`);
  assert.deepEqual(nonStatusActions, [], "Mobile Settings load must not invoke diagnostics or a Garmin write.");
  assert.deepEqual(errors, [], "No uncaught browser runtime errors are allowed.");
  await mobile.close();
  await desktop.close();
  console.log("Garmin smoke passed with disposable local data only: owner status, denied unauthenticated/cross-user calls, CORS, sync disabled without a key, no temporary diagnostics, and desktop/mobile Settings rendering.");
} finally {
  await browser.close();
}

async function createMagicLink(url, key, email, redirectTo) {
  const response = await fetch(`${url}/auth/v1/admin/generate_link`, {
    method: "POST",
    headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ type: "magiclink", email, options: { redirectTo } }),
  });
  const payload = await response.json();
  assert.ok(response.ok && payload.action_link, "Local Auth must return a one-time sign-in link.");
  const link = new URL(payload.action_link);
  assert.ok(["localhost", "127.0.0.1"].includes(link.hostname), "Only a local Auth URL is permitted.");
  return link.toString();
}
