// Phase 9.5d.8b.2a: reproducible comparison of the scientific running core against the base commit
// 435549157ad870156b0f7c3f198b4849ffbbbdc7: per goal distance (5 km, 10 km, half marathon, marathon) 63 plans,
// 63 adaptations and 63 legacy upgrades (preview or recorded legacy refusal) of a legacy plan for the SAME distance.
// The golden record holds the SHA-256 of every complete engine output of the base (generated from an unmodified checkout
// of the base, see tests/tools/peki-running-core-matrix.mjs). Nothing is normalised: any byte difference fails, unless
// the case is listed as an intended deviation with a documented reason, both hashes and a counter-check attribution.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ADAPT_SCENARIOS, BASES, buildRunningCoreMatrix, GOALS, matrixRecord, MATRIX_BASE_COMMIT, NOW, READINESS, VARIANTS } from "./support/runningCoreMatrix.mjs";

const golden = JSON.parse(readFileSync(new URL("./fixtures/peki-running-core-matrix.golden.json", import.meta.url), "utf8"));
const deviations = JSON.parse(readFileSync(new URL("./fixtures/peki-running-core-matrix.deviations.json", import.meta.url), "utf8"));
const current = matrixRecord(await buildRunningCoreMatrix());
const entries = Object.entries(current.cases);
const ofKind = (prefix) => entries.filter(([id]) => id.startsWith(prefix));
const PER_GOAL = VARIANTS.length * BASES.length * READINESS.length; // 63

test("fixed inputs and provenance: same base, calendar and matrix definition as the golden record from the unmodified base", () => {
  assert.equal(golden.base, MATRIX_BASE_COMMIT);
  assert.equal(golden.now, NOW);
  assert.deepEqual(golden.generatedFrom, { commit: MATRIX_BASE_COMMIT, unmodified: true, engineModulesFrom: "base checkout", matrixDefinition: "tests/support/runningCoreMatrix.mjs (this repository)" });
  assert.deepEqual(Object.keys(current.cases).sort(), Object.keys(golden.cases).sort(), "same case ids as the base");
  for (const [id, c] of entries) assert.equal(c.inputSha256, golden.cases[id].inputSha256, `${id}: same input as when the golden record was generated`);
  assert.deepEqual(current.counts, golden.counts);
  assert.equal(current.counts.plan + current.counts.adapt + current.counts.upgrade + current.counts.upgradeRefused, 4 * 3 * PER_GOAL);
});

test("coverage per goal distance: plans, adaptations, legacy upgrade previews and legacy refusals are counted separately", () => {
  for (const [goal, km] of Object.entries(GOALS)) {
    const count = (prefix) => ofKind(prefix).filter(([, c]) => c.meta.goal === goal).length;
    assert.equal(count("plan|"), PER_GOAL, `${goal} plans`);
    assert.equal(count("adapt|"), PER_GOAL, `${goal} adaptations`);
    assert.equal(count("upgrade|") + count("upgrade-refused|"), PER_GOAL, `${goal} upgrades + refusals`);
    assert.ok(count("upgrade|") > 0, `${goal}: at least one upgrade preview`);
    for (const [id, c] of ofKind("plan|").filter(([, c]) => c.meta.goal === goal)) if (c.summary.status === "planCandidate") assert.equal(c.summary.distanceKm, km, id);
    for (const [id, c] of ofKind("upgrade|").filter(([, c]) => c.meta.goal === goal)) {
      assert.equal(c.summary.legacyDistanceKm, km, `${id}: legacy plan distance`);
      assert.equal(c.summary.previewDistanceKm, km, `${id}: upgrade preview distance`);
      assert.equal(c.summary.ok, true, `${id}: upgrade preview accepted`);
    }
    for (const [id, c] of ofKind("upgrade-refused|").filter(([, c]) => c.meta.goal === goal)) {
      assert.equal(c.summary.attemptedDistanceKm, km, id);
      assert.ok(c.summary.legacyError, `${id}: the refusal reason is recorded`);
    }
  }
  // Every variant, base and check-in appears for every goal; the adaptation path is really exercised.
  for (const key of ["variant", "base", "readiness"]) {
    const values = { variant: VARIANTS, base: BASES, readiness: READINESS }[key].map((v) => v.id);
    for (const goal of Object.keys(GOALS)) assert.deepEqual([...new Set(ofKind("plan|").filter(([, c]) => c.meta.goal === goal).map(([, c]) => c.meta[key]))].sort(), [...values].sort());
  }
  assert.deepEqual([...new Set(ofKind("adapt|").map(([, c]) => c.meta.scenario))].sort(), [...ADAPT_SCENARIOS].sort());
  const statuses = new Set(ofKind("adapt|").map(([, c]) => c.summary.status));
  for (const s of ["noChange", "proposals", "overlayOnly"]) assert.ok(statuses.has(s), `adaptation status ${s} covered`);
  assert.ok(entries.every(([, c]) => c.summary.status !== "thrown"), "no adaptation throws");
});

