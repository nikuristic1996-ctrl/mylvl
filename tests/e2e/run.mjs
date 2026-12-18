// Runs the simulated browser behaviour tests (tests/e2e/*.e2e.mjs).
// 1. Builds the real app into node_modules/.cache/mylvl-e2e/dist with a local dummy Supabase
//    URL and a dummy, non-secret publishable key (the build never sees real credentials).
// 2. Runs the specs one after another with node:test (they share the fixed local port).
// Usage: npm run test:e2e [-- --skip-build] [-- <spec file> ...]
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { DIST, E2E_ORIGIN, ROOT } from "./support/harness.mjs";

const args = process.argv.slice(2);
const skipBuild = args.includes("--skip-build");
const specs = args.filter((arg) => !arg.startsWith("--"));

if (!skipBuild) {
  const started = Date.now();
  // VITE_PEKI_SCIENTIFIC_PILOT only lets the build ask the Edge Function `peki-scientific` for the pilot status
  // (src/features/peki/scientificServer.ts). It grants nothing: activation is server state (mode, grant, opt-in),
  // simulated by the Supabase double and off by default. Production builds do not set it.
  const env = { ...process.env, VITE_SUPABASE_URL: E2E_ORIGIN, VITE_SUPABASE_PUBLISHABLE_KEY: "e2e-dummy-publishable-key", VITE_PEKI_SCIENTIFIC_PILOT: "1" };
  delete env.VITE_SUPABASE_ANON_KEY;
  const build = spawnSync(process.execPath, [join(ROOT, "node_modules/vite/bin/vite.js"), "build", "--outDir", DIST, "--emptyOutDir", "--logLevel", "warn"], { cwd: ROOT, env, stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);
  console.log(`e2e build ready in ${((Date.now() - started) / 1000).toFixed(1)} s → ${DIST}`);
}

const files = specs.length ? specs : readdirSync(join(ROOT, "tests/e2e")).filter((name) => name.endsWith(".e2e.mjs")).sort().map((name) => join(ROOT, "tests/e2e", name));
if (!files.length) { console.error("No tests/e2e/*.e2e.mjs specs found."); process.exit(1); }
const result = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--test", "--test-concurrency=1", ...files], { cwd: ROOT, stdio: "inherit" });
process.exit(result.status ?? 1);
