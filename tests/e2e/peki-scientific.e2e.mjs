// Phase 9.5d.5: simulated browser tests (Supabase test double, no network) for the scientific engine 2.0.0 behind the
// server pilot. The double runs the real shared server core (handleScientificAction) against an in-memory mirror of
// supabase/proposals/peki_scientific_server_9_5d5.sql (tests/support/scientificDbFake.mjs), including the guard
// trigger on every write path. Covered here: default off (also with manipulated device flags), explicit opt-in,
// upgrade / plan check / undo / create through preview → confirm with the request id only, stale previews, the stop
// overlay, the kill switch between preview and confirmation, replays and rejected direct writes.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { generateScientificPlan } from "../../shared/domain/peki/scientific/planner.ts";
import { TEST_ONLY_CONTEXT } from "../../shared/domain/peki/scientific/config.ts";
import { callsTo, localDay, skipReason, startApp } from "./support/harness.mjs";
import { isDemandingUnit } from "../../shared/domain/peki/scientific/health.ts";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const scientificCalls = (action) => callsTo(app.double, "/functions/v1/peki-scientific").filter((call) => !action || call.body?.action === action);
const saveCalls = () => callsTo(app.double, "/rest/v1/rpc/peki_save_coach_state");
const allWorkouts = (state) => state.plan.weeks.flatMap((week) => week.workouts);
const storedState = (user) => app.double.db.peki_coach_state.find((row) => row.user_id === user.id)?.state ?? null;

/** A synthetic legacy 1.1.0 plan that started eight days ago, with one completed workout carrying feedback. */
function legacyState() {
  const plan = generatePekiPlan({ eventName: "E2E HM", eventDate: localDay(84), distanceKm: 21.0975, currentWeeklyKm: 30, recentLongestKm: 14,
    experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-8) });
  const done = allWorkouts({ plan }).find((w) => w.date < localDay(0));
  Object.assign(done, { status: "completed", feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: new Date().toISOString() } });
  return { schemaVersion: 1, plan, history: [] };
}
/** Synthetic runs of the last four weeks (40–80 min) so the base is observed. */
function syntheticRuns() {
  const rows = [];
  for (let day = 2; day <= 28; day += 2) {
    const long = day % 6 === 0;
    rows.push({ id: `e2e-sci-run-${day}`, activity_type: "running", activity_date: localDay(-day) + "T07:00:00.000Z", duration: long ? 80 : 45, duration_minutes: long ? 80 : 45,
      distance_km: long ? 13 : 7.5, source: "screenshot", source_key: `e2e-sci-run-${day}`, validation_status: "user_confirmed", metadata: {} });
  }
  return rows;
}

const openContexts = [];
afterEach(async () => {
  await Promise.all(openContexts.splice(0).map((context) => context.close()));
  app?.double.scientific.setMode("off"); // shared pilot mode of the simulated database: back to the default
});
/** `access`: "none" (default off), "granted" (pilot mode + grant, no opt-in) or "active" (also opted in by the user). */
async function pekiPage(email, { state, activities = [], path = "/peki?view=plan", access = "active", deviceFlags = false, locale = "en", viewport } = {}) {
  const user = app.double.addUser({ email });
  if (state) app.double.setCoachState(user, state);
  for (const row of activities) app.double.db.activities.push({ user_id: user.id, ...row });
  if (access !== "none") {
    app.double.scientific.setMode("pilot");
    app.double.scientific.setGrant(user.id, true);
    if (access === "active") app.double.scientific.optIn(user.id);
  }
  const context = await app.newContext({ user, locale, ...(viewport ? { viewport } : {}) });
  openContexts.push(context);
  if (deviceFlags) {
    // Flags an older build or a curious user might try: none of them may activate anything.
    await context.addInitScript(() => {
      for (const key of ["mylvl.pekiScientificTest", "mylvl.pekiScientific", "pekiScientificPilot", "VITE_PEKI_SCIENTIFIC_PILOT"]) localStorage.setItem(key, "1");
      sessionStorage.setItem("mylvl.pekiScientificTest", "1");
    });
  }
  const page = await context.newPage();
  await page.goto(path);
  return { user, context, page };
}

/** Calls the API from inside the page with the signed-in user's token (like a manipulated client would). */
const directCall = (page, path, body) => page.evaluate(async ({ path, body }) => {
  const token = JSON.parse(Object.entries(localStorage).find(([key]) => key.includes("auth-token"))?.[1] ?? "{}").access_token;
  const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json", apikey: "e2e-dummy-publishable-key", authorization: "Bearer " + token }, body: JSON.stringify(body) });
  return { status: response.status, json: await response.json().catch(() => null) };
}, { path, body });

test("default off: with manipulated device flags the scientific engine stays hidden and the server says inactive", { skip: skipReason }, async () => {
  const { user, page } = await pekiPage("e2e-sci-off@example.test", { state: legacyState(), access: "none", deviceFlags: true });
  await page.getByTestId("peki-plan-view").waitFor();
  await page.getByTestId("cp-plan-summary").waitFor(); // Phase 9.5e: compact plan head
  await page.waitForFunction(() => performance.getEntriesByType("resource").some((entry) => entry.name.includes("/functions/v1/peki-scientific")));
  assert.equal(await page.getByTestId("peki-plan-upgrade").count(), 0);
  assert.equal(await page.getByTestId("peki-pilot-card").count(), 0);
  const preview = await directCall(page, "/functions/v1/peki-scientific", { action: "preview", kind: "upgrade", requestId: "e2e-off-direct-1", clientEngine: "2.1.0" });
  assert.equal(preview.status, 403);
  assert.equal(preview.json.error, "not_enabled");
  const optIn = await directCall(page, "/rest/v1/rpc/peki_scientific_set_opt_in", { p_opt_in: true });
  assert.equal(optIn.status, 400, "no self-enable without a grant");
  const grant = await directCall(page, "/rest/v1/rpc/peki_scientific_set_grant", { p_user_id: user.id, p_granted: true, p_actor: "self" });
  assert.equal(grant.status, 401, "grants are service-role only");
  assert.equal(app.double.scientific.accessOf(user.id).granted, false);
});

test("an invited account sees the pilot card, joins explicitly and only then gets server plans", { skip: skipReason }, async () => {
  const { user, page } = await pekiPage("e2e-sci-join@example.test", { access: "granted", activities: syntheticRuns(), path: "/peki" });
  const card = page.getByTestId("peki-pilot-card");
  await card.waitFor();
  assert.equal(app.double.scientific.accessOf(user.id).optedIn, false);
  await card.getByTestId("peki-pilot-join").click();
  await card.getByTestId("peki-pilot-leave").waitFor();
  assert.equal(app.double.scientific.accessOf(user.id).optedIn, true);
  // Create a plan: computed on the server, confirmed with the request id only.
  await page.getByLabel("Event name").fill("E2E Pilot 10k");
  await page.getByLabel("Race date").fill(localDay(70));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Current running per week (km)").fill("30");
  await page.getByRole("button", { name: "Continue" }).click();
  const runDays = page.locator("fieldset", { hasText: "Available running days" }).locator('input[type="checkbox"]');
  for (const index of [1, 3, 5, 6]) await runDays.nth(index).check();
  await page.getByRole("button", { name: "Preview my plan" }).click();
  await page.getByRole("button", { name: "Confirm and save plan" }).click();
  await page.getByText("New plan saved. Your previous version remains in history.").waitFor();
  assert.equal(saveCalls().filter((call) => call.userId === user.id).length, 0, "a scientific plan never uses the save path");
  const [preview] = scientificCalls("preview").filter((call) => call.userId === user.id);
  assert.equal(preview.body.kind, "create");
  assert.equal(preview.body.profile.observedTraining, undefined, "the training basis is derived on the server");
  const [confirm] = scientificCalls("confirm").filter((call) => call.userId === user.id);
  assert.deepEqual(Object.keys(confirm.body).sort(), ["action", "clientEngine", "requestId"], "confirmation carries no plan");
  const stored = storedState(user);
  assert.equal(stored.plan.engineVersion, "2.1.0");
  assert.equal(stored.plan.scientific.policy, "pilot");
});

test("warning signs while creating a pilot plan show the emergency stop text and save nothing", { skip: skipReason }, async () => {
  const { user, page } = await pekiPage("e2e-sci-create-stop@example.test", { activities: syntheticRuns(), path: "/peki" });
  await page.getByLabel("Event name").fill("E2E Pilot stop");
  await page.getByLabel("Race date").fill(localDay(70));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Current running per week (km)").fill("30");
  await page.getByRole("button", { name: "Continue" }).click();
  const runDays = page.locator("fieldset", { hasText: "Available running days" }).locator('input[type="checkbox"]');
  for (const index of [1, 3, 5]) await runDays.nth(index).check();
  await page.getByTestId("peki-builder-checkin").getByTestId("peki-checkin-warning").check();
  await page.getByRole("button", { name: "Preview my plan" }).click();
  await page.getByRole("alert").filter({ hasText: "call emergency services immediately" }).last().waitFor();
  assert.equal(await page.getByText("No further runs while complaints", { exact: false }).count(), 0, "not the generic pause text");
  const [preview] = scientificCalls("preview").filter((call) => call.userId === user.id);
  assert.equal(preview.body.kind, "create");
  assert.equal(scientificCalls("confirm").filter((call) => call.userId === user.id).length, 0);
  assert.equal(storedState(user), null, "nothing is saved");
});

test("personal look: with a saved legacy plan the whole scientific plan can be viewed and discarded; the saved plan stays identical", { skip: skipReason }, async () => {
  const state = legacyState(), before = JSON.stringify(state);
  const { user, page } = await pekiPage("e2e-sci-look@example.test", { state, activities: syntheticRuns(), viewport: { width: 360, height: 800 } });
  await page.getByTestId("peki-plan-view").waitFor();
  await page.getByRole("button", { name: "Edit event / preview a replacement" }).click();
  for (let step = 0; step < 2; step += 1) await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Preview my plan" }).click();
  const weeks = page.getByTestId("peki-preview-weeks");
  await weeks.locator("summary").first().click();
  assert.ok(await weeks.locator("section").count() >= 10, "every week is listed");
  assert.ok(await weeks.locator("li").count() >= 25, "with its sessions");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
  await page.locator(".peki-preview").getByRole("button", { name: "Cancel" }).click();
  assert.equal(await weeks.count(), 0);
  assert.equal(userCalls(user, "confirm").length, 0);
  assert.equal(saveCalls().filter((call) => call.userId === user.id).length, 0);
  assert.equal(JSON.stringify(storedState(user)), before, "the legacy plan is byte-identical");
});

