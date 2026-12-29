// Simulated browser tests (Supabase test double, no network) for Phase 9.5e: tappable week days with day details
// in the CP overview, the jump to a session, the compact training plan (rows that open details and actions), the
// weekly volume bars as week navigation, the pace tiles and the race-day note only in the race week. Engine 1.1.0
// plans and an isolated engine 2.0.0 plan (generated locally in test-only context; nothing is enabled on a server).
// All data is synthetic.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { generatePekiPlan, weekCalendar, selectCalendarWeek, normalizePlanCalendar } from "../../shared/domain/peki/pekiEngine.ts";
import { generateScientificPlan } from "../../shared/domain/peki/scientific/planner.ts";
import { TEST_ONLY_CONTEXT } from "../../shared/domain/peki/scientific/config.ts";
import { callsTo, localDay, pinClock, skipReason, startApp, zurichNoonAnchor } from "./support/harness.mjs";
import { e2eClock } from "./support/supabaseDouble.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const openContexts = [];
afterEach(async () => { await Promise.all(openContexts.splice(0).map((context) => context.close())); });
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const saveCalls = () => callsTo(app.double, "/rest/v1/rpc/peki_save_coach_state");
const allWorkouts = (state) => state.plan.weeks.flatMap((week) => week.workouts);

/** Synthetic 1.1.0 plan that started 8 days ago; one past session is completed, one is missed. */
function legacyState() {
  const plan = generatePekiPlan({ eventName: "E2E 95e Marathon", eventDate: localDay(100), distanceKm: 42.195, goalTimeMinutes: 225, currentWeeklyKm: 38, recentLongestKm: 21,
    experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-8) });
  const past = plan.weeks.flatMap((week) => week.workouts).filter((workout) => workout.date < localDay() && workout.kind !== "race");
  past[0].status = "completed";
  past[0].feedback = { rpe: 5, recovery: "normal", pain: "none", savedAt: past[0].date + "T18:00:00.000Z" };
  if (past[1]) past[1].status = "missed";
  return { schemaVersion: 1, plan, history: [] };
}

/** Synthetic 2.0.0 plan, generated locally in the test-only context from synthetic runs of the last four weeks. */
function scientificState() {
  const activities = [];
  for (let week = 0; week < 4; week += 1) {
    for (const offset of [1, 3, 5]) activities.push({ id: `e2e-95e-run-${week}-${offset}`, type: "running", date: localDay(-(offset + week * 7)) + "T05:00:00.000Z", duration: 45, distance: 7.5, source: "screenshot", validationStatus: "user_confirmed" });
    activities.push({ id: `e2e-95e-long-${week}`, type: "running", date: localDay(-(6 + week * 7)) + "T05:00:00.000Z", duration: 90, distance: 14.5, source: "screenshot", validationStatus: "user_confirmed" });
  }
  const result = generateScientificPlan({
    profile: { eventName: "E2E 95e HM 2.x", eventDate: localDay(7 * 16), distanceKm: 21.0975, currentWeeklyKm: 0, recentLongestKm: 0, experience: "regular",
      trainingDays: [1, 3, 5, 6], footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [],
      readiness: { reportedAt: new Date().toISOString(), recovery: "fresh", complaints: "none" } },
    activities, now: new Date().toISOString(), context: TEST_ONLY_CONTEXT, planId: "95e00000-0000-4000-8000-000000000001" });
  assert.equal(result.status, "planCandidate", "the synthetic 2.x plan is generated");
  return { schemaVersion: 1, plan: result.plan, history: [] };
}

async function openCp(email, state, { path = "/peki", locale, viewport = PHONE } = {}) {
  const user = app.double.addUser({ email });
  app.double.setCoachState(user, state);
  const context = await app.newContext({ user, ...viewport, ...(locale ? { locale } : {}) });
  openContexts.push(context);
  const page = await context.newPage();
  await page.goto(path);
  return { user, page };
}