test("input combinations are unique: no two case ids hide the same input", () => {
  for (const prefix of ["plan|", "adapt|", "upgrade|", "upgrade-refused|"]) {
    const hashes = ofKind(prefix).map(([, c]) => c.inputSha256);
    assert.equal(new Set(hashes).size, hashes.length, `${prefix} inputs unique`);
  }
  const legacyInputs = [...ofKind("upgrade|"), ...ofKind("upgrade-refused|")];
  assert.equal(new Set(legacyInputs.map(([, c]) => c.inputSha256)).size, legacyInputs.length, "legacy inputs unique across previews and refusals");
  // The case id matches its input (goal, variant, base, check-in).
  for (const [id, c] of entries) {
    const parts = id.split("|");
    assert.deepEqual(parts.slice(-4), [c.meta.goal, c.meta.variant, c.meta.base, c.meta.readiness], id);
  }
});

test("every output equals the base byte for byte, except documented, attributed deviations", () => {
  const unexpected = [];
  for (const [id, c] of entries) {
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

const LOAD_NUMBERS = ["totalSeconds", "peakWeekSeconds", "longestLongRunSeconds", "qualitySessions", "qualityWorkSeconds", "maxRpe"];
test("deviations: only RC-08 (attributed by counter-check), only level X -> E, and never a higher training load", () => {
  const cases = Object.entries(deviations.cases);
  assert.ok(cases.length > 0);
  assert.deepEqual(Object.keys(deviations.attribution), ["RC-08-missing-consistency-not-12-weeks"]);
  assert.equal(deviations.attribution["RC-08-missing-consistency-not-12-weeks"].reproduced, cases.length, "every deviation reproduced by base + RC-08 alone");
  assert.match(deviations.attribution["RC-08-missing-consistency-not-12-weeks"].counterCheck, /^base 435549157ad870156b0f7c3f198b4849ffbbbdc7 \+ only: shared\/domain\/peki\/scientific\/observation\.ts$/);
  for (const [id, d] of cases) {
    const c = current.cases[id];
    assert.equal(d.reason, "RC-08-missing-consistency-not-12-weeks", id);
    assert.equal(c.meta.base, "strong-6w", `${id}: only the strong base without a consistency self-report reaches X`);
    assert.ok(["5k", "10k"].includes(c.meta.goal), `${id}: HM/M on the strong base report 12 weeks`);
    assert.equal(d.base.level, "X", id); assert.equal(d.now.level, "E", id); assert.equal(c.summary.level, "E", id);
    if (id.startsWith("plan|") || id.startsWith("adapt|")) assert.equal(d.now.status, d.base.status, id);
    if (id.startsWith("adapt|")) assert.equal(d.now.preview, true, `${id}: only adaptations carrying a plan preview differ`);
    if (id.startsWith("upgrade|")) { assert.equal(d.now.ok, true, id); assert.equal(d.now.previewDistanceKm, d.base.previewDistanceKm, id); }
    const [b, n] = [d.base.load, d.now.load];
    for (const k of LOAD_NUMBERS) assert.ok(n[k] <= b[k], `${id}: ${k} ${b[k]} -> ${n[k]} must not increase`);
    for (const [cls, count] of Object.entries(n.loadClasses)) assert.ok(cls in b.loadClasses, `${id}: no new load class ${cls}`) ;
    const hard = (l) => (l.loadClasses.high ?? 0) + (l.loadClasses.demanding ?? 0);
    assert.ok(hard(n) <= hard(b), `${id}: no more demanding/high sessions`);
    assert.deepEqual(n.paceBasis, b.paceBasis, `${id}: pace basis unchanged`);
    assert.deepEqual(n.safety, b.safety, `${id}: safety state unchanged`);
  }
  // HM/marathon on the strong base (12 reported consistent weeks) stay X: the self-report is still honoured.
  for (const [id, c] of ofKind("plan|")) if (c.meta.base === "strong-6w" && ["hm", "m"].includes(c.meta.goal)) assert.equal(c.summary.level, "X", id);
});

test("the matrix is deterministic: identical records under other process time zones", async () => {
  const tz = process.env.TZ;
  try {
    for (const zone of ["Pacific/Auckland", "America/Los_Angeles"]) {
      process.env.TZ = zone;
      assert.deepEqual(matrixRecord(await buildRunningCoreMatrix()), current, zone);
    }
  } finally {
    if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
  }
});
