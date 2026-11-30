import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";

const appUrl = process.env.MYLVL_TEST_APP_URL;
const inbucketUrl = process.env.MYLVL_TEST_INBUCKET_URL;
assert.ok(appUrl, "MYLVL_TEST_APP_URL must point to the local Vite server");
assert.ok(inbucketUrl, "MYLVL_TEST_INBUCKET_URL must point to the local Supabase Inbucket");
const runTag = randomUUID().slice(0, 12);
const mailbox = `mylvl-ui-${runTag}`;
const email = `${mailbox}@example.test`;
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

  const magicLink = await waitForMagicLink(inbucketUrl, mailbox);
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

async function waitForMagicLink(baseUrl, mailbox) {
  const inboxUrl = `${baseUrl}/api/v1/mailbox/${encodeURIComponent(mailbox)}`;
  let diagnostic = "mailbox API has not responded";
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const response = await fetch(inboxUrl);
    if (response.ok) {
      const payload = await response.json();
      const messages = Array.isArray(payload) ? payload : payload.messages ?? [];
      diagnostic = `mailbox returned ${messages.length} message(s)`;
      for (const message of messages) {
        const messageId = message.id ?? message.ID;
        if (!messageId) { diagnostic += "; message had no id"; continue; }
        const detailResponse = await fetch(`${inboxUrl}/${encodeURIComponent(messageId)}`);
        if (!detailResponse.ok) { diagnostic += `; message detail HTTP ${detailResponse.status}`; continue; }
        const detail = await detailResponse.json();
        const text = `${detail.text ?? ""}\\n${detail.html ?? ""}`
          .replaceAll("&amp;", "&").replaceAll("&#x3D;", "=").replaceAll("&#61;", "=");
        const hrefs = [...text.matchAll(/href=["']([^"']+)["']/gi)].map((match) => match[1]);
        const candidates = [...hrefs, ...text.replaceAll("\\n", " ").split(" ")];
        for (const candidate of candidates) {
          const markerIndex = candidate.indexOf("/auth/v1/verify");
          if (markerIndex < 0) continue;
          const httpIndex = Math.max(candidate.lastIndexOf("http://", markerIndex), candidate.lastIndexOf("https://", markerIndex));
          if (httpIndex < 0) continue;
          let raw = candidate.slice(httpIndex);
          for (const delimiter of ["\\\"", "'", "<", ">", " ", ")", "]"]) {
            const end = raw.indexOf(delimiter);
            if (end >= 0) raw = raw.slice(0, end);
          }
          try {
            const url = new URL(raw);
            if (url.pathname === "/auth/v1/verify" && ["localhost", "127.0.0.1"].includes(url.hostname)) return url.toString();
          } catch { /* Ignore non-URL text fragments. */ }
        }
        diagnostic = `message found (subject: ${String(detail.subject ?? message.subject ?? "unknown").slice(0, 80)}) but no local auth verification URL was recognized`;
      }
    } else {
      diagnostic = `mailbox API HTTP ${response.status}`;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out waiting for local sign-in email in mailbox ${mailbox}: ${diagnostic}`);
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
