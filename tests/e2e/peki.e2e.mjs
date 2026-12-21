// Simulated browser tests (Supabase test double, no network): PEKI plan creation and saving,
// linking a workout to a run, marking missed and undo, and the adaptive coach (fail-closed
// server status, both switches on in the double only, and undoing an adjustment).
// Production switches are not touched: the test double starts fail-closed with automation OFF.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { callsTo, localDay, skipReason, startApp, waitFor } from "./support/harness.mjs";

// Phase 9.5e: plan sessions are compact rows; actions sit in the row details, opened by tapping the row.
async function openWorkoutWith(page, label, pick = "first") {
  const card = page.locator(".peki-day-workout", { has: page.locator("button", { hasText: label }) })[pick]();
  await card.locator("summary").click();
  return card;
}

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const adaptiveCalls = (action) => callsTo(app.double, "/functions/v1/peki-adaptive").filter((call) => !action || call.body?.action === action);
const saveCalls = () => callsTo(app.double, "/rest/v1/rpc/peki_save_coach_state");

/** A synthetic plan that started eight days ago, so the current week has past and future workouts. */
function seededState({ automaticAdaptationEnabled, ...overrides } = {}) {
  const plan = generatePekiPlan({ eventName: "E2E 10K", eventDate: localDay(60), distanceKm: 10, currentWeeklyKm: 20, recentLongestKm: 8,
    experience: "experienced", trainingDays: [1, 2, 3, 4, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-8), ...overrides });
  // The user preference is stored on the saved profile (the generator does not set it).
  if (automaticAdaptationEnabled !== undefined) plan.profile = { ...plan.profile, automaticAdaptationEnabled };
  return { schemaVersion: 1, plan, history: [] };
}
const allWorkouts = (state) => state.plan.weeks.flatMap((week) => week.workouts);

/** Browser contexts opened by the current test; closed afterwards so no earlier page keeps sending requests. */
const openContexts = [];
async function trackedContext(user) { const context = await app.newContext({ user }); openContexts.push(context); return context; }
afterEach(async () => { await Promise.all(openContexts.splice(0).map((context) => context.close())); });
async function pekiPage(email, { state = null, activities = [], path = "/peki" } = {}) {
  const user = app.double.addUser({ email });
  if (state) app.double.setCoachState(user, state);
  for (const row of activities) app.double.db.activities.push({ user_id: user.id, ...row });
  const context = await trackedContext(user);
  const page = await context.newPage();
  await page.goto(path);
  return { user, context, page };
}

test("the plan builder creates a preview and saves the confirmed plan with a version check", { skip: skipReason }, async () => {
  const { user, page } = await pekiPage("e2e-peki-create@example.test");
  await page.getByLabel("Event name").fill("E2E Stadtlauf");
  await page.getByLabel("Race date").fill(localDay(70));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Current running per week (km)").fill("15");
  await page.getByRole("button", { name: "Continue" }).click();
  const runDays = page.locator("fieldset", { hasText: "Available running days" }).locator('input[type="checkbox"]');
  for (const index of [1, 3, 5]) await runDays.nth(index).check();
  assert.equal(saveCalls().length, 0, "nothing is stored before the preview is confirmed");
  await page.getByRole("button", { name: "Preview my plan" }).click();
  await page.getByRole("button", { name: "Confirm and save plan" }).click();
  await page.getByText("New plan saved. Your previous version remains in history.").waitFor();
  const [save] = saveCalls();
  assert.equal(save.body.p_expected_state, null, "the first plan expects no stored plan");
  assert.equal(save.body.p_state.plan.profile.eventName, "E2E Stadtlauf");
  assert.notEqual(save.body.p_state.plan.profile.automaticAdaptationEnabled, true, "automatic adaptation stays off by default");
  const stored = app.double.db.peki_coach_state.find((row) => row.user_id === user.id).state;
  assert.ok(allWorkouts(stored).length > 0);

  // After a reload the saved plan is shown, not the builder: the overview shows the race goal and the plan area
  // offers editing (Phase 8.4b).
  await page.reload();
  await page.getByTestId("cp-race-card").waitFor();
  assert.equal(await page.locator(".peki-builder").count(), 0, "no builder once a plan is saved");
  await page.getByRole("tab", { name: "Plan", exact: true }).click();
  await page.getByRole("button", { name: "Edit event / preview a replacement" }).waitFor();
});

