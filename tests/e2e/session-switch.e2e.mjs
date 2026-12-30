// Simulated browser tests (Supabase test double, no network): account switches and late answers
// (Phase 7.2b review, P1). Account A starts a request whose answer is held back by the double; meanwhile a
// second tab of the same browser signs out and/or signs in account B (supabase-js tells every tab). When A's
// answer finally arrives, the first tab must still show only the active session's data, and no older request
// may replace newer state. The double computes each answer on arrival (`responseDelays`), so a late answer
// really contains the old data.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, before, test } from "node:test";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { TEST_ONLY_CONTEXT } from "../../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan } from "../../shared/domain/peki/scientific/planner.ts";
import { callsTo, localDay, openActivityFilters, skipReason, startApp, waitFor } from "./support/harness.mjs";
import { fakeAccessToken, fakeRefreshToken } from "./support/supabaseDouble.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const LATE = 2500;
const pause = (ms) => new Promise((resolvePause) => setTimeout(resolvePause, ms));
const openContexts = [];
// Phase 7.2d (review P2): a request rejected because the session changed (SessionChangedError) must be
// handled where it is started; none may surface as an uncaught error or unhandled promise rejection.
const pageErrors = [];
afterEach(async () => {
  await pause(300); // late rejections of the switched-away session
  await Promise.all(openContexts.splice(0).map((context) => context.close()));
  Object.assign(app.double.config, { responseDelays: {}, delays: {}, restErrors: {} });
  assert.deepEqual(pageErrors.splice(0), [], "no uncaught errors or unhandled rejections in the tab");
});

let counter = 0;
/** Two accounts with clearly different, synthetic data. */
function accounts() {
  counter += 1;
  const a = app.double.addUser({ email: `e2e-switch-a${counter}@example.test`, username: "Alpha Runner" });
  const b = app.double.addUser({ email: `e2e-switch-b${counter}@example.test`, username: "Bravo Walker" });
  app.double.db.user_progress.find((row) => row.user_id === a.id).total_exp = 5000;
  app.double.db.activities.push({ user_id: a.id, id: `a-run-${counter}`, activity_type: "running", activity_date: localDay(-1) + "T07:00:00.000Z",
    duration: 30, duration_minutes: 30, distance_km: 5, source: "manual", source_key: `a-run-${counter}`, validation_status: "user_confirmed",
    notes: "Alpha private note", metadata: {} });
  return { a, b };
}
/** Tab 1 of a browser signed in as `user`. */
async function firstTab(user, path = "/settings") {
  const context = await app.newContext({ user });
  openContexts.push(context);
  context.on("page", (opened) => opened.on("pageerror", (error) => pageErrors.push(error.message)));
  const page = await context.newPage();
  await page.goto(path);
  return { context, page };
}
const requestedBy = (path, user) => callsTo(app.double, path).filter((call) => call.userId === user.id);
/** Another tab of the same browser signs in `user` (magic-link callback = a new Supabase session). */
async function signInElsewhere(context, user) {
  const sessionId = randomUUID();
  const other = await context.newPage();
  await other.goto(`/settings#access_token=${fakeAccessToken(user, 3600, sessionId)}&refresh_token=${fakeRefreshToken(user, sessionId)}`
    + `&expires_in=3600&expires_at=${Math.floor(Date.now() / 1000) + 3600}&token_type=bearer&type=magiclink`);
  await other.getByText(`Cloud profile for ${user.email}.`).waitFor();
  await other.close();
}
async function signOutElsewhere(context) {
  const other = await context.newPage();
  await other.goto("/settings");
  await other.getByRole("button", { name: /Sign out/ }).click();
  await other.getByText("You have signed out.").waitFor();
  await other.close();
}
/** The tab shows B's loaded profile and nothing of A, on the shell, the settings and the activity list. */
async function showsOnly(page, b) {
  await page.locator(".sidebar").getByText("Bravo Walker").waitFor();
  await page.locator(".sidebar").getByRole("link", { name: "Settings" }).click();
  await page.getByText(`Cloud profile for ${b.email}.`).waitFor();
  await page.getByText("Cloud sync active").first().waitFor();
  await page.locator(".sidebar").getByRole("link", { name: "Activities" }).click();
  await page.getByText("Your next chapter starts here.").waitFor();
  // The list opens on the current week; the full history must not show A's (older) activity either.
  await openActivityFilters(page);
  await page.getByLabel("Period").selectOption("all");
  await page.getByText("Your next chapter starts here.").waitFor();
  const text = await page.locator("body").innerText();
  assert.ok(!text.includes("Alpha Runner"), "A's name is not shown");
  assert.ok(!text.includes("Alpha private note"), "A's activities are not shown");
}

