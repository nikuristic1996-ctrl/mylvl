// Before/after performance comparison (Phase 7.2c). Read-only; touches no production system.
//
// Builds the app at --root (default: this checkout) production-like (dummy, non-secret Supabase URL/key,
// the backend is answered locally with 401 = signed out) and measures it in Chromium under identical,
// reproducible conditions:
//   - static: every JS/CSS asset (raw + gzip), the static import closure of the HTML entry (= initial
//     JS/CSS before any dynamic import), the service-worker precache list (entries, raw + gzip bytes)
//   - per profile "fast" (no throttling) and "slow" (4× CPU, 150 ms RTT, 1.6 Mbit/s down, 750 kbit/s up),
//     phone viewport 390×844, N runs each, median with min/max:
//       cold-home     fresh browser context, "/"           FCP, LCP, DCL, load, ready, requests, transfer, heap
//       warm-home     second visit in the same context    (HTTP cache; service worker blocked)
//       deep-link     fresh context, "/peki" and "/import" ready = page heading rendered
//       lazy-nav      after cold "/", bottom-nav taps to /activities, /peki, /import, /settings, /progress
//       sw-first      fresh context with the service worker allowed: FCP/LCP and time until the
//                     precache finished (navigator.serviceWorker.ready), requests of the worker
//       sw-nav        same context once the worker controls the page: the bottom-nav taps of lazy-nav
//                     (the usual case after the first visit; chunks come from the precache)
// "transfer" is the encoded (gzip) body plus header bytes reported by the DevTools protocol.
// Caching: --cache=revalidate mirrors the old vercel.json (assets: max-age=0, must-revalidate + ETag),
//          --cache=immutable mirrors the 7.2c vercel.json (/assets/*: max-age=1 year, immutable; a missing
//          /assets file is a 404 instead of index.html). HTML, sw.js and the manifest are always no-cache.
// No real credentials are used or printed; every request outside 127.0.0.1 fails to resolve.
// Usage: node tests/tools/perf-compare.mjs [--root=<checkout>] [--runs=7] [--cache=immutable|revalidate]
//                                          [--profiles=fast,slow] [--label=after] [--json=out.json]
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const toolRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const args = Object.fromEntries(process.argv.slice(2).map((arg) => arg.replace(/^--/, "").split("=")).map(([key, value]) => [key, value ?? true]));
const ROOT = resolve(args.root ?? toolRoot);
const RUNS = Number(args.runs ?? 7);
const CACHE = args.cache ?? "immutable";
const PROFILES = String(args.profiles ?? "fast,slow").split(",");
const ORIGIN = "http://127.0.0.1:4797";
const work = mkdtempSync(join(tmpdir(), "mylvl-perf-compare-"));

// ---------- build + static analysis ----------
function build() {
  const outDir = join(work, "dist");
  const env = { ...process.env, VITE_SUPABASE_URL: ORIGIN, VITE_SUPABASE_PUBLISHABLE_KEY: "perf-dummy-publishable-key" };
  delete env.VITE_SUPABASE_ANON_KEY;
  delete env.VERCEL_GIT_COMMIT_SHA;
  const started = performance.now();
  const result = spawnSync(process.execPath, [join(ROOT, "node_modules/vite/bin/vite.js"), "build", "--outDir", outDir, "--emptyOutDir", "--logLevel", "error"], { cwd: ROOT, env, stdio: ["ignore", "ignore", "inherit"] });
  if (result.status !== 0) throw new Error("build failed");
  return { outDir, buildSeconds: +((performance.now() - started) / 1000).toFixed(1) };
}

