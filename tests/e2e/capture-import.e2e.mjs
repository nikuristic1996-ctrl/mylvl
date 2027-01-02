// Phase 8.4c: browser tests for the redesigned camera screen, Nose Counter and screenshot import (Supabase test
// double, synthetic data only, no real camera, no OCR CDN). Recognition, validation, duplicate checks and EXP rules
// are unchanged; these tests cover the new interactions and states of the UI.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { callsTo, fakeCdnModule, skipReason, startApp, waitFor } from "./support/harness.mjs";
import { TESSERACT_PATTERN, fakeTesseract, syntheticPng } from "./support/fakeOcr.mjs";
import { VISION_PATTERN, fakeSquatVision } from "./support/fakePose.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const awardCalls = () => callsTo(app.double, "/functions/v1/award-activity");
/** Bounding box once the entrance animation of the dialog has finished. */
async function settledBox(locator) {
  await locator.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
  return locator.boundingBox();
}

async function importPage(email, options = {}) {
  const user = app.double.addUser({ email });
  const context = await app.newContext({ user, ...PHONE, ...options });
  if (options.ocr !== false) await fakeCdnModule(context, TESSERACT_PATTERN, fakeTesseract(options.ocr ?? {}));
  const page = await context.newPage();
  await page.goto("/import");
  await page.getByRole("heading", { name: "Screenshot import" }).waitFor();
  return { user, context, page };
}
const currentStep = (page) => page.locator('.cp-import-steps li[aria-current="step"]').innerText();

test("import: steps, progress, recognised values with uncertain fields, correction and cancel", { skip: skipReason }, async () => {
  const { page } = await importPage("e2e-import-steps@example.test", { ocr: { delayMs: 400 } });
  assert.equal((await currentStep(page)).trim(), "Screenshot");
  // Phase 8.4d: the file input is labelled, keyboard-focusable (visually hidden, not display:none) and shows no native "Choose File".
  const picker = page.getByLabel("Choose screenshot");
  await picker.focus();
  assert.equal(await picker.evaluate((input) => document.activeElement === input && getComputedStyle(input).display !== "none"), true);
  await page.locator('input[type="file"]').setInputFiles({ name: "synthetic-run.png", mimeType: "image/png", buffer: await syntheticPng(page) });
  assert.equal((await currentStep(page)).trim(), "Recognize");
  await page.locator("button.analyze-button").click();
  // Progress while the (slowed) fake OCR runs, with a cancel option.
  await page.getByRole("progressbar", { name: "OCR progress" }).waitFor();
  await page.getByRole("button", { name: "Cancel OCR" }).waitFor();
  await page.locator(".cp-import-preview").waitFor({ timeout: 30_000 });
  assert.equal((await currentStep(page)).trim(), "Check & confirm");
  const preview = await page.locator(".cp-import-figures").innerText();
  assert.match(preview, /Distance\s*8[.,]4\d?\s*km/);
  assert.match(preview, /Duration\s*42\s*min/);
  // The day differs between the two OCR passes: the date field is highlighted and must be confirmed.
  assert.ok(await page.locator(".form-grid .field-label.is-uncertain", { hasText: "Date" }).count() === 1, "date is highlighted as uncertain");
  assert.equal(await page.locator(".form-grid .field-label.is-uncertain", { hasText: "Distance (km)" }).count(), 0, "a certain value is not highlighted");
  const save = page.locator("button.confirm-import");
  assert.equal(await save.isDisabled(), true);
  const distance = page.locator("label", { hasText: "Distance (km)" }).locator("input");
  assert.equal(await distance.isDisabled(), true);
  assert.equal(await page.locator(".form-grid .field-label.is-uncertain", { hasText: "Date" }).locator("input").isDisabled(), true);
  assert.equal(await page.locator("label", { hasText: "Resting calories (kcal)" }).locator("input").isEditable(), true);
  await page.getByRole("button", { name: "Correct detected values" }).click();
  assert.equal(await distance.isEditable(), true);
  // Simple correction: the edited value is used, the confirmation follows the edited values.
  await page.locator("label", { hasText: "Distance (km)" }).locator("input").fill("8.5");
  await page.locator('input[name="review-confirmation"]').check();
  assert.equal(await save.isDisabled(), false);
  assert.ok(await overflow(page) <= 1, "no horizontal overflow on a phone");
  // Cancel discards the draft and returns to the first step; nothing was sent.
  await page.getByRole("button", { name: "Cancel import" }).click();
  await page.getByText("Drop a screenshot here").waitFor();
  assert.equal((await currentStep(page)).trim(), "Screenshot");
  assert.equal(awardCalls().length, 0);
});

