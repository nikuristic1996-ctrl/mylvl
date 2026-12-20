// Phase 9.4b: activities page redesign (Supabase test double, synthetic data only).
// - Layout: "Log activity" with "Screenshot import" below, full section width; week navigation, week totals and
//   day strip share one width; filter fields share the section width; no horizontal scrolling (DE/EN, 320–1280 px).
// - Week strip: Mon–Sun of the Zurich week with weekday and date, markers on days with activities, today selected,
//   a past week opens on its latest day with an activity; only the selected day is listed (several per day); an
//   empty day says so; arrow keys/Home/End move the selection; filters and day work together; other periods list.
// - Type filter: dropdown with checkboxes, several types, "All activities" and "Reset filters", Escape/outside close.
// - Detail dialog: tiles and bars for values that exist only; Garmin without EXP and a linked activity with EXP.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, before, test } from "node:test";
import { addCalendarDays, zurichDay, zurichWeekMonday } from "../../src/features/activities/activityWeek.ts";
import { openActivityFilters, pinClock, skipReason, startApp, waitFor, zurichNoonAnchor } from "./support/harness.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });
const openContexts = [];
// Phase 9.5c: deterministic test time. Every page runs at NOW (12:00 Europe/Zurich of the last noon that has passed)
// and every seeded timestamp is relative to it, so "today" never crosses a Zurich midnight, whenever CI runs.
const NOW = zurichNoonAnchor();
async function trackedContext(options) { const context = await pinClock(await app.newContext(options), NOW); openContexts.push(context); return context; }
afterEach(async () => { await Promise.all(openContexts.splice(0).map((context) => context.close())); });

const phone = (width) => ({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const minutesAgo = (minutes) => new Date(NOW - minutes * 60_000).toISOString();
// Mid-day of a Zurich calendar day (10:00 UTC is 11:00 or 12:00 in Zurich).
const onDay = (day, hour = 10) => `${day}T${String(hour).padStart(2, "0")}:00:00.000Z`;
const previousMonday = () => addCalendarDays(zurichWeekMonday(NOW), -7);

function addActivity(user, id, type, date, extra = {}) {
  const { xp = 0, ...rest } = extra;
  app.double.db.activities.push({ user_id: user.id, id, activity_type: type, activity_date: date, duration: 30, duration_minutes: 30, distance_km: 5,
    source: "manual", source_key: id, validation_status: "user_confirmed", metadata: {}, xp, ...rest });
  if (xp) app.double.db.experience_transactions.push({ id: `tx-${id}`, user_id: user.id, activity_id: id, exp_amount: xp, transaction_type: "activity_award", created_at: date, metadata: {} });
}
function addGarmin(user, startedAt, extra = {}) {
  app.double.db.garmin_activity_imports.push({ user_id: user.id, provider_activity_id: `running-${randomUUID()}`, activity_type: "running",
    started_at: startedAt, duration_seconds: 2040, elapsed_duration_seconds: 2160, moving_duration_seconds: 2010, distance_meters: 6200,
    average_heart_rate_bpm: 148, maximum_heart_rate_bpm: 171, calories_kcal: 410, elevation_gain_meters: 42, average_cadence_steps_per_minute: 168, data_quality: "complete",
    possible_duplicate_activity_id: null, possible_duplicate_activity_ids: [], possible_duplicate_count: 0, linked_activity_id: null,
    exp_award_status: "history_only", exp_award_reason: null, ...extra });
}
async function openActivities(context) {
  const page = await context.newPage();
  await page.goto("/activities");
  await page.getByTestId("activity-week").waitFor();
  return page;
}
const rows = (page) => page.locator(".activity-row");
const days = (page) => page.locator(".cp-day");
const pressed = (page) => days(page).evaluateAll((items) => items.map((item) => item.getAttribute("aria-pressed")).indexOf("true"));

test("activities layout: capture buttons, shared widths of week navigation, totals and filters, no overflow (DE/EN)", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-act-layout@example.test" });
  addActivity(user, "e2e-al-run", "running", minutesAgo(5), { distance_km: 21.1, duration: 118, duration_minutes: 118, xp: 2110 });
  for (const locale of ["de-CH", "en"]) {
    for (const size of [320, 375, 390, 430, 1280]) {
      const page = await openActivities(await trackedContext({ user, locale, ...(size < 761 ? phone(size) : { viewport: { width: size, height: 900 } }) }));
      await rows(page).first().waitFor();
      await openActivityFilters(page);
      const log = page.getByRole("button", { name: locale === "en" ? "Log activity" : "Aktivität erfassen", exact: true });
      const importLink = page.getByRole("link", { name: locale === "en" ? "Screenshot import" : "Screenshot-Import", exact: true });
      assert.equal((await log.innerText()).trim(), locale === "en" ? "Log activity" : "Aktivität erfassen", "visible label, no «Capture»");
      const m = await page.evaluate(() => {
        const r = (el) => el.getBoundingClientRect();
        const one = (selector) => { const el = document.querySelector(selector); return el ? r(el) : null; };
        return {
          content: (() => { const wrap = document.querySelector(".content-wrap"); const s = getComputedStyle(wrap); return r(wrap).width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); })(),
          capture: [...document.querySelectorAll(".cp-capture-actions > *")].map((el) => ({ w: r(el).width, top: r(el).top, left: r(el).left })),
          nav: one(".cp-activity-week .cp-week-nav"), figures: one(".cp-activity-week .cp-week-figures"), strip: one(".cp-day-strip"),
          filters: [...document.querySelectorAll(".cp-activity-filters .cp-filter-field")].map((el) => r(el).width),
          filterCard: one(".cp-activity-filters"),
        };
      });
      const tag = `${locale} ${size}`;
      assert.equal(m.capture.length, 2);
      if (size < 620) {
        for (const button of m.capture) assert.ok(Math.abs(button.w - m.content) <= 1, `${tag}: capture buttons use the full width (${button.w} vs ${m.content})`);
        assert.ok(m.capture[1].top > m.capture[0].top, `${tag}: screenshot import sits below «Log activity»`);
      }
      assert.ok(await importLink.isVisible());
      assert.ok(Math.abs(m.nav.width - m.figures.width) <= 1 && Math.abs(m.nav.left - m.figures.left) <= 1, `${tag}: week navigation as wide as the week totals`);
      assert.ok(Math.abs(m.strip.width - m.nav.width) <= 1, `${tag}: day strip as wide as the navigation`);
      assert.equal(new Set(m.filters.map((width) => Math.round(width))).size, 1, `${tag}: filter fields share one width ${JSON.stringify(m.filters)}`);
      if (size < 620) assert.ok(Math.abs(m.filters[0] - m.nav.width) <= 1, `${tag}: filters use the section width like the week navigation`);
      assert.equal(m.filters.length, 3);
      assert.ok(await overflow(page) <= 1, `${tag}: no horizontal scrolling`);
      await page.context().close();
    }
  }
});

