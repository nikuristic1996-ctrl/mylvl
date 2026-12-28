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

// 3. The legacy automation (synthetic user f1, plan from the assertions) against a report, in both orders.
const F1 = "aabbccdd-0000-4000-8000-0000000000f1";
const reportF1 = (kind) => `select public.peki_health_record('${F1}', array['${kind}'], gen_random_uuid());`;
const confirmF1 = (kind) => `select public.peki_health_confirm('${F1}','${kind}',(select reported_at from public.peki_health_events where user_id='${F1}' and kind='${kind}' and closed_at is null));`;
const adapt = (key, target = "legacy-2") => `with b as (select state s, updated_at u, now() - interval '60 days' as since from public.peki_coach_state where user_id='${F1}'),
  w as (select *, s #> '{plan,weeks,0,workouts,1}' as o, (s #> '{plan,weeks,0,workouts,1}') || '{"distanceKm":6.8,"durationMinutes":34,"effort":"Easy"}' as n from b)
  select public.peki_apply_adaptation('${F1}', s, u, '${key}',
    jsonb_set(jsonb_set(jsonb_set(s, '{plan,weeks,0,workouts,1}', n), '{plan,weeks,0,plannedKm}', to_jsonb((s #>> '{plan,weeks,0,plannedKm}')::numeric - 1.2)), '{plan,adjustments}', (s #> '{plan,adjustments}') || jsonb_build_array(jsonb_build_object('id','${key}','createdAt',now(),'reason','synthetic','change','{}'))),
    jsonb_build_object('idempotencyKey','${key}','ruleVersion','6.11.0','trigger','app_open','action','reduce_effort','targetWorkoutId','${target}','reasonKey','synthetic','confidence','moderate',
      'before',jsonb_build_object('date',o->>'date','distanceKm',8,'durationMinutes',40,'effort','Hard'),'after',jsonb_build_object('date',o->>'date','distanceKm',6.8,'durationMinutes',34,'effort','Easy'),
      'dataBasisKeys','["synthetic"]'::jsonb,'heuristicKeys','["synthetic"]'::jsonb,'evidenceClaimIds','[]'::jsonb,'basePlanFingerprint','synthetic',
      'activityBasis',jsonb_build_object('since',since,'fingerprint',public.peki_read_activity_basis('${F1}', since)->>'fingerprint'))) ->> 'status' from w;`;
await ok(`update public.peki_coach_state set state = jsonb_set(jsonb_set(state, '{plan,weeks,0,workouts,1}', (state #> '{plan,weeks,0,workouts,0}') || '{"id":"legacy-2"}'), '{plan,weeks,0,plannedKm}', '16') where user_id='${F1}';`);
const [f1Reported, f1Refused] = await inParallel(reportF1("warning_signs"), adapt("peki-adapt:6.11.0:reduce_effort:health-race-1"));
assert.equal(f1Reported.code, 0, f1Reported.stderr);
assert.match(f1Refused.stderr, /MP409: medical_stop/, "the automation must not slip past the report");
await ok(confirmF1("warning_signs"));
const [f1Adapted, f1Later] = await inParallel(adapt("peki-adapt:6.11.0:reduce_effort:health-race-2"), reportF1("illness"));
assert.match(f1Adapted.stdout, /applied$/, f1Adapted.stderr);
assert.equal(f1Later.code, 0, f1Later.stderr);
await ok(confirmF1("illness"));

// 4. Legacy and scientific writes, a client save and reports of one account at the same time: every request ends (no
//    deadlock), and at most one plan write per stored version wins.
await ok(`select public.peki_health_confirm('${USER}', kind, reported_at) from public.peki_health_events where user_id='${USER}' and closed_at is null;`);
await ok(`insert into public.peki_scientific_previews(user_id, request_id, kind, expected_state, next_state, basis_since, basis_fingerprint, engine_version, preview_day, expires_at)
  select p.user_id, 'req-health-mix-' || g, 'create', s.state, s.state, now() - interval '60 days', public.peki_read_activity_basis(p.user_id, now() - interval '60 days')->>'fingerprint', p.engine_version, p.preview_day, p.expires_at
    from public.peki_scientific_previews p join public.peki_coach_state s using (user_id), generate_series(1, 4) g where p.user_id='${USER}' and p.request_id='req-health-race1';`);
const legacySave = `update public.peki_coach_state set state = state where user_id='${USER}';`;
const all = await Promise.all([1, 2, 3, 4].flatMap((n) => [run(commit("req-health-mix-" + n)), run(legacySave), run(record(n % 2 ? "warning_signs" : "pain")),
  run(reportF1("pain")), run(adapt("peki-adapt:6.11.0:reduce_effort:health-mix-" + n))]));
for (const result of all) assert.doesNotMatch(result.stderr, /40P01|40001|deadlock/, result.stderr);
for (const result of all.filter((r) => r.code !== 0)) assert.match(result.stderr, /MP409: (medical_stop|stale_)/, result.stderr);
assert.match(await ok(`select count(*) from public.peki_health_events where closed_at is null and user_id in ('${USER}','${F1}');`), /\n3$/, "every report was saved");
console.log("peki health concurrency passed");
