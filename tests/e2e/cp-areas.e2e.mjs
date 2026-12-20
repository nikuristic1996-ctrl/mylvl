// Simulated browser tests (Supabase test double, no network) for the Phase 8.4b CP areas: the overview and the
// four areas Plan, Analysis, Forecasts and Adaptive. Deep links, tab navigation without extra requests (the
// adaptive coach, its status checks and the forecast snapshot run once), the overview content from real plan
// data only, the state without a plan, attention links, completed-session feedback, forecast cards and the
// phone layout in DE and EN. All data is synthetic; the production switches are not involved.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { callsTo, localDay, skipReason, startApp, waitFor } from "./support/harness.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const openContexts = [];
async function trackedContext(options) { const context = await app.newContext(options); openContexts.push(context); return context; }
afterEach(async () => {
  await Promise.all(openContexts.splice(0).map((context) => context.close()));
  Object.assign(app.double.config, { pekiServerEnabled: false, pekiEvaluateState: null, delays: {} });
});

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const AREAS = [["overview", "Overview", "peki-overview"], ["plan", "Plan", "peki-plan-view"], ["analysis", "Analysis", "peki-analysis-view"],
  ["forecast", "Forecasts", "peki-forecast-view"], ["adaptive", "Adaptive", "peki-adaptive-view"]];
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const adaptiveCalls = (user) => callsTo(app.double, "/functions/v1/peki-adaptive").filter((call) => call.userId === user.id);
const snapshotCalls = () => callsTo(app.double, "/rest/v1/peki_race_forecast_snapshots");
const saveCalls = () => callsTo(app.double, "/rest/v1/rpc/peki_save_coach_state");

/** A synthetic plan that started eight days ago (the current week has past and future workouts). */
function seededState(overrides = {}, { automaticAdaptationEnabled } = {}) {
  const plan = generatePekiPlan({ eventName: "E2E Areas 10K", eventDate: localDay(60), distanceKm: 10, currentWeeklyKm: 20, recentLongestKm: 8,
    experience: "experienced", trainingDays: [1, 2, 3, 4, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-8), ...overrides });
  if (automaticAdaptationEnabled !== undefined) plan.profile = { ...plan.profile, automaticAdaptationEnabled };
  return { schemaVersion: 1, plan, history: [] };
}
const allWorkouts = (state) => state.plan.weeks.flatMap((week) => week.workouts);

async function openCp(email, { state = null, path = "/peki", locale, phone = true, activities = [] } = {}) {
  const user = app.double.addUser({ email });
  if (state) app.double.setCoachState(user, state);
  for (const row of activities) app.double.db.activities.push({ user_id: user.id, ...row });
  const context = await trackedContext({ user, ...(phone ? PHONE : {}), ...(locale ? { locale } : {}) });
  const page = await context.newPage();
  await page.goto(path);
  return { user, page };
}
async function expectArea(page, value) {
  const [, label, testId] = AREAS.find(([key]) => key === value);
  await page.getByRole("tab", { name: label, exact: true, selected: true }).waitFor();
  await page.getByTestId(testId).waitFor();
  for (const [, , other] of AREAS) if (other !== testId) assert.equal(await page.getByTestId(other).isVisible(), false, `${other} is hidden while ${value} is open`);
}

test("deep links open every CP area; all areas stay mounted once and unknown views fall back to the overview", { skip: skipReason }, async () => {
  const { page } = await openCp("e2e-areas-links@example.test", { state: seededState() });
  await expectArea(page, "overview");
  for (const [value] of AREAS.slice(1)) {
    await page.goto("/peki?view=" + value);
    await expectArea(page, value);
    assert.equal(await page.getByTestId("peki-adaptive-preview").count(), 1, "exactly one adaptive coach");
    assert.equal(await page.getByTestId("peki-race-forecast").count(), 1, "exactly one forecast panel");
  }
  await page.goto("/peki?view=unknown");
  await expectArea(page, "overview");
  // The earlier analysis deep link (Phase 8.2) keeps working.
  await page.goto("/peki?view=analysis");
  // Phase 9.5f: without recorded runs the analysis shows one empty state instead of zero tiles and empty bars.
  await page.getByTestId("peki-analysis-empty").waitFor();
  assert.equal(await page.getByTestId("peki-history-kpis").count(), 0);
});

