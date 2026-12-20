// Simulated browser tests (Supabase test double, no network): every authenticated request stays bound to the
// sign-in it was started for (Phase 7.2b, second review). Covered: PEKI review/evaluate, automatic adjustment,
// undo, simulation and race-forecast history; Garmin status, imports, preview, award and sync; logout and a new
// sign-in of the same user; token refresh; late answers, errors and `finally` blocks; requests already sent.
//
// Two ways to switch accounts are used:
// - "switch": a second tab signs in B; supabase-js tells the first tab, which then shows B.
// - "held switch": the first tab holds back that notice for a moment. Its supabase-js already reads B's session
//   from storage while the app still shows A (in a real browser this window is short, here it is stretched to
//   make it deterministic). A request that A prepared in this window must not be sent with B's token: it is
//   either not sent at all or sent with A's own token. The double records the identity (user and session id)
//   of the Authorization header of every request, and every write it simulates.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, before, test } from "node:test";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { AUTH_STORAGE_KEY, callsTo, localDay, skipReason, startApp, waitFor } from "./support/harness.mjs";
import { fakeAccessToken, fakeRefreshToken } from "./support/supabaseDouble.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const LATE = 2500;
const pause = (ms) => new Promise((resolvePause) => setTimeout(resolvePause, ms));
const openContexts = [];
// Phase 7.2d (review P2): requests rejected because the session changed must be handled where they start;
// none may surface as an uncaught error or unhandled promise rejection in any tab.
const pageErrors = [];
afterEach(async () => {
  await pause(300); // late rejections of the switched-away session
  await Promise.all(openContexts.splice(0).map((context) => context.close()));
  Object.assign(app.double.config, { responseDelays: {}, delays: {}, restErrors: {}, functionErrors: {}, garminConfigured: false,
    pekiServerEnabled: false, pekiEvaluateState: null, pekiRevertResult: "reverted" });
  assert.deepEqual(pageErrors.splice(0), [], "no uncaught errors or unhandled rejections in the tab");
});

let counter = 0;
function accounts() {
  counter += 1;
  const a = app.double.addUser({ email: `e2e-secure-a${counter}@example.test`, username: "Alpha Runner" });
  const b = app.double.addUser({ email: `e2e-secure-b${counter}@example.test`, username: "Bravo Walker" });
  return { a, b };
}

/**
 * Tab 1 of a browser signed in as `user`. The tab can hold back supabase-js's cross-tab auth notices
 * (`hold`/`release`), so a sign-in elsewhere is already in storage while this tab still shows `user`.
 */
async function firstTab(user, path) {
  const context = await app.newContext({ user });
  openContexts.push(context);
  context.on("page", (opened) => opened.on("pageerror", (error) => pageErrors.push(error.message)));
  const page = await context.newPage();
  page.on("dialog", (dialog) => void dialog.accept());
  await page.addInitScript(() => {
    const Native = window.BroadcastChannel;
    const held = [];
    let holding = false;
    window.__e2eAuthNotices = {
      hold() { holding = true; },
      release() { holding = false; for (const deliver of held.splice(0)) deliver(); },
    };
    window.BroadcastChannel = class extends Native {
      addEventListener(type, listener, options) {
        if (type !== "message") return super.addEventListener(type, listener, options);
        return super.addEventListener(type, (event) => {
          if (holding) held.push(() => listener.call(this, event)); else listener.call(this, event);
        }, options);
      }
    };
  });
  await page.goto(path);
  return { context, page };
}
const hold = (page) => page.evaluate(() => window.__e2eAuthNotices.hold());
const release = (page) => page.evaluate(() => window.__e2eAuthNotices.release());

/** Another tab of the same browser signs in `user` with a new Supabase session; returns that session id. */
async function signInElsewhere(context, user) {
  const sessionId = randomUUID();
  const other = await context.newPage();
  await other.goto(`/settings#access_token=${fakeAccessToken(user, 3600, sessionId)}&refresh_token=${fakeRefreshToken(user, sessionId)}`
    + `&expires_in=3600&expires_at=${Math.floor(Date.now() / 1000) + 3600}&token_type=bearer&type=magiclink`);
  await other.getByText(`Cloud profile for ${user.email}.`).waitFor();
  await other.close();
  return sessionId;
}
async function signOutElsewhere(context) {
  const other = await context.newPage();
  await other.goto("/settings");
  await other.getByRole("button", { name: /Sign out/ }).click();
  await other.getByText("You have signed out.").waitFor();
  await other.close();
}

