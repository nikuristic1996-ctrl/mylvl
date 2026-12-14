// Simulated browser tests (Supabase test double, no network): sign-in, profile load,
// navigation, mobile layout and the DE/EN language switch.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { AUTH_STORAGE_KEY, callsTo, skipReason, startApp, waitFor } from "./support/harness.mjs";
import { fakeAccessToken } from "./support/supabaseDouble.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

test("magic-link sign-in requests a link, accepts the callback and loads the cloud profile", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-signin@example.test", username: "Signin Tester" });
  const context = await app.newContext();
  const page = await context.newPage();
  await page.goto("/settings");
  await page.getByText("Supabase ready").waitFor();
  await page.getByLabel("Email address").fill(user.email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await page.getByText("Check your email for a secure link").waitFor();
  assert.deepEqual(app.double.config.otpEmails, [user.email], "exactly one sign-in link was requested for the typed address");

  // The emailed link returns with tokens in the URL hash (implicit flow).
  const token = fakeAccessToken(user);
  await page.goto(`/#access_token=${token}&refresh_token=e2e-refresh-${user.id}&expires_in=3600&expires_at=${Math.floor(Date.now() / 1000) + 3600}&token_type=bearer&type=magiclink`);
  await waitFor(() => callsTo(app.double, "/rest/v1/profiles").length > 0, { message: "profile load after callback" });
  assert.equal(new URL(page.url()).hash, "", "tokens are removed from the address bar");
  await page.goto("/settings");
  await page.getByText("Cloud sync active").waitFor();
  await page.getByText(`Cloud profile for ${user.email}.`).waitFor();
  assert.ok(callsTo(app.double, "/auth/v1/user").length >= 1, "the callback token is verified with the auth server");
  const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null"), AUTH_STORAGE_KEY);
  assert.equal(stored?.user?.id, user.id);

  // Profile and progress are read for this user only.
  assert.equal(callsTo(app.double, "/rest/v1/rpc/archive_my_ended_seasons").length >= 1, true);
  const profileRead = callsTo(app.double, "/rest/v1/profiles").at(-1);
  assert.match(profileRead.search, new RegExp(`id=eq.${user.id}`));
  await page.goto("/avatar");
  await page.getByText("Signin Tester").first().waitFor();

  await page.goto("/settings");
  await page.getByRole("button", { name: /Sign out/ }).click();
  await page.getByText("You have signed out.").waitFor();
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), AUTH_STORAGE_KEY), null);
});

test("an existing session restores the profile without a new sign-in", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-restore@example.test", username: "Restore Tester" });
  const before = app.double.config.otpEmails.length;
  const context = await app.newContext({ user });
  const page = await context.newPage();
  await page.goto("/settings");
  await page.getByText("Cloud sync active").waitFor();
  assert.equal(app.double.config.otpEmails.length, before, "no sign-in link is requested");
  // Every user-owned read sent with this user's token is filtered to this user (RLS enforces it server-side too).
  for (const table of ["profiles", "activities", "experience_transactions", "user_progress", "garmin_activity_imports"]) {
    const column = table === "profiles" ? "id" : "user_id";
    await waitFor(() => callsTo(app.double, `/rest/v1/${table}`).some((item) => item.userId === user.id), { message: `${table} read` });
    const reads = callsTo(app.double, `/rest/v1/${table}`).filter((item) => item.userId === user.id);
    assert.ok(reads.every((item) => item.search.includes(`${column}=eq.${user.id}`)), `${table} reads are scoped to the user`);
  }
});

// Phase 8.4c (CP – Coach Peki): Start, Aktivität, CP (centre), Feed, Ranking at the bottom; the menu is the
// hamburger in the header, right of the bell. The earlier pages stay reachable as deep links (OLD_PATHS) and
// from the menu/Aktivität (tests/e2e/cp-redesign.e2e.mjs).
const NAV = [["/", "Home"], ["/activities", "Activity"], ["/peki", "CP"], ["/feed", "Feed"], ["/ranking", "Ranking"]];
const NAV_DE = { "/": "Start", "/activities": "Aktivität", "/peki": "CP", "/feed": "Feed", "/ranking": "Ranking" };
const OLD_PATHS = ["/menu", "/avatar", "/import", "/settings", "/progress"];