test("the update previews on the server, confirms by request id and keeps history", { skip: skipReason }, async () => {
  const state = legacyState();
  const { user, page } = await pekiPage("e2e-sci-upgrade@example.test", { state, activities: syntheticRuns() });
  const card = page.getByTestId("peki-plan-upgrade");
  await card.waitFor();
  await card.getByTestId("peki-pilot-note").waitFor();
  await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-plan-upgrade-preview").waitFor();
  assert.deepEqual(storedState(user), state, "nothing is stored before the confirmation");
  const [preview] = scientificCalls("preview").filter((call) => call.userId === user.id);
  assert.equal(preview.body.kind, "upgrade");
  assert.equal(preview.body.readiness.reportedAt, undefined, "the server sets the check-in time");
  await card.getByTestId("peki-upgrade-confirm").click();
  await card.getByTestId("peki-upgrade-done").waitFor();
  assert.equal(saveCalls().filter((call) => call.userId === user.id).length, 0, "never the generic save path");
  const [confirm] = scientificCalls("confirm").filter((call) => call.userId === user.id);
  assert.deepEqual(Object.keys(confirm.body).sort(), ["action", "clientEngine", "requestId"]);
  const stored = storedState(user);
  assert.equal(stored.plan.engineVersion, "2.1.0");
  assert.equal(stored.plan.planId, state.plan.planId);
  const completed = allWorkouts(structuredClone(state)).filter((w) => w.status === "completed");
  assert.ok(completed.length > 0);
  for (const w of completed) assert.deepEqual(allWorkouts(stored).find((x) => x.id === w.id), w, "completed workouts are byte-identical");
  assert.ok(stored.plan.adjustments.at(-1).id.startsWith("peki-upgrade:"));
  // The scientific segments are shown; late in a week the remaining days can be rest days, so look one week ahead.
  const steps = page.getByTestId("peki-workout-steps");
  await page.locator("#peki-week-view").waitFor();
  if (await steps.count() === 0) await page.locator(".peki-week-nav").getByRole("button", { name: "Next week" }).click();
  await steps.first().waitFor({ state: "attached" });
  // Replaying the confirmation is a no-op; a direct 2.x write through the save path is rejected by the guard.
  const replay = await directCall(page, "/functions/v1/peki-scientific", confirm.body);
  assert.equal(replay.status, 200);
  assert.equal(replay.json.replayed, true);
  const forged = structuredClone(stored);
  allWorkouts(forged).find((w) => w.status === "planned" && w.scientific).scientific.durationSeconds = 30_000;
  const direct = await directCall(page, "/rest/v1/rpc/peki_save_coach_state", { p_state: forged, p_expected_state: stored });
  assert.equal(direct.status, 400);
  assert.deepEqual(storedState(user), stored, "the forged plan was not stored");
  const privileged = await directCall(page, "/rest/v1/rpc/peki_scientific_commit", { p_user_id: user.id, p_request_id: confirm.body.requestId, p_engine_version: "2.1.0" });
  assert.equal(privileged.status, 401, "the commit RPC is not callable by the browser");
});

test("9.5d.5: after the upgrade the legacy automation card says it does not apply and sends no legacy calls", { skip: skipReason }, async () => {
  const state = legacyState();
  state.plan.profile.automaticAdaptationEnabled = true;
  app.double.config.pekiServerEnabled = true;
  try {
    const { user, page } = await pekiPage("e2e-sci-legacy-auto@example.test", { state, activities: syntheticRuns() });
    const adaptiveOf = (action) => callsTo(app.double, "/functions/v1/peki-adaptive").filter((call) => call.userId === user.id && call.body?.action === action);
    const card = page.getByTestId("peki-plan-upgrade");
    await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
    await card.getByTestId("peki-upgrade-open").click();
    await card.getByTestId("peki-upgrade-confirm").click();
    await card.getByTestId("peki-upgrade-done").waitFor();
    const upgraded = storedState(user);
    assert.equal(upgraded.plan.engineVersion, "2.1.0");
    const before = { status: adaptiveOf("status").length, evaluate: adaptiveOf("evaluate").length, revert: adaptiveOf("revert").length };
    await page.goto(new URL("/peki?view=adaptive", page.url()).href);
    const section = page.getByTestId("peki-adaptive-preview");
    await section.getByTestId("peki-adaptive-not-applicable").waitFor();
    assert.match(await section.textContent(), /do not apply to this plan/);
    assert.equal(await section.getByRole("switch").count(), 0, "no legacy automation switch for a 2.x plan");
    assert.equal(await page.getByText("No plan changes were needed.").count(), 0, "no misleading legacy result");
    await new Promise((resolve) => setTimeout(resolve, 800));
    assert.deepEqual({ status: adaptiveOf("status").length, evaluate: adaptiveOf("evaluate").length, revert: adaptiveOf("revert").length }, before,
      "no legacy status, review or undo call for a 2.x plan");
    // A forged legacy undo against the 2.x plan is answered not_applicable and changes nothing.
    const forgedUndo = await directCall(page, "/functions/v1/peki-adaptive", { action: "revert", eventId: "11111111-2222-4333-8444-555555555555" });
    assert.deepEqual(forgedUndo.json, { status: "not_applicable", reason: "scientific_plan" });
    assert.deepEqual(storedState(user), upgraded, "the 2.x plan is unchanged");
  } finally { app.double.config.pekiServerEnabled = false; }
});

test("a concurrent change between preview and confirmation is rejected as stale and nothing is overwritten", { skip: skipReason }, async () => {
  const state = legacyState();
  const { user, page } = await pekiPage("e2e-sci-conflict@example.test", { state, activities: syntheticRuns() });
  const card = page.getByTestId("peki-plan-upgrade");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-plan-upgrade-preview").waitFor();
  const other = structuredClone(state);
  other.plan.profile = { ...other.plan.profile, eventName: "Changed elsewhere" };
  app.double.setCoachState(user, other);
  await card.getByTestId("peki-upgrade-confirm").click();
  await page.getByText("The plan changed in the meantime. Open the preview again to see the current suggestion.").waitFor();
  const stored = storedState(user);
  assert.equal(stored.plan.profile.eventName, "Changed elsewhere");
  assert.equal(stored.plan.engineVersion, state.plan.engineVersion);
});

test("the kill switch between preview and confirmation stops the commit", { skip: skipReason }, async () => {
  const state = legacyState();
  const { user, page } = await pekiPage("e2e-sci-kill@example.test", { state, activities: syntheticRuns() });
  const card = page.getByTestId("peki-plan-upgrade");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-plan-upgrade-preview").waitFor();
  app.double.scientific.setMode("off");
  await card.getByTestId("peki-upgrade-confirm").click();
  // The page re-reads the status and hides the card; the legacy plan stays unchanged.
  await page.getByTestId("peki-plan-upgrade").waitFor({ state: "detached" });
  assert.deepEqual(storedState(user), state);
});

test("warning signs in the check-in show the stop overlay and change nothing", { skip: skipReason }, async () => {
  const state = legacyState();
  const { user, page } = await pekiPage("e2e-sci-stop@example.test", { state, activities: syntheticRuns() });
  const card = page.getByTestId("peki-plan-upgrade");
  await card.getByTestId("peki-checkin-warning").check();
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-upgrade-message").waitFor();
  assert.equal(await card.getByTestId("peki-plan-upgrade-preview").count(), 0, "no plan is proposed under a stop");
  assert.equal(scientificCalls("confirm").filter((call) => call.userId === user.id).length, 0);
  assert.deepEqual(storedState(user), state);
});

test("a stop in the plan check of a scientific plan also blocks the training call to action", { skip: skipReason }, async () => {
  const { user, page } = await pekiPage("e2e-sci-cta@example.test", { state: legacyState(), activities: syntheticRuns() });
  const card = page.getByTestId("peki-plan-upgrade");
  await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-upgrade-confirm").click();
  await card.getByTestId("peki-upgrade-done").waitFor();
  await card.getByText("Plan check").first().waitFor();
  const nextSession = page.getByTestId("cp-next-session");
  await nextSession.getByRole("button", { name: /go ·/, includeHidden: true }).waitFor({ state: "attached" });
  assert.equal(await page.getByTestId("peki-cta-blocked").count(), 0, "a normal check-in leaves the call to action");
  const upgraded = storedState(user);
  // Same day: warning signs in the plan check. The saved profile is unchanged, the server reports stopEmergency.
  await card.getByTestId("peki-checkin-warning").check();
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-safety-overlay").waitFor();
  await page.getByTestId("peki-cta-blocked").waitFor({ state: "attached" });
  assert.match(await page.getByTestId("peki-cta-blocked").textContent(), /144 in Switzerland or 112 in Europe/);
  assert.equal(await nextSession.getByRole("button", { name: /go ·/, includeHidden: true }).count(), 0, "no training call to action under a stop");
  assert.deepEqual(storedState(user), upgraded, "the check-in itself changes nothing");
});

test("the plan check of a scientific plan reduces the next demanding session and can be undone", { skip: skipReason }, async () => {
  const state = legacyState();
  const { user, page } = await pekiPage("e2e-sci-check@example.test", { state, activities: syntheticRuns() });
  const card = page.getByTestId("peki-plan-upgrade");
  await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-upgrade-confirm").click();
  await card.getByTestId("peki-upgrade-done").waitFor();
  await card.getByText("Plan check").first().waitFor();
  const upgraded = storedState(user);
  await card.getByTestId("peki-checkin-recovery").selectOption("very_tired");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-plan-upgrade-preview").waitFor();
  assert.ok(await card.getByTestId("peki-review-proposals").count(), "each change is listed with its reason");
  await card.getByTestId("peki-upgrade-confirm").click();
  await card.getByTestId("peki-upgrade-done").waitFor();
  const revised = storedState(user);
  assert.ok(revised.plan.adjustments.at(-1).id.startsWith("peki-revision:"));
  assert.notDeepEqual(revised, upgraded);
  // Undo through the same preview → confirm path. Restoring demanding sessions needs a current check-in (AD-19).
  await card.getByTestId("peki-undo-open").click();
  await card.getByTestId("peki-upgrade-message").waitFor();
  await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
  await card.getByTestId("peki-undo-open").click();
  await card.getByTestId("peki-plan-upgrade-preview").waitFor();
  await card.getByTestId("peki-upgrade-confirm").click();
  await card.getByTestId("peki-upgrade-done").waitFor();
  const undone = storedState(user);
  // Restored workouts get a new id (revision suffix "-undo"); their content equals the state before the plan check.
  const content = (state) => JSON.parse(JSON.stringify(allWorkouts(state).map(({ id: _id, ...rest }) => rest)));
  assert.deepEqual(content(undone), content(upgraded), "the workouts return to their state before the plan check");
  assert.ok(undone.plan.adjustments.at(-1).change.includes('"undo"'), "the undo is logged as its own adjustment");
});

