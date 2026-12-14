// Phase 7.2d incident guard: PostgREST (hasql-transaction) retries a transaction that fails with SQLSTATE
// class 40 (40001 serialization_failure, 40P01 deadlock_detected) automatically. A function that *raises*
// such a code for a permanent condition (e.g. a stale compare-and-swap) is therefore retried endlessly
// inside the server: the client never gets an answer and a pool connection stays busy (production,
// 2026-12-09 … 2026-12-13: peki_save_coach_state, ~94 million rolled-back retries).
// The latest definition of every SQL function in the repository must raise only non-retryable codes.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const ROOT = new URL("..", import.meta.url).pathname;
const files = ["supabase/schema.sql", ...readdirSync(join(ROOT, "supabase/migrations")).filter((name) => name.endsWith(".sql")).sort()
  .map((name) => `supabase/migrations/${name}`)];

/** Latest `create [or replace] function public.<name>(…)` body per function, in migration order. */
function latestFunctionBodies() {
  const latest = new Map();
  for (const file of files) {
    const sql = readFileSync(join(ROOT, file), "utf8");
    const pattern = /create\s+(?:or\s+replace\s+)?function\s+public\.([a-z_0-9]+)\s*\(([\s\S]*?)\$(\w*)\$([\s\S]*?)\$\3\$/gi;
    for (const match of sql.matchAll(pattern)) latest.set(match[1].toLowerCase(), { file, body: match[4] });
  }
  return latest;
}

test("no repository SQL function raises a retryable SQLSTATE (class 40) that PostgREST would retry endlessly", () => {
  const latest = latestFunctionBodies();
  assert.ok(latest.size > 20, "functions found in schema/migrations");
  const offenders = [];
  for (const [name, { file, body }] of latest) {
    if (/errcode\s*=\s*'40[0-9A-Z]{3}'|raise\s+(?:exception\s+)?(?:serialization_failure|deadlock_detected|transaction_rollback)\b|sqlstate\s+'40[0-9A-Z]{3}'/i.test(body.replace(/--.*$/gm, ""))) {
      offenders.push(`${name} (${file})`);
    }
  }
  assert.deepEqual(offenders, [], "raise a non-retryable code (e.g. MP409) for permanent conflicts");
});

test("the PEKI stale-save conflict uses the dedicated non-retryable code MP409 with the unchanged message", () => {
  const { body, file } = latestFunctionBodies().get("peki_save_coach_state");
  assert.match(file, /20261213205420_peki_save_conflict_not_retryable\.sql$/);
  assert.match(body, /'PEKI state changed on another device; reload before saving' using errcode = 'MP409'/);
  assert.match(body, /where user_id = v_user_id and state = p_expected_state/, "compare-and-swap unchanged");
  const original = readFileSync(join(ROOT, "supabase/migrations/20261207120000_peki_automatic_adaptation.sql"), "utf8");
  const originalBody = /create or replace function public\.peki_save_coach_state\([\s\S]*?\$\$([\s\S]*?)\$\$/.exec(original)[1];
  assert.equal(body, originalBody.replace("errcode = '40001'", "errcode = 'MP409'"), "only the SQLSTATE changes");
});
