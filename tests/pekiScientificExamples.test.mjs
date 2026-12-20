import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EXAMPLES, EXAMPLE_TODAY, renderExamples, scientificExample } from "./tools/pekiScientificExamples.mjs";
import { validateScientificDocument, workoutBounds, goalOfDistance } from "../shared/domain/peki/scientific/planDocument.ts";

// Phase 9.5d.5: the eight synthetic example plans (docs/PEKI_SCIENTIFIC_EXAMPLE_PLANS_9_5D5.md) are produced by the
// server core, pass the strict document validation and stay reproducible (the committed document is current).

test("every synthetic example plan is produced through preview → confirm and passes the strict validation", async () => {
  assert.equal(EXAMPLES.length, 8);
  for (const ex of EXAMPLES) {
    const result = await scientificExample(ex);
    assert.equal(result.status, "saved", ex.key);
    assert.equal(validateScientificDocument(result.state, EXAMPLE_TODAY), null, ex.key);
    const bounds = workoutBounds(goalOfDistance(ex.profile.distanceKm));
    for (const w of result.state.plan.weeks.flatMap((week) => week.workouts)) {
      assert.ok(w.scientific.durationSeconds <= bounds.maxSeconds, ex.key + " " + w.id);
      assert.ok(w.scientific.qualityWorkSeconds <= bounds.maxQualitySeconds, ex.key + " " + w.id);
    }
  }
});

test("check-in with high fatigue reduces the first week; duplicates are flagged and counted once", async () => {
  const tired = await scientificExample(EXAMPLES.find((e) => e.key === "fatigue-complaints"));
  const normal = await scientificExample(EXAMPLES.find((e) => e.key === "hm"));
  const minutes = (state) => state.plan.weeks[0].workouts.reduce((s, w) => s + w.scientific.durationSeconds, 0);
  assert.ok(minutes(tired.state) < minutes(normal.state));
  assert.ok(tired.reasons.includes("RECOVERY_REDUCE"));
  const po = await scientificExample(EXAMPLES.find((e) => e.key === "po-marathon-synthetic"));
  assert.ok(po.reasons.includes("DUPLICATE_UNRESOLVED"));
});

test("the committed example document is current", async () => {
  const committed = readFileSync(new URL("../docs/PEKI_SCIENTIFIC_EXAMPLE_PLANS_9_5D5.md", import.meta.url), "utf8");
  assert.equal(committed, await renderExamples() + "\n", "regenerate with tests/tools/pekiScientificExamples.mjs");
});
