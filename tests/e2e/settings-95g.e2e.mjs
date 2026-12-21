// Phase 9.5g: settings, Garmin card, progress page and FAQ polish in the CP design (Supabase test double,
// synthetic data only; nothing calls Garmin or books real EXP).
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { callsTo, localDay, skipReason, startApp, waitFor } from "./support/harness.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });
const openContexts = [];
afterEach(async () => {
  await Promise.all(openContexts.splice(0).map((context) => context.close()));
  if (app) Object.assign(app.double.config, { garminConfigured: false, garminStatus: "ok", garminStatusExtra: null, garminPreviewActivities: undefined });
});

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const actionsOf = (user, since = 0) => callsTo(app.double, "/functions/v1/garmin-personal").slice(since).map((call) => call.body?.action);
const CONNECTED = { lastSuccessfulSyncAt: localDay(-1) + "T06:40:00.000Z", importedActivityCount: 3, keyExpiresAt: localDay(200) + "T00:00:00.000Z" };

async function openPage(email, path, { locale = "en", width = 390, garmin = null, statusMode = "ok", user: given } = {}) {
  Object.assign(app.double.config, { garminConfigured: garmin !== null, garminStatusExtra: garmin, garminStatus: statusMode });
  const user = given ?? app.double.addUser({ email });
  const context = await app.newContext({ user, locale, viewport: { width, height: 900 } });
  openContexts.push(context);
  const page = await context.newPage();
  const before = callsTo(app.double, "/functions/v1/garmin-personal").length;
  await page.goto(path);
  return { user, page, before, card: page.locator("section.garmin-card") };
}

test("Garmin card (connected): compact facts, one status request, details closed and keyboard-operable", { skip: skipReason }, async () => {
  const { page, card, before, user } = await openPage("e2e-95g-connected@example.test", "/settings", { garmin: CONNECTED });
  await card.getByTestId("garmin-connection").getByText("Connected", { exact: true }).waitFor();
  await card.getByText("Last successful sync").waitFor();
  assert.match(await card.getByTestId("garmin-auto-exp").innerText(), /Off/);
  await card.getByRole("button", { name: "Sync Garmin now" }).waitFor();
  await card.getByRole("button", { name: "Preview eligible activities" }).waitFor();
  // Opening the page asks only for the status: no sync, preview, award or other Garmin action.
  await page.waitForTimeout(600);
  assert.deepEqual([...new Set(actionsOf(user, before))], ["status"], "only status requests on open");
  assert.equal(app.double.garminWrites.filter((write) => write.userId === user.id).length, 0, "nothing written");
  // Technical details are collapsed: the secret name and error-code row are not visible.
  const details = card.locator("details.garmin-advanced");
  assert.equal(await details.evaluate((node) => node.open), false);
  assert.equal(await card.getByText("Technical error code").isVisible(), false);
  assert.equal(await card.getByText(/GARMIN_[A-Z_]+/).first().isVisible().catch(() => false), false, "no secret name in the normal flow");
  // Keyboard: focus the summary and toggle with Enter.
  await details.locator("summary").focus();
  await page.keyboard.press("Enter");
  await waitFor(() => details.evaluate((node) => node.open), { message: "details opened by keyboard" });
  await card.getByText("Imported summaries", { exact: true }).waitFor();
  await page.keyboard.press("Enter");
  await waitFor(async () => !(await details.evaluate((node) => node.open)), { message: "details closed by keyboard" });
  assert.equal(await overflow(page), 0);
  // Sync running: the button shows the busy label, is disabled and exactly one sync request is sent.
  app.double.config.delays = { "/functions/v1/garmin-personal:sync": 1500 };
  try {
    await card.getByRole("button", { name: "Sync Garmin now" }).click();
    const busy = card.getByRole("button", { name: "Syncing Garmin…" });
    await busy.waitFor();
    assert.equal(await busy.isDisabled(), true, "no second sync while one runs");
    await card.getByRole("button", { name: "Sync Garmin now" }).waitFor({ timeout: 8000 });
    assert.equal(app.double.garminWrites.filter((write) => write.userId === user.id && write.action === "sync").length, 1, "exactly one sync request");
  } finally { app.double.config.delays = {}; }
});

