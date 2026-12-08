// Real browser OCR runner (Tesseract.js in Chromium via Playwright).
//
//   node tests/ocr-real/runRealOcr.mjs --suite synthetic [--out result.json]
//   node tests/ocr-real/runRealOcr.mjs --suite fixtures --fixtures expected.json --images <dir> [--variants-dir <dir>]
//
// The fixtures suite prints only field identifiers and statuses: no OCR text,
// no image bytes and no private values are logged. Optional
// --seed <n> generates a different deterministic scenario set (default 20261208)
// --tesseract-assets <node_modules> serves pinned Tesseract files locally
// (for sandboxes without CDN access); by default the production CDN URLs load.
import { spawn } from "node:child_process";
import { readFile, writeFile, appendFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, resolve } from "node:path";
import { buildScenarios } from "./syntheticScenarios.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, item, index, list) => item.startsWith("--") ? [...pairs, [item.slice(2), list[index + 1]?.startsWith("--") || list[index + 1] === undefined ? "true" : list[index + 1]]] : pairs, []));
const projectDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const port = Number(args.port || 4199);
const { chromium } = await import(process.env.PLAYWRIGHT_ENTRY ? pathToFileURL(process.env.PLAYWRIGHT_ENTRY).href : "playwright");

const FIELDS = ["sourceApp", "type", "date", "time", "endTime", "distance", "duration", "durationSeconds", "durationKind", "pace", "heartRate", "calories", "caloriesBasis", "activeCalories", "totalCalories", "elevation", "cadence", "cadenceUnit", "movingDurationMinutes", "powerWatts", "exertionScore", "exertionLabel", "steps", "trainingType"];
const NUMERIC = new Set(["distance", "heartRate", "calories", "activeCalories", "totalCalories", "elevation", "cadence", "powerWatts", "exertionScore", "duration", "durationSeconds", "movingDurationMinutes", "steps"]);
export const normalizeField = (field, value) => {
  if (value === null || value === undefined || value === "") return "";
  const text = String(value).trim();
  if (NUMERIC.has(field)) { const n = Number(text.replace(",", ".").replace(/[^0-9.+-]/g, "")); return Number.isFinite(n) ? String(n) : text.toLowerCase(); }
  if (field === "pace") { const m = text.match(/(\d{1,2})[:.](\d{2})/); return m ? Number(m[1]) + ":" + m[2] : text.toLowerCase(); }
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
};
const classify = (field, expected, actual) => (actual === null || actual === undefined || actual === "") ? "missing"
  : normalizeField(field, expected) === normalizeField(field, actual) ? "correct" : "incorrect";

