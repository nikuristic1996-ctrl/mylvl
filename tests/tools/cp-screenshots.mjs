// Phase 8.2/8.4a: screenshots of the CP – Coach Peki views with the e2e Supabase double and synthetic data only.
// Usage: build the e2e app once (`npm run test:e2e`), then:
//   node --experimental-strip-types --no-warnings tests/tools/cp-screenshots.mjs <outDir> [core|cp]
// "core" limits the run to Home (male and female figure), avatar editor, activities, activity detail and capture.
// "cp" (Phase 8.4b) shoots every CP area on mobile and desktop: with and without a plan, with missing and with
// available forecast data, and with automation off and on.
// "capture" (Phase 8.4c) shoots the new navigation, the camera screen (setup, tips, recording, self-report, results,
// diagnostics), the Nose Counter and the complete screenshot import (upload, progress, review, failure, done) with a
// synthetic pose sequence and a synthetic OCR result.
// "polish" (Phase 8.4d) shoots every CP area with a synthetic 20-week marathon plan (with and without enough data for
// forecasts, automation on and off), the camera and Home, and writes text length and page height per CP area to
// metrics.json for the before/after comparison.
// "plan95e" (Phase 9.5e) shoots the CP overview and training plan of the marathon runner at 320, 375, 390, 430 and
// 1440 px (DE) and 390 px (EN) and writes page height and text length per view to metrics.json.
// "cp95f" (Phase 9.5f) shoots the CP analysis, forecasts and adaptive view of the marathon runner with data at 320, 375,
// 390, 430 and 1440 px (DE) and 390 px (EN), the states without history, without forecast result and with an isolated
// 2.0.0 test plan, and the overview with the latest adjustment; page height and text length go to metrics.json.
// "cp95g" (Phase 9.5g) shoots settings (all widths, DE/EN), the Garmin card in its states (not connected, connected,
// sync error, status error, automatic EXP, history preview, sync running), progress with/without activities and season,
// and camera, import and FAQ; page height, Garmin card height and text length go to metrics.json.
// "knowledge" (Phase 8.5) shoots the knowledge library: start, category, search, an open answer and articles.
// "audit" (Phase 9.5b) shoots every existing view at the 390 px reference width in German and English and checks
// horizontal overflow and clipped buttons at 320, 375, 430 and 1440 px (audit-layout.json); exit code 1 on findings.
// The images contain no production data; do not commit real-account screenshots.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { generateScientificPlan } from "../../shared/domain/peki/scientific/planner.ts";
import { TEST_ONLY_CONTEXT } from "../../shared/domain/peki/scientific/config.ts";
import { localDay, startApp, waitFor, fakeCdnModule } from "../e2e/support/harness.mjs";
import { TESSERACT_PATTERN, fakeTesseract, syntheticPng } from "../e2e/support/fakeOcr.mjs";
import { VISION_PATTERN, fakeSquatFrameCount, fakeSquatVision } from "../e2e/support/fakePose.mjs";

const out = process.argv[2] ?? "cp-screenshots";
const mode = process.argv[3] ?? "all";
const coreOnly = mode === "core";
mkdirSync(out, { recursive: true });
const app = await startApp();
const user = app.double.addUser({ email: "screens@example.test", username: "Mia Muster" });
const plan = generatePekiPlan({ eventName: "Stadtlauf 10K", eventDate: localDay(56), distanceKm: 10, currentWeeklyKm: 22, recentLongestKm: 10,
  experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-15) });
app.double.setCoachState(user, { schemaVersion: 1, plan, history: [] });
const rows = [
  ["s1", "running", 0, { distance_km: 6.2, duration: 34, duration_minutes: 34, source: "screenshot", validation_status: "screenshot_confirmed", xp: 620 }],
  ["s2", "pushups", -1, { distance_km: null, repetitions: 40, duration: 4, duration_minutes: 4, source: "camera", xp: 200 }],
  ["s3", "cycling", -2, { distance_km: 24, duration: 55, duration_minutes: 55, source: "manual", xp: 0 }],
  ["s4", "running", -4, { distance_km: 8.4, duration: 45, duration_minutes: 45, source: "screenshot", validation_status: "screenshot_confirmed", xp: 840 }],
  ["s5", "squats", -6, { distance_km: null, repetitions: 60, duration: 5, duration_minutes: 5, source: "camera", xp: 180 }],
];
// A second synthetic account with the same activities and the female figure.
const female = app.double.addUser({ email: "screens-f@example.test", username: "Lea Beispiel" });
app.double.db.profiles.find((row) => row.id === female.id).avatar_configuration.character = "female";
app.double.setCoachState(female, { schemaVersion: 1, plan, history: [] });
for (const owner of [user, female]) seed(owner);
function seed(owner) {
const prefix = owner === user ? "" : "f-";
for (const [id, , day, extra] of rows) if (extra.xp) app.double.db.experience_transactions.push({ id: `tx-${prefix}${id}`, user_id: owner.id, activity_id: prefix + id, exp_amount: extra.xp,
  transaction_type: "activity_award", created_at: localDay(day) + "T07:05:00.000Z", metadata: {} });
for (const [id, type, day, extra] of rows) app.double.db.activities.push({ user_id: owner.id, id: prefix + id, activity_type: type, activity_date: localDay(day) + "T07:00:00.000Z",
  duration: 30, duration_minutes: 30, distance_km: 5, source: "manual", source_key: prefix + id, validation_status: "user_confirmed", metadata: {}, ...extra });
const progress = app.double.db.user_progress.find((row) => row.user_id === owner.id);
if (progress) Object.assign(progress, { total_exp: 1840 }); else app.double.db.user_progress.push({ user_id: owner.id, total_exp: 1840 });
}

const fakeVision = `export const FilesetResolver = { forVisionTasks: async () => ({}) };
export const PoseLandmarker = { createFromOptions: async () => ({ detectForVideo: () => ({ landmarks: [], worldLandmarks: [] }), close() {} }) };`;

