// Simulated browser tests (Supabase test double, no network, no real camera):
// activity capture and confirmation, EXP display, daily limits and idempotency,
// screenshot import with review confirmation, and camera diagnostic mode without EXP.
// Expected EXP values come from the real shared rules (calculateActivityXp), never from
// numbers copied into the test.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { calculateActivityXp } from "../../shared/domain/exp/gameEngine.ts";
import { callsTo, fakeCdnModule, skipReason, startApp, waitFor } from "./support/harness.mjs";
import { VISION_PATTERN, fakeSquatFrameCount, fakeSquatVision } from "./support/fakePose.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const awardCalls = () => callsTo(app.double, "/functions/v1/award-activity");
const expected = (input) => calculateActivityXp({ dailyStepsReconciled: false, ...input }).xp;
const todayUtc = () => new Date().toISOString().slice(0, 10);

async function signedInPage(email) {
  const user = app.double.addUser({ email });
  const context = await app.newContext({ user });
  const page = await context.newPage();
  await page.goto("/activities");
  await waitFor(() => callsTo(app.double, "/rest/v1/garmin_activity_imports").length > 0, { message: "cloud data load" });
  return { user, context, page };
}

async function openLogActivity(page) {
  await page.getByRole("button", { name: "Log activity" }).first().click();
  await page.getByRole("heading", { name: "Log an activity" }).waitFor();
}

test("a manual activity is saved through the server but earns no EXP", { skip: skipReason }, async () => {
  const { user, page } = await signedInPage("e2e-manual@example.test");
  const before = awardCalls().length;
  await openLogActivity(page);
  await page.getByRole("radio", { name: "Running", exact: true }).check();
  await page.getByLabel("Distance (km)").fill("5");
  await page.getByRole("button", { name: "Save activity" }).click();
  await page.getByText("Activity saved. This source is not eligible for EXP.").waitFor();
  const calls = awardCalls().slice(before);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.activity.source, "manual");
  assert.equal("xp" in calls[0].body.activity, false, "the client never sends an EXP amount");
  assert.equal(app.double.db.user_progress.find((row) => row.user_id === user.id).total_exp, 0);
  assert.equal(app.double.db.activities.filter((row) => row.user_id === user.id).length, 1);
});

async function noseCounterSet(page, reps) {
  await openLogActivity(page);
  await page.getByRole("button", { name: "Push-ups · Nose counter (no camera)" }).click();
  await page.getByRole("button", { name: "Start set" }).click();
  const push = page.locator("button.nose-counter-push");
  for (let i = 0; i < reps; i += 1) {
    await page.waitForFunction(() => !document.querySelector("button.nose-counter-push")?.disabled, null, { timeout: 5000 });
    await push.click();
  }
  await page.getByRole("button", { name: "Finish set" }).click();
}

test("a confirmed Nose Counter set earns server-calculated EXP exactly once, even on a double click", { skip: skipReason }, async () => {
  const { user, page } = await signedInPage("e2e-nose@example.test");
  const before = awardCalls().length;
  await noseCounterSet(page, 2);
  const confirm = page.getByRole("button", { name: "Confirm and save set" });
  await confirm.dblclick();
  const xp = expected({ type: "pushups", source: "nose_counter", recordedSession: true, noseCounterConfirmed: true, metrics: { repetitions: 2 } });
  assert.ok(xp > 0);
  await page.getByText(`+${xp} EXP awarded · nice work`).waitFor();
  const calls = awardCalls().slice(before);
  assert.equal(calls.length, 1, "the confirm button sends a single award request");
  assert.equal(calls[0].body.requestKey, calls[0].body.activity.sourceKey, "the set id is the idempotency key");
  assert.equal(calls[0].body.activity.noseCounterConfirmed, true);
  assert.equal(app.double.db.user_progress.find((row) => row.user_id === user.id).total_exp, xp);

  // A network retry of the very same request is answered as a duplicate and awards nothing.
  const retry = await page.evaluate(async ({ body }) => {
    const session = JSON.parse(localStorage.getItem("sb-127-auth-token"));
    const response = await fetch("/functions/v1/award-activity", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + session.access_token }, body: JSON.stringify(body) });
    return response.json();
  }, { body: calls[0].body });
  assert.equal(retry.duplicate, true);
  assert.equal(app.double.db.user_progress.find((row) => row.user_id === user.id).total_exp, xp, "no second award");

  // Re-loading the page shows the stored server total.
  await page.goto("/progress");
  await page.getByText(String(xp)).first().waitFor();
});

