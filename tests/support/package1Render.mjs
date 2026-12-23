// Renders src/features/peki/PekiPackage1Panel.tsx to static HTML for tests (DE/EN). The component is bundled with
// esbuild (already installed through Vite) into a temporary module; no app build and no browser needed.
import { build } from "esbuild";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
let cached;

export async function loadPackage1Renderer() {
  if (cached) return cached;
  const entry = `
    import { createElement } from "react";
    import { renderToStaticMarkup } from "react-dom/server";
    import { PekiPackage1Panel } from "./src/features/peki/PekiPackage1Panel.tsx";
    import { installAllCatalogs } from "./src/i18n/catalogs.ts";
    import { setActiveLocale } from "./src/i18n/i18n.ts";
    installAllCatalogs();
    export function render(plan, { locale = "en", scientificActive = true, approvals } = {}) {
      setActiveLocale(locale);
      return renderToStaticMarkup(createElement(PekiPackage1Panel, { plan, scientificActive, approvals }));
    }`;
  const out = await build({ stdin: { contents: entry, resolveDir: ROOT, loader: "ts" }, bundle: true, format: "esm", platform: "node", write: false,
    jsx: "automatic", logLevel: "silent", external: ["react", "react-dom", "react-dom/server", "react/jsx-runtime"] });
  const dir = mkdtempSync(join(tmpdir(), "mylvl-p1-"));
  // Resolve react from the repository: write the bundle next to a package-less file and import react by absolute URL.
  const react = pathToFileURL(join(ROOT, "node_modules/react/index.js")).href;
  const reactJsx = pathToFileURL(join(ROOT, "node_modules/react/jsx-runtime.js")).href;
  const server = pathToFileURL(join(ROOT, "node_modules/react-dom/server.node.js")).href;
  const code = out.outputFiles[0].text
    .replaceAll('from "react/jsx-runtime"', `from ${JSON.stringify(reactJsx)}`)
    .replaceAll('from "react-dom/server"', `from ${JSON.stringify(server)}`)
    .replaceAll('from "react"', `from ${JSON.stringify(react)}`);
  const file = join(dir, "package1Render.mjs");
  writeFileSync(file, code);
  cached = await import(pathToFileURL(file).href);
  return cached;
}