test("mobile navigation reaches every main page without horizontal overflow", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-mobile@example.test" });
  const context = await app.newContext({ user, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto("/");
  const nav = page.locator("nav.mobile-nav");
  await nav.waitFor();
  assert.ok(await nav.isVisible(), "the bottom navigation is shown on a phone");
  for (const [path, label] of NAV) {
    await nav.locator(`a[href="${path}"]`).click();
    await page.waitForURL((url) => url.pathname === path);
    await nav.locator(`a[href="${path}"][aria-current="page"]`).waitFor();
    assert.equal(await nav.locator("a.active").count(), 1, `only ${label} is marked active`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 1, `${path} has no horizontal overflow on 390 px (got ${overflow}px)`);
  }
  // The menu lives in the header; while it is open no bottom entry is active.
  await page.locator("header.topbar a.cp-menu-button").click();
  await page.waitForURL((url) => url.pathname === "/menu");
  await page.locator('header.topbar a.cp-menu-button[aria-current="page"]').waitFor();
  assert.equal(await nav.locator("a.active").count(), 0, "no bottom entry is active on the menu");
});

// Regression (found in Phase 7.2a): "Home"/"Profile" were missing from the i18n catalogs, so two
// bottom-nav links rendered without a label or accessible name.
test("every mobile navigation link has a visible, translated label and accessible name", { skip: skipReason }, async () => {
  const context = await app.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const page = await context.newPage();
  await page.goto("/");
  const nav = page.locator("nav.mobile-nav");
  const check = async (labels, locale) => {
    for (const [path, label] of labels) {
      assert.equal((await nav.locator(`a[href="${path}"]`).innerText()).trim(), label, `${path} visible label (${locale})`);
      assert.equal(await nav.getByRole("link", { name: label, exact: true }).getAttribute("href"), path, `${path} accessible name (${locale})`);
    }
  };
  await check(NAV, "en");
  const menu = page.locator("header.topbar").getByRole("link", { name: "Menu", exact: true });
  assert.equal(await menu.getAttribute("href"), "/menu", "header menu button (en)");
  await page.evaluate(() => localStorage.setItem("mylvl.locale", "de-CH"));
  await page.reload();
  await check(NAV.map(([path]) => [path, NAV_DE[path]]), "de-CH");
  assert.equal(await page.locator("header.topbar").getByRole("link", { name: "Menü", exact: true }).getAttribute("href"), "/menu", "header menu button (de-CH)");
});

test("desktop layout hides the mobile navigation and routes deep links", { skip: skipReason }, async () => {
  const context = await app.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  for (const path of [...NAV.map(([item]) => item), ...OLD_PATHS]) {
    const response = await page.goto(path);
    assert.equal(response.status(), 200);
    await page.locator("#root main, #root .topbar").first().waitFor();
  }
  assert.equal(await page.locator("nav.mobile-nav").isVisible(), false);
});

test("language switch changes UI text and document language and survives a reload", { skip: skipReason }, async () => {
  const context = await app.newContext({ locale: "en" });
  const page = await context.newPage();
  await page.goto("/settings");
  await page.getByRole("heading", { name: "App language" }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.lang), "en");
  await page.locator("#mylvl-language").selectOption("de-CH");
  await page.getByRole("heading", { name: "App-Sprache" }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.lang), "de-CH");
  assert.equal(await page.evaluate(() => localStorage.getItem("mylvl.locale")), "de-CH");
  await page.reload();
  await page.getByRole("heading", { name: "App-Sprache" }).waitFor();
  await page.locator("#mylvl-language").selectOption("en");
  await page.getByRole("heading", { name: "App language" }).waitFor();
  await waitFor(async () => (await page.evaluate(() => document.documentElement.lang)) === "en", { message: "lang=en" });
});