test("the daily limit reduces EXP once today's push-ups pass the cap", { skip: skipReason }, async () => {
  const { user, page } = await signedInPage("e2e-cap@example.test");
  const rule = { type: "pushups", source: "nose_counter", recordedSession: true, noseCounterConfirmed: true };
  // 99 push-ups were already awarded today (synthetic history in the test double).
  app.double.db.experience_transactions.push({ id: "seed-cap", user_id: user.id, activity_id: null, exp_amount: expected({ ...rule, metrics: { repetitions: 99 } }), transaction_type: "activity_award", created_at: new Date().toISOString(), metadata: { activity_type: "pushups", local_date: todayUtc(), measured_amount: 99 } });
  const capped = expected({ ...rule, dailyMetricBefore: 99, metrics: { repetitions: 3 } });
  const uncapped = expected({ ...rule, metrics: { repetitions: 3 } });
  assert.ok(capped < uncapped, "the shared rule reduces EXP past the cap");
  await noseCounterSet(page, 3);
  await page.getByRole("button", { name: "Confirm and save set" }).click();
  await page.getByText(`+${capped} EXP awarded · nice work`).waitFor();
  assert.equal(await page.getByText(`+${uncapped} EXP awarded`).count(), 0);
});

const w = (text, x0, y0, x1, y1) => ({ text, x0, y0, x1, y1 });
const header = (day) => [w("Laufen", 20, 20, 120, 50), w(day + ".", 20, 60, 44, 80), w("Okt.", 50, 60, 100, 80), w("2026", 106, 60, 160, 80), w("@", 166, 60, 180, 80), w("07:05", 186, 60, 250, 80)];
const metrics = [w("8,40", 20, 120, 90, 150), w("km", 96, 126, 130, 150), w("Distanz", 20, 160, 110, 180), w("0:42:00", 260, 120, 370, 150), w("Gesamtzeit", 260, 160, 380, 180)];
// The two OCR passes disagree on the day, so the date is flagged as uncertain and must be reviewed.
const ocrReads = [[...header("5"), ...metrics], [...header("6"), ...metrics]];
// Local stand-in for the Tesseract CDN module: returns fixed word boxes, no image leaves the page.
const fakeTesseract = `
const reads = ${JSON.stringify(ocrReads)};
const box = (word, f) => ({ x0: word.x0 * f, y0: word.y0 * f, x1: word.x1 * f, y1: word.y1 * f });
const scale = (word, f) => ({ text: word.text, confidence: 95, bbox: box(word, f), symbols: [...word.text].map((ch, i, all) => { const step = (word.x1 - word.x0) / all.length; return { text: ch, confidence: 95, bbox: { x0: (word.x0 + i * step) * f, y0: word.y0 * f, x1: (word.x0 + (i + 1) * step) * f, y1: word.y1 * f } }; }) });
export default { createWorker: async () => { let call = 0; return { setParameters: async () => {}, terminate: async () => {},
  recognize: async (canvas) => { const words = reads[Math.min(call, reads.length - 1)]; call += 1;
    return { data: { text: "", confidence: 90, blocks: [{ paragraphs: [{ lines: [{ words: words.map((word) => scale(word, canvas.width / 500)) }] }] }] } }; } }; } };`;

test("a screenshot import needs the review confirmation and then earns confirmed EXP", { skip: skipReason }, async () => {
  const { user, context, page } = await signedInPage("e2e-import@example.test");
  await fakeCdnModule(context, /^https:\/\/cdn\.jsdelivr\.net\/npm\/tesseract\.js@6\.0\.1\/dist\/tesseract\.esm\.min\.js/, fakeTesseract);
  await page.goto("/import");
  const png = Buffer.from((await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 500; c.height = 900; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 500, 900); return c.toDataURL("image/png"); })).split(",")[1], "base64");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "synthetic-run.png", mimeType: "image/png", buffer: png });
  await page.locator("button.analyze-button").click();
  const review = page.locator('input[name="review-confirmation"]');
  const save = page.locator("button.confirm-import");
  await review.waitFor({ timeout: 30_000 });
  assert.equal(await review.isChecked(), false);
  assert.equal(await save.isDisabled(), true, "saving is blocked until the extracted values are confirmed");
  assert.equal(awardCalls().filter((call) => call.body.activity.source === "screenshot").length, 0, "nothing is sent before confirmation");
  await review.check();
  const before = awardCalls().length;
  await save.click();
  const xp = expected({ type: "running", source: "screenshot", screenshotConfirmed: true, metrics: { distanceKm: 8.4, durationMinutes: 42 } });
  assert.ok(xp > 0);
  await page.getByText(`+${xp} EXP awarded · nice work`).waitFor();
  const call = awardCalls().slice(before)[0];
  assert.equal(call.body.activity.source, "screenshot");
  assert.equal(call.body.activity.screenshotConfirmed, true);
  assert.equal(call.body.activity.distance, 8.4);
  assert.equal(app.double.db.user_progress.find((row) => row.user_id === user.id).total_exp, xp);
});