test("9.5e overview: every day of the week is tappable and shows its sessions; a session opens in the plan", { skip: skipReason }, async () => {
  const state = legacyState();
  const { page } = await openCp("e2e-95e-overview@example.test", state);
  await page.getByTestId("cp-day-detail").waitFor();
  const dots = page.getByRole("list", { name: "Training days this week" }).getByRole("button");
  assert.equal(await dots.count(), 7, "seven day buttons");
  assert.equal(await dots.evaluateAll((items) => items.filter((item) => item.getAttribute("aria-pressed") === "true").length), 1, "one selected day");
  const weeks = normalizePlanCalendar(state.plan.weeks);
  const current = selectCalendarWeek(weeks, localDay());
  const days = weekCalendar(current);
  const detail = page.getByTestId("cp-day-detail");
  for (const [index, day] of days.entries()) {
    await dots.nth(index).click();
    assert.equal(await dots.nth(index).getAttribute("aria-pressed"), "true");
    const text = await detail.innerText();
    if (!day.workouts.length) assert.match(text, /Free day: no session planned\.|Plan starts later|After the event/, `${day.date}: a free day says so`);
    for (const workout of day.workouts) {
      const expected = workout.status === "completed" ? "Done" : workout.status === "missed" ? "Missed" : "Open";
      assert.ok(text.includes(expected), `${day.date}: status ${expected} is shown`);
    }
  }
  // Day states are distinguishable: done, missed, open and free.
  const states = await page.getByRole("list", { name: "Training days this week" }).locator("li").evaluateAll((items) => items.map((item) => item.className));
  for (const [index, day] of days.entries()) {
    const expected = day.workouts.some((w) => w.status === "completed") ? "is-done" : day.workouts.some((w) => w.status === "missed") ? "is-missed" : day.workouts.length ? "is-planned" : "is-empty";
    assert.ok(states[index].includes(expected), `${day.date}: ${expected}`);
  }
  // A session in the day details opens exactly that session in the plan (week, highlight, details open).
  const index = days.findIndex((day) => day.workouts.length);
  await dots.nth(index).click();
  const target = days[index].workouts[0];
  await detail.getByRole("button").first().click();
  await page.getByRole("tab", { name: "Plan", exact: true, selected: true }).waitFor();
  const focused = page.getByTestId("peki-focused-workout");
  await focused.waitFor();
  assert.equal(await focused.getAttribute("id"), `peki-workout-${target.id}`);
  assert.equal(await focused.locator("details").evaluate((node) => node.open), true, "its details are open");
  assert.equal(saveCalls().length, 0, "browsing saves nothing");
});