test("1 · a late profile answer of A after sign-out and B's sign-in is dropped", { skip: skipReason }, async () => {
  const { a, b } = accounts();
  app.double.config.responseDelays = { "/rest/v1/profiles": (userId) => (userId === a.id ? LATE : 0) };
  const { context, page } = await firstTab(a);
  await waitFor(() => requestedBy("/rest/v1/profiles", a).length > 0, { message: "A's profile load started" });
  await signOutElsewhere(context);
  await signInElsewhere(context, b);
  await page.locator(".sidebar").getByText("Bravo Walker").waitFor();
  await pause(LATE + 300); // A's answer has arrived by now
  await showsOnly(page, b);
});

test("2 · an activity saved by A just before B signs in never shows up for B", { skip: skipReason }, async () => {
  const { a, b } = accounts();
  const { context, page } = await firstTab(a, "/activities");
  await openActivityFilters(page);
  await page.getByLabel("Period").selectOption("all"); // A's activity is from yesterday; the list opens on this week
  await page.getByText("Alpha private note").waitFor();
  app.double.config.responseDelays = { "/functions/v1/award-activity": [LATE] };
  await page.getByRole("button", { name: "Log activity" }).first().click();
  await page.getByRole("radio", { name: "Running", exact: true }).check();
  await page.getByLabel("Distance (km)").fill("7");
  await page.getByRole("button", { name: "Save activity" }).click();
  await waitFor(() => requestedBy("/functions/v1/award-activity", a).length === 1, { message: "A's award request sent with A's token" });
  await signInElsewhere(context, b);
  await page.locator(".sidebar").getByText("Bravo Walker").waitFor();
  assert.equal(await page.getByRole("heading", { name: "Log an activity" }).count(), 0, "A's dialog is closed for B");
  await pause(LATE + 500);
  assert.equal(await page.locator(".toast").count(), 0, "no notice about A's activity in B's session");
  assert.equal(requestedBy("/functions/v1/award-activity", b).length, 0, "nothing was sent for B");
  assert.equal(app.double.db.activities.filter((row) => row.user_id === b.id).length, 0, "B's account is unchanged");
  assert.equal(app.double.db.activities.filter((row) => row.user_id === a.id).length, 2, "the activity was stored for A");
  await showsOnly(page, b);
});

function plan(eventName) {
  return { schemaVersion: 1, history: [], plan: generatePekiPlan({ eventName, eventDate: localDay(60), distanceKm: 10, currentWeeklyKm: 20,
    recentLongestKm: 8, experience: "experienced", trainingDays: [1, 2, 3, 4, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-8) }) };
}
const storedPlan = (user) => app.double.db.peki_coach_state.find((row) => row.user_id === user.id)?.state;

/** Phase 9.5e: "Mark missed" sits in the details of the compact session row; open the row, then click. */
async function openMissed(page) {
  const card = page.locator(".peki-day-workout", { has: page.locator("button", { hasText: "Mark missed" }) }).first();
  await card.locator("summary").click();
  await card.getByRole("button", { name: "Mark missed" }).click();
}

test("3 · a PEKI save of A answered after B signed in keeps B's plan on screen and on the server", { skip: skipReason }, async () => {
  const { a, b } = accounts();
  app.double.setCoachState(a, plan("E2E Alpha Plan"));
  const bPlan = plan("E2E Bravo Plan");
  app.double.setCoachState(b, bPlan);
  const { context, page } = await firstTab(a, "/peki?view=plan");
  await page.getByRole("heading", { name: "E2E Alpha Plan" }).waitFor();
  app.double.config.responseDelays = { "/rest/v1/rpc/peki_save_coach_state": [LATE] };
  await openMissed(page);
  await waitFor(() => requestedBy("/rest/v1/rpc/peki_save_coach_state", a).length === 1, { message: "A's save sent with A's token" });
  await signInElsewhere(context, b);
  await page.getByRole("heading", { name: "E2E Bravo Plan" }).waitFor();
  await pause(LATE + 500);
  assert.equal(await page.getByRole("heading", { name: "E2E Alpha Plan" }).count(), 0, "A's plan is not shown");
  assert.equal(await page.getByTestId("peki-undo-missed").count(), 0, "no undo for A's change in B's view");
  assert.equal(await page.locator(".peki-alert").count(), 0, "no error from A's request");
  assert.deepEqual(storedPlan(b), bPlan, "B's stored plan is untouched");
  assert.ok(storedPlan(a).plan.weeks.flatMap((week) => week.workouts).some((item) => item.status === "missed"), "A's change went to A's plan");
  assert.equal(requestedBy("/rest/v1/rpc/peki_save_coach_state", b).length, 0);
});

