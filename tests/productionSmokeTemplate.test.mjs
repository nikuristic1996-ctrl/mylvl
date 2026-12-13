// Phase 7.2d: the authenticated production smoke test stays a disabled, read-only template until the user
// sets up the dedicated test account and approves activation (docs/PRODUCTION_SMOKE_TESTS.md).
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const ROOT = new URL("..", import.meta.url).pathname;
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const workflow = read("docs/templates/production-smoke.workflow.yml");
const spec = read("tests/prod-smoke/production-smoke.mjs");

test("the production smoke workflow is only a template, never an active workflow", () => {
  assert.equal(existsSync(join(ROOT, ".github/workflows/production-smoke.yml")), false);
  for (const file of readdirSync(join(ROOT, ".github/workflows"))) {
    assert.doesNotMatch(read(".github/workflows/" + file), /prod-smoke|PROD_SMOKE_/, file);
  }
  assert.match(workflow, /^# DISABLED TEMPLATE/);
});

test("the template runs only manually, behind an approval environment, with read-only repository rights", () => {
  assert.match(workflow, /^on:\n  workflow_dispatch: \{\}\n/m);
  assert.doesNotMatch(workflow, /schedule:|pull_request|push:/);
  assert.match(workflow, /permissions:\n  contents: read\n/);
  assert.match(workflow, /environment: production-smoke/);
  assert.match(workflow, /persist-credentials: false/);
  assert.doesNotMatch(workflow, /upload-artifact|--trace|service_role|SERVICE_ROLE|sb_secret/i);
  assert.match(workflow, /PROD_SMOKE_PASSWORD: \$\{\{ secrets\.PROD_SMOKE_PASSWORD \}\}/);
});

test("the smoke script is off by default, refuses secret keys and foreign accounts, and blocks writes", () => {
  assert.match(spec, /if \(env\.PROD_SMOKE_ENABLED !== "1"\)/);
  assert.match(spec, /if \(\/service_role\|sb_secret_\/\.test\(apikey\)\)/);
  assert.match(spec, /if \(profile\?\.username !== marker\)/, "aborts unless the marked test account signed in");
  assert.match(spec, /const READ_RPCS = new Set\(\["get_my_progression_stats", "archive_my_ended_seasons"\]\)/);
  assert.match(spec, /const READ_FUNCTION_ACTIONS = \{ "garmin-personal": new Set\(\["status"\]\), "peki-adaptive": new Set\(\["status"\]\) \}/);
  assert.match(spec, /await route\.abort\("blockedbyclient"\)/);
  assert.match(spec, /check\("no write request was attempted", violations\.length === 0\)/);
  assert.match(spec, /::add-mask::/);
  assert.match(spec, /\/auth\/v1\/logout/, "the session is revoked at the end");
  assert.doesNotMatch(spec, /screenshot\(|tracing\.|recordVideo|innerText\(\)|console\.log\([^)]*(session|email|token)/);
  assert.doesNotMatch(spec.replace(/^\/\/.*$/gm, ""), /award-activity|peki_save_coach_state|"sync"/);
});