test("week strip: Zurich days with markers, today selected, a day with several activities, empty day, keyboard, list periods", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-act-strip@example.test" });
  const monday = previousMonday();
  const tuesday = addCalendarDays(monday, 1);
  const thursday = addCalendarDays(monday, 3);
  addActivity(user, "e2e-as-today-run", "running", minutesAgo(3), { notes: "today run" });
  addActivity(user, "e2e-as-today-push", "pushups", minutesAgo(4), { distance_km: null, repetitions: 30, source: "nose_counter" });
  addActivity(user, "e2e-as-tue-run", "running", onDay(tuesday, 6), { notes: "tuesday run" });
  addActivity(user, "e2e-as-tue-ride", "cycling", onDay(tuesday, 10), { distance_km: 20, notes: "tuesday ride" });
  addActivity(user, "e2e-as-tue-plank", "plank", onDay(tuesday, 16), { distance_km: null, hold_seconds: 90, source: "camera", notes: "tuesday plank" });
  addActivity(user, "e2e-as-thu-walk", "walking", onDay(thursday), { distance_km: 3, notes: "thursday walk" });
  const page = await openActivities(await trackedContext({ user, locale: "en", ...phone(390) }));
  assert.equal(await days(page).count(), 7);
  const firstDay = await days(page).first().innerText();
  assert.match(firstDay, /^Mon\s+\d{1,2}/, "weekday and date visible");
  // Today is selected and listed (two activities today).
  const todayIndex = (new Date(`${zurichDay(NOW)}T12:00:00Z`).getUTCDay() + 6) % 7;
  await waitFor(async () => (await pressed(page)) === todayIndex, { message: "today selected" });
  assert.match(await days(page).nth(todayIndex).getAttribute("aria-label"), /2 activities · Today$/);
  await waitFor(async () => (await rows(page).count()) === 2, { message: "today's two activities" });
  assert.equal(await page.getByTestId("activity-results").getAttribute("data-view"), "day");

  // Previous week: opens on Thursday, the latest day with an activity.
  await page.getByRole("button", { name: "Previous week" }).click();
  await waitFor(async () => (await pressed(page)) === 3, { message: "Thursday preselected in a past week" });
  await waitFor(async () => (await rows(page).count()) === 1 && (await rows(page).first().innerText()).includes("thursday walk"), { message: "Thursday listed" });
  const marks = await days(page).evaluateAll((items) => items.map((item) => [item.classList.contains("has-activity"), item.querySelector(".cp-day-mark").textContent]));
  assert.deepEqual(marks, [[false, ""], [true, "3"], [false, ""], [true, ""], [false, ""], [false, ""], [false, ""]], "markers on Tuesday (3) and Thursday");
  // Several activities on one day: all of them, newest first.
  await days(page).nth(1).click();
  await waitFor(async () => (await rows(page).count()) === 3, { message: "Tuesday's three activities" });
  assert.deepEqual(await rows(page).locator(".activity-info > b").allInnerTexts(), ["Plank", "Cycling", "Running"]);
  // Empty day.
  await days(page).nth(2).click();
  await page.getByTestId("activities-empty").getByText("No activity on this day.").waitFor();
  assert.equal(await rows(page).count(), 0);
  // Keyboard: arrows, Home and End move the selection and the focus.
  await days(page).nth(2).focus();
  await page.keyboard.press("ArrowLeft");
  assert.equal(await pressed(page), 1);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-day")), tuesday);
  await page.keyboard.press("End");
  assert.equal(await pressed(page), 6);
  await page.keyboard.press("Home");
  assert.equal(await pressed(page), 0);
  // Filter and day together: only cycling → only Tuesday is marked and lists the ride.
  await openActivityFilters(page);
  await page.getByRole("button", { name: /^Filter by type: / }).click();
  await page.getByRole("checkbox", { name: "Cycling" }).check();
  await waitFor(async () => (await page.locator(".cp-day.has-activity").count()) === 1, { message: "markers follow the filter" });
  await page.keyboard.press("Escape");
  await days(page).nth(1).click();
  await waitFor(async () => (await rows(page).count()) === 1 && (await rows(page).first().innerText()).includes("tuesday ride"), { message: "filtered day" });
  await days(page).nth(3).click();
  await page.getByText("No matching activity on this day.").waitFor();
  await page.getByTestId("activities-empty").getByRole("button", { name: "Reset filters" }).click();
  await waitFor(async () => (await rows(page).count()) === 1 && (await rows(page).first().innerText()).includes("thursday walk"), { message: "filters reset" });
  // Other periods keep a plain list of the whole range; the strip then has no selected day.
  await page.getByLabel("Period").selectOption("all");
  await waitFor(async () => (await rows(page).count()) === 6, { message: "full history list" });
  assert.equal(await page.getByTestId("activity-results").getAttribute("data-view"), "list");
  assert.equal(await page.locator("#activity-results-title").innerText(), "All activities");
  assert.equal(await pressed(page), -1);
  await page.getByLabel("Period").selectOption("30d");
  await waitFor(async () => (await rows(page).count()) === 6, { message: "30-day list" });
  // A tap on a day returns to the week view.
  await days(page).nth(1).click();
  await waitFor(async () => (await rows(page).count()) === 3 && (await page.getByLabel("Period").inputValue()) === "week", { message: "back to the day view" });
});

