// Phase 6.18: concurrency checks for the PEKI adaptation safety migration.
// Runs against the disposable CI database after peki-adaptation-safety-assertions.sql.
// Synthetic users only. Each scenario uses real parallel psql sessions.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const databaseUrl = process.env.DATABASE_URL;
assert.ok(databaseUrl, "DATABASE_URL must point at a disposable PostgreSQL service");

function run(sql) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn("psql", [databaseUrl, "-X", "-qAt", "-v", "ON_ERROR_STOP=1"], { stdio: ["pipe", "pipe", "pipe"] });
    child.stdin.end(sql);
    let stdout = "", stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => stdout += chunk);
    child.stderr.setEncoding("utf8").on("data", (chunk) => stderr += chunk);
    child.on("close", (code) => resolve({ code, stdout: stdout.trim(), stderr, ms: Date.now() - started }));
  });
}
async function ok(sql) {
  const result = await run(sql);
  assert.equal(result.code, 0, result.stderr);
  return result.stdout;
}
const status = (result) => { assert.equal(result.code, 0, result.stderr); return JSON.parse(result.stdout.split("\n").at(-1)).status; };

// Shared SQL helpers, created per session (pg_temp is session-local).
const helpers = `
create function pg_temp.plan(p_ids text[]) returns jsonb language sql as $$
 select jsonb_build_object('schemaVersion',1,'history','[]'::jsonb,'plan',jsonb_build_object(
  'engineVersion','1.1','createdAt','2026-10-01T00:00:00Z',
  'profile',jsonb_build_object('eventName','Synthetic','eventDate',(current_date+60)::text,'automaticAdaptationEnabled',true),
  'adjustments','[]'::jsonb,
  'weeks',jsonb_build_array(jsonb_build_object('number',1,'startsOn',current_date::text,'endsOn',(current_date+10)::text,'phase','base',
   'plannedKm',8*cardinality(p_ids),'objective','base','workouts',
   (select jsonb_agg(jsonb_build_object('id',id,'date',(current_date+2+ord::int)::text,'week',1,'kind','quality','title','Synthetic',
     'distanceKm',8,'durationMinutes',40,'structure','q','effort','Hard','purpose','t','status','planned') order by ord)
    from unnest(p_ids) with ordinality u(id,ord))))))
$$;
create function pg_temp.req(p_state jsonb, p_index int, p_key text, p_basis jsonb, out next_state jsonb, out event jsonb) language plpgsql as $$
declare v_old jsonb := p_state #> array['plan','weeks','0','workouts',p_index::text]; v_new jsonb;
begin
 v_new := v_old || jsonb_build_object('distanceKm',6.8,'durationMinutes',34,'effort','Easy');
 next_state := jsonb_set(p_state, array['plan','weeks','0','workouts',p_index::text], v_new, false);
 next_state := jsonb_set(next_state,'{plan,weeks,0,plannedKm}',to_jsonb((p_state #>> '{plan,weeks,0,plannedKm}')::numeric-1.2),false);
 next_state := jsonb_set(next_state,'{plan,adjustments}',(p_state #> '{plan,adjustments}') || jsonb_build_array(jsonb_build_object('id',p_key,'createdAt',now(),'reason','s','change','{}')),false);
 event := jsonb_build_object('idempotencyKey',p_key,'ruleVersion','6.10.9.2','trigger','workout_feedback','action','reduce_effort',
  'targetWorkoutId',v_old->>'id','reasonKey','synthetic concurrency','confidence','moderate',
  'before',jsonb_build_object('date',v_old->>'date','distanceKm',8,'durationMinutes',40,'effort','Hard'),
  'after',jsonb_build_object('date',v_new->>'date','distanceKm',6.8,'durationMinutes',34,'effort','Easy'),
  'dataBasisKeys','["s"]'::jsonb,'heuristicKeys','["s"]'::jsonb,'evidenceClaimIds','[]'::jsonb,'basePlanFingerprint','s','activityBasis',p_basis);
end $$;
create function pg_temp.basis(p_uid uuid) returns jsonb language sql as $$
 select jsonb_build_object('since',(now()-interval '58 days')::text,'fingerprint',(public.peki_read_activity_basis(p_uid, now()-interval '58 days')->>'fingerprint'))
$$;
set request.jwt.claim.role='service_role';
`;

