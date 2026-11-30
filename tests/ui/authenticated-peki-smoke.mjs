import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";

const appUrl = process.env.MYLVL_TEST_APP_URL;
const supabaseUrl = process.env.MYLVL_TEST_SUPABASE_URL;
const adminKey = process.env.MYLVL_TEST_ADMIN_KEY;
assert.ok(appUrl, "MYLVL_TEST_APP_URL must point to the local Vite server");
assert.ok(supabaseUrl, "MYLVL_TEST_SUPABASE_URL must point to disposable Supabase");
assert.ok(adminKey, "MYLVL_TEST_ADMIN_KEY must be the disposable local service-role key");
const runTag = randomUUID().slice(0, 12);
const mailbox = `mylvl-ui-${runTag}`;
const email = `${mailbox}@example.com`;
const browser = await chromium.launch({ headless: true });
const errors = [];
try {
  const desktop = await browser.newContext({ viewport: { width: 1365, height: 900 } });
  await stubOnlyUnavailableSeasonEndpoints(desktop);
  const page = await desktop.newPage();
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(`${appUrl}/settings`);
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: /Email me a sign-in link/i }).click();
  await page.getByRole("status").filter({ hasText: /Check your email/i }).waitFor();

  const magicLink = await createLocalMagicLink(supabaseUrl, adminKey, email, appUrl);
  await page.goto(magicLink, { waitUntil: "domcontentloaded" });
  await page.goto(`${appUrl}/settings`);
  await page.getByText("Cloud sync active", { exact: true }).waitFor();

  await page.goto(appUrl);
  await page.getByRole("heading", { name: /A little better/i }).waitFor();
  await page.goto(`${appUrl}/progress`);
  await page.getByRole("heading", { name: "Recent EXP transactions" }).waitFor();
  await page.getByText("No EXP transactions yet.", { exact: false }).waitFor();
  await page.goto(`${appUrl}/import`);
  await page.getByRole("heading", { name: "Your effort, imported." }).waitFor();

  await createAndSavePlan(page, "UI test 10K");
  await page.getByRole("heading", { name: "UI test 10K" }).waitFor();
  await page.getByRole("button", { name: "Next week" }).click();
  await page.getByText("Week 2", { exact: false }).waitFor();
  const detail = page.getByText("Workout details", { exact: true });
  if (await detail.count()) await detail.first().click();

  await page.reload();
  await page.getByRole("heading", { name: "UI test 10K" }).waitFor();
  await replacePlan(page, "UI replacement 10K");
  await page.getByRole("heading", { name: "UI replacement 10K" }).waitFor();
  await page.getByText(/1 previous plan version/i).waitFor();
  await page.reload();
  await page.getByRole("heading", { name: "UI replacement 10K" }).waitFor();
  await page.getByText(/1 previous plan version/i).waitFor();

  const storageState = await desktop.storageState();
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    storageState,
  });
  await stubOnlyUnavailableSeasonEndpoints(mobile);
  const mobilePage = await mobile.newPage();
  mobilePage.on("pageerror", (error) => errors.push(error.message));
  await mobilePage.goto(`${appUrl}/peki`);
  await mobilePage.getByRole("heading", { name: "UI replacement 10K" }).waitFor();
  await mobilePage.goto(`${appUrl}/settings`);
  await mobilePage.getByText("Cloud sync active", { exact: true }).waitFor();
  const dimensions = await mobilePage.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  assert.ok(dimensions.content <= dimensions.viewport + 2, `Mobile layout overflows horizontally: ${JSON.stringify(dimensions)}`);
  assert.deepEqual(errors, [], "Browser runtime must not raise uncaught page errors");
  await mobile.close();
  await desktop.close();
  console.log("Authenticated UI smoke passed: email magic-link auth, dashboard/progress/import entry, PEKI create/preview/save/replace, database persistence after reload, week navigation, and mobile layout. All data lived in the disposable Supabase stack.");
} finally {
  await browser.close();
}

async function stubOnlyUnavailableSeasonEndpoints(context) {
  const emptySeasonTables = new Set([
    "seasons", "season_history", "season_reward_catalog",
    "user_cosmetic_rewards", "season_progress",
  ]);
  await context.route("**/rest/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const endpoint = url.pathname.replace(/^\/rest\/v1\//, "");
    if (endpoint === "rpc/archive_my_ended_seasons") {
      await route.fulfill({ status: 200, contentType: "application/json", body: "null" });
      return;
    }
    if (endpoint === "rpc/get_my_progression_stats") {
      await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      return;
    }
    if (emptySeasonTables.has(endpoint)) {
      await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      return;
    }
    await route.continue();
  });
}

async function createLocalMagicLink(supabaseUrl, adminKey, email, redirectTo) {
  const headers = {
    apikey: adminKey,
    authorization: `Bearer ${adminKey}`,
    "content-type": "application/json",
  };
  const userResponse = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email, password: `Local-UI-${randomUUID()}-Only!`, email_confirm: true }),
  });
  if (!userResponse.ok) { const error = await userResponse.json(); throw new Error(`Could not create isolated local Auth user (HTTP ${userResponse.status}: ${error.msg ?? error.message ?? error.code ?? "unknown"})`); }
  const linkResponse = await fetch(`${supabaseUrl}/auth/v1/admin/generate_link`, {
    method: "POST",
    headers,
    body: JSON.stringify({ type: "magiclink", email, options: { redirectTo } }),
  });
  if (!linkResponse.ok) { const error = await linkResponse.json(); throw new Error(`Could not create isolated local sign-in link (HTTP ${linkResponse.status}: ${error.msg ?? error.message ?? error.code ?? "unknown"})`); }
  const payload = await linkResponse.json();
  if (!payload.action_link) throw new Error("Local Auth did not return a magic-link URL");
  const link = new URL(payload.action_link);
  if (!["localhost", "127.0.0.1"].includes(link.hostname)) throw new Error("Refusing an Auth link outside the local test stack");
  return link.toString();
}

async function createAndSavePlan(page, eventName) {
  await page.goto(`${appUrl}/peki`);
  await page.getByRole("heading", { name: "Create your training plan" }).waitFor();
  await page.getByLabel("Event name").fill(eventName);
  const raceDate = new Date(Date.now() + 45 * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel("Race date").fill(raceDate);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Current running per week (km)").fill("20");
  await page.getByLabel("Longest run in last 30 days (km)").fill("10");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Preview my plan" }).click();
  await page.getByRole("heading", { name: new RegExp(eventName) }).waitFor();
  await page.getByRole("button", { name: "Confirm and save plan" }).click();
}

async function replacePlan(page, eventName) {
  await page.getByRole("button", { name: /Edit event \/ preview a replacement/i }).click();
  await page.getByLabel("Event name").fill(eventName);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Preview my plan" }).click();
  await page.getByRole("heading", { name: new RegExp(eventName) }).waitFor();
  await page.getByRole("button", { name: "Confirm and save plan" }).click();
}
