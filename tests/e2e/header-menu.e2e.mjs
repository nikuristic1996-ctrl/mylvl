// Phase 9.5c: header, hamburger menu and bottom navigation (Supabase test double, synthetic data only).
// Header: CP brand, page title over today's date, menu on the right, no streak or bell placeholder, no overflow
// from 320 px. Menu: Garmin connection state and last successful sync from the cloud profile (no Garmin Edge
// Function call, no sync button), one icon per entry. Bottom navigation: five entries, CP centred, one active entry,
// «Start» / «Home».
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { callsTo, pinClock, skipReason, startApp, zurichNoonAnchor } from "./support/harness.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const NOW = zurichNoonAnchor();
const openContexts = [];
async function trackedContext(options) { const context = await pinClock(await app.newContext(options), NOW); openContexts.push(context); return context; }
afterEach(async () => { await Promise.all(openContexts.splice(0).map((context) => context.close())); });
const phone = (width) => ({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true });

test("header: brand, page title and date, only the menu action, no overflow from 320 px (DE/EN)", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-header@example.test" });
  for (const [locale, titles, date] of [
    ["de-CH", { "/": "Start", "/activities": "Aktivitäten", "/menu": "Menü" }, new Intl.DateTimeFormat("de-CH", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Zurich" }).format(NOW)],
    ["en", { "/": "Home", "/activities": "Activities", "/menu": "Menu" }, new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Zurich" }).format(NOW)],
  ]) {
    for (const width of [320, 375, 390, 430]) {
      const context = await trackedContext({ user, locale, timezoneId: "Europe/Zurich", ...phone(width) });
      const page = await context.newPage();
      for (const [path, title] of Object.entries(titles)) {
        await page.goto(path);
        await page.locator(".content-wrap h1").first().waitFor();
        const header = page.locator("header.topbar");
        assert.equal((await header.locator(".cp-header-title").innerText()).trim(), title, `${locale} ${width}px ${path}: title`);
        assert.equal((await header.locator(".cp-header-date").innerText()).trim(), date, `${locale} ${width}px: today's date`);
        assert.equal(await header.locator(".cp-header-brand .cp-logo").count(), 1, "CP logo");
        assert.equal(await header.locator("button, .cp-status-chip, .is-concept").count(), 0, "no streak or bell placeholder");
        assert.equal(await header.locator("a").count(), 2, "brand and menu are the only header links");
        const layout = await page.evaluate(() => {
          const header = document.querySelector("header.topbar").getBoundingClientRect();
          const menu = document.querySelector(".cp-menu-button").getBoundingClientRect();
          const title = document.querySelector(".cp-header-title");
          return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, menuRight: menu.right, menuInside: menu.top >= header.top && menu.bottom <= header.bottom,
            titleVisible: title.getBoundingClientRect().width > 20, viewport: document.documentElement.clientWidth };
        });
        assert.ok(layout.overflow <= 1, `${locale} ${width}px ${path}: no horizontal overflow`);
        assert.ok(layout.menuRight <= layout.viewport && layout.viewport - layout.menuRight <= 16 && layout.menuInside, `${locale} ${width}px: menu top right`);
        assert.ok(layout.titleVisible, `${locale} ${width}px: title has room`);
      }
      await context.close();
    }
  }
});

test("menu: Garmin state and last successful sync from the cloud profile, no sync button and no Garmin call", { skip: skipReason }, async () => {
  const cases = [
    { email: "e2e-menu-garmin-none@example.test", state: null, imports: 0, en: "Not connected", de: "Nicht verbunden", detail: false },
    { email: "e2e-menu-garmin-ok@example.test", state: { last_successful_sync_at: new Date(NOW - 3 * 3_600_000).toISOString(), last_error_code: null }, imports: 1,
      en: "Connected", de: "Verbunden", detail: true },
    { email: "e2e-menu-garmin-fail@example.test", state: { last_successful_sync_at: new Date(NOW - 26 * 3_600_000).toISOString(), last_error_code: "garmin_rate_limited" }, imports: 1,
      en: "Last sync failed", de: "Letzter Sync fehlgeschlagen", detail: true },
  ];
  for (const item of cases) {
    const user = app.double.addUser({ email: item.email });
    if (item.state) app.double.db.garmin_sync_state.push({ user_id: user.id, ...item.state });
    for (let i = 0; i < item.imports; i += 1) {
      app.double.db.garmin_activity_imports.push({ user_id: user.id, provider_activity_id: `${item.email}-${i}`, activity_type: "running", started_at: new Date(NOW - 5 * 3_600_000).toISOString(),
        duration_seconds: 1800, distance_meters: 5000, data_quality: "complete", exp_award_status: "not_evaluated" });
    }
    for (const locale of ["en", "de-CH"]) {
      const context = await trackedContext({ user, locale, timezoneId: "Europe/Zurich", ...phone(390) });
      const page = await context.newPage();
      const garminCalls = callsTo(app.double, "/functions/v1/garmin-personal").length;
      await page.goto("/menu");
      const row = page.getByTestId("menu-garmin-status");
      await row.getByText(locale === "en" ? item.en : item.de, { exact: true }).waitFor();
      const text = await row.innerText();
      if (item.detail) {
        const synced = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "de-CH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Zurich" }).format(new Date(item.state.last_successful_sync_at));
        assert.ok(text.includes(synced), `${locale} ${item.en}: last successful sync ${synced} in «${text}»`);
      }
      const link = page.locator('a.cp-list-row[href="/settings#garmin"]');
      assert.equal(await link.locator("button").count(), 0, "no sync button in the menu");
      assert.equal(await page.getByRole("button", { name: /sync/i }).count(), 0, "no sync action anywhere in the menu");
      assert.equal(callsTo(app.double, "/functions/v1/garmin-personal").length, garminCalls, "the menu never calls the Garmin Edge Function");
      await context.close();
    }
  }
});

