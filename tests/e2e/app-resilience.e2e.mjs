// Simulated browser tests (Supabase test double, no network) for the app shell and state hooks that
// Phase 7.2b split out of App.tsx: a failing page stays contained (PageErrorBoundary), the signed-out
// demo state persists in localStorage, a failed cloud load keeps the app usable, the cloud refresh
// event reloads the view, an empty profile shows the progress empty states, and a PEKI save against
// a plan changed elsewhere is rejected without overwriting it.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { callsTo, localDay, openActivityFilters, skipReason, startApp, waitFor } from "./support/harness.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const openContexts = [];
async function trackedContext(options) { const context = await app.newContext(options); openContexts.push(context); return context; }
afterEach(async () => {
  await Promise.all(openContexts.splice(0).map((context) => context.close()));
  app.double.config.restErrors = {};
});

test("a crashing page shows a contained notice while navigation and other pages keep working", { skip: skipReason }, async () => {
  const context = await trackedContext();
  // Corrupt local demo data (an activity type that is not text) makes the activity list throw while rendering.
  await context.addInitScript(() => {
    if (sessionStorage.getItem("__e2e_corrupt")) return;
    sessionStorage.setItem("__e2e_corrupt", "1");
    localStorage.setItem("mylvl-v1", JSON.stringify({
      activities: [{ id: "e2e-corrupt", type: 5, date: new Date().toISOString(), duration: 10, xp: 0, source: "manual", notes: "private note e2e" }],
      avatar: { name: "E2E Local", hair: "#b7f56a", skin: "#d89b73", outfit: "#a893ff" },
    }));
  });
  const page = await context.newPage();
  const consoleLines = [];
  page.on("console", (message) => consoleLines.push(message.text()));
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/activities");
  const notice = page.getByRole("alert").filter({ hasText: "This page could not be displayed." });
  await notice.waitFor();
  assert.equal(await notice.getByText("toLowerCase").count(), 0, "the notice shows no technical error details");
  // The shell is still there and another page renders normally.
  await page.locator(".sidebar").getByRole("link", { name: "Settings" }).click();
  await page.waitForURL("**/settings");
  await page.getByText("Supabase ready").waitFor();
  assert.equal(await page.getByText("This page could not be displayed.").count(), 0, "the notice resets after navigation");
  await page.locator(".sidebar").getByRole("link", { name: "Avatar" }).click();
  await page.getByRole("heading", { name: "Character details" }).waitFor();
  assert.deepEqual(pageErrors, [], "no uncaught error reached the window");
  assert.ok(consoleLines.includes("MYLVL: a page could not be displayed."), "a generic line is logged");
  assert.ok(!consoleLines.some((line) => line.includes("toLowerCase") || line.includes("private note e2e")), "no error details or page data are logged");
});

test("signed-out demo changes are stored locally and survive a reload", { skip: skipReason }, async () => {
  const context = await trackedContext();
  const page = await context.newPage();
  await page.goto("/avatar");
  await page.getByLabel("Avatar name").fill("Local Hero");
  await page.getByRole("button", { name: "Save changes" }).click();
  await waitFor(async () => (await page.evaluate(() => localStorage.getItem("mylvl-v1")))?.includes("Local Hero"), { message: "local save" });
  await page.reload();
  assert.equal(await page.getByLabel("Avatar name").inputValue(), "Local Hero");
  assert.equal(callsTo(app.double, "/rest/v1/profiles").filter((call) => call.method !== "GET").length, 0, "nothing is sent to the cloud while signed out");
});

test("a failed cloud load reports the sync error and the app stays usable", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-sync-failure@example.test" });
  app.double.config.restErrors = { activities: true };
  const context = await trackedContext({ user });
  const page = await context.newPage();
  await page.goto("/settings");
  await page.locator(".toast").filter({ hasText: "Cloud sync failed" }).waitFor();
  // Fallback profile from the e-mail prefix; navigation keeps working.
  await page.locator(".sidebar").getByRole("link", { name: "Progress" }).click();
  await page.waitForURL("**/progress");
  assert.equal(await page.getByText("This page could not be displayed.").count(), 0);
});

test("the cloud refresh event reloads activities and an empty profile shows the progress empty states", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-refresh@example.test" });
  const context = await trackedContext({ user });
  const page = await context.newPage();
  await page.goto("/progress");
  await page.getByText("No activities yet. Confirm an activity import or log a real activity to start your statistics.").waitFor();
  await page.locator(".sidebar").getByRole("link", { name: "Activities" }).click();
  await page.getByText("Your next chapter starts here.").waitFor();
  await openActivityFilters(page);
  await page.getByLabel("Period").selectOption("all"); // the new activity is from yesterday; the list opens on this week
  app.double.db.activities.push({ user_id: user.id, id: "e2e-refresh-run", activity_type: "running", activity_date: localDay(-1) + "T07:00:00.000Z",
    duration: 30, duration_minutes: 30, distance_km: 5, source: "manual", source_key: "e2e-refresh-run", validation_status: "user_confirmed", metadata: {} });
  const loadsBefore = callsTo(app.double, "/rest/v1/activities").length;
  await page.evaluate(() => window.dispatchEvent(new Event("mylvl:refresh-cloud-data")));
  await waitFor(() => callsTo(app.double, "/rest/v1/activities").length > loadsBefore, { message: "refresh request" });
  await page.locator(".activity-row").first().waitFor();
  assert.equal(await page.getByText("Your next chapter starts here.").count(), 0);
});

test("a PEKI save against a plan changed elsewhere is rejected and keeps the stored plan", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-peki-conflict@example.test" });
  const seeded = (eventName) => ({ schemaVersion: 1, history: [], plan: generatePekiPlan({ eventName, eventDate: localDay(60), distanceKm: 10, currentWeeklyKm: 20,
    recentLongestKm: 8, experience: "experienced", trainingDays: [1, 2, 3, 4, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-8) }) });
  app.double.setCoachState(user, seeded("E2E Original"));
  const context = await trackedContext({ user });
  const page = await context.newPage();
  await page.goto("/peki?view=plan");
  // Phase 9.5e: the action sits in the details of the compact session row.
  const missedCard = page.locator(".peki-day-workout", { has: page.locator("button", { hasText: "Mark missed" }) }).first();
  await missedCard.locator("summary").click();
  const markMissed = missedCard.getByRole("button", { name: "Mark missed" });
  await markMissed.waitFor();
  // Another device saves a different plan meanwhile.
  const other = seeded("E2E Other Device");
  app.double.setCoachState(user, other);
  const savesBefore = callsTo(app.double, "/rest/v1/rpc/peki_save_coach_state").length;
  await markMissed.click();
  await waitFor(() => callsTo(app.double, "/rest/v1/rpc/peki_save_coach_state").length > savesBefore, { message: "save attempt" });
  // The rejected save shows the generic save error (current behaviour; no server text is shown).
  await page.locator(".peki-alert").filter({ hasText: "Could not save the plan." }).waitFor();
  assert.equal(await page.getByTestId("peki-undo-missed").count(), 0, "no undo is offered for a change that was not saved");
  const stored = app.double.db.peki_coach_state.find((row) => row.user_id === user.id).state;
  assert.deepEqual(stored, other, "the plan saved elsewhere is not overwritten");
});
