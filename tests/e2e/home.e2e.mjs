// Phase 9.4a: Home layout and content (Supabase test double, synthetic data only).
// - Order: embedded avatar section → latest real run (only if there is one) → next training → this week.
// - The avatar section is no card; EXP and the level bar sit above the figures, name and level below; the avatar
//   is clearly larger than Coach Peki. No "Log activity" button and no "Recent activity" list on Home; logging
//   stays on the activities page.
// - The latest run comes from the deduplicated timeline (Garmin runs included, linked runs only once).
// - The weekly goal shows only "n/5" (screen readers still hear "n of 5 active days").
// - The week strip follows Europe/Zurich like the activities page, whatever the device time zone.
// - No horizontal scrolling at 320, 375, 390 and 430 px and on desktop, in German and English.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, before, test } from "node:test";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { zurichWeekMonday } from "../../src/features/activities/activityWeek.ts";
import { localDay, skipReason, startApp, waitFor } from "./support/harness.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });
const openContexts = [];
async function trackedContext(options) { const context = await app.newContext(options); openContexts.push(context); return context; }
afterEach(async () => { await Promise.all(openContexts.splice(0).map((context) => context.close())); });

const phone = (width) => ({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
const hoursAgo = (hours) => new Date(Date.now() - hours * 3_600_000).toISOString();

function addActivity(user, id, type, date, extra = {}) {
  app.double.db.activities.push({ user_id: user.id, id, activity_type: type, activity_date: date, duration: 30, duration_minutes: 30, distance_km: 5,
    source: "manual", source_key: id, validation_status: "user_confirmed", metadata: {}, ...extra });
}
function addGarminRun(user, startedAt, { distanceMeters = 10_000, seconds = 3000, linkedActivityId = null } = {}) {
  app.double.db.garmin_activity_imports.push({ user_id: user.id, provider_activity_id: `running-${randomUUID()}`, activity_type: "running",
    started_at: startedAt, duration_seconds: seconds, elapsed_duration_seconds: seconds, moving_duration_seconds: seconds, distance_meters: distanceMeters,
    average_heart_rate_bpm: null, maximum_heart_rate_bpm: null, calories_kcal: null, average_cadence_steps_per_minute: null, data_quality: "complete",
    possible_duplicate_activity_id: null, possible_duplicate_activity_ids: [], possible_duplicate_count: 0, linked_activity_id: linkedActivityId,
    exp_award_status: null, exp_award_reason: null });
}
function planFor(user) {
  const plan = generatePekiPlan({ eventName: "E2E 10K", eventDate: localDay(60), distanceKm: 10, currentWeeklyKm: 20, recentLongestKm: 8,
    experience: "experienced", trainingDays: [1, 2, 3, 4, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-8) });
  app.double.setCoachState(user, { schemaVersion: 1, plan, history: [] });
}
async function openHome(context) {
  const page = await context.newPage();
  await page.goto("/");
  await page.locator("[data-home-section='avatar'] h1").waitFor();
  return page;
}
const sections = (page) => page.locator(".cp-home > *").evaluateAll((items) => items.map((item) => item.getAttribute("data-home-section")));

test("Home: order, embedded avatar section, no log button, no recent-activity list", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-home-order@example.test", username: "Order Runner" });
  planFor(user);
  addActivity(user, "e2e-home-run", "running", hoursAgo(30), { distance_km: 6.2, duration: 34, duration_minutes: 34, notes: "home run" });
  addActivity(user, "e2e-home-push", "pushups", hoursAgo(2), { distance_km: null, repetitions: 30, duration: 4, duration_minutes: 4, source: "nose_counter" });
  const page = await openHome(await trackedContext({ user, ...phone(390), locale: "en" }));
  await page.getByTestId("home-last-run").waitFor();
  await page.getByTestId("home-next-workout").getByText(/Week \d+ of \d+/).waitFor();
  assert.deepEqual(await sections(page), ["avatar", "last-run", "next-training", "week"]);

  // No card around the avatar: no border, transparent background, full content width.
  const avatar = page.locator("[data-home-section='avatar']");
  const look = await avatar.evaluate((element) => { const style = getComputedStyle(element); const wrap = element.closest(".content-wrap").getBoundingClientRect(); const box = element.getBoundingClientRect();
    return { border: style.borderTopWidth, background: style.backgroundColor, classes: element.className, width: box.width, inner: wrap.width - parseFloat(getComputedStyle(element.closest(".content-wrap")).paddingLeft) * 2 }; });
  assert.equal(look.border, "0px");
  assert.equal(look.background, "rgba(0, 0, 0, 0)");
  assert.ok(!look.classes.includes("cp-card"), "the avatar section is not a card");
  assert.ok(Math.abs(look.width - look.inner) <= 1, `the avatar section uses the full content width: ${JSON.stringify(look)}`);
  // EXP and level bar above the figures, name and level below; the avatar dominates, Coach Peki is smaller.
  const [exp, bar, figure, coach, name] = await Promise.all([".cp-hero-total", ".cp-home-exp .cp-progress", ".cp-hero-figure", ".cp-hero-stage .cp-peki .cp-character", "#home-avatar-name"]
    .map((selector) => avatar.locator(selector).boundingBox()));
  assert.ok(exp.y + exp.height <= figure.y && bar.y + bar.height <= figure.y, "EXP and the level bar are above the avatar");
  assert.ok(name.y >= figure.y + figure.height - 1, "name below the avatar");
  assert.ok(figure.height >= coach.height * 1.5, `avatar dominates: ${figure.height} vs ${coach.height}`);
  assert.ok(figure.height >= 320, `large avatar on a 390 px phone: ${figure.height}`);
  await avatar.getByText("Lvl", { exact: false }).first().waitFor();

  // Logging moved to the activities page; the general recent-activity list is gone.
  assert.equal(await page.getByRole("button", { name: "Log activity" }).count(), 0);
  assert.equal(await page.getByRole("heading", { name: "Recent activity" }).count(), 0);
  assert.equal(await page.locator(".cp-home .activity-row").count(), 0);
  await page.locator('nav.mobile-nav a[href="/activities"]').click();
  await page.waitForURL("**/activities");
  await page.getByRole("button", { name: "Log activity" }).click();
  await page.getByRole("heading", { name: "Log an activity" }).waitFor();
});

test("Home: the latest real run only, from the deduplicated timeline; no card without a run", { skip: skipReason }, async () => {
  // A newer walk, push-ups and a demo/zero-distance run are no "last run"; the newest real run is shown.
  const user = app.double.addUser({ email: "e2e-home-lastrun@example.test" });
  addActivity(user, "e2e-lr-old", "running", hoursAgo(80), { distance_km: 12, duration: 70, duration_minutes: 70, notes: "old run" });
  addActivity(user, "e2e-lr-new", "running", hoursAgo(26), { distance_km: 8.4, duration: 45, duration_minutes: 45 });
  addActivity(user, "e2e-lr-walk", "walking", hoursAgo(3), { distance_km: 4 });
  addActivity(user, "e2e-lr-zero", "running", hoursAgo(1), { distance_km: 0, duration: 20, duration_minutes: 20 });
  const page = await openHome(await trackedContext({ user, ...phone(375), locale: "en" }));
  const card = page.getByTestId("home-last-run");
  await card.getByText("8.4 km").waitFor();
  await card.getByText("45 min").waitFor();
  await card.getByText("5:21 /km").waitFor(); // 45 min / 8.4 km
  assert.equal(await page.getByTestId("home-last-run").count(), 1, "exactly one run card");

  // An unlinked Garmin run that is newer wins; the same run linked to a MYLVL activity is not shown twice.
  const garmin = app.double.addUser({ email: "e2e-home-lastrun-garmin@example.test" });
  addActivity(garmin, "e2e-lrg-mylvl", "running", hoursAgo(50), { distance_km: 5 });
  addGarminRun(garmin, hoursAgo(6), { distanceMeters: 10_000, seconds: 3000 });
  addGarminRun(garmin, hoursAgo(50), { distanceMeters: 5000, seconds: 1500, linkedActivityId: "e2e-lrg-mylvl" });
  const garminPage = await openHome(await trackedContext({ user: garmin, ...phone(390), locale: "en" }));
  await garminPage.getByTestId("home-last-run").getByText("10 km").waitFor();
  await garminPage.getByTestId("home-last-run").getByText("5:00 /km").waitFor();

  // Without any run there is no card at all (and nothing invented).
  const noRun = app.double.addUser({ email: "e2e-home-norun@example.test" });
  addActivity(noRun, "e2e-nr-push", "pushups", hoursAgo(2), { distance_km: null, repetitions: 20 });
  const noRunPage = await openHome(await trackedContext({ user: noRun, ...phone(390), locale: "de-CH" }));
  await noRunPage.getByTestId("home-week").waitFor();
  await waitFor(async () => (await noRunPage.getByText("1 Aktivität diese Woche").count()) === 1 || (await noRunPage.getByText("0 Aktivitäten diese Woche").count()) === 1, { message: "week loaded" });
  assert.equal(await noRunPage.getByTestId("home-last-run").count(), 0);
  assert.deepEqual(await sections(noRunPage), ["avatar", "next-training", "week"]);
});

test("Home: weekly goal shows only n/5 and keeps its rule (distinct active days)", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-home-goal@example.test" });
  // Two activities on the same Zurich day count as one active day.
  const now = Date.now();
  addActivity(user, "e2e-goal-a", "running", new Date(now - 60_000).toISOString());
  addActivity(user, "e2e-goal-b", "pushups", new Date(now - 120_000).toISOString(), { distance_km: null, repetitions: 10 });
  for (const locale of ["de-CH", "en"]) {
    const page = await openHome(await trackedContext({ user, ...phone(320), locale }));
    const goal = page.getByTestId("home-weekly-goal");
    await waitFor(async () => (await goal.locator("[aria-hidden='true']").innerText()) === "1/5", { message: `goal ${locale}` });
    assert.equal((await goal.locator(".sr-only").innerText()).trim(), locale === "en" ? "1 of 5 active days" : "1 von 5 aktiven Tagen");
    const visibleText = await page.locator(".cp-home").evaluate((home) => { const copy = home.cloneNode(true); copy.querySelectorAll(".sr-only").forEach((node) => node.remove()); return copy.textContent; });
    assert.doesNotMatch(visibleText, /aktive Tage|aktiven Tagen|active days/, "no visible 'active days' text");
  }
});