// 1. Undo racing a re-application under a new key: never ends with the undone change applied again.
for (let round = 1; round <= 6; round += 1) {
  const uid = `aabbccdd-0000-4000-8000-0000000e${String(round).padStart(4, "0")}`;
  await ok(`insert into auth.users(id) values ('${uid}');` + helpers + `
insert into public.peki_coach_state(user_id,state) values ('${uid}', pg_temp.plan(array['r']));`);
  const applied = await ok(helpers + `
select public.peki_apply_adaptation('${uid}', s.state, s.updated_at, 'peki-adapt:conc:revert:${round}:000000000000000001', r.next_state, r.event)->>'eventId'
  from public.peki_coach_state s, pg_temp.req(s.state, 0, 'peki-adapt:conc:revert:${round}:000000000000000001', pg_temp.basis('${uid}')) r
 where s.user_id='${uid}';`);
  const eventId = applied.split("\n").at(-1);
  // The re-application expects the plan as it will be after the undo (the before state).
  const reapply = helpers + `
begin;
select pg_sleep(${round % 2 ? 0.05 : 0.25});
select public.peki_apply_adaptation('${uid}', e.before_state, s.updated_at, 'peki-adapt:conc:revert:${round}:000000000000000002', r.next_state, r.event)
  from public.peki_adaptation_events e, public.peki_coach_state s,
       pg_temp.req(e.before_state, 0, 'peki-adapt:conc:revert:${round}:000000000000000002', pg_temp.basis('${uid}')) r
 where e.id='${eventId}' and s.user_id='${uid}';
commit;`;
  const revert = helpers + `
begin;
select pg_sleep(${round % 2 ? 0.25 : 0.05});
select public.peki_revert_adaptation('${uid}', '${eventId}');
commit;`;
  const [a, b] = await Promise.all([run(reapply), run(revert)]);
  const reapplyStatus = status(a);
  assert.equal(status(b), "reverted", "the undo itself always succeeds");
  assert.ok(["stale", "reverted_by_user"].includes(reapplyStatus), `round ${round}: unexpected re-application result ${reapplyStatus}`);
  const final = await ok(`select (select count(*) from public.peki_adaptation_events where user_id='${uid}') || ':' ||
    (select state #>> '{plan,weeks,0,workouts,0,distanceKm}' from public.peki_coach_state where user_id='${uid}');`);
  assert.equal(final, "1:8", `round ${round}: the undone change must stay undone`);
}

// 2. The same new key sent twice in parallel after an undo: both refused, nothing written.
{
  const uid = "aabbccdd-0000-4000-8000-0000000f0001";
  await ok(`insert into auth.users(id) values ('${uid}');` + helpers + `
insert into public.peki_coach_state(user_id,state) values ('${uid}', pg_temp.plan(array['p']));
select public.peki_revert_adaptation('${uid}', (public.peki_apply_adaptation('${uid}', s.state, s.updated_at, 'peki-adapt:conc:twice:0000000000000000001', r.next_state, r.event)->>'eventId')::uuid)
  from public.peki_coach_state s, pg_temp.req(s.state, 0, 'peki-adapt:conc:twice:0000000000000000001', pg_temp.basis('${uid}')) r where s.user_id='${uid}';`);
  const again = helpers + `
begin;
select pg_sleep(0.2);
select public.peki_apply_adaptation('${uid}', s.state, s.updated_at, 'peki-adapt:conc:twice:0000000000000000002', r.next_state, r.event)
  from public.peki_coach_state s, pg_temp.req(s.state, 0, 'peki-adapt:conc:twice:0000000000000000002', pg_temp.basis('${uid}')) r where s.user_id='${uid}';
commit;`;
  const results = await Promise.all([run(again), run(again)]);
  assert.deepEqual(results.map(status), ["reverted_by_user", "reverted_by_user"]);
  assert.equal(await ok(`select count(*) from public.peki_adaptation_events where user_id='${uid}';`), "1");
}

