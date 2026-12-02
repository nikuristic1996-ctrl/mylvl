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
  let diagnosticCalls = 0;
  let statusCalls = 0;
  let holdNextStatus = false;
  let releaseHeldStatus = null;
  let diagnosticMode = "success";
  const interceptGarmin = async (route) => {
    const request = route.request();
    let body = {};
    try { body = request.postDataJSON() ?? {}; } catch {}
    if (body.action === "status") {
      statusCalls++;
      if (holdNextStatus) {
        holdNextStatus = false;
        await new Promise((resolve) => { releaseHeldStatus = resolve; });
      }
      return route.continue({ url: edgeUrl });
    }
    if (body.action !== "diagnose_duration") return route.continue({ url: edgeUrl });
    diagnosticCalls++;
    assert.equal(body.providerActivityId, "1234567890123", "Only the seeded synthetic import may be selected.");
    const headers = {
      "content-type": "application/json",
      "access-control-allow-origin": appUrl,
      "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-credentials": "true",
      "vary": "Origin",
    };
    if (diagnosticMode === "network-error") {
      return route.fulfill({ status: 502, headers, body: JSON.stringify({ error: "synthetic network failure" }) });
    }
    return route.fulfill({
      status: 200, headers,
      body: JSON.stringify({
        success: true, providerActivityId: "MUST_NOT_BE_RENDERED", raw: "PRIVATE_RAW_VALUE",
        durationFields: [
          { path: "root.duration", present: false, valueType: "missing", unit: "not_inferred" },
          { path: "nested_depth_1.elapsedDuration", present: true, valueType: "number", numericShape: "positive_fraction", unit: "not_inferred" },
        ],
      }),
    });
  };
  await desktop.route("**/functions/v1/garmin-personal*", interceptGarmin);
  const page = await desktop.newPage();
  const waitForStatusCall = async (target) => {
    const deadline = Date.now() + 5000;
    while (statusCalls < target && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.ok(statusCalls >= target, "The diagnostic preparation must refresh authenticated server status first.");
  };
  page.on("pageerror", (error) => errors.push(error.message));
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
  const sync = card.getByRole("button", { name: "Sync Garmin now" });
  assert.equal(await sync.isDisabled(), true, "Sync stays disabled without a configured key.");
  const diagnostic = card.getByRole("region", { name: "Temporary duration diagnostics" });
  await diagnostic.waitFor();
  assert.equal(diagnosticCalls, 0, "Page load must never invoke the diagnostic.");
  assert.ok(!(await diagnostic.innerText()).includes("1234567890123"), "Provider activity ID must not be displayed.");
  await diagnostic.getByLabel("Imported activity").selectOption("1234567890123");
  const statusBeforeCancelledPreparation = statusCalls;
  holdNextStatus = true;
  await diagnostic.getByRole("button", { name: "Diagnose starten" }).click();
  await waitForStatusCall(statusBeforeCancelledPreparation + 1);
  const preparingButton = diagnostic.getByRole("button", { name: "Status wird geprüft…" });
  await preparingButton.waitFor();
  assert.equal(await preparingButton.isDisabled(), true, "A pending status refresh disables diagnosis preparation.");
  await preparingButton.evaluate((button) => button.click());
  assert.equal(diagnosticCalls, 0, "A second click during status refresh must not trigger diagnosis.");
  releaseHeldStatus?.();
  await diagnostic.getByRole("button", { name: "Diagnose starten" }).waitFor();
  assert.equal(diagnosticCalls, 0, "The status revalidation before confirmation must never call the diagnostic.");
  assert.equal(statusCalls, statusBeforeCancelledPreparation + 1, "One explicit preparation performs one authenticated status refresh before the confirmation dialog.");
  await page.evaluate(() => {
    window.confirm = () => true;
    window.__copiedText = "";
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text) => { window.__copiedText = text; } } });
  });
  const statusBeforeConfirmedPreparation = statusCalls;
  await diagnostic.getByRole("button", { name: "Diagnose starten" }).click();
  await waitForStatusCall(statusBeforeConfirmedPreparation + 1);
  await diagnostic.getByText("Bereinigtes Ergebnis").waitFor();
  assert.equal(diagnosticCalls, 1, "One confirmed click must produce one diagnostic request.");
  assert.equal(await diagnostic.getByRole("button", { name: "Diagnose bereits gestartet" }).isDisabled(), true);
  assert.ok((await diagnostic.innerText()).includes("elapsedDuration"));
  assert.ok(!(await diagnostic.innerText()).includes("PRIVATE_RAW_VALUE"));
  await diagnostic.getByRole("button", { name: "Ergebnis kopieren" }).click();
  const copied = await page.evaluate(() => window.__copiedText);
  assert.ok(copied.includes("elapsedDuration"));
  assert.ok(!copied.includes("MUST_NOT_BE_RENDERED") && !copied.includes("PRIVATE_RAW_VALUE"));

  diagnosticMode = "network-error";
  const failureContext = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: await desktop.storageState() });
  await failureContext.route("**/functions/v1/garmin-personal*", interceptGarmin);
  const failurePage = await failureContext.newPage();
  await failurePage.addInitScript(() => { window.confirm = () => true; });
  await failurePage.goto(`${appUrl}/settings`);
  const failureDiagnostic = failurePage.getByRole("region", { name: "Temporary duration diagnostics" });
  await failureDiagnostic.waitFor({ timeout: 15000 });
  await failureDiagnostic.getByLabel("Imported activity").selectOption("1234567890123");
  await failureDiagnostic.getByRole("button", { name: "Diagnose starten" }).click();
  await failureDiagnostic.getByRole("alert").waitFor();
  assert.equal(diagnosticCalls, 2, "The simulated network failure must be one single request.");
  assert.equal(await failureDiagnostic.getByRole("button", { name: "Diagnose bereits gestartet" }).isDisabled(), true);
  await failurePage.reload();
  await failureDiagnostic.waitFor();
  assert.equal(await failureDiagnostic.getByRole("button", { name: "Diagnose bereits gestartet" }).isDisabled(), true, "Session lock must survive a refresh in the same tab.");
  assert.equal(diagnosticCalls, 2, "No automatic or repeated request may follow a network failure.");
  await failureContext.close();

  diagnosticMode = "legacy-status";
  const legacyContext = await browser.newContext({ viewport: { width: 1000, height: 800 }, storageState: await desktop.storageState() });
  await legacyContext.route("**/functions/v1/garmin-personal*", async (route) => {
    let body = {};
    try { body = route.request().postDataJSON() ?? {}; } catch {}
    if (body.action === "status") {
      return route.fulfill({
        status: 200, headers: { "content-type": "application/json", "access-control-allow-origin": appUrl, "access-control-allow-headers": "authorization, apikey, content-type, x-client-info", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-credentials": "true" },
        body: JSON.stringify({ configured: false, lastSuccessfulSyncAt: null, lastErrorCode: null, importedActivityCount: 1, keyExpiresAt: null, automaticSync: false, expAwardsEnabled: false }),
      });
    }
    return interceptGarmin(route);
  });
  const legacyPage = await legacyContext.newPage();
  await legacyPage.goto(`${appUrl}/settings`);
  await legacyPage.locator(".garmin-card").waitFor();
  assert.equal(await legacyPage.getByRole("region", { name: "Temporary duration diagnostics" }).count(), 0, "An Edge v6 status without the capability marker must fail closed.");
  assert.equal(diagnosticCalls, 2);
  await legacyContext.close();


  const browserStorage = await page.evaluate(() => JSON.stringify(Object.values(localStorage)));
  assert.ok(!browserStorage.includes(adminKey), "Service-role key must never reach browser storage.");

  const callsBeforeNonOwner = diagnosticCalls;
  const otherContext = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  await otherContext.route("**/functions/v1/garmin-personal*", interceptGarmin);
  const otherPage = await otherContext.newPage();
  await otherPage.goto(`${appUrl}/settings`);
  await otherPage.getByLabel("Email address").fill(otherEmail);
  await otherPage.getByRole("button", { name: /Email me a sign-in link/i }).click();
  await otherPage.getByRole("status").filter({ hasText: /Check your email/i }).waitFor();
  const otherMagic = await createMagicLink(supabaseUrl, adminKey, otherEmail, appUrl);
  await otherPage.goto(otherMagic);
  await otherPage.waitForURL((url) => url.origin === new URL(appUrl).origin, { timeout: 15000 });
  await otherPage.waitForFunction(() => Object.entries(localStorage).some(([key, value]) => {
    if (!key.includes("auth-token")) return false;
    try { return Boolean(JSON.parse(value)?.access_token); } catch { return false; }
  }), { timeout: 15000 });
  await otherPage.goto(`${appUrl}/settings`);
  await otherPage.locator(".garmin-card").waitFor();
  assert.equal(await otherPage.getByRole("region", { name: "Temporary duration diagnostics" }).count(), 0, "A non-owner must never see the diagnostic controls.");
  assert.equal(diagnosticCalls, callsBeforeNonOwner, "A non-owner cannot trigger the diagnostic.");
  await otherContext.close();

  const callsBeforeMobile = diagnosticCalls;
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: await desktop.storageState() });
  await mobile.route("**/functions/v1/garmin-personal*", interceptGarmin);
  const mobilePage = await mobile.newPage();
  mobilePage.on("pageerror", (error) => errors.push(error.message));
  await mobilePage.goto(`${appUrl}/settings`);
  const mobileCard = mobilePage.locator(".garmin-card");
  await mobileCard.waitFor({ timeout: 15000 });
  await mobileCard.getByText("Setup required", { exact: true }).waitFor();
  const mobileDiagnostic = mobileCard.getByRole("region", { name: "Temporary duration diagnostics" });
  await mobileDiagnostic.waitFor();
  assert.equal(diagnosticCalls, callsBeforeMobile, "Mobile page load must not invoke the diagnostic.");
  const mobileDiagnosticBox = await mobileDiagnostic.boundingBox();
  assert.ok(mobileDiagnosticBox && mobileDiagnosticBox.width <= 390, "Diagnostic controls must fit the mobile viewport.");

  const dimensions = await mobilePage.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
  assert.ok(dimensions.content <= dimensions.viewport + 2, `Mobile page overflow: ${JSON.stringify(dimensions)}`);
  assert.deepEqual(errors, [], "No uncaught browser runtime errors are allowed.");
  await mobile.close();
  await desktop.close();
  console.log("Garmin smoke passed with synthetic/local data only: authenticated owner status, denied unauthenticated and cross-user requests, localhost CORS preflight, disabled sync without a real Garmin key, no browser service key, and desktop/mobile Settings rendering.");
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
