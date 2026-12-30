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
  const context = await app.newContext({ user: null });
  const page = await context.newPage();
  await page.goto("/settings");
  await page.waitForURL("**/auth");
  await page.getByTestId("auth-page").waitFor();
  await page.getByLabel("Email address").fill(user.email);
  await page.getByRole("button", { name: "Email me a secure sign-in link" }).click();
  await page.getByText("If the address matches an account").waitFor();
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

test("signed-out visitors cannot see local demo or another profile and deep links go to sign-in", { skip: skipReason }, async () => {
  const context = await app.newContext({ user: null });
  await context.addInitScript(() => localStorage.setItem("mylvl-v1", JSON.stringify({ avatar: { name: "Alex" }, activities: [{ notes: "private-old-cache" }] })));
  const page = await context.newPage();
  await page.goto("/activities");
  await page.waitForURL("**/auth");
  await page.getByRole("heading", { name: "Welcome back" }).waitFor();
  const body = await page.locator("body").innerText();
  assert.ok(!body.includes("Alex") && !body.includes("private-old-cache"), "local demo cache is never rendered for a signed-out visitor");
  assert.equal(callsTo(app.double, "/rest/v1/profiles").some((item) => item.userId === null), false, "no anonymous profile request is made");
  const anonymousApi = await page.evaluate(async () => {
    const response = await fetch("/rest/v1/profiles?select=id", { headers: { apikey: "e2e-dummy-publishable-key" } });
    return response.status;
  });
  assert.equal(anonymousApi, 401, "direct unauthenticated PostgREST reads are rejected by the test backend");
});

test("password registration waits for email verification, creates an isolated profile, and allows login", { skip: skipReason }, async () => {
  const context = await app.newContext({ user: null });
  const page = await context.newPage();
  await page.goto("/auth?mode=signup");
  await page.getByLabel("Email address").fill("new-account@example.test");
  await page.getByLabel("Password", { exact: true }).fill("secure-test-password");
  await page.getByLabel("Confirm password").fill("secure-test-password");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByText("Check your inbox to verify your email").waitFor();
  assert.deepEqual(app.double.config.signupEmails, ["new-account@example.test"]);
  const created = [...app.double.users.values()].find((item) => item.email === "new-account@example.test");
  assert.ok(created, "the synthetic signup created a new auth user");
  assert.equal(app.double.db.profiles.filter((row) => row.id === created.id).length, 1, "one trigger-created profile exists for the new user");
  assert.equal(app.double.db.user_progress.find((row) => row.user_id === created.id)?.total_exp, 0, "new account starts with zero EXP");
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), AUTH_STORAGE_KEY), null, "no session exists before email confirmation");

  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByLabel("Email address").fill("new-account@example.test");
  await page.getByLabel("Password", { exact: true }).fill("secure-test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("alert").getByText("Confirm your email using the link we sent before signing in.").waitFor();
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), AUTH_STORAGE_KEY), null, "unconfirmed credentials do not create a session");

  // Simulate the existing Supabase confirmation link returning its session in the URL; no real email or test password
  // is used. The app must remove the tokens from the URL and open the same profile created at signup.
  created.emailConfirmed = true;
  const token = fakeAccessToken(created);
  await page.goto(`/#access_token=${token}&refresh_token=e2e-refresh-${created.id}&expires_in=3600&expires_at=${Math.floor(Date.now() / 1000) + 3600}&token_type=bearer&type=signup`);
  await page.waitForFunction((key) => Boolean(localStorage.getItem(key)), AUTH_STORAGE_KEY);
  await page.locator(".sidebar").getByText("E2E Athlete").waitFor();
  assert.doesNotMatch(page.url(), /access_token=|refresh_token=/, "confirmation tokens are removed from the address bar");
  assert.equal(app.double.db.profiles.filter((row) => row.id === created.id).length, 1, "confirming the email does not create a duplicate profile");
  const profileRead = callsTo(app.double, "/rest/v1/profiles").at(-1);
  assert.match(profileRead.search, new RegExp(`id=eq.${created.id}`), "profile query is scoped to the authenticated signup identity");

  await page.goto("/settings");
  await page.getByRole("button", { name: /Sign out/ }).click();
  await page.getByTestId("auth-page").waitFor();
  await page.getByLabel("Email address").fill("new-account@example.test");
  await page.getByLabel("Password", { exact: true }).fill("wrong-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("alert").getByText("Email or password is incorrect.").waitFor();
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), AUTH_STORAGE_KEY), null, "wrong password creates no session");
  await page.getByLabel("Password", { exact: true }).fill("secure-test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.locator(".sidebar").getByText("E2E Athlete").waitFor();
});

test("password confirmation, account-safe reset request, visibility toggle, and Google start use Supabase Auth", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-password@example.test" });
  const signupRequestsBefore = app.double.config.signupEmails.length;
  const context = await app.newContext({ user: null });
  const page = await context.newPage();
  await page.goto("/auth?mode=signup");
  await page.getByLabel("Email address").fill(user.email);
  const passwordInput = page.locator('input[autocomplete="new-password"]').first();
  await passwordInput.fill("one-password-123");
  await page.getByRole("button", { name: "Show password" }).click();
  assert.equal(await passwordInput.getAttribute("type"), "text", "password visibility can be toggled on");
  await page.getByRole("button", { name: "Hide password" }).click();
  assert.equal(await passwordInput.getAttribute("type"), "password", "password visibility can be toggled off");
  await page.getByLabel("Confirm password").fill("different-password");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByRole("alert").getByText("Passwords do not match.").waitFor();
  assert.equal(app.double.config.signupEmails.length, signupRequestsBefore, "invalid confirmation sends no signup request");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  await waitFor(() => app.double.config.oauthRequests.length === 1, { message: "Google authorize request" });
  assert.deepEqual(app.double.config.oauthRequests[0], { provider: "google", redirectTo: app.origin }, "the existing site-origin callback is reused");
});

test("password reset request does not reveal account existence and a recovery session can update the password", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-recovery@example.test" });
  const context = await app.newContext({ user: null });
  const page = await context.newPage();
  await page.goto("/auth");
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await page.getByLabel("Email address").fill("unknown@example.test");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await page.getByText("If an account matches that address").waitFor();
  assert.deepEqual(app.double.config.recoveryEmails, ["unknown@example.test"]);
  assert.deepEqual(app.double.config.recoveryRedirects, [app.origin], "password reset reuses the existing site-origin allowlist");

  const token = fakeAccessToken(user);
  await page.goto(`/#access_token=${token}&refresh_token=e2e-refresh-${user.id}&expires_in=3600&expires_at=${Math.floor(Date.now() / 1000) + 3600}&token_type=bearer&type=recovery`);
  await page.waitForURL("**/auth?mode=recovery", { timeout: 10_000 });
  const newPassword = page.locator('input[autocomplete="new-password"]').first();
  await newPassword.waitFor();
  await newPassword.fill("replacement-password-123");
  await page.getByRole("button", { name: "Update password" }).click();
  await page.getByText("Your password has been updated").waitFor();
  assert.equal(app.double.requests.some((item) => item.path === "/auth/v1/user" && item.method === "PUT" && item.userId === user.id), true, "password update is sent to authenticated Supabase Auth");
  assert.equal(app.double.users.get(user.id).email, user.email, "recovery keeps the existing auth identity and profile id");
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