// 3. An activity committed after the fingerprint was taken but before the apply → stale.
//    Session A takes the fingerprint, waits; session B inserts and commits; A applies.
{
  const uid = "aabbccdd-0000-4000-8000-0000000f0002";
  await ok(`insert into auth.users(id) values ('${uid}');` + helpers + `
insert into public.peki_coach_state(user_id,state) values ('${uid}', pg_temp.plan(array['x']));`);
  const apply = helpers + `
create temp table basis as select pg_temp.basis('${uid}') as b;
select pg_sleep(0.4);
select public.peki_apply_adaptation('${uid}', s.state, s.updated_at, 'peki-adapt:conc:basis:0000000000000000001', r.next_state, r.event)
  from public.peki_coach_state s, basis, pg_temp.req(s.state, 0, 'peki-adapt:conc:basis:0000000000000000001', basis.b) r where s.user_id='${uid}';`;
  const insert = `select pg_sleep(0.1);
insert into public.activities(id,user_id,activity_type,validation_status,activity_date,duration_minutes,distance_km)
values ('f2f2f2f2-0000-4000-8000-000000000001','${uid}','running','verified',now()-interval '1 hour',50,10);`;
  const [a, b] = await Promise.all([run(apply), run(insert)]);
  assert.equal(b.code, 0, b.stderr);
  assert.equal(status(a), "stale");
  assert.equal(await ok(`select count(*) from public.peki_adaptation_events where user_id='${uid}';`), "0");
}

// 4. A writer that holds an uncommitted change (row lock) on the user's activity does not make
//    the apply wait: the fingerprint is a plain read. The uncommitted change is invisible, the
//    adaptation applies, and the writer commits afterwards (ordered after the adaptation; the
//    app's next evaluation sees it). No deadlock, no unbounded wait.
{
  const uid = "aabbccdd-0000-4000-8000-0000000f0003";
  await ok(`insert into auth.users(id) values ('${uid}');
insert into public.activities(id,user_id,activity_type,validation_status,activity_date,duration_minutes,distance_km)
values ('f3f3f3f3-0000-4000-8000-000000000001','${uid}','running','verified',now()-interval '2 days',40,7);` + helpers + `
insert into public.peki_coach_state(user_id,state) values ('${uid}', pg_temp.plan(array['y']));`);
  const writer = `begin;
update public.activities set distance_km = 12 where id = 'f3f3f3f3-0000-4000-8000-000000000001';
insert into public.garmin_activity_imports(user_id,provider_activity_id,activity_type,started_at,duration_seconds,distance_meters,data_quality)
values ('${uid}','conc-g1','running',now()-interval '1 hour',3600,12000,'complete');
select pg_sleep(1.5);
commit;`;
  const apply = helpers + `
select pg_sleep(0.3);
select public.peki_apply_adaptation('${uid}', s.state, s.updated_at, 'peki-adapt:conc:nowait:000000000000000001', r.next_state, r.event)
  from public.peki_coach_state s, pg_temp.req(s.state, 0, 'peki-adapt:conc:nowait:000000000000000001', pg_temp.basis('${uid}')) r where s.user_id='${uid}';`;
  const [w, a] = await Promise.all([run(writer), run(apply)]);
  assert.equal(w.code, 0, w.stderr);
  assert.equal(status(a), "applied");
  assert.ok(a.ms < 1300, `apply must not wait for the writer (took ${a.ms} ms)`);
  // The writer committed after the adaptation; both changes are kept.
  assert.equal(await ok(`select (select count(*) from public.peki_adaptation_events where user_id='${uid}') || ':' ||
    (select distance_km from public.activities where id='f3f3f3f3-0000-4000-8000-000000000001');`), "1:12");
}

