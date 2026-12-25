// Safety corrections E10–E12: a stop reported in parallel to a confirmation is either seen by the commit or was reported
// after it. Runs after peki-health-assertions.sql on the same disposable database. Synthetic user only.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const databaseUrl = process.env.DATABASE_URL;
assert.ok(databaseUrl, "DATABASE_URL must point at a disposable PostgreSQL service");
const USER = "aabbccdd-0000-4000-8000-0000000000e1";
function run(sql) {
  return new Promise((resolve) => {
    const child = spawn("psql", [databaseUrl, "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"], { stdio: ["pipe", "pipe", "pipe"] });
    child.stdin.end(`select set_config('request.jwt.claim.role','service_role',false);\n${sql}`);
    let stdout = "", stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => stdout += chunk);
    child.stderr.setEncoding("utf8").on("data", (chunk) => stderr += chunk);
    child.on("close", (code) => resolve({ code, stdout: stdout.trim(), stderr }));
  });
}
const ok = async (sql) => { const r = await run(sql); assert.equal(r.code, 0, r.stderr); return r.stdout; };
const commit = (id) => `select public.peki_scientific_commit('${USER}','${id}','2.0.0') ->> 'replayed';`;
const record = (kind) => `select public.peki_health_record('${USER}', array['${kind}']);`;
/** Holds the lock in an open transaction, then checks that the other session waited for it. */
async function inParallel(first, second) {
  const a = run(`begin; ${first} select pg_sleep(1.5); commit;`);
  await sleep(500);
  const b = run(second);
  await sleep(400);
  assert.match(await ok("select count(*) from pg_locks where locktype = 'advisory' and not granted;"), /\n1$/, "the second session waits for the first");
  return Promise.all([a, b]);
}

// 1. Report first, commit in parallel: the commit waits and is refused.
const [reported, refused] = await inParallel(record("warning_signs"), commit("req-health-race1"));
assert.equal(reported.code, 0, reported.stderr);
assert.notEqual(refused.code, 0, "the commit must not slip past the stop");
assert.match(refused.stderr, /MP409: medical_stop/);

// 2. Commit first, report in parallel: the plan is saved, the stop is recorded and refuses the next preview.
await ok(`select public.peki_health_confirm('${USER}','warning_signs',(select reported_at from public.peki_health_events where user_id='${USER}' and kind='warning_signs' and closed_at is null));`);
await ok(`insert into public.peki_scientific_previews(user_id, request_id, kind, expected_state, next_state, basis_since, basis_fingerprint, engine_version, preview_day, expires_at)
  select user_id, 'req-health-race2', kind, expected_state, next_state, basis_since, basis_fingerprint, engine_version, preview_day, expires_at from public.peki_scientific_previews where user_id='${USER}' and request_id='req-health-race1';`);
const [committed, later] = await inParallel(commit("req-health-race2"), record("medical_advice"));
assert.equal(committed.code, 0, committed.stderr);
assert.equal(later.code, 0, later.stderr);
assert.match(await ok(`select kind from public.peki_health_events where user_id='${USER}' and closed_at is null and kind = 'medical_advice';`), /medical_advice$/);
console.log("peki health concurrency passed");
