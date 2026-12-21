// Phase 9.5d.8b.1 (Running First): simulated browser tests with the Supabase test double (synthetic data, no network).
// Running planning without football, optional and collapsed additional loads, the one-time "still current?" question
// in the preview (D19 C), week explanations (D15), DE locale and a narrow viewport.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { callsTo, localDay, skipReason, startApp } from "./support/harness.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const scientificCalls = (action) => callsTo(app.double, "/functions/v1/peki-scientific").filter((call) => !action || call.body?.action === action);
const saveCalls = () => callsTo(app.double, "/rest/v1/rpc/peki_save_coach_state");
const storedState = (user) => app.double.db.peki_coach_state.find((row) => row.user_id === user.id)?.state ?? null;
const garminOrExpCalls = () => app.double.requests.filter((r) => /garmin|exp_award|award/i.test(r.path) && r.method !== "GET");

function legacyFootballState() {
  const plan = generatePekiPlan({ eventName: "E2E Legacy 10k", eventDate: localDay(70), distanceKm: 10, currentWeeklyKm: 25, recentLongestKm: 10,
    experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [2, 4], otherSportDays: [], performanceResults: [], today: localDay(-3) });
  return { schemaVersion: 1, plan, history: [] };
}
function syntheticRuns() {
  const rows = [];
  for (let day = 2; day <= 28; day += 2) {
    const long = day % 6 === 0;
    rows.push({ id: `e2e-rf-run-${day}`, activity_type: "running", activity_date: localDay(-day) + "T07:00:00.000Z", duration: long ? 80 : 45, duration_minutes: long ? 80 : 45,
      distance_km: long ? 13 : 7.5, source: "screenshot", source_key: `e2e-rf-run-${day}`, validation_status: "user_confirmed", metadata: {} });
  }
  return rows;
}

const openContexts = [];
afterEach(async () => {
  await Promise.all(openContexts.splice(0).map((context) => context.close()));
  app?.double.scientific.setMode("off");
});
async function pekiPage(email, { state, activities = [], path = "/peki", scientific = false, locale = "en", viewport } = {}) {
  const user = app.double.addUser({ email });
  if (state) app.double.setCoachState(user, state);
  for (const row of activities) app.double.db.activities.push({ user_id: user.id, ...row });
  if (scientific) {
    app.double.scientific.setMode("pilot");
    app.double.scientific.setGrant(user.id, true);
    app.double.scientific.optIn(user.id);
  }
  const context = await app.newContext({ user, locale, ...(viewport ? { viewport } : {}) });
  openContexts.push(context);
  const page = await context.newPage();
  await page.goto(path);
  return { user, page };
}
async function fillToRunDays(page, { name, weekly = "30", days = [1, 3, 5, 6] }) {
  await page.getByLabel("Event name").fill(name);
  await page.getByLabel("Race date").fill(localDay(70));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Current running per week (km)").fill(weekly);
  await page.getByRole("button", { name: "Continue" }).click();
  const runDays = page.locator("fieldset", { hasText: "Available running days" }).locator('input[type="checkbox"]');
  for (const index of days) await runDays.nth(index).check();
}