/** Requests to `path` (optionally one Edge Function action) sent with `user`'s token. */
const sentAs = (path, user, action) => callsTo(app.double, path)
  .filter((call) => call.userId === user.id && (!action || call.body?.action === action));
const pekiCalls = (user, action) => sentAs("/functions/v1/peki-adaptive", user, action);
const garminCalls = (user, action) => sentAs("/functions/v1/garmin-personal", user, action);
const garminWritesOf = (user, action) => app.double.garminWrites.filter((write) => write.userId === user.id && (!action || write.action === action));

function plan(eventName, { automatic = false, benchmark = false } = {}) {
  const state = { schemaVersion: 1, history: [], plan: generatePekiPlan({ eventName, eventDate: localDay(60), distanceKm: 10, currentWeeklyKm: 20,
    recentLongestKm: 8, experience: "experienced", trainingDays: [1, 2, 3, 4, 5, 6], footballDays: [], otherSportDays: [], today: localDay(-8),
    performanceResults: benchmark ? [{ distanceKm: 5, timeMinutes: 25, date: localDay(-20), kind: "race_best", source: "self_reported" }] : [] }) };
  if (automatic) state.plan.profile = { ...state.plan.profile, automaticAdaptationEnabled: true };
  return state;
}
const storedPlan = (user) => app.double.db.peki_coach_state.find((row) => row.user_id === user.id)?.state;
function adjusted(state, title) {
  const next = structuredClone(state);
  const future = next.plan.weeks.flatMap((week) => week.workouts).find((item) => item.kind !== "race" && item.status === "planned" && item.date > localDay());
  future.title = title;
  next.plan.adjustments = [...next.plan.adjustments, { id: "adj-" + title, createdAt: new Date().toISOString(), reason: "e2e", change: title }];
  return next;
}
function adaptationEvent(user, id) {
  app.double.db.peki_adaptation_events.push({ id, user_id: user.id, action: "reduce_effort", reason_key: "Reduce next hard session",
    applied_at: new Date().toISOString(), before_snapshot: { distanceKm: 8 }, after_snapshot: { distanceKm: 6 }, data_basis_keys: [],
    heuristic_keys: [], evidence_claim_ids: [], reverted_at: null });
}
function garminImport(user, activityType) {
  app.double.db.garmin_activity_imports.push({ user_id: user.id, provider_activity_id: `${activityType}-${randomUUID()}`, activity_type: activityType,
    started_at: localDay(-2) + "T07:00:00.000Z", duration_seconds: 1800, elapsed_duration_seconds: 1800, moving_duration_seconds: 1750,
    distance_meters: 5000, average_heart_rate_bpm: null, maximum_heart_rate_bpm: null, calories_kcal: null, average_cadence_steps_per_minute: null,
    data_quality: "complete", possible_duplicate_activity_id: null, possible_duplicate_activity_ids: [], possible_duplicate_count: 0,
    linked_activity_id: null, exp_award_status: null, exp_award_reason: null });
}
/** Delay only `user`'s requests, optionally only from their `fromCall`-th call on. */
function lateFor(user, ms = LATE, fromCall = 1) {
  let calls = 0;
  return (userId) => (userId === user.id && ++calls >= fromCall ? ms : 0);
}
/** The Garmin card once `user`'s status has loaded. */
async function garminCardOf(page, user) {
  const card = page.locator(".garmin-card");
  await card.waitFor();
  await waitFor(() => garminCalls(user, "status").length > 0, { message: "Garmin status requested" });
  await card.locator("button.garmin-status-refresh:enabled").waitFor();
  await openGarminDetails(card);
  return card;
}

// Phase 9.5g: imported rows live in the collapsible «Details & management» section; open it so they are visible.
async function openGarminDetails(card) {
  const details = card.locator("details.garmin-advanced");
  if (!(await details.evaluate((node) => node.open))) await details.locator("summary").click();
}

