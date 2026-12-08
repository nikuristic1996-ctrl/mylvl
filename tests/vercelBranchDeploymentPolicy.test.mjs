import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Vercel suppresses only the OCR development branches and retains main deployments", async () => {
  const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  const rules = config.git?.deploymentEnabled;
  assert.ok(rules, "branch deployment policy must be configured");
  assert.equal(rules["codex/phase-6-12-1-screenshot-ocr"], false);
  assert.equal(rules["claude/ocr-independent-review"], false);
  assert.equal(rules["claude/ocr-consolidation"], false);
  assert.equal(rules.main, true);
  assert.equal(rules["codex/another-development-branch"], undefined);
});
