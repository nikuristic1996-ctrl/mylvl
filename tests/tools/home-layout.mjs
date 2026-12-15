// Phase 9.4a: layout measurement and screenshots of Home (and the horizontal-overflow check of the main pages)
// with the e2e Supabase double and synthetic data only.
// Usage: build the e2e app (`npm run test:e2e`, or any build served via MYLVL_E2E_DIST), then:
//   node --experimental-strip-types --no-warnings tests/tools/home-layout.mjs <outDir> [label]
// Writes <outDir>/<label>-<width>-<locale>.png (full page) and <outDir>/<label>-metrics.json with, per width:
// side gutters of the content, the width of the Home avatar section, avatar and Coach Peki heights, the order of
// the Home sections and whether any page overflows horizontally. The images contain no production data.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { localDay, startApp } from "../e2e/support/harness.mjs";

const out = process.argv[2] ?? "home-layout";
const label = process.argv[3] ?? "home";
mkdirSync(out, { recursive: true });
const app = await startApp();
const user = app.double.addUser({ email: "layout@example.test", username: "Mia Muster" });
const plan = generatePekiPlan({ eventName: "Stadtlauf 10K", eventDate: localDay(56), distanceKm: 10, currentWeeklyKm: 22, recentLongestKm: 10,
  experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-15) });
app.double.setCoachState(user, { schemaVersion: 1, plan, history: [] });
const rows = [
  ["l1", "pushups", 0, { distance_km: null, repetitions: 40, duration: 4, duration_minutes: 4, source: "camera", xp: 200 }],
  ["l2", "running", -1, { distance_km: 6.2, duration: 34, duration_minutes: 34, source: "screenshot", validation_status: "screenshot_confirmed", xp: 620 }],
  ["l3", "cycling", -2, { distance_km: 24, duration: 55, duration_minutes: 55, source: "manual", xp: 0 }],
  ["l4", "running", -4, { distance_km: 8.4, duration: 45, duration_minutes: 45, source: "screenshot", validation_status: "screenshot_confirmed", xp: 840 }],
];
for (const [id, , day, extra] of rows) if (extra.xp) app.double.db.experience_transactions.push({ id: `tx-${id}`, user_id: user.id, activity_id: id, exp_amount: extra.xp,
  transaction_type: "activity_award", created_at: localDay(day) + "T07:05:00.000Z", metadata: {} });
for (const [id, type, day, extra] of rows) app.double.db.activities.push({ user_id: user.id, id, activity_type: type, activity_date: localDay(day) + "T07:00:00.000Z",
  duration: 30, duration_minutes: 30, distance_km: 5, source: "manual", source_key: id, validation_status: "user_confirmed", metadata: {}, ...extra });
const progress = app.double.db.user_progress.find((row) => row.user_id === user.id);
if (progress) Object.assign(progress, { total_exp: 1660 }); else app.double.db.user_progress.push({ user_id: user.id, total_exp: 1660 });

const widths = [320, 375, 390, 430, 1440];
const pages = ["/", "/activities", "/peki", "/progress", "/faq", "/menu", "/avatar"];
const metrics = {};
for (const locale of ["de-CH", "en"]) {
  for (const width of widths) {
    const mobile = width < 761;
    const context = await app.newContext({ user, locale, viewport: { width, height: mobile ? 844 : 900 }, ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
    const page = await context.newPage();
    const overflow = {};
    for (const path of pages) {
      await page.goto(path);
      await page.locator(".content-wrap h1").first().waitFor();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(250);
      overflow[path] = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (width === 390 && locale === "de-CH" && path !== "/") await page.screenshot({ path: join(out, `${label}-page${path.replaceAll("/", "-")}-390.png`), fullPage: true });
    }
    await page.goto("/");
    await page.locator(".content-wrap h1").first().waitFor();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(400);
    const home = await page.evaluate(() => {
      const box = (selector) => { const el = document.querySelector(selector); if (!el) return null; const r = el.getBoundingClientRect(); return { left: Math.round(r.left), width: Math.round(r.width), top: Math.round(r.top + scrollY), height: Math.round(r.height) }; };
      const wrap = document.querySelector(".content-wrap");
      const style = wrap ? getComputedStyle(wrap) : null;
      const sections = [...document.querySelectorAll(".cp-home > *")].map((el) => el.getAttribute("data-home-section") ?? el.className.split(" ").find((name) => name.startsWith("cp-")) ?? el.tagName);
      const avatarSection = document.querySelector("[data-home-section='avatar']") ?? document.querySelector(".cp-hero");
      const avatarStyle = avatarSection ? getComputedStyle(avatarSection) : null;
      return {
        viewport: innerWidth,
        gutter: style ? { left: parseFloat(style.paddingLeft), right: parseFloat(style.paddingRight) } : null,
        content: box(".content-wrap"),
        avatarSection: box("[data-home-section='avatar']") ?? box(".cp-hero"),
        avatarSectionBorder: avatarStyle ? avatarStyle.borderTopWidth : null,
        avatarSectionBackground: avatarStyle ? avatarStyle.backgroundColor : null,
        avatar: box(".cp-hero-figure"),
        coach: box(".cp-hero-stage .cp-peki .cp-character"),
        exp: box(".cp-hero-total"),
        name: box("#home-avatar-name"),
        sections,
        logButtons: document.querySelectorAll(".cp-home .cp-cta.is-mint").length,
        pageHeight: document.documentElement.scrollHeight,
      };
    });
    metrics[`${locale}-${width}`] = { overflow, home };
    await page.screenshot({ path: join(out, `${label}-${width}-${locale}.png`), fullPage: true });
    await context.close();
  }
}
writeFileSync(join(out, `${label}-metrics.json`), JSON.stringify(metrics, null, 2));
await app.close();
console.log(`home layout: ${Object.keys(metrics).length} measurements → ${out}`);
