import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Code-splitting contracts (Phase 7.2c). The start bundle is the static import closure of src/main.tsx;
// pages, camera, OCR, Garmin, PEKI and the language catalogs must stay out of it (they are loaded with
// import()). Behaviour is covered by tests/e2e/lazy-loading.e2e.mjs; the measured sizes are documented
// in docs/PERFORMANCE_BASELINE.md.

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const rel = (path) => relative(root, path).split("\\").join("/");
const STATIC = /(?:^|[\s;])(?:import|export)\s(?!type\s)[^"'`;]*?from\s*["']([^"']+)["']|(?:^|[\s;])import\s*["']([^"']+)["']/gm;
const DYNAMIC = /import\s*\(\s*["']([^"']+)["']\s*\)/g;
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const source = (path) => strip(readFileSync(join(root, path), "utf8"));
function resolveImport(from, specifier) {
  if (!specifier.startsWith(".")) return null;
  const base = resolve(dirname(from), specifier);
  for (const candidate of [base, base + ".ts", base + ".tsx", join(base, "index.ts")]) if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  return null;
}
function staticClosure(entry) {
  const seen = new Set();
  const queue = [join(root, entry)];
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    if (!/\.(ts|tsx)$/.test(file)) continue;
    for (const match of strip(readFileSync(file, "utf8")).matchAll(STATIC)) {
      const target = resolveImport(file, match[1] ?? match[2]);
      if (target) queue.push(target);
    }
  }
  return [...seen].map(rel);
}
function walk(dir) {
  return readdirSync(dir).flatMap((name) => { const path = join(dir, name); return statSync(path).isDirectory() ? walk(path) : /\.(ts|tsx)$/.test(name) ? [path] : []; });
}