async function shoot(name, path, { mobile = true, locale = "de-CH", action, full = true, as = user, vision = fakeVision, ocr, width = 390, suffix } = {}) {
  const context = await app.newContext({ user: as, locale, ...(mobile ? { viewport: { width, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } }) });
  await fakeCdnModule(context, /^https:\/\/cdn\.jsdelivr\.net\/npm\/@mediapipe\/tasks-vision@[^/]+\/vision_bundle\.mjs/, vision);
  if (ocr === "offline") await context.route(/^https:\/\/cdn\.jsdelivr\.net\/npm\/tesseract/, (route) => route.abort("internetdisconnected"));
  else await fakeCdnModule(context, TESSERACT_PATTERN, fakeTesseract(ocr ?? {}));
  await context.grantPermissions(["camera"], { origin: app.origin });
  const page = await context.newPage();
  await page.goto(path);
  await page.locator(".content-wrap h1").first().waitFor();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
  if (action) await action(page);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, `${name}-${suffix ?? (mobile ? "mobile" : "desktop")}.png`), fullPage: full });
  await context.close();
}
const openCapture = async (page) => { await page.getByRole("button", { name: /Aktivität erfassen|Log activity/ }).first().click(); await page.getByRole("heading", { name: /Aktivität erfassen|Log an activity/ }).last().waitFor(); };

// Phase 8.4b CP states (synthetic only): no plan; a plan with a dated 10 km result (numeric forecasts) and the
// personal automation setting on.
const noPlan = app.double.addUser({ email: "screens-new@example.test", username: "Noa Neu" });
seed(noPlan);
const withResult = app.double.addUser({ email: "screens-result@example.test", username: "Ben Beispiel" });
const resultPlan = generatePekiPlan({ eventName: "Halbmarathon Zürich", eventDate: localDay(84), distanceKm: 21.0975, goalTimeMinutes: 115, currentWeeklyKm: 28, recentLongestKm: 14,
  experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [{ distanceKm: 10, timeMinutes: 52, date: localDay(-30), kind: "race_best", source: "self_reported" }],
  automaticAdaptationEnabled: true, today: localDay(-22) });
app.double.setCoachState(withResult, { schemaVersion: 1, plan: resultPlan, history: [] });
seed(withResult);

// Phase 8.4d: two synthetic marathon runners, 6 weeks into a 20-week plan. "marathon" has too little data for numeric
// forecasts; "marathonData" has dated 10 km and half-marathon results and the personal automation setting on.
function marathonUser(email, name, extra) {
  const owner = app.double.addUser({ email, username: name });
  const start = localDay(-40);
  const marathon = generatePekiPlan({ eventName: "Zürich Marathon", eventDate: localDay(100), distanceKm: 42.195, goalTimeMinutes: 225, currentWeeklyKm: 38, recentLongestKm: 21,
    experience: "experienced", trainingDays: [1, 3, 5, 6], longRunDay: 6, footballDays: [], otherSportDays: [], performanceResults: [], today: start, ...extra });
  const today = localDay(0);
  let n = 0;
  for (const week of marathon.weeks) for (const workout of week.workouts) {
    if (workout.date >= today || workout.kind === "race") continue;
    n += 1;
    if (n % 9 === 4) { workout.status = "missed"; continue; }
    workout.status = "completed";
    workout.feedback = { rpe: 4 + (n % 4), recovery: n % 3 ? "normal" : "fresh", pain: "none", savedAt: workout.date + "T18:00:00.000Z" };
    const id = `${owner.id}-run-${n}`;
    const distance = workout.distanceKm || 8;
    app.double.db.activities.push({ user_id: owner.id, id, activity_type: "running", activity_date: workout.date + "T07:00:00.000Z", duration: Math.round(distance * 5.9), duration_minutes: Math.round(distance * 5.9),
      distance_km: distance, source: "screenshot", source_key: id, validation_status: "user_confirmed", metadata: {} });
  }
  // The generator does not copy the setting; the app stores it in the profile when the user switches it on.
  if (extra.automaticAdaptationEnabled) marathon.profile.automaticAdaptationEnabled = true;
  marathon.adjustments = [...marathon.adjustments, { id: "adj-easy", createdAt: localDay(-3) + "T19:00:00.000Z", reason: "keep_plan", change: "Gut erledigt. Auch wenn der Lauf schneller war, bleibt der lockere Zweck wichtig; PEKI ändert Trainingsbereiche nicht nach einer einzelnen Einheit." }];
  app.double.setCoachState(owner, { schemaVersion: 1, plan: marathon, history: [] });
  return owner;
}
const marathon = marathonUser("screens-marathon@example.test", "Mara Thon", {});
const marathonData = marathonUser("screens-marathon-data@example.test", "Dani Daten", { automaticAdaptationEnabled: true, performanceResults: [
  { distanceKm: 10, timeMinutes: 49, date: localDay(-45), kind: "race_best", source: "self_reported" },
  { distanceKm: 21.0975, timeMinutes: 108, date: localDay(-70), kind: "race_best", source: "self_reported" }] });
app.double.db.peki_adaptation_events.push({ id: "screens-event-1", user_id: marathonData.id, action: "reduce_effort", reason_key: "Reduce next hard session", applied_at: localDay(-2) + "T06:00:00.000Z",
  before_snapshot: { distanceKm: 10 }, after_snapshot: { distanceKm: 8 }, data_basis_keys: [], heuristic_keys: [], evidence_claim_ids: [], reverted_at: null });
// Phase 9.5f: a runner with a fresh plan and no recorded runs (empty analysis), and an isolated engine 2.0.0 plan that
// is generated locally in the test-only context (nothing is enabled on a server).
const freshRunner = app.double.addUser({ email: "screens-fresh@example.test", username: "Fio Frisch" });
app.double.setCoachState(freshRunner, { schemaVersion: 1, history: [], plan: generatePekiPlan({ eventName: "Stadtlauf 10 km", eventDate: localDay(70), distanceKm: 10, currentWeeklyKm: 15,
  recentLongestKm: 8, experience: "beginner", trainingDays: [2, 4, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-2) }) });
