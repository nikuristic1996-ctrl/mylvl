import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/garmin-edge-deploy.yml", "utf8");
const config = readFileSync("supabase/config.toml", "utf8");
const handler = readFileSync("supabase/functions/garmin-personal/index.ts", "utf8");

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
  const deploy = workflow.indexOf("supabase functions deploy garmin-personal");
  assert.ok(checkout >= 0 && commitCheck > checkout && cliSetup > commitCheck && deploy > cliSetup);
  assert.ok(workflow.includes("EXPECTED_MAIN_COMMIT"));
  assert.ok(workflow.includes("git rev-parse HEAD"));
});

test("deployment uses server-side bundling and preserves JWT verification", () => {
  assert.ok(workflow.includes("supabase functions deploy garmin-personal --project-ref frkkkzzippiaklonpkuw --use-api"));
  assert.ok(!workflow.includes("--no-verify-jwt"));
  assert.ok(!workflow.includes("--prune"));
  assert.ok(config.includes("[functions.garmin-personal]"));
  assert.ok(config.includes("verify_jwt = true"));
});

test("workflow consumes but never prints credentials; sync and EXP remain guarded", () => {
  assert.ok(workflow.includes("secrets.SUPABASE_ACCESS_TOKEN"));
  assert.ok(workflow.includes("${SUPABASE_ACCESS_TOKEN:-}"));
  assert.ok(!workflow.includes("echo $SUPABASE_ACCESS_TOKEN"));
  assert.ok(handler.includes("auth.user.id !== ownerId"));
  assert.ok(handler.includes('Deno.env.get("GARMIN_PERSONAL_API_KEY")'));
  assert.ok(handler.includes("automaticSync: false"));
  assert.ok(handler.includes('Deno.env.get("GARMIN_EXP_AWARDS_ENABLED") === "true"'));
  assert.ok(handler.includes('body.action === "award_pending" && !awardEnabled'));
});

const dispatcher = readFileSync(".github/workflows/phase-6-10-4-6-ci.yml", "utf8");

test("isolated workflow_dispatch runs Edge verification without opening production deployment", () => {
  const verifyJob = workflow.split("  deploy-production:")[0];
  const deployJob = workflow.split("  deploy-production:")[1];
  assert.ok(verifyJob.includes("github.event_name == 'workflow_dispatch'"));
  assert.ok(verifyJob.includes("github.event_name == 'pull_request'"));
  assert.ok(verifyJob.includes("github.event_name == 'workflow_call'"));
  assert.ok(deployJob.includes("github.event_name == 'workflow_dispatch'"));
  assert.ok(deployJob.includes("github.ref == 'refs/heads/main'"));
  assert.ok(deployJob.includes("inputs.confirm_production_deployment == true"));
  assert.ok(deployJob.includes("inputs.expected_main_commit == github.sha"));

  assert.ok(dispatcher.includes("expected_pr_commit"));
  assert.ok(dispatcher.includes("confirm_isolated_ci"));
  assert.ok(dispatcher.includes("refs/heads/codex/phase-6-10-4-6-variant-b"));
  assert.ok(dispatcher.includes("pulls/32"));
  assert.ok(!dispatcher.includes("secrets: inherit"));
  assert.ok(!dispatcher.includes("SUPABASE_ACCESS_TOKEN"));
});