// Phase 9.5d.6a (Codex P2 on a928ab5): Garmin history imports keep their central role for 2.x plans.
function garminImport(user, id, day, km, seconds, extra = {}) {
  app.double.db.garmin_activity_imports.push({ user_id: user.id, provider_activity_id: id, activity_type: "running", started_at: day + "T05:30:00.000Z",
    duration_seconds: seconds, elapsed_duration_seconds: seconds, moving_duration_seconds: seconds, distance_meters: km * 1000, average_heart_rate_bpm: 146,
    maximum_heart_rate_bpm: 168, calories_kcal: 380, elevation_gain_meters: 25, average_cadence_steps_per_minute: 166, data_quality: "complete",
    possible_duplicate_activity_id: null, possible_duplicate_activity_ids: [], possible_duplicate_count: 0, linked_activity_id: null,
    exp_award_status: "history_only", exp_award_reason: null, ...extra });
}
test("9.5d.6a: a 2.x workout is completed with a Garmin history import (no activity, no EXP); refused links save nothing", { skip: skipReason }, async () => {
  // An unconfirmed manual entry five days back that looks like the Garmin run of that day: the 2.x guard holds that
  // import back (stricter than the legacy selection), so it is not offered.
  const runs = [...syntheticRuns(), { id: "e2e-sci-manual-5", activity_type: "running", activity_date: localDay(-5) + "T07:00:00.000Z", duration: 30, duration_minutes: 30,
    distance_km: 5, source: "manual", source_key: "e2e-sci-manual-5", validation_status: "unverified", metadata: {} }];
  const { user, page } = await pekiPage("e2e-sci-garmin@example.test", { state: legacyState(), activities: runs });
  garminImport(user, "e2e-g-ok", localDay(-1), 6, 2160);
  garminImport(user, "e2e-g-second", localDay(-3), 5.5, 2000);
  garminImport(user, "e2e-g-held", localDay(-5), 5.02, 1830);
  await page.reload();
  const card = page.getByTestId("peki-plan-upgrade");
  await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-upgrade-confirm").click();
  await card.getByTestId("peki-upgrade-done").waitFor();
  const upgraded = storedState(user);
  assert.equal(upgraded.plan.engineVersion, "2.1.0");
  const activitiesBefore = app.double.db.activities.filter((row) => row.user_id === user.id).length;

  const reflect = page.locator(".peki-day-workout", { has: page.locator("button", { hasText: "Start reflection" }) }).last();
  await reflect.locator("summary").click(); // Phase 9.5e: actions sit in the row details
  await reflect.getByRole("button", { name: "Start reflection" }).click();
  const select = page.getByLabel("Saved running activity");
  const values = await select.locator("option").evaluateAll((options) => options.map((option) => option.value));
  assert.ok(values.includes("garmin-import:e2e-g-ok"), "the eligible Garmin history import is offered");
  assert.ok(!values.includes("garmin-import:e2e-g-held"), "an import the server would refuse is not offered");
  const feedback = async () => {
    await page.getByTestId("peki-feedback-rpe").getByRole("button", { name: "4", exact: true }).click();
    await page.getByTestId("peki-feedback-pain").getByRole("button", { name: "None" }).click();
    await page.getByTestId("peki-feedback-recovery").getByRole("button", { name: "Normal" }).click();
  };

  // A duplicate signal that arrives after loading: the server guard refuses, nothing is stored, the dialog stays open.
  await select.selectOption("garmin-import:e2e-g-second");
  await feedback();
  app.double.db.garmin_activity_imports.find((row) => row.user_id === user.id && row.provider_activity_id === "e2e-g-second").possible_duplicate_count = 1;
  await page.getByRole("button", { name: "Save reflection" }).click();
  await page.getByText("This Garmin run could not be linked to the plan. Nothing was saved. You can save the feedback without a run.").waitFor();
  assert.deepEqual(storedState(user), upgraded, "the refused link stored nothing");

  // The eligible import links: regular save path, no link RPC, no activity row, no EXP.
  await select.selectOption("garmin-import:e2e-g-ok");
  await page.getByRole("button", { name: "Save reflection" }).click();
  await page.getByText("Run linked · no additional EXP.").waitFor();
  const stored = storedState(user);
  const linked = allWorkouts(stored).find((w) => w.linkedActivityId === "garmin-import:e2e-g-ok");
  assert.equal(linked?.status, "completed");
  assert.deepEqual(linked.feedback && { rpe: linked.feedback.rpe, recovery: linked.feedback.recovery, pain: linked.feedback.pain }, { rpe: 4, recovery: "normal", pain: "none" });
  assert.equal(stored.plan.planId, upgraded.plan.planId);
  assert.deepEqual(allWorkouts(stored).map((w) => w.id), allWorkouts(upgraded).map((w) => w.id), "workout ids unchanged");
  assert.deepEqual(stored.history, upgraded.history, "history unchanged");
  assert.equal(callsTo(app.double, "/rest/v1/rpc/peki_complete_linked_workout").filter((call) => call.userId === user.id).length, 0);
  assert.equal(callsTo(app.double, "/functions/v1/award-activity").filter((call) => call.userId === user.id).length, 0, "never EXP");
  assert.equal(app.double.db.activities.filter((row) => row.user_id === user.id).length, activitiesBefore, "no activity is created");

  // Manipulated clients: a foreign or invented import id, and the same import for a second workout, are refused.
  const open = () => { const next = structuredClone(storedState(user)); return [next, allWorkouts(next).find((w) => w.status === "planned" && w.kind !== "race")]; };
  for (const link of ["garmin-import:e2e-g-foreign", "garmin-import:e2e-g-ok", "garmin-import:e2e-g-held", "11111111-2222-4333-8444-555555555555"]) {
    const [next, w] = open();
    Object.assign(w, { status: "completed", linkedActivityId: link, feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: new Date().toISOString() } });
    next.plan.adjustments.push({ id: crypto.randomUUID(), createdAt: new Date().toISOString(), reason: "keep_plan", change: "Forged." });
    const reply = await directCall(page, "/rest/v1/rpc/peki_save_coach_state", { p_state: next, p_expected_state: storedState(user) });
    assert.equal(reply.status, 400, link);
  }
  assert.deepEqual(storedState(user), stored, "nothing forged was stored");
});

test("9.5d.6a: a legacy plan saved without planId is updated in place: the server assigns the planId once, history stays", { skip: skipReason }, async () => {
  const state = legacyState();
  delete state.plan.planId; // saved before planId existed: the database identity is createdAt
  const { user, page } = await pekiPage("e2e-sci-no-plan-id@example.test", { state, activities: syntheticRuns() });
  const card = page.getByTestId("peki-plan-upgrade");
  await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-plan-upgrade-preview").waitFor();
  assert.deepEqual(storedState(user), state, "nothing is stored before the confirmation");
  await card.getByTestId("peki-upgrade-confirm").click();
  await card.getByTestId("peki-upgrade-done").waitFor();
  const stored = storedState(user);
  assert.equal(stored.plan.engineVersion, "2.1.0");
  assert.match(stored.plan.planId, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, "the server assigned a planId");
  assert.equal(stored.plan.createdAt, state.plan.createdAt, "createdAt unchanged");
  assert.deepEqual(stored.history, state.history, "the plan was not archived or recreated");
  for (const w of allWorkouts(state).filter((x) => x.status === "completed")) assert.deepEqual(allWorkouts(stored).find((x) => x.id === w.id), w, "completed workouts unchanged");
  assert.equal(saveCalls().filter((call) => call.userId === user.id).length, 0, "never the generic save path");
  // Confirming the same request again is a replay with the same id.
  const [confirm] = scientificCalls("confirm").filter((call) => call.userId === user.id);
  const replay = await directCall(page, "/functions/v1/peki-scientific", confirm.body);
  assert.equal(replay.status, 200);
  assert.equal(replay.json.replayed, true);
  assert.equal(storedState(user).plan.planId, stored.plan.planId, "the planId never changes again");
  // A forged identity change through the save path is refused.
  const forged = structuredClone(stored); forged.plan.planId = "99999999-2222-4333-8444-555555555555";
  const direct = await directCall(page, "/rest/v1/rpc/peki_save_coach_state", { p_state: forged, p_expected_state: stored });
  assert.equal(direct.status, 400);
  assert.deepEqual(storedState(user), stored);
});

// Package 2B: the Coach Peki card for the training basis is rendered only when the server unlocks a Package 2 block.
test("2B: without approvals (production default) the Package 2 card stays hidden; legacy plans get not_applicable", { skip: skipReason }, async () => {
  const { page } = await pekiPage("e2e-p2-locked@example.test", { state: legacyState(), activities: syntheticRuns() });
  const card = page.getByTestId("peki-plan-upgrade");
  await card.waitFor();
  assert.equal(await page.getByTestId("peki-package2").count(), 0, "legacy plan: nothing new");
  await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-upgrade-confirm").click();
  await card.getByTestId("peki-upgrade-done").waitFor();
  await page.waitForTimeout(400);
  assert.equal(await page.getByTestId("peki-package2").count(), 0, "scientific plan, all blocks locked: nothing new");
  const overview = scientificCalls("package2");
  assert.ok(overview.length >= 1);
  assert.deepEqual(Object.keys(overview.at(-1).body).sort(), ["action", "clientEngine"], "the browser sends no basis, level or review");
  // A manipulated client cannot open a preview with its own values.
  const forged = await directCall(page, "/functions/v1/peki-scientific", { action: "preview", kind: "basis_review", requestId: "forged-req-0001", clientEngine: overview.at(-1).body.clientEngine, basisOverride: { level: "E", weeklyMinutes: 400 } });
  assert.equal(forged.status, 400);
  const locked = await directCall(page, "/functions/v1/peki-scientific", { action: "preview", kind: "basis_review", requestId: "locked-req-0001", clientEngine: overview.at(-1).body.clientEngine });
  assert.equal(locked.json.status, "locked");
});

test("2B: in an unlocked synthetic test context the card shows basis, current load, checkpoint and plan mode (DE/EN, mobile)", { skip: skipReason }, async () => {
  const { TEST_ONLY_CONTEXT } = await import("../../shared/domain/peki/scientific/config.ts");
  const { FOUNDATIONS } = await import("../../docs/scientific-training/repro-package2/package2-sim.mjs");
  app.double.config.package2Context = { scientific: TEST_ONLY_CONTEXT, foundations: FOUNDATIONS, approvals: new Set(["SW-P2-01", "SW-P2-02", "SW-P2-03", "SW-P2-04", "SW-P2-05", "SW-P2-07", "SW-P2-10"]) };
  try {
    const { page } = await pekiPage("e2e-p2-open@example.test", { state: legacyState(), activities: syntheticRuns() });
    await page.setViewportSize({ width: 360, height: 800 });
    const card = page.getByTestId("peki-plan-upgrade");
    await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
    await card.getByTestId("peki-upgrade-open").click();
    await card.getByTestId("peki-upgrade-confirm").click();
    await card.getByTestId("peki-upgrade-done").waitFor();
    const p2 = page.getByTestId("peki-package2");
    await p2.waitFor();
    for (const id of ["peki-package2-level", "peki-package2-longterm", "peki-package2-current", "peki-package2-checkpoint", "peki-package2-mode", "peki-package2-draft"]) assert.equal(await p2.getByTestId(id).count(), 1, id);
    assert.match(await p2.getByTestId("peki-package2-mode").innerText(), /Race plan|Wettkampfplan/);
    // No horizontal overflow on a 360 px screen.
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    // Not due on the plan's first days: the basis preview stays disabled.
    assert.equal(await p2.getByTestId("peki-package2-basis").isDisabled(), true);
  } finally { app.double.config.package2Context = null; }
});

