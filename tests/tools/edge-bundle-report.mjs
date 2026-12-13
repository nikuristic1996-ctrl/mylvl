// Edge-Function bundle report (Phase 7.2b): for each Supabase Edge Function, list the local modules in its
// Deno module graph (grouped by top-level folder) and the size of a single-file bundle produced by
// `deno bundle`. Needs a Deno 2.x binary (DENO env var or `deno` on PATH). Usage:
//   node tests/tools/edge-bundle-report.mjs [--json]
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const deno = process.env.DENO ?? "deno";
const functions = ["award-activity", "garmin-personal", "peki-adaptive"];
const out = mkdtempSync(join(tmpdir(), "mylvl-edge-"));
const report = [];
try {
  for (const name of functions) {
    const entry = join(root, "supabase/functions", name, "index.ts");
    const info = JSON.parse(execFileSync(deno, ["info", "--json", entry], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
    const local = info.modules.filter((m) => m.specifier?.startsWith("file://")).map((m) => relative(root, fileURLToPath(m.specifier))).sort();
    const remote = info.modules.filter((m) => m.specifier && !m.specifier.startsWith("file://")).length;
    const groups = {};
    for (const file of local) {
      const group = file.startsWith("supabase/functions/") ? file.split("/").slice(0, 3).join("/") : file.split("/").slice(0, file.startsWith("shared/") ? 3 : 1).join("/");
      groups[group] = (groups[group] ?? 0) + 1;
    }
    const bundle = join(out, name + ".js");
    execFileSync(deno, ["bundle", "--quiet", "--platform", "deno", "--external", "npm:*", "--external", "jsr:*", "--external", "https:*", "-o", bundle, entry], { cwd: root, stdio: "pipe" });
    const code = readFileSync(bundle);
    report.push({ name, localModules: local.length, remoteModules: remote, groups, bundleBytes: code.length, bundleGzipBytes: gzipSync(code).length, files: local });
  }
} finally { rmSync(out, { recursive: true, force: true }); }
if (process.argv.includes("--json")) console.log(JSON.stringify(report, null, 2));
else for (const item of report) {
  console.log(`${item.name}: ${item.localModules} local modules (${item.remoteModules} remote), bundle ${(item.bundleBytes / 1024).toFixed(1)} KB / gzip ${(item.bundleGzipBytes / 1024).toFixed(1)} KB`);
  for (const [group, count] of Object.entries(item.groups)) console.log(`  ${group}: ${count}`);
}
