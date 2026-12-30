// Reproducible performance baseline (Phase 7.2a). Read-only; touches no production system.
//
// Measures, on the local machine:
//   1. build duration and initial JS/CSS size (raw + gzip) for two configurations:
//      "local"      – no Supabase env (local demo mode, supabase-js stays tree-shaken out)
//      "production" – production-like: a dummy, non-secret Supabase URL/key, so the
//                     production code paths and supabase-js are included as on Vercel
//   2. FCP, LCP, DOMContentLoaded, load and initial request count of the production-like
//      build in Chromium, "fast" (no throttling) and "slow phone" (4× CPU, 150 ms RTT,
//      1.6 Mbit/s down, 750 kbit/s up), median of N runs, phone viewport 390×844
//   3. optionally the duration of `npm test`.
// No real credentials are used or printed; every non-local request is blocked.
// Usage: node tests/tools/perf-baseline.mjs [--runs=5] [--skip-tests] [--json=out.json]
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const args = Object.fromEntries(process.argv.slice(2).map((arg) => arg.replace(/^--/, "").split("=")).map(([key, value]) => [key, value ?? true]));
const RUNS = Number(args.runs ?? 5);
const DUMMY_ORIGIN = "http://127.0.0.1:4798";
const work = mkdtempSync(join(tmpdir(), "mylvl-perf-"));

