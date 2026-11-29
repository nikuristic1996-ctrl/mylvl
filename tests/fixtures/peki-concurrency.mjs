import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const databaseUrl = process.env.DATABASE_URL;
assert.ok(databaseUrl, "DATABASE_URL must point at the disposable PostgreSQL service");

const sql = `begin;
set role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',false);
select pg_sleep(0.5);
select public.peki_complete_linked_workout(
 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','w2',
 '{"rpe":5,"recovery":"normal","pain":"none"}'::jsonb
);
commit;`;

function request() {
  return new Promise((resolve) => {
    const child = spawn("psql", [databaseUrl, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-c", sql], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

const results = await Promise.all([request(), request()]);
assert.equal(results.filter((r) => r.code === 0).length, 1, `expected one concurrent completion to commit: ${JSON.stringify(results)}`);
assert.equal(results.filter((r) => r.code !== 0 && r.stderr.includes("no longer planned")).length, 1, `losing request must see stale workout rejection: ${JSON.stringify(results)}`);

const verifySql = `select (select count(*) from public.peki_activity_links where user_id='22222222-2222-4222-8222-222222222222' and activity_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') || ':' || (select state #>> '{plan,weeks,0,workouts,0,status}' from public.peki_coach_state where user_id='22222222-2222-4222-8222-222222222222');`;
const verify = await new Promise((resolve, reject) => {
  const child = spawn("psql", [databaseUrl, "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-c", verifySql], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "", err = "";
  child.stdout.setEncoding("utf8").on("data", (chunk) => { out += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk) => { err += chunk; });
  child.on("close", (code) => code === 0 ? resolve(out.trim()) : reject(Error(err)));
});
assert.equal(verify, "1:completed", "exactly one activity link and one completed workout must persist");
console.log("parallel PEKI RPC: one commit, one safe stale request, one link, consistent plan");
