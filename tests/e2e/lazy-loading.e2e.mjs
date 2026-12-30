// Simulated browser tests (Supabase test double, no network) for Phase 7.2c code splitting: pages, the
// camera counters and the language catalogs are separate chunks. Covered: deep links into every lazy page,
// only the needed chunks per entry, navigation while a chunk is still loading, language switch (loads only
// the chosen catalog, failure keeps the current language), chunk-load errors and stale chunks after a
// deploy (contained notice, retry, reload), offline use through the service-worker precache, a PWA update
// while lazy pages are open, and an account switch while a lazy page is loading.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, afterEach, before, test } from "node:test";
import { callsTo, DIST, localDay, skipReason, startApp, waitFor } from "./support/harness.mjs";
import { fakeAccessToken, fakeRefreshToken } from "./support/supabaseDouble.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const openContexts = [];
async function trackedContext(options) { const context = await app.newContext(options); openContexts.push(context); return context; }
afterEach(async () => {
  await Promise.all(openContexts.splice(0).map((context) => context.close()));
  Object.assign(app.double.config, { responseDelays: {}, delays: {}, restErrors: {} });
});

/** Every JS asset the page requested, by chunk name (hash removed): "PekiPage", "catalog.en", … */
function trackChunks(page) {
  const chunks = [];
  page.on("request", (request) => {
    const match = /\/assets\/(.+)-[\w-]{8}\.js$/.exec(new URL(request.url()).pathname);
    if (match) chunks.push(match[1]);
  });
  return chunks;
}
// Also matches a retry of the same chunk (importChunk adds ?retry=n).
const chunkUrl = (name) => new RegExp(`/assets/${name.replace(".", "\\.")}-[\\w-]{8}\\.js(\\?retry=\\d+)?$`);
/** Holds a chunk's response until release() (a slow connection for exactly that chunk). */
async function holdChunk(context, name) {
  let release;
  const gate = new Promise((resolveGate) => { release = resolveGate; });
  let requested = false;
  await context.route(chunkUrl(name), async (route) => { requested = true; await gate; await route.continue(); });
  return { release, wasRequested: () => requested };
}
const LAZY_PAGES = [
  ["/activities", "Activities", "ActivitiesPage"], ["/avatar", "Avatar", "AvatarPage"], ["/peki", "CP – Coach Peki", "PekiPage"],
  ["/import", "Import", "ImportPage"], ["/progress", "Progress", "ProgressPage"], ["/settings", "Settings", "SettingsPage"],
  // Phase 8.2: the CP menu, FAQ and the Feed/Ranking concepts are lazy pages too (Feed and Ranking share one chunk).
  ["/menu", "Menu", "MenuPage"], ["/faq", "FAQ & knowledge", "FaqPage"], ["/feed", "Feed", "ConceptPages"], ["/ranking", "Ranking", "ConceptPages"],
];
const PAGE_CHUNKS = [...new Set(LAZY_PAGES.map(([, , chunk]) => chunk))];
/** The CP entry of the desktop sidebar (its name contains "Peki", like the brand link, so match it exactly). */
const CP_LINK = { name: "CP – Coach Peki", exact: true };

test("the overview loads no page, camera or second-language chunk", { skip: skipReason }, async () => {
  const context = await trackedContext({ locale: "en" });
  const page = await context.newPage();
  const chunks = trackChunks(page);
  await page.goto("/");
  await page.getByRole("heading", { level: 1 }).first().waitFor();
  await page.waitForLoadState("networkidle");
  assert.deepEqual(chunks.filter((name) => PAGE_CHUNKS.includes(name) || /Camera|NoseCounter/.test(name)), [], "no page or camera chunk");
  assert.deepEqual(chunks.filter((name) => name.startsWith("catalog.")), ["catalog.en"], "only the active language");
});