test("Home: the week strip follows Europe/Zurich like the activities page, on any device time zone", { skip: skipReason }, async () => {
  // Monday 00:30 Zurich of the current week belongs to this week; Sunday 23:30 Zurich one hour earlier does not.
  const monday = zurichWeekMonday(Date.now());
  const zurichHour = (time) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", hour: "2-digit", hourCycle: "h23" }).format(time));
  const mondayStart = [1, 2].map((hours) => Date.UTC(+monday.slice(0, 4), +monday.slice(5, 7) - 1, +monday.slice(8, 10)) - hours * 3_600_000)
    .find((time) => zurichHour(time) === 0);
  for (const timezoneId of ["America/Los_Angeles", "UTC", "Pacific/Auckland", "Europe/Zurich"]) {
    const user = app.double.addUser({ email: `e2e-home-week-${timezoneId.replace(/\W/g, "-").toLowerCase()}@example.test` });
    addActivity(user, `e2e-hw-mon-${timezoneId}`, "running", new Date(mondayStart + 30 * 60_000).toISOString(), { distance_km: 7 });
    addActivity(user, `e2e-hw-sun-${timezoneId}`, "running", new Date(mondayStart - 30 * 60_000).toISOString(), { distance_km: 9 });
    const context = await trackedContext({ user, timezoneId, ...phone(390), locale: "en" });
    const page = await openHome(context);
    const week = page.getByTestId("home-week");
    await waitFor(async () => (await week.getByText("1 activity this week").count()) === 1, { message: `one activity this week in ${timezoneId}` });
    await week.getByText("7 km").waitFor();
    const dots = await week.locator(".cp-week-dots li").evaluateAll((items) => items.map((item) => [item.querySelector("small").textContent, item.className]));
    assert.equal(dots[0][0], "Mon", `weeks start on Monday in ${timezoneId}`);
    assert.equal(dots[0][1], "is-done", `Monday (Zurich) is the active day in ${timezoneId}: ${JSON.stringify(dots)}`);
    assert.equal(dots.filter(([, state]) => state === "is-done").length, 1);
    // The activities page agrees: the same single activity in the current week, on Monday (Zurich).
    await page.goto("/activities");
    await waitFor(async () => (await page.locator(".cp-day.has-activity").count()) === 1 && (await page.locator(".cp-day").first().getAttribute("class")).includes("has-activity"), { message: `activities page week in ${timezoneId}` });
    await page.locator(".cp-day").first().click();
    await waitFor(async () => (await page.locator(".activity-row").count()) === 1, { message: `activities page Monday in ${timezoneId}` });
  }
});

