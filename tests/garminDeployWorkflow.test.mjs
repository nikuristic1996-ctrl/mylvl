import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/garmin-edge-deploy.yml", "utf8");
const config = readFileSync("supabase/config.toml", "utf8");
const handler = readFileSync("supabase/functions/garmin-personal/index.ts", "utf8");

test("production deployment is manual, main-only, and requires explicit approval", () => {
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /confirm_production_deployment:[\\s\\S]*type: boolean[\\s\\S]*default: false/);
  assert.match(workflow, /expected_main_commit:[\\s\\S]*required: true[\\s\\S]*type: string/);
  assert.match(workflow, /github\\.event_name == 'workflow_dispatch'[\\s\\S]*github\\.ref == 'refs\\/heads\\/main'[\\s\\S]*inputs\\.confirm_production_deployment == true[\\s\\S]*inputs\\.expected_main_commit == github\\.sha/);
  assert.match(workflow, /verify:[\\s\\S]*if: github\\.event_name == 'pull_request'/);
  assert.doesNotMatch(workflow, /^  push:/m);
});

test("deployment checks out the exact approved SHA before installing deploy tooling", () => {
  assert.match(workflow, /ref: \\$\\{\\{ inputs\\.expected_main_commit \\}\\}/);
  const checkout = workflow.indexOf("ref: ${{ inputs.expected_main_commit }}");
  const commitCheck = workflow.indexOf("Verify checked out commit before deployment tools run");
  const cliSetup = workflow.indexOf("supabase/setup-cli");
  const deploy = workflow.indexOf("supabase functions deploy garmin-personal");
  assert.ok(checkout >= 0 && commitCheck > checkout && cliSetup > commitCheck && deploy > cliSetup);
  assert.match(workflow, /EXPECTED_MAIN_COMMIT[\\s\\S]*git rev-parse HEAD[\\s\\S]*\\$actual" != "\\$EXPECTED_MAIN_COMMIT/);
});

test("deployment uses server-side bundling and preserves JWT verification", () => {
  assert.match(workflow, /supabase functions deploy garmin-personal --project-ref frkkkzzippiaklonpkuw --use-api/);
  assert.doesNotMatch(workflow, /--no-verify-jwt|--prune/);
  assert.match(config, /\\[functions\\.garmin-personal\\][\\s\\S]*?verify_jwt = true/);
});

test("workflow consumes but never prints credentials; sync and EXP remain guarded", () => {
  assert.match(workflow, /secrets\\.SUPABASE_ACCESS_TOKEN/);
  assert.match(workflow, /if \\[\\[ -z "\\$\\{SUPABASE_ACCESS_TOKEN:-\\}" \\]\\]/);
  assert.doesNotMatch(workflow, /echo .*\\$\\{?SUPABASE_ACCESS_TOKEN/);
  assert.match(handler, /auth\\.user\\.id !== ownerId/);
  assert.match(handler, /Deno\\.env\\.get\\("GARMIN_PERSONAL_API_KEY"\\)/);
  assert.match(handler, /automaticSync: false/);
  assert.match(handler, /Deno\\.env\\.get\\("GARMIN_EXP_AWARDS_ENABLED"\\) === "true"/);
  assert.match(handler, /if \\(body\\.action === "award_pending" && !awardEnabled\\)/);
});