test("import: confirmation shows the result card and keeps the next upload available", { skip: skipReason }, async () => {
  const { page } = await importPage("e2e-import-done@example.test");
  await page.locator('input[type="file"]').setInputFiles({ name: "synthetic-run.png", mimeType: "image/png", buffer: await syntheticPng(page) });
  await page.locator("button.analyze-button").click();
  await page.locator('input[name="review-confirmation"]').check({ timeout: 30_000 });
  const before = awardCalls().length;
  await page.locator("button.confirm-import").click();
  await page.getByText("Activity imported").waitFor();
  await page.getByText(/^\+\d+ EXP awarded/).waitFor();
  assert.equal(awardCalls().length, before + 1, "one award request");
  assert.equal(await page.getByRole("link", { name: "View activities" }).getAttribute("href"), "/activities");
  await page.getByText("Drop a screenshot here").waitFor();
});

test("import: an OCR failure offers retry and manual entry; Garmin is shown as an available personal connection", { skip: skipReason }, async () => {
  const { context, page } = await importPage("e2e-import-fail@example.test", { ocr: false });
  await context.route(/^https:\/\/cdn\.jsdelivr\.net\//, (route) => route.abort("internetdisconnected"));
  await page.locator('input[type="file"]').setInputFiles({ name: "offline.png", mimeType: "image/png", buffer: await syntheticPng(page) });
  await page.locator("button.analyze-button").click();
  const failure = page.locator(".ocr-failure[role=alert]");
  await failure.waitFor({ timeout: 30_000 });
  await page.getByRole("button", { name: "Retry OCR" }).waitFor();
  await failure.getByRole("button", { name: "Enter details manually" }).click();
  await page.getByText("Enter the details").waitFor();
  assert.equal(await page.locator(".cp-import-preview").count(), 0, "no recognised-values preview for manual entry");
  assert.equal(await page.locator('input[name="review-confirmation"]').count(), 0);

  const garmin = page.locator(".cp-providers a.provider-row", { hasText: "Garmin Connect" });
  assert.equal(await garmin.getAttribute("href"), "/settings#garmin");
  assert.match(await garmin.innerText(), /Available/);
  assert.doesNotMatch(await garmin.innerText(), /COMING SOON|planned/i);
  // Phase 9.5h (I3): Apple Health and Strava share one compact row; each is marked «Coming soon», with no action.
  const soon = page.getByRole("group", { name: "More apps" });
  assert.deepEqual((await soon.getByTestId("provider-soon").allInnerTexts()).map((text) => text.replace(/\s+/g, " ").trim()), ["Apple Health Coming soon", "Strava Coming soon"]);
  assert.equal(await soon.locator("a, button, input").count(), 0, "planned integrations offer no action");
  assert.doesNotMatch(await soon.innerText(), /Available|Connected/i, "no misleading connection state");
});

test("import and camera labels are translated in Swiss German", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-import-de@example.test" });
  const context = await app.newContext({ user, locale: "de-CH", ...PHONE });
  await context.addInitScript(() => localStorage.setItem("mylvl.locale", "de-CH"));
  const page = await context.newPage();
  await page.goto("/import");
  await page.getByRole("heading", { name: "Screenshot-Import" }).waitFor();
  assert.deepEqual((await page.locator(".cp-import-steps li").allInnerTexts()).map((text) => text.trim()), ["Screenshot", "Erkennen", "Prüfen & bestätigen"]);
  assert.match(await page.locator(".cp-providers a.provider-row").innerText(), /Verfügbar/);
  assert.ok(await overflow(page) <= 1);
});