test("switching through all CP areas sends no adaptive, forecast or save request and keeps one adaptive coach", { skip: skipReason }, async () => {
  app.double.config.pekiServerEnabled = true;
  const { user, page } = await openCp("e2e-areas-switch@example.test", { state: seededState({}, { automaticAdaptationEnabled: true }) });
  await waitFor(() => adaptiveCalls(user).some((call) => call.body?.action === "evaluate"), { message: "automatic review sent once" });
  await waitFor(() => snapshotCalls().some((call) => call.userId === user.id && call.method === "GET"), { message: "forecast history read" });
  const section = page.getByTestId("peki-adaptive-preview");
  await waitFor(async () => (await section.getByText("Automatic review is running…").count()) === 0
    && (await section.getByText("Checking automation status…").count()) === 0, { message: "review settled" });
  await pause(300);
  const before = { adaptive: adaptiveCalls(user).length, snapshots: snapshotCalls().filter((call) => call.userId === user.id).length, saves: saveCalls().length };
  for (let round = 0; round < 2; round += 1) {
    for (const [value, label] of [...AREAS.slice(1), AREAS[0]]) {
      await page.getByRole("tab", { name: label, exact: true }).click();
      await expectArea(page, value);
      if (value === "overview") assert.doesNotMatch(page.url(), /view=/, "the overview has no view parameter");
      else assert.match(page.url(), new RegExp("view=" + value));
    }
  }
  await pause(600);
  assert.equal(await page.getByTestId("peki-adaptive-preview").count(), 1);
  assert.equal(adaptiveCalls(user).length, before.adaptive, "no status check or review is repeated by switching areas");
  assert.equal(snapshotCalls().filter((call) => call.userId === user.id).length, before.snapshots, "no forecast snapshot is written or read again");
  assert.equal(saveCalls().length, before.saves, "switching areas saves nothing");
});