test("4 · a cloud refresh of A (activities and Garmin history) answered after B signed in is dropped", { skip: skipReason }, async () => {
  const { a, b } = accounts();
  const { context, page } = await firstTab(a);
  await page.locator(".sidebar").getByText("Alpha Runner").waitFor();
  // A's refresh answers late; B's own profile load is slow too, so the tab spends a while "loading B".
  app.double.config.responseDelays = {
    "/rest/v1/garmin_activity_imports": (userId) => (userId === a.id ? LATE : 0),
    "/rest/v1/profiles": (userId) => (userId === b.id ? 1500 : 0),
  };
  const before = requestedBy("/rest/v1/garmin_activity_imports", a).length;
  await page.evaluate(() => window.dispatchEvent(new Event("mylvl:refresh-cloud-data")));
  await waitFor(() => requestedBy("/rest/v1/garmin_activity_imports", a).length > before, { message: "A's refresh started" });
  await signInElsewhere(context, b);
  // While B's profile is still loading, nothing of A may remain on screen (direct switch, no sign-out).
  await page.getByText("Loading cloud data").first().waitFor();
  assert.ok(!(await page.locator("body").innerText()).includes("Alpha Runner"), "A's name is cleared as soon as B signs in");
  await page.locator(".sidebar").getByText("Bravo Walker").waitFor();
  await pause(LATE + 300);
  await showsOnly(page, b);
});

test("5 · signing out while A's requests run leaves only the signed-out view and keeps A out of local storage", { skip: skipReason }, async () => {
  const { a } = accounts();
  app.double.config.responseDelays = { "/rest/v1/profiles": (userId) => (userId === a.id ? LATE : 0), "/rest/v1/activities": (userId) => (userId === a.id ? LATE : 0) };
  const { context, page } = await firstTab(a);
  await waitFor(() => requestedBy("/rest/v1/profiles", a).length > 0 && requestedBy("/rest/v1/activities", a).length > 0, { message: "A's loads started" });
  await signOutElsewhere(context);
  await page.getByTestId("auth-page").waitFor();
  await page.getByRole("heading", { name: "Welcome back" }).waitFor();
  await pause(LATE + 300);
  const text = await page.locator("body").innerText();
  assert.ok(!text.includes("Alpha Runner") && !text.includes("Alpha private note"), "nothing of A is shown after sign-out");
  assert.equal(await page.getByText("Cloud sync active").count(), 0);
  const local = await page.evaluate(() => localStorage.getItem("mylvl-v1") ?? "");
  assert.ok(!local.includes("Alpha"), "A's cloud data is never written to the local demo storage");
});

test("6 · a new session of the same account drops the answer of the old session", { skip: skipReason }, async () => {
  const { a } = accounts();
  const profile = app.double.db.profiles.find((row) => row.id === a.id);
  profile.username = "Old Alpha Name";
  // Phase 1: sign-out and sign-in again (the identity passes through "signed out").
  app.double.config.responseDelays = { "/rest/v1/profiles": [LATE] };
  const { context, page } = await firstTab(a);
  await waitFor(() => requestedBy("/rest/v1/profiles", a).length === 1, { message: "first session's load started" });
  profile.username = "New Alpha Name";
  await signOutElsewhere(context);
  await signInElsewhere(context, a);
  await page.locator(".sidebar").getByText("New Alpha Name").waitFor();
  await pause(LATE + 300);
  assert.equal(await page.getByText("Old Alpha Name").count(), 0, "the old session's answer does not overwrite the new one");
  // Phase 2: a new sign-in of the same account without a sign-out in between (new Supabase session id).
  const loads = requestedBy("/rest/v1/profiles", a).length;
  app.double.config.responseDelays = { "/rest/v1/profiles": [LATE] };
  await page.evaluate(() => window.dispatchEvent(new Event("mylvl:refresh-cloud-data")));
  await waitFor(() => requestedBy("/rest/v1/profiles", a).length === loads + 1, { message: "refresh of the second session started" });
  profile.username = "Newest Alpha Name";
  await signInElsewhere(context, a);
  await page.locator(".sidebar").getByText("Newest Alpha Name").waitFor();
  await pause(LATE + 300);
  assert.equal(await page.getByText("New Alpha Name", { exact: true }).count(), 0, "the refresh of the replaced session is dropped");
  await page.locator(".sidebar").getByText("Newest Alpha Name").waitFor();
});

