import assert from "node:assert/strict";
import test from "node:test";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, resolve } from "node:path";

// Browser regression test of the real import form (src/pages/ImportPage.tsx):
// the OCR-review confirmation must lapse on any EXP-relevant edit, a new image
// or a new OCR run, and must not be required for manual entry.
// The Tesseract CDN module is replaced by a fake that returns fixed word boxes;
// nothing leaves the machine. Skipped when Playwright/Chromium is unavailable
// (set PLAYWRIGHT_ENTRY to a playwright/index.mjs to run it).

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
let chromium;
try {
  ({ chromium } = await import(process.env.PLAYWRIGHT_ENTRY ? pathToFileURL(process.env.PLAYWRIGHT_ENTRY).href : "playwright"));
} catch { chromium = undefined; }
// Playwright is a pinned devDependency since Phase 7.2a; CI jobs without an installed browser still skip.
if (chromium) { try { const { existsSync } = await import("node:fs"); if (!existsSync(chromium.executablePath())) chromium = undefined; } catch { chromium = undefined; } }

const freePort = () => new Promise((resolvePort) => { const server = createServer(); server.listen(0, "127.0.0.1", () => { const { port } = server.address(); server.close(() => resolvePort(port)); }); });

// Word boxes in source-image pixels (image is 500 px wide); the fake scales them to each pass.
const w = (text, x0, y0, x1, y1) => ({ text, x0, y0, x1, y1 });
const header = (day) => [w("Laufen", 20, 20, 120, 50), w(day + ".", 20, 60, 44, 80), w("Okt.", 50, 60, 100, 80), w("2026", 106, 60, 160, 80), w("@", 166, 60, 180, 80), w("07:05", 186, 60, 250, 80)];
const metrics = [
  w("8,40", 20, 120, 90, 150), w("km", 96, 126, 130, 150), w("Distanz", 20, 160, 110, 180),
  w("0:42:00", 260, 120, 370, 150), w("Gesamtzeit", 260, 160, 380, 180),
];
// Read 1 and read 2 disagree on the day, so the date is flagged uncertain.
const conflictingReads = [[...header("5"), ...metrics], [...header("6"), ...metrics]];

const fakeTesseract = `
const scaleWord = (word, factor) => ({ text: word.text, confidence: 95, bbox: { x0: word.x0 * factor, y0: word.y0 * factor, x1: word.x1 * factor, y1: word.y1 * factor },
  symbols: [...word.text].map((ch, i, all) => { const step = (word.x1 - word.x0) / all.length; return { text: ch, confidence: 95, bbox: { x0: (word.x0 + i * step) * factor, y0: word.y0 * factor, x1: (word.x0 + (i + 1) * step) * factor, y1: word.y1 * factor } }; }) });
export default { createWorker: async () => { let call = 0; return {
  setParameters: async () => {},
  terminate: async () => {},
  recognize: async (canvas) => {
    const reads = window.__ocrReads; const words = reads[Math.min(call, reads.length - 1)]; call += 1;
    const factor = canvas.width / 500;
    return { data: { text: "", confidence: 90, blocks: [{ paragraphs: [{ lines: [{ words: words.map((word) => scaleWord(word, factor)) }] }] }] } };
  },
}; } };`;

