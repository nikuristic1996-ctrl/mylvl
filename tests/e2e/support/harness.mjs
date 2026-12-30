// Shared harness for the simulated browser behaviour tests in tests/e2e/.
// Serves the production build (built by tests/e2e/run.mjs with a dummy, local-only Supabase
// URL) on the same origin as the Supabase test double, and launches Chromium with every
// external host blocked. No real backend, camera, account or production data is involved.
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createSupabaseDouble, fakeSession } from "./supabaseDouble.mjs";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
export const E2E_PORT = Number(process.env.MYLVL_E2E_PORT ?? 4799);
export const E2E_ORIGIN = `http://127.0.0.1:${E2E_PORT}`;
export const DIST = process.env.MYLVL_E2E_DIST ?? join(ROOT, "node_modules/.cache/mylvl-e2e/dist");
/** supabase-js stores the session under sb-<first hostname label>-auth-token. */
export const AUTH_STORAGE_KEY = "sb-127-auth-token";

let chromium;
try { ({ chromium } = await import("playwright")); } catch { chromium = undefined; }
const systemChromium = ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome"].find((path) => existsSync(path));
const browserAvailable = Boolean(chromium || systemChromium);
export const skipReason = !browserAvailable ? "Chromium is not installed"
  : !existsSync(join(DIST, "index.html")) ? "E2E build missing: run `npm run test:e2e`" : false;

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain" };

export async function startApp() {
  const double = createSupabaseDouble();
  let anonymousFixtureSequence = 0;
  /** Optional per-path body overrides, e.g. a changed sw.js for the PWA update test. */
  const overrides = new Map();
  const server = createServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", async () => {
      try {
        const url = new URL(req.url, E2E_ORIGIN);
        if (await double.handle(req, res, url, Buffer.concat(chunks).toString())) return;
        const override = overrides.get(url.pathname);
        if (override !== undefined) {
          res.writeHead(200, { "content-type": MIME[extname(url.pathname)] ?? "application/octet-stream", "cache-control": "no-store" });
          return res.end(override);
        }
        let file = join(DIST, decodeURIComponent(url.pathname));
        const missing = !file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory();
        // Like vercel.json (Phase 7.2c): a missing hashed asset is a 404, never the HTML page.
        if (missing && url.pathname.startsWith("/assets/")) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("not found"); }
        if (missing) file = join(DIST, "index.html"); // SPA fallback
        res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
        res.end(readFileSync(file));
      } catch (error) {
        res.writeHead(500, { "content-type": "text/plain" });
        res.end(String(error));
      }
    });
  });
  await new Promise((resolveListen, reject) => { server.once("error", reject); server.listen(E2E_PORT, "127.0.0.1", resolveListen); });
  const playwrightBinary = chromium?.executablePath();
  const browser = await chromium.launch({ ...(systemChromium && (!playwrightBinary || !existsSync(playwrightBinary)) ? { executablePath: systemChromium } : {}), args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--no-sandbox"] });
  const contexts = [];

  async function newContext({ user, locale = "en", viewport = { width: 1280, height: 900 }, serviceWorkers = "block", isMobile = false, hasTouch = false, timezoneId } = {}) {
    // App-page E2E cases use a fresh synthetic authenticated identity unless they explicitly request
    // `user: null`. This keeps the production auth gate real while avoiding any sign-in bypass flag.
    const account = user === undefined ? double.addUser({ email: `e2e-fixture-${++anonymousFixtureSequence}@example.test` }) : user;
    const context = await browser.newContext({ baseURL: E2E_ORIGIN, viewport, serviceWorkers, isMobile, hasTouch, locale: locale === "en" ? "en-GB" : "de-CH", ...(timezoneId ? { timezoneId } : {}) });
    contexts.push(context);
    // Nothing may leave the machine: only the local origin is reachable.
    await context.route((url) => url.origin !== E2E_ORIGIN, (route) => route.abort("blockedbyclient"));
    await context.addInitScript(({ key, session, locale: appLocale }) => {
      // Seed once per browser context (not per tab): a second tab must see what the first tab stored,
      // e.g. a sign-out or another account's sign-in.
      // New tabs start on about:blank (opaque origin, no localStorage); seed only the app's own origin.
      if (location.protocol !== "http:") return;
      if (localStorage.getItem("__e2e_seeded")) return;
      localStorage.setItem("__e2e_seeded", "1");
      localStorage.setItem("mylvl.locale", appLocale);
      if (session) localStorage.setItem(key, JSON.stringify(session)); else localStorage.removeItem(key);
    }, { key: AUTH_STORAGE_KEY, session: account ? fakeSession(account) : null, locale: locale === "en" ? "en" : "de-CH" });
    return context;
  }

  async function close() {
    for (const context of contexts) await context.close().catch(() => {});
    await browser.close();
    await new Promise((resolveClose) => server.close(resolveClose));
  }

  return { double, overrides, browser, newContext, close, origin: E2E_ORIGIN };
}

/** Requests of the app to the double, filtered by path. */
export const callsTo = (double, path) => double.requests.filter((item) => item.path === path);

/** Serves a CDN module (MediaPipe/Tesseract) from a local fake, everything else stays blocked. */
export async function fakeCdnModule(context, pattern, body) {
  await context.route(pattern, (route) => route.fulfill({ status: 200, body, headers: { "content-type": "application/javascript", "access-control-allow-origin": "*" } }));
}

export async function waitFor(predicate, { timeout = 10_000, interval = 50, message = "condition" } = {}) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (await predicate()) return; await new Promise((r) => setTimeout(r, interval)); }
  throw new Error(`Timed out waiting for ${message}`);
}