const gz = (bytes) => gzipSync(bytes, { level: 9 }).length;
function analyse(outDir) {
  const sizeOf = (file) => { const bytes = readFileSync(join(outDir, file)); return { file, raw: bytes.length, gzip: gz(bytes) }; };
  const assets = readdirSync(join(outDir, "assets")).filter((file) => /\.(js|css)$/.test(file)).map((file) => sizeOf("assets/" + file));
  const html = readFileSync(join(outDir, "index.html"), "utf8");
  // Static import closure: what the browser must fetch before the app can start (no dynamic imports).
  const initial = new Set();
  // Phase 7.2d (review P3): the default language catalog (de-CH) is preloaded by the inline script of
  // index.html (Phase 7.2c), not by a src/href, and must be counted automatically. Builds before 7.2c have
  // no such script; their catalog is part of the entry closure anyway.
  const queue = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"|"de-CH":"(assets\/[^"]+\.js)"/g)].map((match) => match[1] ?? match[2]);
  while (queue.length) {
    const file = queue.shift();
    if (initial.has(file)) continue;
    initial.add(file);
    if (!file.endsWith(".js")) continue;
    const code = readFileSync(join(outDir, file), "utf8");
    // Only top-level static imports, e.g. import{a as b}from"./chunk.js" / import"./chunk.js"; not import("./x.js").
    for (const match of code.matchAll(/(?:^|[;\n}])\s*import\s*(?:[\w$*{}\s,]+from\s*)?["']\.\/([^"']+\.js)["']/g)) queue.push("assets/" + match[1]);
  }
  const sum = (list) => list.reduce((total, item) => ({ raw: total.raw + item.raw, gzip: total.gzip + item.gzip }), { raw: 0, gzip: 0 });
  const initialAssets = assets.filter((item) => initial.has(item.file));
  const sw = existsSync(join(outDir, "sw.js")) ? readFileSync(join(outDir, "sw.js"), "utf8") : "";
  const precache = [...sw.matchAll(/url:"([^"]+)"/g)].map((match) => match[1]).filter((url) => existsSync(join(outDir, url)));
  return {
    chunks: assets.sort((a, b) => b.gzip - a.gzip),
    initialJs: sum(initialAssets.filter((item) => item.file.endsWith(".js"))),
    initialCss: sum(initialAssets.filter((item) => item.file.endsWith(".css"))),
    initialFiles: [...initial],
    allJs: sum(assets.filter((item) => item.file.endsWith(".js"))),
    allCss: sum(assets.filter((item) => item.file.endsWith(".css"))),
    jsChunks: assets.filter((item) => item.file.endsWith(".js")).length,
    precache: { entries: precache.length, ...sum(precache.map(sizeOf)) },
  };
}

