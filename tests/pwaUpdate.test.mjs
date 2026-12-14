import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { readFileSync } from "node:fs";
import { appSourceFiles, findUnpinnedSupabaseCalls, readAppSource, SESSION_TOKEN_MODULE } from "./support/appSource.mjs";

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
  // Phase 9.1a (Codex P2): the visible product name is "CP – Coach Peki" in both languages, also in the key
  // (the key is the English fallback text).
  const shell = readFileSync(new URL("../src/app/AppShell.tsx", import.meta.url), "utf8");
  assert.ok(shell.includes('t("A new version of CP – Coach Peki is available.")'));
  assert.doesNotMatch(shell, /MYLVL|mylvl version/i);
  const catalogs = ["en", "de-CH"].map((locale) => readFileSync(new URL(`../src/i18n/catalog.${locale}.ts`, import.meta.url), "utf8"));
  assert.ok(catalogs[0].includes('"A new version of CP – Coach Peki is available.": "A new version of CP – Coach Peki is available."'));
  assert.ok(catalogs[1].includes('"A new version of CP – Coach Peki is available.": "Eine neue Version von CP – Coach Peki ist verfügbar."'));
  for (const catalog of catalogs) assert.doesNotMatch(catalog, /A new MYLVL version/);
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
    for (const finding of findUnpinnedSupabaseCalls(source)) unpinned.push(file + ": " + finding);
  }
  assert.deepEqual(unpinned, []);
  // The cloud load's `pinned(...)` wrapper counts as pinned only because it sets the header itself.
  assert.match(readFileSync(new URL("../src/services/supabaseData.ts", import.meta.url), "utf8"),
    /const pinned = <Q extends \{ setHeader\(name: string, value: string\): unknown \}>\(query: Q\): Q => \{\n\s+query\.setHeader\("Authorization", authorization\);/);
  const scopeSource = readFileSync(new URL("../src/" + SESSION_TOKEN_MODULE, import.meta.url), "utf8");
  assert.match(scopeSource, /client\.functions\.invoke<T>\(name, \{ body, headers: \{ Authorization: authorization \} \}\)/);
  assert.match(scopeSource, /if \(!client \|\| !authorization \|\| !isCurrentSessionScope\(scope\)\) throw new SessionChangedError\(\);/,
    "nothing is sent once the scope is no longer active");
});

test("the request-pinning check itself catches unpinned calls in every syntax and accepts pinned ones", () => {
  // Phase 7.2d (review P2): the check used to see only `.from("…")` with double quotes and cut the statement
  // at the first semicolon. These synthetic snippets keep the checker honest.
  const unpinned = [
    `await client.from('activities').select("*");`,
    "await client.from(`activities`).select('*').eq('id', id);",
    "const table = 'activities'; await client.from(table).select('*');",
    `await supabase.rpc('peki_save_coach_state', { p_state: next });`,
    `await supabase.schema("public").from("profiles").select("id");`,
    `await client.functions.invoke("award-activity", { body: { a: 1 } });`,
    `await client.functions.invoke<Result>("peki-adaptive", { body });`,
    `await client.from("activities").select("id").setHeader("Authorization", someOtherToken);`,
    `await fetch(url + "/rest/v1/activities");`,
    `void requestForScope(owner, (client) => client.from("peki_adaptation_events").select("id"));`,
  ];
  for (const snippet of unpinned) assert.notDeepEqual(findUnpinnedSupabaseCalls(snippet), [], snippet);
  const pinned = [
    `await client.from("activities").select("a;b").eq("id", id)\n  .order("x").setHeader("Authorization", authorization);`,
    `await requireSupabase().functions.invoke("award-activity", {\n  headers: { Authorization: authorization },\n  body: { x: ";" },\n});`,
    `const [a, b] = await Promise.all([pinned(client.from("profiles").select("id")), pinned(client.rpc("get_my_progression_stats"))]);`,
    `void requestForScope(owner, (client, authorization) => client.from("peki_adaptation_events").select("id").setHeader("Authorization", authorization));`,
    `const items = Array.from(new Set(list)); const copy = Object.from ? 1 : 2;`,
  ];
  for (const snippet of pinned) assert.deepEqual(findUnpinnedSupabaseCalls(snippet), [], snippet);
});

test("temporary browser OCR test route and static page are removed", async () => {
  assert.doesNotMatch(appSource, /ocr-runtime-check|OcrRuntimeCheck/);
  await assert.rejects(readFile(new URL("../public/ocr-runtime-check.html", import.meta.url), "utf8"), { code: "ENOENT" });
});