test("a planned workout can be linked to a saved run through the locked server function", { skip: skipReason }, async () => {
  const state = seededState();
  const today = localDay();
  const workout = allWorkouts(state).filter((item) => item.kind !== "race" && item.date <= today && item.status === "planned").at(-1);
  assert.ok(workout, "the seeded plan has a past workout");
  const run = { id: "e2e-run-1", activity_type: "running", activity_date: workout.date + "T07:00:00.000Z", duration: 40, duration_minutes: 40, distance_km: workout.distanceKm || 6,
    source: "screenshot", source_key: "e2e-run-1", validation_status: "user_confirmed", metadata: {} };
  const { user, page } = await pekiPage("e2e-peki-link@example.test", { state, activities: [run], path: "/peki?view=plan" });
  const card = await openWorkoutWith(page, "Start reflection", "last");
  await card.getByRole("button", { name: "Start reflection" }).click();
  // Pick the run explicitly if this card belongs to another day.
  const select = page.getByLabel("Saved running activity");
  const optionValues = await select.locator("option").evaluateAll((options) => options.map((option) => option.value));
  assert.ok(optionValues.includes(run.id), "the eligible run is offered for linking");
  await select.selectOption(run.id);
  const submit = page.getByRole("button", { name: "Save reflection" });
  assert.equal(await submit.isDisabled(), true, "effort, pain and recovery are required");
  await page.getByTestId("peki-feedback-rpe").getByRole("button", { name: "5", exact: true }).click();
  await page.getByTestId("peki-feedback-pain").getByRole("button", { name: "None" }).click();
  await page.getByTestId("peki-feedback-recovery").getByRole("button", { name: "Normal" }).click();
  await submit.click();
  const linkCall = await (async () => { await waitFor(() => callsTo(app.double, "/rest/v1/rpc/peki_complete_linked_workout").length > 0, { message: "link RPC" }); return callsTo(app.double, "/rest/v1/rpc/peki_complete_linked_workout").at(-1); })();
  await page.getByText("Run linked · no additional EXP.").waitFor();
  assert.equal(linkCall.body.p_activity_id, run.id);
  assert.deepEqual(linkCall.body.p_feedback, { rpe: 5, recovery: "normal", pain: "none" });
  const linked = allWorkouts(app.double.db.peki_coach_state.find((row) => row.user_id === user.id).state).find((item) => item.id === linkCall.body.p_workout_id);
  assert.equal(linked.status, "completed");
  assert.equal(linked.linkedActivityId, run.id);
  assert.equal(callsTo(app.double, "/functions/v1/award-activity").length, 0, "linking never awards EXP");
});

test("a past workout can be marked missed and restored with undo", { skip: skipReason }, async () => {
  const { user, page } = await pekiPage("e2e-peki-missed@example.test", { state: seededState(), path: "/peki?view=plan" });
  const before = saveCalls().length;
  await (await openWorkoutWith(page, "Mark missed")).getByRole("button", { name: "Mark missed" }).click();
  const undo = page.getByTestId("peki-undo-missed").first();
  await undo.waitFor();
  const missedSave = saveCalls()[before];
  const missedId = allWorkouts(missedSave.body.p_state).find((item) => item.status === "missed")?.id;
  assert.ok(missedId, "the stored plan marks exactly the chosen workout as missed");
  assert.ok(missedSave.body.p_expected_state, "the save carries the previous version for the conflict check");
  await undo.click();
  // exact: the CP coach message (Phase 8.2) also quotes the stored adjustment "…; the workout is planned again."
  await page.getByText("The workout is planned again.", { exact: true }).waitFor();
  const restored = allWorkouts(app.double.db.peki_coach_state.find((row) => row.user_id === user.id).state).find((item) => item.id === missedId);
  assert.equal(restored.status, "planned");
});