const scientificRunner = app.double.addUser({ email: "screens-scientific@example.test", username: "Sci Test" });
{
  const activities = [];
  for (let week = 0; week < 4; week += 1) {
    for (const offset of [1, 3, 5]) activities.push({ id: `screens-sci-${week}-${offset}`, type: "running", date: localDay(-(offset + week * 7)) + "T05:00:00.000Z", duration: 45, distance: 7.5, source: "screenshot", validationStatus: "user_confirmed" });
    activities.push({ id: `screens-sci-long-${week}`, type: "running", date: localDay(-(6 + week * 7)) + "T05:00:00.000Z", duration: 90, distance: 14.5, source: "screenshot", validationStatus: "user_confirmed" });
  }
  const result = generateScientificPlan({ profile: { eventName: "Test 2.0.0", eventDate: localDay(7 * 16), distanceKm: 21.0975, currentWeeklyKm: 0, recentLongestKm: 0, experience: "experienced",
    trainingDays: [1, 3, 5, 6], footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [],
    readiness: { reportedAt: new Date().toISOString(), recovery: "fresh", complaints: "none" } },
    activities, now: new Date().toISOString(), context: TEST_ONLY_CONTEXT, planId: "95f00000-0000-4000-8000-000000000001" });
  if (result.status === "planCandidate") app.double.setCoachState(scientificRunner, { schemaVersion: 1, plan: result.plan, history: [] });
  for (const activity of activities) app.double.db.activities.push({ user_id: scientificRunner.id, id: activity.id, activity_type: "running", activity_date: activity.date, duration: activity.duration,
    duration_minutes: activity.duration, distance_km: activity.distance, source: "screenshot", source_key: activity.id, validation_status: "user_confirmed", metadata: {} });
}
const metrics = [];
async function measure(page, name) {
  const value = await page.evaluate(() => {
    const panel = document.querySelector("#peki-view-panel");
    const text = (panel?.innerText ?? "").replace(/\s+/g, " ").trim();
    return { chars: text.length, words: text ? text.split(" ").length : 0, height: document.documentElement.scrollHeight, panel: Math.round(panel?.getBoundingClientRect().height ?? 0) };
  });
  metrics.push({ name, ...value });
}

// Camera and import helpers (capture, cp95g).
const de = (en, deText) => new RegExp(`${deText}|${en}`);
const openCamera = (exercise) => async (page) => {
  await openCapture(page);
  await page.getByRole("button", { name: de(`${exercise[0]} with camera`, `${exercise[1]} mit Kamera`) }).click();
  await page.locator(".cp-camera").waitFor();
  await page.waitForTimeout(300);
};
const enable = async (page) => {
  await page.getByRole("button", { name: /Kamera aktivieren|Enable camera/ }).click();
  await page.getByRole("button", { name: /Start · 3-Sekunden|Start · 3-second/ }).waitFor({ timeout: 20_000 });
  await page.waitForTimeout(600);
};
const record = async (page, reps = 5) => {
  await enable(page);
  await page.getByRole("button", { name: /Start · 3-Sekunden|Start · 3-second/ }).click();
  await page.getByRole("button", { name: /^Satz beenden$|^Finish set$/ }).waitFor({ timeout: 20_000 });
  await page.evaluate(() => { window.__posePlay = 0; });
  await waitFor(() => page.evaluate((count) => window.__posePlay >= count, fakeSquatFrameCount(reps)), { timeout: 40_000, message: "synthetic squats" });
};
const finish = async (page) => { await page.getByRole("button", { name: /^Satz beenden$|^Finish set$/ }).click(); await page.locator(".cp-camera-estimate input").waitFor(); };
const report = async (page, value) => { await page.locator(".cp-camera-estimate input").fill(String(value)); await page.getByRole("button", { name: /Vergleichen|Compare and validate/ }).click(); await page.locator(".cp-camera-figures").waitFor(); };
const squats = ["Squats", "Kniebeugen"];
const vision = fakeSquatVision(5);
const png = async (page) => syntheticPng(page);
const pick = async (page) => { await page.locator('input[type="file"]').setInputFiles({ name: "synthetischer-lauf.png", mimeType: "image/png", buffer: await png(page) }); };

