import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/award-edge-deploy.yml", "utf8");
const config = readFileSync("supabase/config.toml", "utf8");

test("production deployment is manual, main-only, and requires explicit approval", () => {
  assert.ok(workflow.includes("workflow_dispatch:"));
  assert.ok(workflow.includes("confirm_production_deployment:"));
  assert.ok(workflow.includes("expected_main_commit:"));
  assert.ok(workflow.includes("github.event_name == 'workflow_dispatch'"));
  assert.ok(workflow.includes("github.ref == 'refs/heads/main'"));
  assert.ok(workflow.includes("inputs.confirm_production_deployment == true"));
  assert.ok(workflow.includes("inputs.expected_main_commit == github.sha"));
  assert.ok(workflow.includes("if: github.event_name == 'pull_request'"));
  assert.ok(!/^  push:/m.test(workflow));
});

test("deployment checks out the exact approved SHA before installing deploy tooling", () => {
  const checkout = workflow.indexOf("ref: ${{ inputs.expected_main_commit }}");
  const commitCheck = workflow.indexOf("Verify checked out commit before deployment tools run");
  const cliSetup = workflow.indexOf("supabase/setup-cli");
  const deploy = workflow.indexOf("supabase functions deploy award-activity");
  assert.ok(checkout >= 0 && commitCheck > checkout && cliSetup > commitCheck && deploy > cliSetup);
  assert.ok(workflow.includes("EXPECTED_MAIN_COMMIT"));
  assert.ok(workflow.includes("git rev-parse HEAD"));
});

test("deployment uses server-side bundling and preserves JWT verification", () => {
  assert.ok(workflow.includes("supabase functions deploy award-activity --project-ref frkkkzzippiaklonpkuw --use-api"));
  assert.ok(!workflow.includes("--no-verify-jwt"));
  assert.ok(!workflow.includes("--prune"));
  assert.ok(config.includes("[functions.award-activity]"));
  assert.ok(config.includes("verify_jwt = true"));
});

test("the access token is used but never printed; no other function and no secret can be changed here", () => {
  assert.ok(workflow.includes("secrets.SUPABASE_ACCESS_TOKEN"));
  assert.ok(workflow.includes("${SUPABASE_ACCESS_TOKEN:-}"));
  assert.doesNotMatch(workflow, /echo .*\$\{?SUPABASE_ACCESS_TOKEN|secrets set|db push|delete-account|garmin-personal|peki-/);
  assert.equal(workflow.match(/functions deploy/g).length, 1);
});
