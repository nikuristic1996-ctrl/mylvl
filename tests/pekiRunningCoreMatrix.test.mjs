// Phase 9.5d.8b.2a: reproducible comparison of the scientific running core against the base commit
// 435549157ad870156b0f7c3f198b4849ffbbbdc7 (252 plans, 252 adaptations, 216 upgrade previews).
// The golden record holds the SHA-256 of every complete engine output of the base (generated from a checkout of the
// base, see tests/tools/peki-running-core-matrix.mjs). Nothing is normalised: any byte difference fails, unless the
// case is listed as an intended deviation with a documented reason and both hashes (base and expected).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildRunningCoreMatrix, matrixRecord, MATRIX_BASE_COMMIT, NOW } from "./support/runningCoreMatrix.mjs";

const golden = JSON.parse(readFileSync(new URL("./fixtures/peki-running-core-matrix.golden.json", import.meta.url), "utf8"));
const deviations = JSON.parse(readFileSync(new URL("./fixtures/peki-running-core-matrix.deviations.json", import.meta.url), "utf8"));
const current = matrixRecord(await buildRunningCoreMatrix());

test("matrix size and fixed inputs: 252 plans, 252 adaptations, 216 upgrade previews, same base and calendar", () => {
  assert.equal(golden.base, MATRIX_BASE_COMMIT);
  assert.equal(golden.now, NOW);
  assert.deepEqual(current.counts, { plan: 252, adapt: 252, upgrade: 216, upgradeRefused: 36 });
  assert.deepEqual(current.counts, golden.counts);
  assert.deepEqual(Object.keys(current.cases).sort(), Object.keys(golden.cases).sort(), "same case ids as the base");
  // The adaptation scenarios really exercise the adaptation (not only "noChange").
  const statuses = new Set(Object.entries(current.cases).filter(([id]) => id.startsWith("adapt|")).map(([, c]) => c.summary.status));
  for (const s of ["noChange", "proposals", "overlayOnly"]) assert.ok(statuses.has(s), `adaptation status ${s} covered`);
  assert.ok(Object.values(current.cases).every((c) => c.summary.status !== "thrown"), "no adaptation throws");
});

test("every output equals the base byte for byte, except documented intended deviations", () => {
  const unexpected = [];
  for (const [id, c] of Object.entries(current.cases)) {
    const base = golden.cases[id];
    const deviation = deviations.cases[id];
    if (deviation) {
      assert.ok(deviations.reasons[deviation.reason], `${id}: deviation reason is documented`);
      assert.equal(deviation.baseSha256, base.sha256, `${id}: deviation was recorded against the golden base output`);
      if (c.sha256 !== deviation.sha256) unexpected.push(`${id} (deviates differently than documented: ${JSON.stringify(c.summary)})`);
    } else if (c.sha256 !== base.sha256) {
      unexpected.push(`${id} base ${JSON.stringify(base.summary)} now ${JSON.stringify(c.summary)}`);
    }
  }
  assert.deepEqual(unexpected, [], `unexpected differences:\n${unexpected.join("\n")}`);
  for (const id of Object.keys(deviations.cases)) assert.ok(current.cases[id], `deviation ${id} still exists in the matrix`);
});

test("intended deviations are limited and only more conservative (RC-08: level X -> E without consistency self-report)", () => {
  const cases = Object.entries(deviations.cases);
  const byKind = { plan: 0, adapt: 0, upgrade: 0 };
  for (const [id, d] of cases) {
    const [kind] = id.split("|");
    byKind[kind] += 1;
    assert.ok(id.includes("|strong-6w|"), `${id}: only the strong base reaches X`);
    assert.equal(d.reason, "RC-08-missing-consistency-not-12-weeks");
    assert.equal(d.base.level, "X", id); assert.equal(d.now.level, "E", id); assert.equal(current.cases[id].summary.level, "E", id);
    if (kind === "plan") { assert.match(id, /^plan\|(5k|10k)\|/); assert.equal(d.now.status, d.base.status); }
    else if (kind === "adapt") { assert.match(id, /^adapt\|[^|]+\|(5k|10k)\|/); assert.equal(d.now.status, d.base.status); assert.equal(d.now.preview, true); }
    else { assert.equal(kind, "upgrade"); assert.equal(d.now.ok, true); }
  }
  assert.deepEqual(byKind, { plan: 42, adapt: 13, upgrade: 72 });
  // HM/marathon on the strong base (12 reported consistent weeks) stay X: the self-report is still honoured.
  for (const [id, c] of Object.entries(current.cases)) if (/^plan\|(hm|m)\|.*\|strong-6w\|/.test(id)) assert.equal(c.summary.level, "X", id);
});

test("the matrix is deterministic: same result on a second run under another process time zone", async () => {
  const tz = process.env.TZ;
  try {
    process.env.TZ = "Pacific/Auckland";
    assert.deepEqual(matrixRecord(await buildRunningCoreMatrix()), current);
  } finally {
    if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
  }
});
