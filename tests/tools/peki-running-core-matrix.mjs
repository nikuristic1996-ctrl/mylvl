// Phase 9.5d.8b.2a: tool for the deterministic running-core comparison matrix (tests/support/runningCoreMatrix.mjs).
//
//   Regenerate the golden record from a checkout of the comparison base (never from the working tree under test):
//     git worktree add /tmp/peki-base 435549157ad870156b0f7c3f198b4849ffbbbdc7
//     node --experimental-strip-types tests/tools/peki-running-core-matrix.mjs --write /tmp/peki-base
//   Compare this repository case by case with another checkout and print the first differing path per case:
//     node --experimental-strip-types tests/tools/peki-running-core-matrix.mjs --diff /tmp/peki-base
//   Record every case that differs from the base as an intended deviation (each needs a documented reason):
//     node --experimental-strip-types tests/tools/peki-running-core-matrix.mjs --record-deviations /tmp/peki-base "<reason id>"
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { buildRunningCoreMatrix, caseSummary, firstDifference, matrixRecord, sha256 } from "../support/runningCoreMatrix.mjs";

export const GOLDEN = new URL("../fixtures/peki-running-core-matrix.golden.json", import.meta.url);
export const DEVIATIONS = new URL("../fixtures/peki-running-core-matrix.deviations.json", import.meta.url);
const [mode, root, reasonId] = process.argv.slice(2);
if (!root || !["--write", "--diff", "--record-deviations"].includes(mode) || (mode === "--record-deviations" && !reasonId)) {
  console.error("usage: --write <base checkout> | --diff <other checkout> | --record-deviations <base checkout> <reason id>"); process.exit(2);
}

if (mode === "--write") {
  const record = matrixRecord(await buildRunningCoreMatrix(root));
  writeFileSync(GOLDEN, JSON.stringify(record, null, 1) + "\n");
  console.log("golden written", record.counts);
} else if (mode === "--record-deviations") {
  const [mine, base] = [await buildRunningCoreMatrix(), await buildRunningCoreMatrix(root)];
  const byId = new Map(base.map((c) => [c.id, c]));
  const file = existsSync(DEVIATIONS) ? JSON.parse(readFileSync(DEVIATIONS, "utf8")) : { reasons: {}, cases: {} };
  if (!file.reasons[reasonId]) { console.error(`add a description for "${reasonId}" to reasons in ${DEVIATIONS.pathname} first`); process.exit(2); }
  let added = 0;
  for (const c of mine) {
    const o = byId.get(c.id);
    const d = o && firstDifference(c.output, o.output);
    if (!d) continue;
    if (file.cases[c.id] && file.cases[c.id].reason !== reasonId) continue; // keep earlier, differently explained deviations
    file.cases[c.id] = { reason: reasonId, baseSha256: sha256(JSON.stringify(o.output)), sha256: sha256(JSON.stringify(c.output)),
      firstDifference: d.path, base: caseSummary(o), now: caseSummary(c) };
    added += 1;
  }
  writeFileSync(DEVIATIONS, JSON.stringify(file, null, 1) + "\n");
  console.log(`${added} deviations recorded for ${reasonId}`);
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
