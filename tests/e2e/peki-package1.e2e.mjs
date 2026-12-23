// Package 1 (informative Coach Peki assessments) in the browser. Synthetic data only, Supabase test double.
// 1. In the real app the panel stays hidden: even with the scientific mode active and a scientific plan, no SW/MED
//    approval is documented in code.
// 2. Layout check: the panel as it would look once approved (rendered with synthetic approvals, DE/EN) inside the app's
//    built CSS on a 360 px phone and on desktop: no horizontal overflow, uncertainty note visible.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, afterEach, before, test } from "node:test";
import { DIST, localDay, skipReason, startApp } from "./support/harness.mjs";
import { approvalsFor, planOf } from "../support/package1Fixtures.mjs";
import { loadPackage1Renderer } from "../support/package1Render.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });
const contexts = [];
afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close())); app?.double.scientific.setMode("off"); });

function syntheticRuns() {
  const rows = [];
  for (let day = 2; day <= 28; day += 2) {
    const long = day % 6 === 0;
    rows.push({ id: `e2e-p1-run-${day}`, activity_type: "running", activity_date: localDay(-day) + "T07:00:00.000Z", duration: long ? 80 : 45, duration_minutes: long ? 80 : 45,
      distance_km: long ? 13 : 7.5, source: "screenshot", source_key: `e2e-p1-run-${day}`, validation_status: "user_confirmed", metadata: {} });
  }
  return rows;
}

test("scientific mode active and a scientific plan: the Package 1 panel stays hidden without approvals", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-p1-hidden@example.test" });
  for (const row of syntheticRuns()) app.double.db.activities.push({ user_id: user.id, ...row });
  app.double.scientific.setMode("pilot");
  app.double.scientific.setGrant(user.id, true);
  app.double.scientific.optIn(user.id);
  const context = await app.newContext({ user });
  contexts.push(context);
  const page = await context.newPage();
  await page.goto("/peki");
  await page.getByLabel("Event name").fill("E2E P1");
  await page.getByLabel("Race date").fill(localDay(98));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Current running per week (km)").fill("30");
  await page.getByRole("button", { name: "Continue" }).click();
  const runDays = page.locator("fieldset", { hasText: "Available running days" }).locator('input[type="checkbox"]');
  for (const index of [1, 3, 5, 6]) await runDays.nth(index).check();
  await page.getByRole("button", { name: "Preview my plan" }).click();
  await page.getByRole("button", { name: "Confirm and save plan" }).click();
  await page.getByText("New plan saved. Your previous version remains in history.").waitFor();
  const stored = app.double.db.peki_coach_state.find((row) => row.user_id === user.id)?.state;
  assert.equal(stored.plan.engineVersion, "2.0.0", "scientific plan");
  await page.goto("/peki?view=plan");
  await page.getByTestId("peki-data-quality").first().waitFor();
  assert.equal(await page.getByTestId("peki-package1").count(), 0, "hidden: SW approvals and MED-19 missing");
  assert.equal(await page.getByText("Coach Peki assessment (preliminary)").count(), 0);
});

function appCss() {
  const dir = join(DIST, "assets");
  return readdirSync(dir).filter((f) => f.endsWith(".css")).map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
}

test("approved layout (synthetic): DE/EN on a 360 px phone and on desktop without horizontal overflow", { skip: skipReason }, async () => {
  const { render } = await loadPackage1Renderer();
  const css = appCss();
  const approvals = approvalsFor();
  const context = await app.newContext({});
  contexts.push(context);
  for (const [width, height] of [[360, 780], [1280, 900]]) {
    for (const locale of ["de-CH", "en"]) {
      for (const key of ["B-5K", "R-10K", "HM-2h", "M-4:20"]) {
        const page = await context.newPage();
        await page.setViewportSize({ width, height });
        const html = render(planOf(key), { locale, approvals });
        await page.setContent(`<!doctype html><html lang="${locale}"><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head>
          <body><main class="peki-page"><div class="cp-card">${html}</div></main></body></html>`);
        const panel = page.getByTestId("peki-package1");
        await panel.waitFor();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(overflow <= 0, `${key} ${locale} ${width}px: horizontal overflow ${overflow}px`);
        const box = await panel.boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= width + 0.5, `${key} ${locale} ${width}px: panel inside the viewport`);
        if (key === "M-4:20") {
          const note = page.getByTestId("p1-goal-uncertainty");
          assert.ok(await note.isVisible(), "uncertainty note visible");
          const size = await note.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
          assert.ok(size >= 12, `readable note (${size}px)`);
        }
        await page.close();
      }
    }
  }
});
