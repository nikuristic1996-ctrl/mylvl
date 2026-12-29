// Safety package B-2 / B-4 / F6: staged running-core matrix (tests/support/safetyStages.mjs).
//
//   Write the base record from an unmodified checkout of main after Running Only (959d12e):
//     git worktree add --detach /tmp/peki-safety-base 959d12e58203a3f4db2e6935a05331c67d76dfa4
//     node --experimental-strip-types tests/tools/peki-safety-matrix.mjs --base /tmp/peki-safety-base
//   Record one stage: <previous stage checkout> is the unmodified base or the unmodified commit of the previous stage;
//   this repository is the stage under test. Every difference must satisfy the stage predicate, else nothing is written:
//     node --experimental-strip-types tests/tools/peki-safety-matrix.mjs --stage /tmp/peki-safety-base B-2
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildRunningCoreMatrix, caseSummary, firstDifference } from "../support/runningCoreMatrix.mjs";
import { classifyStage, matrixWithRecordVersion, outputSha, SAFETY_BASE_COMMIT, SAFETY_REASONS } from "../support/safetyStages.mjs";

const FILE = new URL("../fixtures/peki-running-core-matrix.safety.json", import.meta.url);
const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trimEnd();
const clean = (dir) => git(dir, "status", "--porcelain", "--untracked-files=all").split("\n").filter(Boolean).length === 0;
const [mode, root, reason] = process.argv.slice(2);
if (!root || !["--base", "--stage"].includes(mode) || (mode === "--stage" && !SAFETY_REASONS[reason])) {
  console.error("usage: --base <checkout of " + SAFETY_BASE_COMMIT + "> | --stage <previous stage checkout> <" + Object.keys(SAFETY_REASONS).join("|") + ">"); process.exit(2);
}
if (!clean(root)) { console.error(`${root} has local changes`); process.exit(2); }
const head = git(root, "rev-parse", "HEAD");

if (mode === "--base") {
  if (head !== SAFETY_BASE_COMMIT) { console.error(`${root}: HEAD ${head} is not ${SAFETY_BASE_COMMIT}`); process.exit(2); }
  const cases = await buildRunningCoreMatrix(root);
  const record = { base: SAFETY_BASE_COMMIT, generatedFrom: { commit: SAFETY_BASE_COMMIT, unmodified: true, engineModulesFrom: "base checkout", matrixDefinition: "tests/support/runningCoreMatrix.mjs (this repository)" },
    reasons: SAFETY_REASONS, stages: [], baseCases: Object.fromEntries(cases.map((c) => [c.id, outputSha(c)])), cases: {} };
  writeFileSync(FILE, JSON.stringify(record, null, 1) + "\n");
  console.log("safety base written", cases.length);
} else {
  const file = JSON.parse(readFileSync(FILE, "utf8"));
  // Re-recording a stage replaces its earlier record (stages are recorded in order B-2, B-4, F6).
  for (const [id, entry] of Object.entries(file.cases)) {
    entry.chain = entry.chain.filter((e) => e.reason !== reason);
    if (!entry.chain.length) delete file.cases[id];
  }
  const expectedPrev = (id) => file.cases[id]?.chain.at(-1)?.sha256 ?? file.baseCases[id];
  const [prev, cur] = [await matrixWithRecordVersion(root + "/shared"), await matrixWithRecordVersion(fileURLToPath(new URL("../../shared", import.meta.url)))];
  const prevById = new Map(prev.map((c) => [c.id, c]));
  const curById = new Map(cur.map((c) => [c.id, c]));
  const { protectionOf } = existsSync(new URL("../../shared/domain/peki/scientific/protection.ts", import.meta.url))
    ? await import("../../shared/domain/peki/scientific/protection.ts") : { protectionOf: () => null };
  const { H } = await import("../../shared/domain/peki/scientific/config.ts");
  const recorded = [], unexplained = [], broken = [];
  for (const c of cur) {
    const p = prevById.get(c.id);
    if (outputSha(p) !== expectedPrev(c.id)) { broken.push(c.id); continue; }
    if (outputSha(p) === outputSha(c)) continue;
    const suffix = c.id.split("|").slice(-4).join("|");
    const sub = classifyStage(reason, p, c, { planPrev: prevById.get("plan|" + suffix), planCur: curById.get("plan|" + suffix), protectionOf, taper: H.taper.value });
    if (!sub) { unexplained.push(`${c.id} first difference ${firstDifference(p.output, c.output)?.path}`); continue; }
    recorded.push({ c, p, sub });
  }
  if (broken.length) { console.error(`${broken.length} cases of ${root} (${head}) do not continue the recorded chain:\n${broken.slice(0, 20).join("\n")}`); process.exit(1); }
  if (unexplained.length) { console.error(`${unexplained.length} differences do not satisfy the ${reason} predicate:\n${unexplained.slice(0, 40).join("\n")}`); process.exit(1); }
  for (const { c, p, sub } of recorded) {
    const entry = file.cases[c.id] ?? { chain: [] };
    entry.chain.push({ reason, class: sub, previousSha256: outputSha(p), sha256: outputSha(c), firstDifference: firstDifference(p.output, c.output)?.path ?? null, before: caseSummary(p), now: caseSummary(c) });
    file.cases[c.id] = entry;
  }
  const classes = {};
  for (const { sub } of recorded) classes[sub] = (classes[sub] ?? 0) + 1;
  file.stages = [...file.stages.filter((s) => s.reason !== reason), { reason, previousStage: head, changed: recorded.length, classes }];
  file.reasons = { ...file.reasons, [reason]: SAFETY_REASONS[reason] };
  writeFileSync(FILE, JSON.stringify(file, null, 1) + "\n");
  console.log(`${reason}: ${recorded.length} changed cases recorded`, classes);
}
