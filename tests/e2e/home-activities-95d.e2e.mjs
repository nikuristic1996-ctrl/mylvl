// Phase 9.5d: Home and activities (Supabase test double, synthetic data only).
// Home: compact week card (no separate «Today» or «days to your goal» line, today's EXP under today's dot, goal n/5)
// and «Let's go» opening the next workout in the CP plan. Activities: folded filters that name the active filters,
// detail note behind an info element, capture dialog with one type choice (radio group, keyboard), «Nasenzähler».
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { localDay, pinClock, skipReason, startApp, waitFor, zurichNoonAnchor } from "./support/harness.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const NOW = zurichNoonAnchor();
const openContexts = [];
async function trackedContext(options) { const context = await pinClock(await app.newContext(options), NOW); openContexts.push(context); return context; }
afterEach(async () => { await Promise.all(openContexts.splice(0).map((context) => context.close())); });
const phone = (width) => ({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true });
const minutesAgo = (minutes) => new Date(NOW - minutes * 60_000).toISOString();
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

function addActivity(user, id, type, date, extra = {}) {
  const { xp = 0, ...rest } = extra;
  app.double.db.activities.push({ user_id: user.id, id, activity_type: type, activity_date: date, duration: 30, duration_minutes: 30, distance_km: 5,
    source: "manual", source_key: id, validation_status: "user_confirmed", metadata: {}, xp, ...rest });
  if (xp) app.double.db.experience_transactions.push({ id: `tx-${id}`, user_id: user.id, activity_id: id, exp_amount: xp, transaction_type: "activity_award", created_at: date, metadata: {} });
}

test("Home: compact week card keeps n/5 and real values, today's EXP sits under today's dot (DE/EN)", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-95d-week@example.test" });
  addActivity(user, "e2e-95d-run", "running", minutesAgo(30), { xp: 120 });
  for (const [locale, todayLabel, restLabel] of [["en", /^Today:/m, /days? to your goal|Goal complete/], ["de-CH", /^Heute:/m, /bis zum Ziel|Ziel erreicht/]]) {
    for (const width of [320, 390]) {
      const page = await (await trackedContext({ user, locale, ...phone(width) })).newPage();
      await page.goto("/");
      const week = page.getByTestId("home-week");
      await waitFor(async () => (await week.locator(".cp-week-dot-note").count()) === 1, { message: `${locale}: today's EXP` });
      assert.equal((await week.locator(".cp-week-dot-note").innerText()).trim(), "+120");
      const today = week.locator("li[aria-current='date']");
      assert.equal(await today.count(), 1, "exactly one day is today");
      assert.equal(await today.locator(".cp-week-dot-note").count(), 1, "the EXP note belongs to today");
      assert.match(await today.getAttribute("class"), /is-done/);
      assert.equal(await page.getByTestId("home-weekly-goal").locator("[aria-hidden='true']").innerText(), "1/5");
      const text = await week.innerText();
      assert.doesNotMatch(text, todayLabel, "no separate «Today» line");
      assert.doesNotMatch(text, restLabel, "no «days to your goal» line");
      assert.equal(await week.locator("[role='progressbar'], progress, .cp-progress").count(), 0, "the goal is n/5, no second bar");
      assert.ok(await overflow(page) <= 1, `${locale} ${width}: no overflow`);
    }
  }
});