test("7 · of two loads for the same account, an older answer arriving last does not replace the newer one", { skip: skipReason }, async () => {
  const { a } = accounts();
  const { page } = await firstTab(a, "/activities");
  await openActivityFilters(page);
  await page.getByLabel("Period").selectOption("all"); // A's activity is from yesterday; the list opens on this week
  await page.getByText("Alpha private note").waitFor();
  app.double.config.responseDelays = { "/rest/v1/activities": [LATE, 0] };
  const before = requestedBy("/rest/v1/activities", a).length;
  await page.evaluate(() => window.dispatchEvent(new Event("mylvl:refresh-cloud-data")));
  await waitFor(() => requestedBy("/rest/v1/activities", a).length === before + 1, { message: "first refresh answered (late) on arrival" });
  app.double.db.activities.push({ user_id: a.id, id: `a-new-${counter}`, activity_type: "walking", activity_date: localDay(0) + "T07:00:00.000Z",
    duration: 20, duration_minutes: 20, distance_km: 2, source: "manual", source_key: `a-new-${counter}`, validation_status: "user_confirmed",
    notes: "Alpha newer walk", metadata: {} });
  await page.evaluate(() => window.dispatchEvent(new Event("mylvl:refresh-cloud-data")));
  await page.getByText("Alpha newer walk").waitFor();
  await pause(LATE + 300); // the first, older answer (without the walk) has arrived by now
  assert.equal(await page.getByText("Alpha newer walk").count(), 1, "the newer data stays");
});

test("8 · late errors and finally-callbacks of A change neither B's loading state nor B's PEKI page", { skip: skipReason }, async () => {
  const { a, b } = accounts();
  // Cloud load: A's load fails late, B's load is still running when A's error arrives.
  app.double.config.restErrors = { profiles: a.id };
  app.double.config.responseDelays = { "/rest/v1/profiles": (userId) => (userId === a.id ? LATE : userId === b.id ? LATE * 2 : 0) };
  const { context, page } = await firstTab(a);
  await waitFor(() => requestedBy("/rest/v1/profiles", a).length > 0, { message: "A's load started" });
  const signIn = signInElsewhere(context, b);
  await page.getByText(`Cloud profile for ${b.email}.`).waitFor();
  await pause(LATE + 300); // A's error has arrived, B's load is still running
  assert.equal(await page.locator(".toast").count(), 0, "A's sync error is not shown to B");
  await page.getByText("Loading cloud data").first().waitFor({ timeout: 1000 });
  assert.equal(await page.getByText("Cloud sync failed").count(), 0, "B's loading state is not replaced by A's error");
  await signIn;
  await page.getByText("Cloud sync active").first().waitFor();
  await page.locator(".sidebar").getByText("Bravo Walker").waitFor();

  // PEKI: A's save is rejected late (the plan changed elsewhere); B is signed in by then.
  const c = accounts();
  app.double.config.restErrors = {};
  app.double.config.responseDelays = {};
  app.double.setCoachState(c.a, plan("E2E Alpha Plan"));
  const bPlan = plan("E2E Bravo Plan");
  app.double.setCoachState(c.b, bPlan);
  const second = await firstTab(c.a, "/peki?view=plan");
  await second.page.getByRole("heading", { name: "E2E Alpha Plan" }).waitFor();
  app.double.setCoachState(c.a, plan("E2E Alpha Plan changed elsewhere"));
  app.double.config.responseDelays = { "/rest/v1/rpc/peki_save_coach_state": [LATE] };
  await openMissed(second.page);
  await waitFor(() => requestedBy("/rest/v1/rpc/peki_save_coach_state", c.a).length === 1, { message: "A's save sent" });
  await signInElsewhere(second.context, c.b);
  await second.page.getByRole("heading", { name: "E2E Bravo Plan" }).waitFor();
  await pause(LATE + 500);
  assert.equal(await second.page.locator(".peki-alert").count(), 0, "A's rejected save shows no error on B's page");
  assert.equal(await second.page.locator("button", { hasText: "Mark missed" }).first().isEnabled(), true, "B's page is not left busy");
  assert.deepEqual(storedPlan(c.b), bPlan);
});

