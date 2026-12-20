import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/peki-edge-deploy.yml", "utf8");
const config = readFileSync("supabase/config.toml", "utf8");
const [verifyJob, deployJob] = workflow.split("  deploy-production:");

test("PEKI production deployment is manual, main-only, and requires explicit approval", () => {
  assert.ok(workflow.includes("workflow_dispatch:"));
  assert.ok(workflow.includes("confirm_production_deployment:"));
  assert.ok(workflow.includes("expected_main_commit:"));
  assert.ok(!/^  push:/m.test(workflow));
  assert.ok(!workflow.includes("schedule:"));
  assert.ok(deployJob.includes("github.event_name == 'workflow_dispatch'"));
  assert.ok(deployJob.includes("github.ref == 'refs/heads/main'"));
  assert.ok(deployJob.includes("inputs.confirm_production_deployment == true"));
  assert.ok(deployJob.includes("inputs.expected_main_commit == github.sha"));
  assert.ok(deployJob.includes("environment: production"));
  assert.ok(verifyJob.includes("if: github.event_name == 'pull_request'"));
  assert.match(workflow, /default: false/);
});

test("only the two PEKI functions can be selected and the selection is allowlisted again", () => {
  const options = workflow.match(/options:\n((?:\s+- .+\n)+)/)[1].trim().split("\n").map((l) => l.replace(/^\s*- /, ""));
  assert.deepEqual(options, ["peki-adaptive", "peki-scientific"]);
  assert.ok(!deployJob.includes("deploy ${{"));
  assert.ok(!deployJob.includes("deploy \"${EDGE_FUNCTION}\""));
  assert.ok(!deployJob.includes("deploy ${EDGE_FUNCTION}"));
  const deploys = deployJob.match(/supabase functions deploy [^\n]+/g);
  assert.deepEqual(deploys, [
    "supabase functions deploy peki-adaptive --project-ref frkkkzzippiaklonpkuw --use-api",
    "supabase functions deploy peki-scientific --project-ref frkkkzzippiaklonpkuw --use-api",
  ]);
  assert.ok(!deployJob.includes("garmin-personal"));
  assert.ok(!deployJob.includes("award-activity"));
});

test("deployment checks out the exact approved SHA before installing deploy tooling", () => {
  const checkout = deployJob.indexOf("ref: ${{ inputs.expected_main_commit }}");
  const commitCheck = deployJob.indexOf("Verify checked out commit and selected function before deployment tools run");
  const cliSetup = deployJob.indexOf("supabase/setup-cli@689adcfb80d947100a1eab127289b97d1fb07b13");
  const deploy = deployJob.indexOf("supabase functions deploy");
  assert.ok(checkout >= 0 && commitCheck > checkout && cliSetup > commitCheck && deploy > cliSetup);
  assert.ok(deployJob.includes("git rev-parse HEAD"));
  assert.ok(deployJob.includes("^[0-9a-f]{40}$"));
});

test("deployment uses server-side bundling and preserves JWT verification", () => {
  assert.ok(!workflow.includes("--no-verify-jwt"));
  assert.ok(!workflow.includes("--prune"));
  assert.ok(!workflow.includes("db push"));
  assert.ok(!workflow.includes("secrets set"));
  for (const fn of ["peki-adaptive", "peki-scientific"]) {
    assert.match(config, new RegExp(`\\[functions\\.${fn}\\]\\nverify_jwt = true`));
    assert.ok(verifyJob.includes(`deno check supabase/functions/${fn}/index.ts`));
  }
});

test("workflow consumes but never prints credentials and needs no new secret", () => {
  const secrets = workflow.match(/secrets\.[A-Z_]+/g);
  assert.deepEqual([...new Set(secrets)], ["secrets.SUPABASE_ACCESS_TOKEN"]);
  assert.ok(workflow.includes("${SUPABASE_ACCESS_TOKEN:-}"));
  assert.ok(!/echo[^\n]*\$\{?SUPABASE_ACCESS_TOKEN/.test(workflow));
  assert.ok(!workflow.includes("secrets: inherit"));
  assert.match(workflow, /permissions:\n  contents: read/);
});