test("Garmin card states: not connected, sync error (readable, code only in details), status unavailable, automatic EXP", { skip: skipReason }, async () => {
  let view = await openPage("e2e-95g-off@example.test", "/settings", { garmin: null });
  await view.card.getByTestId("garmin-connection").getByText("Setup required", { exact: true }).waitFor();

  view = await openPage("e2e-95g-error@example.test", "/settings", { garmin: { ...CONNECTED, lastErrorCode: "garmin_rate_limited" } });
  await view.card.getByText(/^Last sync failed: /).waitFor();
  assert.equal(await view.card.getByText("garmin_rate_limited").isVisible(), false, "the internal code is not prominent");
  await view.card.locator("details.garmin-advanced summary").click();
  await view.card.getByText("garmin_rate_limited").waitFor();

  view = await openPage("e2e-95g-unavailable@example.test", "/settings", { garmin: CONNECTED, statusMode: "error" });
  await view.card.getByTestId("garmin-connection").getByText("Status unavailable", { exact: true }).waitFor();

  view = await openPage("e2e-95g-auto@example.test", "/settings", { garmin: { ...CONNECTED, automaticExpAwardsEnabled: true, automaticExpAwardsActivatedAt: localDay(-10) + "T08:00:00.000Z" } });
  await waitFor(async () => /Active since/.test(await view.card.getByTestId("garmin-auto-exp").innerText()), { message: "automatic EXP active" });
});

test("Garmin history: preview books nothing; confirming one selected activity sends exactly one award call", { skip: skipReason }, async () => {
  app.double.config.garminPreviewActivities = [
    { providerActivityId: "g95-run-1", selectable: true, date: localDay(-12), type: "running", distanceKm: 8.2, durationMinutes: 46, estimatedXp: 820, reason: "eligible" },
    { providerActivityId: "g95-run-2", selectable: true, date: localDay(-19), type: "running", distanceKm: 6.1, durationMinutes: 35, estimatedXp: 610, reason: "eligible" },
  ];
  const { page, card, user } = await openPage("e2e-95g-history@example.test", "/settings", { garmin: CONNECTED });
  await card.getByRole("button", { name: "Preview eligible activities" }).click();
  const box = card.getByTestId("garmin-history-awards");
  await box.waitFor();
  const awards = () => app.double.garminWrites.filter((write) => write.userId === user.id && write.action === "award_pending");
  assert.equal(awards().length, 0, "the preview books nothing");
  await box.getByRole("checkbox", { name: /8\.2 km/ }).check();
  await card.getByRole("button", { name: "Book selected activities" }).click();
  await card.getByRole("button", { name: "Confirm booking" }).click();
  await waitFor(() => awards().length === 1, { message: "one award call" });
  await page.waitForTimeout(500);
  assert.equal(awards().length, 1, "exactly one award call");
  assert.deepEqual(awards()[0].body.providerActivityIds, ["g95-run-1"]);
});

test("settings: grouped sections, anchors, German labels, sign-out kept and no overflow at 320/375/430/1440", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-95g-widths@example.test" });
  for (const width of [320, 375, 430, 1440]) {
    const { page, card } = await openPage(null, "/settings", { locale: "de-CH", width, garmin: CONNECTED, user });
    await card.getByTestId("garmin-connection").getByText("Verbunden", { exact: true }).waitFor();
    for (const id of ["account", "language", "install", "experience", "garmin"]) assert.equal(await page.locator("#" + id).count(), 1, `#${id}`);
    await page.getByRole("button", { name: "Abmelden" }).waitFor();
    await card.getByRole("button", { name: "Garmin jetzt synchronisieren" }).waitFor();
    assert.equal(await overflow(page), 0, `no horizontal overflow at ${width}`);
    // No old slogans or decorative eyebrows on the page.
    assert.equal(await page.locator(".content-wrap .cp-eyebrow").count(), 0, "no eyebrow slogan");
  }
});