// Package 4: the pace card is rendered only when the server unlocks Package 4 (production: never).
test("P4: locked by default; unlocked in a synthetic context the card rates a new result, previews and confirms paces (DE, 360 px)", { skip: skipReason }, async () => {
  const { TEST_ONLY_CONTEXT } = await import("../../shared/domain/peki/scientific/config.ts");
  const { P4_ALL_APPROVALS } = await import("../../shared/domain/peki/scientific/package4.ts");
  const { FOUNDATIONS } = await import("../../docs/scientific-training/repro-package4/package4-sim.mjs");
  const { page, user } = await pekiPage("e2e-p4@example.test", { state: legacyState(), activities: syntheticRuns() });
  await page.setViewportSize({ width: 360, height: 800 });
  const upgrade = page.getByTestId("peki-plan-upgrade");
  await upgrade.getByTestId("peki-checkin-recovery").selectOption("fresh");
  await upgrade.getByTestId("peki-upgrade-open").click();
  await upgrade.getByTestId("peki-upgrade-confirm").click();
  await upgrade.getByTestId("peki-upgrade-done").waitFor();
  await page.waitForTimeout(400);
  assert.equal(await page.getByTestId("peki-pacing").count(), 0, "production default: nothing is shown");
  app.double.config.package4Context = { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P4_ALL_APPROVALS), foundations: FOUNDATIONS };
  try {
    await page.evaluate(() => localStorage.setItem("mylvl.locale", "de-CH"));
    await page.reload();
    const card = page.getByTestId("peki-pacing");
    await card.waitFor();
    assert.equal(await card.getByTestId("peki-pacing-effort").count(), 1, "no result yet: effort, no numbers");
    await card.locator("details.peki-benchmark-form summary").click();
    await card.locator("details.peki-benchmark-form select").first().selectOption("10");
    await card.locator("details.peki-benchmark-form input").first().fill("52:00");
    await card.locator("details.peki-benchmark-form input[type=date]").fill(localDay(-3));
    const before = storedState(user);
    await card.getByTestId("peki-pacing-check").click();
    const preview = card.getByTestId("peki-pacing-preview");
    await preview.waitFor();
    assert.equal(await preview.getByTestId("peki-pacing-zones").count(), 1);
    assert.deepEqual(storedState(user), before, "a preview stores nothing");
    // The card and its preview fit into 360 px and never widen the page.
    const width = () => page.evaluate(() => document.documentElement.scrollWidth);
    const [open, without] = [await width(), await card.evaluate((el) => { el.style.display = "none"; const w = document.documentElement.scrollWidth; el.style.display = ""; return w; })];
    const cardWidth = (await card.boundingBox()).width;
    assert.ok(open <= without && cardWidth <= 360, `page ${open}, without the card ${without}, card ${cardWidth}`);
    // The whole plan view fits, also with the long German options of the check-in (they stretched every card before).
    assert.ok(open <= 360, `page ${open} px on a 360 px screen`);
    if (process.env.P4_SHOT) await card.screenshot({ path: process.env.P4_SHOT });
    await preview.getByTestId("peki-pacing-confirm").click();
    await card.getByTestId("peki-pacing-basis").waitFor();
    assert.ok(await width() <= open, "sessions with a pace range do not widen the page");
    const stored = storedState(user).plan;
    assert.equal(stored.scientific.package4.pacing.reference.class, "self_reported_race");
    assert.ok(allWorkouts({ plan: stored }).some((w) => w.scientific?.paceBand?.source === "performance_reference"));
    const [sent] = scientificCalls("preview").filter((call) => call.body.kind === "pace_update");
    assert.deepEqual(Object.keys(sent.body).sort(), ["action", "clientEngine", "kind", "performance", "requestId"], "the browser sends no paces");
  } finally { app.double.config.package4Context = null; }
});

// ---------------------------------------------------------------------------------------------------------------
// P1 finding of the final review: a preview belongs to the check-in it was calculated with.
// ---------------------------------------------------------------------------------------------------------------
const userCalls = (user, action) => scientificCalls(action).filter((call) => call.userId === user.id);
const medicalStop = (card) => card.getByLabel("A doctor advised me not to run");
/** The only way out of a saved health entry: tick the statement, save it. */
async function confirmHealthEntry(page, kind) {
  const entry = page.getByTestId("peki-health-" + kind);
  await entry.locator('input[type="checkbox"]').check();
  await entry.getByTestId("peki-health-confirm-" + kind).click();
  await entry.waitFor({ state: "detached" });
}
async function previewGone(card) {
  assert.equal(await card.getByTestId("peki-plan-upgrade-preview").count(), 0, "the earlier preview is gone");
  assert.equal(await card.getByTestId("peki-upgrade-confirm").count(), 0, "nothing can be confirmed");
}
/** Legacy plan → confirmed upgrade: a scientific plan whose card is now the plan check. */
async function upgradedPage(email) {
  const { user, page } = await pekiPage(email, { state: legacyState(), activities: syntheticRuns() });
  const card = page.getByTestId("peki-plan-upgrade");
  await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-upgrade-confirm").click();
  await card.getByTestId("peki-upgrade-done").waitFor();
  return { user, page, card };
}

test("stale preview (legacy update): complaints, a medical stop, warning signs or another recovery answer drop the preview", { skip: skipReason }, async () => {
  const state = legacyState();
  const { user, page } = await pekiPage("e2e-stale-legacy@example.test", { state, activities: syntheticRuns() });
  const card = page.getByTestId("peki-plan-upgrade");
  const changes = [
    [() => card.getByTestId("peki-checkin-complaints").selectOption("affects_running"), () => card.getByTestId("peki-checkin-complaints").selectOption("none")],
    // A ticked stop is reported at once: unticking does not take it back, only the explicit statement ends it.
    [() => medicalStop(card).check(), async () => { await medicalStop(card).uncheck(); await confirmHealthEntry(page, "medical_advice"); }],
    [() => card.getByTestId("peki-checkin-warning").check(), async () => { await card.getByTestId("peki-checkin-warning").uncheck(); await confirmHealthEntry(page, "warning_signs"); }],
    [() => card.getByTestId("peki-checkin-recovery").selectOption("very_tired"), () => card.getByTestId("peki-checkin-recovery").selectOption("fresh")],
  ];
  await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
  for (const [change, back] of changes) {
    await card.getByTestId("peki-upgrade-open").click();
    await card.getByTestId("peki-upgrade-confirm").waitFor();
    await change();
    await previewGone(card);
    await back();
    await previewGone(card); // Going back to the earlier answer does not bring the old preview back either.
  }
  // A new preview under a medical stop is calculated by the server – and refused.
  await medicalStop(card).check();
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-upgrade-message").waitFor();
  await previewGone(card);
  assert.equal(userCalls(user, "preview").at(-1).body.readiness.medicalStop, true);
  assert.equal(userCalls(user, "confirm").length, 0);
  assert.deepEqual(storedState(user), state, "nothing was stored");
  // E12: an unremarkable check-in alone does not lift the reported stop; the user's explicit confirmation does.
  await medicalStop(card).uncheck();
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-upgrade-message").waitFor();
  await previewGone(card);
  await confirmHealthEntry(page, "medical_advice");
  // Current, unremarkable check-in → new request id; exactly this preview is confirmed.
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-upgrade-confirm").click();
  await card.getByTestId("peki-upgrade-done").waitFor();
  const previews = userCalls(user, "preview"), confirms = userCalls(user, "confirm");
  assert.equal(new Set(previews.map((call) => call.body.requestId)).size, previews.length, "every preview has its own request id");
  assert.deepEqual(confirms.map((call) => call.body.requestId), [previews.at(-1).body.requestId]);
});

test("stale preview (scientific plan): plan check and undo previews are dropped by a changed check-in", { skip: skipReason }, async () => {
  const { user, card } = await upgradedPage("e2e-stale-check@example.test");
  const upgraded = storedState(user);
  // Plan check.
  await card.getByTestId("peki-checkin-recovery").selectOption("very_tired");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-upgrade-confirm").waitFor();
  await card.getByTestId("peki-checkin-complaints").selectOption("affects_running");
  await previewGone(card);
  assert.equal(await card.getByTestId("peki-review-proposals").count(), 0, "the proposals of the earlier check are gone too");
  assert.deepEqual(storedState(user), upgraded);
  await card.getByTestId("peki-checkin-complaints").selectOption("none");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-upgrade-confirm").click();
  await card.getByTestId("peki-upgrade-done").waitFor();
  const revised = storedState(user);
  assert.notDeepEqual(revised, upgraded);
  // Undo with an unremarkable check-in restores demanding sessions; a medical stop afterwards drops that preview.
  await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
  await card.getByTestId("peki-undo-open").click();
  await card.getByTestId("peki-upgrade-confirm").waitFor();
  await medicalStop(card).check();
  await previewGone(card);
  assert.deepEqual(storedState(user), revised, "nothing was undone");
});

test("stale preview: a late answer to a request with the earlier check-in never brings the preview back (legacy and scientific)", { skip: skipReason }, async () => {
  const LATE = 1500, path = "/functions/v1/peki-scientific:preview";
  const legacy = await pekiPage("e2e-stale-late@example.test", { state: legacyState(), activities: syntheticRuns() });
  legacy.card = legacy.page.getByTestId("peki-plan-upgrade");
  const scientific = await upgradedPage("e2e-stale-late-sci@example.test");
  try {
    for (const [{ user, page, card }, first] of [[legacy, "fresh"], [scientific, "very_tired"]]) {
      const before = storedState(user), confirmed = userCalls(user, "confirm").length;
      await card.getByTestId("peki-checkin-recovery").selectOption(first);
      app.double.config.responseDelays = { [path]: [LATE] }; // only the first answer is late
      const late = page.waitForResponse((r) => r.url().includes("peki-scientific") && r.request().postDataJSON()?.action === "preview");
      await card.getByTestId("peki-upgrade-open").click();
      await medicalStop(card).check();
      const body = await (await late).json();
      assert.equal(body.status, "preview", "the late answer itself was a confirmable preview");
      await page.waitForTimeout(300);
      await previewGone(card);
      assert.equal(await page.getByTestId("peki-review-proposals").count(), 0);
      // An overtaken answer does not replace the newer one either.
      app.double.config.responseDelays = { [path]: [LATE] };
      await medicalStop(card).uncheck();
      const overtaken = page.waitForResponse((r) => r.request().postDataJSON?.()?.action === "preview" && r.request().postDataJSON().readiness?.complaints === "none" && r.request().postDataJSON().readiness?.recovery === first);
      await card.getByTestId("peki-upgrade-open").click();
      await card.getByTestId("peki-checkin-recovery").selectOption("tired");
      await card.getByTestId("peki-upgrade-open").click();
      await overtaken;
      await page.waitForTimeout(300);
      const latest = userCalls(user, "preview").at(-1).body;
      assert.equal(latest.readiness.recovery, "tired");
      if (await card.getByTestId("peki-upgrade-confirm").count()) {
        await card.getByTestId("peki-upgrade-confirm").click();
        await card.getByTestId("peki-upgrade-done").waitFor();
        assert.equal(userCalls(user, "confirm").at(-1).body.requestId, latest.requestId, "only the newest preview is confirmed");
      } else {
        assert.equal(userCalls(user, "confirm").length, confirmed);
        assert.deepEqual(storedState(user), before);
      }
    }
  } finally { app.double.config.responseDelays = {}; }
});