test("camera screen fills the phone, keeps safety messages visible and offers a clear cancel", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-camera-ui@example.test" });
  const context = await app.newContext({ user, ...PHONE });
  await fakeCdnModule(context, VISION_PATTERN, fakeSquatVision(2));
  await context.grantPermissions(["camera"], { origin: app.origin });
  const page = await context.newPage();
  await page.goto("/activities");
  await page.getByRole("button", { name: "Log activity" }).first().click();
  for (const exercise of ["Push-ups", "Squats", "Sit-ups", "Plank"]) await page.getByRole("button", { name: `${exercise} with camera` }).waitFor();
  await page.getByRole("button", { name: "Plank with camera" }).click();
  const dialog = page.locator(".cp-camera").and(page.getByRole("dialog", { name: "Camera workout" }));
  await dialog.waitFor(); // the redesigned screen, not the loading frame
  const box = await settledBox(dialog);
  assert.ok(box.width >= 389 && box.height >= 843, `full-screen on a phone (${box.width}×${box.height})`);
  // Four exercises with icons; switching keeps the camera screen.
  const exercises = dialog.locator(".cp-camera-exercises button");
  assert.equal(await exercises.count(), 4);
  assert.equal(await dialog.locator(".cp-camera-exercises button svg").count(), 4);
  await dialog.getByRole("button", { name: "Push-ups", pressed: false }).click();
  await dialog.getByRole("button", { name: "Push-ups", pressed: true }).waitFor();
  // The preview is the largest element of the screen.
  const stage = await dialog.locator(".cp-camera-stage").boundingBox();
  assert.ok(stage.height > box.height * 0.4, `large preview (${stage.height}px)`);
  assert.ok(await overflow(page) <= 1);
  // A camera error stays visible immediately (no help sheet needed).
  await context.clearPermissions();
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("denied", "NotAllowedError"); }; });
  await dialog.getByRole("button", { name: "Enable camera" }).click();
  await dialog.getByRole("alert").filter({ hasText: "Camera permission was denied" }).waitFor();
  await dialog.getByRole("button", { name: "Retry camera" }).waitFor();
  // Closing returns to the page.
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
});

test("Nose Counter in the CP design: full-screen on a phone, time, undo and review keep working", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "e2e-nose-ui@example.test" });
  const context = await app.newContext({ user, ...PHONE });
  const page = await context.newPage();
  await page.goto("/activities");
  await page.getByRole("button", { name: "Log activity" }).first().click();
  await page.getByRole("button", { name: "Push-ups · Nose counter (no camera)" }).click();
  const dialog = page.locator(".cp-nose").and(page.getByRole("dialog", { name: "Nose counter" }));
  await dialog.waitFor();
  const box = await settledBox(dialog);
  assert.ok(box.width >= 389 && box.height >= 843, `full-screen on a phone (${box.width}×${box.height})`);
  await dialog.getByRole("button", { name: "Start set" }).click();
  await dialog.locator(".cp-nose-time").waitFor();
  const push = dialog.locator("button.nose-counter-push");
  await push.click();
  await page.waitForFunction(() => !document.querySelector("button.nose-counter-push")?.disabled, null, { timeout: 5000 });
  await push.click();
  await dialog.getByText("2 push-ups counted").waitFor();
  await dialog.getByRole("button", { name: "Undo tap" }).click();
  await dialog.getByText("1 push-ups counted").waitFor();
  await dialog.getByRole("button", { name: "Finish set" }).click();
  await dialog.getByRole("button", { name: "Confirm and save set" }).waitFor();
  assert.ok(await overflow(page) <= 1);
});

test("import: five images, replacement, removal and one request (simulated OCR and backend)", {skip:skipReason},async()=>{
  const {page}=await importPage("five@example.test");
  const picker=page.getByLabel("Choose screenshot");
  const png=await syntheticPng(page);
  const files=Array.from({length:6},(_,i)=>({name:i+".png",mimeType:"image/png",buffer:Buffer.concat([png,Buffer.from([i])])}));
  await picker.setInputFiles(files.slice(0,2));
  const previews=page.locator(".selected-file");
  assert.equal(await previews.count(),2);
  await picker.setInputFiles(files.slice(2,5));
  await picker.setInputFiles(files[5]);
  await page.getByText("Up to five images per activity.").waitFor();
  assert.equal(await previews.count(),5);
  await page.getByRole("button",{name:"Remove image"}).first().click();
  assert.equal(await previews.count(),4);
  const chooser=page.waitForEvent("filechooser");
  await page.getByRole("button",{name:"Replace"}).first().click();
  await (await chooser).setFiles(files[5]);
  await previews.first().getByText("5.png").waitFor();
  await picker.setInputFiles(files[0]);
  const before=awardCalls().length;
  const start=Date.now();
  await page.locator("button.analyze-button").click();
  await page.locator('input[name="review-confirmation"]').check({timeout:30000});
  assert.ok(await page.locator("button.confirm-import").isDisabled());
  await page.getByLabel("All images belong to one session.").check();
  console.log("five simulated OCR ms and JS heap bytes",Date.now()-start,await page.evaluate(()=>performance.memory?.usedJSHeapSize));
  assert.ok(await overflow(page)<=1);
  await page.locator("button.confirm-import").click();
  await page.getByText("Activity imported").waitFor();
  assert.equal(awardCalls().length,before+1);
});