test("every lazy page opens directly from a deep link and loads only its own page chunk", { skip: skipReason }, async () => {
  for (const [path, title, chunk] of LAZY_PAGES) {
    const context = await trackedContext({ locale: "en", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    const chunks = trackChunks(page);
    const response = await page.goto(path);
    assert.equal(response.status(), 200, path);
    await page.locator(".content-wrap h1").waitFor();
    assert.equal(new URL(page.url()).pathname, path, "the deep link is kept");
    assert.ok((await page.locator(".topbar .breadcrumb").innerText()).includes(title), path + " breadcrumb");
    assert.deepEqual(chunks.filter((name) => PAGE_CHUNKS.includes(name)), [chunk], path + " loads only " + chunk);
    await context.close();
  }
});

test("a deep link shows the loading state, then the page", { skip: skipReason }, async () => {
  const context = await trackedContext({ locale: "en" });
  const held = await holdChunk(context, "ProgressPage");
  const page = await context.newPage();
  await page.goto("/progress");
  await page.getByTestId("page-loading").waitFor();
  assert.equal(await page.getByTestId("page-loading").getAttribute("role"), "status");
  assert.equal(await page.locator("nav.side-nav").isVisible(), true, "the shell is usable while the page loads");
  held.release();
  await page.getByRole("heading", { level: 1, name: /Progress|Season|Your progress/ }).or(page.locator(".content-wrap h1")).first().waitFor();
  assert.equal(await page.getByTestId("page-loading").count(), 0);
});

test("navigating elsewhere while a page chunk is still loading ends on the last chosen page", { skip: skipReason }, async () => {
  const context = await trackedContext({ locale: "en" });
  const held = await holdChunk(context, "PekiPage");
  const page = await context.newPage();
  await page.goto("/");
  await page.locator(".content-wrap h1").waitFor();
  const side = page.locator("nav.side-nav");
  await side.getByRole("link", CP_LINK).click();
  await waitFor(async () => held.wasRequested(), { message: "PEKI chunk requested" });
  // Navigation is a transition: the overview stays visible (no blank page) while PEKI loads.
  assert.equal(await page.getByTestId("page-loading").count(), 0, "the current page stays visible");
  await side.getByRole("link", { name: "Activities" }).click();
  await page.waitForURL("**/activities");
  await page.getByText("Your next chapter starts here.").or(page.locator(".activity-list")).first().waitFor();
  held.release();
  await page.waitForTimeout(300);
  assert.equal(new URL(page.url()).pathname, "/activities", "the late PEKI chunk does not take over");
  assert.equal(await page.getByTestId("chunk-load-error").count(), 0);
  await side.getByRole("link", CP_LINK).click();
  await page.waitForURL("**/peki");
  await page.getByText("Create your training plan").waitFor();
});

test("German starts with the German catalog only; switching loads English once and survives a reload", { skip: skipReason }, async () => {
  const context = await trackedContext({ locale: "de" });
  const page = await context.newPage();
  const chunks = trackChunks(page);
  await page.goto("/settings");
  await page.getByRole("heading", { name: "App-Sprache" }).waitFor();
  assert.deepEqual(chunks.filter((name) => name.startsWith("catalog.")), ["catalog.de-CH"]);
  await page.locator("#mylvl-language").selectOption("en");
  await page.getByRole("heading", { name: "App language" }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
  assert.deepEqual(chunks.filter((name) => name.startsWith("catalog.")), ["catalog.de-CH", "catalog.en"]);
  // Switching back uses the catalog already in memory.
  await page.locator("#mylvl-language").selectOption("de-CH");
  await page.getByRole("heading", { name: "App-Sprache" }).waitFor();
  assert.deepEqual(chunks.filter((name) => name.startsWith("catalog.")), ["catalog.de-CH", "catalog.en"], "no second download");
  // The shell (outside the settings page) follows every switch, without technical keys.
  assert.ok((await page.locator(".mobile-nav, .side-nav").first().innerText()).includes("Einstellungen"));
  await page.locator("#mylvl-language").selectOption("en");
  await page.getByRole("heading", { name: "App language" }).waitFor();
  chunks.length = 0;
  await page.reload();
  await page.getByRole("heading", { name: "App language" }).waitFor();
  assert.deepEqual(chunks.filter((name) => name.startsWith("catalog.")), ["catalog.en"], "after the reload only English");
});

test("a language that cannot be loaded keeps the current language and can be retried", { skip: skipReason }, async () => {
  const context = await trackedContext({ locale: "de" });
  let block = true;
  await context.route(chunkUrl("catalog.en"), (route) => (block ? route.abort("internetdisconnected") : route.continue()));
  const page = await context.newPage();
  await page.goto("/settings");
  await page.getByRole("heading", { name: "App-Sprache" }).waitFor();
  await page.locator("#mylvl-language").selectOption("en");
  await page.getByRole("alert").filter({ hasText: "Die Sprache konnte nicht geladen werden." }).waitFor();
  assert.equal(await page.locator("#mylvl-language").inputValue(), "de-CH", "the selector shows the language in use");
  assert.equal(await page.evaluate(() => document.documentElement.lang), "de-CH");
  assert.equal(await page.evaluate(() => localStorage.getItem("mylvl.locale")), "de-CH", "nothing half-switched is saved");
  block = false;
  await page.locator("#mylvl-language").selectOption("en");
  await page.getByRole("heading", { name: "App language" }).waitFor();
  assert.equal(await page.getByRole("alert").filter({ hasText: /could not be loaded/ }).count(), 0, "the notice is gone");
});

test("fast repeated language switches: one download, the last choice wins everywhere, nothing half-switched", { skip: skipReason }, async () => {
  // Phase 7.2d (review P3): switches that overlap a catalog download and quick alternations afterwards.
  const context = await trackedContext({ locale: "de" });
  const held = await holdChunk(context, "catalog.en");
  const page = await context.newPage();
  const chunks = trackChunks(page);
  await page.goto("/settings");
  await page.getByRole("heading", { name: "App-Sprache" }).waitFor();
  await page.locator("#mylvl-language").selectOption("en");
  await waitFor(() => held.wasRequested(), "English catalog requested");
  await page.locator("#mylvl-language").selectOption("en"); // impatient second click while it loads
  assert.equal(await page.locator("#mylvl-language").getAttribute("aria-busy"), "true");
  assert.equal(await page.evaluate(() => document.documentElement.lang), "de-CH", "German until English is ready");
  // Leaving the settings page does not cancel the switch (the provider lives above the routes).
  await page.locator(".mobile-nav, .side-nav").first().getByRole("link", { name: "Fortschritt" }).click();
  held.release();
  await waitFor(async () => (await page.evaluate(() => document.documentElement.lang)) === "en", "English applied");
  assert.ok((await page.locator(".mobile-nav, .side-nav").first().innerText()).includes("Progress"));
  assert.deepEqual(chunks.filter((name) => name === "catalog.en"), ["catalog.en"], "one download for both clicks");
  await page.goto("/settings");
  await page.getByRole("heading", { name: "App language" }).waitFor();
  // Both catalogs are in memory now: four quick switches without waiting end on the last one.
  const select = page.locator("#mylvl-language");
  for (const next of ["de-CH", "en", "de-CH", "en", "de-CH"]) await select.selectOption(next);
  await page.getByRole("heading", { name: "App-Sprache" }).waitFor();
  assert.deepEqual(await page.evaluate(() => [document.documentElement.lang, localStorage.getItem("mylvl.locale")]), ["de-CH", "de-CH"]);
  assert.equal(await select.inputValue(), "de-CH");
  assert.notEqual(await select.getAttribute("aria-busy"), "true");
  assert.equal(await page.getByRole("alert").filter({ hasText: /could not be loaded|Die Sprache konnte nicht geladen werden/ }).count(), 0, "no language-load failure notice");
});

test("a page chunk that fails to load shows a contained notice; retry and other pages work", { skip: skipReason }, async () => {
  const context = await trackedContext({ locale: "en" });
  let block = true;
  await context.route(chunkUrl("PekiPage"), (route) => (block ? route.abort("internetdisconnected") : route.continue()));
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/peki");
  const notice = page.getByTestId("chunk-load-error");
  await notice.getByText("This part of CP could not be loaded.").waitFor();
  assert.equal(await notice.getAttribute("role"), "alert");
  // The shell keeps working: another lazy page opens.
  await page.locator("nav.side-nav").getByRole("link", { name: "Activities" }).click();
  await page.waitForURL("**/activities");
  await page.locator(".content-wrap h1").waitFor();
  // Back on PEKI: still failing, then "Try again" downloads it once the connection is back.
  await page.locator("nav.side-nav").getByRole("link", CP_LINK).click();
  await notice.waitFor();
  block = false;
  const retried = page.waitForRequest((request) => /\/assets\/PekiPage-[\w-]{8}\.js\?retry=\d+$/.test(request.url()));
  await notice.getByRole("button", { name: "Try again" }).click();
  // Browsers may remember a failed module URL, so the retry fetches the same file under a fresh URL.
  await retried;
  await page.getByText("Create your training plan").waitFor();
  assert.deepEqual(pageErrors, [], "no uncaught error");
});

test("a stale chunk after a deploy (404) offers a reload that loads the current version", { skip: skipReason }, async () => {
  const context = await trackedContext({ locale: "en" });
  const page = await context.newPage();
  await page.goto("/");
  await page.locator(".content-wrap h1").waitFor();
  // The server no longer has the chunk this (old) tab knows about: a 404, never the HTML page.
  const missing = await page.request.get("/assets/ImportPage-0ld0ld00.js");
  assert.equal(missing.status(), 404);
  assert.doesNotMatch(await missing.text(), /<html/i);
  // The old deploy's chunk stays missing for every request of this tab (a modulepreload of the chunk and its
  // import() both get the 404) until "Reload" fetches the current version.
  let stale = true;
  await context.route(chunkUrl("ImportPage"), (route) => (stale ? route.fulfill({ status: 404, contentType: "text/plain", body: "not found" }) : route.continue()));
  await page.locator("nav.side-nav").getByRole("link", { name: "Import" }).click();
  const notice = page.getByTestId("chunk-load-error");
  await notice.waitFor();
  stale = false;
  await notice.getByRole("button", { name: "Reload CP" }).click();
  await page.waitForLoadState("load");
  await page.locator(".content-wrap h1").waitFor();
  assert.equal(new URL(page.url()).pathname, "/import", "the reload stays on the chosen page");
  assert.equal(await page.getByTestId("chunk-load-error").count(), 0);
});

test("a camera counter is downloaded only when it is opened; a failed download stays inside the dialog", { skip: skipReason }, async () => {
  const context = await trackedContext({ locale: "en" });
  let block = true;
  await context.route(chunkUrl("NoseCounter"), (route) => (block ? route.abort("internetdisconnected") : route.continue()));
  const page = await context.newPage();
  const chunks = trackChunks(page);
  await page.goto("/activities"); // Phase 9.4a: logging lives on the activities page
  await page.locator(".content-wrap h1").waitFor();
  // Opened with the keyboard: since 9.4b the dialog's nose-counter entry would appear right under a mouse
  // pointer left on the full-width button, and hovering it starts the download on purpose.
  await page.getByRole("button", { name: "Log activity" }).first().focus();
  await page.keyboard.press("Enter");
  const entry = page.getByRole("button", { name: "Push-ups · Nose counter (no camera)" });
  await entry.waitFor();
  assert.ok(!chunks.some((name) => /NoseCounter|ExerciseCamera/.test(name)), "not loaded with the dialog");
  await entry.click();
  const notice = page.getByTestId("chunk-load-error");
  await notice.waitFor();
  assert.equal(await page.locator(".content-wrap h1").count(), 1, "the page behind the dialog is untouched");
  block = false;
  await notice.getByRole("button", { name: "Try again" }).click();
  await page.locator(".camera-scrim").getByRole("heading").first().waitFor();
  assert.ok(chunks.includes("NoseCounter"));
  assert.ok(!chunks.includes("ExerciseCamera"), "the camera recogniser stays unloaded");
});

test("offline after the first visit: lazy pages and the other language come from the precache", { skip: skipReason }, async () => {
  const context = await trackedContext({ locale: "en", serviceWorkers: "allow" });
  const page = await context.newPage();
  await page.goto("/");
  await page.locator(".content-wrap h1").waitFor();
  // The worker is registered once the first screen is idle and precaches every chunk.
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 30_000 });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await context.setOffline(true);
  try {
    for (const [path] of LAZY_PAGES) {
      await page.locator(".sidebar").locator(`a[href="${path}"]`).first().click();
      await page.waitForURL("**" + path);
      await page.locator(".content-wrap h1").waitFor();
      assert.equal(await page.getByTestId("chunk-load-error").count(), 0, path + " works offline");
    }
    await page.locator(".sidebar").locator('a[href="/settings"]').first().click();
    await page.waitForURL("**/settings");
    await page.locator("#mylvl-language").selectOption("de-CH");
    await page.getByRole("heading", { name: "App-Sprache" }).waitFor();
    // A cold start offline (new tab) is served entirely by the worker.
    const offlineTab = await context.newPage();
    await offlineTab.goto("/import");
    await offlineTab.locator(".content-wrap h1").waitFor();
    assert.ok((await offlineTab.locator(".side-nav").innerText()).includes("Einstellungen"), "saved language, offline");
  } finally { await context.setOffline(false); }
});

test("an open tab keeps opening lazy pages of its version while a new version waits", { skip: skipReason }, async () => {
  const context = await trackedContext({ locale: "en", serviceWorkers: "allow" });
  const page = await context.newPage();
  await page.goto("/");
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 30_000 });
  await page.reload();
  await page.locator(".content-wrap h1").waitFor();
  // "Deploy": a new worker appears; the old chunks are gone from the server (404 for every page chunk).
  app.overrides.set("/sw.js", readFileSync(join(DIST, "sw.js"), "utf8") + "\n// e2e: next build\n");
  await context.route(/\/assets\/(ActivitiesPage|PekiPage|ImportPage|ProgressPage|SettingsPage|AvatarPage)-/, (route) => route.fulfill({ status: 404, body: "gone" }));
  try {
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.locator(".pwa-update-banner").waitFor({ timeout: 20_000 });
    // Until the user applies the update, the old worker serves this tab's chunks from its precache.
    for (const path of ["/peki", "/import", "/settings"]) {
      await page.locator(".sidebar").locator(`a[href="${path}"]`).first().click();
      await page.waitForURL("**" + path);
      await page.locator(".content-wrap h1").waitFor();
      assert.equal(await page.getByTestId("chunk-load-error").count(), 0, path);
    }
  } finally { app.overrides.delete("/sw.js"); }
});