test("Home and main pages: no horizontal scrolling at 320–430 px and on desktop, German and English", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-home-layout@example.test", username: "Maximiliane Langname-Beispiel" });
  planFor(user);
  addActivity(user, "e2e-hl-run", "running", hoursAgo(20), { distance_km: 21.1, duration: 118, duration_minutes: 118 });
  for (const locale of ["de-CH", "en"]) {
    for (const size of [320, 375, 390, 430, 1280]) {
      const context = await trackedContext({ user, locale, ...(size < 761 ? phone(size) : { viewport: { width: size, height: 900 } }) });
      const page = await openHome(context);
      await page.getByTestId("home-last-run").waitFor();
      for (const path of ["/", "/activities", "/peki", "/progress", "/faq"]) {
        if (path !== "/") { await page.goto(path); await page.locator(".content-wrap h1").first().waitFor(); }
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(overflow <= 0, `${path} overflows by ${overflow}px at ${size}px (${locale})`);
      }
      await page.goto("/");
      await page.getByTestId("home-last-run").waitFor();
      const layout = await page.evaluate(() => {
        const wrap = document.querySelector(".content-wrap");
        const style = getComputedStyle(wrap);
        const clipped = [...document.querySelectorAll(".cp-home dd, .cp-home h1, .cp-home h2, .cp-home .cp-cta, .cp-home .cp-button")].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent);
        return { gutter: parseFloat(style.paddingLeft), width: wrap.getBoundingClientRect().width, clipped };
      });
      if (size < 761) assert.equal(layout.gutter, 12, `12 px page margin on phones (${size}px)`);
      else assert.ok(layout.width <= 1120 + 0.5, `desktop content stays limited: ${layout.width}`);
      assert.deepEqual(layout.clipped, [], `no clipped Home text at ${size}px (${locale})`);
    }
  }
});
