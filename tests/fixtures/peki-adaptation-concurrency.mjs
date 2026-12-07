import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const databaseUrl = process.env.DATABASE_URL;
assert.ok(databaseUrl, "DATABASE_URL must point at a disposable PostgreSQL service");
const uid = "aabbccdd-0000-4000-8000-000000000003";
const key = "peki-adapt:6.10.9.2:reduce_effort:parallel:synthetic";
const setup = `insert into auth.users(id) values ('${uid}');
insert into public.peki_coach_state(user_id,state) values ('${uid}',jsonb_build_object(
 'schemaVersion',1,'history','[]'::jsonb,'plan',jsonb_build_object(
  'engineVersion','1.1','createdAt','2026-10-01T00:00:00Z',
  'profile',jsonb_build_object('eventName','Synthetic','eventDate',(current_date+60)::text,'automaticAdaptationEnabled',true),
  'adjustments','[]'::jsonb,
  'weeks',jsonb_build_array(jsonb_build_object(
   'number',1,'startsOn',current_date::text,'endsOn',(current_date+6)::text,'phase','base','plannedKm',8,'objective','base',
   'workouts',jsonb_build_array(jsonb_build_object('id','parallel-workout','date',(current_date+3)::text,'week',1,'kind','quality','title','Synthetic','distanceKm',8,'durationMinutes',40,'structure','quality','effort','Hard','purpose','test','status','planned'))
  ))
 )
));`;
function run(sql) {
  return new Promise((resolve) => {
    const child = spawn("psql", [databaseUrl,"-X","-qAt","-v","ON_ERROR_STOP=1","-c",sql], { stdio:["ignore","pipe","pipe"] });
    let stdout="", stderr="";
    child.stdout.setEncoding("utf8").on("data",(chunk)=>stdout+=chunk);
    child.stderr.setEncoding("utf8").on("data",(chunk)=>stderr+=chunk);
    child.on("close",(code)=>resolve({code,stdout:stdout.trim(),stderr}));
  });
}
const setupResult = await run(setup);
assert.equal(setupResult.code,0,setupResult.stderr);

const requestSql = `begin;
select state as saved_state, updated_at as saved_updated_at
  from public.peki_coach_state where user_id='${uid}' \\gset
select set_config('request.jwt.claim.role','service_role',true);
select pg_sleep(0.35);
with base as (select :'saved_state'::jsonb as s),
oldw as (select s,s #> '{plan,weeks,0,workouts,0}' as w from base),
neww as (select s,w,w || jsonb_build_object('distanceKm',6.8,'durationMinutes',34,'effort','Easy') as n from oldw),
next_state as (
 select jsonb_set(
   jsonb_set(s,'{plan,weeks,0,workouts,0}',n,false),
   '{plan,adjustments}',
   (s #> '{plan,adjustments}') || jsonb_build_array(jsonb_build_object('id','${key}','createdAt',now(),'reason','synthetic','change','{}')),
   false
 ) as state, w,n
 from neww
),
with_week as (
 select jsonb_set(state,'{plan,weeks,0,plannedKm}','6.8'::jsonb,false) as state,w,n from next_state
)
select public.peki_apply_adaptation(
 '${uid}'::uuid,
 :'saved_state'::jsonb,
 :'saved_updated_at'::timestamptz,
 '${key}',
 state,
 jsonb_build_object(
  'idempotencyKey','${key}','ruleVersion','6.10.9.2','trigger','workout_feedback','action','reduce_effort',
  'targetWorkoutId','parallel-workout','reasonKey','synthetic parallel test','confidence','moderate',
  'before',jsonb_build_object('date',w->>'date','distanceKm',8,'durationMinutes',40,'effort','Hard'),
  'after',jsonb_build_object('date',n->>'date','distanceKm',6.8,'durationMinutes',34,'effort','Easy'),
  'dataBasisKeys',jsonb_build_array('synthetic'),'heuristicKeys',jsonb_build_array('synthetic'),
  'evidenceClaimIds','[]'::jsonb,'basePlanFingerprint','synthetic'
 )
) from with_week;
commit;`;
const results = await Promise.all([run(requestSql),run(requestSql)]);
assert.ok(results.every((result)=>result.code===0),`parallel RPC call failed: ${JSON.stringify(results)}`);
const statuses = results.map((result)=>JSON.parse(result.stdout).status).sort();
assert.deepEqual(statuses,["applied","duplicate"],`expected one apply and one idempotent duplicate: ${JSON.stringify(results)}`);
const verify = await run(`select (select count(*) from public.peki_adaptation_events where user_id='${uid}' and idempotency_key='${key}') || ':' || (select state #>> '{plan,weeks,0,workouts,0,distanceKm}' from public.peki_coach_state where user_id='${uid}');`);
assert.equal(verify.code,0,verify.stderr);
assert.equal(verify.stdout,"1:6.8");
console.log("parallel PEKI adaptation: one apply, one duplicate, one audit row, one plan update");
