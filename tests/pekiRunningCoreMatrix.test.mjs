// Phase 9.5d.8b.2a: reproducible comparison of the scientific running core against the base commit (Running Only:
// 9e7d2df46844b1a09a067b622f70ff4a8becead3, main before the Running Only implementation): per goal distance (5 km, 10 km, half marathon, marathon) 63 plans,
// 63 adaptations and 63 legacy upgrades (preview or recorded legacy refusal) of a legacy plan for the SAME distance.
// The golden record holds the SHA-256 of every complete engine output of the base (generated from an unmodified checkout
// of the base, see tests/tools/peki-running-core-matrix.mjs). Nothing is normalised; since the basis correction (engine
// 2.0.1) the current code is run with the version label of the record (2.0.0): any byte difference fails, unless
// the case is listed as an intended deviation with a documented reason, both hashes and a counter-check attribution.
import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ADAPT_SCENARIOS, BASES, buildRunningCoreMatrix, GOALS, matrixRecord, MATRIX_BASE_COMMIT, NOW, READINESS, VARIANTS } from "./support/runningCoreMatrix.mjs";
import { SCIENTIFIC_ENGINE_VERSION } from "../shared/domain/peki/scientific/config.ts";
import { maskedSha } from "./support/runningOnlyCompare.mjs";
import { SAFETY_BASE_COMMIT, SAFETY_REASONS } from "./support/safetyStages.mjs";

const golden = JSON.parse(readFileSync(new URL("./fixtures/peki-running-core-matrix.golden.json", import.meta.url), "utf8"));
const deviations = JSON.parse(readFileSync(new URL("./fixtures/peki-running-core-matrix.deviations.json", import.meta.url), "utf8"));
// Safety package B-2/B-4/F6: base moved to main after Running Only (959d12e); each stage is classified against the previous one.
const safety = JSON.parse(readFileSync(new URL("./fixtures/peki-running-core-matrix.safety.json", import.meta.url), "utf8"));
const currentCases = await buildRunningCoreMatrix();
const current = matrixRecord(currentCases);
/** The current engine code with only the version label of the record (it also enters the digests); every byte counts. */
const RECORD_ENGINE_VERSION = "2.0.0";
async function casesWithRecordVersion() {
  const root = mkdtempSync(join(tmpdir(), "peki-matrix-"));
  try {
    cpSync(new URL("../shared", import.meta.url), join(root, "shared"), { recursive: true });
    writeFileSync(join(root, "package.json"), '{"type":"module"}');
    const file = join(root, "shared/domain/peki/scientific/config.ts"), source = readFileSync(file, "utf8");
    const label = `SCIENTIFIC_ENGINE_VERSION = "${SCIENTIFIC_ENGINE_VERSION}"`;
    assert.equal(source.split(label).length, 2, "exactly one version constant");
    writeFileSync(file, source.replace(label, `SCIENTIFIC_ENGINE_VERSION = "${RECORD_ENGINE_VERSION}"`));
    return await buildRunningCoreMatrix(root);
  } finally { rmSync(root, { recursive: true, force: true }); }
}
const currentById = new Map(currentCases.map((c) => [c.id, c]));
const entries = Object.entries(current.cases);
const ofKind = (prefix) => entries.filter(([id]) => id.startsWith(prefix));
// Since Running Only, accepted and refused legacy inputs share the id prefix "upgrade|"; the kind tells them apart.
const legacyOfKind = (kind) => ofKind("upgrade|").filter(([id]) => currentById.get(id).kind === kind);
const PER_GOAL = VARIANTS.length * BASES.length * READINESS.length; // 63

test("fixed inputs and provenance: same base, calendar and matrix definition as the golden record from the unmodified base", () => {
  assert.equal(golden.base, MATRIX_BASE_COMMIT);
  assert.equal(golden.now, NOW);
  assert.deepEqual(golden.generatedFrom, { commit: MATRIX_BASE_COMMIT, unmodified: true, engineModulesFrom: "base checkout", matrixDefinition: "tests/support/runningCoreMatrix.mjs (this repository)" });
  assert.deepEqual(Object.keys(current.cases).sort(), Object.keys(golden.cases).sort(), "same case ids as the base");
  for (const [id, c] of entries) assert.equal(c.inputSha256, golden.cases[id].inputSha256, `${id}: same input as when the golden record was generated`);
  // Running Only: the 36 legacy inputs the base refused (input cleanup, L-3) are accepted now; nothing else moved.
  const cleanup = Object.values(deviations.cases).filter((d) => d.reason === "input-cleanup").length;
  const { upgradeRefused, ...goldenAccepted } = golden.counts;
  assert.deepEqual(current.counts, { ...goldenAccepted, upgrade: golden.counts.upgrade + cleanup });
  assert.equal(golden.counts.upgradeRefused, cleanup);
  assert.equal(current.counts.plan + current.counts.adapt + current.counts.upgrade + (current.counts.upgradeRefused ?? 0), 4 * 3 * PER_GOAL);
});

