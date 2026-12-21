// Phase 9.5d.8b.2a: tool for the deterministic running-core comparison matrix (tests/support/runningCoreMatrix.mjs).
//
//   Regenerate the golden record from an unmodified checkout of the comparison base (never from the working tree under
//   test); the tool refuses a checkout whose HEAD is not the base commit or that has local changes:
//     git worktree add --detach /tmp/peki-base 435549157ad870156b0f7c3f198b4849ffbbbdc7
//     node --experimental-strip-types tests/tools/peki-running-core-matrix.mjs --write /tmp/peki-base
//   Compare this repository case by case with another checkout and print the first differing path per case:
//     node --experimental-strip-types tests/tools/peki-running-core-matrix.mjs --diff /tmp/peki-base
//   Attribute deviations to ONE documented fix by counter-check: <fix checkout> is the base commit plus only that fix
//   (local diff in the given files). A differing case is recorded under <reason id> only if this repository's output is
//   byte-identical to the fix checkout's output; any other difference is reported as unexplained and nothing is written.
//     node --experimental-strip-types tests/tools/peki-running-core-matrix.mjs --record-deviations /tmp/peki-base "<reason id>" /tmp/peki-base-fix
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { buildRunningCoreMatrix, caseSummary, firstDifference, matrixRecord, MATRIX_BASE_COMMIT, sha256 } from "../support/runningCoreMatrix.mjs";

const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trimEnd();
/** Proves that `dir` is the base commit; returns the list of locally changed files (empty = unmodified). */
function checkoutAtBase(dir) {
  const head = git(dir, "rev-parse", "HEAD");
  if (head !== MATRIX_BASE_COMMIT) { console.error(`${dir}: HEAD ${head} is not the base ${MATRIX_BASE_COMMIT}`); process.exit(2); }
  return git(dir, "status", "--porcelain", "--untracked-files=all").split("\n").filter(Boolean);
}

export const GOLDEN = new URL("../fixtures/peki-running-core-matrix.golden.json", import.meta.url);
export const DEVIATIONS = new URL("../fixtures/peki-running-core-matrix.deviations.json", import.meta.url);
const [mode, root, reasonId, fixRoot] = process.argv.slice(2);
if (!root || !["--write", "--diff", "--record-deviations"].includes(mode) || (mode === "--record-deviations" && !(reasonId && fixRoot))) {
  console.error("usage: --write <base checkout> | --diff <other checkout> | --record-deviations <base checkout> <reason id> <base+fix checkout>"); process.exit(2);
}

if (mode === "--write") {
  const changed = checkoutAtBase(root);
  if (changed.length) { console.error(`${root} has local changes, refusing to write the golden record:\n${changed.join("\n")}`); process.exit(2); }
  const record = matrixRecord(await buildRunningCoreMatrix(root));
  record.generatedFrom = { commit: MATRIX_BASE_COMMIT, unmodified: true, engineModulesFrom: "base checkout", matrixDefinition: "tests/support/runningCoreMatrix.mjs (this repository)" };
  writeFileSync(GOLDEN, JSON.stringify(record, null, 1) + "\n");
  console.log("golden written from unmodified base checkout", record.counts);
} else if (mode === "--record-deviations") {
  if (checkoutAtBase(root).length) { console.error(`${root} must be the unmodified base`); process.exit(2); }
  const fixChanges = checkoutAtBase(fixRoot);
  if (!fixChanges.length) { console.error(`${fixRoot} has no local fix`); process.exit(2); }
  const [mine, base, fix] = [await buildRunningCoreMatrix(), await buildRunningCoreMatrix(root), await buildRunningCoreMatrix(fixRoot)];
  const baseById = new Map(base.map((c) => [c.id, c]));
  const fixById = new Map(fix.map((c) => [c.id, c]));
  const file = existsSync(DEVIATIONS) ? JSON.parse(readFileSync(DEVIATIONS, "utf8")) : { reasons: {}, cases: {} };
  if (!file.reasons[reasonId]) { console.error(`add a description for "${reasonId}" to reasons in ${DEVIATIONS.pathname} first`); process.exit(2); }
  const explained = [], unexplained = [];
  for (const c of mine) {
    const o = baseById.get(c.id);
    const d = o && firstDifference(c.output, o.output);
    if (!d) continue;
    const viaFix = fixById.get(c.id);
    if (!viaFix || firstDifference(c.output, viaFix.output)) { unexplained.push(c.id); continue; }
    explained.push({ c, o, d });
  }
  if (unexplained.length) { console.error(`${unexplained.length} differences are not reproduced by ${fixRoot} (${fixChanges.join(", ")}):\n${unexplained.join("\n")}`); process.exit(1); }
  for (const { c, o, d } of explained) {
    if (file.cases[c.id] && file.cases[c.id].reason !== reasonId) continue; // keep earlier, differently explained deviations
    file.cases[c.id] = { reason: reasonId, baseSha256: sha256(JSON.stringify(o.output)), sha256: sha256(JSON.stringify(c.output)),
      firstDifference: d.path, base: caseSummary(o), now: caseSummary(c) };
  }
  file.attribution = { ...(file.attribution ?? {}), [reasonId]: { counterCheck: `base ${MATRIX_BASE_COMMIT} + only: ${fixChanges.map((l) => l.slice(3)).join(", ")}`, reproduced: explained.length } };
  writeFileSync(DEVIATIONS, JSON.stringify(file, null, 1) + "\n");
  console.log(`${explained.length} deviations recorded for ${reasonId}, all reproduced by the counter-check checkout`);
} else {
  const [mine, other] = [await buildRunningCoreMatrix(), await buildRunningCoreMatrix(root)];
  const byId = new Map(other.map((c) => [c.id, c]));
  let differences = 0;
  for (const c of mine) {
    const o = byId.get(c.id);
    if (!o) { differences += 1; console.log("only here:", c.id); continue; }
    byId.delete(c.id);
    const d = firstDifference(c.output, o.output);
    if (d) { differences += 1; console.log(c.id, d.path, JSON.stringify(d.a)?.slice(0, 120), "≠", JSON.stringify(d.b)?.slice(0, 120)); }
  }
  for (const id of byId.keys()) { differences += 1; console.log("only there:", id); }
  console.log(`${mine.length} cases, ${differences} differences`);
  process.exit(differences ? 1 : 0);
}