test("overview: race goal, countdown, goal time and pace, phase, plan week, week progress and the next session", { skip: skipReason }, async () => {
  const state = seededState({ goalTimeMinutes: 50 });
  const { page } = await openCp("e2e-areas-overview@example.test", { state });
  const race = page.getByTestId("cp-race-card");
  await race.waitFor();
  assert.match(await race.innerText(), /10 km/);
  assert.equal((await page.getByTestId("cp-race-countdown").locator("b").innerText()).trim(), "60", "countdown from the saved race date");
  await race.getByText("50:00", { exact: true }).waitFor();
  await race.getByText("5:00 min/km", { exact: true }).waitFor();
  const weeks = state.plan.weeks.length;
  await race.getByText(new RegExp(`^\\d+/${weeks}$`)).waitFor();
  await page.getByLabel("Week progress").waitFor();
  await page.getByTestId("cp-day-detail").waitFor(); // Phase 9.5e: the selected day under the week dots
  await page.getByTestId("cp-coach-message").waitFor();
  const next = page.getByTestId("cp-next-session");
  const nextWorkout = allWorkouts(state).find((item) => item.status === "planned" && item.date >= localDay() && item.kind !== "race");
  assert.ok(nextWorkout, "the seeded plan has a next workout");
  await next.getByRole("button", { name: /^Let's go · / }).click();
  await expectArea(page, "plan");
  const week = page.locator("#peki-week-view");
  await week.waitFor();
  await waitFor(() => week.evaluate((element) => { const box = element.getBoundingClientRect(); return box.top < window.innerHeight && box.bottom > 0; }), { message: "week view scrolled into view" });
  assert.equal(saveCalls().length, 0, "opening the overview and the week saves nothing");
});

test("an overview without goal time shows no invented goal values", { skip: skipReason }, async () => {
  const { page } = await openCp("e2e-areas-nogoal@example.test", { state: seededState() });
  const race = page.getByTestId("cp-race-card");
  await race.waitFor();
  assert.equal(await race.getByText("Goal time", { exact: true }).count(), 0);
  assert.equal(await race.getByText("Goal pace (arithmetic only)", { exact: true }).count(), 0);
  assert.match(await race.innerText(), /Phase/, "phase and plan week stay visible");
});

test("without a plan: builder on the overview, plan area points to it, forecasts explain what is missing", { skip: skipReason }, async () => {
  const { page } = await openCp("e2e-areas-noplan@example.test");
  await expectArea(page, "overview");
  await page.getByLabel("Event name").waitFor();
  assert.equal(await page.getByTestId("cp-race-card").count(), 0);
  await page.getByRole("tab", { name: "Plan", exact: true }).click();
  await page.getByTestId("peki-plan-view").getByText("No training plan yet. Coach Peki builds one with you in three steps.").waitFor();
  await page.getByRole("button", { name: "Create plan" }).click();
  await expectArea(page, "overview");
  await page.getByLabel("Event name").waitFor();
  await page.getByRole("tab", { name: "Forecasts", exact: true }).click();
  const forecast = page.getByTestId("peki-race-forecast");
  assert.equal(await forecast.getByTestId("peki-forecast-card").count(), 4, "5 km, 10 km, half marathon and marathon");
  await forecast.getByTestId("peki-forecast-status").getByText("Forecast unavailable").waitFor();
  await forecast.getByTestId("peki-forecast-missing").first().waitFor();
  await page.getByRole("tab", { name: "Adaptive", exact: true }).click();
  await page.getByTestId("peki-adaptive-preview").waitFor();
  assert.equal(saveCalls().length, 0);
});

test("forecast cards: a dated result gives numeric estimates; the race card and the notes stay reachable", { skip: skipReason }, async () => {
  const state = seededState({ performanceResults: [{ distanceKm: 10, timeMinutes: 50, date: localDay(-20), kind: "race_best", source: "self_reported" }] });
  const { page } = await openCp("e2e-areas-forecast@example.test", { state, path: "/peki?view=forecast" });
  const forecast = page.getByTestId("peki-race-forecast");
  const cards = forecast.getByTestId("peki-forecast-card");
  await cards.first().waitFor();
  assert.equal(await cards.count(), 4);
  const target = forecast.locator(".peki-forecast-card.is-target");
  assert.equal(await target.count(), 1, "only the race distance is marked");
  await target.getByText("Your race").waitFor();
  assert.match(await cards.nth(0).locator(".peki-forecast-value").first().innerText(), /\d+:\d\d/, "the 5 km card shows a numeric estimate");
  // Phase 9.5f: the legend sits behind the info button next to the heading.
  await forecast.getByTitle("Forecast terms").click();
  await forecast.getByTestId("peki-forecast-legend").waitFor();
  const notes = forecast.getByTestId("peki-forecast-notes");
  await notes.locator("summary").click();
  await notes.getByText(/Models used:/).waitFor();
  await forecast.getByTestId("peki-5k-test").locator("summary").click();
  await forecast.getByText("Coach Peki never adds this test to your plan automatically.").waitFor();
  await page.getByRole("button", { name: "Scientific foundations & methodology →" }).click();
  await expectArea(page, "analysis");
  await page.locator("#peki-methodology").waitFor();
  // Phase 8.5: the methodology stays and links into the knowledge library (deep link to the training category).
  await page.getByTestId("peki-knowledge-link").click();
  await page.waitForURL(/\/faq\?cat=training$/);
  await page.getByTestId("knowledge-library").and(page.locator('[data-view="category"]')).waitFor();
});

test("attention links on the overview open the matching section in the plan area", { skip: skipReason }, async () => {
  const state = seededState();
  const workout = allWorkouts(state).filter((item) => item.kind !== "race" && item.date < localDay() && item.status === "planned").at(-1);
  assert.ok(workout);
  const run = { id: "e2e-areas-run", activity_type: "running", activity_date: workout.date + "T07:00:00.000Z", duration: 40, duration_minutes: 40,
    distance_km: workout.distanceKm || 6, source: "screenshot", source_key: "e2e-areas-run", validation_status: "user_confirmed", metadata: {} };
  const { page } = await openCp("e2e-areas-attention@example.test", { state, activities: [run] });
  const attention = page.getByTestId("cp-attention");
  await attention.getByRole("button", { name: /run\(s\) to link/ }).click();
  await expectArea(page, "plan");
  await page.getByTestId("peki-match-suggestions").waitFor();
});

test("completed sessions show the saved feedback in their details", { skip: skipReason }, async () => {
  const state = seededState();
  const done = allWorkouts(state).filter((item) => item.kind !== "race" && item.date <= localDay()).at(-1);
  done.status = "completed";
  done.feedback = { rpe: 6, recovery: "normal", pain: "none", savedAt: new Date().toISOString() };
  const { page } = await openCp("e2e-areas-feedback@example.test", { state, path: "/peki?view=plan" });
  await page.locator("#peki-week-view").waitFor();
  // The completed session may lie in the previous calendar week (e.g. on a Monday without a past session).
  if (!(await page.locator(".peki-day-workout.is-completed").count())) await page.getByRole("button", { name: "Previous week" }).click();
  const card = page.locator(".peki-day-workout.is-completed").first();
  await card.locator("summary").click();
  const feedback = card.getByTestId("peki-workout-feedback");
  await feedback.waitFor();
  assert.match(await feedback.innerText(), /Effort 6\/10 · Pain \/ discomfort: None · Recovery: Normal/);
});

for (const locale of ["en", "de-CH"]) {
  test(`phone (${locale}): the five area tabs fit without clipping and no area overflows`, { skip: skipReason }, async () => {
    const { page } = await openCp(`e2e-areas-layout-${locale}@example.test`, { state: seededState({ goalTimeMinutes: 50 }), locale });
    await page.getByTestId("cp-race-card").waitFor();
    const tabs = page.getByRole("tablist").first();
    const layout = await tabs.evaluate((list) => ({ list: list.scrollWidth - list.clientWidth,
      clipped: [...list.querySelectorAll("button")].filter((button) => button.scrollWidth > button.clientWidth + 1 || button.getBoundingClientRect().right > list.getBoundingClientRect().right + 1).map((button) => button.innerText) }));
    assert.equal(layout.list <= 1, true, "the tab bar does not scroll");
    assert.deepEqual(layout.clipped, [], "no tab label is clipped");
    for (let index = 0; index < AREAS.length; index += 1) {
      await tabs.getByRole("tab").nth(index).click();
      await page.getByTestId(AREAS[index][2]).waitFor();
      assert.ok(await overflow(page) <= 1, `${AREAS[index][0]} has no horizontal overflow`);
    }
  });
}

test("Phase 8.4d: CP tabs work with arrow keys; compact plan, forecast checklist and the automation switch stay operable", { skip: skipReason }, async () => {
  const { page } = await openCp("e2e-areas-84d@example.test", { state: seededState() });
  await expectArea(page, "overview");
  // Roving tab index: only the selected tab is in the tab order.
  const tabs = page.getByRole("tab");
  assert.equal(await tabs.count(), 5);
  assert.deepEqual(await tabs.evaluateAll((items) => items.map((item) => item.tabIndex)), [0, -1, -1, -1, -1]);
  await page.getByRole("tab", { name: "Overview", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expectArea(page, "plan");
  assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), "Plan");
  await page.keyboard.press("End");
  await expectArea(page, "adaptive");
  await page.keyboard.press("ArrowRight"); // wraps around
  await expectArea(page, "overview");
  await page.keyboard.press("ArrowLeft");
  await expectArea(page, "adaptive");
  await page.keyboard.press("Home");
  await expectArea(page, "overview");
  assert.equal(await page.getByRole("tab", { name: "Overview", exact: true }).getAttribute("tabindex"), "0");

  // Plan: descriptions are collapsed by default; the week focus sits behind an info button.
  await page.getByRole("tab", { name: "Plan", exact: true }).click();
  const details = page.locator(".peki-day-workout .peki-workout-details");
  assert.ok(await details.count() > 0);
  assert.equal(await details.evaluateAll((items) => items.filter((item) => item.open).length), 0, "workout descriptions start collapsed");
  await page.getByRole("button", { name: "Previous week" }).waitFor();
  await page.getByRole("button", { name: "Next week" }).waitFor();

  // Forecasts: one shared checklist; "Add" opens the benchmark form.
  await page.getByRole("tab", { name: "Forecasts", exact: true }).click();
  const checklist = page.getByTestId("peki-forecast-checklist");
  await checklist.waitFor();
  assert.equal(await checklist.evaluate((item) => item.open), true, "open while no numeric forecast exists");
  assert.equal(await page.locator("#peki-benchmark-form").evaluate((item) => item.open), false);
  await checklist.getByRole("button", { name: "Add" }).click();
  await waitFor(async () => page.locator("#peki-benchmark-form").evaluate((item) => item.open));

  // Adaptive: the automation setting is an accessible switch (still off without server release).
  await page.getByRole("tab", { name: "Adaptive", exact: true }).click();
  const toggle = page.getByRole("switch", { name: "Automatic plan adjustments" });
  await toggle.waitFor();
  assert.equal(await toggle.isChecked(), false);
  assert.equal(await overflow(page), 0);
  assert.equal(saveCalls().length, 0, "navigating and expanding never saves");
});