test("import review confirmation follows the reviewed values in the real form", { skip: !chromium && "Playwright is not available" }, async () => {
  const port = await freePort();
  const server = spawn(process.execPath, [resolve(root, "node_modules/vite/bin/vite.js"), "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { cwd: root, stdio: "ignore" });
  const browser = await chromium.launch();
  try {
    const base = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 120; i += 1) { try { if ((await fetch(base + "/")).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 250)); }
    const context = await browser.newContext({ locale: "en-GB" });
    await context.addInitScript((reads) => { localStorage.setItem("mylvl.locale", "en"); window.__ocrReads = reads; }, conflictingReads);
    await context.route(/^https:\/\/cdn\.jsdelivr\.net\/npm\/tesseract\.js@6\.0\.1\/dist\/tesseract\.esm\.min\.js/, (route) => route.fulfill({ status: 200, body: fakeTesseract, headers: { "content-type": "application/javascript", "access-control-allow-origin": "*" } }));
    const page = await context.newPage();
    await page.goto(base + "/tests/ui/import-review/index.html");
    const png = Buffer.from((await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 500; c.height = 900; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 500, 900); return c.toDataURL("image/png"); })).split(",")[1], "base64");

    const fileInput = page.locator('input[type="file"]');
    const review = page.locator('input[name="review-confirmation"]');
    const save = page.locator("button.confirm-import");
    const distance = page.locator("label", { hasText: "Distance (km)" }).locator("input");
    const date = page.locator('form.import-form input[type="date"]');
    const activity = page.locator("label", { hasText: "Activity" }).locator("select").first();
    const runOcr = async (name) => {
      await fileInput.setInputFiles({ name, mimeType: "image/png", buffer: png });
      await page.locator("button.analyze-button").click();
      await review.waitFor({ timeout: 30_000 });
    };

    // 1. uncertain value → confirm → save allowed
    await runOcr("first.png");
    assert.equal(await review.isChecked(), false);
    assert.equal(await save.isDisabled(), true, "save is blocked before the review is confirmed");
    await review.check();
    assert.equal(await save.isDisabled(), false, "save is allowed after confirming");

    // 2. confirm → change distance → blocked again
    assert.equal(await distance.isDisabled(), true);
    await page.getByRole("button", { name: "Correct detected values" }).click();
    assert.equal(await distance.isEditable(), true);
    await distance.fill("8.5");
    assert.equal(await review.isChecked(), false);
    assert.equal(await save.isDisabled(), true, "editing the distance voids the confirmation");
    // 4. confirm again → allowed
    await review.check();
    assert.equal(await save.isDisabled(), false);

    // 3. confirm → change date / activity type → blocked again
    await date.fill("2026-10-04");
    assert.equal(await save.isDisabled(), true, "editing the date voids the confirmation");
    await review.check();
    await activity.selectOption("Walking");
    assert.equal(await save.isDisabled(), true, "changing the activity type voids the confirmation");
    await activity.selectOption("Running");
    assert.equal(await save.isDisabled(), false, "restoring exactly the confirmed values needs no new confirmation");
    assert.equal(await review.isChecked(), true);
    await save.click();
    await page.waitForFunction(() => window.__saved.length === 1);
    const saved = await page.evaluate(() => window.__saved[0]);
    assert.equal(saved.distance, 8.5);
    assert.equal(saved.date.slice(0, 10), new Date("2026-10-04T07:05").toISOString().slice(0, 10));

    // 6. new OCR run on the same image → previous confirmation is void
    await runOcr("second.png");
    await review.check();
    assert.equal(await save.isDisabled(), false);
    await page.locator("button.icon-button[aria-label]").first().click();
    await fileInput.setInputFiles({ name: "second.png", mimeType: "image/png", buffer: png });
    // 5. a new image → no draft and no confirmation carried over
    assert.equal(await review.count(), 0, "a new image clears the confirmed draft");
    await page.locator("button.analyze-button").click();
    await review.waitFor({ timeout: 30_000 });
    assert.equal(await review.isChecked(), false, "a new OCR run starts unconfirmed");
    assert.equal(await save.isDisabled(), true);

    // 7. manual entry only → no confirmation required
    await page.evaluate(() => { window.__ocrReads = [[]]; });
    await context.unroute(/^https:\/\/cdn\.jsdelivr\.net\/npm\/tesseract\.js@6\.0\.1\/dist\/tesseract\.esm\.min\.js/);
    await context.route(/^https:\/\/cdn\.jsdelivr\.net\//, (route) => route.abort("internetdisconnected"));
    await page.reload();
    await fileInput.setInputFiles({ name: "offline.png", mimeType: "image/png", buffer: png });
    await page.locator("button.analyze-button").click();
    const manual = page.locator(".ocr-failure button.secondary-button");
    await manual.waitFor({ timeout: 30_000 });
    await manual.click();
    assert.equal(await review.count(), 0, "manual entry shows no review confirmation");
    await activity.selectOption("Running");
    await date.fill("2026-10-03");
    await page.locator('form.import-form input[type="time"]').fill("06:30");
    await page.locator("label", { hasText: "Duration (min)" }).locator("input").fill("30");
    await distance.fill("5");
    assert.equal(await save.isDisabled(), false, "manual entry can be saved without the extra confirmation");
  } finally {
    await browser.close();
    server.kill("SIGTERM");
  }
});
