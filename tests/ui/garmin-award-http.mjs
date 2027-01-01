import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { selectAutomaticGarminAwardCandidates, prepareAward } from "../../shared/domain/exp/awardService.ts";
const {MYLVL_TEST_DB_URL:db,MYLVL_TEST_SUPABASE_URL:base,MYLVL_TEST_ANON_KEY:anon,
 MYLVL_TEST_GARMIN_EDGE_URL:edge,GARMIN_TEST_OWNER_ID:uid,GARMIN_TEST_OWNER_EMAIL:email,
 GARMIN_TEST_OWNER_PASSWORD:password}=process.env;
assert.ok(db&&base&&anon&&edge&&uid&&email&&password);
const q=x=>"'"+String(x).replaceAll("'","''")+"'";
const sql=x=>execFileSync("psql",[db,"-X","-qAt","-v","ON_ERROR_STOP=1","-c","set request.jwt.claim.role='service_role'; "+x],{encoding:"utf8"}).trim();
// Use the existing Coach Peki link table definition in the disposable database.
const pekiSchema=readFileSync(new URL("../../supabase/migrations/20261129120000_peki_coach_state.sql",import.meta.url),"utf8");
const linkTable=pekiSchema.match(/create table if not exists public\.peki_activity_links \([\s\S]*?\n\);/i);
assert.ok(linkTable);
sql(linkTable[0]);
const login=await fetch(base+"/auth/v1/token?grant_type=password",{method:"POST",headers:{apikey:anon,"content-type":"application/json"},body:JSON.stringify({email,password})});
assert.equal(login.status,200);const session=await login.json();
async function call(body){
 const r=await fetch(edge,{method:"POST",headers:{apikey:anon,authorization:"Bearer "+session.access_token,"content-type":"application/json"},body:JSON.stringify(body)});
 const result=await r.json();assert.equal(r.status,200,JSON.stringify(result));return result;
}
function seed(id,date){
 const key=randomUUID();
 const a={activity_type:"running",activity_date:date,duration_minutes:30,distance_km:5,source:"manual"};
 const r=JSON.parse(sql("select public.reserve_screenshot_activity_award("+q(uid)+","+q(key)+","+q(JSON.stringify(a))+"::jsonb)"));
 sql("insert into public.garmin_activity_imports(user_id,provider_activity_id,activity_type,started_at,duration_seconds,distance_meters,data_quality) values ("+
  [q(uid),q(id),"'running'",q(date),"1800","5000","'complete'"].join(",")+")");
 sql("insert into public.peki_activity_links(user_id,activity_id,workout_id) values ("+[q(uid),q(r.activity_id),q(id)].join(",")+")");
 return r.activity_id;
}
const at=new Date(Date.now()-7200000).toISOString();
const activity=seed("http-manual",at);
const preview=await call({action:"preview_awards"});
assert.equal(preview.activities.find(x=>x.providerActivityId==="http-manual").selectable,true);
const awarded=await call({action:"award_pending",confirmAward:true,providerActivityIds:["http-manual"]});
assert.equal(awarded.summary.expAwarded,500);
const retry=await call({action:"award_pending",confirmAward:true,providerActivityIds:["http-manual"]});
assert.equal(retry.summary.expAwarded,0);
assert.equal(sql("select count(*)||':'||sum(exp_amount) from public.experience_transactions where user_id="+q(uid)+" and activity_id="+q(activity)),"1:500");
const at2=new Date(Date.now()-3600000).toISOString();
const activity2=seed("http-auto",at2);
sql("insert into public.garmin_exp_award_activation(user_id,activated_at) values ("+q(uid)+","+q(new Date(Date.now()-86400000).toISOString())+") on conflict do nothing");
const next=await call({action:"preview_awards"});
const rows=next.activities.map(x=>({provider_activity_id:x.providerActivityId,started_at:x.date,reason:x.reason}));
assert.ok(selectAutomaticGarminAwardCandidates(rows,new Set(["http-auto"]),Date.now()-86400000).some(x=>x.provider_activity_id==="http-auto"));
const r=JSON.parse(sql("select public.reserve_garmin_activity_award("+q(uid)+",'http-auto','automatic')"));
assert.equal(r.activity_id,activity2);
const p=prepareAward(r,r.request_key);
sql("select public.finalize_activity_award("+[q(uid),q(p.requestKey),q(p.status),p.xp,q(p.validationStatus),q(p.ruleVersion),q(JSON.stringify(p.metadata))+"::jsonb"].join(",")+")");
assert.equal(sql("select count(*)||':'||sum(exp_amount) from public.experience_transactions where user_id="+q(uid)+" and activity_id="+q(activity2)),"1:500");
for(const [id,activityId] of [["http-manual",activity],["http-auto",activity2]]){
 assert.equal(sql("select count(*) from public.peki_activity_links where user_id="+q(uid)+" and activity_id="+q(activityId)+" and workout_id="+q(id)),"1");
}
console.log("Garmin HTTP preview and confirmed award, automatic selection and booking, identity and retry passed");

