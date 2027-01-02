// Simulated browser tests (Supabase test double, no network) for the Phase 8.2 CP – Coach Peki redesign:
// the new navigation and every earlier access path, Menü, FAQ (library details: knowledge.e2e.mjs), the Feed/Ranking concepts (no invented
// people or ranks), Home with real data only, the activities week view and detail dialog, the avatar editor
// tabs, the CP overview and area tabs (the adaptive coach stays mounted once; Phase 8.4b details in cp-areas), DE/EN and layout on phone and
// desktop. All data is synthetic; production switches and data are not involved.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { addCalendarDays, isoWeekOfDay, zurichWeekMonday } from "../../src/features/activities/activityWeek.ts";
import { callsTo, localDay, openActivityFilters, skipReason, startApp, waitFor } from "./support/harness.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const openContexts = [];
async function trackedContext(options) { const context = await app.newContext(options); openContexts.push(context); return context; }
afterEach(async () => {
  await Promise.all(openContexts.splice(0).map((context) => context.close()));
  Object.assign(app.double.config, { restErrors: {}, delays: {}, pekiServerEnabled: false });
});

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** A synthetic plan that started eight days ago (current week has past and future workouts). */
function seededState() {
  const plan = generatePekiPlan({ eventName: "E2E 10K", eventDate: localDay(60), distanceKm: 10, currentWeeklyKm: 20, recentLongestKm: 8,
    experience: "experienced", trainingDays: [1, 2, 3, 4, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-8) });
  return { schemaVersion: 1, plan, history: [] };
}

function addRun(user, id, dayOffset, extra = {}) {
  app.double.db.activities.push({ user_id: user.id, id, activity_type: "running", activity_date: localDay(dayOffset) + "T07:00:00.000Z",
    duration: 30, duration_minutes: 30, distance_km: 5, source: "manual", source_key: id, validation_status: "user_confirmed", metadata: {}, ...extra });
}

test("phone: the five-item CP navigation, the header menu and every earlier page stay reachable", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-cp-nav@example.test", username: "Nav Runner" });
  const context = await trackedContext({ user, ...PHONE });
  const page = await context.newPage();
  await page.goto("/");
  const nav = page.locator("nav.mobile-nav");
  await nav.waitFor();
  assert.deepEqual(await nav.locator("a").evaluateAll((links) => links.map((link) => link.getAttribute("href"))), ["/", "/activities", "/peki", "/feed", "/ranking"]);
  assert.equal(await nav.locator('a[href="/peki"]').getAttribute("class").then((value) => value.includes("is-cp")), true, "CP is the highlighted centre entry");
  // Five equal columns with CP exactly in the middle of the screen.
  const boxes = await nav.locator("a").evaluateAll((links) => links.map((link) => { const box = link.getBoundingClientRect(); return { left: box.left, width: box.width }; }));
  const viewport = page.viewportSize().width;
  assert.ok(Math.max(...boxes.map((box) => box.width)) - Math.min(...boxes.map((box) => box.width)) <= 1, "equal widths");
  assert.ok(Math.abs(boxes[2].left + boxes[2].width / 2 - viewport / 2) <= 1, "CP is centred");
  // Phase 9.5c: the hamburger is the only header action, at the right edge; streak and bell are not shown.
  const menuButton = page.locator("header.topbar a.cp-menu-button");
  const menuBox = await menuButton.boundingBox();
  assert.equal(await page.locator("header.topbar button, header.topbar .cp-status-chip").count(), 0, "no streak or bell placeholder");
  assert.ok(menuBox.x + menuBox.width <= viewport && viewport - (menuBox.x + menuBox.width) <= 16, "menu button at the right edge, inside the screen");

  // Home → avatar editor and progress.
  await page.getByRole("link", { name: "Edit avatar" }).click();
  await page.waitForURL("**/avatar");
  await menuButton.and(page.locator('[aria-current="page"]')).waitFor();
  await page.goto("/");
  await page.getByRole("link", { name: "View progress" }).click();
  await page.waitForURL("**/progress");

  // Activity → screenshot import (Aktivität stays the active entry).
  await nav.locator('a[href="/activities"]').click();
  await page.getByRole("link", { name: "Screenshot import" }).click();
  await page.waitForURL("**/import");
  await nav.locator('a[href="/activities"][aria-current="page"]').waitFor();

  // Menü → every sub page.
  const viaMenu = [["Progress & seasons", "/progress"], ["Profile & avatar", "/avatar"], ["Screenshot import", "/import"], ["Language", "/settings"],
    ["EXP system", "/settings"], ["Install app", "/settings"], ["Account, data & privacy", "/settings"], ["All settings", "/settings"], ["FAQ & knowledge library", "/faq"], ["Garmin Connect", "/settings"]];
  for (const [label, path] of viaMenu) {
    await menuButton.click();
    await page.waitForURL("**/menu");
    await page.locator(".content-wrap").getByRole("link", { name: label }).first().click();
    await page.waitForURL((url) => url.pathname === path);
    if (path === "/import") await nav.locator('a[href="/activities"][aria-current="page"]').waitFor();
    else await menuButton.and(page.locator('[aria-current="page"]')).waitFor();
    assert.equal(await page.locator('nav.mobile-nav a.active, header.topbar a.cp-menu-button.active').count(), 1, `${path}: exactly one active entry`);
    assert.ok(await overflow(page) <= 1, `${path} has no horizontal overflow on 390 px`);
  }
  // Hash targets of the menu exist on the settings page.
  await page.getByRole("heading", { name: "Settings", level: 1 }).waitFor();
  for (const id of ["language", "garmin", "experience", "account", "install"]) assert.equal(await page.locator(`#${id}`).count(), 1, `#${id}`);
});