test("stale preview: while a confirmation is running the check-in is locked; the result shown is the stored one", { skip: skipReason }, async () => {
  const { user, page } = await pekiPage("e2e-stale-confirm@example.test", { state: legacyState(), activities: syntheticRuns() });
  const card = page.getByTestId("peki-plan-upgrade");
  await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-upgrade-confirm").waitFor();
  app.double.config.responseDelays = { "/functions/v1/peki-scientific:confirm": [1200] };
  try {
    await card.getByTestId("peki-upgrade-confirm").click();
    assert.equal(await card.getByTestId("peki-checkin-complaints").isDisabled(), true);
    assert.equal(await medicalStop(card).isDisabled(), true);
    assert.equal(await card.getByTestId("peki-upgrade-confirm").isDisabled(), true, "no second confirmation");
    await card.getByTestId("peki-upgrade-done").waitFor();
  } finally { app.double.config.responseDelays = {}; }
  assert.equal(storedState(user).plan.engineVersion, "2.1.0");
  assert.equal(userCalls(user, "confirm").length, 1);
  assert.equal(await card.getByTestId("peki-checkin-complaints").isDisabled(), false, "afterwards complaints can be reported");
  await medicalStop(card).check();
  await previewGone(card);
});

// The same rule for the plan assistant (new plan): the last step with the check-in stays visible next to the preview.
/** A new pilot plan filled in up to the last step, with a positive check-in; nothing is requested yet. */
async function builderPage(email) {
  const { user, page } = await pekiPage(email, { activities: syntheticRuns(), path: "/peki" });
  await page.getByLabel("Event name").fill("E2E stale 10k");
  await page.getByLabel("Race date").fill(localDay(70));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Current running per week (km)").fill("30");
  await page.getByRole("button", { name: "Continue" }).click();
  const runDays = page.locator("fieldset", { hasText: "Available running days" }).locator('input[type="checkbox"]');
  for (const index of [1, 3, 5, 6]) await runDays.nth(index).check();
  const checkIn = page.getByTestId("peki-builder-checkin"), capacity = page.getByTestId("peki-builder-capacity");
  const b = {
    user, page, checkIn,
    recovery: checkIn.getByLabel("How do you feel today?"), complaints: checkIn.getByLabel("Complaints"),
    stop: checkIn.getByLabel("A doctor advised me not to run"), warning: checkIn.getByTestId("peki-checkin-warning"),
    usualRecovery: capacity.locator("select").first(), limitation: capacity.locator('input[maxlength="160"]'),
    open: page.getByRole("button", { name: "Preview my plan" }), confirm: page.getByRole("button", { name: "Confirm and save plan" }), panel: page.locator(".peki-preview"),
    async gone(message) {
      assert.equal(await b.panel.count(), 0, message + ": the earlier preview is gone");
      assert.equal(await b.confirm.count(), 0, message + ": nothing can be confirmed");
    },
  };
  await b.recovery.selectOption("fresh");
  return b;
}
const PREVIEW_DELAY = "/functions/v1/peki-scientific:preview";
const previewReply = (page, match = () => true) => page.waitForResponse((r) => r.url().includes("peki-scientific") && r.request().postDataJSON()?.action === "preview" && match(r.request().postDataJSON()));

for (const [name, change, sent] of [
  ["complaints", (b) => b.complaints.selectOption("affects_running"), (body) => body.readiness.complaints === "affects_running"],
  ["a medical stop", (b) => b.stop.check(), (body) => body.readiness.medicalStop === true],
]) test(`stale preview (plan assistant): ${name} after the preview make it unconfirmable; the server refuses a new one`, { skip: skipReason }, async () => {
  const b = await builderPage(`e2e-stale-builder-${name.length}@example.test`);
  await b.open.click();
  await b.confirm.waitFor();
  await change(b);
  await b.gone(name);
  const refused = previewReply(b.page);
  await b.open.click();
  assert.equal((await (await refused).json()).status, "blocked", "calculated again by the server with the current check-in");
  await b.page.getByRole("alert").first().waitFor();
  await b.gone(name + ", new request");
  assert.ok(sent(userCalls(b.user, "preview").at(-1).body));
  assert.equal(userCalls(b.user, "confirm").length, 0);
  assert.equal(storedState(b.user), null, "nothing was stored");
});

test("stale preview (plan assistant): exhaustion, poor recovery, warning signs or a limitation drop it; only the new preview is confirmed", { skip: skipReason }, async () => {
  const b = await builderPage("e2e-stale-builder-new@example.test");
  for (const [name, change, back] of [
    ["very tired today", () => b.recovery.selectOption("very_tired"), () => b.recovery.selectOption("fresh")],
    ["warning signs", () => b.warning.check(), async () => { await b.warning.uncheck(); await confirmHealthEntry(b.page, "warning_signs"); }],
    ["poor usual recovery", () => b.usualRecovery.selectOption("very_tired"), () => b.usualRecovery.selectOption("")],
    ["limitation", () => b.limitation.fill("Knee"), () => b.limitation.fill("")],
  ]) {
    await b.open.click();
    await b.confirm.waitFor();
    await change();
    await b.gone(name);
    await back();
    await b.gone(name + ", earlier answer again");
  }
  await b.recovery.selectOption("tired");
  await b.open.click();
  await b.confirm.click();
  await b.page.getByText("New plan saved. Your previous version remains in history.").waitFor();
  const previews = userCalls(b.user, "preview"), confirms = userCalls(b.user, "confirm");
  assert.equal(new Set(previews.map((call) => call.body.requestId)).size, previews.length, "every preview has its own request id");
  assert.equal(previews.at(-1).body.readiness.recovery, "tired");
  assert.deepEqual(confirms.map((call) => call.body.requestId), [previews.at(-1).body.requestId]);
  assert.equal(storedState(b.user).plan.engineVersion, "2.1.0");
  assert.equal(saveCalls().filter((call) => call.userId === b.user.id).length, 0, "never the generic save path");
});

test("stale preview (plan assistant): a late answer to an earlier request never shows its preview", { skip: skipReason }, async () => {
  const b = await builderPage("e2e-stale-builder-late@example.test");
  try {
    let late = previewReply(b.page);
    app.double.config.responseDelays = { [PREVIEW_DELAY]: [1500] };
    await b.open.click();
    await b.stop.check();
    assert.equal((await (await late).json()).status, "preview", "the late answer itself was a confirmable preview");
    await b.page.waitForTimeout(300);
    await b.gone("medical stop during the request");
    // Overtaken by a newer request with the current check-in: only that one may be confirmed.
    await b.stop.uncheck();
    await confirmHealthEntry(b.page, "medical_advice");
    app.double.config.responseDelays = { [PREVIEW_DELAY]: [1500] };
    late = previewReply(b.page, (body) => body.readiness?.recovery === "fresh");
    await b.open.click();
    await b.recovery.selectOption("tired");
    await b.open.click();
    await b.confirm.waitFor();
    await late;
    await b.page.waitForTimeout(300);
    await b.confirm.click();
    await b.page.getByText("New plan saved. Your previous version remains in history.").waitFor();
    const latest = userCalls(b.user, "preview").at(-1).body;
    assert.equal(latest.readiness.recovery, "tired");
    assert.deepEqual(userCalls(b.user, "confirm").map((call) => call.body.requestId), [latest.requestId]);
  } finally { app.double.config.responseDelays = {}; }
});

test("stale preview (plan assistant): while a confirmation is running the check-in is locked and no new preview can start", { skip: skipReason }, async () => {
  const b = await builderPage("e2e-stale-builder-confirm@example.test");
  await b.open.click();
  await b.confirm.waitFor();
  app.double.config.responseDelays = { "/functions/v1/peki-scientific:confirm": [1200] };
  try {
    await b.confirm.click();
    for (const field of [b.recovery, b.complaints, b.stop, b.warning, b.usualRecovery, b.limitation, b.open]) assert.equal(await field.isDisabled(), true);
    await b.page.getByText("New plan saved. Your previous version remains in history.").waitFor();
  } finally { app.double.config.responseDelays = {}; }
  assert.equal(userCalls(b.user, "confirm").length, 1);
  assert.equal(userCalls(b.user, "preview").length, 1);
  assert.equal(storedState(b.user).plan.engineVersion, "2.1.0");
});

// ---------------------------------------------------------------------------------------------------------------
// Safety corrections E10–E12: a saved stop, fever, pain after a run, the way back, both languages on a phone.
// ---------------------------------------------------------------------------------------------------------------
test("E12: a ticked warning sign is saved without a preview, survives a reload, blocks CP and Home and ends only by confirmation", { skip: skipReason }, async () => {
  const { user, page, card } = await upgradedPage("e2e-health-stop@example.test");
  const plan = storedState(user);
  await card.getByTestId("peki-checkin-warning").check();
  const alert = card.getByTestId("peki-checkin-alert");
  assert.match(await alert.textContent(), /144 in Switzerland or 112 in Europe/, "shown at once");
  await page.getByTestId("peki-health-warning_signs").waitFor();
  await page.goto("/");
  await page.getByTestId("home-training-paused").waitFor();
  assert.equal(await page.getByTestId("home-next-cta").count(), 0, "no training call to action on Home");
  await page.goto("/peki?view=plan");
  await page.getByTestId("peki-health-warning_signs").waitFor();
  await page.getByTestId("peki-cta-blocked").waitFor({ state: "attached" });
  // An ordinary, unremarkable check-in changes nothing.
  await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-safety-overlay").waitFor();
  assert.equal(await card.getByTestId("peki-plan-upgrade-preview").count(), 0);
  assert.equal(await page.getByTestId("peki-health-warning_signs").count(), 1);
  // A manipulated client reaches neither the tables' functions nor a confirmation without the statement.
  const status = await directCall(page, "/rest/v1/rpc/peki_health_status", {}), reportedAt = status.json.open[0].reportedAt;
  assert.equal((await directCall(page, "/rest/v1/rpc/peki_health_confirm", { p_user_id: user.id, p_kind: "warning_signs", p_reported_at: reportedAt })).status, 401);
  for (const body of [{ reportedAt }, { reportedAt, confirmed: false }, { reportedAt: "2020-01-01T00:00:00Z", confirmed: true }]) {
    assert.notEqual((await directCall(page, "/functions/v1/peki-scientific", { action: "health_confirm", clientEngine: "2.1.0", kind: "warning_signs", ...body })).status, 200);
  }
  const entry = page.getByTestId("peki-health-warning_signs");
  assert.equal(await entry.getByTestId("peki-health-confirm-warning_signs").isDisabled(), true, "needs the statement");
  await page.getByText("This is no medical clearance by the app.", { exact: false }).waitFor();
  await confirmHealthEntry(page, "warning_signs");
  assert.deepEqual(storedState(user), plan, "the plan itself never changed");
  // Afterwards only easy running is offered: a demanding next session stays blocked, an easy one may start.
  const next = allWorkouts(plan).filter((w) => w.status === "planned" && w.date >= localDay(0)).sort((a, b) => a.date.localeCompare(b.date))[0];
  await page.goto("/");
  if (isDemandingUnit(next)) await page.getByTestId("home-training-paused").waitFor();
  else await page.getByTestId("home-next-cta").waitFor();
});