// 1 · PEKI review prepared for A, B signs in (negative test: on the previous head this evaluate call went out
//     with B's token and the double applied A's adjustment to B's plan).
test("1 · a PEKI evaluate call prepared for A is never sent with B's token", { skip: skipReason }, async () => {
  const { a, b } = accounts();
  const aPlan = plan("E2E Alpha Plan", { automatic: true });
  const bPlan = plan("E2E Bravo Plan");
  app.double.setCoachState(a, aPlan);
  app.double.setCoachState(b, bPlan);
  Object.assign(app.double.config, { pekiServerEnabled: true, pekiEvaluateState: adjusted(aPlan, "E2E adjusted for Alpha"),
    responseDelays: { "/functions/v1/peki-adaptive:status": lateFor(a) } });
  const { context, page } = await firstTab(a, "/peki");
  await page.getByRole("heading", { name: "E2E Alpha Plan" }).waitFor();
  await waitFor(() => pekiCalls(a, "status").length > 0, { message: "A's status check sent" });
  await hold(page);
  await signInElsewhere(context, b);
  await pause(LATE + 700); // A's status answer arrives: the review would now send evaluate
  assert.equal(pekiCalls(b, "evaluate").length, 0, "no evaluate call with B's token");
  assert.equal(pekiCalls(a, "evaluate").length, 0, "A's review was abandoned before sending (A is no longer signed in)");
  assert.deepEqual(storedPlan(b), bPlan, "B's plan is unchanged on the server");
  assert.deepEqual(storedPlan(a), aPlan, "A's plan is unchanged on the server");
  await release(page);
  await page.getByRole("heading", { name: "E2E Bravo Plan" }).waitFor();
  assert.equal(await page.getByText("E2E adjusted for Alpha").count(), 0);
  assert.equal(pekiCalls(b, "evaluate").length, 0, "B's own plan has automation off: B's review sends no evaluate either");
});

// 2 · Both automation switches stay on: an adjustment A's review already sent is applied to A only.
test("2 · an automatic adjustment for A answered after B signed in changes only A's plan and nothing on B's screen", { skip: skipReason }, async () => {
  const { a, b } = accounts();
  const aPlan = plan("E2E Alpha Plan", { automatic: true });
  const bPlan = plan("E2E Bravo Plan");
  app.double.setCoachState(a, aPlan);
  app.double.setCoachState(b, bPlan);
  const aAdjusted = adjusted(aPlan, "E2E adjusted for Alpha");
  Object.assign(app.double.config, { pekiServerEnabled: true, pekiEvaluateState: aAdjusted,
    responseDelays: { "/functions/v1/peki-adaptive:evaluate": lateFor(a) } });
  const { context, page } = await firstTab(a, "/peki");
  await page.getByRole("heading", { name: "E2E Alpha Plan" }).waitFor();
  await waitFor(() => pekiCalls(a, "evaluate").length === 1, { message: "A's evaluate sent with A's token" });
  await signInElsewhere(context, b);
  await page.getByRole("heading", { name: "E2E Bravo Plan" }).waitFor();
  await pause(LATE + 700);
  assert.deepEqual(storedPlan(a), aAdjusted, "the server applied the adjustment to A");
  assert.deepEqual(storedPlan(b), bPlan, "B's plan is untouched");
  assert.equal(pekiCalls(b, "evaluate").length, 0);
  assert.equal(await page.getByText("E2E adjusted for Alpha").count(), 0, "A's adjusted plan is not shown to B");
  assert.equal(await page.getByText("A future workout was adjusted automatically.").count(), 0, "no message about A's adjustment");
  await page.getByRole("heading", { name: "E2E Bravo Plan" }).waitFor();
});

