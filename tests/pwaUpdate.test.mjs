import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { readFileSync } from "node:fs";
import { appSourceFiles, readAppSource, SESSION_TOKEN_MODULE } from "./support/appSource.mjs";

const [viteConfig, mainEntry, appSource, vercelConfig, viteEnv] = await Promise.all([
  readFile(new URL("../vite.config.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/main.tsx", import.meta.url), "utf8"),
  Promise.resolve(readAppSource()),
  readFile(new URL("../vercel.json", import.meta.url), "utf8"),
  readFile(new URL("../src/vite-env.d.ts", import.meta.url), "utf8"),
]);

test("PWA keeps offline support and prompts safely for new versions", () => {
  assert.ok(viteConfig.includes('registerType: "prompt"'));
  assert.ok(viteConfig.includes('cleanupOutdatedCaches: true'));
  assert.ok(viteConfig.includes('navigateFallback: "index.html"'));
  assert.match(mainEntry, /registerSW\(\{\s*immediate:\s*true/);
  assert.match(mainEntry, /registration\?\.update\(\)/);
  assert.ok(mainEntry.includes("mylvl:pwa-update-apply"));
  assert.ok(appSource.includes("mylvl:pwa-update-ready"));
  assert.ok(appSource.includes("A new MYLVL version is available"));
});

test("Vercel revalidates the app shell and service worker scripts", () => {
  const config = JSON.parse(vercelConfig);
  const headersBySource = new Map(config.headers.map((entry) => [entry.source, entry.headers]));
  for (const source of ["/index.html", "/sw.js", "/workbox-(.*).js", "/manifest.webmanifest"]) {
    const cacheControl = headersBySource.get(source)?.find((header) => header.key.toLowerCase() === "cache-control")?.value;
    assert.equal(cacheControl, "no-cache, max-age=0, must-revalidate", source + " must revalidate");
  }
});

test("build diagnostics include the Vercel Git commit while retaining the installable PWA", () => {
  assert.match(viteConfig, /VERCEL_GIT_COMMIT_SHA/);
  assert.match(viteConfig, /__MYLVL_BUILD_COMMIT__/);
  assert.match(viteEnv, /declare const __MYLVL_BUILD_COMMIT__: string/);
  assert.match(viteConfig, /display:\s*["']standalone["']/);
});

test("mobile OCR diagnostics expose version, platform, dimensions, parsed fields, errors, and copy without credentials", () => {
  assert.match(appSource, /Mobile OCR diagnostics/);
  assert.match(appSource, /Copy diagnostics/);
  assert.match(appSource, /sourceDimensions/);
  assert.match(appSource, /processedDimensions/);
  assert.match(appSource, /Extracted distance/);
  assert.match(appSource, /Raw OCR text/);
  assert.match(appSource, /navigator\.userAgent/);
  // Every module except the single session-scope module is credential-free (7.2a checked App.tsx only).
  assert.doesNotMatch(readAppSource({ exclude: [SESSION_TOKEN_MODULE] }), /service_role|access_token|refresh_token/);
});

test("only the session-scope module reads the access token, and it never logs, stores or exposes it", () => {
  const scopeSource = readFileSync(new URL("../src/" + SESSION_TOKEN_MODULE, import.meta.url), "utf8");
  assert.doesNotMatch(scopeSource, /service_role|refresh_token/);
  assert.doesNotMatch(scopeSource, /console\.|localStorage|sessionStorage|JSON\.stringify|fetch\(/);
  // The token leaves the module only as the Authorization header value of the same, verified session.
  assert.match(scopeSource, /session\.user\.id !== scope\.userId/);
  // The token's own claims must name the scope's user and session (not only the session object around it).
  assert.match(scopeSource, /token\.userId !== scope\.userId \|\| token\.sessionId !== scope\.sessionId/);
  assert.match(scopeSource, /return `Bearer \$\{session\.access_token\}`;/);
  assert.doesNotMatch(scopeSource, /accessToken|access_token\s*:/, "the scope object itself carries no token");
});

test("every authenticated Supabase request in the app carries the pinned token of its session scope", () => {
  // Direct calls are allowed only with an explicit, pinned Authorization header: `.setHeader("Authorization",
  // authorization)`, `headers: { Authorization: authorization }` or the `pinned(...)` wrapper of the cloud load.
  // Otherwise supabase-js would attach whatever session it holds when the request leaves, which may already
  // belong to another sign-in (Phase 7.2b review).
  const unpinned = [];
  for (const file of appSourceFiles().filter((name) => name !== SESSION_TOKEN_MODULE)) {
    const source = readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
    for (const match of source.matchAll(/\.(from\("|rpc\("|functions\.invoke\()/g)) {
      const end = source.indexOf(";", match.index);
      const statement = source.slice(Math.max(0, match.index - 40), end === -1 ? undefined : end);
      if (!/setHeader\("Authorization", authorization\)|headers: \{ Authorization: authorization \}|pinned\(/.test(statement)) {
        unpinned.push(file + ": " + source.slice(match.index, match.index + 60).split("\n")[0]);
      }
    }
  }
  assert.deepEqual(unpinned, []);
  const scopeSource = readFileSync(new URL("../src/" + SESSION_TOKEN_MODULE, import.meta.url), "utf8");
  assert.match(scopeSource, /client\.functions\.invoke<T>\(name, \{ body, headers: \{ Authorization: authorization \} \}\)/);
  assert.match(scopeSource, /if \(!client \|\| !authorization \|\| !isCurrentSessionScope\(scope\)\) throw new SessionChangedError\(\);/,
    "nothing is sent once the scope is no longer active");
});

test("temporary browser OCR test route and static page are removed", async () => {
  assert.doesNotMatch(appSource, /ocr-runtime-check|OcrRuntimeCheck/);
  await assert.rejects(readFile(new URL("../public/ocr-runtime-check.html", import.meta.url), "utf8"), { code: "ENOENT" });
});
