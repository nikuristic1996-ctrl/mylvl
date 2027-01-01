import assert from "node:assert/strict";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";

/** Phase 9.5d: the activity filters (type, source, period) are folded into one row; open them before use. */
async function openActivityFilters(target) {
  const toggle = target.getByTestId("activity-filter-toggle");
  await toggle.waitFor({ timeout: 15000 });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await target.getByTestId("activity-filters").waitFor({ timeout: 15000 });
}

async function fetchWithTimeout(url, options = {}) {
  try {
    return await fetch(url, { ...options, signal: AbortSignal.timeout(15000) });
  } catch (error) {
    const path = new URL(url).pathname;
    throw new Error(`HTTP request to ${path} failed: ${error instanceof Error ? error.name : "unknown"}`);
  }
}

async function withTimeout(promise, timeoutMs, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs} ms`)), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

const appUrl = process.env.MYLVL_TEST_APP_URL;
const supabaseUrl = process.env.MYLVL_TEST_SUPABASE_URL;
const anonKey = process.env.MYLVL_TEST_ANON_KEY;
const adminKey = process.env.MYLVL_TEST_ADMIN_KEY;
const edgeUrl = process.env.MYLVL_TEST_GARMIN_EDGE_URL;
const testDbUrl = process.env.MYLVL_TEST_DB_URL;
const ownerEmail = process.env.GARMIN_TEST_OWNER_EMAIL;
const ownerPassword = process.env.GARMIN_TEST_OWNER_PASSWORD;
const ownerId = process.env.GARMIN_TEST_OWNER_ID;
function isGarminEdgeResponse(responseUrl, targetUrl) {
  const response = new URL(responseUrl);
  const target = new URL(targetUrl);
  return response.pathname.includes("/functions/v1/garmin-personal")
    || (response.origin === target.origin && response.pathname === target.pathname);
}
const otherEmail = process.env.GARMIN_TEST_OTHER_EMAIL;
const otherPassword = process.env.GARMIN_TEST_OTHER_PASSWORD;
for (const [key, value] of Object.entries({ appUrl, supabaseUrl, anonKey, adminKey, edgeUrl, testDbUrl, ownerEmail, ownerPassword, ownerId, otherEmail, otherPassword })) {
  assert.ok(value, `${key} is required by this disposable browser test`);
}

const preflight = await fetchWithTimeout(edgeUrl, {
  method: "OPTIONS",
  headers: {
    Origin: appUrl,
    "Access-Control-Request-Method": "POST",
    "Access-Control-Request-Headers": "authorization,apikey,content-type,x-client-info",
  },
});
assert.equal(preflight.status, 204, "Production-shaped localhost CORS preflight must be accepted.");
assert.equal(preflight.headers.get("access-control-allow-origin"), appUrl, "CORS must echo the exact allowed app origin.");
console.log("Smoke checkpoint: CORS preflight passed.");

const login = await fetchWithTimeout(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: { apikey: anonKey, "content-type": "application/json" },
  body: JSON.stringify({ email: otherEmail, password: otherPassword }),
});
assert.equal(login.status, 200, "The second local user must authenticate for owner-isolation testing.");
console.log("Smoke checkpoint: disposable non-owner authentication passed.");
const outsider = await login.json();
const denied = await fetchWithTimeout(edgeUrl, {
  method: "POST",
  headers: { Origin: appUrl, apikey: anonKey, authorization: `Bearer ${outsider.access_token}`, "content-type": "application/json" },
  body: JSON.stringify({ action: "status" }),
});
assert.equal(denied.status, 403, "A different authenticated account must be rejected by the owner-only Edge Function.");

const noAuth = await fetchWithTimeout(edgeUrl, {
  method: "POST", headers: { Origin: appUrl, apikey: anonKey, "content-type": "application/json" },
  body: JSON.stringify({ action: "status" }),
});
assert.equal(noAuth.status, 401, "Unauthenticated requests must be rejected.");
console.log("Smoke checkpoint: unauthenticated request was rejected.");

// Probe the same read-only endpoint outside Playwright so a browser body-stream issue
// can be distinguished from an Edge Function/RPC failure. The account is disposable.
const ownerLogin = await fetchWithTimeout(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: { apikey: anonKey, "content-type": "application/json" },
  body: JSON.stringify({ email: ownerEmail, password: ownerPassword }),
});
assert.equal(ownerLogin.status, 200, "The disposable owner must authenticate for the isolated preview diagnostic.");
const ownerSession = await ownerLogin.json();
assert.ok(ownerSession.access_token, "Local Auth must return the disposable owner's session.");
console.log("Smoke checkpoint: disposable owner password authentication passed.");
const directPreviewResponse = await fetchWithTimeout(edgeUrl, {
  method: "POST",
  headers: {
    Origin: appUrl,
    apikey: anonKey,
    authorization: `Bearer ${ownerSession.access_token}`,
    "content-type": "application/json",
  },
  body: JSON.stringify({ action: "preview_awards" }),
});
const directPreviewText = await withTimeout(directPreviewResponse.text(), 15000, "direct preview response body");
let directPreviewPayload;
try { directPreviewPayload = JSON.parse(directPreviewText); } catch {}
assert.equal(directPreviewResponse.status, 200,
  `Read-only preview endpoint failed (HTTP ${directPreviewResponse.status}, code ${directPreviewPayload?.code ?? "invalid_json"}).`);
assert.deepEqual(directPreviewPayload?.summary, {
  eligibleCount: 1, estimatedXp: 500, historyOnly: 1, duplicates: 0,
}, "Direct read-only preview must return the exact server-calculated synthetic summary.");
console.log("Smoke checkpoint: direct read-only preview returned the expected summary.");

const browser = await chromium.launch({ headless: true });
const errors = [];
try {
  const desktop = await browser.newContext({ viewport: { width: 1365, height: 900 } });
  await desktop.addInitScript(() => { if (!localStorage.getItem("mylvl.locale")) localStorage.setItem("mylvl.locale", "en"); });
  const nonStatusActions = [];
  const page = await desktop.newPage();
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(15000);
  const activitiesDiagnostics = { consoleErrors: [], runtimeErrors: [], failedSupabaseRequests: [] };
  const safeDiagnosticMessage = (value) => String(value)
    .replace(/https?:\/\/[^\s"'<>]+/g, "[url]")
    .replace(/\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\b/g, "[token]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi, "[id]")
    .slice(0, 240);
  page.on("pageerror", (error) => {
    const safe = safeDiagnosticMessage(error.message);
    errors.push(safe);
    if (activitiesDiagnostics.runtimeErrors.length < 10) activitiesDiagnostics.runtimeErrors.push(safe);
  });
  page.on("console", (message) => {
    if (message.type() === "error" && activitiesDiagnostics.consoleErrors.length < 10) {
      activitiesDiagnostics.consoleErrors.push(safeDiagnosticMessage(message.text()));
    }
  });
  page.on("response", (response) => {
    const responseUrl = new URL(response.url());
    if (responseUrl.origin === new URL(supabaseUrl).origin && responseUrl.pathname.startsWith("/rest/v1/")
      && response.status() >= 400 && activitiesDiagnostics.failedSupabaseRequests.length < 20) {
      activitiesDiagnostics.failedSupabaseRequests.push({
        method: response.request().method(),
        path: responseUrl.pathname,
        status: response.status(),
      });
    }
  });
  await page.route("**/functions/v1/garmin-personal*", async (route) => {
    let body = {};
    try { body = route.request().postDataJSON() ?? {}; } catch {}
    if (body.action !== "status") nonStatusActions.push(body.action ?? "missing");
    await route.continue({ url: edgeUrl });
  });
  await page.goto(`${appUrl}/auth`);
  await page.getByLabel("Email address").fill(ownerEmail);
  await page.getByRole("button", { name: /Email me a secure sign-in link/i }).click();
  await page.getByRole("status").filter({ hasText: /secure sign-in link is on its way/i }).waitFor();
  const magic = await createMagicLink(supabaseUrl, adminKey, ownerEmail, appUrl);
  await page.goto(magic);
  await page.waitForURL((url) => url.origin === new URL(appUrl).origin, { timeout: 15000 });
  await page.waitForFunction(() => Object.entries(localStorage).some(([key, value]) => {
    if (!key.includes("auth-token")) return false;
    try { return Boolean(JSON.parse(value)?.access_token); } catch { return false; }
  }), { timeout: 15000 });
  await page.goto(`${appUrl}/settings`);
  const desktopLanguage = page.locator("#mylvl-language");
  await desktopLanguage.waitFor({ timeout: 15000 });
  const appTimeOrigin = await page.evaluate(() => performance.timeOrigin);
  assert.equal(await desktopLanguage.inputValue(), "en", "Smoke selectors start in English explicitly.");
  await desktopLanguage.selectOption("de-CH");
  await page.waitForFunction(() => document.documentElement.lang === "de-CH");
  assert.match(await page.locator("body").innerText(), /Sprache/);
  assert.equal(await page.evaluate(() => performance.timeOrigin), appTimeOrigin, "Language switches must not reload the page.");
  await page.reload();
  await page.waitForFunction(() => document.documentElement.lang === "de-CH");
  assert.equal(await page.locator("#mylvl-language").inputValue(), "de-CH", "Saved language must survive reload.");
  await page.locator("#mylvl-language").selectOption("en");
  await page.waitForFunction(() => document.documentElement.lang === "en");
  // The status answer of the reloaded page may still be on the way; its body is lost with the navigation below.
  let newPageOpen = false;
  page.once("framenavigated", () => { newPageOpen = true; });
  const statusResponsePromise = page.waitForResponse((response) => {
    if (!newPageOpen) return false;
    if (!isGarminEdgeResponse(response.url(), edgeUrl)) return false;
    try { return response.request().postDataJSON()?.action === "status"; } catch { return false; }
  });
  await page.goto(`${appUrl}/settings`);
  const statusResponse = await statusResponsePromise;
  const serverStatus = await statusResponse.json();
  const card = page.locator(".garmin-card");
  await card.waitFor({ timeout: 15000 });
  await card.getByText("Setup required", { exact: true }).waitFor();
  // Phase 9.5g: EXP switches, activation and import count live in the collapsible «Details & management» section.
  await card.locator("details.garmin-advanced > summary").click();
  await card.getByText("Disabled", { exact: true }).first().waitFor();
  await card.getByText("No", { exact: true }).first().waitFor();
  await page.getByRole("heading", { name: "Install app", exact: true }).waitFor(); // Phase 9.5g: row title + button
  await card.getByText("2", { exact: true }).waitFor();
  assert.equal(serverStatus?.automaticExpAwardsEnabled, false, "Automatic EXP awards must remain disabled when their dedicated server flag is absent.");
  assert.equal(serverStatus?.automaticExpAwardsActivationPending, false, "An absent automatic-award flag must not create or announce activation.");
  assert.equal(await card.getByRole("button", { name: "Sync Garmin now" }).isDisabled(), true, "Sync stays disabled without a configured key.");
  assert.equal(await page.getByText(/duration diagnostics|diagnose starten|dauerdiagnose/i).count(), 0, "Temporary diagnostic UI must be absent.");
  assert.deepEqual(nonStatusActions, [], "Settings load must not invoke a diagnosis, sync, preview, or award.");
  console.log("Smoke checkpoint: authenticated owner status and settings passed.");
  page.on("request", (request) => {
    if (!isGarminEdgeResponse(request.url(), edgeUrl)) return;
    try {
      const action = request.postDataJSON()?.action;
      if (action === "preview_awards") console.log("Preview trace: browser dispatched preview_awards request.");
    } catch {}
  });
  page.on("requestfailed", (request) => {
    if (!isGarminEdgeResponse(request.url(), edgeUrl)) return;
    try {
      const action = request.postDataJSON()?.action;
      if (action === "preview_awards") console.log(`Preview trace: preview_awards request failed (${request.failure()?.errorText ?? "unknown"}).`);
    } catch {}
  });
  page.on("response", (response) => {
    if (!isGarminEdgeResponse(response.url(), edgeUrl)) return;
    try {
      if (response.request().postDataJSON()?.action === "preview_awards") {
        console.log(`Preview trace: preview_awards HTTP response received (${response.status()}).`);
      }
    } catch {}
  });

  const previewButton = card.getByRole("button", { name: "Preview eligible activities" });
  assert.equal(await previewButton.isDisabled(), false, "Read-only award preview must be available to the authenticated owner.");
  console.log("Preview trace: preview button is enabled; registering response waiter.");
  const previewResponsePromise = page.waitForResponse((response) => {
    if (!isGarminEdgeResponse(response.url(), edgeUrl)) return false;
    try { return response.request().postDataJSON()?.action === "preview_awards"; } catch { return false; }
  }, { timeout: 15000 });
  console.log("Preview trace: clicking preview button.");
  await previewButton.click({ timeout: 15000 });
  console.log("Preview trace: click completed; awaiting matching HTTP response.");
  const previewResponse = await previewResponsePromise;
  console.log(`Preview trace: response promise resolved (HTTP ${previewResponse.status()}); reading response body.`);
  const previewPayload = await withTimeout(previewResponse.json(), 15000, "preview_awards response JSON");
  assert.equal(previewResponse.status(), 200,
    `Award preview endpoint failed safely (HTTP ${previewResponse.status()}, code ${previewPayload?.code ?? "none"}).`);
  assert.deepEqual(previewPayload?.summary, {
    eligibleCount: 1, estimatedXp: 500, historyOnly: 1, duplicates: 0,
  }, "Synthetic server preview must contain exactly one eligible run and one history-only row.");
  console.log("Smoke checkpoint: server award-preview summary passed.");
  const renderedPreview = card.locator(".garmin-award-summary");
  await renderedPreview.waitFor();
  const renderedPreviewText = (await renderedPreview.textContent() ?? "").replace(/\s+/g, " ").trim();
  assert.match(renderedPreviewText, /Eligible: 1 · Estimated EXP: 500 · History only: 1 · Duplicate matches: 0/,
    "The page must render the same server-calculated preview summary.");
  console.log("Smoke checkpoint: rendered Award Preview summary passed.");
  assert.equal(await card.getByText(/ci-complete-running|ci-partial-history/).count(), 0, "Provider IDs must never appear in the preview.");
  page.on("dialog", (dialog) => dialog.accept());
  // Phase 9.4c.2: explicit selection, confirmation dialog, then the server re-checks and books.
  await card.getByRole("checkbox", { name: "Select all eligible activities" }).check();
  await card.getByText("1 selected · estimated 500 EXP").waitFor();
  await card.getByRole("button", { name: "Book selected activities" }).click();
  await card.getByRole("alertdialog").getByRole("button", { name: "Confirm booking" }).click();
  await card.getByText("Booked 1 · skipped 0 · failed 0. EXP booked: 500.").waitFor();
  assert.equal(await card.getByTestId("garmin-result-booked").innerText(), "1");
  const ownerToken = await page.evaluate(() => {
    for (const [key, value] of Object.entries(localStorage)) {
      if (!key.includes("auth-token")) continue;
      try { const parsed = JSON.parse(value); if (parsed?.access_token) return parsed.access_token; } catch {}
    }
    return null;
  });
  assert.ok(ownerToken, "The authenticated browser session must remain present for duplicate testing.");
  const duplicateAward = await fetchWithTimeout(edgeUrl, {
    method: "POST",
    headers: { Origin: appUrl, apikey: anonKey, authorization: `Bearer ${ownerToken}`, "content-type": "application/json" },
    body: JSON.stringify({ action: "award_pending", confirmAward: true, xp: 999999, distance_km: 999999,
      providerActivityIds: ["ci-complete-running", "client-forged-id"] }),
  });
  assert.equal(duplicateAward.status, 200);
  const duplicatePayload = await duplicateAward.json();
  assert.equal(duplicatePayload.expAwarded, 0, "A second award submission must not create additional EXP.");
  assert.deepEqual(duplicatePayload.results.map((item) => [item.outcome, item.reason]), [["skipped", "already_awarded"], ["skipped", "not_found"]],
    "Client EXP values are ignored; booked and foreign ids are skipped.");
  const withoutSelection = await fetchWithTimeout(edgeUrl, {
    method: "POST",
    headers: { Origin: appUrl, apikey: anonKey, authorization: `Bearer ${ownerToken}`, "content-type": "application/json" },
    body: JSON.stringify({ action: "award_pending", confirmAward: true }),
  });
  assert.equal(withoutSelection.status, 400, "A confirmation without an explicit selection is rejected.");
  assert.equal((await withoutSelection.json()).code, "selection_required");
  console.log("Smoke checkpoint: duplicate award request was idempotent.");

  const privateLedger = await fetchWithTimeout(`${supabaseUrl}/rest/v1/garmin_activity_award_ledger?select=id`, {
    headers: { apikey: anonKey, authorization: `Bearer ${ownerToken}` },
  });
  assert.ok([401, 403, 404].includes(privateLedger.status), "Authenticated users cannot read the private award ledger directly.");
  const privateRpc = await fetchWithTimeout(`${supabaseUrl}/rest/v1/rpc/preview_garmin_activity_awards`, {
    method: "POST", headers: { apikey: anonKey, authorization: `Bearer ${ownerToken}`, "content-type": "application/json" },
    body: JSON.stringify({ p_user_id: ownerId }),
  });
  assert.ok([401, 403, 404].includes(privateRpc.status), "Authenticated users cannot execute private award RPCs.");

  // Prove the durable ledger survives deleting and re-importing the provider summary.
  const adminHeaders = { apikey: adminKey, authorization: `Bearer ${adminKey}`, "content-type": "application/json" };
  assert.match(ownerId, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    "Only the generated disposable owner UUID may be used for the database-only cleanup.");
  const removedCount = execFileSync("psql", [
    testDbUrl,
    "-v", "ON_ERROR_STOP=1",
    "-qAtc", `with deleted as (
      delete from public.garmin_activity_imports
      where user_id='${ownerId}'::uuid and provider_activity_id='ci-complete-running'
      returning 1
    )
    select count(*) from deleted`,
  ], { encoding: "utf8" }).trim();
  assert.equal(removedCount, "1", "Exactly one disposable provider summary must be removed through the isolated PostgreSQL connection.");
  const leaseResponse = await fetchWithTimeout(`${supabaseUrl}/rest/v1/rpc/claim_garmin_sync`, {
    method: "POST", headers: adminHeaders, body: JSON.stringify({ p_user_id: ownerId }),
  });
  assert.equal(leaseResponse.status, 200);
  const leaseToken = await leaseResponse.json();
  const reimport = await fetchWithTimeout(`${supabaseUrl}/rest/v1/rpc/upsert_garmin_activity_imports`, {
    method: "POST", headers: adminHeaders,
    body: JSON.stringify({ p_user_id: ownerId, p_lock_token: leaseToken, p_rows: [{
      provider_activity_id: "ci-complete-running", activity_type: "running", started_at: new Date(Date.now() - 300000).toISOString(),
      duration_seconds: 1800, elapsed_duration_seconds: 1810, moving_duration_seconds: 1790, distance_meters: 5000,
      average_heart_rate_bpm: 150, maximum_heart_rate_bpm: 175, calories_kcal: 400,
      elevation_gain_meters: 0, average_cadence_steps_per_minute: 160, data_quality: "complete",
      possible_duplicate_activity_id: null, possible_duplicate_activity_ids: [], possible_duplicate_count: 0,
      updated_at: new Date().toISOString(),
    }] }),
  });
  assert.equal(reimport.status, 200, "A stored Garmin activity can be re-imported through its regular lease.");
  const finishLease = await fetchWithTimeout(`${supabaseUrl}/rest/v1/rpc/finish_garmin_sync`, {
    method: "POST", headers: adminHeaders,
    body: JSON.stringify({ p_user_id: ownerId, p_lock_token: leaseToken, p_success: true, p_error_code: null }),
  });
  assert.equal(finishLease.status, 200);
  const restoredRowsResponse = await fetchWithTimeout(`${supabaseUrl}/rest/v1/garmin_activity_imports?select=linked_activity_id,exp_award_status&user_id=eq.${ownerId}&provider_activity_id=eq.ci-complete-running`, { headers: adminHeaders });
  const restoredRows = await restoredRowsResponse.json();
  assert.equal(restoredRows.length, 1);
  assert.equal(restoredRows[0].exp_award_status, "awarded", "The permanent ledger restores the prior award state.");
  assert.ok(restoredRows[0].linked_activity_id, "The original MYLVL activity link is restored.");
  const afterReimport = await fetchWithTimeout(edgeUrl, {
    method: "POST",
    headers: { Origin: appUrl, apikey: anonKey, authorization: `Bearer ${ownerToken}`, "content-type": "application/json" },
    body: JSON.stringify({ action: "award_pending", confirmAward: true, providerActivityIds: ["ci-complete-running"] }),
  });
  assert.equal(afterReimport.status, 200);
  assert.equal((await afterReimport.json()).expAwarded, 0, "Re-import after summary deletion cannot award again.");
  const activityFilter = new URLSearchParams({ select: "id", user_id: `eq.${ownerId}`, source_key: "eq.garmin:ci-complete-running" });
  const activityResponse = await fetchWithTimeout(`${supabaseUrl}/rest/v1/activities?${activityFilter}`, { headers: adminHeaders });
  const activityRows = await activityResponse.json();
  assert.equal(activityRows.length, 1, "Re-import cannot create a duplicate MYLVL activity.");
  const txFilter = new URLSearchParams({ select: "id,exp_amount", activity_id: `eq.${activityRows[0].id}` });
  const txResponse = await fetchWithTimeout(`${supabaseUrl}/rest/v1/experience_transactions?${txFilter}`, { headers: adminHeaders });
  const transactions = await txResponse.json();
  assert.equal(transactions.length, 1, "The provider activity has exactly one EXP transaction.");
  assert.equal(transactions[0].exp_amount, 500, "Only the server-calculated stored activity earns EXP.");
  console.log("Smoke checkpoint: delete/reimport preserved link and permanent award ledger.");

  // Phase 9.4c.4 (P2): the exact RPC call of an older garmin-personal deployment (no award mode) is refused by the
  // new database version without any write; the current Edge Function always sends an explicit mode.
  const ledgerBefore = await (await fetchWithTimeout(`${supabaseUrl}/rest/v1/garmin_activity_award_ledger?select=id&user_id=eq.${ownerId}`, { headers: adminHeaders })).json();
  const oldCaller = await fetchWithTimeout(`${supabaseUrl}/rest/v1/rpc/reserve_garmin_activity_award`, {
    method: "POST", headers: adminHeaders,
    body: JSON.stringify({ p_user_id: ownerId, p_provider_activity_id: "ci-partial-history" }),
  });
  assert.ok(oldCaller.status >= 400, `An RPC call without award mode must be refused (HTTP ${oldCaller.status}).`);
  assert.equal((await oldCaller.json()).code, "22023", "The refusal is the explicit fail-closed award-mode error.");
  for (const mode of [null, "CONFIRMED"]) {
    const invalidMode = await fetchWithTimeout(`${supabaseUrl}/rest/v1/rpc/reserve_garmin_activity_award`, {
      method: "POST", headers: adminHeaders,
      body: JSON.stringify({ p_user_id: ownerId, p_provider_activity_id: "ci-partial-history", p_award_mode: mode }),
    });
    assert.ok(invalidMode.status >= 400, `Award mode ${mode} must be refused.`);
  }
  const ledgerAfter = await (await fetchWithTimeout(`${supabaseUrl}/rest/v1/garmin_activity_award_ledger?select=id&user_id=eq.${ownerId}`, { headers: adminHeaders })).json();
  assert.equal(ledgerAfter.length, ledgerBefore.length, "Refused calls must not write ledger rows.");
  console.log("Smoke checkpoint: old Edge call shape and invalid modes are refused without writes.");

  // Verify owner-scoped RLS exposes the rows after delete/reimport before testing
  // the app's combined MYLVL + Garmin timeline.
  const ownerHeaders = { apikey: anonKey, authorization: `Bearer ${ownerToken}` };
  const importFilter = new URLSearchParams({
    select: "provider_activity_id,linked_activity_id,exp_award_status",
    user_id: `eq.${ownerId}`,
    provider_activity_id: "in.(ci-complete-running,ci-partial-history)",
  });
  const visibleImportsResponse = await fetchWithTimeout(`${supabaseUrl}/rest/v1/garmin_activity_imports?${importFilter}`, {
    headers: ownerHeaders,
  });
  const visibleImportsText = await visibleImportsResponse.text();
  let visibleImports = [];
  try { visibleImports = JSON.parse(visibleImportsText); } catch {}
  assert.equal(visibleImportsResponse.status, 200,
    `Authenticated owner could not read disposable Garmin rows (HTTP ${visibleImportsResponse.status}).`);
  assert.equal(visibleImports.length, 2, "Owner RLS must expose both expected synthetic Garmin imports.");
  const linkedImport = visibleImports.find((row) => row.provider_activity_id === "ci-complete-running");
  assert.ok(linkedImport?.linked_activity_id, "The re-imported Garmin row must retain its activity link under owner RLS.");
  const linkedActivityFilter = new URLSearchParams({
    select: "id,source_key",
    user_id: `eq.${ownerId}`,
    source_key: "eq.garmin:ci-complete-running",
  });
  const linkedActivitiesResponse = await fetchWithTimeout(`${supabaseUrl}/rest/v1/activities?${linkedActivityFilter}`, {
    headers: ownerHeaders,
  });
  const linkedActivitiesText = await linkedActivitiesResponse.text();
  let linkedActivities = [];
  try { linkedActivities = JSON.parse(linkedActivitiesText); } catch {}
  assert.equal(linkedActivitiesResponse.status, 200,
    `Authenticated owner could not read the linked activity (HTTP ${linkedActivitiesResponse.status}).`);
  assert.equal(linkedActivities.length, 1, "Owner RLS must expose the linked MYLVL activity exactly once.");
  assert.equal(linkedActivities[0].id, linkedImport.linked_activity_id,
    "The import link must resolve to the activity returned to the authenticated owner.");
  console.log("Smoke checkpoint: owner can read both synthetic imports and the linked MYLVL activity.");

  const browserSessionPresent = await page.evaluate(() => Object.entries(localStorage).some(([key, value]) => {
    if (!key.includes("auth-token")) return false;
    try { return Boolean(JSON.parse(value)?.access_token); } catch { return false; }
  }));
  assert.ok(browserSessionPresent, "The authenticated browser session must survive until Activities navigation.");
  await page.goto(`${appUrl}/activities`);
  // Phase 8.4a: the list opens on the current week; the Garmin history rows are older, so show the full history.
  await openActivityFilters(page);
  await page.getByLabel(/^(Period|Zeitraum)$/).selectOption("all");
  await page.waitForFunction(() => {
    const alert = document.querySelector('[role="alert"]');
    const loading = document.querySelector('[role="status"]');
    const rows = document.querySelectorAll(".activity-row");
    return Boolean(alert) || (!loading && rows.length > 0);
  }, { timeout: 15000 }).catch(() => {});
  const activitiesPageDiagnostics = await page.evaluate(() => ({
    alert: document.querySelector('[role="alert"]')?.textContent?.trim() ?? null,
    loading: document.querySelector('[role="status"]')?.textContent?.trim() ?? null,
    rowCount: document.querySelectorAll(".activity-row").length,
    originBadges: [...document.querySelectorAll(".activity-origin-badge")].map((badge) => badge.textContent?.trim()).filter(Boolean),
    activityTypes: [...document.querySelectorAll(".activity-row .activity-info > b")].map((row) => row.textContent?.trim()).filter(Boolean),
  }));
  const garminOriginBadge = page.locator(".activity-origin-badge.origin-garmin").filter({ hasText: /^Garmin$/ }).first();
  const badgeVisible = await garminOriginBadge.isVisible().catch(() => false);
  if (!badgeVisible) {
    throw new Error(`Activities diagnostic: ${JSON.stringify({
      page: activitiesPageDiagnostics,
      consoleErrors: activitiesDiagnostics.consoleErrors,
      runtimeErrors: activitiesDiagnostics.runtimeErrors,
      failedSupabaseRequests: activitiesDiagnostics.failedSupabaseRequests,
    })}`);
  }
  await garminOriginBadge.waitFor({ state: "visible" });
  assert.equal((await garminOriginBadge.textContent())?.trim(), "Garmin", "The Garmin source badge must be visibly rendered.");
  await page.getByText("History · no EXP", { exact: true }).waitFor();
  // Phase 8.2: the week totals also show "+500"; the award is checked on the activity row itself.
  await page.locator(".activity-row").getByText(/\+500/).waitFor();
  const browserStorage = await page.evaluate(() => JSON.stringify(Object.values(localStorage)));
  assert.ok(!browserStorage.includes(adminKey), "Service-role key must never reach browser storage.");

  const desktopActionCount = nonStatusActions.length;
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true,
    hasTouch: true, storageState: await desktop.storageState(),
  });
  const mobilePage = await mobile.newPage();
  mobilePage.setDefaultTimeout(15000);
  mobilePage.setDefaultNavigationTimeout(15000);
  mobilePage.on("pageerror", (error) => errors.push(safeDiagnosticMessage(error.message)));
  await mobile.route("**/functions/v1/garmin-personal*", async (route) => {
    let body = {};
    try { body = route.request().postDataJSON() ?? {}; } catch {}
    if (body.action !== "status") nonStatusActions.push(body.action ?? "missing");
    await route.continue({ url: edgeUrl });
  });
  await mobilePage.goto(`${appUrl}/settings`);
  const mobileLanguage = mobilePage.locator("#mylvl-language");
  await mobileLanguage.waitFor({ timeout: 15000 });
  await mobileLanguage.selectOption("de-CH");
  await mobilePage.waitForFunction(() => document.documentElement.lang === "de-CH");
  const germanSettingsLayout = await mobilePage.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth, clippedButtons: [...document.querySelectorAll("button")].filter((button) => button.offsetParent && button.scrollWidth > button.clientWidth + 8).map((button) => (button.innerText || button.getAttribute("aria-label") || "").slice(0, 80)) }));
  assert.ok(germanSettingsLayout.content <= germanSettingsLayout.viewport + 2, `German mobile settings overflow: ${JSON.stringify(germanSettingsLayout)}`);
  assert.deepEqual(germanSettingsLayout.clippedButtons, [], `German mobile buttons must not clip: ${JSON.stringify(germanSettingsLayout)}`);
  const mobileCard = mobilePage.locator(".garmin-card");
  await mobileCard.waitFor({ timeout: 15000 });
  await mobileCard.getByText(/Setup required|Einrichtung erforderlich/i).waitFor();
  if (!(await mobileCard.locator("details.garmin-advanced").evaluate((node) => node.open))) await mobileCard.locator("details.garmin-advanced > summary").click();
  await mobileCard.getByText("Deaktiviert", { exact: true }).first().waitFor();
  await mobileCard.getByText("Nein", { exact: true }).first().waitFor();
  await mobilePage.getByRole("heading", { name: "App installieren", exact: true }).waitFor();
  assert.equal(await mobilePage.getByText(/duration diagnostics|diagnose starten|dauerdiagnose/i).count(), 0);
  await mobilePage.goto(`${appUrl}/activities`);
  await mobilePage.waitForFunction(() => document.documentElement.lang === "de-CH");
  await openActivityFilters(mobilePage);
  await mobilePage.getByLabel("Zeitraum", { exact: true }).selectOption("all");
  await mobilePage.waitForFunction(() => {
    const alert = document.querySelector('[role="alert"]');
    const loading = document.querySelector('[role="status"]');
    const rows = document.querySelectorAll(".activity-row");
    return Boolean(alert) || (!loading && rows.length > 0);
  }, { timeout: 15000 });
  const mobileActivityDiagnostics = await mobilePage.evaluate(() => ({
    alert: document.querySelector('[role="alert"]')?.textContent?.trim() ?? null,
    loading: document.querySelector('[role="status"]')?.textContent?.trim() ?? null,
    rowCount: document.querySelectorAll(".activity-row").length,
    visibleOrigins: [...document.querySelectorAll(".activity-origin-badge")].filter((badge) => badge.getClientRects().length > 0).map((badge) => badge.textContent?.trim()).filter(Boolean),
  }));
  const mobileGarminBadge = mobilePage.locator(".activity-origin-badge.origin-garmin").filter({ hasText: /^Garmin$/ }).first();
  if (!(await mobileGarminBadge.isVisible().catch(() => false))) {
    throw new Error(`Mobile Activities diagnostic: ${JSON.stringify(mobileActivityDiagnostics)}`);
  }
  await mobilePage.getByText("Historie · keine EXP", { exact: true }).waitFor();
  const germanActivityLayout = await mobilePage.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
  assert.ok(germanActivityLayout.content <= germanActivityLayout.viewport + 2, `German mobile activity navigation overflow: ${JSON.stringify(germanActivityLayout)}`);
  await mobilePage.goto(`${appUrl}/progress`);
  // Phase 9.5g: the season card title is a sentence-case heading (no capitals eyebrow).
  const germanSeasonHeading = mobilePage.locator(".progress-season h3");
  await germanSeasonHeading.waitFor({ state: "visible" });
  assert.equal((await germanSeasonHeading.textContent())?.trim(), "Aktuelle Saison");
  await mobilePage.goto(`${appUrl}/import`);
  await mobilePage.getByText("Screenshot hier ablegen", { exact: true }).waitFor();
  assert.match(await mobilePage.locator('input[type="file"]').getAttribute("accept"), /image\/png/);
  const germanImportLayout = await mobilePage.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
  assert.ok(germanImportLayout.content <= germanImportLayout.viewport + 2, `German mobile import overflow: ${JSON.stringify(germanImportLayout)}`);
  await mobilePage.goto(`${appUrl}/peki`);
  await mobilePage.getByText("Ein Plan für deinen Alltag.", { exact: true }).waitFor();
  const germanPekiLayout = await mobilePage.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth, clippedButtons: [...document.querySelectorAll("button")].filter((button) => button.offsetParent && button.scrollWidth > button.clientWidth + 8).map((button) => (button.innerText || button.getAttribute("aria-label") || "").slice(0, 80)) }));
  assert.ok(germanPekiLayout.content <= germanPekiLayout.viewport + 2, `German mobile PEKI overflow: ${JSON.stringify(germanPekiLayout)}`);
  assert.deepEqual(germanPekiLayout.clippedButtons, [], `German PEKI buttons must not clip: ${JSON.stringify(germanPekiLayout)}`);
  await mobilePage.goto(`${appUrl}/settings`);
  await mobileLanguage.selectOption("en");
  await mobilePage.waitForFunction(() => document.documentElement.lang === "en");
  await mobilePage.goto(`${appUrl}/activities`);
  await openActivityFilters(mobilePage);
  await mobilePage.getByLabel(/^(Period|Zeitraum)$/).selectOption("all");
  await mobilePage.getByText("History · no EXP", { exact: true }).waitFor();
  await mobilePage.goto(`${appUrl}/progress`);
  const englishSeasonHeading = mobilePage.locator(".progress-season h3");
  await englishSeasonHeading.waitFor({ state: "visible" });
  assert.equal((await englishSeasonHeading.textContent())?.trim(), "Current season");
  await mobilePage.goto(`${appUrl}/import`);
  await mobilePage.getByText("Drop a screenshot here", { exact: true }).waitFor();
  const englishImportLayout = await mobilePage.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
  assert.ok(englishImportLayout.content <= englishImportLayout.viewport + 2, `English mobile import overflow: ${JSON.stringify(englishImportLayout)}`);
  await mobilePage.goto(`${appUrl}/peki`);
  await mobilePage.getByText("A plan that fits your real life.", { exact: true }).waitFor();
  const englishPekiLayout = await mobilePage.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth, clippedButtons: [...document.querySelectorAll("button")].filter((button) => button.offsetParent && button.scrollWidth > button.clientWidth + 8).map((button) => (button.innerText || button.getAttribute("aria-label") || "").slice(0, 80)) }));
  assert.ok(englishPekiLayout.content <= englishPekiLayout.viewport + 2, `English mobile PEKI overflow: ${JSON.stringify(englishPekiLayout)}`);
  assert.deepEqual(englishPekiLayout.clippedButtons, [], `English PEKI buttons must not clip: ${JSON.stringify(englishPekiLayout)}`);
  await mobilePage.goto(`${appUrl}/activities`);
  await mobilePage.getByRole("button", { name: "Log activity" }).first().click();
  const englishActivityForm = mobilePage.locator("form.activity-modal");
  await englishActivityForm.waitFor({ timeout: 10000 });
  const englishFormLayout = await englishActivityForm.evaluate((form) => ({ width: form.getBoundingClientRect().width, viewport: document.documentElement.clientWidth, overflow: form.scrollWidth > form.clientWidth + 8 }));
  assert.ok(englishFormLayout.width <= englishFormLayout.viewport + 2 && !englishFormLayout.overflow, `English mobile activity form must fit: ${JSON.stringify(englishFormLayout)}`);
  await englishActivityForm.locator("button.icon-button").click();
  await mobilePage.goto(`${appUrl}/settings`);
  await mobileLanguage.selectOption("de-CH");
  await mobilePage.waitForFunction(() => document.documentElement.lang === "de-CH");
  await mobilePage.goto(`${appUrl}/activities`);
  await mobilePage.getByRole("button", { name: "Aktivität erfassen" }).first().click();
  const germanActivityForm = mobilePage.locator("form.activity-modal");
  await germanActivityForm.waitFor({ timeout: 10000 });
  const germanFormLayout = await germanActivityForm.evaluate((form) => ({ width: form.getBoundingClientRect().width, viewport: document.documentElement.clientWidth, overflow: form.scrollWidth > form.clientWidth + 8 }));
  assert.ok(germanFormLayout.width <= germanFormLayout.viewport + 2 && !germanFormLayout.overflow, `German mobile activity form must fit: ${JSON.stringify(germanFormLayout)}`);
  await germanActivityForm.locator("button.icon-button").click();
  await mobilePage.goto(`${appUrl}/settings`);
  await mobileLanguage.selectOption("en");
  await mobilePage.waitForFunction(() => document.documentElement.lang === "en");
  await mobilePage.goto(`${appUrl}/activities`);
  const dimensions = await mobilePage.evaluate(() => {
    const viewport = document.documentElement.clientWidth;
    const offenders = [...document.querySelectorAll("body *")].map((element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        tag: element.tagName.toLowerCase(),
        id: element.id || null,
        className: typeof element.className === "string" ? element.className.slice(0, 120) : null,
        width: Math.round(rect.width),
        right: Math.round(rect.right),
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
        display: style.display,
      };
    }).filter((item) => item.right > viewport + 2 || item.scrollWidth > item.clientWidth + 2)
      .sort((a, b) => b.right - a.right || b.scrollWidth - a.scrollWidth).slice(0, 12);
    return { viewport, content: document.documentElement.scrollWidth, offenders };
  });
  assert.ok(dimensions.content <= dimensions.viewport + 2, `Mobile page overflow: ${JSON.stringify(dimensions)}`);
  assert.equal(nonStatusActions.length, desktopActionCount, "Mobile Settings load must not invoke diagnostics, sync, preview, or awards.");
  assert.deepEqual(errors, [], "No uncaught browser runtime errors are allowed.");

  // Exercise each server-reported EXP mode through authenticated settings with synthetic status only.
  // Every automatic-award confirmation is cancelled; no Garmin sync action is sent.
  const syncModeCases = [
    { name: "history only", status: { expAwardsEnabled: false, automaticExpAwardsEnabled: false, automaticExpAwardsActivationPending: false, automaticExpAwardsActivatedAt: null }, expected: /history only/i, confirm: false },
    { name: "manual historical awards", status: { expAwardsEnabled: true, automaticExpAwardsEnabled: false, automaticExpAwardsActivationPending: false, automaticExpAwardsActivatedAt: null }, expected: /manual historical awards/i, confirm: false },
    { name: "automatic activation pending", status: { expAwardsEnabled: false, automaticExpAwardsEnabled: false, automaticExpAwardsActivationPending: true, automaticExpAwardsActivatedAt: null }, expected: /automatic activation pending/i, confirm: true },
    { name: "automatic awards active", status: { expAwardsEnabled: true, automaticExpAwardsEnabled: true, automaticExpAwardsActivationPending: false, automaticExpAwardsActivatedAt: "2026-12-05T12:00:00Z" }, expected: /automatic awards active/i, confirm: true },
  ];
  for (const modeCase of syncModeCases) {
    const modeContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, storageState: await desktop.storageState() });
    const modePage = await modeContext.newPage();
    modePage.setDefaultTimeout(15000);
    let syncRequests = 0;
    const modeActions = [];
    const modePageErrors = [];
    const confirmationMessages = [];
    modePage.on("pageerror", (error) => modePageErrors.push(safeDiagnosticMessage(error.message)));
    await modePage.addInitScript(() => {
      window.__mylvlConfirmMessages = [];
      window.confirm = (message) => { window.__mylvlConfirmMessages.push(String(message)); return false; };
    });
    await modePage.route("**/functions/v1/garmin-personal*", async (route) => {
      let body = {};
      try { body = route.request().postDataJSON() ?? {}; } catch {}
      if (body.action) modeActions.push(body.action);
      if (body.action === "sync") {
        syncRequests++;
        await route.fulfill({ status: 500, body: "Unexpected sync request in UI-only smoke test." });
        return;
      }
      if (body.action === "status") {
        await route.fulfill({
          status: 200, contentType: "application/json",
          body: JSON.stringify({ configured: true, lastSuccessfulSyncAt: null, lastErrorCode: null, importedActivityCount: 0,
            keyExpiresAt: null, automaticSync: false, ...modeCase.status }),
        });
        return;
      }
      await route.continue({ url: edgeUrl });
    });
    await modePage.goto(`${appUrl}/settings`);
    const modeCard = modePage.locator(".garmin-card");
    await modeCard.getByTestId("garmin-sync-exp-mode").getByText(modeCase.expected).waitFor();
    const modeSyncButton = modeCard.getByRole("button", { name: "Sync Garmin now" });
    assert.equal(await modeSyncButton.isDisabled(), false, `${modeCase.name}: a valid mode must not by itself block manual sync.`);
    if (modeCase.confirm) {
      await modeSyncButton.click();
      await modePage.waitForFunction(() => window.__mylvlConfirmMessages?.length === 1, { timeout: 10000 });
      const confirmationMessages = await modePage.evaluate(() => window.__mylvlConfirmMessages ?? []);
      if (confirmationMessages.length !== 1) {
        const currentMode = await modeCard.getByTestId("garmin-sync-exp-mode").textContent().catch(() => "missing");
        const visibleAlerts = await modeCard.getByRole("alert").allTextContents().catch(() => []);
        throw new Error(`${modeCase.name}: expected exactly one EXP confirmation; mode=${currentMode}; alerts=${JSON.stringify(visibleAlerts)}; actions=${modeActions.join(",")}; pageErrors=${modePageErrors.join(" | ")}`);
      }
      assert.match(confirmationMessages[0], /EXP|activation boundary/i);
    } else {
      assert.deepEqual(await modePage.evaluate(() => window.__mylvlConfirmMessages ?? []), [], `${modeCase.name}: no automatic-award confirmation is needed.`);
    }
    assert.equal(syncRequests, 0, `${modeCase.name}: the UI smoke must not dispatch a Garmin sync.`);
    await modeContext.close();
    console.log(`Smoke checkpoint: ${modeCase.name} status is clear and no Garmin request was sent.`);
  }

  const changedModeContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, storageState: await desktop.storageState() });
  const changedModePage = await changedModeContext.newPage();
  let statusReadCount = 0;
  let switchToAutomaticMode = false;
  let changedModeSyncRequests = 0;
  await changedModePage.addInitScript(() => {
    window.__mylvlConfirmMessages = [];
    window.confirm = (message) => { window.__mylvlConfirmMessages.push(String(message)); return false; };
  });
  await changedModePage.route("**/functions/v1/garmin-personal*", async (route) => {
    let body = {};
    try { body = route.request().postDataJSON() ?? {}; } catch {}
    if (body.action === "sync") {
      changedModeSyncRequests++;
      await route.fulfill({ status: 500, body: "Unexpected sync request in status-refresh smoke test." });
      return;
    }
    if (body.action === "status") {
      statusReadCount++;
      const changedStatus = switchToAutomaticMode
        ? { expAwardsEnabled: false, automaticExpAwardsEnabled: true, automaticExpAwardsActivationPending: false, automaticExpAwardsActivatedAt: "2026-12-05T12:00:00Z" }
        : { expAwardsEnabled: false, automaticExpAwardsEnabled: false, automaticExpAwardsActivationPending: false, automaticExpAwardsActivatedAt: null };
      await route.fulfill({
        status: 200, contentType: "application/json",
        body: JSON.stringify({ configured: true, lastSuccessfulSyncAt: null, lastErrorCode: null, importedActivityCount: 0,
          keyExpiresAt: null, automaticSync: false, ...changedStatus }),
      });
      return;
    }
    await route.continue({ url: edgeUrl });
  });
  await changedModePage.goto(`${appUrl}/settings`);
  const changedModeCard = changedModePage.locator(".garmin-card");
  await changedModeCard.getByTestId("garmin-sync-exp-mode").getByText(/history only/i).waitFor();
  switchToAutomaticMode = true;
  await changedModeCard.getByRole("button", { name: "Sync Garmin now" }).click();
  await changedModePage.waitForFunction(() => window.__mylvlConfirmMessages?.length === 1, { timeout: 10000 });
  assert.equal(statusReadCount >= 2, true, "Sync click must make a fresh authenticated status read before deciding the EXP effect.");
  const changedModeConfirmations = await changedModePage.evaluate(() => window.__mylvlConfirmMessages ?? []);
  assert.equal(changedModeConfirmations.length, 1, "A newly active server flag must trigger the automatic EXP confirmation.");
  assert.match(changedModeConfirmations[0], /EXP is active/i);
  await changedModeCard.getByTestId("garmin-sync-exp-mode").getByText(/automatic awards active/i).waitFor();
  assert.equal(changedModeSyncRequests, 0, "The sync must not be sent after its automatic EXP confirmation is cancelled.");
  await changedModeContext.close();
  console.log("Smoke checkpoint: changed server EXP status was refreshed before confirmation.");

  const invalidContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, storageState: await desktop.storageState() });
  const invalidPage = await invalidContext.newPage();
  await invalidPage.route("**/functions/v1/garmin-personal*", async (route) => {
    let body = {};
    try { body = route.request().postDataJSON() ?? {}; } catch {}
    if (body.action === "status") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ configured: true }) });
      return;
    }
    await route.continue({ url: edgeUrl });
  });
  await invalidPage.goto(`${appUrl}/settings`);
  const invalidCard = invalidPage.locator(".garmin-card");
  await invalidCard.getByRole("alert").filter({ hasText: /server safety status is unavailable/i }).waitFor();
  assert.equal(await invalidCard.getByRole("button", { name: "Sync Garmin now" }).isDisabled(), true, "Missing status fields must block sync.");
  await invalidContext.close();

  const mobileModeContext = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    storageState: await desktop.storageState(),
  });
  const mobileModePage = await mobileModeContext.newPage();
  let mobileModeSyncRequests = 0;
  await mobileModePage.addInitScript(() => {
    window.__mylvlConfirmMessages = [];
    window.confirm = (message) => { window.__mylvlConfirmMessages.push(String(message)); return false; };
  });
  await mobileModePage.route("**/functions/v1/garmin-personal*", async (route) => {
    let body = {};
    try { body = route.request().postDataJSON() ?? {}; } catch {}
    if (body.action === "sync") {
      mobileModeSyncRequests++;
      await route.fulfill({ status: 500, body: "Unexpected sync request in mobile UI-only smoke test." });
      return;
    }
    if (body.action === "status") {
      await route.fulfill({
        status: 200, contentType: "application/json",
        body: JSON.stringify({ configured: true, lastSuccessfulSyncAt: null, lastErrorCode: null, importedActivityCount: 0,
          keyExpiresAt: null, automaticSync: false, expAwardsEnabled: false, automaticExpAwardsEnabled: true,
          automaticExpAwardsActivationPending: false, automaticExpAwardsActivatedAt: "2026-12-05T12:00:00Z" }),
      });
      return;
    }
    await route.continue({ url: edgeUrl });
  });
  await mobileModePage.goto(`${appUrl}/settings`);
  const mobileModeCard = mobileModePage.locator(".garmin-card");
  await mobileModeCard.getByTestId("garmin-sync-exp-mode").getByText(/automatic awards active/i).waitFor();
  const mobileModeButton = mobileModeCard.getByRole("button", { name: "Sync Garmin now" });
  assert.equal(await mobileModeButton.isDisabled(), false, "Mobile sync remains available with automatic EXP active and its warning visible.");
  await mobileModeButton.click();
  await mobileModePage.waitForFunction(() => window.__mylvlConfirmMessages?.length === 1, { timeout: 10000 });
  const mobileModeConfirmations = await mobileModePage.evaluate(() => window.__mylvlConfirmMessages ?? []);
  assert.equal(mobileModeConfirmations.length, 1, "Mobile automatic EXP sync must show a confirmation.");
  assert.equal(mobileModeSyncRequests, 0, "Cancelling the mobile warning must not call sync.");
  const mobileModeWidth = await mobileModePage.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
  assert.ok(mobileModeWidth.content <= mobileModeWidth.viewport + 2, `Mobile EXP mode UI overflow: ${JSON.stringify(mobileModeWidth)}`);
  await mobileModeContext.close();
  console.log("Smoke checkpoint: mobile automatic-award warning and cancellation passed.");
  await mobile.close();
  await desktop.close();
  console.log("Garmin smoke passed using disposable local data: owner/JWT isolation, CORS, read-only preview, confirmed award, duplicate submission, Garmin history/progression separation, and desktop/mobile Activities rendering.");
} finally {
  await browser.close();
}

async function createMagicLink(url, key, email, redirectTo) {
  const response = await fetchWithTimeout(`${url}/auth/v1/admin/generate_link`, {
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