test("running only: additional loads are collapsed and optional, the plan is created without football data", { skip: skipReason }, async () => {
  const { user, page } = await pekiPage("e2e-rf-running-only@example.test", { scientific: true, activities: syntheticRuns() });
  await fillToRunDays(page, { name: "E2E Running only" });
  const extras = page.getByTestId("peki-extra-loads");
  await extras.waitFor();
  assert.equal(await extras.evaluate((el) => el.open), false, "collapsed by default");
  assert.equal(await page.getByTestId("peki-builder-capacity").count(), 1);
  await page.getByRole("button", { name: "Preview my plan" }).click();
  await page.getByTestId("peki-running-only").waitFor();
  assert.equal(await page.getByTestId("peki-extra-load-check").count(), 0, "no question without known loads");
  await page.getByRole("button", { name: "Confirm and save plan" }).click();
  await page.getByText("New plan saved. Your previous version remains in history.").waitFor();
  const [preview] = scientificCalls("preview").filter((call) => call.userId === user.id);
  assert.deepEqual(preview.body.profile.footballDays, [], "v1-compatible empty list, no invented days");
  assert.equal(preview.body.profile.otherSportDays, undefined);
  const stored = storedState(user);
  assert.equal(stored.plan.engineVersion, "2.0.0");
  // Week explanation is reachable in the plan view.
  await page.goto("/peki?view=plan");
  await page.locator("#peki-week-view").waitFor();
  await page.getByTestId("peki-week-explanation").first().waitFor();
  // 9.5d.8b.2a (RC-08, D20): data basis with observed weeks, own details and goal vs. performance.
  const quality = page.getByTestId("peki-data-quality");
  await quality.locator("summary").click();
  assert.match(await quality.getByTestId("peki-history-observed").textContent(), /^\d of 4 weeks with recorded runs$/);
  await quality.getByTestId("peki-goal-time").getByText("No goal time entered.").waitFor();
  await quality.getByTestId("peki-no-reference").waitFor();
  await quality.getByTestId("peki-goal-assessment-locked").waitFor();
  assert.equal(await page.getByText("Goal pace (arithmetic only)", { exact: true }).count(), 0, "a scientific plan shows no goal pace");
  assert.equal(garminOrExpCalls().length, 0, "no Garmin or EXP actions");
});

test("existing football days are kept; the preview asks once whether they are still current before saving", { skip: skipReason }, async () => {
  const state = legacyFootballState();
  const { user, page } = await pekiPage("e2e-rf-legacy-football@example.test", { state, path: "/peki?view=plan" });
  await page.getByRole("button", { name: "Edit event / preview a replacement" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  const extras = page.getByTestId("peki-extra-loads");
  await extras.waitFor();
  assert.equal(await page.getByTestId("peki-extra-loads-count").textContent().then((s) => s.trim().length > 0), true, "the count shows stored loads");
  await page.getByRole("button", { name: "Preview my plan" }).click();
  const check = page.getByTestId("peki-extra-load-check");
  await check.waitFor();
  await page.getByTestId("peki-extra-load-pending").waitFor();
  const confirm = page.getByRole("button", { name: "Confirm and save plan" });
  assert.equal(await confirm.isDisabled(), true, "no save before the answer");
  // "Change entries" goes back to the form with the section open; nothing is lost.
  await check.getByTestId("peki-extra-load-edit").click();
  await page.waitForFunction(() => document.querySelector('[data-testid="peki-extra-loads"]')?.open === true);
  await page.getByRole("button", { name: "Preview my plan" }).click();
  await page.getByTestId("peki-extra-load-current").click();
  await page.getByTestId("peki-extra-load-confirmed").waitFor();
  assert.equal(await confirm.isDisabled(), false);
  await confirm.click();
  await page.getByText("New plan saved. Your previous version remains in history.").waitFor();
  const [save] = saveCalls().filter((call) => call.userId === user.id);
  assert.deepEqual(save.body.p_state.plan.profile.footballDays, [2, 4], "stored football days are kept");
  assert.equal(garminOrExpCalls().length, 0);
});

test("the plan update with stored football days requires the answer before confirmation", { skip: skipReason }, async () => {
  const state = legacyFootballState();
  const { user, page } = await pekiPage("e2e-rf-upgrade@example.test", { state, path: "/peki?view=plan", scientific: true, activities: syntheticRuns() });
  const card = page.getByTestId("peki-plan-upgrade");
  await card.waitFor();
  await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-plan-upgrade-preview").waitFor();
  await card.getByTestId("peki-extra-load-check").waitFor();
  assert.equal(await card.getByTestId("peki-upgrade-confirm").isDisabled(), true);
  await card.getByTestId("peki-extra-load-current").click();
  assert.equal(await card.getByTestId("peki-upgrade-confirm").isDisabled(), false);
  await card.getByTestId("peki-upgrade-confirm").click();
  await card.getByTestId("peki-upgrade-done").waitFor();
  const stored = storedState(user);
  assert.deepEqual(stored.plan.profile.footballDays, [2, 4]);
  assert.equal(stored.plan.planId, state.plan.planId);
});

test("German locale and a 360 px viewport: the builder shows the German texts and does not scroll horizontally", { skip: skipReason }, async () => {
  const { page } = await pekiPage("e2e-rf-de@example.test", { locale: "de", viewport: { width: 360, height: 780 } });
  await page.locator(".peki-builder").waitFor();
  // Go to the run-day step with the German labels.
  await page.locator('.peki-builder input[type="date"]').first().fill(localDay(70));
  await page.locator(".peki-builder input[maxlength='100']").fill("E2E Stadtlauf");
  const next = page.locator(".peki-form-actions button").last();
  await next.click();
  await page.locator(".peki-form-actions button").last().click();
  const extras = page.getByTestId("peki-extra-loads");
  await extras.waitFor();
  await extras.getByText("Weitere regelmässige Belastungen (optional)").waitFor();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 1, `no horizontal scroll (overflow ${overflow}px)`);
  await extras.locator("summary").click();
  const overflowOpen = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflowOpen <= 1, `no horizontal scroll with the section open (overflow ${overflowOpen}px)`);
});

