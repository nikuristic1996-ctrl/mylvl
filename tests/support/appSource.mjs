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

/**
 * Phase 7.2d (review P2 – robustness of the request-pinning source check): finds Supabase data calls
 * (`.from(…)`, `.rpc(…)`, `.schema(…)`, `functions.invoke(…)`, whatever quote style or argument) whose call
 * chain carries no pinned Authorization header. The chain is read with bracket and string awareness up to
 * the end of the enclosing expression, so semicolons, line breaks or long chains no longer cut it short.
 * Pinned means: `.setHeader("Authorization", authorization)`, `headers: { Authorization: authorization }`,
 * or the cloud load's `pinned(` wrapper right before the call (`requestForScope` alone does not pin).
 * Also reports direct REST/Functions URLs (`/rest/v1`, `/functions/v1`), which would bypass supabase-js.
 */
export function findUnpinnedSupabaseCalls(source) {
  const findings = [];
  const callPattern = /(?<![A-Za-z0-9_$])(?:Array|Object|Buffer|Uint8Array|String)\.from\(|\.(from|rpc|schema)\s*\(|\bfunctions\s*\.\s*invoke\s*(?:<[^>]*>)?\s*\(/g;
  for (const match of source.matchAll(callPattern)) {
    if (/^(?:Array|Object|Buffer|Uint8Array|String)\./.test(match[0])) continue; // built-ins, not Supabase
    const chain = expressionAfter(source, match.index);
    const before = source.slice(Math.max(0, match.index - 120), match.index);
    const pinnedHeader = /\.setHeader\(\s*["']Authorization["']\s*,\s*authorization\s*\)|headers:\s*\{\s*Authorization:\s*authorization\s*\}/.test(chain);
    // `pinned(` (cloud load) sets the header itself; `requestForScope` only hands over the token, so its
    // callers must still set the header in the chain.
    const pinnedWrapper = /\bpinned\(\s*[A-Za-z_$][\w$]*(?:\(\))?\s*$/.test(before);
    if (!pinnedHeader && !pinnedWrapper) findings.push(source.slice(match.index, match.index + 60).split("\n")[0]);
  }
  for (const match of source.matchAll(/\/(?:rest|functions)\/v1\b/g)) findings.push("direct URL: " + source.slice(match.index, match.index + 30));
  return findings;
}

/** Text from `start` to the end of the expression it belongs to (depth-aware, skips string contents). */
function expressionAfter(source, start) {
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    const char = source[index];
    if (char === '"' || char === "'" || char === "`") {
      for (index += 1; index < source.length && source[index] !== char; index += 1) if (source[index] === "\\") index += 1;
      continue;
    }
    if (char === "(" || char === "[" || char === "{") depth += 1;
    else if (char === ")" || char === "]" || char === "}") { depth -= 1; if (depth < 0) return source.slice(start, index); }
    else if (depth === 0 && (char === ";" || char === ",")) return source.slice(start, index);
  }
  return source.slice(start);
}