test("desktop: sidebar reaches all main and sub pages; deep links keep working", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-cp-desktop@example.test" });
  const context = await trackedContext({ user });
  const page = await context.newPage();
  await page.goto("/");
  const side = page.locator("nav.side-nav");
  await side.waitFor();
  for (const [name, path] of [["Activities", "/activities"], ["CP – Coach Peki", "/peki"], ["Feed", "/feed"], ["Ranking", "/ranking"], ["Menu", "/menu"],
    ["Avatar", "/avatar"], ["Progress", "/progress"], ["Import", "/import"], ["FAQ & knowledge", "/faq"], ["Settings", "/settings"], ["Home", "/"]]) {
    await page.locator(".sidebar").getByRole("link", { name, exact: true }).click();
    await page.waitForURL((url) => url.pathname === path);
    await page.locator(".content-wrap h1").first().waitFor();
    assert.ok(await overflow(page) <= 1, `${path} has no horizontal overflow on desktop`);
  }
  assert.equal(await page.locator("nav.mobile-nav").isVisible(), false);
  const response = await page.goto("/peki?view=analysis");
  assert.equal(response.status(), 200);
  await page.getByRole("tab", { name: "Analysis", exact: true, selected: true }).waitFor();
});

test("Feed and Ranking are labelled concepts with no invented people, ranks or requests", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-cp-concepts@example.test", username: "Concept Tester" });
  const context = await trackedContext({ user, ...PHONE });
  const page = await context.newPage();
  const before = app.double.requests.length;
  await page.goto("/feed");
  await page.getByText("It is a design concept: there are no friends, posts or likes in CP yet.", { exact: false }).waitFor();
  assert.ok(await page.locator(".cp-concept-badge").count() >= 1, "Feed carries a concept badge");
  assert.equal(await page.getByRole("button", { name: "Add friends (not available yet)" }).isDisabled(), true);
  await page.goto("/ranking");
  await page.getByText("there are no other participants or ranks yet", { exact: false }).waitFor();
  await page.getByText("Concept Tester (you)").waitFor();
  assert.ok(await page.getByLabel("No rank yet").count() >= 1, "own rank is shown as –");
  // The podium only shows empty placeholder slots (#1–#3), hidden from assistive technology; no names or values.
  assert.equal(await page.locator(".cp-podium").getAttribute("aria-hidden"), "true");
  assert.equal((await page.locator(".cp-podium").innerText()).replace(/#\d|\s/g, ""), "", "no names or values on the podium");
  const paths = new Set(app.double.requests.slice(before).map((item) => item.path));
  for (const path of paths) assert.ok(!/feed|rank|friend|follow|like|notification/i.test(path), `no social backend request (${path})`);
});

test("FAQ & knowledge: the library replaces the 8.2 FAQ and keeps its title in both languages", { skip: skipReason }, async () => {
  // Detailed library behaviour (search, categories, articles, deep links, keyboard) lives in knowledge.e2e.mjs.
  const context = await trackedContext({});
  const page = await context.newPage();
  await page.goto("/faq");
  await page.getByRole("heading", { name: "FAQ & knowledge", level: 1 }).waitFor();
  assert.equal(await page.locator(".kb-category").count(), 7);
  await page.getByRole("searchbox").fill("10 %");
  await page.getByTestId("kb-faq-camera-ten").locator("summary").click();
  await page.getByText("differ by more than 10 %", { exact: false }).first().waitFor();
  await page.evaluate(() => localStorage.setItem("mylvl.locale", "de-CH"));
  await page.reload();
  await page.getByRole("heading", { name: "FAQ & Wissen", level: 1 }).waitFor();
  await page.getByTestId("kb-faq-camera-ten").locator("summary").click();
  await page.getByText("Weichen beide Werte um mehr als 10 % ab", { exact: false }).waitFor();
});

test("signed-out Home is gated and never reads a private Coach Peki plan", { skip: skipReason }, async () => {
  const anonymous = await trackedContext({ user: null, ...PHONE });
  const anonPage = await anonymous.newPage();
  const before = callsTo(app.double, "/rest/v1/peki_coach_state").length;
  await anonPage.goto("/");
  await anonPage.waitForURL("**/auth");
  await anonPage.getByTestId("auth-page").waitFor();
  assert.equal(callsTo(app.double, "/rest/v1/peki_coach_state").length, before, "no plan read while signed out");
  assert.equal(await anonPage.getByText("Daily challenge").count(), 0, "the private app shell is not rendered while signed out");

  // Signed in without a plan.
  const empty = app.double.addUser({ email: "e2e-cp-home-empty@example.test" });
  const emptyPage = await (await trackedContext({ user: empty, ...PHONE })).newPage();
  await emptyPage.goto("/");
  await emptyPage.getByText("No training plan yet. Coach Peki builds one with you in three steps.").waitFor();

  // A saved plan shows the next planned workout and links to CP; real weekly values.
  const planned = app.double.addUser({ email: "e2e-cp-home-plan@example.test", username: "Plan Runner" });
  app.double.setCoachState(planned, seededState());
  addRun(planned, "e2e-cp-home-run", 0, { distance_km: 6.5 });
  const planPage = await (await trackedContext({ user: planned, ...PHONE })).newPage();
  await planPage.goto("/");
  const card = planPage.getByTestId("home-next-workout");
  await card.getByText(/Week \d+ of \d+/).waitFor();
  // The name comes from the cloud profile (until it loads, the e-mail prefix is shown).
  await planPage.getByRole("heading", { level: 1, name: "Plan Runner" }).waitFor();
  await planPage.getByText("1 activities this week").or(planPage.getByText("1 activity this week")).first().waitFor();
  await card.getByRole("link").first().click();
  await planPage.waitForURL("**/peki");
  assert.equal(callsTo(app.double, "/rest/v1/rpc/peki_save_coach_state").length, 0, "Home and CP open without saving the plan");

  // Plan read fails: an error, not invented data.
  const broken = app.double.addUser({ email: "e2e-cp-home-error@example.test" });
  app.double.config.restErrors = { peki_coach_state: broken.id };
  const errorPage = await (await trackedContext({ user: broken, ...PHONE })).newPage();
  await errorPage.goto("/");
  await errorPage.getByText("Your training plan could not be loaded.").waitFor();
});

test("activities: current week first, week navigation, filters, full history and the detail dialog", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-cp-activities@example.test" });
  addRun(user, "e2e-cp-run-now", 0, { notes: "synthetic note" });
  addRun(user, "e2e-cp-run-old", -21, { distance_km: 12 });
  app.double.db.activities.push({ user_id: user.id, id: "e2e-cp-pushups", activity_type: "pushups", activity_date: localDay(0) + "T08:00:00.000Z",
    duration: 0, duration_minutes: 0, repetitions: 24, source: "nose_counter", source_key: "e2e-cp-pushups", validation_status: "user_confirmed", metadata: {} });
  const context = await trackedContext({ user, ...PHONE });
  const page = await context.newPage();
  await page.goto("/activities");
  const rows = page.locator(".activity-row");
  await rows.first().waitFor();
  await openActivityFilters(page);
  assert.equal(await page.getByLabel("Period").inputValue(), "week", "the list opens on the current calendar week");
  await waitFor(async () => (await rows.count()) === 2, { message: "only this week's activities" });
  // Type-specific primary values; no empty kcal field.
  const pushRow = rows.filter({ hasText: "Push-ups" });
  assert.match(await pushRow.locator(".activity-metric b").innerText(), /^24 reps$/);
  assert.match(await rows.filter({ hasText: "synthetic note" }).locator(".activity-metric b").innerText(), /^5 km$/);
  assert.equal(await page.locator(".activity-list").getByText(/kcal/).count(), 0, "no kcal values that were never recorded");
  assert.equal(await page.getByRole("button", { name: "Next week" }).isDisabled(), true, "no future weeks");
  for (let i = 0; i < 3; i += 1) await page.getByRole("button", { name: "Previous week" }).click();
  await waitFor(async () => (await rows.count()) === 1 && (await rows.first().innerText()).includes("12"), { message: "older week" });
  await openActivityFilters(page);
  await page.getByLabel("Period").selectOption("all");
  await waitFor(async () => (await rows.count()) === 3, { message: "full history" });
  await page.getByLabel("Source").selectOption("Garmin");
  await waitFor(async () => (await rows.count()) === 0, { message: "source filter" });
  await page.getByLabel("Source").selectOption("all");
  await page.getByRole("button", { name: /^Details: / }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  // Phase 9.5d: the recurring note sits behind an info element; it opens on request.
  assert.equal(await dialog.getByText("Heart-rate zones, splits and routes are not available", { exact: false }).isVisible(), false, "the note is folded");
  await dialog.getByTestId("activity-detail-info").locator("summary").click();
  const last = dialog.getByText("Heart-rate zones, splits and routes are not available", { exact: false });
  await last.waitFor();
  // The whole sheet sits above the bottom navigation: its last line is on screen and not covered.
  await last.scrollIntoViewIfNeeded();
  const covered = await last.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.bottom - 2);
    return { inside: Boolean(hit && element.closest('[role="dialog"]')?.contains(hit)), bottom: box.bottom, height: window.innerHeight };
  });
  assert.ok(covered.inside && covered.bottom <= covered.height, `detail sheet not covered by the navigation (${JSON.stringify(covered)})`);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  assert.ok(await overflow(page) <= 1);
});