test("9.5e overview: «Let's go» opens the next session itself in the plan", { skip: skipReason }, async () => {
  const state = legacyState();
  const next = allWorkouts(state).find((workout) => workout.status === "planned" && workout.date >= localDay() && workout.kind !== "race");
  const { page } = await openCp("e2e-95e-next@example.test", state);
  await page.getByTestId("cp-next-session").getByRole("button", { name: /^Let's go · / }).click();
  const focused = page.getByTestId("peki-focused-workout");
  await focused.waitFor();
  assert.equal(await focused.getAttribute("id"), `peki-workout-${next.id}`);
  await page.waitForFunction((id) => { const box = document.getElementById(id)?.getBoundingClientRect(); return Boolean(box) && box.top < window.innerHeight && box.bottom > 0; }, `peki-workout-${next.id}`);
});

// The jump could run before the plan view was shown and then did nothing. It depended on timing and was only visible when
// the session is far down in the week, so every weekday is checked with the unfavourable timing.
test("9.5e overview: «Let's go» scrolls to today's session on every day of the week", { skip: skipReason }, async () => {
  const DAY = 86_400_000, iso = (ms) => new Date(ms).toISOString().slice(0, 10);
  const noon = zurichNoonAnchor(), seen = new Set();
  try {
    for (let back = 0; back < 7; back += 1) {
      const now = noon - back * DAY, today = iso(now), weekday = new Date(now).getUTCDay();
      seen.add(weekday);
      const plan = generatePekiPlan({ eventName: "E2E jump", eventDate: iso(now + 100 * DAY), distanceKm: 42.195, currentWeeklyKm: 38, recentLongestKm: 21,
        experience: "experienced", trainingDays: weekday === 4 ? [4, 6, 1] : [weekday, (weekday + 3) % 7], footballDays: [], otherSportDays: [], performanceResults: [], today: iso(now - 8 * DAY) });
      const next = plan.weeks.flatMap((week) => week.workouts).find((workout) => workout.date >= today);
      assert.equal(next.date, today, `weekday ${weekday}: a session today`);
      e2eClock.offsetMs = now - Date.now();
      const user = app.double.addUser({ email: `e2e-95e-jump-${weekday}@example.test` });
      app.double.setCoachState(user, { schemaVersion: 1, plan, history: [] });
      const context = await pinClock(await app.newContext({ user, ...PHONE }), now);
      const page = await context.newPage();
      await page.goto("/peki");
      const start = page.getByTestId("cp-next-session").getByRole("button", { name: /^Let's go · / });
      await start.waitFor();
      // The next frame comes at once, i.e. before a view that is rendered later than the tap: the order that lost the jump.
      await page.evaluate(() => {
        const frame = window.requestAnimationFrame.bind(window);
        let early = 20;
        window.requestAnimationFrame = (callback) => early-- > 0 ? (queueMicrotask(() => callback(performance.now())), 0) : frame(callback);
      });
      await start.click();
      const focused = page.getByTestId("peki-focused-workout");
      await focused.waitFor();
      assert.equal(await focused.getAttribute("id"), `peki-workout-${next.id}`);
      // Scrolled to the session itself: at the top below the header, or as far down as the page goes.
      await page.waitForFunction((id) => {
        const { top, bottom } = document.getElementById(id).getBoundingClientRect(), end = document.documentElement.scrollHeight - innerHeight;
        return scrollY > 0 && top >= 0 && top < innerHeight && bottom > 0 && (top < 160 || scrollY >= end - 2);
      }, `peki-workout-${next.id}`, { timeout: 10_000 }).catch(() => assert.fail(`weekday ${weekday}: not scrolled to the session`));
      await context.close();
    }
  } finally { e2eClock.offsetMs = 0; }
  assert.equal(seen.size, 7);
});

test("9.5e plan: compact rows open details and actions; volume bars navigate weeks; race note only in the race week", { skip: skipReason }, async () => {
  const state = legacyState();
  const weeks = normalizePlanCalendar(state.plan.weeks);
  const current = selectCalendarWeek(weeks, localDay());
  const { page } = await openCp("e2e-95e-plan@example.test", state, { path: "/peki?view=plan" });
  const week = page.locator("#peki-week-view");
  await week.waitFor();
  // Rows are collapsed; tapping a row shows purpose, structure and the actions.
  const rows = week.locator(".peki-day-workout");
  assert.ok(await rows.count() > 0);
  assert.equal(await rows.locator("details[open]").count(), 0, "rows start collapsed");
  const planned = week.locator(".peki-day-workout.is-planned").first();
  assert.equal(await planned.getByRole("button", { name: "Start reflection" }).isVisible(), false, "actions are folded away");
  await planned.locator("summary").click();
  await planned.getByRole("button", { name: "Start reflection" }).waitFor();
  assert.match(await planned.innerText(), /Purpose:/);
  // Weekly volume: one bar per plan week, the current one marked; a bar selects its week.
  const chart = page.getByTestId("cp-volume-chart");
  const bars = chart.getByRole("button");
  assert.equal(await bars.count(), weeks.length, "one bar per plan week");
  assert.equal(await chart.locator("li.is-current").count(), 1);
  assert.match(await bars.nth(current.number - 1).getAttribute("aria-label"), new RegExp(`^Week ${current.number}: [\\d.]+ km of [\\d.]+ km$`));
  await bars.nth(weeks.length - 1).click();
  await page.getByRole("heading", { name: new RegExp(`^Week ${weeks.length}`) }).waitFor();
  assert.equal(await bars.nth(weeks.length - 1).getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator("p.peki-race-day").count(), 1, "race-day note in the race week");
  await page.getByRole("button", { name: "Current week", exact: true }).click();
  await page.getByRole("heading", { name: new RegExp(`^Week ${current.number}`) }).waitFor();
  assert.equal(await page.locator("p.peki-race-day").count(), 0, "no race-day note in other weeks");
  // Head: race date, no "Not set" placeholder, no history line for a first plan.
  const summary = page.getByTestId("cp-plan-summary");
  assert.match(await summary.innerText(), /Race date/);
  assert.equal(await summary.getByText("Not set").count(), 0);
  assert.equal(await page.getByText(/earlier plan version/).count(), 0);
  // Without a race or test result and without linked easy runs no pace tiles are invented.
  assert.equal(await page.getByTestId("peki-plan-paces").count(), 0, "no pace tiles without existing ranges");
});

test("9.5e plan: pace tiles show only the existing estimated ranges; German labels and Swiss numbers", { skip: skipReason }, async () => {
  const plan = generatePekiPlan({ eventName: "E2E 95e 10K", eventDate: localDay(70), distanceKm: 10, goalTimeMinutes: 48, currentWeeklyKm: 30, recentLongestKm: 12,
    experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], today: localDay(-8),
    performanceResults: [{ distanceKm: 10, timeMinutes: 50, date: localDay(-20), kind: "race_best", source: "self_reported" }] });
  const runs = [];
  for (let index = 0; index < 8; index += 1) runs.push({ id: `e2e-95e-pace-${index}`, activity_type: "running", activity_date: localDay(-2 - index * 3) + "T07:00:00.000Z", duration: 40, duration_minutes: 40, distance_km: 7,
    source: "screenshot", source_key: `e2e-95e-pace-${index}`, validation_status: "user_confirmed", metadata: {} });
  const user = app.double.addUser({ email: "e2e-95e-paces@example.test" });
  app.double.setCoachState(user, { schemaVersion: 1, plan, history: [] });
  for (const row of runs) app.double.db.activities.push({ user_id: user.id, ...row });
  const context = await app.newContext({ user, ...PHONE, locale: "de-CH" });
  openContexts.push(context);
  const page = await context.newPage();
  await page.goto("/peki?view=plan");
  const paces = page.getByTestId("peki-plan-paces");
  await paces.waitFor();
  await paces.locator("summary").click();
  const tiles = paces.locator(".peki-pace-tile");
  assert.ok(await tiles.count() >= 3, "one tile per estimated zone");
  for (const text of await tiles.allInnerTexts()) assert.match(text, /\d:\d\d–\d:\d\d min\/km/, `tile with a range: ${text}`);
  // The analysis shows the same tiles.
  await page.getByRole("tab", { name: "Analyse", exact: true }).click();
  const analysisTiles = page.getByTestId("peki-training-paces").locator(".peki-pace-tile");
  assert.equal(await analysisTiles.count(), await tiles.count(), "same ranges in plan and analysis");
  await page.getByRole("tab", { name: "Plan", exact: true }).click();
  assert.match(await page.getByTestId("cp-plan-summary").innerText(), /Renndatum/);
});

test("9.5e: an engine 2.0.0 plan (isolated test data) shows time-based rows, the overview day details and the volume bars", { skip: skipReason }, async () => {
  const state = scientificState();
  assert.equal(state.plan.engineVersion, "2.0.2");
  const { page } = await openCp("e2e-95e-scientific@example.test", state);
  await page.getByTestId("cp-day-detail").waitFor();
  await page.getByRole("tab", { name: "Plan", exact: true }).click();
  const week = page.locator("#peki-week-view");
  await week.waitFor();
  // Scientific sessions show their planned time; the details keep the segments.
  const row = week.locator(".peki-day-workout").first();
  if (!(await row.count())) await page.getByRole("button", { name: "Next week" }).click();
  const first = week.locator(".peki-day-workout").first();
  assert.match(await first.locator(".peki-workout-load").innerText(), /\d+ min|\d+ h/);
  await first.locator("summary").click();
  await first.getByTestId("peki-workout-steps").waitFor();
  await page.getByTestId("cp-volume-chart").waitFor();
  assert.equal(saveCalls().filter((call) => call.body?.p_state?.plan?.planId === state.plan.planId).length, 0, "viewing saves nothing");
});

for (const width of [320, 375, 430]) {
  test(`9.5e layout at ${width} px: overview and plan without horizontal overflow`, { skip: skipReason }, async () => {
    const { page } = await openCp(`e2e-95e-layout-${width}@example.test`, legacyState(), { viewport: { viewport: { width, height: 800 }, isMobile: true, hasTouch: true } });
    await page.getByTestId("cp-day-detail").waitFor();
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(await overflow() <= 1, "overview fits");
    await page.getByRole("tab", { name: "Plan", exact: true }).click();
    await page.locator("#peki-week-view").waitFor();
    await page.locator(".peki-day-workout summary").first().click();
    assert.ok(await overflow() <= 1, "plan fits with an open row");
  });
}
