import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Architecture boundary check (Phase 7.2a, preparing audit finding P1-6).
// Inventories every import between the browser app (src/) and the Edge Functions
// (supabase/functions/) and compares it with tests/architectureBoundaries.allowlist.json.
// New edges fail; removed edges fail too, so the allowlist and docs/ARCHITECTURE_BOUNDARIES.md
// always describe the real state. src modules that end up in an Edge Function bundle must stay
// runtime-neutral (no React, DOM-only APIs, browser Supabase client or bare npm imports).

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const allowlist = JSON.parse(readFileSync(join(root, "tests/architectureBoundaries.allowlist.json"), "utf8"));
const SPECIFIER = /(?:^|[\s;])(?:import|export)\s[^"'`;]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|(?:^|[\s;])import\s*["']([^"']+)["']/gm;

function walk(dir) {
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
const functionFiles = walk(join(root, "supabase/functions"));
const inside = (path, dir) => rel(path).startsWith(dir + "/");

function crossEdges(files, targetDir) {
  return files.flatMap((file) => specifiers(file).map((specifier) => resolveImport(file, specifier))
    .filter((target) => target && inside(target, targetDir)).map((target) => `${rel(file)} -> ${rel(target)}`));
}

test("imports from Edge Functions into src/ match the documented allowlist", () => {
  assert.deepEqual([...new Set(crossEdges(functionFiles, "src"))].sort(), [...allowlist.functionsToSrc].sort());
});

test("imports from src/ into Edge Function code match the documented allowlist", () => {
  assert.deepEqual([...new Set(crossEdges(srcFiles, "supabase/functions"))].sort(), [...allowlist.srcToFunctions].sort());
});

test("src/ may only import the shared Edge Function layer, never a function entry point", () => {
  for (const edge of crossEdges(srcFiles, "supabase/functions")) assert.match(edge, / -> supabase\/functions\/_shared\//, edge);
});

// Transitive closure of src modules that Deno bundles into an Edge Function.
function edgeBundleSrcModules() {
  const seen = new Set();
  const stack = functionFiles.flatMap((file) => specifiers(file).map((specifier) => resolveImport(file, specifier)).filter((target) => target && inside(target, "src")));
  while (stack.length) {
    const file = stack.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const specifier of specifiers(file)) {
      const target = resolveImport(file, specifier);
      if (target && inside(target, "src")) stack.push(target);
    }
  }
  return [...seen];
}

test("the set of src modules bundled into Edge Functions is documented", () => {
  assert.deepEqual(edgeBundleSrcModules().map(rel).sort(), [...allowlist.srcModulesInEdgeBundles].sort());
});

test("src modules bundled into Edge Functions stay runtime-neutral", () => {
  for (const file of edgeBundleSrcModules()) {
    const name = rel(file);
    assert.ok(name.endsWith(".ts"), `${name}: no TSX/React components in Edge Function bundles`);
    for (const specifier of specifiers(file)) {
      assert.ok(specifier.startsWith("."), `${name}: bare import "${specifier}" is not resolvable by the Deno Edge runtime`);
      assert.doesNotMatch(specifier, /(^|\/)supabase(\.ts)?$|i18nProvider|\.tsx$/, `${name}: imports browser-only module ${specifier}`);
    }
  }
});

test("browser-only globals in Edge Function bundles are limited to documented exceptions", () => {
  const found = [];
  for (const file of edgeBundleSrcModules()) {
    const code = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    for (const global of ["window", "document", "localStorage", "sessionStorage", "navigator"]) {
      const declaredLocally = new RegExp(`(?:const|let|var)\\s+${global}\\b|[(,]\\s*${global}\\s*[,)=]`).test(code);
      if (!declaredLocally && new RegExp(`(?<![\\w.])${global}\\.[A-Za-z_$]`).test(code)) found.push(`${rel(file)}: ${global}`);
    }
  }
  assert.deepEqual(found.sort(), Object.keys(allowlist.browserGlobalsInEdgeBundles).sort());
});

test("the inventory parser sees multi-line and type-only imports", () => {
  const sample = `import {\n  a,\n  type B,\n} from "./x.ts";\nimport type { C } from "../y";\nexport { d } from "./z";\nconst m = await import("./w.ts");`;
  assert.deepEqual([...sample.matchAll(SPECIFIER)].map((match) => match[1] ?? match[2] ?? match[3]), ["./x.ts", "../y", "./z", "./w.ts"]);
});