test("activity detail dialog: keyboard only, focus stays inside, background inert, focus returns (Codex P2, 9.1a)", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-cp-dialog-keys@example.test" });
  addRun(user, "e2e-cp-keys-a", 0, { notes: "first synthetic run" });
  addRun(user, "e2e-cp-keys-b", 0, { distance_km: 7 });
  const context = await trackedContext({ user });
  const page = await context.newPage();
  await page.goto("/activities");
  const openers = page.getByRole("button", { name: /^Details: / });
  await openers.first().waitFor();
  const active = () => page.evaluate(() => {
    const element = document.activeElement;
    return { label: element?.getAttribute("aria-label") ?? element?.textContent?.trim() ?? "", inDialog: Boolean(element?.closest('[role="dialog"]')) };
  });
  const inertOutside = () => page.evaluate(() => {
    const menu = document.querySelector(".cp-menu-button");
    const rowButton = [...document.querySelectorAll(".activity-detail-button")].at(-1);
    return { menu: Boolean(menu?.closest("[inert]")), list: Boolean(rowButton?.closest("[inert]")) };
  });
  for (const closeWith of ["Escape", "Enter on Close"]) {
    // Open with the keyboard from the second row's details button.
    await openers.nth(1).focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    await waitFor(async () => (await active()).label === "Close", { message: "focus starts on Close" });
    assert.deepEqual(await inertOutside(), { menu: true, list: true }, "header and list behind the dialog are inert");
    // Tab and Shift+Tab never leave the dialog.
    for (const key of ["Tab", "Tab", "Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab"]) {
      await page.keyboard.press(key);
      assert.equal((await active()).inDialog, true, `focus stays in the dialog after ${key}`);
    }
    // A click on the (inert) background cannot reach the page behind.
    await page.evaluate(() => document.querySelector(".cp-menu-button")?.focus());
    assert.equal((await active()).inDialog, true, "inert background cannot take focus");
    if (closeWith === "Escape") await page.keyboard.press("Escape");
    else { await dialog.getByRole("button", { name: "Close" }).focus(); await page.keyboard.press("Enter"); }
    await dialog.waitFor({ state: "detached" });
    assert.deepEqual(await inertOutside(), { menu: false, list: false }, "the page is interactive again");
    const back = await page.evaluate(() => document.activeElement === document.querySelectorAll(".activity-detail-button")[1]);
    assert.equal(back, true, `focus returns to the opening button (${closeWith})`);
  }
  // The header menu still works after the dialog closed.
  await page.locator(".cp-menu-button").click();
  await page.waitForURL(/\/menu$/);
});