// 3 · Undo of an adjustment.
test("3a · an undo prepared by A is not sent with B's token", { skip: skipReason }, async () => {
  const { a, b } = accounts();
  app.double.setCoachState(a, plan("E2E Alpha Plan"));
  app.double.setCoachState(b, plan("E2E Bravo Plan"));
  adaptationEvent(a, `alpha-event-${counter}`);
  const { context, page } = await firstTab(a, "/peki?view=adaptive");
  const section = page.getByTestId("peki-adaptive-preview");
  await section.getByText("Recent Coach Peki adjustments").click();
  await section.getByRole("button", { name: "Undo adjustment" }).waitFor();
  await hold(page);
  await signInElsewhere(context, b);
  await section.getByRole("button", { name: "Undo adjustment" }).click();
  await pause(700);
  assert.equal(pekiCalls(b, "revert").length, 0, "no revert with B's token");
  assert.equal(pekiCalls(a, "revert").length, 0, "nothing is sent for the signed-out A");
  assert.equal(app.double.db.peki_adaptation_events.find((row) => row.id === `alpha-event-${counter}`).reverted_at, null);
  await release(page);
  await page.getByRole("heading", { name: "E2E Bravo Plan" }).waitFor();
  assert.equal(await page.getByText("Reverted").count(), 0);
});

test("3b · an undo A already sent is applied to A; its late answer does not reach B's screen", { skip: skipReason }, async () => {
  const { a, b } = accounts();
  app.double.setCoachState(a, plan("E2E Alpha Plan"));
  const bPlan = plan("E2E Bravo Plan");
  app.double.setCoachState(b, bPlan);
  adaptationEvent(a, `alpha-undo-${counter}`);
  app.double.config.responseDelays = { "/functions/v1/peki-adaptive:revert": lateFor(a) };
  const { context, page } = await firstTab(a, "/peki?view=adaptive");
  const section = page.getByTestId("peki-adaptive-preview");
  await section.getByText("Recent Coach Peki adjustments").click();
  await section.getByRole("button", { name: "Undo adjustment" }).click();
  await waitFor(() => pekiCalls(a, "revert").length === 1, { message: "A's revert sent with A's token" });
  await signInElsewhere(context, b);
  await page.getByRole("heading", { name: "E2E Bravo Plan" }).waitFor();
  await pause(LATE + 700);
  assert.ok(app.double.db.peki_adaptation_events.find((row) => row.id === `alpha-undo-${counter}`).reverted_at, "A's adjustment was reverted for A");
  assert.equal(await page.getByText("Reverted").count(), 0, "B does not see A's result");
  assert.equal(await page.getByText("Status unavailable; automatic changes are paused.").count(), 0);
  assert.deepEqual(storedPlan(b), bPlan);
});

// 4 · Garmin sync and award.
test("4a · a Garmin sync A confirmed is not sent with B's token after B signed in during the status re-check", { skip: skipReason }, async () => {
  const { a, b } = accounts();
  Object.assign(app.double.config, { garminConfigured: true,
    // A's second status call is the re-check right before the sync.
    responseDelays: { "/functions/v1/garmin-personal:status": lateFor(a, LATE, 2) } });
  const { context, page } = await firstTab(a, "/settings");
  const card = await garminCardOf(page, a);
  await card.getByRole("button", { name: "Sync Garmin now" }).click();
  await waitFor(() => garminCalls(a, "status").length === 2, { message: "A's status re-check sent" });
  await signInElsewhere(context, b);
  await page.getByText(`Cloud profile for ${b.email}.`).waitFor();
  await pause(LATE + 700);
  assert.equal(garminCalls(b, "sync").length, 0, "no sync with B's token");
  assert.equal(garminWritesOf(b).length, 0, "no Garmin write for B");
  assert.equal(garminCalls(a, "sync").length, 0, "the abandoned sync of A is not sent either");
  assert.equal(await card.getByText(/Processed .* Garmin activity summaries/).count(), 0);
  assert.equal(await card.getByText("Garmin sync failed.").count(), 0, "no error from A's sync in B's card");
});