try {
  if (mode === "capture") {
    for (const mobile of [true, false]) {
      // Navigation
      await shoot("n1-nav-home", "/", { mobile, full: false });
      await shoot("n2-nav-menu", "/menu", { mobile, full: false });
      // Camera
      await shoot("c1-camera-setup", "/activities", { mobile, full: false, vision, action: async (page) => { await openCamera(squats)(page); await enable(page); } });
      await shoot("c2-camera-tips", "/activities", { mobile, full: false, vision, action: async (page) => { await openCamera(squats)(page); await page.getByRole("button", { name: /Aufnahmehinweise|Recording tips/ }).click(); } });
      await shoot("c3-camera-recording", "/activities", { mobile, full: false, vision, action: async (page) => { await openCamera(squats)(page); await record(page); } });
      await shoot("c4-camera-self-report", "/activities", { mobile, full: false, vision, action: async (page) => { await openCamera(squats)(page); await record(page); await finish(page); await page.locator(".cp-camera-estimate input").fill("5"); } });
      await shoot("c5-camera-result-validated", "/activities", { mobile, full: false, vision, action: async (page) => { await openCamera(squats)(page); await record(page); await finish(page); await report(page, 5); } });
      await shoot("c6-camera-result-not-validated", "/activities", { mobile, full: false, vision, action: async (page) => { await openCamera(squats)(page); await record(page); await finish(page); await report(page, 9); } });
      await shoot("c7-camera-diagnostic", "/activities", { mobile, full: false, vision, action: async (page) => {
        await openCamera(squats)(page);
        await page.getByRole("button", { name: /Aufnahmehinweise|Recording tips/ }).click();
        await page.locator(".cp-camera-help-more > summary").click();
        await page.locator(".camera-diagnostic-toggle input").check();
        await page.getByRole("button", { name: /Hinweise schliessen|Close tips/ }).click();
        await record(page);
        await page.getByRole("button", { name: /^Satz beenden$|^Finish set$/ }).click();
        await page.locator(".camera-diagnostic").waitFor();
      } });
      await shoot("c8-camera-error", "/activities", { mobile, full: false, vision, action: async (page) => {
        await openCamera(squats)(page);
        await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("denied", "NotAllowedError"); }; });
        await page.getByRole("button", { name: /Kamera aktivieren|Enable camera/ }).click();
        await page.locator(".cp-camera-error").waitFor();
      } });
      // Nose Counter
      const nose = async (page) => { await openCapture(page); await page.getByRole("button", { name: /Nose Counter|Nose counter/ }).click(); await page.locator(".cp-nose").waitFor(); };
      await shoot("d1-nose-ready", "/activities", { mobile, full: false, action: nose });
      await shoot("d2-nose-counting", "/activities", { mobile, full: false, action: async (page) => {
        await nose(page);
        await page.getByRole("button", { name: /Satz starten|Start set/ }).click();
        for (let i = 0; i < 3; i += 1) { await page.waitForFunction(() => !document.querySelector("button.nose-counter-push")?.disabled, null, { timeout: 5000 }); await page.locator("button.nose-counter-push").click(); }
        await page.waitForFunction(() => !document.querySelector("button.nose-counter-push")?.disabled, null, { timeout: 5000 });
      } });
      await shoot("d3-nose-review", "/activities", { mobile, full: false, action: async (page) => {
        await nose(page);
        await page.getByRole("button", { name: /Satz starten|Start set/ }).click();
        for (let i = 0; i < 3; i += 1) { await page.waitForFunction(() => !document.querySelector("button.nose-counter-push")?.disabled, null, { timeout: 5000 }); await page.locator("button.nose-counter-push").click(); }
        await page.getByRole("button", { name: /^Satz beenden$|^Finish set$/ }).click();
      } });
      // Screenshot import / OCR
      await shoot("o1-import-upload", "/import", { mobile });
      await shoot("o2-import-selected", "/import", { mobile, action: pick });
      await shoot("o3-import-progress", "/import", { mobile, ocr: { delayMs: 4000 }, action: async (page) => { await pick(page); await page.locator("button.analyze-button").click(); await page.getByRole("progressbar").waitFor(); await page.waitForTimeout(1500); } });
      await shoot("o4-import-review", "/import", { mobile, action: async (page) => { await pick(page); await page.locator("button.analyze-button").click(); await page.locator(".cp-import-preview").waitFor({ timeout: 30_000 }); } });
      await shoot("o5-import-failure", "/import", { mobile, ocr: "offline", action: async (page) => { await pick(page); await page.locator("button.analyze-button").click(); await page.locator(".cp-ocr-failure").waitFor({ timeout: 30_000 }); } });
      await shoot("o6-import-manual", "/import", { mobile, ocr: "offline", action: async (page) => { await pick(page); await page.locator("button.analyze-button").click(); await page.locator(".cp-ocr-failure button.secondary-button").click({ timeout: 30_000 }); } });
      await shoot("o7-import-done", "/import", { mobile, as: mobile ? user : female, action: async (page) => {
        await pick(page); await page.locator("button.analyze-button").click();
        await page.locator('input[name="review-confirmation"]').check({ timeout: 30_000 });
        await page.locator("button.confirm-import").click();
        await page.locator(".cp-import-done").waitFor();
        await page.waitForTimeout(500);
      } });
    }
    await shoot("n1-nav-home-en", "/", { locale: "en", full: false });
    await shoot("c5-camera-result-validated-en", "/activities", { locale: "en", full: false, vision, action: async (page) => { await openCamera(squats)(page); await record(page); await finish(page); await report(page, 5); } });
    await shoot("o4-import-review-en", "/import", { locale: "en", action: async (page) => { await pick(page); await page.locator("button.analyze-button").click(); await page.locator(".cp-import-preview").waitFor({ timeout: 30_000 }); } });
  }
  if (mode === "polish") {
    const areas = [["a-overview", ""], ["b-plan", "?view=plan"], ["c-analysis", "?view=analysis"], ["d-forecast", "?view=forecast"], ["e-adaptive", "?view=adaptive"]];
    for (const mobile of [true, false]) {
      for (const [name, query] of areas) await shoot(`m-${name}`, "/peki" + query, { mobile, as: marathon, action: mobile ? (page) => measure(page, `${name}`) : undefined });
      await shoot("m-d-forecast-data", "/peki?view=forecast", { mobile, as: marathonData, action: mobile ? (page) => measure(page, "d-forecast-data") : undefined });
      app.double.config.pekiServerEnabled = true;
      await shoot("m-e-adaptive-on", "/peki?view=adaptive", { mobile, as: marathonData, action: mobile ? (page) => measure(page, "e-adaptive-on") : undefined });
      app.double.config.pekiServerEnabled = false;
      await shoot("m-e-adaptive-off", "/peki?view=adaptive", { mobile, as: marathon, action: mobile ? (page) => measure(page, "e-adaptive-off") : undefined });
      await shoot("m-home", "/", { mobile, as: marathon, full: false });
    }
    await shoot("m-a-overview-en", "/peki", { locale: "en", as: marathon });
    await shoot("m-b-plan-en", "/peki?view=plan", { locale: "en", as: marathon });
    writeFileSync(join(out, "metrics.json"), JSON.stringify(metrics, null, 2));
    console.log(JSON.stringify(metrics));
  }
  if (mode === "plan95e") {
    // Phase 9.5e: CP overview and training plan of the synthetic marathon runner (week 7) at every reference width in
    // German, plus 390 px in English; page height and visible text per view go to metrics.json (before/after).
    for (const width of [320, 375, 390, 430, 1440]) {
      for (const [name, query] of [["overview", ""], ["plan", "?view=plan"]]) {
        const mobile = width < 1000;
        await shoot(`p-${name}`, "/peki" + query, { mobile, width, suffix: String(width), as: marathon, action: (page) => measure(page, `${name}-${width}`) });
      }
    }
    // Interaction states (not measured): a training day selected in the overview, an opened session row in the plan.
    await shoot("p-overview-day", "/peki", { as: marathon, suffix: "390", action: async (page) => { await page.locator(".cp-week-dot-button").first().click(); await page.getByTestId("cp-day-detail").scrollIntoViewIfNeeded(); } });
    await shoot("p-plan-row-open", "/peki?view=plan", { as: marathon, suffix: "390", action: async (page) => { await page.locator(".peki-day-workout summary").last().click(); } });
    for (const [name, query] of [["overview", ""], ["plan", "?view=plan"]]) await shoot(`p-${name}-en`, "/peki" + query, { locale: "en", suffix: "390", as: marathon, action: (page) => measure(page, `${name}-en-390`) });
    writeFileSync(join(out, "metrics.json"), JSON.stringify(metrics, null, 2));
    console.log(JSON.stringify(metrics));
  }
  if (mode === "cp95f") {
    // Phase 9.5f: analysis, forecasts and adaptive view with data (server release on) at every reference width.
    const areas = [["analysis", "?view=analysis"], ["forecast", "?view=forecast"], ["adaptive", "?view=adaptive"]];
    app.double.config.pekiServerEnabled = true;
    for (const width of [320, 375, 390, 430, 1440]) {
      for (const [name, query] of areas) await shoot(`f-${name}`, "/peki" + query, { mobile: width < 1000, width, suffix: String(width), as: marathonData, action: (page) => measure(page, `${name}-${width}`) });
    }
    for (const [name, query] of areas) await shoot(`f-${name}-en`, "/peki" + query, { locale: "en", suffix: "390", as: marathonData, action: (page) => measure(page, `${name}-en-390`) });
    // Interaction states (not measured): the forecast legend opened, the overview's undo link followed to the history.
    await shoot("f-forecast-legend", "/peki?view=forecast", { suffix: "390", as: marathonData, full: false, action: async (page) => { await page.locator('[data-testid="peki-race-forecast"] .peki-area-head .cp-info summary').click(); } });
    await shoot("f-adaptive-history", "/peki", { suffix: "390", as: marathonData, full: false, action: async (page) => { await page.getByTestId("cp-last-change-undo").click(); await page.waitForTimeout(600); } });
    await shoot("f-overview-adjusted", "/peki", { suffix: "390", as: marathonData, action: (page) => measure(page, "overview-adjusted-390") });
    app.double.config.pekiServerEnabled = false;
    // States: no recorded runs, no forecast result, server release off, isolated 2.0.0 plan.
    for (const [name, query] of areas) await shoot(`f-${name}-empty`, "/peki" + query, { suffix: "390", as: freshRunner, action: (page) => measure(page, `${name}-empty-390`) });
    await shoot("f-forecast-noresult", "/peki?view=forecast", { suffix: "390", as: marathon, action: (page) => measure(page, "forecast-noresult-390") });
    await shoot("f-adaptive-off", "/peki?view=adaptive", { suffix: "390", as: marathon, action: (page) => measure(page, "adaptive-off-390") });
    await shoot("f-adaptive-scientific", "/peki?view=adaptive", { suffix: "390", as: scientificRunner, action: (page) => measure(page, "adaptive-scientific-390") });
    writeFileSync(join(out, "metrics.json"), JSON.stringify(metrics, null, 2));
    console.log(JSON.stringify(metrics));
  }
  if (mode === "cp95g") {
    // Phase 9.5g: settings with the Garmin card in its states, progress with and without activities and season, and the
    // polished camera, import and FAQ views. Page height, Garmin card height and text length go to metrics.json.
    const card = (page) => page.locator("section.garmin-card");
    const measureView = async (page, name) => {
      await page.waitForTimeout(250);
      const value = await page.evaluate(() => {
        const main = document.querySelector(".content-wrap");
        const garmin = document.querySelector("section.garmin-card");
        const text = (main?.innerText ?? "").replace(/\s+/g, " ").trim();
        return { chars: text.length, height: document.documentElement.scrollHeight, panel: Math.round(garmin?.getBoundingClientRect().height ?? 0) };
      });
      metrics.push({ name, ...value });
    };
    const setGarmin = (configured, extra = null, statusMode = "ok") => Object.assign(app.double.config, { garminConfigured: configured, garminStatusExtra: extra, garminStatus: statusMode });
    const connected = { lastSuccessfulSyncAt: localDay(-1) + "T06:40:00.000Z", importedActivityCount: 24, keyExpiresAt: localDay(300) + "T00:00:00.000Z" };
    const waitGarmin = async (page) => { await card(page).locator("[data-testid=garmin-sync-exp-mode], [role=alert]").first().waitFor({ timeout: 10_000 }).catch(() => {}); };
    // Synthetic progression statistics and an active season (only for the shots that need them).
    app.double.config.progressionStats[user.id] = { totalActivities: 5, runningDistanceKm: 14.6, measuredRunningSteps: 0, estimatedRunningSteps: 16120,
      xpByActivityType: { running: 1460, pushups: 200, squats: 180 },
      weeklyTrend: [0, -1, -2, -3, -4, -5, -6].reverse().map((day) => ({ period: localDay(day), activities: [0, -1, -2, -4, -6].includes(day) ? 1 : 0, xp: day === 0 ? 620 : day === -1 ? 200 : day === -4 ? 840 : day === -6 ? 180 : 0 })),
      monthlyTrend: [{ period: localDay(-150).slice(0, 7), activities: 0, xp: 0 }, { period: localDay(-30).slice(0, 7), activities: 0, xp: 0 }, { period: localDay(0).slice(0, 7), activities: 5, xp: 1840 }] };
    const seasonRow = { id: "season-95g", season_key: "s01", name: "Season 01 – Find Your Rhythm", starts_at: localDay(-20) + "T00:00:00.000Z", ends_at: localDay(64) + "T00:00:00.000Z" };
    const withSeason = async (fn) => {
      app.double.db.seasons.push(seasonRow);
      const progressRow = { user_id: user.id, season_id: seasonRow.id, season_exp: 1840 };
      app.double.db.season_progress.push(progressRow);
      try { await fn(); } finally {
        app.double.db.seasons.splice(app.double.db.seasons.indexOf(seasonRow), 1);
        app.double.db.season_progress.splice(app.double.db.season_progress.indexOf(progressRow), 1);
      }
    };
    for (const locale of ["de-CH", "en"]) {
      const lang = locale === "en" ? "en" : "de";
      // Settings with a connected Garmin account (manual historical EXP on) at every reference width.
      setGarmin(true, connected);
      for (const width of [320, 375, 390, 430, 1440]) {
        await shoot(`g-settings-${lang}`, "/settings", { locale, mobile: width < 1000, width, suffix: String(width), action: async (page) => { await waitGarmin(page); await measureView(page, `settings-${lang}-${width}`); } });
      }
      // Garmin states at 390 px (card only).
      const garminShot = async (name, action) => shoot(`g-garmin-${name}-${lang}`, "/settings#garmin", { locale, suffix: "390", full: false, action: async (page) => {
        await waitGarmin(page); if (action) await action(page); await card(page).scrollIntoViewIfNeeded(); await measureView(page, `garmin-${name}-${lang}`);
        await card(page).screenshot({ path: join(out, `g-garmin-${name}-${lang}-card.png`) });
      } });
      setGarmin(false); await garminShot("not-connected");
      setGarmin(true, connected); await garminShot("connected");
      setGarmin(true, { ...connected, lastErrorCode: "garmin_rate_limited" }); await garminShot("sync-error");
      setGarmin(true, connected, "error"); await garminShot("status-error");
      setGarmin(true, { ...connected, automaticExpAwardsEnabled: true, automaticExpAwardsActivatedAt: localDay(-10) + "T08:00:00.000Z" }); await garminShot("automatic");
      setGarmin(true, connected);
      app.double.config.garminPreviewActivities = [
        { providerActivityId: "g-run-1", selectable: true, date: localDay(-12), type: "running", distanceKm: 8.2, durationMinutes: 46, estimatedXp: 820, reason: "eligible" },
        { providerActivityId: "g-run-2", selectable: true, date: localDay(-19), type: "running", distanceKm: 6.1, durationMinutes: 35, estimatedXp: 610, reason: "eligible" },
        { providerActivityId: "g-walk-1", selectable: false, date: localDay(-20), type: "walking", distanceKm: 3, durationMinutes: 40, estimatedXp: 0, reason: "unsupported" },
      ];
      await garminShot("history-preview", async (page) => { await card(page).getByRole("button", { name: /Preview eligible activities|Berechtigte Aktivitäten/ }).click(); await card(page).getByTestId("garmin-history-awards").waitFor(); await card(page).getByRole("checkbox").first().check(); });
      app.double.config.delays = { "/functions/v1/garmin-personal:sync": 8000 };
      await garminShot("syncing", async (page) => { await card(page).getByRole("button", { name: /Sync Garmin now|Garmin jetzt synchronisieren/ }).click(); await page.waitForTimeout(500); });
      app.double.config.delays = {};
      app.double.config.garminPreviewActivities = undefined;
      // Progress: with activities and an active season (every width), without season, and without activities.
      await withSeason(async () => {
        for (const width of [320, 375, 390, 430, 1440]) await shoot(`g-progress-${lang}`, "/progress", { locale, mobile: width < 1000, width, suffix: String(width), action: (page) => measureView(page, `progress-${lang}-${width}`) });
      });
      await shoot(`g-progress-noseason-${lang}`, "/progress", { locale, suffix: "390", action: (page) => measureView(page, `progress-noseason-${lang}`) });
      await shoot(`g-progress-empty-${lang}`, "/progress", { locale, suffix: "390", as: freshRunner, action: (page) => measureView(page, `progress-empty-${lang}`) });
      // Camera, import and FAQ (390 px).
      await shoot(`g-camera-setup-${lang}`, "/activities", { locale, full: false, vision: fakeSquatVision(5), action: async (page) => { await openCamera(squats)(page); await enable(page); } });
      await shoot(`g-camera-result-${lang}`, "/activities", { locale, full: false, vision: fakeSquatVision(5), action: async (page) => { await openCamera(squats)(page); await record(page); await finish(page); await report(page, 5); } });
      await shoot(`g-camera-error-${lang}`, "/activities", { locale, full: false, action: async (page) => {
        await openCamera(squats)(page);
        await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("denied", "NotAllowedError"); }; });
        await page.getByRole("button", { name: /Kamera aktivieren|Enable camera/ }).click();
        await page.locator(".cp-camera-error").waitFor();
      } });
      await shoot(`g-import-${lang}`, "/import", { locale, suffix: "390", action: (page) => measureView(page, `import-${lang}`) });
      await shoot(`g-import-review-${lang}`, "/import", { locale, suffix: "390", action: async (page) => { await pick(page); await page.locator("button.analyze-button").click(); await page.locator(".cp-import-preview").waitFor({ timeout: 30_000 }); } });
      await shoot(`g-import-failure-${lang}`, "/import", { locale, suffix: "390", ocr: "offline", action: async (page) => { await pick(page); await page.locator("button.analyze-button").click(); await page.locator(".cp-ocr-failure").waitFor({ timeout: 30_000 }); } });
      await shoot(`g-faq-${lang}`, "/faq", { locale, suffix: "390", action: (page) => measureView(page, `faq-${lang}`) });
      await shoot(`g-faq-category-${lang}`, "/faq?cat=camera", { locale, suffix: "390", action: (page) => measureView(page, `faq-category-${lang}`) });
      await shoot(`g-faq-article-${lang}`, "/faq?article=exp-rules", { locale, suffix: "390", action: (page) => measureView(page, `faq-article-${lang}`) });
    }
    setGarmin(false);
    writeFileSync(join(out, "metrics.json"), JSON.stringify(metrics, null, 2));
    console.log(JSON.stringify(metrics));
  }
  if (mode === "knowledge") {
    // Phase 8.5: knowledge library (start, category, search, FAQ answer, scientific and CP-rule articles).
    const openAll = (page) => page.evaluate(() => { for (const section of document.querySelectorAll(".kb-section")) section.open = true; });
    for (const mobile of [true, false]) {
      await shoot("k1-library", "/faq", { mobile });
      await shoot("k2-category-forecast", "/faq?cat=forecast", { mobile });
      await shoot("k3-search-taper", "/faq?q=Taper", { mobile });
      await shoot("k4-faq-open-camera", "/faq?cat=camera&faq=camera-ten", { mobile, full: false });
      await shoot("k5-article-forecast", "/faq?article=forecast-models", { mobile });
      await shoot("k6-article-forecast-sources", "/faq?article=forecast-models", { mobile, action: openAll });
      await shoot("k7-article-exp-table", "/faq?article=exp-rules", { mobile });
      await shoot("k8-article-intensity", "/faq?article=training-intensity", { mobile, action: openAll });
    }
    await shoot("k1-library-en", "/faq", { locale: "en", mobile: true });
    await shoot("k5-article-forecast-en", "/faq?article=forecast-models", { locale: "en", mobile: true });
  }
  if (mode === "cp") {
    const areas = [["a-overview", ""], ["b-plan", "?view=plan"], ["c-analysis", "?view=analysis"], ["d-forecast", "?view=forecast"], ["e-adaptive", "?view=adaptive"]];
    for (const mobile of [true, false]) {
      for (const [name, query] of areas) await shoot(`cp-${name}`, "/peki" + query, { mobile });
      await shoot("cp-f-no-plan", "/peki", { mobile, as: noPlan });
      await shoot("cp-g-no-plan-plan-tab", "/peki?view=plan", { mobile, as: noPlan });
      await shoot("cp-h-forecast-with-result", "/peki?view=forecast", { mobile, as: withResult });
      await shoot("cp-i-overview-goal-time", "/peki", { mobile, as: withResult });
      app.double.config.pekiServerEnabled = true;
      await shoot("cp-j-adaptive-automation-on", "/peki?view=adaptive", { mobile, as: withResult });
      app.double.config.pekiServerEnabled = false;
      await shoot("cp-k-adaptive-automation-off", "/peki?view=adaptive", { mobile, as: withResult });
    }
    await shoot("cp-a-overview-en", "/peki", { locale: "en" });
    await shoot("cp-d-forecast-en", "/peki?view=forecast", { locale: "en", as: withResult });
    await shoot("cp-home", "/", { full: false });
  }
  if (mode === "audit") {
    // Phase 9.5b (audit Q12): every existing view at the 390 px reference width in German and English, then a
    // layout check (horizontal overflow, clipped buttons) at 320, 375, 430 and desktop width. Synthetic data only.
    const detail = async (page) => {
      // Around midnight the selected day can be empty; then the full list is opened first.
      const all = page.getByRole("button", { name: /Alle Aktivitäten anzeigen|Show all activities/ });
      if (await all.count()) await all.first().click();
      await page.getByRole("button", { name: /^Details: / }).first().click(); await page.getByRole("dialog").waitFor();
    };
    const views = [
      ["01-home", "/"], ["02-activities", "/activities"], ["03-activity-detail", "/activities", detail], ["04-capture", "/activities", openCapture],
      ["05-avatar", "/avatar"], ["06-cp-overview", "/peki"], ["06b-cp-plan", "/peki?view=plan"], ["06c-cp-analysis", "/peki?view=analysis"],
      ["06d-cp-forecast", "/peki?view=forecast"], ["06e-cp-adaptive", "/peki?view=adaptive"], ["07-progress", "/progress"], ["08-import", "/import"],
      ["09-feed", "/feed"], ["10-ranking", "/ranking"], ["11-menu", "/menu"], ["12-faq", "/faq"], ["12b-faq-article", "/faq?article=forecast-models"], ["13-settings", "/settings"],
    ];
    for (const locale of ["de-CH", "en"]) {
      for (const [name, path, action] of views) await shoot(`audit-${name}-${locale === "en" ? "en" : "de"}`, path, { locale, action, full: !action });
    }
    const problems = [];
    const layout = [];
    for (const width of [320, 375, 430, 1440]) {
      for (const locale of ["de-CH", "en"]) {
        const mobile = width < 1000;
        const context = await app.newContext({ user, locale, viewport: { width, height: mobile ? 800 : 900 }, ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
        const page = await context.newPage();
        for (const [name, path, action] of views) {
          await page.goto(path);
          await page.locator(".content-wrap h1").first().waitFor();
          await page.waitForLoadState("networkidle");
          if (action) await action(page);
          await page.waitForTimeout(150);
          const result = await page.evaluate(() => {
            const viewport = document.documentElement.clientWidth;
            const content = document.documentElement.scrollWidth;
            const clipped = [...document.querySelectorAll("button, a.cp-button, .cp-button")].filter((element) => {
              const box = element.getBoundingClientRect();
              if (!box.width || getComputedStyle(element).visibility === "hidden") return false;
              return box.left < -1 || box.right > viewport + 1 || element.scrollWidth > element.clientWidth + 2;
            }).map((element) => (element.getAttribute("aria-label") || element.textContent || "").trim().slice(0, 40));
            return { viewport, content, clipped };
          });
          layout.push({ width, locale, view: name, ...result });
          if (result.content > result.viewport + 1) problems.push(`${width}px ${locale} ${name}: horizontal overflow ${result.content} > ${result.viewport}`);
          if (result.clipped.length) problems.push(`${width}px ${locale} ${name}: clipped ${JSON.stringify(result.clipped)}`);
        }
        await context.close();
      }
    }
    writeFileSync(join(out, "audit-layout.json"), JSON.stringify({ problems, layout }, null, 2));
    console.log(`audit: ${views.length * 2} screenshots, ${layout.length} layout checks, ${problems.length} problems`);
    for (const problem of problems) console.log("  ·", problem);
    if (problems.length) process.exitCode = 1;
  }
  if (mode === "gallery95h") {
    // Phase 9.5h: PO acceptance gallery. Every main area in German and English at 320/375/390/430/1440 px, then
    // dialogs, expanded cards, error, empty and edge states at 390 px. Synthetic accounts only.
    const seasonRow = { id: "season-95h", season_key: "s01", name: "Season 01 – Find Your Rhythm", starts_at: localDay(-20) + "T00:00:00.000Z", ends_at: localDay(64) + "T00:00:00.000Z" };
    app.double.db.seasons.push(seasonRow);
    const seasonProgress = { user_id: user.id, season_id: seasonRow.id, season_exp: 1840 };
    app.double.db.season_progress.push(seasonProgress);
    Object.assign(app.double.config, { garminConfigured: true, garminStatus: "ok", garminStatusExtra: { lastSuccessfulSyncAt: localDay(-1) + "T06:40:00.000Z", importedActivityCount: 24, keyExpiresAt: localDay(300) + "T00:00:00.000Z" } });
    app.double.config.progressionStats[user.id] = { totalActivities: 5, runningDistanceKm: 14.6, measuredRunningSteps: 0, estimatedRunningSteps: 16120,
      xpByActivityType: { running: 1460, pushups: 200, squats: 180 },
      weeklyTrend: [-6, -5, -4, -3, -2, -1, 0].map((day) => ({ period: localDay(day), activities: [0, -1, -2, -4, -6].includes(day) ? 1 : 0, xp: day === 0 ? 620 : day === -1 ? 200 : day === -4 ? 840 : day === -6 ? 180 : 0 })),
      monthlyTrend: [{ period: localDay(0).slice(0, 7), activities: 5, xp: 1840 }] };
    const card = (page) => page.locator("section.garmin-card");
    const settle = async (page) => { await card(page).locator("[data-testid=garmin-sync-exp-mode], [role=alert]").first().waitFor({ timeout: 8_000 }).catch(() => {}); };
    const detail = async (page) => {
      const all = page.getByRole("button", { name: /Alle Aktivitäten anzeigen|Show all activities/ });
      if (await all.count()) await all.first().click();
      await page.getByRole("button", { name: /^Details: / }).first().click(); await page.getByRole("dialog").waitFor();
    };
    const main = [
      ["01-home", "/"], ["02-activities", "/activities"], ["03-cp-overview", "/peki"], ["04-cp-plan", "/peki?view=plan"], ["05-cp-analysis", "/peki?view=analysis"],
      ["06-cp-forecast", "/peki?view=forecast"], ["07-cp-adaptive", "/peki?view=adaptive"], ["08-avatar", "/avatar"], ["09-progress", "/progress"],
      ["10-import", "/import"], ["11-menu", "/menu"], ["12-faq", "/faq"], ["13-faq-article", "/faq?article=exp-rules"], ["14-settings", "/settings", settle],
    ];
    for (const locale of ["de-CH", "en"]) {
      const lang = locale === "en" ? "en" : "de";
      for (const [name, path, action] of main) {
        for (const width of [320, 375, 390, 430, 1440]) await shoot(`${name}-${lang}`, path, { locale, mobile: width < 1000, width, suffix: String(width), action });
      }
      const state = (name, path, options) => shoot(`s-${name}-${lang}`, path, { locale, suffix: "390", ...options });
      await state("activity-detail-dialog", "/activities", { full: false, action: detail });
      await state("capture-dialog", "/activities", { full: false, action: openCapture });
      await state("camera-setup", "/activities", { full: false, vision: fakeSquatVision(5), action: async (page) => { await openCamera(squats)(page); await enable(page); } });
      await state("camera-result", "/activities", { full: false, vision: fakeSquatVision(5), action: async (page) => { await openCamera(squats)(page); await record(page); await finish(page); await report(page, 5); } });
      await state("camera-error", "/activities", { full: false, action: async (page) => {
        await openCamera(squats)(page);
        await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("denied", "NotAllowedError"); }; });
        await page.getByRole("button", { name: /Kamera aktivieren|Enable camera/ }).click();
        await page.locator(".cp-camera-error").waitFor();
      } });
      await state("import-review", "/import", { action: async (page) => { await pick(page); await page.locator("button.analyze-button").click(); await page.locator(".cp-import-preview").waitFor({ timeout: 30_000 }); } });
      await state("import-ocr-failure", "/import", { ocr: "offline", action: async (page) => { await pick(page); await page.locator("button.analyze-button").click(); await page.locator(".cp-ocr-failure").waitFor({ timeout: 30_000 }); } });
      await state("plan-workout-expanded", "/peki?view=plan", { action: async (page) => { const row = page.locator(".peki-page details summary").first(); if (await row.count()) await row.click(); } });
      await state("cp-plan-creation", "/peki", { as: noPlan });
      await state("cp-analysis-empty", "/peki?view=analysis", { as: freshRunner });
      await state("home-fresh", "/", { as: freshRunner });
      await state("progress-empty", "/progress", { as: freshRunner });
      await state("signed-out-settings", "/settings", { as: null });
      await state("signed-out-home", "/", { as: null });
      await state("garmin-details-expanded", "/settings#garmin", { action: async (page) => { await settle(page); await card(page).locator("details.garmin-advanced > summary").click(); } });
      app.double.config.garminStatusExtra = { ...app.double.config.garminStatusExtra, lastErrorCode: "garmin_rate_limited" };
      await state("garmin-sync-error", "/settings#garmin", { action: settle });
      app.double.config.garminStatus = "error";
      await state("garmin-status-error", "/settings#garmin", { action: settle });
      app.double.config.garminStatus = "ok";
      app.double.config.garminStatusExtra = { ...app.double.config.garminStatusExtra, lastErrorCode: null };
      app.double.config.garminConfigured = false;
      await state("garmin-not-connected", "/settings#garmin", { action: settle });
      app.double.config.garminConfigured = true;
      seasonProgress.season_exp = 23000;
      await state("progress-highest-rank", "/progress");
      seasonProgress.season_exp = 1840;
      app.double.db.seasons.splice(app.double.db.seasons.indexOf(seasonRow), 1);
      await state("progress-no-season", "/progress");
      app.double.db.seasons.push(seasonRow);
      await state("feed-concept", "/feed");
      await state("ranking-concept", "/ranking");
    }
  }
  if (mode !== "cp" && mode !== "capture" && mode !== "polish" && mode !== "plan95e" && mode !== "cp95f" && mode !== "cp95g" && mode !== "knowledge" && mode !== "audit" && mode !== "gallery95h") {
  const detail = async (page) => { await page.getByRole("button", { name: /^Details: / }).first().click(); await page.getByRole("dialog").waitFor(); };
  const capture = async (page) => { await openCapture(page); await page.waitForTimeout(800); };
  for (const mobile of [true, false]) {
    await shoot("01-home", "/", { mobile });
    await shoot("01b-home-female", "/", { mobile, as: female });
    await shoot("02-activities", "/activities", { mobile });
    await shoot("03-activity-detail", "/activities", { mobile, full: false, action: detail });
    await shoot("04-capture", "/activities", { mobile, full: false, action: capture });
    await shoot("05-avatar", "/avatar", { mobile, action: async (page) => { await page.getByRole("tab", { name: /Aussehen|Appearance/ }).click(); } });
  }
  if (!coreOnly) {
  const views = [
    ["06-cp-coach", "/peki"], ["07-analysis", "/peki?view=analysis"],
    ["08-feed", "/feed"], ["09-ranking", "/ranking"], ["10-menu", "/menu"], ["11-faq", "/faq"], ["12-progress", "/progress"], ["13-import", "/import"], ["14-settings", "/settings"],
  ];
  for (const [name, path] of views) { await shoot(name, path); await shoot(name, path, { mobile: false }); }
  await shoot("04b-camera", "/activities", { full: false, action: async (page) => {
    await openCapture(page);
    await page.getByRole("button", { name: /Liegestütze mit Kamera|Push-ups with camera/ }).click();
    await page.locator(".camera-scrim").waitFor();
    await page.waitForTimeout(1500);
  } });
  await shoot("15-plan-creation", "/peki", { action: async (page) => {
    const edit = page.getByRole("button", { name: /Neuen Plan|new plan|Plan bearbeiten|Edit plan/i }).first();
    if (await edit.count()) await edit.click();
  } });
  // Phase 9.5b: the week view lives in the plan tab (the old selector pointed at an invisible id on the overview).
  await shoot("16-week-feedback", "/peki?view=plan", { action: async (page) => { await page.locator(".peki-week-view").first().scrollIntoViewIfNeeded(); } });
  await shoot("06-cp-coach-en", "/peki", { locale: "en" });
  await shoot("01-home-en", "/", { locale: "en" });
  }
  }
} finally {
  await app.close();
}
console.log("screenshots →", out);