test("E11/pain: fever and pain that affected a run pause training until the user confirms", { skip: skipReason }, async () => {
  const { user, page, card } = await upgradedPage("e2e-health-fever@example.test");
  await card.getByTestId("peki-checkin-illness").selectOption("systemic");
  await card.getByTestId("peki-upgrade-open").click();
  await page.getByTestId("peki-health-illness").waitFor();
  assert.match(await page.getByTestId("peki-cta-blocked").textContent(), /do not run with a fever/);
  await card.getByTestId("peki-checkin-illness").selectOption("none");
  await confirmHealthEntry(page, "illness");
  // Feedback of a run: pain affected it → the page saves the entry by itself.
  const state = storedState(user), open = allWorkouts(state).find((w) => w.status === "planned" && w.date >= localDay(0));
  Object.assign(open, { status: "completed", feedback: { rpe: 5, recovery: "normal", pain: "affects_workout", savedAt: new Date().toISOString() } });
  app.double.setCoachState(user, state);
  await page.reload();
  await page.getByTestId("peki-health-pain").waitFor();
  assert.match(await page.getByTestId("peki-cta-blocked").textContent(), /No further runs/);
});

const CHECKIN = "/functions/v1/peki-scientific:checkin", STATUS = "/rest/v1/rpc/peki_health_status";
const until = async (check, message) => { for (let i = 0; i < 100; i += 1) { if (check()) return; await new Promise((done) => setTimeout(done, 50)); } assert.fail(message); };

test("P1: a ticked warning sign is sent without a delay; until the server confirms it, this device is locked and nothing claims an account-wide stop", { skip: skipReason }, async () => {
  const { user, page } = await pekiPage("e2e-health-now@example.test", { state: legacyState(), activities: syntheticRuns() });
  const card = page.getByTestId("peki-plan-upgrade");
  await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-upgrade-confirm").waitFor();
  app.double.config.delays = { [CHECKIN]: 2000 }; // the report is on its way, the server has not saved it yet
  try {
    const ticked = Date.now();
    await card.getByTestId("peki-checkin-warning").check();
    await until(() => userCalls(user, "checkin").length === 1, "report sent");
    assert.ok(userCalls(user, "checkin")[0].at - ticked < 1000, "no artificial delay");
    await previewGone(card);
    const pending = page.locator('[data-testid="peki-pending-stop"][data-delivery="sending"]');
    assert.match(await pending.textContent(), /locked on this device.*whole account only once the server confirms/);
    assert.deepEqual(app.double.scientific.health(user.id).open, [], "not saved yet");
    assert.equal(await page.getByTestId("peki-health").count(), 0, "no claim of a saved stop");
    assert.equal(await card.getByTestId("peki-upgrade-open").isDisabled(), true);
    await card.getByTestId("peki-checkin-warning").uncheck(); // no way to take it back
    await page.getByTestId("peki-health-warning_signs").getByText("Saved on the server").waitFor();
    await pending.waitFor({ state: "detached" });
  } finally { app.double.config.delays = {}; }
  assert.equal(app.double.scientific.health(user.id).open.length, 1);
  assert.equal(userCalls(user, "checkin").length, 1);
  assert.equal(userCalls(user, "confirm").length, 0);
});

test("P1: two devices and two tabs: a preview opened before the report cannot be confirmed anywhere", { skip: skipReason }, async () => {
  const state = legacyState();
  const { user, context, page } = await pekiPage("e2e-health-tabs@example.test", { state, activities: syntheticRuns() });
  const other = await app.newContext({ user }); openContexts.push(other);
  const tab = await context.newPage(), device = await other.newPage();
  for (const p of [tab, device]) {
    await p.goto("/peki?view=plan");
    const card = p.getByTestId("peki-plan-upgrade");
    await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
    await card.getByTestId("peki-upgrade-open").click();
    await card.getByTestId("peki-upgrade-confirm").waitFor();
  }
  app.double.config.delays = { [CHECKIN]: 1200 };
  try {
    await page.getByTestId("peki-plan-upgrade").getByTestId("peki-checkin-warning").check();
    // Same browser: the second tab is locked while the report is still on its way.
    await tab.getByTestId("peki-pending-stop").waitFor();
    await previewGone(tab.getByTestId("peki-plan-upgrade"));
    await tab.getByTestId("peki-health-warning_signs").waitFor();
  } finally { app.double.config.delays = {}; }
  // Other device: it still shows the old preview; the server refuses it.
  const card = device.getByTestId("peki-plan-upgrade");
  await card.getByTestId("peki-upgrade-confirm").click();
  await device.getByText("Your health information changed. Open the preview again.").first().waitFor();
  await previewGone(card);
  assert.deepEqual(storedState(user), state, "nothing was stored");
});

test("P2: a lost connection keeps the stop on this device, survives a reload and is delivered by a harmless repetition", { skip: skipReason }, async () => {
  const { user, page, card } = await upgradedPage("e2e-health-offline@example.test");
  app.double.config.networkErrors = { [CHECKIN]: (id) => id === user.id };
  const failed = page.locator('[data-testid="peki-pending-stop"][data-delivery="failed"]');
  try {
    await card.getByTestId("peki-checkin-warning").check();
    await failed.waitFor();
    assert.match(await page.getByTestId("peki-cta-blocked").textContent(), /Do not run/);
    await page.reload(); // as after closing and reopening the app: sent again, still no connection
    await failed.waitFor();
    assert.equal(await card.getByTestId("peki-upgrade-open").isDisabled(), true);
    await page.goto("/");
    await page.getByTestId("home-training-paused").waitFor();
    assert.equal(await page.getByTestId("home-next-cta").count(), 0);
    await page.goto("/peki?view=plan");
    await failed.waitFor();
    assert.deepEqual(app.double.scientific.health(user.id).open, []);
    // The server saves the report but its answer is lost: the next attempt carries the same id.
    app.double.config.networkErrors = {};
    app.double.config.responseDelays = { [CHECKIN]: [20_000] };
    await page.getByTestId("peki-pending-stop-retry").click();
    await until(() => app.double.scientific.health(user.id).open.length === 1, "saved");
    const saved = app.double.scientific.health(user.id);
    app.double.config.responseDelays = {};
    await page.reload();
    await page.getByTestId("peki-health-warning_signs").waitFor();
    await failed.waitFor({ state: "detached" });
    await page.getByTestId("peki-pending-stop").waitFor({ state: "detached" });
    assert.deepEqual(app.double.scientific.health(user.id), saved, "the repetition changed nothing");
    assert.equal(new Set(userCalls(user, "checkin").map((call) => call.body.reportId)).size, 1);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes("pending-stop")).length), 0, "nothing stays on the device");
    await confirmHealthEntry(page, "warning_signs");
  } finally { app.double.config.networkErrors = {}; app.double.config.responseDelays = {}; }
});

test("P1: pilot access withdrawn between the tick and the server: the unsaved stop stays locked on this device until it is saved", { skip: skipReason }, async () => {
  const { user, page } = await pekiPage("e2e-health-withdrawn@example.test", { state: legacyState(), activities: syntheticRuns() });
  const refused = page.locator('[data-testid="peki-pending-stop"][data-delivery="refused"]');
  const kept = () => page.evaluate(() => Object.entries(localStorage).filter(([key]) => key.includes("pending-stop")).map(([, value]) => JSON.parse(value).id));
  const checkins = () => userCalls(user, "checkin");
  const card = page.getByTestId("peki-plan-upgrade");
  await card.waitFor();
  app.double.scientific.setGrant(user.id, false); // the page still shows the check-in, the server no longer accepts it
  await card.getByTestId("peki-checkin-warning").check();
  await until(() => checkins().length === 1, "report sent");
  await page.waitForTimeout(500);
  assert.equal((await kept()).length, 1, "the refused report and its lock are kept");
  await refused.waitFor();
  assert.match(await refused.textContent(), /Do not run.*not saved.*stays locked on this device/);
  const [id] = await kept();
  assert.equal(id, checkins()[0].body.reportId, "the report is kept");
  assert.match(await page.getByTestId("peki-cta-blocked").textContent(), /Do not run/);
  await page.waitForTimeout(1500);
  assert.equal(checkins().length, 1, "no automatic retry loop");
  // The user can repeat it; another refusal changes nothing.
  await page.getByTestId("peki-pending-stop-retry").click();
  await until(() => checkins().length === 2, "sent again");
  await refused.waitFor();
  // Reopening Coach Peki and Home: still locked, one attempt each, no legacy plan can be created.
  await page.reload();
  await refused.waitFor();
  assert.equal(await (await legacyBuilder(page)).isDisabled(), true);
  await page.goto("/");
  await page.getByTestId("home-training-paused").waitFor();
  assert.equal(await page.getByTestId("home-next-cta").count(), 0);
  await page.waitForTimeout(1000);
  assert.ok(checkins().length <= 4, `one attempt per opening, not ${checkins().length}`);
  assert.deepEqual(await kept(), [id]);
  assert.deepEqual(app.double.scientific.health(user.id).open, [], "the server has not saved it");
  // Access restored: the same report is saved, and only then the local entry disappears.
  app.double.scientific.setGrant(user.id, true);
  await page.goto("/peki?view=plan");
  await page.getByTestId("peki-health-warning_signs").waitFor();
  await page.getByTestId("peki-pending-stop").waitFor({ state: "detached" });
  assert.deepEqual(await kept(), []);
  assert.equal(app.double.scientific.health(user.id).open.length, 1);
  assert.equal(new Set(checkins().map((call) => call.body.reportId)).size, 1);
});

/** Opens the plan assistant of a saved legacy plan at its last step. */
async function legacyBuilder(page) {
  await page.getByRole("button", { name: "Edit event / preview a replacement" }).click();
  for (let i = 0; i < 2; i += 1) await page.getByRole("button", { name: "Continue" }).click();
  return page.getByRole("button", { name: "Preview my plan" });
}
test("P2: legacy plan creation tells loading, unreadable, stopped and clear apart and creates a plan only when clear", { skip: skipReason }, async () => {
  const state = legacyState();
  const { user, page } = await pekiPage("e2e-health-legacy-create@example.test", { state, access: "none" });
  const gate = (name) => page.locator(`[data-testid="peki-health-gate"][data-gate="${name}"]`);
  try {
    app.double.config.delays = { [STATUS]: 4000 };
    app.double.config.healthStatusError = true;
    await page.reload();
    const create = await legacyBuilder(page);
    await gate("loading").waitFor();
    assert.equal(await create.isDisabled(), true);
    await gate("unknown").waitFor();
    assert.equal(await create.isDisabled(), true);
    assert.equal(await page.locator(".peki-preview").count(), 0);
    app.double.config.delays = {};
    app.double.scientific.reportHealth(user.id, ["warning_signs"]);
    app.double.config.healthStatusError = false;
    await page.getByTestId("peki-health-gate-retry").click();
    await gate("stopped").waitFor();
    assert.equal(await create.isDisabled(), true);
    // The existing plan stays readable, and a manipulated client cannot store a new one.
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.getByTestId("cp-plan-summary").waitFor();
    const next = { schemaVersion: 1, history: [state.plan], plan: generatePekiPlan({ ...state.plan.profile, eventName: "Bypass", today: localDay(0) }) };
    const saved = await directCall(page, "/rest/v1/rpc/peki_save_coach_state", { p_state: next, p_expected_state: state });
    assert.deepEqual([saved.status, saved.json.message], [400, "medical_stop"]);
    assert.deepEqual(storedState(user), state);
    // After the explicit statement the legacy engine works as before.
    await confirmHealthEntry(page, "warning_signs");
    const again = await legacyBuilder(page);
    assert.equal(await gate("stopped").count(), 0);
    await again.click();
    // A report from another device between preview and confirmation: the database refuses the save.
    app.double.scientific.reportHealth(user.id, ["illness"]);
    await page.getByRole("button", { name: "Confirm and save plan" }).click();
    await page.getByText("Not saved: training is paused because of a health report.").waitFor();
    assert.deepEqual(storedState(user), state);
  } finally { app.double.config.delays = {}; app.double.config.healthStatusError = false; }
});

