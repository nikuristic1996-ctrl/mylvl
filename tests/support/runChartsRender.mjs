// Renders the run charts of the activity details to static HTML. Same approach as trainingViewRender.
import { build } from "esbuild";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export async function loadRunChartsView() {
  const entry = `
    import { createElement } from "react";
    import { renderToStaticMarkup } from "react-dom/server";
    import { RunCharts, hasRunCharts } from "./src/components/RunCharts.tsx";
    import { installAllCatalogs } from "./src/i18n/catalogs.ts";
    import { setActiveLocale } from "./src/i18n/i18n.ts";
    installAllCatalogs();
    export { hasRunCharts };
    export const chartsHtml = (charts, locale = "de-CH") => { setActiveLocale(locale); return renderToStaticMarkup(createElement(RunCharts, { charts })); };`;
  const out = await build({ stdin: { contents: entry, resolveDir: ROOT, loader: "ts" }, bundle: true, format: "esm", platform: "node", write: false, outdir: "out", jsx: "automatic", logLevel: "silent",
    mainFields: ["module", "main"], loader: { ".css": "empty" }, define: { "import.meta.env": "{}" }, external: ["react", "react-dom", "react-dom/server", "react/jsx-runtime"] });
  const url = (p) => JSON.stringify(pathToFileURL(join(ROOT, "node_modules", p)).href);
  const code = out.outputFiles[0].text.replaceAll('from "react/jsx-runtime"', "from " + url("react/jsx-runtime.js")).replaceAll('from "react-dom/server"', "from " + url("react-dom/server.node.js")).replaceAll('from "react"', "from " + url("react/index.js"));
  const dir = mkdtempSync(join(tmpdir(), "mylvl-run-charts-"));
  writeFileSync(join(dir, "view.mjs"), code);
  try { return await import(pathToFileURL(join(dir, "view.mjs")).href); } finally { rmSync(dir, { recursive: true, force: true }); }
}
