import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Every development branch (codex/*, claude/*, any other) skips automatic Vercel
// deployments; only main keeps production deployments. Same rule as the stacked
// PEKI branches (#42-#48); the explicit OCR entries document the OCR branches.
test("Vercel skips all development branches and retains main production deploys", async () => {
  const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  const rules = config.git?.deploymentEnabled;
  assert.ok(rules, "branch deployment policy must be configured");
  assert.equal(rules["**"], false);
  assert.equal(rules.main, true);
  assert.equal(Object.entries(rules).filter(([, enabled]) => enabled === true).map(([branch]) => branch).join(","), "main");
  assert.equal(rules["codex/phase-6-12-1-screenshot-ocr"], false);
  assert.equal(rules["claude/ocr-independent-review"], false);
  assert.equal(rules["claude/ocr-consolidation"], false);
});