test("Home: «Let's go» opens the next workout in the CP plan, highlighted with its details", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-95d-cta@example.test" });
  const plan = generatePekiPlan({ eventName: "E2E 10K", eventDate: localDay(60), distanceKm: 10, currentWeeklyKm: 20, recentLongestKm: 8,
    experience: "experienced", trainingDays: [1, 2, 3, 4, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-8) });
  app.double.setCoachState(user, { schemaVersion: 1, plan, history: [] });
  for (const locale of ["en", "de-CH"]) {
    const page = await (await trackedContext({ user, locale, ...phone(390) })).newPage();
    await page.goto("/");
    const cta = page.getByTestId("home-next-cta");
    await cta.waitFor();
    const href = await cta.getAttribute("href");
    const match = /^\/peki\?view=plan&workout=([^&]+)$/.exec(href ?? "");
    assert.ok(match, `CTA links to one workout in the plan: ${href}`);
    const workoutId = decodeURIComponent(match[1]);
    assert.ok(plan.weeks.some((week) => week.workouts.some((workout) => workout.id === workoutId && workout.status === "planned")), "a planned workout of the stored plan");
    await cta.click();
    await page.waitForURL((url) => url.pathname === "/peki" && url.search === "?view=plan", { timeout: 10_000 });
    const focused = page.getByTestId("peki-focused-workout");
    await focused.waitFor();
    assert.equal(await focused.getAttribute("id"), `peki-workout-${workoutId}`);
    assert.equal(await page.getByTestId("peki-plan-view").isVisible(), true, "the plan area is open");
    assert.equal(await focused.locator("details").evaluate((node) => node.open), true, "its details are open");
    await waitFor(async () => {
      const box = await focused.boundingBox();
      return Boolean(box) && box.y >= 0 && box.y < 800;
    }, { message: `${locale}: the workout is scrolled into view` });
    // The «Open CP» link still opens the CP overview.
    await page.goto("/");
    await page.getByTestId("home-next-workout").getByRole("link", { name: locale === "en" ? "Open CP" : "CP öffnen" }).click();
    await page.waitForURL((url) => url.pathname === "/peki" && url.search === "");
  }
});

test("Activities: filters fold into one row that names the active filters; multiple types and reset still work", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-95d-filter@example.test" });
  addActivity(user, "e2e-95d-f-run", "running", minutesAgo(10));
  addActivity(user, "e2e-95d-f-ride", "cycling", minutesAgo(20), { distance_km: 18 });
  addActivity(user, "e2e-95d-f-plank", "plank", minutesAgo(30), { distance_km: null, hold_seconds: 60, source: "camera" });
  for (const [locale, en] of [["en", true], ["de-CH", false]]) {
    const page = await (await trackedContext({ user, locale, ...phone(375) })).newPage();
    await page.goto("/activities");
    const rows = page.locator(".activity-row");
    await waitFor(async () => (await rows.count()) === 3, { message: `${locale}: three today` });
    const toggle = page.getByTestId("activity-filter-toggle");
    // Collapsed by default: one row, below the week, no filter fields.
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    assert.equal(await page.getByTestId("activity-filters").count(), 0);
    assert.equal(await page.locator(".cp-filter-toggle-count").count(), 0, "no active filter");
    const order = await page.locator(".cp-activities > *").evaluateAll((items) => items.map((item) => item.className.split(" ")[0]));
    assert.ok(order.indexOf("cp-activity-week") < order.indexOf("cp-filter-bar"), `week before the filters: ${order}`);
    // Keyboard opens it; the three fields keep one width.
    await toggle.focus();
    await page.keyboard.press("Enter");
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    assert.equal(await toggle.getAttribute("aria-controls"), await page.getByTestId("activity-filters").getAttribute("id"));
    assert.equal(await page.locator(".cp-activity-filters .cp-filter-field").count(), 3);
    // Two types (multiple selection), then source and period.
    await page.locator(".cp-type-filter-button").click();
    await page.getByRole("checkbox", { name: en ? "Running" : "Laufen", exact: true }).check();
    await page.getByRole("checkbox", { name: "Plank", exact: true }).check();
    await page.keyboard.press("Escape");
    await waitFor(async () => (await rows.count()) === 2, { message: `${locale}: two types` });
    await page.getByLabel(en ? "Source" : "Quelle").selectOption("Camera");
    await waitFor(async () => (await rows.count()) === 1, { message: `${locale}: type × source` });
    await page.getByLabel(en ? "Period" : "Zeitraum").selectOption("30d");
    // Collapsed again, the row still shows what is active.
    await toggle.click();
    assert.equal(await page.getByTestId("activity-filters").count(), 0);
    assert.equal((await page.locator(".cp-filter-toggle-count [aria-hidden='true']").innerText()).trim(), "3");
    assert.equal((await page.getByTestId("activity-filter-summary").innerText()).trim(), en ? "2 activity types · Camera · 30 days" : "2 Aktivitätsarten · Kamera · 30 Tage");
    assert.match(await toggle.innerText(), en ? /3 active/ : /3 aktiv/);
    await waitFor(async () => (await rows.count()) === 1, { message: `${locale}: filters stay applied while folded` });
    // The state survives reopening; «Reset filters» clears types and source (period unchanged as before).
    await toggle.click();
    assert.equal(await page.getByLabel(en ? "Source" : "Quelle").inputValue(), "Camera");
    await page.getByRole("button", { name: en ? "Reset filters" : "Filter zurücksetzen" }).first().click();
    await waitFor(async () => (await rows.count()) === 3, { message: `${locale}: reset` });
    assert.equal((await page.getByTestId("activity-filter-summary").innerText()).trim(), en ? "30 days" : "30 Tage");
    assert.ok(await overflow(page) <= 1);
  }
});