test("type filter: several types, source combination, «All activities», reset, Escape and screen-reader state", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-act-filter@example.test" });
  addActivity(user, "e2e-af-run", "running", minutesAgo(2));
  addActivity(user, "e2e-af-ride", "cycling", minutesAgo(3), { distance_km: 18 });
  addActivity(user, "e2e-af-plank", "plank", minutesAgo(4), { distance_km: null, hold_seconds: 60, source: "camera" });
  addActivity(user, "e2e-af-push", "pushups", minutesAgo(5), { distance_km: null, repetitions: 20, source: "camera" });
  for (const locale of ["en", "de-CH"]) {
    const page = await openActivities(await trackedContext({ user, locale, ...phone(375) }));
    await waitFor(async () => (await rows(page).count()) === 4, { message: `${locale}: all four today` });
    const all = locale === "en" ? "All activities" : "Alle Aktivitäten";
    await openActivityFilters(page);
    const button = page.locator(".cp-type-filter-button");
    assert.equal(await button.getAttribute("aria-expanded"), "false");
    assert.match(await button.getAttribute("aria-label"), new RegExp(`: ${all}$`));
    await button.click();
    assert.equal(await button.getAttribute("aria-expanded"), "true");
    const box = (name) => page.getByRole("checkbox", { name, exact: true });
    assert.equal(await box(all).isChecked(), true);
    // Only types that exist are offered, each with its icon and visible name.
    const options = await page.locator(".cp-type-filter-option:not(.is-all)").evaluateAll((items) => items.map((item) => [item.innerText.trim(), item.querySelector("[data-activity-icon]")?.getAttribute("data-activity-icon")]));
    assert.deepEqual(options, locale === "en"
      ? [["Running", "running"], ["Cycling", "cycling"], ["Push-ups", "push-ups"], ["Plank", "plank"]]
      : [["Laufen", "running"], ["Radfahren", "cycling"], ["Liegestütze", "push-ups"], ["Plank", "plank"]]);
    // Keyboard: Space toggles the focused checkbox.
    await box(options[0][0]).focus();
    await page.keyboard.press("Space");
    await box("Plank").check();
    assert.equal(await box(all).isChecked(), false);
    await waitFor(async () => (await rows(page).count()) === 2, { message: `${locale}: running + plank` });
    assert.match(await button.getAttribute("aria-label"), locale === "en" ? /: 2 activity types$/ : /: 2 Aktivitätsarten$/);
    // Escape closes the list and returns focus to the button.
    await page.keyboard.press("Escape");
    assert.equal(await button.getAttribute("aria-expanded"), "false");
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("cp-type-filter-button")), true);
    // Combined with the source filter.
    await page.getByLabel(locale === "en" ? "Source" : "Quelle").selectOption("Camera");
    await waitFor(async () => (await rows(page).count()) === 1 && (await rows(page).first().innerText()).includes("Plank"), { message: `${locale}: type × source` });
    // «Reset filters» clears types and source.
    await page.getByRole("button", { name: locale === "en" ? "Reset filters" : "Filter zurücksetzen" }).first().click();
    await waitFor(async () => (await rows(page).count()) === 4, { message: `${locale}: reset` });
    // «All activities» in the list restores all types; a tap outside closes the list.
    await button.click();
    await box(options[1][0]).check();
    await waitFor(async () => (await rows(page).count()) === 1, { message: `${locale}: cycling only` });
    await box(all).check();
    await waitFor(async () => (await rows(page).count()) === 4, { message: `${locale}: all activities again` });
    await page.locator(".cp-page-title").click();
    await page.locator(".cp-type-filter-list").waitFor({ state: "detached" });
    assert.ok(await overflow(page) <= 1);
    await page.context().close();
  }
});

