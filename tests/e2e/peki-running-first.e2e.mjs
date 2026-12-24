// Phase 9.5d.8b.1 (Running First), Running Only (cp-ro-1): simulated browser tests with the Supabase test double
// (synthetic data, no network). Running planning without any multisport question (RO-U1), the one neutral scope note
// (RO-U2), saving and upgrading a historical profile with football days without a question (RO-U3), week explanations
// (D15), DE locale and a narrow viewport.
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
    experience: "experienced", trainingDays: [1, 3, 5, 6], performanceResults: [], today: localDay(-3) });
  // A plan saved before Running Only (engine 1.1.0) with football days; today's engine never stores sport days.
  plan.engineVersion = "1.1.0"; plan.profile.footballDays = [2, 4];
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

const NOTE_EN = "Coach Peki plans your running training. Other physical demands are only taken into account through your check-in responses about fatigue, discomfort and recovery.";
const NOTE_DE = "Coach Peki plant dein Lauftraining. Andere körperliche Belastungen werden nur über deine Angaben zu Müdigkeit, Beschwerden und Erholung im Check-in berücksichtigt.";
/** RO-U1: no multisport question, setting, disabled field or "coming soon" anywhere on the current page. */
async function assertNoMultisportUi(page) {
  for (const id of ["peki-extra-loads", "peki-extra-load-check", "peki-extra-load-current", "peki-extra-loads-count"]) assert.equal(await page.getByTestId(id).count(), 0, id);
  const text = await page.locator("main").innerText();
  assert.doesNotMatch(text, /football|soccer|futsal|Fussball|other sports?|andere Sportarten|weitere regelmässige Belastungen|additional loads|coming soon|demnächst/i);
  assert.equal(await page.locator(".peki-builder input:disabled, .peki-builder select:disabled").count(), 0, "no disabled form field");
}