test("menu: every entry has its own icon; bottom navigation keeps five entries with CP centred and «Start»/«Home»", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-menu-icons@example.test" });
  for (const [locale, start] of [["de-CH", "Start"], ["en", "Home"]]) {
    const context = await trackedContext({ user, locale, ...phone(390) });
    const page = await context.newPage();
    await page.goto("/menu");
    await page.locator(".cp-menu-list .cp-list-row").first().waitFor();
    const icons = await page.locator(".cp-menu-list .cp-list-row").evaluateAll((rows) => rows.map((row) => row.querySelector("svg")?.getAttribute("class") ?? ""));
    assert.equal(new Set(icons).size, icons.length, `${locale}: one distinct icon per menu entry (${icons.join(" | ")})`);
    const nav = page.locator("nav.mobile-nav");
    assert.deepEqual(await nav.locator("a").evaluateAll((links) => links.map((link) => link.getAttribute("href"))), ["/", "/activities", "/peki", "/feed", "/ranking"]);
    assert.equal((await nav.locator('a[href="/"] .cp-nav-label').innerText()).trim(), start);
    for (const path of ["/", "/activities", "/peki", "/feed", "/ranking"]) {
      await nav.locator(`a[href="${path}"]`).click();
      await page.waitForURL((url) => url.pathname === path);
      await nav.locator(`a[href="${path}"][aria-current="page"].active`).waitFor();
      assert.equal(await nav.locator("a.active").count(), 1, `${locale} ${path}: exactly one active entry`);
      const colors = await nav.locator("a").evaluateAll((links) => links.map((link) => getComputedStyle(link.querySelector(".cp-nav-label")).color));
      const active = ["/", "/activities", "/peki", "/feed", "/ranking"].indexOf(path);
      assert.ok(colors.every((color, index) => index === active || color !== colors[active]), `${locale} ${path}: the active label stands out`);
    }
    await context.close();
  }
});
