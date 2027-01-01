// Real Tesseract WASM OCR in Chromium over rebuilt app screens, alone and as one bundle (order changed as well).
//   node tests/ocr-real/runAppOcr.mjs --tesseract-assets <node_modules> [--app Strava] [--save-dir dir] [--verbose]
//   node tests/ocr-real/runAppOcr.mjs --images <dir>   original screenshots of ONE session; prints field names and states, no values
import { readFile, readdir, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { resolve, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { appScreens, MILES, SPLITS, TRUTH, ZONES } from "./appScenarios.mjs";
import { routeTesseract } from "./assets.mjs";

const argv = process.argv.slice(2), arg = (k) => { const i = argv.indexOf("--" + k); return i < 0 ? undefined : argv[i + 1] ?? "true"; };
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../.."), port = Number(arg("port") || 4198), base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, [resolve(root, "node_modules/vite/bin/vite.js"), "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { cwd: root, stdio: "ignore" });
for (let i = 0; i < 120; i++) { try { if ((await fetch(base)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 250)); }
const browser = await chromium.launch();
const analyze = (page, files) => page.evaluate(async (files) => {
  const { analyzeFiles } = await import("/src/features/import/screenshotBundle.ts");
  const list = files.map((f) => new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.name, { type: f.type }));
  const t = performance.now();
  try { const b = await analyzeFiles(list, () => {}, new AbortController().signal); return { draft: b.result.draft, raw: b.result.rawText, lines: b.lines, conflicts: b.conflicts, skipped: b.skipped, hashes: b.hashes.length, ms: Math.round(performance.now() - t) }; }
  catch (e) { return { error: String(e?.message ?? e) }; }
}, files);
const file = (name, bytes, type = "image/png") => ({ name, type, b64: Buffer.from(bytes).toString("base64") });
const norm = (k, v) => k === "pace" ? (/(\d{1,2}:\d{2})/.exec(v ?? "")?.[1] ?? "") : String(v ?? "");
const check = (r, k, truth) => norm(k, r.draft?.[k]) === norm(k, truth[k]) ? "ok" : norm(k, r.draft?.[k]) === "" ? "leer" : `FALSCH ${norm(k, r.draft[k])}`;
let bad = 0;
try {
  const context = await browser.newContext(); await routeTesseract(context, arg("tesseract-assets"));
  const page = await context.newPage(); await page.goto(base, { waitUntil: "domcontentloaded" });
  if (arg("images")) {
    const dir = arg("images"), names = (await readdir(dir)).filter((n) => /\.(png|jpe?g|webp)$/i.test(n)).sort();
    const types = { ".png": "image/png", ".webp": "image/webp" };
    const r = await analyze(page, await Promise.all(names.map(async (n) => file(n, await readFile(resolve(dir, n)), types[extname(n).toLowerCase()] ?? "image/jpeg"))));
    console.log(JSON.stringify({ images: names.length, error: r.error, recognised: Object.keys(r.draft ?? {}).filter((k) => r.draft[k] && !["notes", "uncertain"].includes(k)), uncertain: r.draft?.uncertain,
      details: (r.lines ?? []).map((l) => l.split(" ").slice(0, 2).join(" ")), conflicts: (r.conflicts ?? []).map((c) => c.field), skipped: r.skipped?.length, ms: r.ms }, null, 1));
  } else {
    const groups = new Map();
    for (const s of appScreens()) {
      if (arg("app") && !`${s.app} ${s.lang}`.startsWith(arg("app"))) continue;
      const shot = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
      await shot.setContent(s.html); const bytes = await shot.screenshot({ fullPage: true }); await shot.close();
      if (arg("save-dir")) await writeFile(`${arg("save-dir")}/${s.app.replace(" ", "")}-${s.lang}-${s.name}.png`, bytes);
      const id = `${s.app} ${s.lang}`; if (!groups.has(id)) groups.set(id, []); groups.get(id).push({ ...s, bytes });
    }
    for (const [id, screens] of groups) {
      const us = screens[0].lang === "us", truth = us ? MILES : TRUTH, SPLIT = SPLITS.map((x) => `${us ? x.key.replace("km", "mi") : x.key} ${x.pace} ${x.hr} bpm`);
      // A Garmin statistics screen alone reports the elapsed time (unchanged single import); a generic calorie figure is not expected elsewhere.
      const report = (name, r, { expect, splits, zones, range, elapsed }) => {
        const fields = Object.keys(truth).map((k) => [k, check(r, k, truth)]).filter(([k, v]) => expect.includes(k) ? v !== "ok" : k !== "calories" && !(elapsed && k === "durationSeconds") && v.startsWith("FALSCH"));
        const got = new Set([...(r.lines ?? [])]);
        const miss = [...(splits ? SPLIT : []), ...(zones ? ZONES.map((x) => `${x.key} ${x.value}`) : []), ...(range ? ["HR range 98-171 bpm"] : [])].filter((x) => !got.has(x));
        const extra = [...got].filter((x) => !SPLIT.includes(x) && !(range && x.startsWith("HR range")) && !ZONES.some((y) => x === `${y.key} ${y.value}`));
        bad += fields.length + miss.length + extra.length + (r.conflicts?.length ?? 0);
        console.log(`${id.padEnd(18)} ${name.padEnd(9)} ${String(r.ms ?? "-").padStart(6)} ms  ${r.error ?? ""} ${expect.length - fields.filter(([k]) => expect.includes(k)).length}/${expect.length}${fields.length ? " " + JSON.stringify(Object.fromEntries(fields)) : ""}`
          + `${miss.length ? ` fehlend: ${miss.join(", ")}` : ""}${splits || zones || range ? ` Zeilen ${got.size - extra.length}` : ""}${extra.length ? ` zusätzlich: ${extra.join(", ")}` : ""}${r.conflicts?.length ? ` Konflikte: ${JSON.stringify(r.conflicts)}` : ""}${r.skipped?.length ? ` ausgelassen: ${r.skipped}` : ""}`);
        if (arg("verbose") && name !== "zusammen") console.log(r.raw, JSON.stringify(r.draft));
      };
      if (!arg("bundle-only")) for (const s of screens) report(s.name, await analyze(page, [file(s.name, s.bytes)]), s);
      if (arg("single-only")) continue;
      const all = screens.map((s) => file(s.name, s.bytes)), expect = [...new Set(screens.flatMap((s) => s.expect))];
      const one = await analyze(page, all); report("zusammen", one, { expect, splits: screens.some((s) => s.splits), zones: screens.some((s) => s.zones), range: screens.some((s) => s.range) });
      const two = await analyze(page, [...all].reverse()); delete one.ms; delete two.ms;
      const same = JSON.stringify(one) === JSON.stringify(two); if (!same) bad++; console.log(`${id.padEnd(18)} umgekehrte Reihenfolge: ${same ? "identisch" : "ABWEICHEND"}`);
    }
    console.log(`Abweichungen: ${bad}`);
  }
} finally { await browser.close(); server.kill(); }
process.exitCode = bad ? 1 : 0;