test("adaptive coach stays preview-only while the server switch is off", { skip: skipReason }, async () => {
  app.double.config.pekiServerEnabled = false;
  const { page } = await pekiPage("e2e-peki-off@example.test", { state: seededState(), path: "/peki?view=adaptive" });
  const section = page.getByTestId("peki-adaptive-preview");
  await section.getByText("CP automation is off on the server.").first().waitFor();
  assert.equal(await section.getByLabel("Automatic plan adjustments").isDisabled(), true, "the user switch cannot be turned on");
  assert.equal(await section.locator(".peki-step-chip").first().innerText(), "Preview only");
  assert.equal(adaptiveCalls("evaluate").length, 0, "no automatic review runs");
});

test("adaptive coach fails closed when the server status is unavailable", { skip: skipReason }, async () => {
  app.double.config.pekiStatusError = true;
  try {
    const before = adaptiveCalls("evaluate").length;
    const { page } = await pekiPage("e2e-peki-error@example.test", { state: seededState({ automaticAdaptationEnabled: true }), path: "/peki?view=adaptive" });
    const section = page.getByTestId("peki-adaptive-preview");
    await section.getByText("Status unavailable; automatic changes are paused.").first().waitFor();
    assert.equal(adaptiveCalls("evaluate").length, before, "no review without a valid status");
  } finally { app.double.config.pekiStatusError = false; }
});

test("with both switches on (test double only) an applied adjustment is shown, and an adjustment can be undone", { skip: skipReason }, async () => {
  const state = seededState({ automaticAdaptationEnabled: true });
  const adjusted = structuredClone(state);
  adjusted.plan.adjustments = [{ id: "adj-1", createdAt: new Date().toISOString(), reason: "e2e", change: "e2e" }];
  app.double.config.pekiServerEnabled = true;
  app.double.config.pekiEvaluateState = adjusted;
  try {
    const user = app.double.addUser({ email: "e2e-peki-on@example.test" });
    app.double.setCoachState(user, state);
    app.double.db.peki_adaptation_events.push({ id: "e2e-event-1", user_id: user.id, action: "reduce_effort", reason_key: "Reduce next hard session", applied_at: new Date().toISOString(),
      before_snapshot: { distanceKm: 8 }, after_snapshot: { distanceKm: 6 }, data_basis_keys: [], heuristic_keys: [], evidence_claim_ids: [], reverted_at: null });
    const context = await trackedContext(user);
    const page = await context.newPage();
    // Let the cloud activities finish loading before PEKI opens (see the race documented below).
    await page.goto("/");
    await waitFor(() => callsTo(app.double, "/rest/v1/garmin_activity_imports").length > 0, { message: "cloud data" });
    await page.locator('nav.mobile-nav a[href="/peki"], aside a[href="/peki"]').first().click();
    // The overview opens first; Coach Peki quotes the real adjustment, then the adaptive area shows the details.
    await page.getByTestId("cp-coach-message").getByText("Coach Peki · plan adjusted").waitFor();
    const reviews = adaptiveCalls("evaluate").length;
    await page.getByRole("tab", { name: "Adaptive", exact: true }).click();
    const section = page.getByTestId("peki-adaptive-preview");
    await section.getByText("A future workout was adjusted automatically.").waitFor();
    const evaluate = adaptiveCalls("evaluate").at(-1);
    assert.equal(evaluate.body.trigger, "app_open");
    assert.equal(adaptiveCalls("evaluate").length, reviews, "opening the adaptive area starts no further review");

    await section.getByText("Recent Coach Peki adjustments").click();
    await section.getByRole("button", { name: "Undo adjustment" }).click();
    await section.getByText("Reverted").first().waitFor();
    assert.equal(adaptiveCalls("revert").at(-1).body.eventId, "e2e-event-1");
    assert.ok(app.double.db.peki_adaptation_events.find((row) => row.id === "e2e-event-1").reverted_at);
  } finally {
    app.double.config.pekiServerEnabled = false;
    app.double.config.pekiEvaluateState = null;
  }
});