test("RO-U1/RO-U2: the builder asks only about running; the preview and saved plan show the neutral note once", { skip: skipReason }, async () => {
  const { user, page } = await pekiPage("e2e-rf-running-only@example.test", { scientific: true, activities: syntheticRuns() });
  await fillToRunDays(page, { name: "E2E Running only" });
  await page.getByText("Choose the days you can usually run.").waitFor();
  await assertNoMultisportUi(page);
  assert.equal(await page.getByTestId("peki-builder-capacity").count(), 1, "the recovery capacity question stays");
  await page.getByRole("button", { name: "Preview my plan" }).click();
  const note = page.getByTestId("peki-running-only-note");
  await note.waitFor();
  assert.equal(await note.count(), 1, "exactly once in the preview");
  assert.equal((await note.textContent()).trim(), NOTE_EN);
  await assertNoMultisportUi(page);
  await page.getByRole("button", { name: "Confirm and save plan" }).click();
  await page.getByText("New plan saved. Your previous version remains in history.").waitFor();
  const [preview] = scientificCalls("preview").filter((call) => call.userId === user.id);
  assert.deepEqual(preview.body.profile.footballDays, [], "v1-compatible empty list (the deployed server still requires it), no invented days");
  for (const key of ["footballMatchDays", "otherSportDays", "otherSportLabel"]) assert.equal(preview.body.profile[key], undefined, key);
  assert.equal("events" in preview.body, false, "no events are sent");
  const stored = storedState(user);
  assert.equal(stored.plan.engineVersion, "2.0.0");
  // Week explanation and the note in the saved plan view.
  await page.goto("/peki?view=plan");
  await page.locator("#peki-week-view").waitFor();
  await page.getByTestId("peki-week-explanation").first().waitFor();
  assert.equal(await page.getByTestId("peki-running-only-note").count(), 1, "exactly once in the saved plan");
  await assertNoMultisportUi(page);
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

test("RO-U3: editing a legacy plan with historical football days saves without a question; the new plan stores empty lists", { skip: skipReason }, async () => {
  const state = legacyFootballState();
  const { user, page } = await pekiPage("e2e-rf-legacy-football@example.test", { state, path: "/peki?view=plan" });
  await page.getByRole("button", { name: "Edit event / preview a replacement" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await assertNoMultisportUi(page);
  await page.getByRole("button", { name: "Preview my plan" }).click();
  const confirm = page.getByRole("button", { name: "Confirm and save plan" });
  await confirm.waitFor();
  assert.equal(await confirm.isDisabled(), false, "no hidden question blocks the save");
  await assertNoMultisportUi(page);
  await confirm.click();
  await page.getByText("New plan saved. Your previous version remains in history.").waitFor();
  const [save] = saveCalls().filter((call) => call.userId === user.id);
  const next = save.body.p_state.plan;
  assert.equal(next.engineVersion, "1.3.0");
  assert.deepEqual([next.profile.footballDays, next.profile.otherSportDays], [[], []], "the new plan carries no sport days");
  assert.deepEqual(save.body.p_state.history.at(-1).profile.footballDays, [2, 4], "the previous plan in the history is unchanged");
  assert.equal(garminOrExpCalls().length, 0);
});

test("RO-U3: the plan update of a legacy plan with historical football days needs no extra answer", { skip: skipReason }, async () => {
  const state = legacyFootballState();
  const { user, page } = await pekiPage("e2e-rf-upgrade@example.test", { state, path: "/peki?view=plan", scientific: true, activities: syntheticRuns() });
  const card = page.getByTestId("peki-plan-upgrade");
  await card.waitFor();
  await card.getByTestId("peki-checkin-recovery").selectOption("fresh");
  await card.getByTestId("peki-upgrade-open").click();
  await card.getByTestId("peki-plan-upgrade-preview").waitFor();
  assert.equal(await card.getByTestId("peki-extra-load-check").count(), 0);
  assert.equal(await card.getByTestId("peki-upgrade-confirm").isDisabled(), false, "confirmable right away");
  assert.doesNotMatch(await card.innerText(), /football|Fussball|other sport/i);
  await card.getByTestId("peki-upgrade-confirm").click();
  await card.getByTestId("peki-upgrade-done").waitFor();
  const stored = storedState(user);
  // Identity contract: the upgrade keeps the profile byte for byte (historical, not planning-relevant fields included).
  assert.deepEqual(stored.plan.profile.footballDays, [2, 4]);
  assert.equal(stored.plan.planId, state.plan.planId);
  assert.equal(JSON.parse(stored.plan.adjustments.at(-1).change).scope, "cp-ro-1", "upgrade audit marker");
});

test("German locale and a 360 px viewport: running-only builder and the German note, no horizontal scroll", { skip: skipReason }, async () => {
  // Production default (scientific mode off). The pilot-active narrow layout is covered by the 320/360/390 px test below.
  const { page } = await pekiPage("e2e-rf-de@example.test", { locale: "de", viewport: { width: 360, height: 780 } });
  await page.locator(".peki-builder").waitFor();
  await page.locator('.peki-builder input[type="date"]').first().fill(localDay(70));
  await page.locator(".peki-builder input[maxlength='100']").fill("E2E Stadtlauf");
  await page.locator(".peki-form-actions button").last().click();
  await page.locator(".peki-builder input[type='number']").first().fill("30");
  await page.locator(".peki-form-actions button").last().click();
  await page.getByText("Wähle die Tage, an denen du üblicherweise laufen kannst.").waitFor();
  await assertNoMultisportUi(page);
  const runDays = page.locator(".peki-builder fieldset").filter({ has: page.locator('input[type="checkbox"]') }).first().locator('input[type="checkbox"]');
  for (const index of [1, 3, 5, 6]) await runDays.nth(index).check();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 1, `no horizontal scroll (overflow ${overflow}px)`);
  await page.locator(".peki-form-actions button").last().click();
  const note = page.getByTestId("peki-running-only-note");
  await note.waitFor();
  assert.equal((await note.textContent()).trim(), NOTE_DE);
  await assertNoMultisportUi(page);
  const overflowPreview = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflowPreview <= 1, `no horizontal scroll in the preview (overflow ${overflowPreview}px)`);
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

// Backlog «horizontaler Überlauf im Scientific-Planassistenten (DE, 360 px)»: with the pilot active, the check-in select
// (long German option texts) and the min-content fieldsets pushed the run-days step about 116 px past a 360 px screen.
test("pilot active, DE and EN at 320/360/390 px: no horizontal overflow in any builder step or the preview", { skip: skipReason }, async () => {
  const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  for (const locale of ["de", "en"]) for (const width of [320, 360, 390]) {
    const { page } = await pekiPage(`e2e-rf-narrow-${locale}-${width}@example.test`, { scientific: true, activities: syntheticRuns(), locale, viewport: { width, height: 780 } });
    const where = `${locale} ${width}px`;
    await page.locator(".peki-builder").waitFor();
    assert.ok(await overflow(page) <= 1, `${where} step 1`);
    await page.locator('.peki-builder input[type="date"]').first().fill(localDay(70));
    await page.locator(".peki-builder input[maxlength='100']").fill("E2E Stadtlauf");
    await page.locator(".peki-form-actions button").last().click();
    await page.locator(".peki-builder input[type='number']").first().waitFor();
    assert.ok(await overflow(page) <= 1, `${where} step 2`);
    await page.locator(".peki-builder input[type='number']").first().fill("30");
    await page.locator(".peki-form-actions button").last().click();
    await page.locator(".peki-builder fieldset.peki-checkin").waitFor();
    assert.ok(await overflow(page) <= 1, `${where} step 3: overflow ${await overflow(page)}px`);
    const outside = await page.evaluate(() => { const card = document.querySelector(".peki-builder").getBoundingClientRect();
      return [...document.querySelectorAll(".peki-builder *")].filter((el) => el.getBoundingClientRect().right > card.right + 1).map((el) => el.tagName + "." + el.className); });
    assert.deepEqual(outside, [], `${where} step 3: everything stays inside the builder card`);
    for (const select of await page.locator(".peki-builder select").all()) {
      const box = await select.boundingBox();
      assert.ok(box && box.x + box.width <= width + 1, `${where}: select inside the viewport`);
    }
    const runDays = page.locator(".peki-builder fieldset").filter({ has: page.locator('input[type="checkbox"]') }).first().locator('input[type="checkbox"]');
    for (const index of [1, 3, 5, 6]) await runDays.nth(index).check();
    await page.locator(".peki-form-actions button").last().click();
    await page.getByTestId("peki-running-only-note").waitFor();
    assert.ok(await overflow(page) <= 1, `${where} preview: overflow ${await overflow(page)}px`);
    await page.context().close();
  }
});