test("4b · a Garmin award A confirmed is not sent with B's token; an award already sent stays with A", { skip: skipReason }, async () => {
  const { a, b } = accounts();
  app.double.config.garminConfigured = true;
  const first = await firstTab(a, "/settings");
  let card = await garminCardOf(first.page, a);
  await card.getByRole("button", { name: "Preview eligible activities" }).click();
  await card.getByRole("checkbox", { name: "Select all eligible activities" }).check();
  await card.getByRole("button", { name: "Book selected activities" }).click();
  await card.getByRole("button", { name: "Confirm booking" }).waitFor();
  await hold(first.page);
  await signInElsewhere(first.context, b);
  await card.getByRole("button", { name: "Confirm booking" }).click();
  await pause(700);
  assert.equal(garminCalls(b, "award_pending").length, 0, "no award with B's token");
  assert.equal(garminWritesOf(b).length, 0);
  await release(first.page);
  await first.page.getByText(`Cloud profile for ${b.email}.`).waitFor();

  // Already sent: the award goes out with A's token, B signs in before the answer arrives.
  const { a: c, b: d } = accounts();
  app.double.config.responseDelays = { "/functions/v1/garmin-personal:award_pending": lateFor(c) };
  const second = await firstTab(c, "/settings");
  card = await garminCardOf(second.page, c);
  await card.getByRole("button", { name: "Preview eligible activities" }).click();
  await card.getByRole("checkbox", { name: "Select all eligible activities" }).check();
  await card.getByRole("button", { name: "Book selected activities" }).click();
  await card.getByRole("button", { name: "Confirm booking" }).click();
  await waitFor(() => garminCalls(c, "award_pending").length === 1, { message: "award sent with the confirming account's token" });
  await signInElsewhere(second.context, d);
  await second.page.getByText(`Cloud profile for ${d.email}.`).waitFor();
  await pause(LATE + 700);
  assert.equal(garminWritesOf(c, "award_pending").length, 1, "the award was processed for the account that confirmed it");
  assert.equal(garminWritesOf(d).length, 0);
  assert.equal(await card.getByText(/Booked \d+ · skipped/).count(), 0, "the result is not shown to the next account");
  assert.equal(await card.getByTestId("garmin-award-result").count(), 0, "no booking result of the previous account");
  assert.equal(await card.getByRole("button", { name: "Book selected activities" }).count(), 0, "no preview of the previous account");
});