async function startServer() {
  const server = spawn(process.execPath, [resolve(projectDir, "node_modules/vite/bin/vite.js"), "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { cwd: projectDir, stdio: "ignore" });
  for (let attempt = 0; attempt < 90; attempt += 1) {
    if (server.exitCode !== null) throw new Error("Vite exited early");
    try { if ((await fetch(`http://127.0.0.1:${port}`)).ok) return server; } catch { /* wait */ }
    await new Promise((done) => setTimeout(done, 1000));
  }
  server.kill();
  throw new Error("Vite did not start");
}

async function routeTesseract(context) {
  const assets = args["tesseract-assets"];
  if (!assets) return;
  const mime = (path) => path.endsWith(".wasm") ? "application/wasm" : path.endsWith(".js") ? "application/javascript" : "application/octet-stream";
  await context.route(/^https:\/\/(cdn\.jsdelivr\.net|tessdata\.projectnaptha\.com)\//, async (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    let match, file;
    if ((match = path.match(/^\/npm\/tesseract\.js@[^/]+\/(.+)$/))) file = `${assets}/tesseract.js/${match[1]}`;
    else if ((match = path.match(/^\/npm\/tesseract\.js-core@[^/]+\/(.+)$/))) file = `${assets}/tesseract.js-core/${match[1]}`;
    else if ((match = path.match(/^\/npm\/@tesseract\.js-data\/([a-z_]+)\/([^/]+)\/(.+)$/))) file = `${assets}/@tesseract.js-data/${match[1]}/${match[2]}/${match[3]}`;
    else if ((match = path.match(/^\/([^/]+)\/([a-z_]+)\.traineddata\.gz$/))) file = `${assets}/@tesseract.js-data/${match[2]}/${match[1]}/${match[2]}.traineddata.gz`;
    try { await route.fulfill({ status: 200, body: await readFile(file), headers: { "content-type": mime(file), "access-control-allow-origin": "*" } }); }
    catch { await route.fulfill({ status: 404, body: "not available" }); }
  });
}

async function openOcrPage(browser) {
  const context = await browser.newContext();
  await routeTesseract(context);
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${port}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.evaluate(async () => { window.__MYLVL_OCR__ = await import("/src/screenshotOcr.ts"); });
  return page;
}

async function recognize(page, bytes, name, type) {
  const started = Date.now();
  const result = await page.evaluate(async ({ b64, name, type }) => {
    const data = Uint8Array.from(atob(b64), (char) => char.charCodeAt(0));
    const output = await window.__MYLVL_OCR__.recognizeScreenshot(new File([data], name, { type }), () => {});
    return { draft: output.draft, warnings: output.report.warnings };
  }, { b64: Buffer.from(bytes).toString("base64"), name, type });
  return { ...result, ms: Date.now() - started };
}

async function runFixtures(browser) {
  const fixtures = JSON.parse(await readFile(args.fixtures, "utf8"));
  const variants = (args.variants || "").split(",").filter(Boolean);
  const page = await openOcrPage(browser);
  const sets = [{ name: "original", dir: args.images, prefix: "" }, ...variants.map((variant) => ({ name: variant, dir: args["variants-dir"], prefix: variant + "__" }))];
  const summary = [];
  for (const set of sets) {
    const totals = { matched: 0, checked: 0, unexpected: 0, technical: 0, apps: {} };
    const rows = [], unexpected = [], times = [];
    for (const item of fixtures) {
      const app = item.expected.sourceApp;
      totals.apps[app] ??= { matched: 0, checked: 0 };
      let observed = null;
      try {
        observed = await recognize(page, await readFile(`${set.dir}/${set.prefix}${item.file}`), item.file, item.type);
        times.push(observed.ms);
      } catch { totals.technical += 1; }
      for (const field of FIELDS) {
        const value = observed?.draft?.[field];
        if (field in item.expected) {
          totals.checked += 1; totals.apps[app].checked += 1;
          const status = observed ? classify(field, item.expected[field], value) : "technical error";
          if (status === "correct") { totals.matched += 1; totals.apps[app].matched += 1; }
          else rows.push(`| ${item.label} | ${field} | ${status} | ${observed?.draft?.uncertain?.includes(field) ? "flagged for review" : "not flagged"} |`);
        } else if (observed && value !== undefined && value !== null && value !== "") { totals.unexpected += 1; unexpected.push(`${item.label}: ${field}`); }
      }
    }
    summary.push({ set: set.name, ...totals, unexpectedFields: unexpected, mismatches: rows, medianMs: times.sort((a, b) => a - b)[Math.floor(times.length / 2)] });
  }
  const lines = ["# Independent OCR validation (real Tesseract.js in Chromium)", "", "Field statuses only; OCR text, values and images are not logged.", ""];
  for (const set of summary) {
    lines.push(`## ${set.set}: ${set.matched}/${set.checked} correct, ${set.unexpected} unexpected fields, ${set.technical} technical errors, median ${set.medianMs} ms per image`, "");
    lines.push("| App | Correct |", "|---|---:|", ...Object.entries(set.apps).map(([app, x]) => `| ${app} | ${x.matched}/${x.checked} |`), "");
    if (set.mismatches.length) lines.push("| Image | Field | Status | Review flag |", "|---|---|---|---|", ...set.mismatches, "");
    if (set.unexpectedFields.length) lines.push("Unexpected fields: " + set.unexpectedFields.join("; "), "");
  }
  return { summary, markdown: lines.join("\n"), failed: summary[0].technical > 0 };
}

async function runSynthetic(browser) {
  const scenarios = buildScenarios(Number(args.count || 24), Number(args.seed || 20261208));
  const page = await openOcrPage(browser);
  const results = [];
  for (const scenario of scenarios) {
    const context = await browser.newContext({ viewport: { width: scenario.device.width, height: 860 }, deviceScaleFactor: scenario.device.scale });
    const render = await context.newPage();
    await render.setContent(scenario.html.replace("<body>", `<body style="zoom:${scenario.fontScale}">`));
    const bytes = await render.screenshot({ fullPage: true, type: "png" });
    if (args["save-dir"]) await writeFile(`${args["save-dir"]}/${scenario.id}.png`, bytes);
    await context.close();
    let observed = null, error = "";
    try { observed = await recognize(page, bytes, scenario.id + ".png", "image/png"); } catch (caught) { error = String(caught?.message || caught); }
    const fields = {};
    for (const [field, expected] of Object.entries(scenario.expected)) {
      const actual = observed?.draft?.[field];
      const status = expected === "" ? (actual === undefined || actual === "" ? "correct" : "invented") : classify(field, expected, actual);
      fields[field] = { status, expected, actual: actual ?? "", flagged: Boolean(observed?.draft?.uncertain?.includes(field)) };
    }
    const flagsOk = scenario.mustFlag.every((field) => observed?.draft?.uncertain?.includes(field));
    results.push({ id: scenario.id, fields, flagsOk, error, ms: observed?.ms ?? 0, width: scenario.device.width * scenario.device.scale });
  }
  const all = results.flatMap((result) => Object.values(result.fields));
  const count = (status) => all.filter((field) => field.status === status).length;
  const wrongUnflagged = results.flatMap((result) => Object.entries(result.fields).filter(([, f]) => (f.status === "incorrect" || f.status === "invented") && !f.flagged).map(([name, f]) => `${result.id} ${name}: expected ${f.expected || "(blank)"} got ${f.actual}`));
  const lines = [
    "# Synthetic real-OCR robustness suite", "",
    `${results.length} generated screenshots (light/dark, DE/EN, 2/3 columns, value above/below label, list rows, 720–1290 px, font scale 0.9–1.15, missing metrics, max-value decoys, contradictory pace).`, "",
    `Correct ${count("correct")}/${all.length}; missing ${count("missing")}; incorrect ${count("incorrect")}; invented ${count("invented")}; wrong and not flagged for review: ${wrongUnflagged.length}; contradictory screenshots flagged: ${results.filter((r) => r.id.includes("contradictory") && r.flagsOk).length}/${results.filter((r) => r.id.includes("contradictory")).length}; technical errors ${results.filter((r) => r.error).length}.`, "",
    "| Scenario | Correct | Issues |", "|---|---:|---|",
    ...results.map((result) => {
      const entries = Object.entries(result.fields);
      const issues = entries.filter(([, f]) => f.status !== "correct").map(([name, f]) => `${name} ${f.status} (${f.expected || "blank"} → ${f.actual || "blank"}${f.flagged ? ", flagged" : ""})`);
      if (!result.flagsOk) issues.push("contradiction not flagged");
      if (result.error) issues.push("technical error");
      return `| ${result.id} | ${entries.filter(([, f]) => f.status === "correct").length}/${entries.length} | ${issues.join("; ") || "—"} |`;
    }),
  ];
  if (wrongUnflagged.length) lines.push("", "Wrong values not flagged for review:", ...wrongUnflagged.map((line) => "- " + line));
  return { results, markdown: lines.join("\n"), failed: results.some((r) => r.error) || wrongUnflagged.length > 0 || results.some((r) => !r.flagsOk) };
}

const server = await startServer();
let browser;
let exitCode = 0;
try {
  browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const outcome = args.suite === "fixtures" ? await runFixtures(browser) : await runSynthetic(browser);
  console.log(outcome.markdown);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, outcome.markdown + "\n");
  if (args.out) await writeFile(args.out, JSON.stringify(outcome.summary ?? outcome.results, null, 2));
  if (outcome.failed && args["fail-on-issues"] !== "false") exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
process.exit(exitCode);
