// Simulated browser tests (Supabase test double, no network) for Phase 9.5f: the RPE guide in collapsed plan rows
// (P3 of 9.5e), the latest plan adjustment in the overview with the existing undo (C5), the analysis with its empty
// state and weekly chart, the forecast status line and the adaptive status banner for engine 1.1.0 and an isolated
// engine 2.0.0 plan (generated locally in test-only context; nothing is enabled on a server). All data is synthetic.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { generateScientificPlan } from "../../shared/domain/peki/scientific/planner.ts";
import { TEST_ONLY_CONTEXT } from "../../shared/domain/peki/scientific/config.ts";
import { callsTo, localDay, pinClock, skipReason, startApp, waitFor } from "./support/harness.mjs";
import { e2eClock } from "./support/supabaseDouble.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const openContexts = [];
afterEach(async () => {
  await Promise.all(openContexts.splice(0).map((context) => context.close()));
  Object.assign(app?.double.config ?? {}, { pekiServerEnabled: false, pekiStatusError: false, scientificNow: null });
  e2eClock.offsetMs = 0;
});
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const adaptiveCalls = (user, action) => callsTo(app.double, "/functions/v1/peki-adaptive").filter((call) => call.userId === user.id && (!action || call.body?.action === action));
const historyReads = (user) => callsTo(app.double, "/rest/v1/peki_adaptation_events").filter((call) => call.userId === user.id && call.method === "GET");
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Synthetic 1.1.0 plan that started 8 days ago; without a race result no individual pace range exists. */
function legacyState(extra = {}) {
  const plan = generatePekiPlan({ eventName: "E2E 95f 10K", eventDate: localDay(60), distanceKm: 10, currentWeeklyKm: 20, recentLongestKm: 10,
    experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-8), ...extra });
  return { schemaVersion: 1, plan, history: [] };
}
/** One fixed calendar week, Monday to Sunday: what the check after a break may change depends on the weekday, never on the day the suite runs. */
const RETURN_WEEK = ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"];
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const shiftDay = (day, offset) => new Date(Date.parse(day + "T12:00:00Z") + offset * 86_400_000).toISOString().slice(0, 10);
const noonOf = (day) => day + "T11:00:00.000Z"; // 12:00 in Zurich (winter time)
/** Server, sign-in and (with `context`) page clock at noon of `day`. */
async function setDay(day, context) {
  app.double.config.scientificNow = noonOf(day);
  e2eClock.offsetMs = Date.parse(noonOf(day)) - Date.now();
  if (context) await pinClock(context, Date.parse(noonOf(day)));
}
/** 2.x plan started 6 weeks before `today` with regular runs; the last run is `lastRun` days ago. */
function returnState(lastRun, today) {
  const localDay = (offset) => shiftDay(today, offset);
  const start = -42, rows = [];
  for (let day = start - 28; day <= -lastRun; day += 1) if ([1, 3, 6].includes(((day % 7) + 7) % 7)) rows.push(day);
  if (rows.at(-1) !== -lastRun) rows.push(-lastRun);
  const activities = rows.map((day) => ({ id: `e2e-return-${lastRun}-${day}`, type: "running", date: localDay(day) + "T05:00:00.000Z", duration: 50, distance: 8, source: "screenshot", validationStatus: "user_confirmed" }));
  const now = localDay(start) + "T08:00:00.000Z";
  const result = generateScientificPlan({
    profile: { eventName: "E2E return HM", eventDate: localDay(7 * 10), distanceKm: 21.0975, currentWeeklyKm: 0, recentLongestKm: 0, experience: "regular",
      trainingDays: [1, 3, 5, 6], footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [],
      readiness: { reportedAt: now, recovery: "fresh", complaints: "none" } },
    activities: activities.filter((a) => a.date < now), now, context: TEST_ONLY_CONTEXT, planId: "95f00000-0000-4000-8000-000000000003" });
  assert.equal(result.status, "planCandidate", "the synthetic 2.x plan is generated");
  return { state: { schemaVersion: 1, plan: result.plan, history: [] }, rows: activities.map((a) => ({ id: a.id, activity_type: "running", activity_date: a.date,
    duration: a.duration, duration_minutes: a.duration, distance_km: a.distance, source: "screenshot", source_key: a.id, validation_status: "user_confirmed", metadata: {} })) };
}
function scientificState() {
  const activities = [];
  for (let week = 0; week < 4; week += 1) {
    for (const offset of [1, 3, 5]) activities.push({ id: `e2e-95f-run-${week}-${offset}`, type: "running", date: localDay(-(offset + week * 7)) + "T05:00:00.000Z", duration: 45, distance: 7.5, source: "screenshot", validationStatus: "user_confirmed" });
    activities.push({ id: `e2e-95f-long-${week}`, type: "running", date: localDay(-(6 + week * 7)) + "T05:00:00.000Z", duration: 90, distance: 14.5, source: "screenshot", validationStatus: "user_confirmed" });
  }
  const result = generateScientificPlan({
    profile: { eventName: "E2E 95f HM 2.x", eventDate: localDay(7 * 16), distanceKm: 21.0975, currentWeeklyKm: 0, recentLongestKm: 0, experience: "regular",
      trainingDays: [1, 3, 5, 6], footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [],
      readiness: { reportedAt: new Date().toISOString(), recovery: "fresh", complaints: "none" } },
    activities, now: new Date().toISOString(), context: TEST_ONLY_CONTEXT, planId: "95f00000-0000-4000-8000-000000000002" });
  assert.equal(result.status, "planCandidate", "the synthetic 2.x plan is generated");
  return { schemaVersion: 1, plan: result.plan, history: [] };
}
/** Synthetic confirmed runs on the given day offsets (distance in km, 6 min/km). */
const runs = (offsets) => offsets.map((offset, index) => ({ id: `e2e-95f-a-${index}`, activity_type: "running", activity_date: localDay(offset) + "T07:00:00.000Z",
  duration: 48, duration_minutes: 48, distance_km: 8, source: "screenshot", source_key: `e2e-95f-a-${index}`, validation_status: "user_confirmed", metadata: {} }));
