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
  assert.match(spec, /"PROD_SMOKE_EXPECTED_USER_ID"/, "the expected Auth user ID is mandatory configuration");
  assert.match(spec, /if \(!UUID\.test\(expectedUserId\)\)/);
  assert.match(spec, /signInBody\.user\?\.id === expectedUserId && serverUserId === expectedUserId/, "ID from the token answer and from the server");
  assert.match(spec, /if \(row\?\.username !== MARKER\)/, "the marker is checked in addition to the ID");
  assert.match(spec, /import \{ classifyRequest \} from "\.\/guard\.mjs"/);
  assert.match(spec, /await route\.abort\("blockedbyclient"\)/);
  assert.match(spec, /routeWebSocket/);
  assert.match(spec, /check\("no write, unknown request or redirect was attempted \(all blocked\)", violations\.length === 0\)/);
  assert.match(spec, /check\("every token renewal in the browser succeeded", counts\.refreshFailures === 0\)/);
  assert.match(spec, /\(await checksum\(api, [^)]*\)\) === before/, "data checksum before and after");
  assert.match(spec, /::add-mask::/);
  assert.doesNotMatch(spec, /screenshot\(|tracing\.|recordVideo|innerText\(\)|console\.log\([^)]*(session|email|token)/);
  assert.doesNotMatch(spec.replace(/^\/\/.*$/gm, ""), /award-activity|peki_save_coach_state|"sync"/);
});

test("the smoke script never ends the process early and always logs out after a sign-in", () => {
  assert.doesNotMatch(spec, /process\.exit\(/, "no early process exit that could skip the cleanup");
  assert.match(spec, /process\.exitCode = await main\(\)/);
  const main = spec.slice(spec.indexOf("async function main()"), spec.indexOf("async function run("));
  assert.match(main, /finally \{[\s\S]*state\.browser\?\.close\(\)/, "the browser is closed in finally");
  assert.match(main, /\} finally \{[\s\S]*\}\n  \/\/ Cleanup[\s\S]*if \(state\.session\) \{\n    const revoked = await revoke\(api, state\.session\)/,
    "logout runs after run() whatever it returned or threw");
  assert.match(main, /if \(!revoked\) code = code \|\| 1/, "a failed logout fails the run");
  const revoke = spec.slice(spec.indexOf("async function revoke("));
  assert.match(revoke, /\/auth\/v1\/logout\?scope=local/);
  assert.match(revoke, /grant_type=refresh_token[\s\S]*if \(refresh\.ok\) \{[\s\S]*return false;/, "the logout is verified (a working refresh token fails the run)");
  assert.match(workflow, /PROD_SMOKE_EXPECTED_USER_ID: \$\{\{ vars\.PROD_SMOKE_EXPECTED_USER_ID \}\}/);
});

test("the password only goes to the fixed production origin, never through a redirect; local mode stays out of the workflow", () => {
  const config = read("tests/prod-smoke/config.mjs");
  assert.match(config, /PRODUCTION_SUPABASE_ORIGIN = "https:\/\/frkkkzzippiaklonpkuw\.supabase\.co"/);
  assert.match(config, /PRODUCTION_APP_ORIGIN = "https:\/\/mylvl-chi\.vercel\.app"/);
  assert.match(spec, /const origins = resolveOrigins\(process\.argv\.slice\(2\), env\);\n  if \(origins\.error\) return origins;/, "origins first, before anything else");
  assert.match(spec, /fetch\(config\.supabaseOrigin \+ path, \{ \.\.\.init, redirect: "error"/, "script requests never follow redirects");
  assert.match(spec, /route\.fetch\(\{ maxRedirects: 0 \}\)/, "browser requests never follow redirects");
  assert.doesNotMatch(spec, /route\.continue\(/, "no request leaves the guard without the redirect check");
  assert.equal((spec.match(/(?<!\.)\bfetch\(/g) ?? []).length, 1, "a single network call site in the script");
  assert.doesNotMatch(workflow, /local-test-double|PROD_SMOKE_SUPABASE_URL|PROD_SMOKE_BASE_URL/);
  assert.match(workflow, /run: node tests\/prod-smoke\/production-smoke\.mjs\n/, "started without any argument");
});
