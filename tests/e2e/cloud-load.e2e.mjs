// Simulated browser tests (Supabase test double, no network), Phase 7.2d: the cloud load selects explicit
// columns (no EXP calculation details, only metadata.demo of an activity) and archives ended seasons on the
// first load of a sign-in and again only after a season boundary — not on every refresh after an award.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, before, test } from "node:test";
import { callsTo, skipReason, startApp, waitFor } from "./support/harness.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });
const openContexts = [];
afterEach(async () => { await Promise.all(openContexts.splice(0).map((context) => context.close())); });

const archiveCalls = (user) => callsTo(app.double, "/rest/v1/rpc/archive_my_ended_seasons").filter((call) => call.userId === user.id);
const activityReads = (user) => callsTo(app.double, "/rest/v1/activities").filter((call) => call.userId === user.id && call.method === "GET");
/**
 * Triggers the refresh an EXP award triggers, once the previous load has finished (a refresh that overlaps
 * the first load of a sign-in archives again, which is correct but not what these tests look at).
 */
async function refresh(page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => window.dispatchEvent(new Event("mylvl:refresh-cloud-data")));
}

async function signedIn(email) {
  const user = app.double.addUser({ email });
  const context = await app.newContext({ user });
  openContexts.push(context);
  const page = await context.newPage();
  await page.goto("/");
  await waitFor(() => activityReads(user).length > 0, { message: "first cloud load" });
  await page.waitForLoadState("networkidle");
  return { user, context, page };
}

test("the cloud load reads explicit columns: no EXP calculation details, only the demo flag of activity metadata", { skip: skipReason }, async () => {
  const { user } = await signedIn("e2e-columns@example.test");
  const [activities] = activityReads(user);
  const activitySelect = new URLSearchParams(activities.search).get("select");
  assert.ok(activitySelect && !activitySelect.includes("*"), "no select=*");
  assert.ok(activitySelect.split(",").includes("demo:metadata->demo"), "metadata.demo only");
  assert.ok(!activitySelect.split(",").includes("metadata"));
  await waitFor(() => callsTo(app.double, "/rest/v1/experience_transactions").some((call) => call.userId === user.id), { message: "EXP read" });
  const [transactions] = callsTo(app.double, "/rest/v1/experience_transactions").filter((call) => call.userId === user.id);
  assert.ok(!new URLSearchParams(transactions.search).get("select").split(",").includes("metadata"), "no EXP metadata");
});

test("a demo activity arrives with its demo flag (PEKI excludes demo runs) but without the metadata document", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-demo-flag@example.test" });
  app.double.db.activities.push({ id: randomUUID(), user_id: user.id, activity_type: "running", activity_date: new Date().toISOString(), duration: 30,
    duration_minutes: 30, distance: 5, distance_km: 5, steps: null, calories: null, active_calories: null, repetitions: null, hold_seconds: null,
    notes: null, source: "manual", source_key: null, validation_status: "unverified", metadata: { demo: true, exercise_validation: { frames: 1 } } });
  const context = await app.newContext({ user });
  openContexts.push(context);
  const page = await context.newPage();
  const response = page.waitForResponse((item) => new URL(item.url()).pathname === "/rest/v1/activities");
  await page.goto("/activities");
  const [row] = await (await response).json();
  assert.equal(row.demo, true, "metadata->demo");
  assert.equal("metadata" in row, false, "the metadata document stays on the server");
  assert.equal("user_id" in row, false);
});

test("ended seasons are archived once per sign-in, not again on refreshes after awards", { skip: skipReason }, async () => {
  const { user, page } = await signedIn("e2e-archive-once@example.test");
  assert.equal(archiveCalls(user).length, 1, "first load archives");
  await refresh(page);
  await waitFor(() => activityReads(user).length >= 2, { message: "first refresh" });
  await refresh(page);
  await waitFor(() => activityReads(user).length >= 3, { message: "second refresh" });
  assert.equal(archiveCalls(user).length, 1, "refreshes without a season boundary do not archive again");
  // A reload of the page is a new start and archives again.
  await page.reload();
  await waitFor(() => activityReads(user).length >= 4, { message: "load after reload" });
  assert.equal(archiveCalls(user).length, 2);
});

test("once the current season has ended, the next refresh archives before reading the history", { skip: skipReason }, async () => {
  const startsAt = new Date(Date.now() - 86_400_000).toISOString();
  const endsAt = new Date(Date.now() + 6000).toISOString();
  const season = { id: randomUUID(), season_key: "e2e-ending", name: "E2E ending season", starts_at: startsAt, ends_at: endsAt };
  app.double.db.seasons.push(season);
  try {
    const { user, page } = await signedIn("e2e-archive-boundary@example.test");
    assert.equal(archiveCalls(user).length, 1);
    await refresh(page);
    await waitFor(() => activityReads(user).length >= 2, { message: "refresh before the boundary" });
    assert.ok(Date.now() < Date.parse(endsAt), "precondition: the refresh above ran before the season ended (slow machine otherwise)");
    assert.equal(archiveCalls(user).length, 1, "the season is still running");
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, Date.parse(endsAt) - Date.now()) + 200));
    await refresh(page);
    await waitFor(() => activityReads(user).length >= 3, { message: "refresh after the boundary" });
    assert.equal(archiveCalls(user).length, 2, "the boundary passed: archive again");
    const calls = app.double.requests.filter((call) => call.userId === user.id);
    const archiveIndex = calls.lastIndexOf(archiveCalls(user).at(-1));
    const historyIndex = calls.findLastIndex((call) => call.path === "/rest/v1/season_history");
    assert.ok(archiveIndex < historyIndex, "the history is read after archiving");
  } finally {
    app.double.db.seasons.splice(app.double.db.seasons.indexOf(season), 1);
  }
});

test("another account signing in archives for that account (state is per sign-in)", { skip: skipReason }, async () => {
  const first = await signedIn("e2e-archive-a@example.test");
  assert.equal(archiveCalls(first.user).length, 1);
  const second = app.double.addUser({ email: "e2e-archive-b@example.test" });
  const context = await app.newContext({ user: second });
  openContexts.push(context);
  const page = await context.newPage();
  await page.goto("/");
  await waitFor(() => archiveCalls(second).length === 1, { message: "archive for the second account" });
  assert.ok(archiveCalls(second).every((call) => call.userId === second.id));
});