function event(user, id, extra = {}) {
  const row = { id, user_id: user.id, action: "reduce_effort", reason_key: "Reduce next hard session", applied_at: new Date(Date.now() - 3_600_000).toISOString(),
    before_snapshot: { distanceKm: 8 }, after_snapshot: { distanceKm: 6 }, data_basis_keys: [], heuristic_keys: [], evidence_claim_ids: [], reverted_at: null, ...extra };
  app.double.db.peki_adaptation_events.push(row);
  return row;
}
async function openCp(email, state, { path = "/peki", locale, viewport = PHONE, activities = [], setup, day } = {}) {
  if (day) await setDay(day);
  const user = app.double.addUser({ email });
  if (state) app.double.setCoachState(user, state);
  for (const row of activities) app.double.db.activities.push({ user_id: user.id, ...row });
  setup?.(user);
  const context = await app.newContext({ user, ...viewport, ...(locale ? { locale } : {}) });
  openContexts.push(context);
  if (day) await setDay(day, context);
  const page = await context.newPage();
  await page.goto(path);
  return { user, page, context };
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const [locale, label] of [["en", "en"], ["de-CH", "de"]]) {
  test(`9.5f P3 (${label}): a collapsed plan row shows the stored RPE when no pace range exists`, { skip: skipReason }, async () => {
    const state = legacyState();
    const { page } = await openCp(`e2e-95f-rpe-${label}@example.test`, state, { path: "/peki?view=plan", locale });
    const rows = page.locator(".peki-day-workout summary.peki-workout-row");
    await rows.first().waitFor();
    const guides = page.getByTestId("peki-row-guide");
    assert.ok(await guides.count() > 0, "rows show a guide");
    const texts = await guides.allInnerTexts();
    for (const text of texts) assert.match(text, /RPE|CP-RPE/, "without a pace range the row shows the effort (RPE)");
    assert.equal(texts.some((text) => /min\/km/.test(text)), false, "no pace is invented");
    // The guide is visible while the row is still collapsed.
    assert.equal(await page.locator(".peki-workout-details[open]").count(), 0);
    assert.equal(await guides.first().isVisible(), true);
  });
}