/**
 * Calendar day `offsetDays` from today in Europe/Zurich, the day the app calls "today" (Phase 9.5c: previously the
 * UTC date, which is already tomorrow in Zurich between 23:00 and 00:00 UTC and made date tests fail in that hour).
 */
export const localDay = (offsetDays = 0) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(Date.now()).map((part) => [part.type, part.value]));
  return new Date(Date.parse(`${parts.year}-${parts.month}-${parts.day}T12:00:00Z`) + offsetDays * 86_400_000).toISOString().slice(0, 10);
};

/**
 * Deterministic test time (Phase 9.5c). `zurichNoonAnchor()` is 12:00 Europe/Zurich of the most recent noon that has
 * already passed: always in the past (the fake session stays valid) and twelve hours away from the Zurich
 * midnight, so "today", "this week" and "minutes ago" mean the same Zurich day in Node and in the browser whenever
 * the suite runs. Pin a browser context to it with `pinClock(context, anchor)` and derive seeded timestamps from
 * the same anchor. `Date.now()` stays fixed in the page; timers keep running.
 */
const zurichWall = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
function zurichNoonOf(day) {
  const guess = Date.parse(`${day}T12:00:00Z`);
  const parts = Object.fromEntries(zurichWall.formatToParts(guess).map((part) => [part.type, part.value]));
  const wallAsUtc = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`);
  return guess - (wallAsUtc - guess);
}
export function zurichNoonAnchor(now = Date.now()) {
  const parts = Object.fromEntries(zurichWall.formatToParts(now).map((part) => [part.type, part.value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  const noon = zurichNoonOf(today);
  if (noon <= now) return noon;
  const yesterday = new Date(Date.parse(`${today}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  return zurichNoonOf(yesterday);
}
export async function pinClock(context, anchor) {
  await context.clock.setFixedTime(new Date(anchor));
  return context;
}

/** Phase 9.5d: opens the folded activity filters (type, source, period) once; a no-op when they are open. */
export async function openActivityFilters(page) {
  const toggle = page.getByTestId("activity-filter-toggle");
  await toggle.waitFor();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await page.getByTestId("activity-filters").waitFor();
}