test("undo of an adjustment reports a stale plan instead of overwriting it", { skip: skipReason }, async () => {
  app.double.config.pekiRevertResult = "stale";
  try {
    const user = app.double.addUser({ email: "e2e-peki-stale@example.test" });
    app.double.setCoachState(user, seededState());
    app.double.db.peki_adaptation_events.push({ id: "e2e-event-2", user_id: user.id, action: "reduce_effort", reason_key: "Reduce next hard session", applied_at: new Date().toISOString(),
      before_snapshot: { distanceKm: 8 }, after_snapshot: { distanceKm: 6 }, data_basis_keys: [], heuristic_keys: [], evidence_claim_ids: [], reverted_at: null });
    const context = await trackedContext(user);
    const page = await context.newPage();
    await page.goto("/peki?view=adaptive");
    const section = page.getByTestId("peki-adaptive-preview");
    await section.getByText("Recent Coach Peki adjustments").click();
    await section.getByRole("button", { name: "Undo adjustment" }).click();
    await section.getByText("Undo is unavailable because the plan has changed since this adjustment.").waitFor();
    assert.equal(app.double.db.peki_adaptation_events.find((row) => row.id === "e2e-event-2").reverted_at, null);
  } finally { app.double.config.pekiRevertResult = "reverted"; }
});

// Regression tests for the race fixed in Phase 7.2a: the automatic review used to depend on the identity
// of the activity list. When the cloud activities finished loading during a running "evaluate" request,
// the result was dropped, the page stayed on "Automatic review is running…" and the adjusted plan only
// appeared after a reload. The tests below pin the fixed behaviour for concurrent updates, late
// responses, user switches and errors.

/** A server-adjusted copy of `state`: one future workout gets a recognisable title (synthetic data only). */
function adjustedCopy(state, title) {
  const next = structuredClone(state);
  const future = allWorkouts(next).find((item) => item.kind !== "race" && item.status === "planned" && item.date > localDay());
  future.title = title;
  next.plan.adjustments = [...next.plan.adjustments, { id: "adj-" + title, createdAt: new Date().toISOString(), reason: "e2e", change: title }];
  return next;
}
/** The adopted server plan is visible without a reload: in the plan area's week or, when it lies in the next
 * calendar week, as the next session on the overview or one week further in the plan area (date-independent: on a
 * late weekday the first future workout can be next week while today's session is still the next one). Switching
 * areas only toggles hidden panels. */
async function expectShown(page, title, timeout = 8000) {
  await waitFor(async () => (await page.getByText(title).count()) > 0, { message: title + " adopted", timeout });
  for (const tab of ["Plan", "Overview"]) {
    await page.getByRole("tab", { name: tab, exact: true }).click();
    if (await page.getByText(title).filter({ visible: true }).count()) return;
  }
  await page.getByRole("tab", { name: "Plan", exact: true }).click();
  const nextWeek = page.getByRole("button", { name: "Next week", exact: true });
  if (await nextWeek.isEnabled()) {
    await nextWeek.click();
    if (await page.getByText(title).filter({ visible: true }).count()) {
      await page.getByRole("button", { name: "Current week", exact: true }).click();
      return;
    }
  }
  assert.fail(title + " is shown in the plan area or as the next session");
}
const evaluatesOf = (user) => adaptiveCalls("evaluate").filter((call) => call.userId === user.id);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Runs `body` with temporary double settings and always restores the fail-closed defaults. */
async function withPekiConfig(settings, body) {
  Object.assign(app.double.config, settings);
  try { return await body(); } finally {
    await Promise.all(openContexts.splice(0).map((context) => context.close()));
    Object.assign(app.double.config, { pekiServerEnabled: false, pekiEvaluateState: null, pekiEvaluateError: false, delays: {} });
  }
}
/** The review is finished: no loading text is left and the switches are usable again. */
async function assertSettled(section) {
  await waitFor(async () => (await section.getByText("Automatic review is running…").count()) === 0
    && (await section.getByText("Checking automation status…").count()) === 0, { message: "review finished" });
  assert.equal(await section.getByLabel("Automatic plan adjustments").isDisabled(), false, "the switch is usable again");
}

