// Package 4 simulation (16 runner profiles, each with a control run without Package 4) through the real server path.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GOLDEN_DIR, SCENARIOS, renderOutputs, runAll } from "../docs/scientific-training/repro-package4/package4-sim.mjs";

test("P4 sim: reproduces the golden files; no rule violation; expected behaviour per runner type", async () => {
  const results = await runAll(Object.keys(SCENARIOS), 2);
  const { json, text } = renderOutputs(results);
  assert.deepEqual(JSON.parse(json), JSON.parse(readFileSync(GOLDEN_DIR + "package4-sim-results.json", "utf8")), "package4-sim-results.json is stale: rerun package4-sim.mjs (absolute path)");
  assert.equal(text, readFileSync(GOLDEN_DIR + "package4-sim-output.txt", "utf8"), "package4-sim-output.txt is stale");
  const get = (k) => results.find((r) => r.key === k), did = (k) => get(k).steps.map((s) => s.decision);
  for (const r of results) {
    assert.deepEqual([r.violations, r.control.violations], [[], []], r.key);
    for (const s of r.steps) assert.ok(s.decision === "race_specific" ? s.minutes[1] <= s.minutes[0] : s.minutes[1] === s.minutes[0], r.key + " " + s.date);
  }
  // Beginners: no race-specific quality. No usable reference: no numbers and exactly the plan without Package 4.
  for (const k of ["5K-beginner", "M-beginner"]) assert.equal(get(k).raceSpecific, false, k);
  assert.equal(get("M-beginner").steps[0].after.wettkampf, "nach Gefühl");
  for (const k of ["10K-no-reference", "HM-outdated"]) { assert.deepEqual(did(k), [], k); assert.deepEqual(get(k).quality, get(k).control.quality, k); }
  // The goal time never changes the paces.
  assert.deepEqual(get("M-ambitious").steps[0].after, get("M-4:20").steps[0].after);
  assert.ok(did("10K-improved").filter((d) => d === "faster").length === 2);
  assert.ok(did("10K-worse").indexOf("record") < did("10K-worse").indexOf("slower"));
  assert.deepEqual(did("HM-interruption").slice(-2), ["suspend", "start"]);
  assert.ok(!did("10K-fast-training").includes("faster"));
  // Never faster while two results contradict each other. Once the older one has expired, the newer one counts (load model
  // stage 2: no load step falls into the same days any more, which had held this step back by chance).
  for (const s of get("10K-contradictory").steps) assert.ok(s.decision !== "faster" || !s.reasons.includes("CONTRADICTORY"), s.date);
  assert.ok(get("M-experienced").quality.W21 >= 1 && get("HM-sub2").quality.W20 >= 1 && get("10K-experienced").quality.W19 >= 1 && get("5K-experienced").quality.W18 >= 1);
});