test("coverage per goal distance: plans, adaptations, legacy upgrade previews and legacy refusals are counted separately", () => {
  for (const [goal, km] of Object.entries(GOALS)) {
    const count = (prefix) => ofKind(prefix).filter(([, c]) => c.meta.goal === goal).length;
    assert.equal(count("plan|"), PER_GOAL, `${goal} plans`);
    assert.equal(count("adapt|"), PER_GOAL, `${goal} adaptations`);
    assert.equal(count("upgrade|"), PER_GOAL, `${goal} upgrades + refusals`);
    assert.ok(legacyOfKind("upgrade").some(([, c]) => c.meta.goal === goal), `${goal}: at least one upgrade preview`);
    for (const [id, c] of ofKind("plan|").filter(([, c]) => c.meta.goal === goal)) if (c.summary.status === "planCandidate") assert.equal(c.summary.distanceKm, km, id);
    for (const [id, c] of legacyOfKind("upgrade").filter(([, c]) => c.meta.goal === goal)) {
      assert.equal(c.summary.legacyDistanceKm, km, `${id}: legacy plan distance`);
      assert.equal(c.summary.previewDistanceKm, km, `${id}: upgrade preview distance`);
      assert.equal(c.summary.ok, true, `${id}: upgrade preview accepted`);
    }
    for (const [id, c] of legacyOfKind("upgradeRefused").filter(([, c]) => c.meta.goal === goal)) {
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
  for (const prefix of ["plan|", "adapt|", "upgrade|"]) {
    const hashes = ofKind(prefix).map(([, c]) => c.inputSha256);
    assert.equal(new Set(hashes).size, hashes.length, `${prefix} inputs unique (legacy: across previews and refusals)`);
  }
  // The case id matches its input (goal, variant, base, check-in).
  for (const [id, c] of entries) {
    const parts = id.split("|");
    assert.deepEqual(parts.slice(-4), [c.meta.goal, c.meta.variant, c.meta.base, c.meta.readiness], id);
  }
});

test("Running Only record (base 9e7d2df) is linked to the safety base: every 959d12e output is the golden or the classified Running Only output", () => {
  assert.equal(safety.base, SAFETY_BASE_COMMIT);
  assert.deepEqual(safety.generatedFrom, { commit: SAFETY_BASE_COMMIT, unmodified: true, engineModulesFrom: "base checkout", matrixDefinition: "tests/support/runningCoreMatrix.mjs (this repository)" });
  assert.deepEqual(Object.keys(safety.baseCases).sort(), Object.keys(golden.cases).sort());
  for (const [id, d] of Object.entries(deviations.cases)) {
    assert.ok(deviations.reasons[d.reason], `${id}: deviation reason is documented`);
    assert.equal(d.baseSha256, golden.cases[id].sha256, `${id}: deviation was recorded against the golden base output`);
  }
  for (const [id, sha] of Object.entries(safety.baseCases)) {
    assert.equal(sha, deviations.cases[id]?.sha256 ?? golden.cases[id].sha256, `${id}: 959d12e output = Running Only record`);
  }
});

test("every output equals the safety base byte for byte, except stage-classified, attributed deviations (B-2, B-4, F6, B-3)", async () => {
  const recordCases = matrixRecord(await casesWithRecordVersion()).cases;
  assert.deepEqual(safety.reasons, SAFETY_REASONS);
  const order = Object.keys(SAFETY_REASONS);
  const unexpected = [];
  for (const [id, c] of entries) {
    const entry = safety.cases[id];
    let expected = safety.baseCases[id];
    if (entry) {
      let last = -1;
      for (const step of entry.chain) {
        assert.ok(SAFETY_REASONS[step.reason], `${id}: ${step.reason} documented`);
        assert.ok(order.indexOf(step.reason) > last, `${id}: stages in order`);
        last = order.indexOf(step.reason);
        assert.equal(step.previousSha256, expected, `${id}: ${step.reason} continues the chain`);
        expected = step.sha256;
      }
    }
    if (recordCases[id].sha256 !== expected) unexpected.push(`${id} expected ${expected} now ${JSON.stringify(c.summary)}`);
  }
  assert.deepEqual(unexpected, [], `unexpected differences:\n${unexpected.join("\n")}`);
  for (const id of Object.keys(safety.cases)) assert.ok(current.cases[id], `safety deviation ${id} still exists in the matrix`);
  // B-2 and B-4 never change plans or legacy upgrades; F6 never changes legacy plans (only scientific planner output).
  for (const [id, entry] of Object.entries(safety.cases)) {
    for (const step of entry.chain) {
      if (step.reason === "B-2" || step.reason === "B-4") assert.ok(id.startsWith("adapt|"), `${id}: ${step.reason} only in adaptations`);
      assert.ok(["marker", "growth-blocked", "evidence-consumed", "taper-weeks", "input-plan", "calendar-blocks", "week-1-budget", "budget-signal", "deload-week"].includes(step.class), `${id}: ${step.class}`);
      // B-3 never changes legacy plans; a budget signal is an adaptation-only class.
      if (step.reason === "B-3") assert.ok(!id.startsWith("legacy"), `${id}: B-3 never changes legacy output`);
      if (step.class === "budget-signal") assert.ok(id.startsWith("adapt|"), `${id}: budget-signal only in adaptations`);
      // P3-D (level-I deload defect fix) never changes legacy output.
      if (step.reason === "P3-D") assert.ok(!id.startsWith("legacy"), `${id}: P3-D never changes legacy output`);
    }
  }
  for (const s of safety.stages) assert.equal(s.changed, Object.values(safety.cases).filter((e) => e.chain.some((x) => x.reason === s.reason)).length, s.reason);
});

// Running Only (cp-ro-1): every recorded deviation was classified against the unmodified base by
// tests/tools/peki-running-core-matrix.mjs --running-only (report: docs/scientific-training/CP_SCIENTIFIC_RUNNING_ONLY_GOLDEN.md).
// Without the base checkout, CI re-checks the recorded counter-check hash and the class constraints.
const RO_REASONS = ["version", "S-1", "S-2", "input-cleanup"];
test("Running Only deviations: only version, S-1, S-2 or input cleanup, each reproduced by the base without sport fields", () => {
  const cases = Object.entries(deviations.cases);
  assert.ok(cases.length > 0);
  assert.deepEqual(Object.keys(deviations.reasons).sort(), [...RO_REASONS].sort());
  assert.equal(deviations.base, MATRIX_BASE_COMMIT);
  assert.equal(deviations.counts.unexplained, undefined, "no unexplained difference");
  for (const [id, d] of cases) {
    const c = currentById.get(id);
    assert.ok(RO_REASONS.includes(d.reason), `${id}: ${d.reason}`);
    // Unchanged since 959d12e: re-check the masked hash; changed by a safety stage: linked through the chain test above.
    if (!safety.cases[id]) assert.equal(maskedSha(c), d.maskedSha256, `${id}: masked output as recorded`);
    if (d.reason !== "version") assert.equal(d.maskedSha256, d.stripMaskedSha256, `${id}: equals the base computed without the sport fields`);
    const variant = c.meta.variant;
    if (d.reason === "version") {
      // Version-only: identical training content, so the recorded summary (without version strings) is unchanged.
      assert.deepEqual(d.now.load ?? null, d.base.load ?? null, `${id}: no load change`);
    }
    if (d.reason === "S-1") assert.ok(id.startsWith("plan|") || id.startsWith("adapt|"), id);
    if (d.reason === "S-1" && variant === "none") assert.equal(c.meta.scenario, "tired_checkin_with_event", `${id}: without sport fields only the removed event can matter`);
    if (d.reason === "S-2") { assert.ok(id.startsWith("upgrade|"), id); assert.ok(["fb-tue-thu", "fb-tue-thu-match-sun", "other-wed", "runs-mon-wed-sat-fb-tue"].includes(variant), id); }
    if (d.reason === "input-cleanup") { assert.equal(d.baseKind, "upgradeRefused", id); assert.equal(c.kind, "upgrade", id); assert.equal(variant, "fb-on-all-run-days", id); }
    // Safety state and pace basis never change.
    const n = d.comparison.scientificLoad;
    if (n) { assert.equal(n.safetyEqual, true, `${id}: safety state unchanged`); assert.equal(n.paceBasisEqual, true, `${id}: pace basis unchanged`); }
  }
  // Profiles without sport fields: plans and legacy plans are byte-identical; upgrades differ only in the version.
  for (const [id, c] of entries) {
    if (c.meta.variant !== "none") continue;
    const d = deviations.cases[id];
    if (id.startsWith("plan|")) assert.equal(d, undefined, `${id}: plan without sport fields unchanged`);
    if (id.startsWith("upgrade|")) assert.equal(d?.reason, "version", `${id}: only the legacy engine version`);
  }
  // P3: match days alone never reached the legacy deduction (S-2 counted footballDays ∪ otherSportDays only).
  for (const [id] of ofKind("upgrade|").filter(([, c]) => c.meta.variant === "match-sat-runs-mon-tue-thu-fri")) assert.equal(deviations.cases[id]?.reason, "version", id);
  // S-3: football/soccer/futsal ≤ 48 h produced account_for_sport in the base; now the result without the activity.
  assert.equal(deviations.s3.length, 12);
  for (const r of deviations.s3) { assert.equal(r.baseAction, "account_for_sport"); assert.notEqual(r.headAction, "account_for_sport"); assert.equal(r.headEqualsBaseWithoutSport, true); }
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
