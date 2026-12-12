// Simulated browser tests (Supabase test double, no network): PEKI plan creation and saving,
// linking a workout to a run, marking missed and undo, and the adaptive coach (fail-closed
// server status, both switches on in the double only, and undoing an adjustment).
// Production switches are not touched: the test double starts fail-closed with automation OFF.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { generatePekiPlan } from "../../src/pekiEngine.ts";
import { callsTo, localDay, skipReason, startApp, waitFor } from "./support/harness.mjs";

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

async function pekiPage(email, { state = null, activities = [] } = {}) {
  const user = app.double.addUser({ email });
  if (state) app.double.setCoachState(user, state);
  for (const row of activities) app.double.db.activities.push({ user_id: user.id, ...row });
  const context = await app.newContext({ user });
  const page = await context.newPage();
  await page.goto("/peki");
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

  // After a reload the saved plan is shown, not the builder.
  await page.reload();
  await page.getByRole("button", { name: "Edit event / preview a replacement" }).waitFor();
});

test("a planned workout can be linked to a saved run through the locked server function", { skip: skipReason }, async () => {
  const state = seededState();
  const today = localDay();
  const workout = allWorkouts(state).filter((item) => item.kind !== "race" && item.date <= today && item.status === "planned").at(-1);
  assert.ok(workout, "the seeded plan has a past workout");
  const run = { id: "e2e-run-1", activity_type: "running", activity_date: workout.date + "T07:00:00.000Z", duration: 40, duration_minutes: 40, distance_km: workout.distanceKm || 6,
    source: "screenshot", source_key: "e2e-run-1", validation_status: "user_confirmed", metadata: {} };
  const { user, page } = await pekiPage("e2e-peki-link@example.test", { state, activities: [run] });
  const card = page.locator(".peki-day-workout", { has: page.locator("button", { hasText: "Start reflection" }) }).last();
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
  const { user, page } = await pekiPage("e2e-peki-missed@example.test", { state: seededState() });
  const before = saveCalls().length;
  await page.getByRole("button", { name: "Mark missed" }).first().click();
  const undo = page.getByTestId("peki-undo-missed").first();
  await undo.waitFor();
  const missedSave = saveCalls()[before];
  const missedId = allWorkouts(missedSave.body.p_state).find((item) => item.status === "missed")?.id;
  assert.ok(missedId, "the stored plan marks exactly the chosen workout as missed");
  assert.ok(missedSave.body.p_expected_state, "the save carries the previous version for the conflict check");
  await undo.click();
  await page.getByText("The workout is planned again.").waitFor();
  const restored = allWorkouts(app.double.db.peki_coach_state.find((row) => row.user_id === user.id).state).find((item) => item.id === missedId);
  assert.equal(restored.status, "planned");
});

test("adaptive coach stays preview-only while the server switch is off", { skip: skipReason }, async () => {
  app.double.config.pekiServerEnabled = false;
  const { page } = await pekiPage("e2e-peki-off@example.test", { state: seededState() });
  const section = page.getByTestId("peki-adaptive-preview");
  await section.getByText("PEKI automation is off on the server.").first().waitFor();
  assert.equal(await section.getByLabel("Automatic plan adjustments").isDisabled(), true, "the user switch cannot be turned on");
  assert.equal(await section.locator(".peki-step-chip").first().innerText(), "Preview only");
  assert.equal(adaptiveCalls("evaluate").length, 0, "no automatic review runs");
});

test("adaptive coach fails closed when the server status is unavailable", { skip: skipReason }, async () => {
  app.double.config.pekiStatusError = true;
  try {
    const before = adaptiveCalls("evaluate").length;
    const { page } = await pekiPage("e2e-peki-error@example.test", { state: seededState({ automaticAdaptationEnabled: true }) });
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
    const context = await app.newContext({ user });
    const page = await context.newPage();
    // Let the cloud activities finish loading before PEKI opens (see the race documented below).
    await page.goto("/");
    await waitFor(() => callsTo(app.double, "/rest/v1/garmin_activity_imports").length > 0, { message: "cloud data" });
    await page.locator('nav.mobile-nav a[href="/peki"], aside a[href="/peki"]').first().click();
    const section = page.getByTestId("peki-adaptive-preview");
    await section.getByText("A future workout was adjusted automatically.").waitFor();
    const evaluate = adaptiveCalls("evaluate").at(-1);
    assert.equal(evaluate.body.trigger, "app_open");

    await section.getByText("Recent PEKI adjustments").click();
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
    const context = await app.newContext({ user });
    const page = await context.newPage();
    await page.goto("/peki");
    const section = page.getByTestId("peki-adaptive-preview");
    await section.getByText("Recent PEKI adjustments").click();
    await section.getByRole("button", { name: "Undo adjustment" }).click();
    await section.getByText("Undo is unavailable because the plan has changed since this adjustment.").waitFor();
    assert.equal(app.double.db.peki_adaptation_events.find((row) => row.id === "e2e-event-2").reverted_at, null);
  } finally { app.double.config.pekiRevertResult = "reverted"; }
});

// Known defect found in Phase 7.2a (PEKI code is frozen in this phase, so it is not fixed here):
// if the cloud activity list is replaced by an equal list (e.g. an empty one) while an automatic "evaluate" request is running, the
// effect cleanup drops the server result. The page keeps "Automatic review is running…" and
// the applied change only appears after a reload (the server-side adjustment itself is stored
// correctly). Relevant in production once both switches are on. Kept as `todo` until fixed
// (Phase 7.2b).
test("an automatic adjustment is shown even when activities finish loading during the review", { skip: skipReason, todo: "PekiAdaptivePreview drops the evaluate result on re-render (Phase 7.2b)" }, async () => {
  const state = seededState({ automaticAdaptationEnabled: true });
  const adjusted = structuredClone(state);
  adjusted.plan.adjustments = [{ id: "adj-race", createdAt: new Date().toISOString(), reason: "e2e", change: "e2e" }];
  Object.assign(app.double.config, { pekiServerEnabled: true, pekiEvaluateState: adjusted, delays: { "/functions/v1/peki-adaptive:evaluate": 1500, "/rest/v1/garmin_activity_imports": 600 } });
  try {
    // No activities: the reloaded list is a new, empty array, so the review key does not change.
    const { page } = await pekiPage("e2e-peki-race@example.test", { state });
    await page.getByTestId("peki-adaptive-preview").getByText("A future workout was adjusted automatically.").waitFor({ timeout: 8000 });
  } finally {
    Object.assign(app.double.config, { pekiServerEnabled: false, pekiEvaluateState: null, delays: {} });
  }
});