// 5. The plan-row lock still serialises parallel applies with the same key (one applied, one duplicate).
{
  const uid = "aabbccdd-0000-4000-8000-0000000f0004";
  await ok(`insert into auth.users(id) values ('${uid}');` + helpers + `
insert into public.peki_coach_state(user_id,state) values ('${uid}', pg_temp.plan(array['z']));`);
  const sql = helpers + `
begin;
create temp table snap as select s.state, s.updated_at, pg_temp.basis('${uid}') as b from public.peki_coach_state s where s.user_id='${uid}';
select pg_sleep(0.3);
select public.peki_apply_adaptation('${uid}', snap.state, snap.updated_at, 'peki-adapt:conc:same:00000000000000000001', r.next_state, r.event)
  from snap, pg_temp.req(snap.state, 0, 'peki-adapt:conc:same:00000000000000000001', snap.b) r;
commit;`;
  const results = await Promise.all([run(sql), run(sql)]);
  assert.deepEqual(results.map(status).sort(), ["applied", "duplicate"]);
}

// 6. ABA across real sessions (Codex P1), three rounds: a writer session changes the run A → B and
//    commits, later B → A and commits. The analysing session reads (rows + fingerprint, one
//    statement) while B is committed and applies after A is back → stale every time.
for (let round = 1; round <= 3; round += 1) {
  const uid = `aabbccdd-0000-4000-8000-0000000a${String(round).padStart(4, "0")}`;
  const runId = `abababab-0000-4000-8000-00000000000${round}`;
  await ok(`insert into auth.users(id) values ('${uid}');
insert into public.activities(id,user_id,activity_type,validation_status,activity_date,duration_minutes,distance_km)
values ('${runId}','${uid}','running','verified',now()-interval '2 days',40,7);` + helpers + `
insert into public.peki_coach_state(user_id,state) values ('${uid}', pg_temp.plan(array['aba']));`);
  const writer = `select pg_sleep(0.05);
update public.activities set distance_km = 14 where id = '${runId}';
select pg_sleep(0.6);
update public.activities set distance_km = 7 where id = '${runId}';`;
  const analyse = helpers + `
select pg_sleep(0.35);
create temp table basis as select public.peki_read_activity_basis('${uid}', now()-interval '58 days') as b;
select (b #>> '{activities,0,distance_km}') from basis;
select pg_sleep(0.7);
select public.peki_apply_adaptation('${uid}', s.state, s.updated_at, 'peki-adapt:conc:aba:${round}:00000000000000001', r.next_state, r.event)
  from public.peki_coach_state s, basis,
       pg_temp.req(s.state, 0, 'peki-adapt:conc:aba:${round}:00000000000000001',
                   jsonb_build_object('since', basis.b->>'since', 'fingerprint', basis.b->>'fingerprint')) r
 where s.user_id='${uid}';`;
  const [w, a] = await Promise.all([run(writer), run(analyse)]);
  assert.equal(w.code, 0, w.stderr);
  assert.equal(a.code, 0, a.stderr);
  const lines = a.stdout.split("\n").filter((line) => line.trim() !== "");
  assert.equal(lines.at(-2), "14", `round ${round}: the analysis must have read B`);
  assert.equal(JSON.parse(lines.at(-1)).status, "stale", `round ${round}: A→B→A must not apply`);
  assert.equal(await ok(`select count(*) from public.peki_adaptation_events where user_id='${uid}';`), "0");
}

// Review 2 (P2): parallel saves through the owner's save RPC, as the authenticated user.
const ownerHelpers = (uid) => `
create function pg_temp.save_try(p_new jsonb, p_expected jsonb) returns text language plpgsql as $$
begin perform public.peki_save_coach_state(p_new, p_expected); return 'ok';
exception when others then return sqlstate; end $$;
create function pg_temp.replacement(p_current jsonb, p_plan_id text) returns jsonb language sql as $$
 select jsonb_build_object('schemaVersion',1,'history',coalesce(p_current->'history','[]'::jsonb) || jsonb_build_array(p_current->'plan'),
  'plan',jsonb_set(jsonb_set(jsonb_set(p_current->'plan','{planId}',to_jsonb(p_plan_id)),'{createdAt}',to_jsonb(now()::text)),'{adjustments}','[]'::jsonb))
$$;
select set_config('request.jwt.claim.sub','${uid}',false);
set role authenticated;
select state::text as s from public.peki_coach_state where user_id='${uid}' \\gset
select pg_sleep(0.3);
`;
const lastLine = (result) => { assert.equal(result.code, 0, result.stderr); return result.stdout.split("\n").filter(Boolean).at(-1); };