// 9.5d.8b.2a (Codex P2, D20): the real create path stores the benchmark twice (modern list + legacy scalar fields of the
// previous profile). The data basis shows it once, marks one used reference and renders without React key warnings (EN, DE).
test("performance references: modern and legacy copies of the same result are shown once (EN and DE)", { skip: skipReason }, async () => {
  const benchmark = { distanceKm: 10, timeMinutes: 48, date: localDay(-10), kind: "training_test", source: "self_reported" };
  const legacy = generatePekiPlan({ eventName: "E2E Ref 10k", eventDate: localDay(70), distanceKm: 10, currentWeeklyKm: 25, recentLongestKm: 10,
    experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [benchmark], today: localDay(-3) });
  assert.equal(legacy.profile.performanceDistanceKm, 10, "the legacy plan stores the same result in the scalar fields");
  const warnings = [];
  const watch = (page) => page.on("console", (msg) => { if (/same key|unique "key"|Encountered two children/i.test(msg.text())) warnings.push(msg.text()); });
  const { user, page } = await pekiPage("e2e-rf-ref-dedup@example.test", { scientific: true, activities: syntheticRuns(), state: { schemaVersion: 1, plan: legacy, history: [] }, path: "/peki?view=plan" });
  watch(page);
  await page.getByRole("button", { name: "Edit event / preview a replacement" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Preview my plan" }).click();
  const previewQuality = page.getByTestId("peki-data-quality");
  await previewQuality.locator("summary").click();
  assert.equal(await previewQuality.getByTestId("peki-references").locator("li").count(), 1, "preview: one reference");
  await page.getByRole("button", { name: "Confirm and save plan" }).click();
  await page.getByText("New plan saved. Your previous version remains in history.").waitFor();
  const stored = storedState(user);
  assert.equal(stored.plan.engineVersion, "2.0.0");
  assert.equal(stored.plan.profile.performanceResults.length, 1);
  assert.equal(stored.plan.profile.performanceDistanceKm, 10, "both representations are stored (real path)");
  assert.equal(stored.plan.scientific.pace.raceReference.distanceKm, 10);
  const check = async (p, usedText) => {
    const quality = p.getByTestId("peki-data-quality");
    await quality.locator("summary").click();
    const items = quality.getByTestId("peki-references").locator("li");
    assert.equal(await items.count(), 1, "one reference, no duplicate");
    assert.equal(await quality.locator('[data-used="true"]').count(), 1, "exactly one used reference");
    assert.equal(await items.first().getAttribute("data-reference-id"), `10|${benchmark.date}|48`);
    assert.match(await items.first().textContent(), usedText);
  };
  await page.goto("/peki?view=plan");
  await check(page, /training test.*Used for the race pace/is);
  // German view of the same stored plan.
  const { page: de } = await pekiPage("e2e-rf-ref-dedup-de@example.test", { scientific: true, state: stored, path: "/peki?view=plan", locale: "de-CH" });
  watch(de);
  await check(de, /trainingstest.*Renntempo/is);
  assert.deepEqual(warnings, [], "no React key warnings");
});