function build(name, extraEnv) {
  const outDir = join(work, name);
  const env = { ...process.env, ...extraEnv };
  for (const key of ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY", "VITE_SUPABASE_ANON_KEY"]) if (!(key in extraEnv)) delete env[key];
  const started = performance.now();
  const result = spawnSync(process.execPath, [join(root, "node_modules/vite/bin/vite.js"), "build", "--outDir", outDir, "--emptyOutDir", "--logLevel", "error"], { cwd: root, env, stdio: ["ignore", "ignore", "inherit"] });
  if (result.status !== 0) throw new Error(`build ${name} failed`);
  const seconds = (performance.now() - started) / 1000;
  const html = readFileSync(join(outDir, "index.html"), "utf8");
  // Phase 7.2c: the default language catalog (de-CH) is preloaded by an inline script, not by a src/href.
  const initial = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"|"de-CH":"(assets\/[^"]+\.js)"/g)].map((match) => match[1] ?? match[2]);
  const size = (files) => files.reduce((sum, file) => { const bytes = readFileSync(join(outDir, file)); return { raw: sum.raw + bytes.length, gzip: sum.gzip + gzipSync(bytes, { level: 9 }).length }; }, { raw: 0, gzip: 0 });
  const allAssets = readdirSync(join(outDir, "assets")).map((file) => "assets/" + file);
  return {
    name, outDir, buildSeconds: +seconds.toFixed(1),
    initialJs: size(initial.filter((file) => file.endsWith(".js"))), initialCss: size(initial.filter((file) => file.endsWith(".css"))),
    allJs: size(allAssets.filter((file) => file.endsWith(".js"))), jsChunks: allAssets.filter((file) => file.endsWith(".js")).length,
    precacheEntries: (readFileSync(join(outDir, "sw.js"), "utf8").match(/url:"/g) ?? []).length,
  };
}

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json" };
function serve(dir, port) {
  const server = createServer((req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    if (/^\/(auth|rest|functions)\/v1\//.test(path)) { res.writeHead(401, { "content-type": "application/json" }); return res.end("{}"); } // signed-out app: no backend
    let file = join(dir, decodeURIComponent(path));
    if (!file.startsWith(dir) || !existsSync(file) || statSync(file).isDirectory()) file = join(dir, "index.html");
    // Vercel serves text assets compressed; gzip here keeps transfer sizes comparable (Vercel's brotli is slightly smaller).
    const body = readFileSync(file);
    const compress = /gzip/.test(req.headers["accept-encoding"] ?? "") && /\.(html|js|css|svg|json|webmanifest)$/.test(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream", "cache-control": "no-store", ...(compress ? { "content-encoding": "gzip" } : {}) });
    res.end(compress ? gzipSync(body) : body);
  });
  return new Promise((resolveListen) => server.listen(port, "127.0.0.1", () => resolveListen(server)));
}

async function measure(dir) {
  const { chromium } = await import("playwright");
  const server = await serve(dir, Number(new URL(DUMMY_ORIGIN).port));
  const systemChromium = ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome"].find((path) => existsSync(path));
  const playwrightBinary = chromium.executablePath();
  const browser = await chromium.launch({
    ...(!process.env.PLAYWRIGHT_BROWSERS_PATH && process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH }
      : !process.env.PLAYWRIGHT_BROWSERS_PATH && systemChromium && !existsSync(playwrightBinary)
        ? { executablePath: systemChromium }
        : {}),
  });
  const results = {};
  try {
    for (const profile of ["fast", "slow"]) {
      const samples = [];
      for (let run = 0; run < RUNS; run += 1) {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: "block" });
        await context.route((url) => url.origin !== DUMMY_ORIGIN, (route) => route.abort("blockedbyclient"));
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        if (profile === "slow") {
          await cdp.send("Network.enable");
          await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
          await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        }
        await page.addInitScript(() => { window.__lcp = 0; new PerformanceObserver((list) => { for (const entry of list.getEntries()) window.__lcp = entry.startTime; }).observe({ type: "largest-contentful-paint", buffered: true }); });
        let requests = 0;
        page.on("request", () => { requests += 1; });
        await page.goto(DUMMY_ORIGIN + "/", { waitUntil: "load" });
        // The production-like measurement has no authenticated session. The
        // app intentionally gates its private navigation now, so measure the
        // signed-out auth surface instead of waiting for the old public nav.
        await page.waitForSelector("main.auth-page", { timeout: 60_000 });
        await page.waitForTimeout(300);
        const metrics = await page.evaluate(() => {
          const nav = performance.getEntriesByType("navigation")[0];
          return { fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? NaN, lcp: window.__lcp, dcl: nav.domContentLoadedEventEnd, load: nav.loadEventEnd,
            heapMb: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : NaN };
        });
        samples.push({ ...metrics, requests });
        await context.close();
      }
      const median = (key) => { const values = samples.map((sample) => sample[key]).sort((a, b) => a - b); return +values[Math.floor(values.length / 2)].toFixed(1); };
      results[profile] = { fcpMs: median("fcp"), lcpMs: median("lcp"), domContentLoadedMs: median("dcl"), loadMs: median("load"), requests: median("requests"), heapMb: median("heapMb") };
    }
  } finally {
    await browser.close();
    server.close();
  }
  return results;
}

const kb = (bytes) => +(bytes / 1024).toFixed(1);
try {
  const local = build("local", {});
  const production = build("production", { VITE_SUPABASE_URL: DUMMY_ORIGIN, VITE_SUPABASE_PUBLISHABLE_KEY: "perf-dummy-publishable-key" });
  const browserMetrics = await measure(production.outDir);
  let testSeconds = null;
  if (!args["skip-tests"]) {
    const started = performance.now();
    const result = spawnSync("npm", ["test", "--silent"], { cwd: root, stdio: "ignore" });
    testSeconds = result.status === 0 ? +((performance.now() - started) / 1000).toFixed(1) : `failed (exit ${result.status})`;
  }
  const report = {
    measuredAt: new Date().toISOString(), node: process.version, runsPerProfile: RUNS,
    builds: Object.fromEntries([local, production].map((item) => [item.name, {
      buildSeconds: item.buildSeconds, initialJsKb: kb(item.initialJs.raw), initialJsGzipKb: kb(item.initialJs.gzip), initialCssKb: kb(item.initialCss.raw), initialCssGzipKb: kb(item.initialCss.gzip),
      allJsKb: kb(item.allJs.raw), jsChunks: item.jsChunks, precacheEntries: item.precacheEntries,
    }])),
    browser: browserMetrics, npmTestSeconds: testSeconds,
  };
  console.log(JSON.stringify(report, null, 2));
  if (args.json) writeFileSync(resolve(args.json), JSON.stringify(report, null, 2) + "\n");
} finally {
  rmSync(work, { recursive: true, force: true });
}
