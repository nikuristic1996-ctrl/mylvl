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
