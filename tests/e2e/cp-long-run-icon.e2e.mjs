// Simulated browser test (Supabase test double, no network): the long-run marker of Coach Peki is a minimal running
// figure (SVG, Lucide style) in the long-run colour; every other session type keeps its dot. Purely visual. Overview
// day details and training plan; the app has one (dark) theme, so a light colour-scheme preference must not change it.
// Optional screenshots: MYLVL_E2E_SHOTS=<directory>. Synthetic data only.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { generatePekiPlan, normalizePlanCalendar, selectCalendarWeek } from "../../shared/domain/peki/pekiEngine.ts";
import { localDay, skipReason, startApp } from "./support/harness.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });
const openContexts = [];
afterEach(async () => { await Promise.all(openContexts.splice(0).map((context) => context.close())); });
const SHOTS = process.env.MYLVL_E2E_SHOTS;

function state() {
  const plan = generatePekiPlan({ eventName: "E2E long-run icon", eventDate: localDay(100), distanceKm: 42.195, goalTimeMinutes: 225, currentWeeklyKm: 38, recentLongestKm: 21,
    experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-1) });
  return { schemaVersion: 1, plan, history: [] };
}

for (const colorScheme of ["dark", "light"]) {
  test(`long run shows the running figure in orange, other types keep the dot (${colorScheme} preference)`, { skip: skipReason }, async () => {
    const s = state();
    const week = selectCalendarWeek(normalizePlanCalendar(s.plan.weeks), localDay());
    const workouts = week.workouts ?? s.plan.weeks.find((w) => w.number === week.number).workouts;
    const longs = workouts.filter((w) => w.kind === "long");
    assert.ok(longs.length >= 1, "the current week has a long run");
    const user = app.double.addUser({ email: `e2e-long-icon-${colorScheme}@example.test` });
    app.double.setCoachState(user, s);
    const context = await app.newContext({ user, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme, deviceScaleFactor: 2 });
    openContexts.push(context);
    const page = await context.newPage();
    // Training plan: one icon per long run, a dot for every other session of the week.
    await page.goto("/peki?view=plan");
    const plan = page.locator("#peki-week-view");
    await plan.waitFor();
    const icons = plan.getByTestId("peki-long-run-icon");
    assert.equal(await icons.count(), longs.length);
    assert.equal(await plan.locator(".peki-kind-dot").count(), workouts.length - longs.length, "other types unchanged");
    assert.equal(await plan.locator(".peki-kind-dot.kind-long").count(), 0);
    const style = await icons.first().evaluate((el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return { color: cs.color, w: r.width, h: r.height, hidden: el.getAttribute("aria-hidden") }; });
    assert.deepEqual(style, { color: "rgb(255, 154, 60)", w: 16, h: 16, hidden: "true" });
    const row = plan.locator(".peki-day-workout", { has: page.getByTestId("peki-long-run-icon") }).first();
    assert.match(await row.innerText(), /long/i, "the icon sits on the long-run row");
    await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
    if (SHOTS) await row.screenshot({ path: `${SHOTS}/long-run-icon-plan-${colorScheme}.png` });
    if (SHOTS && colorScheme === "dark") await page.screenshot({ path: `${SHOTS}/long-run-icon-week-${colorScheme}.png` });
    // Overview: the day details of the long-run day show the same icon.
    await page.goto("/peki");
    const dayKey = longs[0].date;
    const dots = page.locator(".cp-week-dots li");
    await dots.first().waitFor();
    assert.equal(await dots.count(), 7);
    await dots.nth((new Date(dayKey + "T00:00:00Z").getUTCDay() + 6) % 7).getByRole("button").click();
    const detail = page.getByTestId("cp-day-detail");
    const detailIcon = detail.getByTestId("peki-long-run-icon");
    await detailIcon.waitFor();
    assert.equal(await detailIcon.evaluate((el) => getComputedStyle(el).color), "rgb(255, 154, 60)");
    await detail.evaluate((el) => el.scrollIntoView({ block: "center" }));
    if (SHOTS) await detail.screenshot({ path: `${SHOTS}/long-run-icon-overview-${colorScheme}.png` });
  });
}