test("activities: calendar weeks follow Europe/Zurich on devices in other time zones (Codex P2, 9.1a)", { skip: skipReason }, async () => {
  // Monday 00:30 in Zurich of the current week, and Sunday 23:30 one hour earlier (previous week).
  const monday = zurichWeekMonday(Date.now());
  const zurichHour = (time) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", hour: "2-digit", hourCycle: "h23" }).format(time));
  const mondayStart = [1, 2].map((hours) => Date.UTC(+monday.slice(0, 4), +monday.slice(5, 7) - 1, +monday.slice(8, 10)) - hours * 3_600_000)
    .find((time) => zurichHour(time) === 0);
  const mondayEarly = new Date(mondayStart + 30 * 60_000).toISOString();
  const sundayLate = new Date(mondayStart - 30 * 60_000).toISOString();
  const previousMonday = addCalendarDays(monday, -7);
  const label = (day) => `CW ${isoWeekOfDay(day).week} · ${new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", day: "numeric", month: "numeric" }).format(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10), 11))}`;
  for (const timezoneId of ["America/New_York", "UTC", "Pacific/Auckland", "Europe/Zurich"]) {
    const user = app.double.addUser({ email: `e2e-cp-week-${timezoneId.replace(/\W/g, "-").toLowerCase()}@example.test` });
    addRun(user, `e2e-week-mon-${timezoneId}`, 0, { activity_date: mondayEarly, notes: "monday early zurich" });
    addRun(user, `e2e-week-sun-${timezoneId}`, 0, { activity_date: sundayLate, notes: "sunday late zurich", distance_km: 9 });
    const context = await trackedContext({ user, timezoneId });
    const page = await context.newPage();
    await page.goto("/activities");
    const rows = page.locator(".activity-row");
    const weekLabel = page.locator(".cp-week-nav [aria-live]");
    await waitFor(async () => (await weekLabel.innerText()).startsWith(label(monday)), { message: `current week label in ${timezoneId}` });
    // Since 9.4b the week lists one day at a time: Monday (Zurich) carries the only marker of this week.
    await waitFor(async () => (await page.locator(".cp-day.has-activity").count()) === 1 && (await page.locator(".cp-day").first().getAttribute("class")).includes("has-activity"), { message: `Monday marker in ${timezoneId}` });
    await page.locator(".cp-day").first().click();
    await waitFor(async () => (await rows.count()) === 1 && (await rows.first().innerText()).includes("monday early zurich"), { message: `current week rows in ${timezoneId}` });
    await page.getByRole("button", { name: "Previous week" }).click();
    await waitFor(async () => (await weekLabel.innerText()).startsWith(label(previousMonday)), { message: `previous week label in ${timezoneId}` });
    // A past week opens on its latest day with an activity: Sunday (Zurich).
    assert.equal(await page.locator(".cp-day").last().getAttribute("aria-pressed"), "true", `Sunday preselected in ${timezoneId}`);
    await waitFor(async () => (await rows.count()) === 1 && (await rows.first().innerText()).includes("sunday late zurich"), { message: `previous week rows in ${timezoneId}` });
    // The full history and the source filter still show both, unchanged.
    await openActivityFilters(page);
    await page.getByLabel("Period").selectOption("all");
    await waitFor(async () => (await rows.count()) === 2, { message: `full history in ${timezoneId}` });
  }
});

