// The import page on a phone with real Tesseract WASM OCR (rebuilt screens, simulated backend).
//   node --experimental-strip-types tests/ocr-real/runAppUi.mjs --tesseract-assets <node_modules> [--save-dir dir]
import { readdirSync, readFileSync } from "node:fs";
import { callsTo, startApp } from "../e2e/support/harness.mjs";
import { appScreens } from "./appScenarios.mjs";
import { routeTesseract } from "./assets.mjs";

const arg = (k) => { const i = process.argv.indexOf("--" + k); return i < 0 ? undefined : process.argv[i + 1]; };
const app = await startApp();
/** Resident memory of all Chromium processes (Linux), the WASM heap of the OCR worker included. */
const memory = () => readdirSync("/proc").filter((p) => /^\d+$/.test(p)).reduce((sum, p) => {
  try { return /chrom|headless/i.test(readFileSync(`/proc/${p}/comm`, "utf8")) ? sum + Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${p}/status`, "utf8"))?.[1] ?? 0) / 1024 : sum; } catch { return sum; }
}, 0);
try {
  const shots = {};
  const context = await app.newContext({ user: app.double.addUser({ email: "ocr-real@example.test" }), viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await routeTesseract(context, arg("tesseract-assets"));
  const render = async (id, html) => { const p = await context.newPage(); await p.setContent(html); shots[id] = { name: id + ".png", mimeType: "image/png", buffer: await p.screenshot({ fullPage: true }) }; await p.close(); };
  for (const s of appScreens()) if (s.lang === "en") await render(`${s.app}-${s.name}`, s.html);
  await render("other", appScreens().find((s) => s.app === "Strava" && s.lang === "en" && s.name === "summary").html.replace("10.02", "6.40").replace("54:06", "35:12").replace("5:24", "5:30"));
  await render("blank", `<body style="background:#789;height:700px">`);
  const page = await context.newPage(); page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  const run = async (title, ids) => {
    await page.goto("/import"); await page.getByRole("heading", { name: "Screenshot import" }).waitFor();
    await page.locator('input[type="file"]').setInputFiles(ids.map((id) => shots[id]));
    const before = memory(); let peak = before; const timer = setInterval(() => { peak = Math.max(peak, memory()); }, 150), start = Date.now();
    await page.locator("button.analyze-button").click();
    await page.locator(".import-form, [role=alert]").first().waitFor({ timeout: 90_000 }); clearInterval(timer);
    const form = await page.locator(".import-form").count();
    console.log(`\n${title}: ${Date.now() - start} ms, Speicher ${Math.round(before)} → ${Math.round(peak)} MB, Überbreite ${await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)} px`);
    console.log((await page.locator(form ? ".import-form > p, .import-form > div[role=alert], .import-form > label" : "[role=alert]").allInnerTexts()).join("\n"));
    if (form) console.log("Werte:", (await page.locator(".cp-import-figures").innerText()).replace(/\s+/g, " "), "| Speichern gesperrt:", await page.locator("button.confirm-import").isDisabled());
    if (arg("save-dir")) await page.screenshot({ path: `${arg("save-dir")}/ui-${title.replace(/\W+/g, "-")}.png`, fullPage: true });
  };
  await run("five images", ["summary", "stats", "splits", "zones", "chart"].map((n) => "Garmin Connect-" + n));
  await page.getByLabel("All images belong to one session.").check();
  const confirm = page.locator('input[name="review-confirmation"]'); if (await confirm.count()) await confirm.check();
  const calls = callsTo(app.double, "/functions/v1/award-activity").length;
  await page.locator("button.confirm-import").click(); await page.getByText("Activity imported").waitFor();
  const sent = callsTo(app.double, "/functions/v1/award-activity");
  console.log("Buchungen:", sent.length - calls, JSON.stringify(sent.at(-1).body ?? sent.at(-1)).replace(/[0-9a-f]{64}/g, "<hash>").slice(0, 1500));
  // Order 83624: what the confirmed import stored, and the run view that reads it back.
  const save = async (title, ids, type) => {
    await run(title, ids);
    const all = page.getByLabel("All images belong to one session."); if (await all.count()) await all.check();
    for (const [label, value] of Object.entries(type ?? {})) { const box = page.getByLabel(label); if (!(await box.inputValue())) { if (await box.isDisabled()) await page.getByRole("button", { name: "Correct detected values" }).click(); await box.fill(value); } }
    const check = page.locator('input[name="review-confirmation"]'); if (await check.count()) await check.check();
    await page.locator("button.confirm-import").click(); await page.getByText("Activity imported").waitFor();
    const stored = app.double.db.activity_run_details.filter((r) => r.activity_id === app.double.db.activities.at(-1).id);
    console.log("Gespeichert:", JSON.stringify(stored.map(({ origin, details }) => ({ origin, ...details, splits: details.splits?.length, zones: details.zones?.map((z) => z.seconds ?? z.sharePercent + "%") }))));
  };
  const only = arg("only");
  if (!only || only === "apple") await save("Apple Fitness", ["Apple Fitness-summary", "Apple Fitness-splits", "Apple Fitness-zones"], { Date: "2026-12-30", "Start time": "13:20" });
  if (!only || only === "strava") await save("Strava", ["Strava-summary", "Strava-splits", "Strava-zones"]);
  await run("Strava plus Apple", ["Strava-summary", "Apple Fitness-zones", "Apple Fitness-splits"]);
  await run("unreadable and other session", ["Strava-summary", "other", "blank"]);
  await run("only unreadable", ["blank"]);
} finally { await app.close(); }
