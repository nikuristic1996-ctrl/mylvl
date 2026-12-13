import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Architecture boundary check (Phase 7.2a inventory, Phase 7.2b target structure, audit finding P1-6).
//
//   shared/domain/      runtime-neutral business rules (activity, exp, camera, peki); imports only itself
//   src/                React app; may import shared/domain, never supabase/functions
//   supabase/functions/ Deno handlers; may import shared/domain and their own _shared/, never src
//
// Exceptions must be listed in tests/architectureBoundaries.allowlist.json (empty since Phase 7.2b) and in
// docs/ARCHITECTURE_BOUNDARIES.md. New or removed edges fail, so both always describe the real state.

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const allowlist = JSON.parse(readFileSync(join(root, "tests/architectureBoundaries.allowlist.json"), "utf8"));
const SPECIFIER = /(?:^|[\s;])(?:import|export)\s[^"'`;]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|(?:^|[\s;])import\s*["']([^"']+)["']/gm;

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.(ts|tsx|mts)$/.test(name) && !name.endsWith(".d.ts") ? [path] : [];
  });
}
const rel = (path) => relative(root, path).split("\\").join("/");
function specifiers(file) {
  const text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  return [...text.matchAll(SPECIFIER)].map((match) => match[1] ?? match[2] ?? match[3]);
}
function resolveImport(from, specifier) {
  if (!specifier.startsWith(".")) return null;
  const base = resolve(dirname(from), specifier);
  for (const candidate of [base, base + ".ts", base + ".tsx", join(base, "index.ts")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return base;
}

const srcFiles = walk(join(root, "src"));
const sharedFiles = walk(join(root, "shared"));
const functionFiles = walk(join(root, "supabase/functions"));
const inside = (path, dir) => rel(path).startsWith(dir + "/");

function crossEdges(files, targetDir) {
  return files.flatMap((file) => specifiers(file).map((specifier) => resolveImport(file, specifier))
    .filter((target) => target && inside(target, targetDir)).map((target) => `${rel(file)} -> ${rel(target)}`));
}

test("Edge Functions never import the browser app (src/)", () => {
  assert.deepEqual([...new Set(crossEdges(functionFiles, "src"))].sort(), [...allowlist.functionsToSrc].sort());
});

test("the browser app never imports Edge Function code (supabase/functions/)", () => {
  assert.deepEqual([...new Set(crossEdges(srcFiles, "supabase/functions"))].sort(), [...allowlist.srcToFunctions].sort());
});

test("shared/domain imports only shared/domain, with explicit .ts specifiers", () => {
  const violations = [];
  for (const file of sharedFiles) {
    for (const specifier of specifiers(file)) {
      const target = resolveImport(file, specifier);
      if (!target) violations.push(`${rel(file)}: bare import "${specifier}" (not resolvable by Deno, not runtime-neutral)`);
      else if (!inside(target, "shared/domain")) violations.push(`${rel(file)} -> ${rel(target)}`);
      else if (!specifier.endsWith(".ts")) violations.push(`${rel(file)}: "${specifier}" needs an explicit .ts extension for Deno`);
    }
  }
  assert.deepEqual(violations, []);
});

test("shared/domain contains only plain TypeScript modules (no TSX, React or JSX)", () => {
  for (const file of sharedFiles) assert.ok(rel(file).endsWith(".ts"), `${rel(file)}: no TSX in shared/domain`);
  assert.ok(sharedFiles.length > 0, "shared/domain exists");
});

test("shared/domain uses no browser, Deno or Node host globals", () => {
  const found = [];
  for (const file of sharedFiles) {
    const code = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    for (const global of ["window", "document", "localStorage", "sessionStorage", "navigator", "Deno", "process", "Buffer"]) {
      const declaredLocally = new RegExp(`(?:const|let|var)\\s+${global}\\b|[(,]\\s*${global}\\s*[,)=]`).test(code);
      if (!declaredLocally && new RegExp(`(?<![\\w.])${global}\\.[A-Za-z_$]`).test(code)) found.push(`${rel(file)}: ${global}`);
    }
  }
  assert.deepEqual(found.sort(), Object.keys(allowlist.hostGlobalsInSharedDomain).sort());
});

// Transitive closure of local modules that Deno bundles into the Edge Functions.
function edgeBundleModules() {
  const seen = new Set();
  const stack = [...functionFiles];
  while (stack.length) {
    const file = stack.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const specifier of specifiers(file)) {
      const target = resolveImport(file, specifier);
      if (target && existsSync(target)) stack.push(target);
    }
  }
  return [...seen];
}

test("Edge Function bundles contain only supabase/functions and shared/domain modules", () => {
  const outside = edgeBundleModules().map(rel).filter((name) => !name.startsWith("supabase/functions/") && !name.startsWith("shared/domain/"));
  assert.deepEqual(outside, []);
});

test("the set of shared/domain modules bundled into Edge Functions is documented", () => {
  assert.deepEqual(edgeBundleModules().map(rel).filter((name) => name.startsWith("shared/domain/")).sort(), [...allowlist.sharedModulesInEdgeBundles].sort());
});

test("browser-only modules are never reachable from shared/domain or an Edge Function", () => {
  for (const file of edgeBundleModules()) {
    for (const specifier of specifiers(file)) assert.doesNotMatch(specifier, /i18nProvider|\.tsx$|(^|\/)src\//, `${rel(file)} imports ${specifier}`);
  }
});

test("the inventory parser sees multi-line and type-only imports", () => {
  const sample = `import {\n  a,\n  type B,\n} from "./x.ts";\nimport type { C } from "../y";\nexport { d } from "./z";\nconst m = await import("./w.ts");`;
  assert.deepEqual([...sample.matchAll(SPECIFIER)].map((match) => match[1] ?? match[2] ?? match[3]), ["./x.ts", "../y", "./z", "./w.ts"]);
});

test("CI packages every Edge Function with the deploying CLI version, without deploying (Phase 7.2b review)", () => {
  const ci = readFileSync(new URL("../.github/workflows/phase6-camera.yml", import.meta.url), "utf8");
  const deploy = readFileSync(new URL("../.github/workflows/garmin-edge-deploy.yml", import.meta.url), "utf8");
  const tool = readFileSync(new URL("./tools/edge-packaging-check.mjs", import.meta.url), "utf8");
  const deployVersion = /setup-cli@[0-9a-f]{40}[^\n]*\n\s+with:\n\s+version:\s*([\d.]+)/.exec(deploy)?.[1];
  assert.ok(deployVersion, "the deploy workflow pins a Supabase CLI version");
  assert.match(ci, new RegExp(`version: ${deployVersion.replace(/\./g, "\\.")}\\n\\s+- name: Package all Edge Functions`), "CI packages with the same CLI version");
  assert.match(ci, /node tests\/tools\/edge-packaging-check\.mjs --cli supabase --deno deno/);
  for (const name of ["award-activity", "garmin-personal", "peki-adaptive"]) assert.ok(tool.includes(`"${name}"`), `${name} is packaged`);
  // Never a real deployment: local capture server, dummy token and project ref, no secrets in the step.
  assert.match(tool, /api_url: \$\{apiUrl\}/);
  assert.match(tool, /const FAKE_TOKEN = "sbp_" \+ "0"\.repeat\(40\)/);
  assert.match(tool, /res\.writeHead\(req\.method === "GET" \? 404 : 400/);
  assert.doesNotMatch(tool, /frkkkzzippiaklonpkuw|SUPABASE_ACCESS_TOKEN: process\.env/);
  const step = ci.slice(ci.indexOf("- name: Package all Edge Functions"), ci.indexOf("- name:", ci.indexOf("- name: Package all Edge Functions") + 5));
  assert.doesNotMatch(step, /secrets\.|SUPABASE_ACCESS_TOKEN/);
});