test("capture dialog offers all camera exercises, the nose counter and every activity type", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-cp-capture@example.test" });
  const context = await trackedContext({ user, ...PHONE });
  const page = await context.newPage();
  await page.goto("/activities");
  await page.getByRole("button", { name: "Log activity" }).first().click();
  await page.getByRole("heading", { name: "Log an activity" }).waitFor();
  for (const exercise of ["Push-ups", "Squats", "Sit-ups", "Plank"]) await page.getByRole("button", { name: `${exercise} with camera` }).waitFor();
  await page.getByRole("button", { name: "Push-ups · Nose counter (no camera)" }).waitFor();
  // Phase 9.5d: the tiles are the only type choice (a radio group); no duplicate «Activity type» select.
  const tiles = page.getByRole("group", { name: "Endurance & strength" }).getByRole("radio");
  assert.equal(await tiles.count(), 9, "one tile per selectable activity type");
  const icons = await page.locator(".cp-capture-types [data-activity-icon]").evaluateAll((items) => items.map((item) => item.getAttribute("data-activity-icon")));
  assert.equal(new Set(icons).size, 9, `each type has its own icon: ${icons}`);
  assert.equal(await page.locator(".cp-capture select", { has: page.locator("option[value=Running]") }).count(), 0, "no duplicate type select");
  await tiles.nth(1).click();
  assert.equal(await tiles.nth(1).isChecked(), true);
  assert.equal(await tiles.nth(0).isChecked(), false, "one type at a time");
  assert.ok(await overflow(page) <= 1);
});

