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
  // Zurich 12:00 manual, 13:20 import, exact retry and edited 12:10 retry.
  const day = "2026-12-31";
  const atTime = time => day + "T" + time + ":00+01:00";
  const entry = { type:"running", date:atTime("12:00"), distance:6.1, duration:45, source:"manual" };
  const original = (await submit(entry)).activity_id;
  sql("insert into public.peki_activity_links(user_id,activity_id,workout_id) values ("+[q(uid),q(original),"'live-proof'"].join(",")+")");
  const shot = { ...entry, source:"screenshot", screenshotConfirmed:true, date:atTime("13:20"),
    duration:46, calories:462, steps:6778, targetId:original };
  const firstKey = randomUUID();
  const first = await submit(shot, firstKey);
  await submit(shot, firstKey);
  await submit({...shot,date:atTime("12:10")});
  const summary = sql("select count(distinct a.id),sum(a.distance_km),sum(a.duration_minutes),sum(a.steps),sum(t.exp_amount) from public.activities a left join public.experience_transactions t on t.activity_id=a.id where a.user_id="+q(uid)+" and a.activity_type='running' and a.distance_km=6.1 and a.activity_date::date="+q(day));
  console.log("LIVE rows|km|minutes|steps|EXP", summary, "same ID", first.activity_id === original);
  assert.deepEqual(summary.split("|").map(Number), [1,6.1,45.83,6778,610]);
  assert.equal(first.activity_id,original);
  const results = {};
  const cases = [
    ["strength", {}, 189], ["yoga", {}, 90], ["pilates", {}, 90],
    ["running", { distance: 5 }, 500], ["cycling", { distance: 15 }, 300],
    ["swimming", { distance: 1, distanceMeters: 1000 }, 500],
  ];
  const date = new Date(Date.now() - 8 * 3600000).toISOString();
  for (const [type, metrics] of cases) {
    const manual = { type, date, duration: 45, source: "manual", ...metrics,
      ...(type === "strength" ? { activeCalories: 400, calories: 450 } : {}) };
    const { activity_id: id } = await submit(manual);
    assert.ok(id);
    const where = "user_id=" + q(uid) + " and activity_id=" + q(id);
    const ledger = () => sql("select count(*)||':'||coalesce(sum(exp_amount),0) from public.experience_transactions where " + where + " and exp_amount>0");
    assert.equal(ledger(), "0:0");
    const proof = { ...manual, source: "screenshot", screenshotConfirmed: true };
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
    const key = randomUUID();
    const replies = await Promise.all([submit(proof, key), submit(proof)]);
    replies.push(await submit(proof, key), await submit(proof));
    for (const reply of replies) assert.equal(reply.activity_id, id);
    assert.equal(sql("select count(*) from public.activity_award_attempts where " + where + " and status='pending'"), "0");
    results[type] = ledger();
    console.log("R1", type, "transactions:EXP", results[type]);
  }
  assert.deepEqual(results, Object.fromEntries(cases.map(([type, , xp]) => [type, "1:" + xp])));
} finally {
  server.kill();
}
