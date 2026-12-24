// Renders the Package 4 pace table to static HTML (DE/EN) and exposes the overview parser; same approach as package1Render.
import { build } from "esbuild";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export async function loadPackage4Renderer() {
  const entry = `
    import { createElement } from "react";
    import { renderToStaticMarkup } from "react-dom/server";
    import { PekiPaceTable, pacingReasons } from "./src/features/peki/PekiPacingCard.tsx";
    import { scientificLoadText } from "./src/features/peki/scientificDisplay.ts";
    import { parsePackage4Overview } from "./src/features/peki/scientificProtocol.ts";
    import { installAllCatalogs } from "./src/i18n/catalogs.ts";
    import { setActiveLocale } from "./src/i18n/i18n.ts";
    installAllCatalogs();
    export { parsePackage4Overview };
    export const table = (props, locale) => { setActiveLocale(locale); return renderToStaticMarkup(createElement(PekiPaceTable, props)); };
    export const reasons = (codes, locale) => { setActiveLocale(locale); return pacingReasons(codes); };
    export const load = (unit, locale) => { setActiveLocale(locale); return scientificLoadText(unit); };`;
  const out = await build({ stdin: { contents: entry, resolveDir: ROOT, loader: "ts" }, bundle: true, format: "esm", platform: "node", write: false, jsx: "automatic", logLevel: "silent",
    define: { "import.meta.env": "{}" }, external: ["react", "react-dom", "react-dom/server", "react/jsx-runtime"] });
  const url = (p) => JSON.stringify(pathToFileURL(join(ROOT, "node_modules", p)).href);
  const code = out.outputFiles[0].text.replaceAll('from "react/jsx-runtime"', "from " + url("react/jsx-runtime.js")).replaceAll('from "react-dom/server"', "from " + url("react-dom/server.node.js")).replaceAll('from "react"', "from " + url("react/index.js"));
  const dir = mkdtempSync(join(tmpdir(), "mylvl-p4-"));
  writeFileSync(join(dir, "p4.mjs"), code);
  try { return await import(pathToFileURL(join(dir, "p4.mjs")).href); } finally { rmSync(dir, { recursive: true, force: true }); }
}