test("P1: the legacy automation neither runs nor suggests anything under a stop, is refused for a manipulated request and resumes afterwards", { skip: skipReason }, async () => {
  const state = legacyState();
  state.plan.profile.automaticAdaptationEnabled = true;
  const adjusted = structuredClone(state);
  adjusted.plan.adjustments = [{ id: "adj-1", createdAt: new Date().toISOString(), reason: "e2e", change: "e2e" }];
  Object.assign(app.double.config, { pekiServerEnabled: true, pekiEvaluateState: adjusted });
  const evaluations = (user) => callsTo(app.double, "/functions/v1/peki-adaptive").filter((call) => call.userId === user.id && call.body?.action === "evaluate").length;
  try {
    const user = app.double.addUser({ email: "e2e-health-legacy-auto@example.test" });
    app.double.setCoachState(user, state);
    app.double.scientific.reportHealth(user.id, ["warning_signs"]);
    const context = await app.newContext({ user }); openContexts.push(context);
    const page = await context.newPage();
    await page.goto("/peki?view=adaptive");
    const section = page.getByTestId("peki-adaptive-preview");
    await section.getByText("your plan is not adjusted automatically until the pause has ended").waitFor();
    assert.equal(await section.getByTestId("peki-adaptive-proposal").count(), 0);
    assert.equal(evaluations(user), 0);
    const direct = await directCall(page, "/functions/v1/peki-adaptive", { action: "evaluate", trigger: "app_open" });
    assert.deepEqual(direct.json, { status: "health_stop" });
    assert.deepEqual(storedState(user), state, "plan, history and settings are untouched");
    await confirmHealthEntry(page, "warning_signs");
    await section.getByText("A future workout was adjusted automatically.").waitFor();
    assert.equal(evaluations(user), 2, "one refused direct call, one regular review");
  } finally { Object.assign(app.double.config, { pekiServerEnabled: false, pekiEvaluateState: null }); }
});

for (const [language, words] of [["en", [/call emergency services/, /Training paused/, /does not replace medical advice/]], ["de-CH", [/Ruf sofort den Notruf an, 144 in der Schweiz/, /Training pausiert/, /ersetzt keine ärztliche Beratung/]]]) {
  test(`safety texts on a phone (${language}): first-start note, check-in, stop and confirmation fit without overflow`, { skip: skipReason }, async () => {
    const phone = { locale: language, viewport: { width: 360, height: 740 } };
    const { user, page } = await pekiPage(`e2e-health-phone-${language}@example.test`, { state: legacyState(), activities: syntheticRuns(), ...phone });
    const card = page.getByTestId("peki-plan-upgrade");
    const fits = async (locator, label) => {
      await locator.scrollIntoViewIfNeeded();
      const box = await locator.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= 360.5, label + JSON.stringify(box));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), label + ": no horizontal scrolling");
    };
    await card.getByTestId("peki-checkin-warning").check();
    const alert = card.getByTestId("peki-checkin-alert");
    assert.match(await alert.textContent(), words[0]);
    await fits(card.getByTestId("peki-checkin-illness"), "illness");
    // No field or text is wider than the card it sits in.
    const wide = await card.getByTestId("peki-checkin").evaluate((form) => [form, ...form.querySelectorAll("*")].filter((el) => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && el.tagName !== "SELECT" || el.getBoundingClientRect().right > form.parentElement.getBoundingClientRect().right).map((el) => el.outerHTML.slice(0, 80)));
    assert.deepEqual(wide, []);
    await fits(alert, "alert");
    if (process.env.E2E_SHOTS) await card.screenshot({ path: `${process.env.E2E_SHOTS}/checkin-${language}.png` });
    // Connection lost: the notice about the unconfirmed report fits as well and says what applies where.
    const pending = await pekiPage(`e2e-health-pending-${language}@example.test`, { state: legacyState(), activities: syntheticRuns(), ...phone });
    app.double.config.networkErrors = { [CHECKIN]: (id) => id === pending.user.id };
    try {
      await pending.page.getByTestId("peki-plan-upgrade").getByTestId("peki-checkin-warning").check();
      const notice = pending.page.locator('[data-testid="peki-pending-stop"][data-delivery="failed"]');
      await notice.waitFor();
      assert.match(await notice.textContent(), language === "en" ? /Not saved on the server yet.*not yet on your other devices/ : /Noch nicht auf dem Server gespeichert.*auf anderen Geräten noch nicht/);
      await notice.scrollIntoViewIfNeeded();
      const box = await notice.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= 360.5 && await pending.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), JSON.stringify(box));
      if (process.env.E2E_SHOTS) await pending.page.screenshot({ path: `${process.env.E2E_SHOTS}/pending-${language}.png` });
    } finally { app.double.config.networkErrors = {}; }
    const health = page.getByTestId("peki-health");
    await health.waitFor();
    assert.match(await health.textContent(), words[1]);
    await fits(health, "health card");
    if (process.env.E2E_SHOTS) await health.screenshot({ path: `${process.env.E2E_SHOTS}/health-${language}.png` });
    // First start without a plan.
    const first = await pekiPage(`e2e-health-first-${language}@example.test`, { access: "none", path: "/peki", ...phone });
    assert.match(await first.page.getByTestId("peki-health-notice").first().textContent(), words[2]);
    assert.equal(storedState(user).plan.engineVersion.startsWith("1."), true, "nothing was changed");
  });
}

test("preview-only access: all weeks of a test plan are visible, nothing can be confirmed and nothing changes; withdrawal works at once", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-look-only@example.test" });
  app.double.setCoachState(user, legacyState());
  for (const row of syntheticRuns()) app.double.db.activities.push({ user_id: user.id, ...row });
  app.double.scientific.setPreviewOnly(user, true); // no grant, no opt-in, global mode stays off
  const own = () => JSON.stringify([storedState(user), ...["activities", "experience_transactions", "user_progress", "garmin_activity_imports", "peki_activity_links"].map((table) => app.double.db[table].filter((row) => row.user_id === user.id)),
    app.double.scientific.previews(user.id), app.double.scientific.health(user.id), app.double.scientific.accessOf(user.id)]);
  const context = await app.newContext({ user, locale: "de-CH", viewport: { width: 375, height: 800 } });
  openContexts.push(context);
  const page = await context.newPage();
  await page.goto("/peki?view=plan");
  const card = page.getByTestId("peki-read-only");
  await card.waitFor();
  const before = own(), saves = saveCalls().length;
  assert.equal(await page.getByTestId("peki-pilot-card").count(), 0, "no pilot invitation");
  assert.equal(await page.getByTestId("peki-plan-upgrade").count(), 0, "no update of the saved plan");
  await page.getByTestId("peki-read-only-open").click();
  const shown = page.getByTestId("peki-read-only-plan");
  await shown.waitFor();
  await shown.getByText("Unverbindlicher Testplan – nicht gespeichert").waitFor();
  const request = scientificCalls("preview").filter((call) => call.userId === user.id).at(-1).body;
  const { json } = await directCall(page, "/functions/v1/peki-scientific", request);
  assert.equal(await shown.locator("section").count(), json.plan.weeks.length, "every week");
  // Time and distance everywhere: whole plan, every week and every session; distances are marked as estimates.
  const figures = async () => {
    assert.match(await shown.getByTestId("peki-plan-totals").innerText(), /Gesamter Plan[\s\S]*Einheiten · \d+ h \d\d min \(≈ [\d.]+ km\)[\s\S]*Umfangreichste Woche[\s\S]*Längster Lauf/);
    for (const line of await shown.getByTestId("peki-week-figures").allTextContents()) assert.match(line, /^(Keine Laufeinheit|\d+ Einheiten · (\d+ h )?\d+ min · ≈ [\d.]+ km)/);
    for (const line of await shown.locator("section li > details > summary").allTextContents()) if (!/: Wettkampf$/.test(line)) assert.match(line, /(min · ≈ [\d.]+ km|≈ [\d.]+ km · ≈ .*min)$/);
  };
  await figures();
  assert.equal(await shown.locator("li > details").count(), json.plan.weeks.flatMap((w) => w.workouts).length, "every session");
  await shown.locator("li > details > summary").first().click();
  await shown.getByTestId("peki-workout-steps").first().waitFor();
  const choices = ["Grundplan", "Simulation – optimaler Verlauf", "Simulation – realistischer Verlauf", "Simulation – Trainingspause"];
  assert.deepEqual(await card.getByRole("button").allTextContents(), [...choices, "Testplan ansehen", "Testplan schliessen"], "no confirmation");
  // Simulations: another choice takes the shown plan away; every week and session opens like in the test plan.
  for (const [name, scenario] of [[choices[1], "optimal"], [choices[2], "realistic"], [choices[3], "break"]]) {
    await card.getByRole("button", { name }).click();
    assert.equal(await shown.count(), 0, "the earlier plan is gone");
    await page.getByTestId("peki-read-only-open").click();
    await shown.waitFor();
    await shown.getByText("Hypothetische Simulation – nicht gespeichert, kein freigegebener Trainingsplan").waitFor();
    assert.equal(await shown.getByTestId("peki-simulation").getAttribute("data-scenario"), scenario);
    const sections = await shown.locator("section").count();
    assert.ok(sections >= 8);
    assert.equal(await shown.getByTestId("peki-simulation-weeks").locator("> li").count(), sections, "one line per week");
    await figures();
    await shown.getByText("Grundlage und Zieleinschätzung").click();
    assert.match(await shown.getByTestId("peki-development-info").innerText(), /aus deinen aufgezeichneten Läufen[\s\S]*Tempogrundlage[\s\S]*Schätzungen sind keine Garantie/);
    await shown.getByText("Wochenverlauf und Anpassungen").click();
    await shown.locator("section li > details > summary").first().click();
    await shown.getByTestId("peki-workout-steps").first().waitFor();
    assert.deepEqual(await card.getByRole("button").allTextContents(), [...choices, "Simulation berechnen", "Simulation schliessen"], "no confirmation");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal overflow");
    if (process.env.E2E_SHOTS) await card.screenshot({ path: `${process.env.E2E_SHOTS}/simulation-${scenario}.png` });
  }
  // One calculation at a time: no second request by a double click, by another choice while one is running, or for a shown result.
  const asked = () => scientificCalls("preview").filter((call) => call.userId === user.id).length, open = page.getByTestId("peki-read-only-open"), count = asked();
  assert.ok(await open.isDisabled(), "the shown result is not calculated again");
  app.double.config.delays = { "/functions/v1/peki-scientific:preview": 1500 };
  try {
    await card.getByRole("button", { name: choices[1] }).click();
    await open.evaluate((button) => { button.click(); button.click(); });
    await card.getByRole("button", { name: choices[2] }).click();
    assert.ok(await open.isDisabled(), "waits for the running calculation");
    await open.evaluate((button) => button.click());
    await page.waitForFunction(() => !document.querySelector('[data-testid="peki-read-only-open"]').disabled);
    assert.equal(await shown.count(), 0, "the late answer belongs to the earlier choice");
  } finally { app.double.config.delays = {}; }
  assert.equal(asked(), count + 1);
  // Refused as a whole and explained; a preparation without a long run says so.
  const answer = async (status, body) => { await page.route("**/functions/v1/peki-scientific", (route) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) })); await open.click(); };
  await answer(422, { error: "simulation_too_long", weeks: 25, maxWeeks: 20 });
  await card.getByText("Bis zum Wettkampf sind es noch 25 Wochen. Eine Simulation rechnet höchstens 20 Wochen", { exact: false }).waitFor();
  assert.equal(await shown.count(), 0);
  await page.unroute("**/functions/v1/peki-scientific");
  const real = (await directCall(page, "/functions/v1/peki-scientific", { ...request, simulation: "realistic" })).json;
  await answer(200, { ...real, simulation: { ...real.simulation, summary: { ...real.simulation.summary, firstLongMinutes: null, longestLongMinutes: null } } });
  await shown.getByText("Kein langer Lauf geplant").waitFor();
  await page.unroute("**/functions/v1/peki-scientific");
  assert.equal(own(), before, "nothing simulated is stored");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal overflow");
  // Manipulated requests: direct confirmation, joining the pilot and other plan changes.
  const engine = { clientEngine: request.clientEngine };
  for (const body of [{ action: "confirm", requestId: request.requestId, ...engine }, { action: "preview", kind: "upgrade", requestId: "e2e-look-0001", ...engine }])
    assert.deepEqual((await directCall(page, "/functions/v1/peki-scientific", body)).json.error, "preview_only");
  assert.ok((await directCall(page, "/rest/v1/rpc/peki_scientific_set_opt_in", { p_opt_in: true })).status >= 400);
  assert.equal(own(), before, "plan, history, activities, EXP, level, Garmin data and links unchanged");
  assert.equal(saveCalls().length, saves);
  // Withdrawn while the page is open: the next request is refused and the card disappears.
  app.double.scientific.setPreviewOnly(user, false);
  await page.getByTestId("peki-read-only-close").click();
  await page.getByTestId("peki-read-only-open").click();
  await card.waitFor({ state: "detached" });
  assert.equal((await directCall(page, "/functions/v1/peki-scientific", { action: "confirm", requestId: request.requestId, ...engine })).json.error, "not_enabled");
  assert.equal(own(), before);
});