const digest = () => randomUUID().replaceAll("-","") + randomUUID().replaceAll("-","");
// R1: use the real award handler alongside the Garmin server on a separate loopback port.
const { spawn } = await import("node:child_process");
const origin = process.env.MYLVL_TEST_APP_URL;
const awardUrl = "http://127.0.0.1:8011/";
const server = spawn("deno", ["run", "--allow-env", "--allow-net", "-"], {
  env: { ...process.env, SUPABASE_URL: base, SUPABASE_ANON_KEY: anon,
    SUPABASE_SERVICE_ROLE_KEY: process.env.MYLVL_TEST_ADMIN_KEY, ALLOWED_ORIGINS: origin },
  stdio: ["pipe", "ignore", "inherit"],
});
server.stdin.end('const serve = Deno.serve; Deno.serve = handler => serve({hostname:"127.0.0.1",port:8011},handler); await import("./supabase/functions/award-activity/index.ts");');
async function submit(activity, requestKey = randomUUID(), status = 200) {
  const res = await fetch(awardUrl, { method: "POST", headers: {
    origin, apikey: anon, authorization: "Bearer " + session.access_token, "content-type": "application/json",
  }, body: JSON.stringify({ requestKey, activity }) });
  assert.equal(res.status, status, activity.type + " " + activity.source);
  return res.json();
}
try {
  for (let i = 0; i < 120; i++) {
    if ((await fetch(awardUrl, { method: "OPTIONS", headers: { origin } }).catch(() => null))?.ok) break;
    assert.ok(server.exitCode === null && i < 119, "award handler startup failed");
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  const oldApp = {type:"running",date:"2026-12-28T09:00:00Z",distance:5,duration:40,source:"screenshot",screenshotConfirmed:true};
  await submit(oldApp,randomUUID(),426);
  await submit({...oldApp,proofDigest:digest()},randomUUID(),503);
  await submit({...oldApp,proofDigest:digest(),notes:"x".repeat(17000)},randomUUID(),413);
  execFileSync("psql",[db,"-X","-v","ON_ERROR_STOP=1","-1","-f","supabase/migrations/20261231210000_exp_live_screenshot.sql","-f","tests/fixtures/exp-live-migration-assertions.sql","-f","supabase/migrations/20270101060000_screenshot_bundle.sql","-f","tests/fixtures/screenshot-bundle.sql"]);
for (const role of ["anon","authenticated","service_role"]) {
  for (const privilege of ["SELECT","INSERT","UPDATE","DELETE","TRUNCATE","REFERENCES","TRIGGER","MAINTAIN"])
    assert.equal(sql("select has_table_privilege("+q(role)+",'public.screenshot_evidence',"+q(privilege)+")"),"f");
  for (const fn of ["reserve_before_evidence","reserve_screenshot_activity_award"])
    assert.equal(sql("select has_function_privilege("+q(role)+","+q("public."+fn+"(uuid,uuid,jsonb)")+",'EXECUTE')"),
      role==="service_role" && fn==="reserve_screenshot_activity_award" ? "t":"f");
}
assert.equal(sql("select relrowsecurity and not exists(select from pg_policies where tablename='screenshot_evidence') from pg_class where oid='public.screenshot_evidence'::regclass"),"t");
assert.equal(sql("select count(*) from pg_class c cross join lateral aclexplode(c.relacl) x where c.oid='public.screenshot_evidence'::regclass and x.grantee=0"),"0");
sql("begin; create role live_inherited; grant select on public.screenshot_evidence to live_inherited; grant live_inherited to authenticated; do $test$ begin if not has_table_privilege('authenticated','public.screenshot_evidence','SELECT') then raise exception 'missing inheritance'; end if; end $test$; rollback;");

  await new Promise(resolve=>setTimeout(resolve,1200));
  assert.equal(sql("select has_function_privilege('authenticated','public.book_screenshot_v2(uuid,jsonb,jsonb)','execute')"),"f");
  assert.equal(sql("select has_function_privilege('anon','public.book_screenshot_v2(uuid,jsonb,jsonb)','execute')"),"f");
  assert.equal(sql("select has_function_privilege('service_role','public.book_screenshot_v2(uuid,jsonb,jsonb)','execute')"),"t");
  sql("do $test$ begin perform public.reserve_screenshot_activity_award("+q(uid)+",gen_random_uuid(),'{\"source\":\"screenshot\"}'); raise exception 'legacy accepted'; exception when sqlstate 'MP503' then null; end $test$");
  sql("update public.exp_award_maintenance set state='frozen' where id");
  await submit({...oldApp,proofDigest:digest()},randomUUID(),503);
  assert.equal(sql("select count(*) from public.screenshot_evidence"),"0");
  sql("update public.exp_award_maintenance set state='open' where id");
  // Zurich 12:00 manual, 13:20 import, exact retry and edited 12:10 retry.
  const day = "2026-12-31";
  const atTime = time => day + "T" + time + ":00+01:00";
  const entry = { type:"running", date:atTime("12:00"), distance:6.1, duration:45, source:"manual" };
  const original = (await submit(entry)).activity_id;
  sql("insert into public.peki_activity_links(user_id,activity_id,workout_id) values ("+[q(uid),q(original),"'live-proof'"].join(",")+")");
  const shot = { ...entry, source:"screenshot", screenshotConfirmed:true, date:atTime("13:20"),
    duration:45.83, durationSeconds:2750, calories:462, steps:6778, targetId:original, proofDigest:digest() };
  await submit({...shot,proofDigest:undefined},randomUUID(),426);
  assert.equal((await submit({...shot,targetId:undefined})).status,"choose_manual");
  const quote = {activity_type:"running",activity_date:shot.date,distance_km:6.1,duration_minutes:45.83,calories:462,
    source:"screenshot",screenshot_confirmed:true,target_id:original,proof_digest:shot.proofDigest};
  assert.equal(JSON.parse(sql("select public.book_screenshot_v2("+q(uid)+","+q(JSON.stringify(quote))+",null)")).quote,true);
  assert.equal(sql("select count(*) from public.activity_award_attempts where activity_id="+q(original)+" and status='pending'"),"0");
  assert.equal(sql("select count(*) from public.experience_transactions where activity_id="+q(original)),"0");
  const before = Number(sql("select total_exp from public.user_progress where user_id="+q(uid)));
  const firstKey = randomUUID();
  const proofDigests = [shot.proofDigest,digest(),digest(),digest(),digest()].sort();
  const group = {...shot,proofDigest:undefined,proofDigests};
  assert.equal(JSON.parse(sql("select public.book_screenshot_bundle("+q(uid)+","+q(JSON.stringify({...quote,proof_digests:proofDigests}))+",null)")).quote,true);
  assert.equal(sql("select count(*) from public.screenshot_evidence where user_id="+q(uid)),"0");
  await submit({...group,proofDigests:[...proofDigests,digest()]},randomUUID(),422);
  const [first, retry] = await Promise.all([submit(group,firstKey),submit({...group,proofDigests:[...proofDigests].reverse()})]);
  assert.equal(retry.activity_id,original);
  for (const proofDigest of proofDigests) assert.equal((await submit({...shot,proofDigest})).activity_id,original);
  await submit({...group,proofDigests:[digest(),shot.proofDigest]},randomUUID(),409);
  await submit(shot, firstKey);
  for (const patch of [{date:atTime("12:10")},{date:"2026-12-30T13:20:00Z"},{distance:6.2},
    {duration:47,durationSeconds:2820},{calories:500},{steps:7000},{targetId:randomUUID()}])
    assert.equal((await submit({...shot,...patch})).activity_id,original);
  await submit({...shot,sourceKey:"renamed.png"});
  const { permanentProgressForXp } = await import("../../shared/domain/exp/gameEngine.ts");
  assert.equal(sql("select total_exp||':'||current_level from public.user_progress where user_id="+q(uid)),
    (before+610)+":"+permanentProgressForXp(before+610).level);
  assert.equal(sql("select count(*) from public.peki_activity_links where workout_id='live-proof' and activity_id="+q(original)),"1");
  assert.equal(sql("select count(*) from public.activities where id="+q(original)+" and metadata->>'duration_seconds'='2750'"),"1");
  const summary = sql("select count(distinct a.id),sum(a.distance_km),sum(a.duration_minutes),sum(a.steps),sum(t.exp_amount) from public.activities a left join public.experience_transactions t on t.activity_id=a.id where a.user_id="+q(uid)+" and a.activity_type='running' and a.distance_km=6.1 and a.activity_date::date="+q(day));
  console.log("LIVE rows|km|minutes|steps|EXP", summary, "same ID", first.activity_id === original);
  assert.deepEqual(summary.split("|").map(Number), [1,6.1,45.83,6778,610]);
  assert.equal(first.activity_id,original);
  const differentBytes = {...shot,targetId:undefined,date:atTime("12:10"),proofDigest:digest()};
  const warning = await submit(differentBytes);
  assert.equal(warning.status,"possible_duplicate");
  assert.equal(warning.match,original);
  const linked = await submit({...differentBytes,proofDetails:{selection:"same",match:warning.match}});
  assert.equal(linked.activity_id,original); assert.equal(linked.xp,0);
  const held = await submit({...differentBytes,proofDigest:digest(),proofDetails:{selection:"hold",match:warning.match}});
  assert.equal(held.xp,0); assert.equal(held.status,"requires_review"); assert.notEqual(held.activity_id,original);
  await submit({...shot,proofDigest:digest()},randomUUID(),409);
  await submit({...shot,proofDigest:digest(),targetId:randomUUID()},randomUUID(),409);
  const normal={...oldApp,calories:381};
  for(const date of ["2026-12-25T10:00:00Z","2026-12-26T10:00:00Z","2026-12-26T17:00:00Z"]) {
    const r=await submit({...normal,date,proofDigest:digest(),calories:date.includes("17:")?410:381});
    assert.equal(r.xp,500);
  }
  const sameDay = {...normal,date:"2026-12-26T18:00:00Z",distance:8,proofDigest:digest()};
  assert.equal((await submit(sameDay)).xp,800);
  assert.equal((await submit({...sameDay,proofDigest:digest()})).status,"possible_duplicate");
  const garminOnly = {...oldApp,date:"2026-12-24T14:00:00Z",proofDigest:digest()};
  sql("insert into public.garmin_activity_imports(user_id,provider_activity_id,activity_type,started_at,duration_seconds,distance_meters,data_quality) values ("+q(uid)+",'existing-import','running',"+q(garminOnly.date)+",2400,5000,'complete')");
  assert.equal((await submit(garminOnly)).status,"possible_duplicate");
  const results = {};
  const cases = [
    ["strength", {}, 189], ["yoga", {}, 90], ["pilates", {}, 90],
    ["running", { distance: 5 }, 500], ["cycling", { distance: 15 }, 300],
    ["swimming", { distance: 1, distanceMeters: 1000 }, 500],
  ];
  const date = "2026-12-29T10:00:00Z";
  for (const [type, metrics] of cases) {
    const manual = { type, date, duration: 45, source: "manual", ...metrics,
      ...(type === "strength" ? { activeCalories: 400, restingCalories: 50, calories: 450 } : {}) };
    const { activity_id: id } = await submit(manual);
    assert.ok(id);
    const where = "user_id=" + q(uid) + " and activity_id=" + q(id);
    const ledger = () => sql("select count(*)||':'||coalesce(sum(exp_amount),0) from public.experience_transactions where " + where + " and exp_amount>0");
    assert.equal(ledger(), "0:0");
    const proof = { ...manual, targetId:id, proofDigest:digest(), source: "screenshot", screenshotConfirmed: true };
    const matches = (user, duration, km) => sql("select cardinality(public.qa_award_matches(" +
      [q(user), q(type), q(date), duration, km].join(",") + "))");
    const km = metrics.distance ?? "null";
    assert.equal(matches(randomUUID(), 45, km), "0");
    assert.equal(matches(uid, 60, km), "0");
    if (metrics.distance) {
      assert.equal(matches(uid, 45, "null"), "0");
      assert.equal(matches(uid, 45, metrics.distance + 1), "0");
      await submit({ ...proof, distance: undefined, distanceMeters: undefined }, randomUUID(), 400);
    }
    await submit({ ...proof, activeCalories: 200, calories: 100 }, randomUUID(), 422);
    assert.equal(ledger(), "0:0");
    assert.equal((await submit({...proof,targetId:undefined})).status,"choose_manual");
    const key = randomUUID();
    const pair = {...proof,proofDigest:undefined,proofDigests:[proof.proofDigest,digest()]};
    const replies = await Promise.all([submit(pair, key), submit(pair)]);
    replies.push(await submit(proof, key), await submit(proof));
    for (const reply of replies) assert.equal(reply.activity_id, id);
    assert.equal(sql("select count(*) from public.activity_award_attempts where " + where + " and status='pending'"), "0");
    if (type === "strength") assert.equal(sql("select active_calories::int,metadata->>'resting_calories',calories from public.activities where id="+q(id)),"400|50|450");
    results[type] = ledger();
    console.log("R1", type, "transactions:EXP", results[type]);
  }
  assert.deepEqual(results, Object.fromEntries(cases.map(([type, , xp]) => [type, "1:" + xp])));
  // Recreate a legacy incident in a separate disposable owner. No production IDs.
  assert.equal(new URL(db).hostname,"127.0.0.1");
  const { repairSession, checkRepairedRun, checkAdaptive } = await import("./peki-repair.mjs");
  const auth = await repairSession(base,anon);
  const owner = auth.user.id;
  sql("update auth.users set created_at='2020-01-01' where id="+q(owner)+"; insert into public.profiles(id,username,timezone) values ("+q(owner)+",'Repair','Europe/Zurich') on conflict(id) do update set timezone='Europe/Zurich'; insert into public.experience_transactions(user_id,exp_amount,transaction_type) values ("+q(owner)+",16509,'adjustment')");
  const legacy=(time,source)=>{
    const key=randomUUID();
    const row={activity_type:"running",activity_date:atTime(time),duration_minutes:source==="manual"?45:46,
      distance_km:6.1,source,...(source==="manual"?{}:{source_key:"screenshot:"+digest(),screenshot_confirmed:true,steps:6778,calories:462})};
    const id=JSON.parse(sql("select public.reserve_activity_award("+[q(owner),q(key),q(JSON.stringify(row))].join(",")+")")).activity_id;
    if(source==="screenshot") sql("select public.finalize_activity_award("+q(owner)+","+q(key)+",'eligible',610,'user_confirmed','1.0.0','{}')");
    return id;
  };
  const manualId=legacy("12:00","manual"),good=legacy("13:20","screenshot"),bad=legacy("12:10","screenshot");
  const tx=id=>sql("select id from public.experience_transactions where activity_id="+q(id));
  const params={owner,manual:manualId,legitimate:good,duplicate:bad,keep_tx:tx(good),remove_tx:tx(bad)};
  const repair=p=>execFileSync("psql",[db,"-X",...Object.entries(p).flatMap(([k,v])=>["-v",k+"="+v]),"-f","supabase/operations/repair_exp_live_20261231.sql"],{stdio:"pipe"});
  const history=()=>sql("select string_agg(id::text,',' order by level) from public.permanent_level_history where user_id="+q(owner));
  const totals=()=>sql("select count(*),sum(distance_km)::float8 from public.activities where user_id="+q(owner));
  assert.equal(totals(),"3|18.3");
  assert.equal(sql("select total_exp,current_level from public.user_progress where user_id="+q(owner)),"17729|19");
  sql("insert into public.peki_activity_links(user_id,activity_id,workout_id) values ("+[q(owner),q(manualId),"'repair-link'"].join(",")+")");
  const originalKey=sql("select source_key from public.activities where id="+q(good));
  const oldHistory=history();
  sql("update public.exp_award_maintenance set state='frozen' where id");
  assert.throws(()=>repair({...params,remove_tx:randomUUID()}));
  assert.equal(tx(bad),params.remove_tx);
  repair(params);
  assert.equal(tx(manualId),params.keep_tx);
  assert.equal(history(),oldHistory);
  assert.equal(sql("select total_exp,current_level from public.user_progress where user_id="+q(owner)),"17119|19");
  assert.equal(totals(),"1|6.1");
  assert.equal(sql("select activity_id from public.peki_activity_links where user_id="+q(owner)+" and workout_id='repair-link'"),manualId);
  const repaired=JSON.parse(sql("select row_to_json(a) from public.activities a where id="+q(manualId)));
  assert.equal(repaired.source_key,originalKey);
  checkRepairedRun(repaired,JSON.parse(sql("select row_to_json(a) from public.activities a where id="+q(original))));
  assert.throws(()=>repair(params));
  sql("update public.exp_award_maintenance set state='open' where id");
  console.log("Isolated repair passed: drift rejected, 17119 EXP, level 19, one activity, history intact, repeat rejected");
  const { selectPekiRuns } = await import("../../shared/domain/peki/pekiRunEligibility.ts");
  const isolatedManual = {...entry,date:"2026-12-22T08:00:00Z"};
  const untouched = await submit(isolatedManual);
  const separate = await submit({...isolatedManual,source:"screenshot",screenshotConfirmed:true,proofDigest:digest(),proofDetails:{selection:"separate"}});
  assert.notEqual(separate.activity_id,untouched.activity_id);
  assert.equal(separate.status,"requires_review");
  assert.equal(separate.xp,0);
  assert.equal(sql("select source from public.activities where id="+q(untouched.activity_id)),"manual");
  const { activityFromDatabaseRow } = await import("../../shared/domain/activity/activityRow.ts");
  const imported = [original,held.activity_id].map(id => activityFromDatabaseRow(
    JSON.parse(sql("select row_to_json(a) from public.activities a where id="+q(id)))
  ));
  assert.match(imported[0].sourceKey,/^screenshot:v2:/);
  const selection = selectPekiRuns(imported,{from:"2000-01-01",to:"2099-12-31"});
  assert.deepEqual(selection.used.map(r=>r.activity.id),[original]);
  assert.deepEqual(selection.objective,[]);
  await checkAdaptive({sql,q,base,anon,origin,auth,pekiSchema,repaired,original,session});
  const oldShot = {...shot,proofDigest:digest(),targetId:undefined,date:atTime("12:10")};
  // A pre-v2 positive transaction with no image digest still participates.
  const historic = legacy("17:15","screenshot");
  const oldRow = {...quote,proof_digest:oldShot.proofDigest,target_id:undefined,activity_date:atTime("18:45")};
  assert.equal(JSON.parse(sql("select public.book_screenshot_v2("+q(owner)+","+q(JSON.stringify(oldRow))+",null)")).status,"possible_duplicate");
  const crossOwner = {...oldRow,activity_date:"2026-12-21T15:00Z",proof_digest:shot.proofDigest};
  assert.equal(JSON.parse(sql("select public.book_screenshot_bundle("+q(owner)+","+q(JSON.stringify({...crossOwner,proof_digests:proofDigests}))+",null)")).quote,true);
  assert.equal(JSON.parse(sql("select public.book_screenshot_v2("+q(owner)+","+q(JSON.stringify(crossOwner))+",null)")).quote,true);
  assert.equal(sql("select count(*) from public.screenshot_evidence where user_id="+q(owner)),"0");
  assert.ok(historic);
  assert.equal(sql("select count(*) from public.activity_award_attempts where user_id="+q(uid)+" and status='pending'"),"0");
  assert.equal(sql("select count(*) from pg_proc where oid='public.book_screenshot_v2(uuid,jsonb,jsonb)'::regprocedure and prosecdef and proconfig::text like '%search_path%'"),"1");
  const other=await submit({...normal,date:"2026-12-23T10:00:00Z",proofDigest:digest(),calories:462});
  assert.equal(sql("select calories,active_calories is null,not(metadata ? 'resting_calories') from public.activities where id="+q(other.activity_id)),"462|t|t");
  sql("insert into public.screenshot_evidence(user_id,digest,booking_key,activity_id,outcome,xp) select "+q(uid)+",lpad(i::text,64,'0'),gen_random_uuid(),"+q(original)+",'linked',0 from generate_series(1,60) i");
  await submit({...normal,proofDigest:digest()},randomUUID(),429);
  assert.equal((await submit(shot)).activity_id,original);
  sql("update public.screenshot_evidence set created_at=now()-interval '25 hours' where user_id="+q(uid));
  assert.equal((await submit({...normal,date:'2026-12-20T15:00Z',proofDigest:digest()})).xp,500);
  execFileSync("psql",[db,"-X","-v","ON_ERROR_STOP=1","-f","supabase/proposals/native_preview_readonly.sql"],{stdio:"pipe"});
  const sid=JSON.parse(Buffer.from(session.access_token.split(".")[1],"base64url")).session_id;
  assert.ok(sid);
  sql("insert into public.native_preview_sessions(session_id,user_id) values ("+q(sid)+","+q(uid)+")");
  await submit({...normal,proofDigest:digest()},randomUUID(),403);
  await submit({...normal,proofDigests:[digest(),digest()]},randomUUID(),403);
  await submit(entry,randomUUID(),403);
  console.log("F1-F7: replay, interrupted quote, legacy, limits, source isolation and locked session passed");
} finally {
  server.kill();
}