// 5 · Garmin status and imports: shown rows always belong to the active sign-in, also in the first render.
test("5 · Garmin import rows of A are never on screen together with B, and A's late status is dropped", { skip: skipReason }, async () => {
  const { a, b } = accounts();
  app.double.config.garminConfigured = true;
  garminImport(a, "Alpha Trail Session");
  garminImport(b, "Bravo Pool Session");
  const { context, page } = await firstTab(a, "/settings");
  await page.evaluate(() => {
    window.__mixed = 0;
    new MutationObserver(() => {
      // textContent (not innerText): rows inside a closed <details> still count as rendered.
      const text = document.body.textContent;
      if (text.includes("Alpha Trail Session") && (text.includes("Bravo Walker") || text.includes("Bravo Pool Session"))) window.__mixed += 1;
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  const card = await garminCardOf(page, a);
  await card.getByText(/Alpha Trail Session/).waitFor();
  app.double.config.responseDelays = { "/functions/v1/garmin-personal:status": lateFor(a), "/rest/v1/garmin_activity_imports": lateFor(a) };
  await card.getByRole("button", { name: "Refresh status" }).click();
  await waitFor(() => garminCalls(a, "status").length === 2, { message: "A's status refresh sent" });
  await signInElsewhere(context, b);
  await card.getByText(/Bravo Pool Session/).waitFor({ state: "attached" });
  await openGarminDetails(card);
  await card.getByText(/Bravo Pool Session/).waitFor();
  await pause(LATE + 700);
  assert.equal(await page.evaluate(() => window.__mixed), 0, "no render showed A's rows next to B's data");
  assert.equal(await card.getByText(/Alpha Trail Session/).count(), 0);
  await card.getByText(/Bravo Pool Session/).waitFor();
  assert.ok(sentAs("/rest/v1/garmin_activity_imports", b).length > 0, "B's rows were read with B's token");
});

// 6 · Race-forecast history (negative test: the history read prepared for A went out with B's token).
test("6 · the forecast history read prepared for A is not sent with B's token; A's snapshot stays A's", { skip: skipReason }, async () => {
  const { a, b } = accounts();
  app.double.setCoachState(a, plan("E2E Alpha Plan", { benchmark: true }));
  app.double.config.responseDelays = { "/rest/v1/peki_race_forecast_snapshots": lateFor(a) };
  const { context, page } = await firstTab(a, "/peki");
  await page.getByRole("heading", { name: "E2E Alpha Plan" }).waitFor();
  await waitFor(() => sentAs("/rest/v1/peki_race_forecast_snapshots", a).some((call) => call.method === "POST"), { message: "A's snapshot insert sent" });
  await hold(page);
  await signInElsewhere(context, b);
  await pause(LATE + 700); // the insert answer arrives; the history read would follow
  assert.equal(sentAs("/rest/v1/peki_race_forecast_snapshots", b).length, 0, "nothing sent with B's token");
  const snapshots = app.double.db.peki_race_forecast_snapshots;
  assert.equal(snapshots.filter((row) => row.user_id === a.id).length, 1, "A's snapshot was stored once, for A");
  assert.equal(snapshots.filter((row) => row.user_id === b.id).length, 0);
  await release(page);
  await page.getByLabel("Event name").waitFor(); // B has no plan: the plan builder
  assert.equal(await page.getByRole("heading", { name: "E2E Alpha Plan" }).count(), 0);
});

// 7 · Same user, new sign-in: the old sign-in's work is abandoned, the new one starts fresh.
test("7 · after sign-out and a new sign-in of the same user, the old sign-in's sync is not sent with the new session", { skip: skipReason }, async () => {
  const { a } = accounts();
  Object.assign(app.double.config, { garminConfigured: true, responseDelays: { "/functions/v1/garmin-personal:status": lateFor(a, LATE, 2) } });
  const { context, page } = await firstTab(a, "/settings");
  const card = await garminCardOf(page, a);
  const oldSession = garminCalls(a, "status")[0].sessionId;
  await card.getByRole("button", { name: "Sync Garmin now" }).click();
  await waitFor(() => garminCalls(a, "status").length === 2, { message: "status re-check of the first sign-in sent" });
  await signOutElsewhere(context);
  const newSession = await signInElsewhere(context, a);
  assert.notEqual(newSession, oldSession);
  await pause(LATE + 700);
  assert.equal(garminCalls(a, "sync").length, 0, "the first sign-in's sync is sent neither with the old nor with the new session");
  assert.equal(garminWritesOf(a).length, 0);
  const newCalls = callsTo(app.double, "/functions/v1/garmin-personal").filter((call) => call.sessionId === newSession);
  assert.ok(newCalls.some((call) => call.body?.action === "status"), "the new sign-in loaded its own status");
  assert.equal(await card.getByText("Sync blocked: Garmin status refresh is in progress").count(), 0);
  await card.getByRole("button", { name: "Sync Garmin now" }).waitFor();
  assert.equal(await card.getByText("Garmin sync failed.").count(), 0, "no error of the first sign-in");
});

// 8 · A token refresh is the same sign-in: nothing is reset or dropped.
test("8 · a token refresh keeps the sign-in: a request in flight is still shown and no data is reloaded", { skip: skipReason }, async () => {
  const { a } = accounts();
  app.double.config.garminConfigured = true;
  garminImport(a, "Alpha Trail Session");
  const { page } = await firstTab(a, "/settings");
  const card = await garminCardOf(page, a);
  await card.getByText(/Alpha Trail Session/).waitFor();
  const sessionId = garminCalls(a, "status")[0].sessionId;
  const profileLoads = sentAs("/rest/v1/profiles", a).length;
  const refreshes = callsTo(app.double, "/auth/v1/token").length;
  // Let the stored token expire soon: the next request refreshes it first (same Supabase session).
  await page.evaluate((key) => {
    const stored = JSON.parse(localStorage.getItem(key));
    stored.expires_at = Math.floor(Date.now() / 1000) + 5;
    localStorage.setItem(key, JSON.stringify(stored));
  }, AUTH_STORAGE_KEY);
  app.double.config.responseDelays = { "/rest/v1/garmin_activity_imports": lateFor(a, 1200) };
  garminImport(a, "Alpha Hill Session");
  await card.getByRole("button", { name: "Refresh status" }).click();
  await card.getByText(/Alpha Hill Session/).waitFor({ timeout: 8000 });
  assert.equal(callsTo(app.double, "/auth/v1/token").length, refreshes + 1, "the token was refreshed once");
  const after = garminCalls(a, "status").at(-1);
  assert.equal(after.sessionId, sessionId, "the refreshed token belongs to the same session");
  assert.equal(sentAs("/rest/v1/profiles", a).length, profileLoads, "the refresh did not reload the profile (no new sign-in)");
  assert.equal(await card.getByText(/Alpha Trail Session/).count(), 1, "the view was not reset");
});

// 9 · Late errors and `finally` blocks of the old sign-in.
test("9 · late errors and finished requests of A leave B's Garmin card and PEKI simulation alone", { skip: skipReason }, async () => {
  const { a, b } = accounts();
  app.double.setCoachState(a, plan("E2E Alpha Plan"));
  app.double.setCoachState(b, plan("E2E Bravo Plan"));
  Object.assign(app.double.config, { garminConfigured: true,
    functionErrors: { "garmin-personal:preview_awards": a.id, "peki-adaptive:preview": a.id },
    responseDelays: { "/functions/v1/garmin-personal:preview_awards": lateFor(a), "/functions/v1/peki-adaptive:preview": lateFor(a) } });
  const { context, page } = await firstTab(a, "/settings");
  const card = await garminCardOf(page, a);
  await card.getByRole("button", { name: "Preview eligible activities" }).click();
  await card.getByRole("button", { name: "Preparing preview…" }).first().waitFor();
  await page.locator(".sidebar").getByRole("link", { name: "CP – Coach Peki", exact: true }).click();
  await page.getByRole("heading", { name: "E2E Alpha Plan" }).waitFor();
  await page.getByRole("tab", { name: "Adaptive", exact: true }).click(); // Phase 8.4b: simulation lives in the adaptive area
  const simulation = page.getByTestId("peki-server-simulation");
  await simulation.locator("summary").click();
  await simulation.getByRole("button", { name: "Run simulation" }).click();
  await simulation.getByRole("button", { name: "Simulating…" }).waitFor();
  await waitFor(() => pekiCalls(a, "preview").length === 1 && garminCalls(a, "preview_awards").length === 1, { message: "both A requests sent" });
  await signInElsewhere(context, b);
  await page.getByRole("heading", { name: "E2E Bravo Plan" }).waitFor();
  await pause(LATE + 700);
  assert.equal(await page.getByText("The simulation is unavailable right now.").count(), 0, "A's simulation error is not shown to B");
  assert.equal(await page.getByTestId("peki-server-simulation").getByRole("button", { name: "Simulating…" }).count(), 0);
  await page.locator(".sidebar").getByRole("link", { name: "Settings" }).click();
  const bCard = page.locator(".garmin-card");
  await bCard.getByRole("button", { name: "Preview eligible activities" }).waitFor();
  assert.equal(await bCard.getByText("Could not create the award preview.").count(), 0);
  assert.equal(await bCard.locator(".garmin-error").filter({ hasText: "simulated_failure" }).count(), 0, "A's error is not shown to B");
  assert.equal(garminCalls(b, "preview_awards").length + pekiCalls(b, "preview").length, 0);
});

// 10 · Requests already sent keep their original authorization.
test("10 · a Garmin sync already sent before the switch runs with A's token only", { skip: skipReason }, async () => {
  const { a, b } = accounts();
  Object.assign(app.double.config, { garminConfigured: true, responseDelays: { "/functions/v1/garmin-personal:sync": lateFor(a) } });
  const { context, page } = await firstTab(a, "/settings");
  const card = await garminCardOf(page, a);
  await card.getByRole("button", { name: "Sync Garmin now" }).click();
  await waitFor(() => garminCalls(a, "sync").length === 1, { message: "A's sync sent with A's token" });
  await signInElsewhere(context, b);
  await page.getByText(`Cloud profile for ${b.email}.`).waitFor();
  await pause(LATE + 700);
  assert.equal(garminWritesOf(a, "sync").length, 1, "the sync ran for A");
  assert.equal(garminWritesOf(b).length, 0, "nothing ran for B");
  assert.equal(await card.getByText(/Processed .* Garmin activity summaries/).count(), 0, "A's result is not shown to B");
  assert.equal(await card.getByRole("button", { name: "Syncing Garmin…" }).count(), 0, "A's busy state does not stay on B's card");
  const bStatus = garminCalls(b, "status");
  assert.ok(bStatus.length > 0, "B's card loaded B's own status");
});
