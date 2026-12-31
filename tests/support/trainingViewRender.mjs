// Bundles the training view (structure, week overview, plan changes) and renders it to static HTML in DE and EN. Same approach as package4Render.
import { build } from "esbuild";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export async function loadTrainingView() {
  const entry = `
    import { createElement } from "react";
    import { renderToStaticMarkup } from "react-dom/server";
    import { PekiWorkoutStructure, PekiActualRun } from "./src/features/peki/PekiWorkoutStructure.tsx";
    import { PekiWeekOverview } from "./src/features/peki/PekiWeekOverview.tsx";
    import { PekiPlanChange } from "./src/features/peki/PekiPlanChange.tsx";
    import { latestPlanChange } from "./src/features/peki/planChanges.ts";
    import { installAllCatalogs } from "./src/i18n/catalogs.ts";
    import { setActiveLocale } from "./src/i18n/i18n.ts";
    installAllCatalogs();
    export * from "./src/features/peki/workoutStructure.ts";
    export * from "./src/features/peki/weekOverview.ts";
    export { workoutGuide, workoutPaceSourceKey } from "./src/features/peki/pekiDisplay.ts";
    export * from "./src/features/peki/currentTarget.ts";
    export { pekiTrainingCopy } from "./src/i18n/pekiTrainingCopy.ts";
    const html = (component, props, locale) => { setActiveLocale(locale); return renderToStaticMarkup(createElement(component, props)); };
    export const structureHtml = (props, locale = "de-CH") => html(PekiWorkoutStructure, props, locale);
    export const actualHtml = (props, locale = "de-CH") => html(PekiActualRun, props, locale);
    export const weekHtml = (props, locale = "de-CH") => html(PekiWeekOverview, props, locale);
    export const changeOf = (input, locale = "de-CH") => { setActiveLocale(locale); return latestPlanChange(input); };
    export const changeHtml = (input, locale = "de-CH") => { setActiveLocale(locale); return html(PekiPlanChange, { change: latestPlanChange(input) }, locale); };`;
  const out = await build({ stdin: { contents: entry, resolveDir: ROOT, loader: "ts" }, bundle: true, format: "esm", platform: "node", write: false, outdir: "out", jsx: "automatic", logLevel: "silent",
    mainFields: ["module", "main"], loader: { ".css": "empty" }, define: { "import.meta.env": "{}" }, external: ["react", "react-dom", "react-dom/server", "react/jsx-runtime"] });
  const url = (p) => JSON.stringify(pathToFileURL(join(ROOT, "node_modules", p)).href);
  const code = out.outputFiles[0].text.replaceAll('from "react/jsx-runtime"', "from " + url("react/jsx-runtime.js")).replaceAll('from "react-dom/server"', "from " + url("react-dom/server.node.js")).replaceAll('from "react"', "from " + url("react/index.js"));
  const dir = mkdtempSync(join(tmpdir(), "mylvl-training-"));
  writeFileSync(join(dir, "view.mjs"), code);
  try { return await import(pathToFileURL(join(dir, "view.mjs")).href); } finally { rmSync(dir, { recursive: true, force: true }); }
}
export const textOf = (html) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
