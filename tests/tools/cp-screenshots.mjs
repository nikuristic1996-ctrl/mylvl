// Phase 8.2/8.4a: screenshots of the CP – Coach Peki views with the e2e Supabase double and synthetic data only.
// Usage: build the e2e app once (`npm run test:e2e`), then:
//   node --experimental-strip-types --no-warnings tests/tools/cp-screenshots.mjs <outDir> [core|cp]
// "core" limits the run to Home (male and female figure), avatar editor, activities, activity detail and capture.
// "cp" (Phase 8.4b) shoots every CP area on mobile and desktop: with and without a plan, with missing and with
// available forecast data, and with automation off and on.
// The images contain no production data; do not commit real-account screenshots.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { localDay, startApp, waitFor, fakeCdnModule } from "../e2e/support/harness.mjs";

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

async function shoot(name, path, { mobile = true, locale = "de-CH", action, full = true, as = user } = {}) {
  const context = await app.newContext({ user: as, locale, ...(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } }) });
  await fakeCdnModule(context, /^https:\/\/cdn\.jsdelivr\.net\/npm\/@mediapipe\/tasks-vision@[^/]+\/vision_bundle\.mjs/, fakeVision);
  await context.grantPermissions(["camera"], { origin: app.origin });
  const page = await context.newPage();
  await page.goto(path);
  await page.locator(".content-wrap h1").first().waitFor();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
  if (action) await action(page);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, `${name}-${mobile ? "mobile" : "desktop"}.png`), fullPage: full });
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

try {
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
  if (mode !== "cp") {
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
  await shoot("16-week-feedback", "/peki", { action: async (page) => { await page.locator("#peki-week-view").scrollIntoViewIfNeeded(); } });
  await shoot("06-cp-coach-en", "/peki", { locale: "en" });
  await shoot("01-home-en", "/", { locale: "en" });
  }
  }
} finally {
  await app.close();
}
console.log("screenshots →", out);