test("an automatic adjustment is shown even when activities finish loading during the review", { skip: skipReason }, async () => {
  const state = seededState({ automaticAdaptationEnabled: true });
  const adjusted = adjustedCopy(state, "E2E adjusted easy run");
  await withPekiConfig({ pekiServerEnabled: true, pekiEvaluateState: adjusted,
    delays: { "/functions/v1/peki-adaptive:evaluate": 1500, "/rest/v1/garmin_activity_imports": 600 } }, async () => {
    // No activities: the reloaded list is a new, empty array, so the review key does not change.
    const { user, page } = await pekiPage("e2e-peki-race@example.test", { state, path: "/peki?view=adaptive" });
    const section = page.getByTestId("peki-adaptive-preview");
    await section.getByText("A future workout was adjusted automatically.").waitFor({ timeout: 8000 });
    await assertSettled(section);
    // The plan saved by the server is shown without a reload, in the plan area (switching areas remounts nothing).
    await expectShown(page, "E2E adjusted easy run");
    await pause(500);
    assert.equal(evaluatesOf(user).length, 1, "the re-render does not send a second review");
    // The adopted document is the base of the next local save (no conflict with the server copy).
    const before = saveCalls().length;
    await page.getByRole("tab", { name: "Plan", exact: true }).click();
    await (await openWorkoutWith(page, "Mark missed")).getByRole("button", { name: "Mark missed" }).click();
    await page.getByTestId("peki-undo-missed").first().waitFor();
    assert.deepEqual(saveCalls()[before].body.p_expected_state, JSON.parse(JSON.stringify(adjusted)));
  });
});

test("a review superseded by new activities still adopts the saved adjustment and sends no duplicate requests", { skip: skipReason }, async () => {
  const state = seededState({ automaticAdaptationEnabled: true });
  const adjusted = adjustedCopy(state, "E2E adjusted after new run");
  const run = { id: "e2e-race-run", activity_type: "running", activity_date: localDay(-1) + "T07:00:00.000Z", duration: 30, duration_minutes: 30, distance_km: 5,
    source: "screenshot", source_key: "e2e-race-run", validation_status: "user_confirmed", metadata: {} };
  // First review (empty list) is slow and adjusts the plan; the second (after the run appears) finds nothing to change.
  await withPekiConfig({ pekiServerEnabled: true, pekiEvaluateState: [adjusted, null],
    delays: { "/functions/v1/peki-adaptive:evaluate": [2500, 200], "/rest/v1/garmin_activity_imports": 1000 } }, async () => {
    const { user, page } = await pekiPage("e2e-peki-superseded@example.test", { state, activities: [run], path: "/peki?view=adaptive" });
    const section = page.getByTestId("peki-adaptive-preview");
    await waitFor(() => evaluatesOf(user).length === 2, { message: "second review after the activities loaded", timeout: 8000 });
    await waitFor(async () => (await page.getByText("E2E adjusted after new run").count()) > 0, { message: "adjusted plan adopted", timeout: 8000 });
    await assertSettled(section);
    await section.getByText("No plan changes were needed.").waitFor();
    await expectShown(page, "E2E adjusted after new run");
    await pause(800);
    assert.deepEqual(evaluatesOf(user).map((call) => call.body.trigger), ["app_open", "activity_saved"], "one review per content change, no repeats");
  });
});

test("a late, older review response does not overwrite a newer plan", { skip: skipReason }, async () => {
  const state = seededState({ automaticAdaptationEnabled: true });
  const older = adjustedCopy(state, "E2E older review result");
  const newer = adjustedCopy(state, "E2E newer review result");
  const run = { id: "e2e-late-run", activity_type: "running", activity_date: localDay(-1) + "T07:00:00.000Z", duration: 30, duration_minutes: 30, distance_km: 5,
    source: "screenshot", source_key: "e2e-late-run", validation_status: "user_confirmed", metadata: {} };
  // The first request answers last with the older document.
  await withPekiConfig({ pekiServerEnabled: true, pekiEvaluateState: [older, newer],
    delays: { "/functions/v1/peki-adaptive:evaluate": [3000, 200], "/rest/v1/garmin_activity_imports": 1000 } }, async () => {
    const { user, page } = await pekiPage("e2e-peki-late@example.test", { state, activities: [run] });
    const section = page.getByTestId("peki-adaptive-preview");
    await waitFor(async () => (await page.getByText("E2E newer review result").count()) > 0, { message: "newer plan adopted", timeout: 8000 });
    await waitFor(() => evaluatesOf(user).length === 2, { message: "both reviews sent" });
    await pause(3000); // the older response has arrived by now
    await assertSettled(section);
    assert.equal(await page.getByText("E2E older review result").count(), 0, "the older document is ignored");
    await expectShown(page, "E2E newer review result");
  });
});