test("9 · the answer to the break question belongs to one sign-in: B with the same last running day and a new sign-in of A start careful", { skip: skipReason }, async () => {
  const { a, b } = accounts();
  app.double.db.activities = app.double.db.activities.filter((row) => row.user_id !== a.id);
  const planDay = new Date(Date.now() - 19 * 864e5).toISOString();
  for (const user of [a, b]) {
    const runs = [];
    for (let week = 0; week < 4; week += 1) for (const [offset, minutes, km] of [[1, 45, 7.5], [3, 45, 7.5], [5, 45, 7.5], [6, 80, 13]])
      runs.push({ id: `break-${user.id}-${week}-${offset}`, day: localDay(-19 - offset - week * 7), minutes, km });
    for (const r of runs) app.double.db.activities.push({ user_id: user.id, id: r.id, activity_type: "running", activity_date: r.day + "T07:00:00.000Z", duration: r.minutes, duration_minutes: r.minutes,
      distance_km: r.km, source: "manual", source_key: r.id, validation_status: "user_confirmed", metadata: {} });
    const result = generateScientificPlan({
      profile: { eventName: "E2E Break " + user.username, eventDate: localDay(90), distanceKm: 21.0975, currentWeeklyKm: 0, recentLongestKm: 0, experience: "regular", trainingDays: [1, 3, 5, 6], performanceResults: [] },
      activities: runs.map((r) => ({ id: r.id, type: "running", date: r.day + "T07:00:00.000Z", duration: r.minutes, distance: r.km, source: "manual", validationStatus: "user_confirmed" })),
      now: planDay, context: TEST_ONLY_CONTEXT, planId: "95e00000-0000-4000-8000-00000000000" + (user === a ? 1 : 2) });
    assert.equal(result.status, "planCandidate");
    app.double.setCoachState(user, { schemaVersion: 1, plan: result.plan, history: [] });
    app.double.scientific.setMode("pilot");
    app.double.scientific.setGrant(user.id, true);
    app.double.scientific.optIn(user.id);
  }
  const checks = (user) => callsTo(app.double, "/functions/v1/peki-scientific").filter((call) => call.userId === user.id && call.body?.kind === "revision").map((call) => call.body.breakReason);
  const { context, page } = await firstTab(a, "/peki?view=plan");
  const answer = page.getByTestId("peki-break-reason-select");
  await answer.waitFor();
  assert.equal(await answer.inputValue(), "unspecified");
  await answer.selectOption("everyday");
  // A's plan check is still under way when B signs in: its preview never appears for B.
  app.double.config.responseDelays["/functions/v1/peki-scientific"] = LATE;
  await page.getByTestId("peki-upgrade-open").click();
  await waitFor(() => checks(a).length === 1, "A's plan check is on its way");
  app.double.config.responseDelays = {};
  await signInElsewhere(context, b);
  await waitFor(() => callsTo(app.double, "/rest/v1/peki_coach_state").some((call) => call.userId === b.id), "B's plan is loaded");
  await page.locator(".sidebar").getByText("Bravo Walker").waitFor();
  await answer.waitFor();
  assert.equal(await answer.inputValue(), "unspecified", "A's answer is not used for B");
  await pause(LATE);
  assert.equal(await page.getByTestId("peki-plan-upgrade-preview").count(), 0, "A's preview is gone");
  await page.getByTestId("peki-upgrade-open").click();
  await waitFor(() => checks(b).length === 1, "B's plan check is sent");
  assert.deepEqual([checks(a), checks(b)], [["everyday"], ["unspecified"]]);
  // A signs in again: a new sign-in starts without an answer.
  await signOutElsewhere(context);
  await signInElsewhere(context, a);
  await page.locator(".sidebar").getByText("Alpha Runner").waitFor();
  await answer.waitFor();
  assert.equal(await answer.inputValue(), "unspecified", "a new sign-in of A starts careful");
  await answer.selectOption("illness");
  assert.equal(await answer.inputValue(), "illness");
  app.double.scientific.setMode("off");
});