test("9.5f P3: with an individual pace range the row keeps showing the range", { skip: skipReason }, async () => {
  const state = legacyState({ performanceDistanceKm: 10, performanceTimeMinutes: 50, performanceDate: localDay(-20) });
  const { page } = await openCp("e2e-95f-pace@example.test", state, { path: "/peki?view=plan", activities: runs([-2, -9, -11, -16, -18, -23]) });
  await page.locator(".peki-day-workout summary").first().waitFor();
  const texts = await page.getByTestId("peki-row-guide").allInnerTexts();
  assert.ok(texts.some((text) => /\d:\d\d–\d:\d\d min\/km/.test(text)), "existing pace ranges stay in the rows");
});

test("9.5f C5: the overview shows the latest adjustment; its undo link opens the existing undo in the history", { skip: skipReason }, async () => {
  const state = legacyState();
  // An automatic adjustment as the server stores it in the plan (structured change): never quoted raw by Coach Peki.
  state.plan.adjustments = [{ id: "e2e-95f-adj", createdAt: new Date(Date.now() - 3_600_000).toISOString(), reason: "Reduce next hard session",
    change: JSON.stringify({ before: { distanceKm: 8 }, after: { distanceKm: 6 }, ruleVersion: "1" }) }];
  const { user, page } = await openCp("e2e-95f-c5@example.test", state, { setup: (owner) => event(owner, "e2e-95f-event") });
  const card = page.getByTestId("cp-last-change");
  await card.waitFor();
  const text = await card.innerText();
  assert.match(text, /Latest adjustment/);
  assert.match(text, /Reduce next hard session/);
  assert.match(text, /8 km → 6 km/);
  assert.doesNotMatch(await page.getByTestId("cp-coach-message").innerText(), /\{|ruleVersion/, "the coach message never shows the raw change record");
  const reads = historyReads(user).length;
  assert.equal(reads, 1, "the history is read once and shared with the overview");
  await card.getByTestId("cp-last-change-undo").click();
  await page.getByRole("tab", { name: "Adaptive", exact: true, selected: true }).waitFor();
  const section = page.getByTestId("peki-adaptive-preview");
  const entry = section.locator("#peki-adaptation-e2e-95f-event");
  await entry.waitFor();
  assert.equal(await section.locator(".peki-adaptive-history").evaluate((item) => item.open), true, "the history opens at the adjustment");
  assert.equal(await entry.evaluate((item) => item.classList.contains("is-focused")), true);
  assert.equal(adaptiveCalls(user, "revert").length, 0, "the link itself undoes nothing");
  await entry.getByRole("button", { name: "Undo adjustment" }).click();
  await section.getByText("Reverted").first().waitFor();
  assert.equal(adaptiveCalls(user, "revert").length, 1, "the existing undo sends one revert");
  assert.equal(adaptiveCalls(user, "revert")[0].body.eventId, "e2e-95f-event");
  await pause(300);
  assert.equal(historyReads(user).length, reads, "no further history read by the overview");
});

test("9.5f C5: a reverted adjustment offers no undo; without plan changes no placeholder is shown", { skip: skipReason }, async () => {
  const { page } = await openCp("e2e-95f-c5-reverted@example.test", legacyState(), { setup: (owner) => event(owner, "e2e-95f-reverted", { reverted_at: new Date().toISOString() }) });
  const card = page.getByTestId("cp-last-change");
  await card.waitFor();
  assert.match(await card.innerText(), /Reverted/);
  assert.equal(await card.getByTestId("cp-last-change-undo").count(), 0, "no undo for a reverted adjustment");

  const fresh = await openCp("e2e-95f-c5-none@example.test", legacyState());
  await fresh.page.getByTestId("cp-day-detail").waitFor();
  await pause(500);
  assert.equal(await fresh.page.getByTestId("cp-last-change").count(), 0, "no latest-adjustment card without a plan change");
});

test("9.5f C5 (2.x, isolated): a plan check change is shown without undo while the plan check is not available", { skip: skipReason }, async () => {
  const state = scientificState();
  state.plan.adjustments = [...state.plan.adjustments, { id: "peki-revision:95f00000-0000-4000-8000-0000000000aa", createdAt: new Date().toISOString(),
    reason: "Confirmed scientific revision 1 (LONG_RUN_STEP_CANDIDATE).", change: JSON.stringify({ revision: 1, before: [{}], after: [{}] }) }];
  const { user, page } = await openCp("e2e-95f-c5-sci@example.test", state);
  const card = page.getByTestId("cp-last-change");
  await card.waitFor();
  assert.match(await card.innerText(), /Plan check confirmed/);
  assert.match(await card.innerText(), /1 session changed/);
  assert.equal(await card.getByTestId("cp-last-change-undo").count(), 0, "no undo without the released plan check");
  await page.getByRole("tab", { name: "Adaptive", exact: true }).click();
  const section = page.getByTestId("peki-adaptive-preview");
  await section.getByTestId("peki-adaptive-not-applicable").waitFor();
  assert.match(await section.innerText(), /Plan engine\s*2\.1\.1/);
  assert.equal(await section.getByRole("switch").count(), 0);
  await pause(400);
  assert.equal(adaptiveCalls(user).length, 0, "no legacy status, review, history or undo call for a 2.x plan");
  assert.equal(historyReads(user).length, 0);
});

test("9.5f analysis: without runs one empty state; with runs figures, a weekly chart and no invented zero weeks", { skip: skipReason }, async () => {
  const empty = await openCp("e2e-95f-analysis-empty@example.test", legacyState(), { path: "/peki?view=analysis" });
  const panel = empty.page.getByTestId("peki-training-analysis");
  await panel.getByTestId("peki-analysis-empty").waitFor();
  assert.equal(await panel.getByTestId("peki-week-chart").count(), 0, "no empty bars");
  assert.equal(await panel.getByTestId("peki-history-kpis").count(), 0, "no zero tiles");
  assert.doesNotMatch(await panel.innerText(), /0 km/, "missing data is not shown as 0 km");

  const { page } = await openCp("e2e-95f-analysis@example.test", legacyState(), { path: "/peki?view=analysis", activities: runs([-9, -11, -16, -18, -23]) });
  const chart = page.getByTestId("peki-week-chart");
  await chart.waitFor();
  const bars = chart.locator("li");
  assert.equal(await bars.count(), 9, "eight completed weeks and the current week");
  const labels = await bars.evaluateAll((items) => items.map((item) => item.getAttribute("aria-label")));
  assert.ok(labels.some((text) => /no runs/.test(text)), "weeks without runs say so");
  assert.ok(labels.some((text) => /16 km · 2×/.test(text)), "distance and number of runs per week");
  assert.equal(labels.filter((text) => /\b0 km/.test(text)).length, 0, "no week shows an invented 0 km");
  const kpis = page.getByTestId("peki-history-kpis");
  assert.match(await kpis.innerText(), /5\s*Usable runs|Usable runs\s*5/);
});

test("9.5f forecasts: one shared status line, the race distance first, per-distance gaps without repeating the reason", { skip: skipReason }, async () => {
  const { page } = await openCp("e2e-95f-forecast@example.test", legacyState({ goalTimeMinutes: 50 }), { path: "/peki?view=forecast" });
  const forecast = page.getByTestId("peki-race-forecast");
  const status = forecast.getByTestId("peki-forecast-status");
  await status.getByText("Forecast unavailable").waitFor();
  const cards = forecast.getByTestId("peki-forecast-card");
  assert.equal(await cards.count(), 4);
  assert.equal(await cards.first().getAttribute("aria-label"), "10 km", "the race distance comes first");
  await cards.first().getByText("Your race").waitFor();
  await cards.first().getByText("50:00").waitFor();
  const missing = await forecast.getByTestId("peki-forecast-missing").allInnerTexts();
  assert.equal(missing.length, 4, "each distance keeps its own gap");
  for (const text of missing) assert.doesNotMatch(text, /Result needed/, "the shared reason is not repeated on every card");
  assert.equal(await forecast.getByText("Result needed", { exact: false }).count(), 0);
  assert.equal(await forecast.getByTestId("peki-forecast-checklist").evaluate((item) => item.open), true);
  for (const card of await cards.all()) assert.doesNotMatch(await card.innerText(), /\d+:\d\d–\d+:\d\d/, "no invented forecast");
});

test("9.5f adaptive: one status banner separates server release, personal setting and engine; failures stay visible", { skip: skipReason }, async () => {
  const { page } = await openCp("e2e-95f-adaptive-off@example.test", legacyState(), { path: "/peki?view=adaptive" });
  const section = page.getByTestId("peki-adaptive-preview");
  const banner = section.getByTestId("peki-adaptive-banner");
  await banner.getByText("CP automation is off on the server.").waitFor();
  assert.equal(await section.locator(".peki-step-chip").first().innerText(), "Preview only");
  assert.match(await section.locator(".peki-auto-strip").innerText(), /Server release\s*Off/);
  // Running Only: the synthetic legacy plan is generated by today's legacy engine (1.3.0; version change only).
  assert.match(await section.locator(".peki-auto-strip").innerText(), /Plan engine\s*1\.3\.0 · compatible/);
  assert.equal(await section.getByRole("switch", { name: "Automatic plan adjustments" }).isDisabled(), true);
  assert.equal(await section.getByText("You can switch this on once the server release is on.", { exact: false }).count(), 0, "no second sentence for the same state");

  app.double.config.pekiStatusError = true;
  const failed = await openCp("e2e-95f-adaptive-error@example.test", legacyState({ automaticAdaptationEnabled: true }), { path: "/peki?view=adaptive" });
  const failedBanner = failed.page.getByTestId("peki-adaptive-banner");
  await failedBanner.getByText("Status unavailable; automatic changes are paused.").waitFor();
  await waitFor(() => failedBanner.evaluate((item) => item.classList.contains("is-alert")), { message: "the failure is shown as an alert" });
});

test("9.5f layout: analysis, forecasts and adaptive view fit 320, 375 and 430 px, also with an opened info", { skip: skipReason }, async () => {
  const state = legacyState({ goalTimeMinutes: 50, performanceResults: [{ distanceKm: 10, timeMinutes: 50, date: localDay(-20), kind: "race_best", source: "self_reported" }] });
  for (const width of [320, 375, 430]) {
    const { page } = await openCp(`e2e-95f-layout-${width}@example.test`, state, { path: "/peki?view=analysis", viewport: { viewport: { width, height: 800 }, isMobile: true, hasTouch: true },
      activities: runs([-9, -11, -16, -18, -23]), setup: (owner) => event(owner, `e2e-95f-layout-${width}`) });
    await page.getByTestId("peki-week-chart").waitFor();
    await page.locator('[data-testid="peki-training-analysis"] .peki-area-head .cp-info summary').click();
    assert.ok(await overflow(page) <= 1, `${width}: analysis`);
    await page.getByRole("tab", { name: "Forecasts", exact: true }).click();
    await page.locator('[data-testid="peki-race-forecast"] .peki-area-head .cp-info summary').click();
    await page.getByTestId("peki-forecast-legend").waitFor();
    assert.ok(await overflow(page) <= 1, `${width}: forecasts`);
    await page.getByRole("tab", { name: "Adaptive", exact: true }).click();
    await page.getByTestId("peki-adaptive-last-change").waitFor();
    assert.ok(await overflow(page) <= 1, `${width}: adaptive`);
  }
});

// The check after a break changes the open units from tomorrow to Sunday; if none is left, those of the next week
// (CP_SCIENTIFIC_RETURN_WEEKEND.md). So the hint is due on every weekday.
for (const [index, day] of RETURN_WEEK.entries()) test(`return after a break (2.x, isolated), ${WEEKDAYS[index]}: the hint is visible without the plan check, changes nothing and stays away in regular training`, { skip: skipReason }, async () => {
  for (const [lastRun, due] of [[21, true], [2, false]]) {
    const { state, rows } = returnState(lastRun, day);
    const { user, page } = await openCp(`e2e-return-${lastRun}-${index}@example.test`, state, { activities: rows, locale: "de-CH", day });
    await page.getByTestId("cp-next-session").waitFor();
    const hint = page.getByTestId("cp-return-hint");
    if (due) await hint.waitFor({ timeout: 8000 }).catch(async () => assert.fail((await page.locator("main").first().innerText()).slice(0, 900)));
    else await pause(1500);
    assert.equal(await hint.count(), due ? 1 : 0, `last run ${lastRun} days ago`);
    if (!due) continue;
    assert.match(await hint.innerText(), /Dein Plan ändert sich erst, wenn du zustimmst/);
    assert.equal(await overflow(page), 0);
    assert.deepEqual(app.double.db.peki_coach_state.find((row) => row.user_id === user.id).state.plan, state.plan, "the stored plan stays as it was");
    const writes = app.double.requests.filter((call) => call.userId === user.id && call.method !== "GET" && /peki_save_coach_state|peki_coach_state/.test(call.path));
    assert.equal(writes.length, 0, "the hint alone writes nothing");
  }
});

/** A runner with the plan check whose last run was three weeks before `day`; the page runs on that day. */
async function openReturn(day, name) {
  const { state, rows } = returnState(21, day);
  const opened = await openCp(`e2e-return-gate-${name}@example.test`, state, { activities: rows, locale: "de-CH", day, viewport: { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true }, setup: (owner) => {
    app.double.scientific.setMode("pilot"); app.double.scientific.setGrant(owner.id, true); app.double.scientific.optIn(owner.id);
  } });
  return { ...opened, state, stored: () => app.double.db.peki_coach_state.find((row) => row.user_id === opened.user.id).state };
}
for (const [index, day] of RETURN_WEEK.slice(0, 5).entries()) test(`return after a break with the plan check available, ${WEEKDAYS[index]}: the check comes before the start, asks for the reason and changes the plan only after confirmation`, { skip: skipReason }, async () => {
  const { user, page, state, stored } = await openReturn(day, WEEKDAYS[index]);
  try {
    const session = page.getByTestId("cp-next-session"), checkFirst = "Zuerst den Plan prüfen";
    await page.getByTestId("cp-return-hint").waitFor();
    // An easy next session: the check is the main button, the session stays reachable. A demanding one stays blocked.
    if (await page.getByTestId("cp-return-gate").count()) assert.equal(await session.getByRole("button", { name: "Trotzdem zur Einheit" }).count(), 1);
    else await session.getByTestId("peki-cta-blocked").waitFor();
    assert.equal(await session.getByRole("button", { name: /Los geht/ }).count(), 0, "no plain start");
    assert.equal(await overflow(page), 0);
    // Home leads to the check as well.
    await page.goto("/");
    await page.getByTestId("home-return-check").waitFor();
    assert.equal(await page.getByTestId("home-next-cta").count(), 0);
    await page.getByRole("link", { name: checkFirst }).click();
    await page.getByTestId("cp-return-hint").getByRole("button").click();
    await page.getByTestId("cp-return-hint-plan").waitFor(); // also above the week in the plan view
    const card = page.getByTestId("peki-plan-upgrade"), reason = card.getByTestId("peki-break-reason-select");
    await reason.waitFor();
    assert.deepEqual(await reason.locator("option").allInnerTexts(), ["Ferien, Alltag oder Zeitmangel", "Krankheit", "Verletzung oder Schmerzen", "Sonstiges", "Keine Angabe"]);
    assert.equal(await reason.inputValue(), "unspecified", "no reason is assumed");
    await reason.selectOption("illness");
    await card.getByTestId("peki-break-reason-health").waitFor();
    await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
    await card.getByTestId("peki-upgrade-open").click();
    await card.getByTestId("peki-plan-upgrade-preview").waitFor();
    // Another reason drops the preview; only a new one can be confirmed.
    await reason.selectOption("everyday");
    assert.equal(await card.getByTestId("peki-plan-upgrade-preview").count(), 0);
    assert.deepEqual(stored().plan, state.plan, "previews change nothing");
    await card.getByTestId("peki-upgrade-open").click();
    await card.getByTestId("peki-upgrade-confirm").click();
    await card.getByTestId("peki-upgrade-done").waitFor();
    const sent = app.double.requests.filter((call) => call.userId === user.id && call.path.includes("peki-scientific") && call.body?.action === "preview" && call.body.kind === "revision").map((call) => call.body.breakReason);
    assert.deepEqual(sent, ["illness", "everyday"]);
    const last = JSON.stringify(stored().plan.adjustments.at(-1));
    assert.ok(last.includes("healthyBreak") && !/everyday|illness_reason|unspecified/.test(last), "only whether the break was healthy is noted, not the reason");
    assert.equal(await overflow(page), 0);
    // The week now fits: the hint is gone and the normal start is back.
    await page.goto("/peki");
    await page.getByTestId("cp-next-session").getByRole("button").waitFor();
    assert.equal(await page.getByTestId("cp-return-hint").count(), 0);
    assert.equal(await page.getByTestId("cp-return-gate").count(), 0);
  } finally { app.double.scientific.setMode("off"); }
});

// At the weekend nothing of the running week is left. The same check then covers the new week, in time for Monday's session.
for (const index of [5, 6]) test(`return after a break, ${WEEKDAYS[index]}: the check adjusts the new week before it starts`, { skip: skipReason }, async () => {
  const { page, context, state, stored } = await openReturn(RETURN_WEEK[index], WEEKDAYS[index]), saturday = index === 5;
  const session = page.getByTestId("cp-next-session"), hint = page.getByTestId("cp-return-hint"), card = page.getByTestId("peki-plan-upgrade");
  const check = async () => {
    await page.goto("/peki?view=plan");
    await card.getByTestId("peki-break-reason-select").selectOption("everyday");
    await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
    await card.getByTestId("peki-upgrade-open").click();
  };
  try {
    await session.waitFor();
    if (saturday) {
      // Today's long run comes too early: named and blocked, although the check can no longer change it.
      await hint.waitFor();
      await session.getByTestId("peki-cta-blocked").waitFor();
      assert.equal(await session.getByRole("button", { name: /Los geht/ }).count(), 0, "no plain start");
    }
    await check();
    await card.getByTestId("peki-plan-upgrade-preview").waitFor();
    assert.deepEqual(stored().plan, state.plan, "the preview changes nothing");
    await card.getByTestId("peki-upgrade-confirm").click();
    await card.getByTestId("peki-upgrade-done").waitFor();
    const today = RETURN_WEEK[index], monday = shiftDay(RETURN_WEEK[0], 7), sunday = shiftDay(monday, 6);
    const unitsOf = (plan, from, to) => plan.weeks.flatMap((week) => week.workouts).filter((w) => w.date >= from && w.date <= to);
    const minutes = (plan) => unitsOf(plan, monday, sunday).reduce((sum, w) => sum + w.scientific.durationSeconds / 60, 0);
    assert.ok(minutes(stored().plan) < minutes(state.plan), "the new week is lighter");
    assert.ok(unitsOf(stored().plan, monday, sunday).length <= 3, "at most three runs");
    assert.deepEqual(unitsOf(stored().plan, "", today), unitsOf(state.plan, "", today), "past days and today stay as they were");
    assert.deepEqual(unitsOf(stored().plan, shiftDay(sunday, 1), "9999"), unitsOf(state.plan, shiftDay(sunday, 1), "9999"), "later weeks stay as they were");

    // Monday starts with an easy session and without another question.
    await setDay(monday, context);
    await page.goto("/peki");
    await session.getByRole("button", { name: /Los geht/ }).waitFor();
    assert.equal(await hint.count(), 0);
    assert.equal(await session.getByTestId("peki-cta-blocked").count(), 0, "no intense session on Monday");
  } finally { app.double.scientific.setMode("off"); }
});

test("83624: past open sessions of a scientific plan show as not done; the saved plan stays as it is", { skip: skipReason }, async () => {
  const day = RETURN_WEEK[2], { state, rows } = returnState(12, day), { user, page } = await openCp("e2e-95f-not-done@example.test", state, { activities: rows, day });
  const before = JSON.stringify(app.double.db.peki_coach_state.find((row) => row.user_id === user.id).state);
  await page.getByTestId("peki-not-done").first().waitFor({ state: "attached" });
  // Open everything around the mark as a runner would and look at it.
  await page.getByTestId("peki-not-done").first().evaluate((node) => { for (let e = node; e; e = e.parentElement) if (e.tagName === "DETAILS") e.open = true; });
  assert.ok(await page.getByText("A run you import later can still be linked", { exact: false }).count() > 0);
  assert.equal(JSON.stringify(app.double.db.peki_coach_state.find((row) => row.user_id === user.id).state), before);
});
