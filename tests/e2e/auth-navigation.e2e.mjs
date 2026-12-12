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
  // Every user-owned read is scoped to the signed-in user (RLS is enforced server-side as well).
  const profileRead = () => app.double.requests.findIndex((item) => item.path === "/rest/v1/profiles" && item.search.includes(user.id));
  await waitFor(() => profileRead() >= 0, { message: "profile read of this user" });
  const startIndex = profileRead();
  for (const table of ["activities", "experience_transactions", "user_progress", "garmin_activity_imports"]) {
    await waitFor(() => callsTo(app.double, `/rest/v1/${table}`).some((item) => item.search.includes(user.id)), { message: `${table} read` });
    const reads = app.double.requests.slice(startIndex).filter((item) => item.path === `/rest/v1/${table}`);
    assert.ok(reads.length > 0 && reads.every((item) => new RegExp(`user_id=eq.${user.id}`).test(item.search)), `${table} reads are scoped to the user`);
  }
});

const NAV = [["/", "Home"], ["/avatar", "Avatar"], ["/activities", "Activity"], ["/peki", "PEKI"], ["/import", "Import"], ["/settings", "Profile"]];
const NAV_DE = { "/": "Start", "/avatar": "Avatar", "/activities": "Aktivität", "/peki": "PEKI", "/import": "Import", "/settings": "Profil" };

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
});

// Known defect found in Phase 7.2a (not fixed here: no UI changes in this phase): the i18n
// catalogs have no "Home"/"Profile" entries, so two bottom-nav links render without a label or
// accessible name. Kept as `todo` so it is reported on every run until fixed in Phase 7.2b.
test("every mobile navigation link has a visible, translated label", { skip: skipReason, todo: "i18n keys Home/Profile missing (Phase 7.2b)" }, async () => {
  const context = await app.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  const page = await context.newPage();
  await page.goto("/");
  const nav = page.locator("nav.mobile-nav");
  for (const [path, label] of NAV) assert.equal((await nav.locator(`a[href="${path}"]`).innerText()).trim(), label, `${path} label (en)`);
  await page.evaluate(() => localStorage.setItem("mylvl.locale", "de-CH"));
  await page.reload();
  for (const [path] of NAV) assert.equal((await nav.locator(`a[href="${path}"]`).innerText()).trim(), NAV_DE[path], `${path} label (de-CH)`);
});

test("desktop layout hides the mobile navigation and routes deep links", { skip: skipReason }, async () => {
  const context = await app.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  for (const [path] of NAV) {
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
