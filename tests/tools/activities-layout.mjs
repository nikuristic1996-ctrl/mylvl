// Phase 9.4b: layout measurement and screenshots of the activities page and the activity detail dialog with
// the e2e Supabase double and synthetic data only (no production data in the images).
// Usage: build the e2e app (`npm run test:e2e`, or any build served via MYLVL_E2E_DIST), then:
//   node --experimental-strip-types --no-warnings tests/tools/activities-layout.mjs <outDir> [label]
// Writes <label>-<width>-<locale>.png (full page), detail and filter screenshots at 390 px and
// <label>-metrics.json: horizontal overflow, widths of the week navigation, week totals, day strip, capture
// buttons and filter fields, and the page height, per width and language.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { localDay, startApp } from "../e2e/support/harness.mjs";

const out = process.argv[2] ?? "activities-layout";
const label = process.argv[3] ?? "activities";
mkdirSync(out, { recursive: true });
const app = await startApp();
const user = app.double.addUser({ email: "activities-layout@example.test", username: "Mia Muster" });
const rows = [
  ["a1", "pushups", 0, "06:40", { distance_km: null, repetitions: 40, duration: 4, duration_minutes: 4, source: "camera", xp: 200 }],
  ["a2", "running", 0, "17:30", { distance_km: 6.2, duration: 34, duration_minutes: 34, source: "screenshot", validation_status: "user_confirmed", xp: 620, calories: 410 }],
  ["a3", "cycling", -2, "12:00", { distance_km: 24, duration: 55, duration_minutes: 55, source: "manual", xp: 0 }],
  ["a4", "running", -4, "07:00", { distance_km: 8.4, duration: 45, duration_minutes: 45, source: "screenshot", validation_status: "user_confirmed", xp: 840 }],
  ["a5", "plank", -9, "07:00", { distance_km: null, hold_seconds: 95, duration: 2, duration_minutes: 2, source: "camera", xp: 60 }],
];
for (const [id, , day, time, extra] of rows) if (extra.xp) app.double.db.experience_transactions.push({ id: `tx-${id}`, user_id: user.id, activity_id: id, exp_amount: extra.xp,
  transaction_type: "activity_award", created_at: `${localDay(day)}T${time}:30.000Z`, metadata: {} });
for (const [id, type, day, time, extra] of rows) app.double.db.activities.push({ user_id: user.id, id, activity_type: type, activity_date: `${localDay(day)}T${time}:00.000Z`,
  duration: 30, duration_minutes: 30, distance_km: 5, source: "manual", source_key: id, validation_status: "user_confirmed", metadata: {}, ...extra });
const garmin = (id, day, time, extra) => app.double.db.garmin_activity_imports.push({ user_id: user.id, provider_activity_id: id, activity_type: "running",
  started_at: `${localDay(day)}T${time}:00.000Z`, duration_seconds: 2040, elapsed_duration_seconds: 2160, moving_duration_seconds: 2010, distance_meters: 6200,
  average_heart_rate_bpm: 148, maximum_heart_rate_bpm: 171, calories_kcal: 410, elevation_gain_meters: 42, average_cadence_steps_per_minute: 168, data_quality: "complete",
  possible_duplicate_activity_id: null, possible_duplicate_activity_ids: [], possible_duplicate_count: 0, linked_activity_id: null,
  exp_award_status: "history_only", exp_award_reason: null, ...extra });
garmin("g-linked", 0, "17:30", { linked_activity_id: "a2", exp_award_status: "duplicate_suppressed", exp_award_reason: "existing_activity_match", possible_duplicate_count: 1 });
garmin("g-history", -1, "18:10", { distance_meters: 10000, duration_seconds: 3000, elapsed_duration_seconds: 3120, moving_duration_seconds: 2990 });
const progress = app.double.db.user_progress.find((row) => row.user_id === user.id);
if (progress) Object.assign(progress, { total_exp: 1720 }); else app.double.db.user_progress.push({ user_id: user.id, total_exp: 1720 });

const widths = [320, 375, 390, 430, 1440];
const metrics = {};
const open = async (page) => {
  await page.goto("/activities");
  await page.locator("[data-testid='activity-week']").waitFor();
  await page.locator(".activity-row").first().waitFor();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
};
for (const locale of ["de-CH", "en"]) {
  for (const width of widths) {
    const mobile = width < 761;
    const context = await app.newContext({ user, locale, viewport: { width, height: mobile ? 844 : 900 }, ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
    const page = await context.newPage();
    await open(page);
    metrics[`${locale}-${width}`] = await page.evaluate(() => {
      const box = (selector) => { const el = document.querySelector(selector); if (!el) return null; const r = el.getBoundingClientRect(); return { left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height) }; };
      const all = (selector) => [...document.querySelectorAll(selector)].map((el) => Math.round(el.getBoundingClientRect().width));
      return {
        viewport: innerWidth,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        content: box(".content-wrap"),
        weekCard: box("[data-testid='activity-week']"),
        weekNav: box(".cp-activity-week .cp-week-nav"),
        weekFigures: box(".cp-activity-week .cp-week-figures"),
        dayStrip: box(".cp-day-strip"),
        dayButton: box(".cp-day"),
        captureButtons: all(".cp-capture-actions > *"),
        filterFields: all(".cp-activity-filters .cp-filter-field"),
        rows: document.querySelectorAll(".activity-row").length,
        pageHeight: document.documentElement.scrollHeight,
      };
    });
    await page.screenshot({ path: join(out, `${label}-${width}-${locale}.png`), fullPage: true });
    if (width === 390 || width === 1440) {
      await page.locator(".activity-row", { hasText: /6[.,]2/ }).locator(".activity-detail-button").click();
      await page.getByRole("dialog").waitFor();
      await page.waitForTimeout(250);
      await page.screenshot({ path: join(out, `${label}-detail-linked-${width}-${locale}.png`) });
      await page.keyboard.press("Escape");
      if (width === 390) {
        const days = page.locator(".cp-day.has-activity");
        for (let index = 0; index < await days.count(); index += 1) {
          await days.nth(index).click();
          if (await page.locator(".activity-row .activity-xp.is-none").count()) break;
        }
        const garminRow = page.locator(".activity-row").filter({ has: page.locator(".activity-xp.is-none") }).first();
        if (await garminRow.count()) {
          await garminRow.locator(".activity-detail-button").click();
          await page.getByRole("dialog").waitFor();
          await page.waitForTimeout(250);
          await page.screenshot({ path: join(out, `${label}-detail-garmin-${width}-${locale}.png`) });
          await page.keyboard.press("Escape");
        }
        await page.locator(".cp-type-filter-button").click();
        await page.locator(".cp-type-filter-option").nth(1).click();
        await page.locator(".cp-type-filter-option").nth(2).click();
        await page.waitForTimeout(200);
        await page.screenshot({ path: join(out, `${label}-filter-${width}-${locale}.png`) });
      }
    }
    await context.close();
  }
}
writeFileSync(join(out, `${label}-metrics.json`), JSON.stringify(metrics, null, 2));
await app.close();
console.log(`activities layout: ${Object.keys(metrics).length} measurements → ${out}`);
