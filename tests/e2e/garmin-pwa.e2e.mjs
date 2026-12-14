// Simulated browser tests (Supabase test double, no network): Garmin status and the
// fail-closed sync lock, and the real service-worker update notice of the production build.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { DIST, callsTo, skipReason, startApp, waitFor } from "./support/harness.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const garminCalls = (action) => callsTo(app.double, "/functions/v1/garmin-personal").filter((call) => !action || call.body?.action === action);

async function settings(email, garminStatus) {
  app.double.config.garminStatus = garminStatus;
  const user = app.double.addUser({ email });
  const context = await app.newContext({ user });
  const page = await context.newPage();
  await page.goto("/settings");
  const card = page.locator("section.garmin-card");
  await card.waitFor();
  return { page, card };
}

test("a valid, fresh Garmin status shows the safety state and only status requests are sent", { skip: skipReason }, async () => {
  const { card } = await settings("e2e-garmin-ok@example.test", "ok");
  await card.getByTestId("garmin-sync-exp-mode").waitFor();
  assert.match(await card.getByTestId("garmin-sync-exp-mode").innerText(), /history only/i);
  assert.equal(await card.getByText("Setup required").count(), 1, "an unconfigured server key is reported");
  assert.equal(await card.getByRole("button", { name: "Sync Garmin now" }).isDisabled(), true, "sync stays locked without a configured key");
  assert.deepEqual([...new Set(garminCalls().map((call) => call.body.action))], ["status"], "opening settings never syncs or awards");
});

test("an unavailable Garmin status locks sync (fail-closed)", { skip: skipReason }, async () => {
  const { card } = await settings("e2e-garmin-error@example.test", "error");
  await card.getByText("Garmin status is not available yet.", { exact: false }).waitFor();
  await card.getByText("Sync blocked: server safety status is unavailable").waitFor();
  assert.equal(await card.getByRole("button", { name: "Sync Garmin now" }).isDisabled(), true);
  assert.equal(await card.locator(".garmin-exp-safety.is-blocked").count(), 1);
});

test("an incomplete Garmin safety status locks sync (fail-closed)", { skip: skipReason }, async () => {
  const { card } = await settings("e2e-garmin-invalid@example.test", "invalid");
  await card.getByText("Garmin safety status is incomplete or invalid. Sync is blocked.").waitFor();
  assert.equal(await card.getByRole("button", { name: "Sync Garmin now" }).isDisabled(), true);
});

test("a fresh status becomes stale after 60 seconds and locks sync again", { skip: skipReason }, async () => {
  app.double.config.garminStatus = "ok";
  const user = app.double.addUser({ email: "e2e-garmin-stale@example.test" });
  const context = await app.newContext({ user });
  const page = await context.newPage();
  await page.clock.install();
  await page.goto("/settings");
  const card = page.locator("section.garmin-card");
  await card.getByTestId("garmin-sync-exp-mode").waitFor();
  await page.clock.runFor(75_000);
  await card.getByText("Sync blocked: server safety status is stale; refresh it").waitFor();
  await card.getByRole("button", { name: "Refresh status" }).click();
  await card.getByTestId("garmin-sync-exp-mode").waitFor();
});

test("a new service worker shows the update notice and applies it on request", { skip: skipReason }, async () => {
  const context = await app.newContext({ serviceWorkers: "allow" });
  const page = await context.newPage();
  await page.goto("/");
  // First visit: the worker installs, activates and claims the page (clientsClaim).
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 20_000 });
  // A returning visit: the page is now controlled by the installed worker.
  await page.goto("/settings");
  assert.equal(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), true, "served by the installed worker");
  assert.equal(await page.locator(".pwa-update-banner").count(), 0, "no notice for the current version");

  // Publish a "new build": the same worker script with a changed byte.
  app.overrides.set("/sw.js", readFileSync(join(DIST, "sw.js"), "utf8") + "\n// e2e: next build\n");
  try {
    await page.evaluate(() => window.dispatchEvent(new Event("focus"))); // the app checks for updates on focus
    const banner = page.locator(".pwa-update-banner");
    await banner.waitFor({ timeout: 20_000 });
    await banner.getByText("A new version of CP – Coach Peki is available.").waitFor();
    const reloaded = page.waitForEvent("framenavigated", { timeout: 20_000 });
    await banner.getByRole("button", { name: "Update", exact: true }).click();
    await reloaded;
    await page.waitForLoadState("load");
    await waitFor(async () => (await page.locator(".pwa-update-banner").count()) === 0, { message: "notice gone after the update" });
    const waiting = await page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting));
    assert.equal(waiting, false, "the new worker took over");
  } finally { app.overrides.delete("/sw.js"); }
});