test("avatar editor tabs keep every field and save through the authenticated cloud path", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-cp-figure-tabs@example.test", username: "Figure Hero" });
  const context = await trackedContext({ user, ...PHONE });
  const page = await context.newPage();
  await page.goto("/avatar");
  for (const label of ["Avatar name", "Height for step estimates (cm, optional)", "Weight (kg, optional)", "Date of birth (optional)"]) await page.getByLabel(label).first().waitFor();
  await page.getByRole("tab", { name: "Appearance" }).click();
  assert.equal(await page.getByLabel("Avatar name").isVisible(), false, "other tabs are hidden, not removed");
  // The figure choice works; colours stay stored but are shown read-only as a concept.
  const male = page.getByRole("button", { name: "Male figure", exact: true });
  const female = page.getByRole("button", { name: "Female figure", exact: true });
  assert.equal(await male.getAttribute("aria-pressed"), "true", "profiles without a choice show the default figure");
  await female.click();
  assert.equal(await female.getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator('form button[aria-pressed]').count(), 2, "only the working figure choice is a control");
  assert.ok(await page.locator(".cp-swatch-row .swatch").count() >= 6, "saved hair, skin and outfit colours are still shown");
  assert.ok(await page.locator(".cp-concept-group .cp-concept-badge").count() === 1, "colours are marked as a concept");
  await page.getByRole("tab", { name: "Extras" }).click();
  await page.getByRole("tab", { name: "Profile" }).click();
  await page.getByLabel("Avatar name").fill("Tab Hero");
  await page.getByRole("button", { name: "Save changes" }).click();
  await waitFor(() => callsTo(app.double, "/rest/v1/profiles").some((call) => call.method === "PATCH" && call.userId === user.id), { message: "cloud profile update" });
  const saved = app.double.db.profiles.find((profile) => profile.id === user.id);
  assert.equal(saved.avatar_configuration.character, "female", "the figure is saved with the avatar");
  assert.ok(saved.avatar_configuration.hair && saved.avatar_configuration.skin && saved.avatar_configuration.outfit, "stored colours are kept");
  assert.equal(await page.evaluate(() => localStorage.getItem("mylvl-v1")), null, "profile is not copied to anonymous browser storage");
  await page.goto("/");
  assert.match(await page.locator(".cp-home-avatar .cp-character-female").getAttribute("src"), /avatar-female/, "Home shows the chosen figure");
  assert.equal(await page.locator(".cp-home-avatar .cp-character-coach").count(), 1, "Coach Peki stands next to the avatar");
});