test("the start bundle contains the shell and the overview, but no lazily loaded feature", () => {
  const closure = staticClosure("src/main.tsx");
  assert.ok(closure.includes("src/App.tsx") && closure.includes("src/pages/Dashboard.tsx") && closure.includes("src/app/AppShell.tsx"));
  const lazy = [/^src\/pages\/(?!Dashboard\.tsx)/, /^src\/features\/peki\//, /^src\/features\/camera\/(ExerciseCamera|NoseCounter)/, /^src\/features\/import\/screenshotOcr/,
    /^src\/features\/garmin\//, /^src\/i18n\/catalog/, /^src\/i18n\/pekiCopy/, /^src\/pages\/AuthPage\.tsx$/, /^shared\/domain\/peki\//];
  const leaked = closure.filter((file) => lazy.some((pattern) => pattern.test(file)));
  assert.deepEqual(leaked, [], "statically reachable from src/main.tsx: " + leaked.join(", "));
});

test("every lazily loaded page and counter is loaded through lazyRoute with import()", () => {
  const app = source("src/App.tsx");
  for (const page of ["./pages/ActivitiesPage", "./pages/AvatarPage", "./pages/ImportPage", "./features/peki/PekiPage", "./pages/ProgressPage", "./pages/SettingsPage", "./pages/AuthPage"]) {
    const name = page.split("/").pop();
    assert.ok(app.includes(`lazyRoute(() => importChunk("${name}", () => import("${page}"))`), page);
  }
  assert.match(app, /<Suspense fallback=\{<PageLoading \/>\}>/);
  assert.match(app, /<PageErrorBoundary key=\{scope\.generation\} resetKey=\{pathname\}>\s*<Suspense/, "the per-session boundary (7.2b) wraps the lazy pages");
  const modal = source("src/components/ActivityModal.tsx");
  assert.ok(modal.includes('lazyRoute(() => importChunk("ExerciseCamera", () => import("../features/camera/ExerciseCamera"))'));
  assert.ok(modal.includes('lazyRoute(() => importChunk("NoseCounter", () => import("../features/camera/NoseCounter"))'));
  // A retry re-imports only same-origin chunks under /assets/ (browsers may cache a failed module URL).
  const importChunk = source("src/app/importChunk.ts");
  assert.match(importChunk, /url\.origin === location\.origin && url\.pathname\.startsWith\("\/assets\/"\)/);
});

test("language catalogs are loaded only through loadCatalog(); the test helper never reaches the app", () => {
  const references = walk(join(root, "src")).flatMap((file) => {
    const text = strip(readFileSync(file, "utf8"));
    return [...text.matchAll(STATIC), ...text.matchAll(DYNAMIC)].map((match) => match[1] ?? match[2])
      .filter((specifier) => /i18n\/catalog|\.\/catalog|i18n\/catalogs|\.\/catalogs/.test(specifier)).map((specifier) => `${rel(file)} -> ${specifier}`);
  });
  assert.deepEqual(references.sort(), [
    "src/i18n/catalogs.ts -> ./catalog.de-CH.ts", "src/i18n/catalogs.ts -> ./catalog.en.ts",
    "src/i18n/i18n.ts -> ./catalog.de-CH.ts", "src/i18n/i18n.ts -> ./catalog.en.ts",
  ].sort());
  const i18n = source("src/i18n/i18n.ts");
  assert.match(i18n, /importChunk\("catalog\.de-CH", \(\) => import\("\.\/catalog\.de-CH\.ts"\)\)/);
  assert.match(i18n, /importChunk\("catalog\.en", \(\) => import\("\.\/catalog\.en\.ts"\)\)/);
  assert.match(i18n, /import type \{ TranslationKey \} from "\.\/catalog\.de-CH\.ts"/, "only the type comes from the German catalog");
  assert.match(source("src/i18n/catalog.en.ts"), /^import type \{/m, "the English catalog has no runtime import");
  const pekiCopyUsers = walk(join(root, "src")).filter((file) => /i18n\/pekiCopy/.test(readFileSync(file, "utf8"))).map(rel).sort();
  assert.deepEqual(pekiCopyUsers, ["src/features/peki/PekiAdaptivePreview.tsx", "src/features/peki/PekiPage.tsx", "src/features/peki/PekiWeekOverview.tsx", "src/features/peki/homePlanSummary.ts", "src/features/peki/planChangeDetails.ts"]);
  const trainingCopyUsers = walk(join(root, "src")).filter((file) => /i18n\/pekiTrainingCopy/.test(readFileSync(file, "utf8"))).map(rel);
  assert.ok(trainingCopyUsers.length > 0 && trainingCopyUsers.every((file) => file.startsWith("src/features/peki/")), "the training texts ship with the PEKI chunk");
  assert.ok(!staticClosure("src/main.tsx").includes("src/i18n/pekiTrainingCopy.ts"), "and stay out of the start bundle");
});

test("the saved language is loaded before the first render and preloaded by index.html", () => {
  const main = source("src/main.tsx");
  assert.ok(main.indexOf("await loadCatalog(locale)") < main.indexOf(".render("), "catalog before render");
  assert.ok(main.indexOf("preloadRouteChunk(window.location.pathname)") < main.indexOf("await loadCatalog(locale)"), "a deep-linked page loads in parallel with the catalog");
  const vite = source("vite.config.ts");
  assert.match(vite, /localStorage\.getItem\("mylvl\.locale"\)/, "same storage key as src/i18n/i18n.ts");
  assert.match(source("src/i18n/i18n.ts"), /const STORAGE_KEY = "mylvl\.locale"/);
  assert.match(vite, /k\.rel="modulepreload"/);
  assert.match(vite, /throw new Error\("Language catalog chunks not found/, "the build fails instead of shipping without the preload");
});

test("Vercel caches hashed assets immutably and never answers a missing asset with the HTML page", () => {
  const config = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8"));
  const assets = config.headers.find((entry) => entry.source === "/assets/(.*)");
  assert.equal(assets?.headers.find((header) => header.key === "Cache-Control")?.value, "public, max-age=31536000, immutable");
  assert.deepEqual(config.rewrites, [{ source: "/((?!assets/).*)", destination: "/" }]);
  const rewrite = new RegExp("^" + config.rewrites[0].source + "$");
  for (const path of ["/", "/peki", "/settings", "/import", "/auth/callback"]) assert.ok(rewrite.test(path), path + " is an app route");
  assert.ok(!rewrite.test("/assets/PekiPage-0ld0ld00.js"), "a missing chunk is a 404, not index.html");
  // Nothing else gets a long-lived cache: no private data or API answers are cached by these rules.
  const longLived = config.headers.filter((entry) => entry.headers.some((header) => /max-age=[1-9]/.test(header.value)));
  assert.deepEqual(longLived.map((entry) => entry.source), ["/assets/(.*)"]);
  assert.equal(config.git.deploymentEnabled["**"], false, "previews stay disabled");
});

test("the service worker precaches every chunk and is registered after the first screen", () => {
  const vite = source("vite.config.ts");
  assert.match(vite, /globPatterns: \["\*\*\/\*\.\{js,css,html,svg,png,webp,woff2\}"\]/, "all chunks incl. lazy pages, both languages and the character art work offline");
  assert.doesNotMatch(vite, /supabase\.co|\/rest\/v1|\/auth\/v1|\/functions\/v1/, "no runtime caching of API answers");
  const main = source("src/main.tsx");
  assert.match(main, /registerSW\(\{\s*immediate:\s*true/);
  assert.ok(main.indexOf("registerServiceWorkerWhenIdle();") > main.indexOf(".render("), "registered after the first render");
  assert.match(main, /addEventListener\("load", schedule, \{ once: true \}\)/);
});

test("both performance tools count the preloaded default language catalog as part of the start", () => {
  // Phase 7.2d (review P3): the catalog is preloaded by the inline script `var f={"de-CH":"assets/…"}` that
  // vite.config.ts writes into index.html; a measurement that only follows src/href misses it.
  const html = `<script>(function(){var f=${JSON.stringify({ "de-CH": "assets/catalog.de-CH-AbCdEf12.js", en: "assets/catalog.en-XyZ98765.js" })}[l]})()</script>`
    + `<script type="module" crossorigin src="/assets/index-Q1w2E3r4.js"></script>`;
  for (const tool of ["tests/tools/perf-compare.mjs", "tests/tools/perf-baseline.mjs"]) {
    const regexSource = /matchAll\((\/\(\?:src\|href\)[^\n]*?\/g)\)/.exec(source(tool))?.[1];
    assert.ok(regexSource, `${tool}: start-file pattern found`);
    const pattern = new Function(`return ${regexSource};`)();
    const files = [...html.matchAll(pattern)].map((match) => match[1] ?? match[2]);
    assert.deepEqual(files, ["assets/catalog.de-CH-AbCdEf12.js", "assets/index-Q1w2E3r4.js"], tool);
  }
  assert.match(source("vite.config.ts"), /var f=\$\{JSON\.stringify\(files\)\}/, "the format the tools read");
});
