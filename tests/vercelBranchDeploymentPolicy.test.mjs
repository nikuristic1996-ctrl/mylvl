import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Vercel skips development branches while retaining main production deploys", async () => {
  const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  const rules = config.git?.deploymentEnabled;
  assert.ok(rules, "branch deployment policy must be configured");
  assert.equal(rules["**"], false);
  assert.equal(rules.main, true);
  assert.notEqual(rules["codex/phase-6-10-9-adaptive-engine"], true);
});