// ---------- server (mirrors the Vercel headers of the chosen cache mode) ----------
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json" };
function serve(dir, port) {
  const server = createServer((req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    if (/^\/(auth|rest|functions|storage|realtime)\/v1\//.test(path)) { res.writeHead(401, { "content-type": "application/json" }); return res.end("{}"); }
    let file = join(dir, decodeURIComponent(path));
    const exists = file.startsWith(dir) && existsSync(file) && !statSync(file).isDirectory();
    if (!exists && CACHE === "immutable" && path.startsWith("/assets/")) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("not found"); }
    if (!exists) file = join(dir, "index.html");
    const body = readFileSync(file);
    const isAsset = path.startsWith("/assets/") && file !== join(dir, "index.html");
    const cacheControl = isAsset && CACHE === "immutable" ? "public, max-age=31536000, immutable" : "public, max-age=0, must-revalidate";
    const etag = `"${createHash("sha1").update(body).digest("hex")}"`;
    if (req.headers["if-none-match"] === etag) { res.writeHead(304, { etag, "cache-control": cacheControl }); return res.end(); }
    const compress = /gzip/.test(req.headers["accept-encoding"] ?? "") && /\.(html|js|css|svg|json|webmanifest)$/.test(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream", "cache-control": cacheControl, etag, ...(compress ? { "content-encoding": "gzip" } : {}) });
    res.end(compress ? gzipSync(body) : body);
  });
  return new Promise((resolveListen) => server.listen(port, "127.0.0.1", () => resolveListen(server)));
}

// ---------- browser measurements ----------
const HEADING = ".content-wrap h1";
async function preparePage(context, profile) {
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  if (profile === "slow") {
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  }
  const traffic = { requests: 0, bytes: 0, jsBytes: 0, cached: 0, reset() { this.requests = 0; this.bytes = 0; this.jsBytes = 0; this.cached = 0; } };
  const types = new Map();
  cdp.on("Network.requestWillBeSent", (event) => { if (!event.request.url.startsWith("data:")) traffic.requests += 1; });
  cdp.on("Network.responseReceived", (event) => { types.set(event.requestId, event.type); if (event.response.fromDiskCache || event.response.fromServiceWorker || event.response.status === 304) traffic.cached += 1; });
  cdp.on("Network.loadingFinished", (event) => { traffic.bytes += event.encodedDataLength; if (types.get(event.requestId) === "Script") traffic.jsBytes += event.encodedDataLength; });
  await page.addInitScript(() => {
    window.__lcp = 0;
    new PerformanceObserver((list) => { for (const entry of list.getEntries()) window.__lcp = entry.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
  });
  return { page, cdp, traffic };
}

async function heapMb(cdp) {
  await cdp.send("HeapProfiler.collectGarbage");
  const { usedSize } = await cdp.send("Runtime.getHeapUsage");
  return usedSize / 1048576;
}

async function loadMetrics(page, path, traffic, cdp) {
  traffic.reset();
  await page.goto(ORIGIN + path, { waitUntil: "load", timeout: 120_000 });
  await page.waitForSelector("nav.mobile-nav", { timeout: 120_000 });
  await page.waitForSelector(HEADING, { timeout: 120_000 });
  const readyMs = await page.evaluate(() => performance.now());
  await page.waitForTimeout(400);
  const metrics = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    return { fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? NaN, lcp: window.__lcp, dcl: nav.domContentLoadedEventEnd, load: nav.loadEventEnd };
  });
  return { ...metrics, ready: readyMs, requests: traffic.requests, transferKb: traffic.bytes / 1024, jsTransferKb: traffic.jsBytes / 1024, cachedResponses: traffic.cached, heapMb: await heapMb(cdp) };
}

const LAZY_TARGETS = ["/activities", "/peki", "/import", "/settings", "/progress"];
async function lazyNavigation(page, traffic) {
  const result = {};
  for (const target of LAZY_TARGETS) {
    const previous = await page.$(HEADING);
    traffic.reset();
    const started = await page.evaluate(() => performance.now());
    if (await page.$(`nav.mobile-nav a[href="${target}"]`)) await page.click(`nav.mobile-nav a[href="${target}"]`, { noWaitAfter: true });
    // /progress is not in the bottom bar: navigate in-app through the router, as the sidebar link does.
    else await page.evaluate((to) => { window.history.pushState({}, "", to); window.dispatchEvent(new PopStateEvent("popstate")); }, target);
    await page.waitForFunction((prev) => { const heading = document.querySelector(".content-wrap h1"); return heading && heading !== prev; }, previous, { timeout: 120_000, polling: 16 });
    const ended = await page.evaluate(() => performance.now());
    await page.waitForTimeout(200);
    result[target] = { ms: ended - started, requests: traffic.requests, transferKb: traffic.bytes / 1024 };
  }
  return result;
}

async function swFirstVisit(browser, profile) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: "allow" });
  try {
    const { page, traffic } = await preparePage(context, profile);
    const swRequests = { count: 0 };
    context.on("request", (request) => { if (request.serviceWorker()) swRequests.count += 1; });
    traffic.reset();
    await page.goto(ORIGIN + "/", { waitUntil: "load", timeout: 120_000 });
    await page.waitForSelector(HEADING, { timeout: 120_000 });
    const swReadyMs = await page.evaluate(async () => { await navigator.serviceWorker.ready; return performance.now(); });
    const metrics = await page.evaluate(() => ({ fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? NaN, lcp: window.__lcp }));
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 120_000 });
    const navigation = await lazyNavigation(page, traffic);
    return { first: { ...metrics, swReady: swReadyMs, swRequests: swRequests.count }, navigation };
  } finally {
    await context.close();
  }
}

function stats(samples) {
  const keys = Object.keys(samples[0]).filter((key) => typeof samples[0][key] === "number");
  return Object.fromEntries(keys.map((key) => {
    const values = samples.map((sample) => sample[key]).filter(Number.isFinite).sort((a, b) => a - b);
    if (!values.length) return [key, null];
    const round = (value) => +value.toFixed(1);
    return [key, { median: round(values[Math.floor(values.length / 2)]), min: round(values[0]), max: round(values[values.length - 1]) }];
  }));
}