test("progress: level and total EXP first, season separated, empty states without activities or season", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-95g-progress@example.test" });
  app.double.config.progressionStats[user.id] = { totalActivities: 2, runningDistanceKm: 6.2, measuredRunningSteps: 0, estimatedRunningSteps: 6900,
    xpByActivityType: { running: 1840 }, weeklyTrend: [{ period: localDay(0), activities: 2, xp: 1840 }], monthlyTrend: [{ period: localDay(0).slice(0, 7), activities: 2, xp: 1840 }] };
  const season = { id: "season-e2e-95g", season_key: "s95g", name: "Season 01 – Find Your Rhythm", starts_at: localDay(-20) + "T00:00:00.000Z", ends_at: localDay(64) + "T00:00:00.000Z" };
  const progress = { user_id: user.id, season_id: season.id, season_exp: 1840 };
  app.double.db.seasons.push(season); app.double.db.season_progress.push(progress);
  try {
    for (const [locale, total, seasonal] of [["en", "Total EXP", "Seasonal EXP"], ["de-CH", "EXP gesamt", "Saison-EXP"]]) {
      const { page } = await openPage(null, "/progress", { locale, user });
      const hero = page.locator(".progress-hero");
      await hero.getByText(total).waitFor();
      const order = await page.evaluate(() => [...document.querySelectorAll(".progress-page > section")].map((node) => node.className));
      assert.match(order[0], /progress-hero/, "level card first");
      await page.locator(".progress-season").getByText(seasonal, { exact: true }).waitFor();
      assert.equal(await page.getByText(/UTC|Supabase/).count(), 0, "no technical wording");
      assert.equal(await overflow(page), 0);
    }
  } finally {
    app.double.db.seasons.splice(app.double.db.seasons.indexOf(season), 1);
    app.double.db.season_progress.splice(app.double.db.season_progress.indexOf(progress), 1);
  }
  const { page } = await openPage(null, "/progress", { user, width: 320 });
  await page.getByText("No season is active. Your permanent EXP keep counting.").waitFor();
  assert.equal(await overflow(page), 0);
  const fresh = await openPage("e2e-95g-fresh@example.test", "/progress");
  await fresh.page.getByText("No activities yet. Confirm an activity import or log a real activity to start your statistics.").waitFor();
  await fresh.page.getByText("No EXP transactions yet. Eligible, confirmed activities will appear here.").waitFor();
});

test("progress: season rank bar shows rank, seasonal EXP, EXP to the next rank and the highest rank (9.5h)", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-95h-rank@example.test" });
  const season = { id: "season-e2e-95h", season_key: "s95h", name: "Season 01 – Find Your Rhythm", starts_at: localDay(-20) + "T00:00:00.000Z", ends_at: localDay(64) + "T00:00:00.000Z" };
  const progress = { user_id: user.id, season_id: season.id, season_exp: 1840 };
  app.double.db.seasons.push(season); app.double.db.season_progress.push(progress);
  try {
    let { page } = await openPage(null, "/progress", { user });
    const rank = page.getByTestId("season-rank-progress");
    await rank.getByText("Bronze rank").waitFor();
    await rank.getByText("3,160 EXP to Silver").or(rank.getByText("3'160 EXP to Silver")).waitFor();
    await rank.getByText(/1.840 \/ 5.000 seasonal EXP/).waitFor();
    // Same values as the shared rule: (1840 − 0) / (5000 − 0) = 36.8 % → 37.
    assert.equal(await rank.getByRole("progressbar").getAttribute("aria-valuenow"), "37");
    // The permanent level bar stays a separate, striped bar in the hero.
    assert.equal(await page.locator(".progress-hero .cp-progress span.is-striped").count(), 1);
    assert.equal(await rank.locator(".cp-progress span.is-striped").count(), 0);
    progress.season_exp = 23000;
    ({ page } = await openPage(null, "/progress", { user, locale: "de-CH" }));
    const top = page.getByTestId("season-rank-progress");
    await top.getByText("Höchster Saisonrang").waitFor();
    assert.equal(await top.getByRole("progressbar").getAttribute("aria-valuenow"), "100");
  } finally {
    app.double.db.seasons.splice(app.double.db.seasons.indexOf(season), 1);
    app.double.db.season_progress.splice(app.double.db.season_progress.indexOf(progress), 1);
  }
  // No active season: no rank bar.
  const { page } = await openPage(null, "/progress", { user });
  await page.getByText("No season is active. Your permanent EXP keep counting.").waitFor();
  assert.equal(await page.getByTestId("season-rank-progress").count(), 0);
});

test("FAQ: categories without articles do not show «0 articles»", { skip: skipReason }, async () => {
  const { page } = await openPage("e2e-95g-faq@example.test", "/faq");
  await page.getByTestId("kb-category-privacy").waitFor();
  assert.doesNotMatch(await page.locator(".kb-categories").innerText(), /\b0 articles/);
  assert.equal(await overflow(page), 0);
});