test("a failed review during an activity update ends in the fail-closed message, not in a loading state", { skip: skipReason }, async () => {
  const state = seededState({ automaticAdaptationEnabled: true });
  await withPekiConfig({ pekiServerEnabled: true, pekiEvaluateError: true,
    delays: { "/functions/v1/peki-adaptive:evaluate": 1500, "/rest/v1/garmin_activity_imports": 600 } }, async () => {
    const { user, page } = await pekiPage("e2e-peki-evaluate-error@example.test", { state, path: "/peki?view=adaptive" });
    const section = page.getByTestId("peki-adaptive-preview");
    await waitFor(() => evaluatesOf(user).length === 1, { message: "review started" });
    await section.locator(".peki-adaptive-status", { hasText: "Status unavailable; automatic changes are paused." }).waitFor({ timeout: 8000 });
    await assertSettled(section);
    await pause(500);
    assert.equal(evaluatesOf(user).length, 1, "a failed review is not retried in a loop");
    assert.deepEqual(app.double.db.peki_coach_state.find((row) => row.user_id === user.id).state, state, "nothing was changed");
  });
});

test("9.5d.5: a refused apply (HTTP 409 apply_failed) ends fail-closed and is never shown as an applied change", { skip: skipReason }, async () => {
  const state = seededState({ automaticAdaptationEnabled: true });
  await withPekiConfig({ pekiServerEnabled: true, pekiEvaluateError: 409 }, async () => {
    const { user, page } = await pekiPage("e2e-peki-apply-409@example.test", { state, path: "/peki?view=adaptive" });
    const section = page.getByTestId("peki-adaptive-preview");
    await waitFor(() => evaluatesOf(user).length === 1, { message: "review started" });
    await section.locator(".peki-adaptive-status", { hasText: "Status unavailable; automatic changes are paused." }).waitFor({ timeout: 8000 });
    await assertSettled(section);
    await pause(500);
    assert.equal(await page.getByText("A future workout was adjusted automatically.").count(), 0, "no success message");
    assert.equal(evaluatesOf(user).length, 1, "a refused apply is not retried in a loop");
    assert.deepEqual(app.double.db.peki_coach_state.find((row) => row.user_id === user.id).state, state, "nothing was changed");
  });
});

test("a review answered after the user signed out in another tab changes nothing on the page", { skip: skipReason }, async () => {
  const state = seededState({ automaticAdaptationEnabled: true });
  const adjusted = adjustedCopy(state, "E2E result after sign-out");
  await withPekiConfig({ pekiServerEnabled: true, pekiEvaluateState: adjusted, delays: { "/functions/v1/peki-adaptive:evaluate": 2500 } }, async () => {
    const { user, context, page } = await pekiPage("e2e-peki-signout@example.test", { state });
    await waitFor(() => evaluatesOf(user).length === 1, { message: "review started" });
    const other = await context.newPage();
    await other.goto("/settings");
    await other.getByRole("button", { name: /Sign out/ }).click();
    await other.getByText("You have signed out.").waitFor();
    await pause(3000); // the review response has arrived by now
    assert.equal(await page.getByText("E2E result after sign-out").count(), 0, "the late document is not shown after sign-out");
    assert.equal(await page.getByText("A future workout was adjusted automatically.").count(), 0);
    assert.equal(saveCalls().filter((call) => call.userId === user.id).length, 0, "no save follows the late response");
  });
});