async function measure(dir) {
  const { chromium } = await import("playwright");
  const server = await serve(dir, Number(new URL(ORIGIN).port));
  const browser = await chromium.launch({ args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] });
  const out = {};
  try {
    for (const profile of PROFILES) {
      const samples = { coldHome: [], warmHome: [], deepPeki: [], deepImport: [], swFirst: [] };
      const lazy = Object.fromEntries(LAZY_TARGETS.map((target) => [target, []]));
      const swLazy = Object.fromEntries(LAZY_TARGETS.map((target) => [target, []]));
      for (let run = 0; run < RUNS; run += 1) {
        // Cold, then warm visit in the same context (service worker blocked: pure HTTP cache).
        let context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: "block" });
        let { page, cdp, traffic } = await preparePage(context, profile);
        samples.coldHome.push(await loadMetrics(page, "/", traffic, cdp));
        samples.warmHome.push(await loadMetrics(page, "/", traffic, cdp));
        const nav = await lazyNavigation(page, traffic);
        for (const target of LAZY_TARGETS) lazy[target].push(nav[target]);
        await context.close();
        for (const [key, path] of [["deepPeki", "/peki"], ["deepImport", "/import"]]) {
          context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, serviceWorkers: "block" });
          ({ page, cdp, traffic } = await preparePage(context, profile));
          samples[key].push(await loadMetrics(page, path, traffic, cdp));
          await context.close();
        }
        const sw = await swFirstVisit(browser, profile);
        samples.swFirst.push(sw.first);
        for (const target of LAZY_TARGETS) swLazy[target].push(sw.navigation[target]);
        process.stderr.write(`  ${profile} run ${run + 1}/${RUNS}\n`);
      }
      out[profile] = {
        coldHome: stats(samples.coldHome), warmHome: stats(samples.warmHome), deepLinkPeki: stats(samples.deepPeki), deepLinkImport: stats(samples.deepImport),
        lazyNavigation: Object.fromEntries(LAZY_TARGETS.map((target) => [target, stats(lazy[target])])), swFirstVisit: stats(samples.swFirst),
        swNavigation: Object.fromEntries(LAZY_TARGETS.map((target) => [target, stats(swLazy[target])])),
      };
    }
  } finally {
    await browser.close();
    server.close();
  }
  return out;
}

const kb = (bytes) => +(bytes / 1024).toFixed(1);
try {
  const head = spawnSync("git", ["rev-parse", "--short=12", "HEAD"], { cwd: ROOT, encoding: "utf8" }).stdout.trim();
  const dirty = spawnSync("git", ["status", "--porcelain", "--untracked-files=no"], { cwd: ROOT, encoding: "utf8" }).stdout.trim() !== "";
  const { outDir, buildSeconds } = build();
  const staticReport = analyse(outDir);
  process.stderr.write(`built ${head}${dirty ? "+dirty" : ""} in ${buildSeconds}s; measuring ${RUNS} runs × ${PROFILES.join("/")} (${CACHE})\n`);
  const browser = await measure(outDir);
  const report = {
    label: args.label ?? head, commit: head + (dirty ? "+uncommitted" : ""), measuredAt: new Date().toISOString(), node: process.version, runs: RUNS, cacheMode: CACHE, buildSeconds,
    static: {
      initialJsKb: kb(staticReport.initialJs.raw), initialJsGzipKb: kb(staticReport.initialJs.gzip), initialCssKb: kb(staticReport.initialCss.raw), initialCssGzipKb: kb(staticReport.initialCss.gzip),
      initialFiles: staticReport.initialFiles, allJsKb: kb(staticReport.allJs.raw), allJsGzipKb: kb(staticReport.allJs.gzip), allCssGzipKb: kb(staticReport.allCss.gzip), jsChunks: staticReport.jsChunks,
      precache: { entries: staticReport.precache.entries, rawKb: kb(staticReport.precache.raw), gzipKb: kb(staticReport.precache.gzip) },
      chunks: staticReport.chunks.map((item) => ({ file: item.file.replace(/^assets\//, ""), rawKb: kb(item.raw), gzipKb: kb(item.gzip) })),
    },
    browser,
  };
  console.log(JSON.stringify(report, null, 2));
  if (args.json) writeFileSync(resolve(args.json), JSON.stringify(report, null, 2) + "\n");
} finally {
  rmSync(work, { recursive: true, force: true });
}