// 7. A normal edit and an identity manipulation from the same expected state, in parallel. The
//    first session saves and keeps its transaction open; the second one saves while it is open. The order is
//    enforced with advisory locks (visible in pg_locks), not with sleeps: under load the sleeps of the two
//    sessions could swap, and the other – equally correct – refusal code was reported (O7). Odd rounds: manipulation first (refused by the identity guard,
//    so the edit is saved); even rounds: edit first (the manipulation is then stale). The
//    identity never changes.
const orderHelpers = `
create function pg_temp.wait_lock(p_key int, p_present boolean) returns void language plpgsql as $$
begin
 for i in 1..2000 loop
  if exists(select 1 from pg_locks where locktype='advisory' and classid=7 and objid=p_key and granted) = p_present then return; end if;
  perform pg_sleep(0.01);
 end loop;
 raise exception 'order of the sessions not reached (key %, %)', p_key, p_present;
end $$;
create function pg_temp.wait_blocked() returns void language plpgsql as $$
begin
 for i in 1..2000 loop
  if exists(select 1 from pg_locks where locktype='transactionid' and not granted and transactionid=pg_current_xact_id()::xid) then return; end if;
  perform pg_sleep(0.01);
 end loop;
 raise exception 'the second session never waited for the row lock';
end $$;
`;
for (let round = 1; round <= 4; round += 1) {
  const uid = `aabbccdd-0000-4000-8000-0000000b${String(round).padStart(4, "0")}`;
  await ok(`insert into auth.users(id) values ('${uid}');` + helpers + `
insert into public.peki_coach_state(user_id,state) values ('${uid}', jsonb_set(pg_temp.plan(array['a','b']), '{plan,planId}', '"8888888${round}-8888-4888-8888-888888888888"'));`);
  const editSave = `select pg_temp.save_try(jsonb_set(:'s'::jsonb, '{plan,profile,eventName}', '"Edited"'), :'s'::jsonb);`;
  const forgeSave = `select pg_temp.save_try(jsonb_set(jsonb_set(:'s'::jsonb, '{plan,planId}', '"99999999-9999-4999-8999-999999999999"'), '{plan,createdAt}', '"2030-01-01T00:00:00Z"'), :'s'::jsonb);`;
  const forgeFirst = round % 2 === 1;
  const [saved, ready] = [round * 2, round * 2 + 1];
  // Both sessions read the state first; a refused save holds no row lock, a saved edit does until its commit.
  const first = orderHelpers + ownerHelpers(uid) + `select pg_temp.wait_lock(${ready}, true);\nbegin;\n${forgeFirst ? forgeSave : editSave}\nselect pg_advisory_xact_lock(7, ${saved});\n`
    + (forgeFirst ? `select pg_temp.wait_lock(${ready}, false);` : "select pg_temp.wait_blocked();") + "\ncommit;";
  const second = orderHelpers + ownerHelpers(uid) + `select pg_advisory_lock(7, ${ready});\nselect pg_temp.wait_lock(${saved}, true);\n${forgeFirst ? editSave : forgeSave}\nselect pg_advisory_unlock(7, ${ready});`;
  const [a, b] = (await Promise.all([run(first), run(second)])).map((result) => {
    assert.equal(result.code, 0, result.stderr);
    return result.stdout.split("\n").filter((line) => line === "ok" || /^[0-9A-Z]{5}$/.test(line)).at(-1);
  });
  const [forged, edited] = forgeFirst ? [a, b] : [b, a];
  assert.equal(edited, "ok", `round ${round}: the normal edit must be saved`);
  assert.equal(forged, forgeFirst ? "22023" : "MP409", `round ${round}: identity manipulation must be refused`);
  assert.equal(await ok(`select state #>> '{plan,planId}' || '|' || (state #>> '{plan,profile,eventName}') from public.peki_coach_state where user_id='${uid}';`),
    `8888888${round}-8888-4888-8888-888888888888|Edited`);
}

