// Phase 7.2d: dry run of the (disabled) authenticated production smoke test against the local Supabase test
// double – proves the script works end to end, stays read-only, refuses unmarked accounts and prints nothing
// personal. No network, synthetic accounts only.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { after, before, test } from "node:test";
import { E2E_ORIGIN, skipReason, startApp } from "./support/harness.mjs";
import { E2E_PASSWORD } from "./support/supabaseDouble.mjs";

let app;
before(async () => { if (!skipReason) app = await startApp(); });
after(async () => { await app?.close(); });

const SCRIPT = new URL("../prod-smoke/production-smoke.mjs", import.meta.url).pathname;
function runSmoke(email, extra = {}) {
  return new Promise((resolveRun) => {
    const child = spawn(process.execPath, [SCRIPT], {
      env: { PATH: process.env.PATH, HOME: process.env.HOME, PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH ?? "",
        PROD_SMOKE_ENABLED: "1", PROD_SMOKE_BASE_URL: E2E_ORIGIN, PROD_SMOKE_SUPABASE_URL: E2E_ORIGIN,
        PROD_SMOKE_PUBLISHABLE_KEY: "sb_publishable_e2e", PROD_SMOKE_EMAIL: email, PROD_SMOKE_PASSWORD: E2E_PASSWORD, ...extra },
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    child.on("close", (code) => resolveRun({ code, output }));
  });
}
const writesBy = (userId) => app.double.requests.filter((item) => item.userId === userId && item.method !== "GET"
  && !["/rest/v1/rpc/archive_my_ended_seasons", "/rest/v1/rpc/get_my_progression_stats", "/auth/v1/token", "/auth/v1/logout"].includes(item.path)
  && !(item.path.startsWith("/functions/v1/") && item.body?.action === "status"));

test("the marked test account passes every check, read-only, and nothing personal is printed", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "smoke-dry-run@example.test", username: "MYLVL Smoke Test" });
  // A slow backend (as in production): the checks must wait for the cloud load, not race it (CI run on 4469ac3).
  app.double.config.delays = { "/rest/v1/experience_transactions": (userId) => (userId === user.id ? 1500 : 0) };
  const { code, output } = await runSmoke(user.email).finally(() => { app.double.config.delays = {}; });
  assert.equal(code, 0, output);
  assert.match(output, /11\/11 checks passed/);
  assert.deepEqual(writesBy(user.id), [], "no write reached the backend");
  assert.ok(app.double.requests.some((item) => item.path === "/rest/v1/activities" && item.userId === user.id), "the app really loaded data");
  assert.ok(app.double.requests.some((item) => item.path === "/auth/v1/logout"), "the session was revoked");
  assert.doesNotMatch(output, /smoke-dry-run@example\.test|e2e-access|e2e-refresh|eyJ/, "no email or token in the log");
});

test("an account without the smoke-test marker is refused before the app is opened", { skip: skipReason }, async () => {
  const user = app.double.addUser({ email: "personal-like@example.test", username: "Alpha Runner" });
  const before = app.double.requests.length;
  const { code, output } = await runSmoke(user.email);
  assert.equal(code, 3, output);
  assert.match(output, /not the marked smoke-test account/);
  const later = app.double.requests.slice(before).map((item) => item.path);
  assert.ok(!later.includes("/rest/v1/activities"), "the app never loaded this account's data");
});

test("a secret key is refused and the script does nothing without PROD_SMOKE_ENABLED", { skip: skipReason }, async () => {
  const refused = await runSmoke("x@example.test", { PROD_SMOKE_PUBLISHABLE_KEY: "sb_secret_abc" });
  assert.equal(refused.code, 2);
  const disabled = await runSmoke("x@example.test", { PROD_SMOKE_ENABLED: "0" });
  assert.equal(disabled.code, 0);
  assert.match(disabled.output, /disabled/);
});