test("the figure choice is saved in the cloud profile without touching the other avatar values", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-cp-figure@example.test", username: "Figure Hero" });
  const context = await trackedContext({ user, ...PHONE });
  const page = await context.newPage();
  await page.goto("/avatar");
  await page.getByRole("heading", { name: "Figure Hero" }).waitFor();
  await page.getByRole("tab", { name: "Appearance" }).click();
  await page.getByRole("button", { name: "Female figure", exact: true }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await waitFor(() => app.double.db.profiles.find((row) => row.id === user.id)?.avatar_configuration?.character === "female", { message: "cloud save" });
  const config = app.double.db.profiles.find((row) => row.id === user.id).avatar_configuration;
  assert.deepEqual({ hair: config.hair, skin: config.skin, outfit: config.outfit, heightCm: config.heightCm }, { hair: "#b7f56a", skin: "#d89b73", outfit: "#a893ff", heightCm: 178 });
  const fresh = await (await trackedContext({ user, ...PHONE })).newPage();
  await fresh.goto("/");
  await fresh.getByRole("heading", { level: 1, name: "Figure Hero" }).waitFor();
  await waitFor(async () => (await fresh.locator(".cp-home-avatar .cp-character-female").count()) === 1, { message: "female figure after reload" });
});

test("CP: overview from the saved plan, area tabs, adaptive coach mounted once", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-cp-coach@example.test" });
  app.double.setCoachState(user, seededState());
  app.double.config.pekiServerEnabled = true;
  const context = await trackedContext({ user, ...PHONE });
  const page = await context.newPage();
  await page.goto("/peki");
  await page.getByText(/^Week \d+ of \d+ · \w+/).first().waitFor();
  await page.getByRole("heading", { level: 1, name: "E2E 10K" }).waitFor();
  await page.getByTestId("cp-race-card").waitFor();
  await page.getByTestId("cp-next-session").waitFor();
  await page.getByTestId("cp-coach-message").waitFor();
  await page.getByTestId("cp-day-detail").waitFor(); // Phase 9.5e: the selected day under the week dots
  assert.equal(await page.getByTestId("peki-adaptive-preview").count(), 1, "one adaptive coach");
  await waitFor(() => callsTo(app.double, "/functions/v1/peki-adaptive").length > 0, { message: "status/evaluate" });
  await page.waitForTimeout(300);
  const adaptiveCalls = callsTo(app.double, "/functions/v1/peki-adaptive").length;
  await page.getByRole("tab", { name: "Analysis", exact: true }).click();
  assert.match(page.url(), /view=analysis/);
  await page.getByTestId("peki-analysis-view").waitFor();
  assert.equal(await page.getByTestId("peki-overview").isVisible(), false);
  assert.equal(await page.getByTestId("peki-adaptive-preview").count(), 1, "the adaptive coach stays mounted (no extra triggers)");
  await page.getByRole("tab", { name: "Overview", exact: true }).click();
  await page.getByTestId("peki-overview").waitFor();
  await page.waitForTimeout(300);
  assert.equal(callsTo(app.double, "/functions/v1/peki-adaptive").length, adaptiveCalls, "switching tabs sends no adaptive request");
  assert.equal(callsTo(app.double, "/rest/v1/rpc/peki_save_coach_state").length, 0, "opening CP saves nothing");
  assert.ok(await overflow(page) <= 1);
});

test("menu and navigation are translated in Swiss German", { skip: skipReason }, async () => {
  const context = await trackedContext({ locale: "de-CH", ...PHONE });
  const page = await context.newPage();
  await page.goto("/menu");
  await page.getByRole("heading", { name: "Menü" }).waitFor();
  for (const label of ["Fortschritt & Saisons", "Profil & Avatar", "Konto, Daten & Datenschutz", "Alle Einstellungen"]) await page.getByRole("link", { name: label }).waitFor();
  const nav = page.locator("nav.mobile-nav");
  assert.deepEqual((await nav.locator(".cp-nav-label").allInnerTexts()).map((text) => text.trim()), ["Start", "Aktivität", "CP", "Feed", "Ranking"]);
  assert.equal(await page.locator("header.topbar").getByRole("link", { name: "Menü", exact: true }).getAttribute("aria-current"), "page");
  await page.goto("/activities");
  await page.getByText(/^KW \d+/).first().waitFor();
});
