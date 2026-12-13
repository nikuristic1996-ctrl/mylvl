// Source of the whole browser app (Phase 7.2b). Source-contract tests that used to read src/App.tsx read
// every module under src/ instead, because App.tsx was split into app/, pages/, components/ and hooks/.
// Positive patterns are found wherever the code now lives; negative patterns apply to the whole app.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const srcDir = fileURLToPath(new URL("../../src/", import.meta.url));

/** All .ts/.tsx modules under src/ (excluding local experiments `__exp*`), sorted for stable output. */
export function appSourceFiles() {
  return readdirSync(srcDir, { recursive: true }).map(String).map((file) => file.split("\\").join("/"))
    .filter((file) => /\.(ts|tsx)$/.test(file) && !file.endsWith(".d.ts") && !/(^|\/)__exp/.test(file)).sort();
}

/**
 * The only module that may read the session's access token (Phase 7.2b review): it pins a request to the
 * account it was started for. Credential-free checks apply to every other module.
 */
export const SESSION_TOKEN_MODULE = "state/sessionScope.ts";

/** Concatenated source of all app modules (optionally without `exclude`), each preceded by a `// file:` marker. */
export function readAppSource({ exclude = [] } = {}) {
  return appSourceFiles().filter((file) => !exclude.includes(file)).map((file) => `// file: ${file}\n` + readFileSync(join(srcDir, file), "utf8")).join("\n");
}