// 8. Two explicit plan replacements from the same expected state, in parallel: exactly one wins,
//    the other is stale (MP409); the history holds the previous plan exactly once.
for (let round = 1; round <= 4; round += 1) {
  const uid = `aabbccdd-0000-4000-8000-0000000c${String(round).padStart(4, "0")}`;
  await ok(`insert into auth.users(id) values ('${uid}');` + helpers + `
insert into public.peki_coach_state(user_id,state) values ('${uid}', jsonb_set(pg_temp.plan(array['a']), '{plan,planId}', '"aaaaaaa${round}-aaaa-4aaa-8aaa-aaaaaaaaaaaa"'));`);
  const replace = (id) => ownerHelpers(uid) + `select pg_temp.save_try(pg_temp.replacement(:'s'::jsonb, '${id}'), :'s'::jsonb);`;
  const results = (await Promise.all([run(replace("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")), run(replace("cccccccc-cccc-4ccc-8ccc-cccccccccccc"))])).map(lastLine);
  assert.deepEqual([...results].sort(), ["MP409", "ok"], `round ${round}: ${results}`);
  const winner = results[0] === "ok" ? "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" : "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  assert.equal(await ok(`select (state #>> '{plan,planId}') || '|' || jsonb_array_length(state->'history') || '|' || (state #>> '{history,0,planId}') from public.peki_coach_state where user_id='${uid}';`),
    `${winner}|1|aaaaaaa${round}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`);
}

// 9. An explicit replacement racing a server adaptation of the old plan: either the adaptation
//    lands first (the replacement is then stale) or the replacement does (the adaptation is then
//    stale). Never both, never an adaptation inside the new plan.
for (let round = 1; round <= 4; round += 1) {
  const uid = `aabbccdd-0000-4000-8000-0000000d${String(round).padStart(4, "0")}`;
  await ok(`insert into auth.users(id) values ('${uid}');` + helpers + `
insert into public.peki_coach_state(user_id,state) values ('${uid}', jsonb_set(pg_temp.plan(array['a']), '{plan,planId}', '"ddddddd${round}-dddd-4ddd-8ddd-dddddddddddd"'));`);
  const apply = helpers + `
begin;
create temp table snap as select s.state, s.updated_at, pg_temp.basis('${uid}') as b from public.peki_coach_state s where s.user_id='${uid}';
select pg_sleep(0.3);
select public.peki_apply_adaptation('${uid}', snap.state, snap.updated_at, 'peki-adapt:conc:repl:0000000000000000000${round}', r.next_state, r.event)
  from snap, pg_temp.req(snap.state, 0, 'peki-adapt:conc:repl:0000000000000000000${round}', snap.b) r;
commit;`;
  const replace = ownerHelpers(uid) + `select pg_temp.save_try(pg_temp.replacement(:'s'::jsonb, 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'), :'s'::jsonb);`;
  const [applied, replaced] = await Promise.all([run(apply), run(replace)]);
  const outcome = `${status(applied)}/${lastLine(replaced)}`;
  assert.ok(["applied/MP409", "stale/ok"].includes(outcome), `round ${round}: ${outcome}`);
  const state = await ok(`select (state #>> '{plan,planId}') || '|' || jsonb_array_length(state #> '{plan,adjustments}') from public.peki_coach_state where user_id='${uid}';`);
  assert.equal(state, outcome === "stale/ok" ? "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee|0" : `ddddddd${round}-dddd-4ddd-8ddd-dddddddddddd|1`);
}

console.log("PEKI adaptation safety concurrency: undo race, repeated keys, activity race, no-wait, ABA and plan identity checks passed");
