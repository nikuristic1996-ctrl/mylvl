import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const entrySource = await readFile(new URL("../supabase/functions/peki-adaptive/index.ts", import.meta.url), "utf8");
const handlerSource = await readFile(new URL("../supabase/functions/peki-adaptive/handler.ts", import.meta.url), "utf8");
const functionSource = entrySource + "\n" + handlerSource;
const configSource = await readFile(new URL("../supabase/config.toml", import.meta.url), "utf8");

test("PEKI auto-apply requires verified JWT, owner identity, and a server flag that defaults off", () => {
  assert.match(configSource, /\[functions\.peki-adaptive\]\s*verify_jwt\s*=\s*true/);
  assert.match(functionSource, /env\("PEKI_AUTO_APPLY_ENABLED"\) === "true"/);
  assert.match(entrySource, /env: \(key\) => Deno\.env\.get\(key\)/);
  assert.match(functionSource, /auth\.getUser\(token\)/);
  assert.match(functionSource, /const userId = auth\.user\.id/);
  assert.match(functionSource, /p_user_id: userId/);
  assert.doesNotMatch(functionSource, /body\.userId|body\.activities|body\.proposal/);
});

test("unknown request keys are rejected and no handler exposes a direct Garmin or EXP write", () => {
  assert.match(functionSource, /Object\.keys\(body\)\.some/);
  assert.match(functionSource, /\["action","trigger","eventId"\]/);
  assert.doesNotMatch(functionSource, /garmin-personal|award-activity|award_activity|EXP/);
});

test("table reads use the caller's JWT client; the service role only calls the adaptation RPCs", () => {
  // Phase 6.14: the service-role client is created lazily (adminClient()) and only
  // where one of the two adaptation RPCs is called. Phase 6.18: activities and Garmin
  // imports are read through the caller's JWT client with the read-only basis RPC.
  assert.doesNotMatch(handlerSource, /admin(Client\(\))?\.from\(/);
  const adminCalls = [...handlerSource.matchAll(/adminClient\(\)\.rpc\("([a-z_]+)"/g)].map((match) => match[1]).sort();
  assert.deepEqual(adminCalls, ["peki_apply_adaptation", "peki_revert_adaptation"]);
  assert.equal([...handlerSource.matchAll(/adminClient\(\)/g)].length, 2, "adminClient() is called only at the two RPCs");
  assert.match(handlerSource, /user\.rpc\("peki_read_activity_basis"/);
  assert.doesNotMatch(handlerSource, /\.from\("activities"\)|\.from\("garmin_activity_imports"\)/, "no second, differently filtered read path");
  assert.match(handlerSource, /Authorization: `Bearer \$\{token\}`/);
});