test("an account switch while a lazy page is still loading shows only the new account", { skip: skipReason }, async () => {
  const a = app.double.addUser({ email: `e2e-lazy-a-${randomUUID()}@example.test`, username: "Alpha Lazy" });
  const b = app.double.addUser({ email: `e2e-lazy-b-${randomUUID()}@example.test`, username: "Bravo Lazy" });
  app.double.db.activities.push({ user_id: a.id, id: `lazy-a-${a.id}`, activity_type: "running", activity_date: localDay(-1) + "T07:00:00.000Z",
    duration: 30, duration_minutes: 30, distance_km: 5, source: "manual", source_key: `lazy-a-${a.id}`, validation_status: "user_confirmed",
    notes: "Alpha lazy private note", metadata: {} });
  const context = await trackedContext({ user: a, locale: "en" });
  const held = await holdChunk(context, "ActivitiesPage");
  const page = await context.newPage();
  await page.goto("/");
  await page.locator(".sidebar").getByText("Alpha Lazy").waitFor();
  await page.locator("nav.side-nav").getByRole("link", { name: "Activities" }).click();
  await waitFor(async () => held.wasRequested(), { message: "activities chunk requested" });
  // Another tab signs in B while the page code is still on its way.
  const sessionId = randomUUID();
  const other = await context.newPage();
  await other.goto(`/settings#access_token=${fakeAccessToken(b, 3600, sessionId)}&refresh_token=${fakeRefreshToken(b, sessionId)}`
    + `&expires_in=3600&expires_at=${Math.floor(Date.now() / 1000) + 3600}&token_type=bearer&type=magiclink`);
  await other.getByText(`Cloud profile for ${b.email}.`).waitFor();
  await other.close();
  await page.locator(".sidebar").getByText("Bravo Lazy").waitFor();
  const aCallsBefore = callsTo(app.double, "/rest/v1/activities").filter((call) => call.userId === a.id).length;
  held.release();
  await page.waitForURL("**/activities");
  await page.getByText("Your next chapter starts here.").waitFor();
  await page.waitForTimeout(500);
  const text = await page.locator("body").innerText();
  assert.ok(!text.includes("Alpha Lazy"), "A's name is gone");
  assert.ok(!text.includes("Alpha lazy private note"), "A's activity is not shown on the late page");
  assert.equal(callsTo(app.double, "/rest/v1/activities").filter((call) => call.userId === a.id).length, aCallsBefore, "no request for A after the switch");
});
