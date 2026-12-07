import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const functionSource = await readFile(new URL("../supabase/functions/peki-adaptive/index.ts", import.meta.url), "utf8");
const configSource = await readFile(new URL("../supabase/config.toml", import.meta.url), "utf8");

test("PEKI auto-apply requires verified JWT, owner identity, and a server flag that defaults off", () => {
  assert.match(configSource, /\[functions\.peki-adaptive\]\s*verify_jwt\s*=\s*true/);
  assert.match(functionSource, /Deno\.env\.get\("PEKI_AUTO_APPLY_ENABLED"\) === "true"/);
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