// Local stand-in for the MediaPipe CDN module. Detects no person, so no repetition can be
// counted; together with Chromium's synthetic camera this exercises the full camera UI
// without a real camera or recording.
const fakeVision = `
export const FilesetResolver = { forVisionTasks: async () => ({}) };
export const PoseLandmarker = { createFromOptions: async () => ({ detectForVideo: () => ({ landmarks: [], worldLandmarks: [] }), close() {} }) };`;

test("camera diagnostic mode analyses a set locally and never requests EXP", { skip: skipReason }, async () => {
  const { context, page } = await signedInPage("e2e-camera@example.test");
  await fakeCdnModule(context, /^https:\/\/cdn\.jsdelivr\.net\/npm\/@mediapipe\/tasks-vision@[^/]+\/vision_bundle\.mjs/, fakeVision);
  await context.grantPermissions(["camera"], { origin: app.origin });
  const before = awardCalls().length;
  await openLogActivity(page);
  await page.getByRole("button", { name: "Push-ups with camera" }).click();
  // Phase 8.4c: tips and the diagnostic switch sit behind the help symbol.
  await page.getByRole("button", { name: "Recording tips" }).click();
  // Phase 8.4d: limits, privacy and the diagnostic switch sit in a collapsed details block.
  await page.getByText("Details, limits and privacy").click();
  await page.getByLabel("Diagnostic & replay mode (no EXP)").check();
  await page.getByRole("button", { name: "Close tips" }).click();
  await page.getByText("Diagnostic · no EXP").waitFor();
  await page.getByRole("button", { name: "Enable camera" }).click();
  // Phase 8.4d: pose evaluation starts with the countdown, so setup shows no misleading "not detected" status.
  await page.getByText("Get into position. The check starts with the countdown.").waitFor({ timeout: 20_000 });
  assert.equal(await page.getByText("No reliable pose was detected.").count(), 0);
  await page.getByRole("button", { name: "Start · 3-second countdown" }).click();
  await page.getByRole("button", { name: "Finish set", exact: true }).waitFor({ timeout: 20_000 });
  await page.getByRole("button", { name: "Finish set", exact: true }).click();
  await page.getByText("Diagnostic result · no EXP").waitFor();
  await page.getByText("Detected 0 repetitions").first().waitFor();
  assert.equal(awardCalls().length, before, "diagnostic mode sends no award request");
  assert.equal(await page.locator(".camera-controls button", { hasText: /save/i }).count(), 0, "no save action is offered");
});