test("development plan (stage 4, only stored here for the display): time, distance, ranges per part; its review stays locked", { skip: skipReason }, async () => {
  const profile = { eventName: "E2E Marathon", eventDate: localDay(112), distanceKm: 42.195, goalTimeMinutes: 260, experience: "experienced", trainingDays: [0, 2, 3, 5], longRunDay: 0, currentWeeklyKm: 40, recentLongestKm: 18,
    trainingYears: 5, raceExperience: "hm", performanceResults: [{ distanceKm: 21.0975, timeMinutes: 122, date: localDay(-20), kind: "race_best", source: "self_reported" }] };
  const activities = syntheticRuns().map((r) => ({ id: r.id, type: "running", date: r.activity_date, duration: r.duration, distance: r.distance_km, source: "screenshot", validationStatus: "user_confirmed" }));
  const result = generateScientificPlan({ profile, activities, now: new Date().toISOString(), context: TEST_ONLY_CONTEXT, planId: "00000000-0000-4000-8000-0000000000e4", development: { history: activities } });
  assert.equal(result.status, "planCandidate");
  const { page } = await pekiPage("e2e-sci-dev@example.test", { state: { schemaVersion: 1, plan: result.plan, history: [] }, activities: syntheticRuns(), locale: "de-CH", viewport: { width: 390, height: 844 } });
  await page.getByTestId("peki-plan-totals").waitFor();
  const summary = page.getByTestId("cp-plan-summary");
  await summary.getByText("Grundlage und Zieleinschätzung").click();
  assert.match(await summary.getByTestId("peki-development-info").innerText(), /Zielzeit[\s\S]*Schätzung heute[\s\S]*Umfang und langer Lauf/);
  const interval = result.plan.weeks.find((w) => w.workouts.some((x) => x.scientific?.templateId === "W25" || x.scientific?.templateId === "W28"));
  for (let i = result.plan.weeks[0].number; i < interval.number; i += 1) await page.getByRole("button", { name: "Nächste Woche" }).click();
  assert.match(await page.locator("#peki-week-view").getByTestId("peki-week-overview").innerText(), /Geplant\s+\d+ Einheiten · .* min[\s\S]*Geschätzt\s+≈ [\d.]+ km[\s\S]*Langer Lauf\s+\S[\s\S]*min zügig \(\d+ % der Woche\)/);
  for (const row of await page.locator("#peki-week-view .peki-workout-row").all()) await row.click();
  assert.match(await page.getByTestId("peki-workout-steps").allInnerTexts().then((x) => x.join("\n")), /\d × [\s\S]*min\/km/);
  assert.doesNotMatch(await page.locator("#peki-week-view").innerText(), /\d\.\d{3}|easy run|Long run|Easy,/, "rounded and in German");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal overflow");
  if (process.env.E2E_SHOTS) { await page.locator("#peki-week-view").screenshot({ path: `${process.env.E2E_SHOTS}/dev-week.png` }); await summary.screenshot({ path: `${process.env.E2E_SHOTS}/dev-summary.png` }); }
  await page.getByTestId("peki-development-open").click();
  await page.getByText("Die neue Trainingslogik ist noch nicht freigegeben.").waitFor();
});
test("development plan (stage 4, only stored here for the display): the optional question about the fast parts", { skip: skipReason }, async () => {
  const profile = { eventName: "E2E Marathon", eventDate: localDay(112), distanceKm: 42.195, goalTimeMinutes: 260, experience: "experienced", trainingDays: [0, 2, 3, 5], longRunDay: 0, currentWeeklyKm: 40, recentLongestKm: 18,
    trainingYears: 5, raceExperience: "hm", performanceResults: [{ distanceKm: 21.0975, timeMinutes: 122, date: localDay(-20), kind: "race_best", source: "self_reported" }] };
  const activities = syntheticRuns().map((r) => ({ id: r.id, type: "running", date: r.activity_date, duration: r.duration, distance: r.distance_km, source: "screenshot", validationStatus: "user_confirmed" }));
  const { plan } = generateScientificPlan({ profile, activities, now: new Date().toISOString(), context: TEST_ONLY_CONTEXT, planId: "00000000-0000-4000-8000-0000000000e5", development: { history: activities } });
  const { user, page } = await pekiPage("e2e-sci-dev-quality@example.test", { state: { schemaVersion: 1, plan, history: [] }, activities: syntheticRuns(), locale: "de-CH", viewport: { width: 390, height: 844 } });
  const week = plan.weeks.find((w) => w.workouts.some((x) => x.scientific?.templateId === "W25")), unit = week.workouts.find((x) => x.scientific?.templateId === "W25"), index = week.workouts.indexOf(unit), reps = unit.scientific.segments.filter((s) => s.part === "work").length;
  await page.getByTestId("peki-plan-totals").waitFor();
  for (let i = plan.weeks[0].number; i < week.number; i += 1) await page.getByRole("button", { name: "Nächste Woche" }).click();
  const rows = page.locator("#peki-week-view .peki-day-workout"), easy = week.workouts.findIndex((x) => x.kind === "easy" && !x.scientific.qualityWorkSeconds);
  // An easy run asks nothing about fast parts.
  await rows.nth(easy).locator("summary").click(); await rows.nth(easy).locator(".cp-mini-button").click();
  await page.getByTestId("peki-feedback-rpe").waitFor(); assert.equal(await page.getByTestId("peki-feedback-quality").count(), 0);
  await page.getByRole("button", { name: "Schliessen" }).click();
  await rows.nth(index).locator("summary").click(); await rows.nth(index).locator(".cp-mini-button").click();
  const question = page.getByTestId("peki-feedback-quality");
  assert.match(await question.innerText(), new RegExp(`Freiwillig[\\s\\S]*${reps} × \\d+ m`));
  assert.equal(await page.getByTestId("peki-quality-details").count(), 0);
  await question.getByRole("button", { name: "Anders" }).click();
  const more = page.getByTestId("peki-quality-reps").getByRole("button", { name: "Wiederholungen: mehr" });
  await more.click(); await more.click();
  assert.equal(await page.getByTestId("peki-quality-reps").locator("output").innerText(), String(reps + 2));
  // A pace is only saved when it was chosen, and the choice can be taken back.
  const pace = page.getByTestId("peki-quality-pace"), faster = pace.getByRole("button", { name: "schneller als geplant" });
  assert.equal(await pace.locator('[aria-pressed="true"]').count(), 0);
  await faster.click(); await faster.click(); assert.equal(await pace.locator('[aria-pressed="true"]').count(), 0);
  await faster.click();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal overflow");
  if (process.env.E2E_SHOTS) await page.locator(".activity-modal").screenshot({ path: `${process.env.E2E_SHOTS}/dev-quality.png` });
  // Effort, pain and recovery stay the only required answers.
  await page.getByTestId("peki-feedback-rpe").getByRole("button", { name: "4", exact: true }).click();
  await page.getByTestId("peki-feedback-pain").getByRole("button").first().click(); await page.getByTestId("peki-feedback-recovery").getByRole("button").nth(1).click();
  await page.locator(".activity-modal button[type=submit]").click();
  const recognised = page.getByTestId("peki-quality-recognised"); await recognised.waitFor();
  assert.match(await recognised.innerText(), new RegExp(`${reps + 2} × \\d+ m \\(geplant ${reps} × \\d+ m\\), schneller als geplant · deine Angabe\\. Ohne zugeordneten Lauf`));
  assert.deepEqual(allWorkouts(storedState(user)).find((w) => w.id === unit.id).feedback.quality, { done: "different", reps: reps + 2, each: unit.scientific.segments.find((s) => s.part === "work").meters, pace: "faster" });
  if (process.env.E2E_SHOTS) await rows.nth(index).screenshot({ path: `${process.env.E2E_SHOTS}/dev-quality-done.png` });
});