test("detail dialog: tiles and bars only for recorded values, Garmin without EXP, linked activity with EXP (DE/EN)", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-act-detail@example.test" });
  const linkedAt = minutesAgo(30);
  addActivity(user, "e2e-ad-linked", "running", linkedAt, { distance_km: 6.2, duration: 34, duration_minutes: 34, source: "screenshot", xp: 620 });
  addGarmin(user, linkedAt, { linked_activity_id: "e2e-ad-linked", exp_award_status: "duplicate_suppressed", exp_award_reason: "existing_activity_match", possible_duplicate_count: 1 });
  addGarmin(user, minutesAgo(90), { distance_meters: 10000, duration_seconds: 3000, elapsed_duration_seconds: 3120, moving_duration_seconds: 2990, elevation_gain_meters: null, average_cadence_steps_per_minute: null });
  addActivity(user, "e2e-ad-walk", "walking", minutesAgo(60), { distance_km: null, duration: 25, duration_minutes: 25, notes: "evening walk" });
  // An activity created by an existing Garmin award (source Garmin) keeps showing its booked EXP.
  const awardedAt = minutesAgo(120);
  addActivity(user, "e2e-ad-awarded", "cycling", awardedAt, { distance_km: 31, duration: 70, duration_minutes: 70, source: "garmin", xp: 500 });
  addGarmin(user, awardedAt, { activity_type: "cycling", distance_meters: 31000, duration_seconds: 4200, linked_activity_id: "e2e-ad-awarded", exp_award_status: "awarded" });
  for (const locale of ["en", "de-CH"]) {
    const en = locale === "en";
    const page = await openActivities(await trackedContext({ user, locale, ...phone(390) }));
    await waitFor(async () => (await rows(page).count()) === 4, { message: `${locale}: four today (linked Garmin activities once)` });
    const row = (text) => rows(page).filter({ hasText: text });
    // Rows: booked EXP, Garmin history without EXP, a manual entry without EXP.
    assert.match(await row(/6[.,]2 km/).locator(".activity-xp").innerText(), /^\+620\s*EXP$/);
    assert.equal(await row(/10 km/).locator(".activity-xp").innerText(), en ? "History · no EXP" : "Historie · keine EXP");
    assert.equal(await row("evening walk").locator(".activity-xp").innerText(), en ? "No EXP" : "Keine EXP");
    assert.match(await row(/31 km/).locator(".activity-xp").innerText(), /^\+500\s*EXP$/, "Garmin-awarded activity shows its booking");
    assert.equal(await row(/6[.,]2 km/).locator(".activity-origin-badge.is-link").innerText(), en ? "Linked" : "Verknüpft");
    assert.equal(await row(/10 km/).getByText(/Garmin history|Unverified/).count(), 0, "no raw placeholder notes on Garmin rows");
    const dialog = page.getByRole("dialog");
    const tiles = () => dialog.getByTestId("activity-detail-tiles").locator("[data-testid]").evaluateAll((items) => items.map((item) => item.getAttribute("data-testid")));

    // Linked screenshot + Garmin run: EXP booked once, Garmin details as tiles and bars.
    await row(/6[.,]2 km/).locator(".activity-detail-button").click();
    await dialog.waitFor();
    assert.match(await dialog.getByTestId("activity-detail-exp").innerText(), en ? /\+620 EXP\s+Booked once on this activity/ : /\+620 EXP\s+Einmal auf dieser Aktivität gebucht/);
    assert.deepEqual(await dialog.getByTestId("activity-detail-source").locator(".activity-origin-badge").allInnerTexts(), ["Screenshot", "Garmin"]);
    await dialog.getByText(en ? "Garmin link confirmed: counted once" : "Garmin-Verknüpfung bestätigt: zählt einmal").waitFor();
    assert.deepEqual(await tiles(), ["tile-distance", "tile-duration", "tile-pace", "tile-avg-hr", "tile-max-hr", "tile-calories", "tile-elevation", "tile-cadence"]);
    assert.equal(await dialog.locator("figure.cp-detail-bars").count(), 2, "recorded times and heart rate (average/maximum)");
    await dialog.getByText(en ? "Heart rate (average and maximum, no time series)" : "Herzfrequenz (Durchschnitt und Maximum, kein Verlauf)").waitFor();
    const withoutFootnote = await dialog.evaluate((node) => { const copy = node.cloneNode(true); copy.querySelector(".cp-detail-footnote")?.remove(); return copy.textContent; });
    assert.doesNotMatch(withoutFootnote, /split|zone|route|strecke/i, "no splits, zones or routes are shown");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("activity-detail-button")), true, "focus returns to the opener");

    // Garmin-only run: no EXP claimed.
    await row(/10 km/).locator(".activity-detail-button").click();
    await dialog.waitFor();
    const exp = await dialog.getByTestId("activity-detail-exp").innerText();
    assert.match(exp, en ? /No EXP booked\s+Garmin history: no EXP booked/ : /Keine EXP gebucht\s+Garmin-Historie: keine EXP gebucht/);
    assert.equal(await dialog.getByText(/\+\d+\s*EXP/).count(), 0, "no booked EXP shown for Garmin-only data");
    assert.deepEqual(await tiles(), ["tile-distance", "tile-duration", "tile-pace", "tile-avg-hr", "tile-max-hr", "tile-calories"], "missing elevation and cadence are hidden");
    assert.equal(await dialog.getByTestId("activity-detail-source").getByText(/Unverified|Nicht bestätigt/).count(), 0);
    await dialog.getByRole("button", { name: en ? "Close" : "Schliessen" }).click();
    await dialog.waitFor({ state: "detached" });

    // Garmin-awarded activity: the booking is shown as booked on this activity.
    await row(/31 km/).locator(".activity-detail-button").click();
    await dialog.waitFor();
    assert.match(await dialog.getByTestId("activity-detail-exp").innerText(), en ? /\+500 EXP\s+EXP booked for this activity\./ : /\+500 EXP\s+EXP für diese Aktivität gebucht\./);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });

    // Manual walk with only a duration: one tile, no bars, no invented pace or heart rate.
    await row("evening walk").locator(".activity-detail-button").click();
    await dialog.waitFor();
    assert.deepEqual(await tiles(), ["tile-duration"]);
    assert.equal(await dialog.locator("figure.cp-detail-bars").count(), 0);
    assert.match(await dialog.getByTestId("activity-detail-exp").innerText(), en ? /No EXP booked\s+This activity has no EXP booking\./ : /Keine EXP gebucht\s+Diese Aktivität hat keine EXP-Buchung\./);
    await dialog.getByText("evening walk").waitFor();
    assert.ok(await overflow(page) <= 1);
    await page.keyboard.press("Escape");
    await page.context().close();
  }
});