// Phase 8.4c: the redesigned camera flow end to end with the real recognizer and synthetic squats. No live count
// is shown while recording; the self-report comes first, then the comparison, the EXP preview and one award.
test("camera squats: no live count, self-report, validated result and a single award", { skip: skipReason }, async () => {
  const { context, page } = await signedInPage("e2e-camera-squats@example.test");
  await fakeCdnModule(context, VISION_PATTERN, fakeSquatVision(5));
  await context.grantPermissions(["camera"], { origin: app.origin });
  const before = awardCalls().length;
  await openLogActivity(page);
  await page.getByRole("button", { name: "Squats with camera" }).click();
  const dialog = page.getByRole("dialog", { name: "Camera workout" });
  await dialog.getByRole("button", { name: "Squats", pressed: true }).waitFor(); // the chosen exercise is preselected
  // Tips stay behind the help symbol until requested.
  assert.equal(await page.locator("#camera-help").isVisible(), false);
  await dialog.getByRole("button", { name: "Recording tips" }).click();
  await page.locator("#camera-help").getByText("Good light, free space around you.").waitFor();
  await dialog.getByRole("button", { name: "Close tips" }).click();
  await dialog.getByRole("button", { name: "Enable camera" }).click();
  await dialog.getByRole("button", { name: "Start · 3-second countdown" }).waitFor({ timeout: 20_000 });
  await dialog.locator(".cp-camera-stage .cp-camera-position[role=status]").waitFor(); // compact status over the preview
  await dialog.getByRole("button", { name: "Start · 3-second countdown" }).click();
  await dialog.getByRole("button", { name: "Finish set", exact: true }).waitFor({ timeout: 20_000 });
  await page.evaluate(() => { window.__posePlay = 0; });
  await waitFor(() => page.evaluate((count) => window.__posePlay >= count, fakeSquatFrameCount(5)), { timeout: 40_000, message: "synthetic squats played" });
  // While recording: status only, never a repetition number.
  const live = await dialog.locator(".cp-camera-live").innerText();
  assert.doesNotMatch(live, /\d/, `no live count while recording: ${live}`);
  await dialog.getByRole("button", { name: "Finish set", exact: true }).click();
  await dialog.getByText("Set finished").waitFor();
  assert.equal(await dialog.getByText(/^Detected/).count(), 0, "the detected total stays hidden before the self-report");
  const estimate = dialog.getByLabel(/How many repetitions did you complete/);
  const compare = dialog.getByRole("button", { name: "Compare and validate" });
  assert.equal(await compare.isDisabled(), true, "no comparison without an entry");
  await estimate.fill("5");
  await compare.click();
  await dialog.getByText(/^Validated · /).waitFor();
  const figures = await dialog.locator(".cp-camera-figures").innerText();
  assert.match(figures, /Detected\s*5\s*repetitions/);
  assert.match(figures, /You reported\s*5\s*repetitions/);
  const xp = Number((await dialog.locator(".cp-camera-exp b").innerText()).replace(/[^0-9]/g, ""));
  assert.ok(xp > 0, "an EXP preview is shown");
  await dialog.getByRole("button", { name: "Confirm activity" }).click();
  await waitFor(() => awardCalls().length > before, { message: "award request" });
  const calls = awardCalls().slice(before);
  assert.equal(calls.length, 1, "one award request");
  assert.equal(calls[0].body.activity.source, "camera");
  assert.equal(calls[0].body.activity.exerciseSession.reportedReps, 5);
  assert.equal(calls[0].body.activity.exerciseSession.detectedReps, 5);
});

test("camera: an estimate more than 10 % off is not validated and offers no confirmation", { skip: skipReason }, async () => {
  const { context, page } = await signedInPage("e2e-camera-off@example.test");
  await fakeCdnModule(context, VISION_PATTERN, fakeSquatVision(5));
  await context.grantPermissions(["camera"], { origin: app.origin });
  const before = awardCalls().length;
  await openLogActivity(page);
  await page.getByRole("button", { name: "Squats with camera" }).click();
  const dialog = page.getByRole("dialog", { name: "Camera workout" });
  await dialog.getByRole("button", { name: "Enable camera" }).click();
  await dialog.getByRole("button", { name: "Start · 3-second countdown" }).click({ timeout: 20_000 });
  await dialog.getByRole("button", { name: "Finish set", exact: true }).waitFor({ timeout: 20_000 });
  await page.evaluate(() => { window.__posePlay = 0; });
  await waitFor(() => page.evaluate((count) => window.__posePlay >= count, fakeSquatFrameCount(5)), { timeout: 40_000, message: "synthetic squats played" });
  await dialog.getByRole("button", { name: "Finish set", exact: true }).click();
  await dialog.getByLabel(/How many repetitions did you complete/).fill("9");
  await dialog.getByRole("button", { name: "Compare and validate" }).click();
  await dialog.getByText("Not validated", { exact: true }).waitFor();
  await dialog.getByText("No EXP is awarded. Retry with a clear camera view and a complete movement cycle.").waitFor();
  assert.equal(await dialog.getByRole("button", { name: "Confirm activity" }).count(), 0);
  assert.equal(await dialog.getByRole("button", { name: "Retry" }).count(), 1);
  assert.equal(awardCalls().length, before, "no award request");
});