test("Activities: detail note behind an info element, duration HH:MM:SS (DE/EN)", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-95d-detail@example.test" });
  addActivity(user, "e2e-95d-d-run", "running", minutesAgo(15), { duration: 34, duration_minutes: 34, distance_km: 6.2 });
  for (const [locale, note] of [["en", "Heart-rate zones, splits and routes are not available"], ["de-CH", "Herzfrequenzzonen"]]) {
    const page = await (await trackedContext({ user, locale, ...phone(390) })).newPage();
    await page.goto("/activities");
    await page.locator(".activity-detail-button").first().click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    assert.equal((await dialog.getByTestId("tile-duration").locator("b").innerText()).trim(), "00:34:00");
    const info = dialog.getByTestId("activity-detail-info");
    assert.equal(await info.evaluate((node) => node.open), false, "folded by default");
    assert.equal(await dialog.getByText(note, { exact: false }).isVisible(), false);
    await info.locator("summary").focus();
    await page.keyboard.press("Enter");
    await dialog.getByText(note, { exact: false }).waitFor();
    assert.equal(await info.evaluate((node) => node.open), true);
  }
});

test("capture dialog: one type choice as radio group with keyboard, «Nasenzähler», CP date field, every capture kind kept", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-95d-capture@example.test" });
  for (const [locale, en] of [["en", true], ["de-CH", false]]) {
    for (const width of [320, 390]) {
      const page = await (await trackedContext({ user, locale, ...phone(width) })).newPage();
      await page.goto("/activities");
      await page.getByRole("button", { name: en ? "Log activity" : "Aktivität erfassen", exact: true }).click();
      await page.getByRole("heading", { name: en ? "Log an activity" : "Aktivität erfassen" }).waitFor();
      assert.equal(await page.locator(".cp-capture select", { has: page.locator("option[value=Running]") }).count(), 0, "no duplicate type select");
      const group = page.getByRole("group", { name: en ? "Endurance & strength" : "Ausdauer & Kraft" });
      const radios = group.getByRole("radio");
      assert.equal(await radios.count(), 9);
      assert.equal(await page.getByRole("radio", { name: en ? "Running" : "Laufen", exact: true }).isChecked(), true, "running stays the default");
      // Keyboard: one tab stop, arrow keys move the choice.
      await page.getByRole("radio", { name: en ? "Running" : "Laufen", exact: true }).focus();
      await page.keyboard.press("ArrowRight");
      const checked = await radios.evaluateAll((items) => items.filter((item) => item.checked).map((item) => item.value));
      assert.deepEqual(checked, ["Strength"], "the next tile is chosen");
      assert.equal(await page.locator(".cp-capture-tile.is-selected").count(), 1);
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("name")), "activity-type");
      // Camera exercises and the nose counter stay; German says «Nasenzähler».
      assert.equal(await page.locator(".camera-entry-button").count(), 4, "four camera exercises");
      await page.getByRole("button", { name: en ? "Push-ups · Nose counter (no camera)" : "Liegestütze · Nasenzähler (ohne Kamera)", exact: true }).waitFor();
      if (!en) assert.doesNotMatch(await page.locator(".cp-capture").innerText(), /Nose/i, "no English «Nose Counter» in German");
      // Date field: native date input (same validation), CP field height.
      const date = page.getByLabel(en ? "Date" : "Datum", { exact: true });
      assert.equal(await date.getAttribute("type"), "date");
      assert.equal(await date.getAttribute("required"), "");
      const style = await date.evaluate((node) => { const s = getComputedStyle(node); return { height: node.offsetHeight, scheme: s.colorScheme }; });
      assert.ok(style.height >= 44, `date field height ${style.height}`);
      assert.match(style.scheme, /dark/);
      assert.ok(await overflow(page) <= 1, `${locale} ${width}: no overflow`);
    }
  }
});
