// Bundle composition (Phase 7.2c): rendered size per module and chunk of a production-like build.
// Read-only; uses a dummy, non-secret Supabase URL/key. Usage: node tests/tools/bundle-composition.mjs <outDir>
import { build } from "vite";
import { gzipSync } from "node:zlib";
const out = process.argv[2];
const rows = [];
await build({ root: process.cwd(), logLevel: "error", build: { outDir: out, emptyOutDir: true },
  plugins: [{ name: "sizes", generateBundle(_o, bundle) {
    for (const chunk of Object.values(bundle)) if (chunk.type === "chunk") {
      for (const [id, m] of Object.entries(chunk.modules)) rows.push({ chunk: chunk.fileName, id: id.replace(process.cwd() + "/", ""), len: m.renderedLength, gz: m.code ? gzipSync(m.code).length : 0 });
    }
  } }] });
const group = (id) => id.includes("node_modules/") ? "npm:" + id.split("node_modules/").pop().split("/").slice(0, id.split("node_modules/").pop().startsWith("@") ? 2 : 1).join("/") : id.split("/").slice(0, id.startsWith("src/features") || id.startsWith("shared/domain") ? 3 : 2).join("/");
const by = new Map();
for (const r of rows) { const g = group(r.id) + "  [" + r.chunk + "]"; const v = by.get(g) ?? { len: 0, gz: 0 }; v.len += r.len; v.gz += r.gz; by.set(g, v); }
const total = rows.reduce((s, r) => ({ len: s.len + r.len, gz: s.gz + r.gz }), { len: 0, gz: 0 });
console.log("TOTAL", (total.len / 1024).toFixed(1), "KB raw,", (total.gz / 1024).toFixed(1), "KB gz (per-module gzip, sum)");
for (const [g, v] of [...by].sort((a, b) => b[1].len - a[1].len).slice(0, 40)) console.log((v.len / 1024).toFixed(1).padStart(7), (v.gz / 1024).toFixed(1).padStart(6), g);
console.log("--- top single modules");
for (const r of rows.sort((a, b) => b.len - a.len).slice(0, 25)) console.log((r.len / 1024).toFixed(1).padStart(7), r.id);
