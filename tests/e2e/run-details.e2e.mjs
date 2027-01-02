// Order 83624: a friend without a watch connection. Apple Fitness and Strava screenshots are imported, confirmed and stored, the run
// shows heart rate, zones and splits, and typing them in works as well. Synthetic screens and runs, simulated backend, no real OCR
// (tests/ocr-real/runAppUi.mjs runs the same way with the real engine).
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { callsTo, fakeCdnModule, localDay, skipReason, startApp, waitFor } from "./support/harness.mjs";
import { TESSERACT_PATTERN, fakeTesseract, syntheticPng } from "./support/fakeOcr.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });
const contexts = [];
afterEach(async () => { await Promise.all(contexts.splice(0).map((c) => c.close())); if (app) app.double.config.missingTables = {}; });
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const SPLITS = [[331, 138], [328, 145], [325, 149], [324, 151], [322, 154]], ZONES = [72, 250, 500, 700, 108];
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const SCREENS = {
  "Apple Fitness": ["Outdoor Run", "Workout Details", "Workout Time  Distance", "0:27:10  5.00KM", "Avg. Pace  Avg. Heart Rate", `5'26"/KM  148BPM`, "Splits", "Time  Pace  Heart Rate",
    ...SPLITS.map(([s, hr], i) => `${i + 1} 0${clock(s)} ${clock(s).replace(":", "'")}"/KM ${hr}BPM`), ...ZONES.map((s, i) => `Zone ${i + 1} ${clock(s)}`)],
  Strava: ["Afternoon Run", "Distance  Avg Pace", "5.00 km  5:26 /km", "Moving Time  Elevation Gain", "27:10  45 m", "Avg Heart Rate", "148 bpm", "Splits", "Km Pace Elev HR",
    ...SPLITS.map(([s, hr], i) => `${i + 1} ${clock(s)} 4 ${hr}`), "Heart Rate Zones", ...ZONES.map((s, i) => `Zone ${i + 1} ${clock(s)}`)],
};
const details = (user) => app.double.db.activity_run_details.filter((r) => r.user_id === user.id);
const expOf = (user) => app.double.db.experience_transactions.filter((r) => r.user_id === user.id).length;
async function signIn(email, lines) {
  const user = app.double.addUser({ email }), context = await app.newContext({ user, ...PHONE });
  contexts.push(context);
  if (lines) await fakeCdnModule(context, TESSERACT_PATTERN, fakeTesseract({ lines }));
  return { user, page: await context.newPage() };
}
async function importRun(page, { effort } = {}) {
  await page.goto("/import"); await page.getByRole("heading", { name: "Screenshot import" }).waitFor();
  await page.locator('input[type="file"]').setInputFiles({ name: "synthetic-run.png", mimeType: "image/png", buffer: await syntheticPng(page) });
  await page.locator("button.analyze-button").click();
  await page.locator(".import-form").waitFor({ timeout: 30_000 });
  const fill = async (type, value) => { const box = page.locator(`.import-form input[type="${type}"]`).first(); if (await box.isDisabled()) await page.getByRole("button", { name: "Correct detected values" }).click(); await box.fill(value); };
  await fill("date", localDay(0)); await fill("time", "00:01");
  if (effort) await page.getByLabel("Effort (RPE)").selectOption(effort);
  const check = page.locator('input[name="review-confirmation"]'); if (await check.count()) await check.check();
  await page.locator("button.confirm-import").click();
}
for (const [name, lines] of Object.entries(SCREENS)) test(`${name}: import, confirm, store once, show in the run`, { skip: skipReason }, async () => {
  const { user, page } = await signIn(`e2e-details-${name.replace(" ", "-").toLowerCase()}@example.test`, lines);
  await importRun(page, { effort: "4" });
  await waitFor(() => details(user).length === 2);
  const shot = details(user).find((r) => r.origin === "screenshot").details, own = details(user).find((r) => r.origin === "entered").details;
  assert.equal(shot.averageHeartRateBpm, 148); assert.deepEqual(shot.zones.map((z) => z.seconds), ZONES); assert.deepEqual(shot.splits.map((s) => s.averageHeartRateBpm), SPLITS.map(([, hr]) => hr));
  assert.equal(own.rpe, 4);
  assert.ok(!JSON.stringify(callsTo(app.double, "/functions/v1/award-activity").filter((c) => c.userId === user.id).at(-1).body).includes("runDetails"), "the booking of EXP never sees them");
  const exp = expOf(user);
  // The same screenshot again: no second activity, no second booking, no second row.
  await importRun(page, { effort: "4" });
  await page.waitForTimeout(1500);
  assert.deepEqual([app.double.db.activities.filter((a) => a.user_id === user.id).length, expOf(user), details(user).length], [1, exp, 2]);
  await page.goto("/activities");
  await page.locator(".activity-detail-button").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("148 bpm").first().waitFor();
  await dialog.getByText("4/10").waitFor();
  assert.match(await dialog.innerText(), /Zone 4/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1, true);
});
test("before the migration the import works as before and says nothing about it", { skip: skipReason }, async () => {
  const { user, page } = await signIn("e2e-details-missing@example.test", SCREENS.Strava);
  app.double.config.missingTables = { activity_run_details: true };
  await importRun(page); await page.getByText("Activity imported").first().waitFor();
  assert.equal(app.double.db.activities.filter((a) => a.user_id === user.id).length, 1);
  assert.equal(details(user).length, 0); assert.equal(await page.getByText("could not be saved").count(), 0);
});
for (const missing of [false, true]) test(`own entry: a contradiction is explained, then ${missing ? "without the table the runner is told that the values are not stored" : "stored"}`, { skip: skipReason }, async () => {
  const { user, page } = await signIn(`e2e-details-manual-${missing}@example.test`);
  await page.goto("/activities"); await page.getByRole("button", { name: "Log activity", exact: true }).click();
  const dialog = page.locator("form.activity-modal");
  await dialog.locator("input[value=Running]").check({ force: true });
  await dialog.getByLabel(/Distance/).fill("5"); await dialog.getByLabel(/Duration/).fill("28");
  await dialog.getByLabel(/Average heart rate/).fill("170"); await dialog.getByLabel(/Maximum heart rate/).fill("150");
  await dialog.getByText("The average heart rate cannot be above the maximum.").waitFor();
  await dialog.getByLabel(/Average heart rate/).fill("141"); await dialog.getByLabel(/Effort/).selectOption("3");
  app.double.config.missingTables = missing ? { activity_run_details: true } : {};
  await dialog.locator("button[type=submit]").click();
  if (missing) { await page.getByText("Heart rate and effort could not be saved.").waitFor(); assert.deepEqual([details(user).length, app.double.db.activities.filter((a) => a.user_id === user.id).length], [0, 1]); return; }
  await waitFor(() => details(user).length === 1);
  assert.deepEqual([details(user)[0].origin, details(user)[0].details], ["entered", { v: 1, averageHeartRateBpm: 141, maximumHeartRateBpm: 150, rpe: 3 }]);
});
