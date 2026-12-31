import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { planConfirmedAwards, selectAutomaticGarminAwardCandidates } from "../..//shared/domain/exp/awardService.ts";
const url=process.env.DATABASE_URL;
assert.ok(url);
const mode=process.argv[2];
assert.ok(["baseline","corrected"].includes(mode));
const run=promisify(execFile);
const q=x=>"'"+String(x).replaceAll("'","''")+"'";
const j=x=>q(JSON.stringify(x))+"::jsonb";
const prefix="set request.jwt.claim.role='service_role'; ";
const sql=x=>execFileSync("psql",[url,"-X","-qAt","-v","ON_ERROR_STOP=1","-c",prefix+x],{encoding:"utf8"}).trim();
const uid="b0000000-0000-4000-8000-000000000001";
const other="b0000000-0000-4000-8000-000000000002";
sql("insert into auth.users(id,created_at) values ("+q(uid)+",'2020-01-01'),("+q(other)+",'2020-01-01');"+
 "insert into public.profiles(id,username,timezone) values ("+q(uid)+",'QA','Europe/Zurich'),("+q(other)+",'QA2','Europe/Zurich') on conflict(id) do nothing;"+
 "insert into public.garmin_sync_state(user_id) values ("+q(uid)+"),("+q(other)+") on conflict do nothing;"+
 "insert into public.garmin_exp_award_activation(user_id,activated_at) values ("+q(uid)+",'2020-01-02') on conflict do nothing;");
const key=n=>"b1000000-0000-4000-8000-"+String(n).padStart(12,"0");
const payload=(date,duration,source="manual",distance=10)=>({activity_type:"running",activity_date:date,
 duration_minutes:duration,distance_km:distance,source,screenshot_confirmed:source==="screenshot"});
const manual=(n,date,duration=60,dist=10)=>JSON.parse(sql("select public.reserve_activity_award("+q(uid)+","+q(key(n))+","+j(payload(date,duration,"manual",dist))+")"));
const imported=(id,date,duration=66,dist=10000,quality="complete")=>sql(
 "insert into public.garmin_activity_imports(user_id,provider_activity_id,activity_type,started_at,duration_seconds,distance_meters,data_quality) values ("+
 [q(uid),q(id),"'running'",q(date),duration*60,dist,q(quality)].join(",")+")");
const reserve=(id,mode="confirmed")=>JSON.parse(sql("select public.reserve_garmin_activity_award("+q(uid)+","+q(id)+","+q(mode)+")"));
const finish=(r,xp)=>sql("select public.finalize_activity_award("+q(uid)+","+q(r.request_key)+",'eligible',"+xp+",'provider_verified','1.0.0','{}')");
const screenshot=(n,date,duration,dist=10)=>JSON.parse(sql("select public.reserve_screenshot_activity_award("+q(uid)+","+q(key(n))+","+j(payload(date,duration,"screenshot",dist))+")"));
const total=(date)=>Number(sql("select coalesce(sum(t.exp_amount),0) from public.experience_transactions t join public.activities a on a.id=t.activity_id where t.user_id="+q(uid)+" and a.activity_date::date="+q(date)));
for(const [n,day,manualTime,shotTime] of [[1,"2024-01-01","10:00","10:00"],[2,"2024-01-02","10:16","10:14"]]){
 const id="n1-"+n;
 imported(id,day+"T10:00:00Z");
 const g=reserve(id); assert.equal(g.status,"pending"); finish(g,1000);
 manual(n,day+"T"+manualTime+":00Z");
 const r=screenshot(n+10,day+"T"+shotTime+":00Z",62);
 if(r.status==="pending") finish(r,1000);
 assert.equal(total(day),mode==="baseline"?2000:1000,"N1 case "+n);
}
const day="2024-02-01";
const m=manual(20,day+"T10:00:00Z",30,5);
imported("manual-confirmed",day+"T10:00:00Z",30,5000);
const preview=()=>JSON.parse(sql("select public.preview_garmin_activity_awards("+q(uid)+")")).activities;
let rows=preview(), row=rows.find(x=>x.provider_activity_id==="manual-confirmed");
assert.equal(row.reason,mode==="baseline"?"duplicate_suppressed":"eligible","N2 preview");
assert.equal(planConfirmedAwards(rows,["manual-confirmed"])[0].action,mode==="baseline"?"skip":"reserve");
if(mode==="corrected"){
 const g=reserve("manual-confirmed"); assert.equal(g.activity_id,m.activity_id); finish(g,500);
 assert.equal(reserve("manual-confirmed").status,"awarded");
 assert.equal(total(day),500);
 const ma=manual(21,"2024-02-02T10:00:00Z",30,5);
 imported("manual-auto","2024-02-02T10:00:00Z",30,5000);
 rows=preview();
 const selected=selectAutomaticGarminAwardCandidates(rows,new Set(["manual-auto"]),Date.parse("2020-01-02"));
 assert.ok(selected.some(x=>x.provider_activity_id==="manual-auto"));
 const auto=reserve("manual-auto","automatic"); assert.equal(auto.activity_id,ma.activity_id); finish(auto,500);
 assert.equal(total("2024-02-02"),500);
 // Retry a reservation interrupted before finalization.
 imported("retry","2024-02-03T10:00:00Z",30,5000);
 const first=reserve("retry"), retry=reserve("retry");
 assert.equal(first.request_key,retry.request_key); finish(retry,500); finish(first,500);
 assert.equal(total("2024-02-03"),500);
}
// Reproduce the trigger's multi-row RETURNING failure with two linked ledger rows.
const pending=screenshot(30,"2024-03-01T10:00:00Z",30,5);
sql("insert into public.garmin_activity_award_ledger(user_id,provider,provider_activity_id,request_key,activity_id,status) values "+
 "("+[q(uid),"'garmin-personal'","'ledger-one'",q(pending.request_key??key(30)),q(pending.activity_id),"'pending'"].join(",")+"),"+
 "("+[q(uid),"'garmin-personal'","'ledger-two'",q(key(31)),q(pending.activity_id),"'duplicate_suppressed'"].join(",")+")");
let p0003=0;
try{finish({...pending,request_key:pending.request_key??key(30)},500);}catch(e){if(String(e.stderr).includes("more than one row"))p0003++;else throw e;}
assert.equal(p0003,mode==="baseline"?1:0,"N3 ledger returning");
// Reproduce ledger ambiguity in concurrent, independent database transactions.
const parallel=[];
for(let i=0;i<3;i++){
 const r=screenshot(60+i,"2024-06-0"+(i+1)+"T10:00:00Z",30,5);
 const rk=r.request_key??key(60+i);
 sql("insert into public.garmin_activity_award_ledger(user_id,provider,provider_activity_id,request_key,activity_id,status) values "+
 "("+[q(uid),"'garmin-personal'",q("parallel-a-"+i),q(rk),q(r.activity_id),"'pending'"].join(",")+"),"+
 "("+[q(uid),"'garmin-personal'",q("parallel-b-"+i),q(key(70+i)),q(r.activity_id),"'duplicate_suppressed'"].join(",")+")");
 parallel.push(prefix+"select public.finalize_activity_award("+q(uid)+","+q(rk)+",'eligible',500,'provider_verified','1.0.0','{}')");
}
const outcomes=await Promise.all(parallel.map(async query=>{
 try{await run("psql",[url,"-X","-q","-v","ON_ERROR_STOP=1","-c",query]);return "ok";}
 catch(e){if(String(e.stderr).includes("more than one row"))return "P0003";throw e;}
}));
assert.deepEqual(outcomes,Array(3).fill(mode==="baseline"?"P0003":"ok"));
console.log(mode,"parallel ledger outcomes",outcomes);
// Maintenance must block a new upgrade, while old pending finalizations remain resumable in draining.
const f=manual(40,"2024-04-01T10:00:00Z",30,5);
imported("frozen","2024-04-01T10:00:00Z",30,5000);
let drainingPending,frozenPending;
if(mode==="corrected"){
 drainingPending=screenshot(80,"2024-07-01T10:00:00Z",30,5);
 frozenPending=screenshot(81,"2024-07-02T10:00:00Z",30,5);
}
sql("select public.set_exp_award_maintenance('draining','QA')");
if(mode==="corrected"){
 for(const fn of [()=>screenshot(82,"2024-04-01T10:00:00Z",30,5),()=>reserve("frozen")]){
  assert.throws(fn,e=>String(e.stderr).includes("paused"));
 }
 finish({...drainingPending,request_key:drainingPending.request_key??key(80)},500);
}
sql("select public.set_exp_award_maintenance('frozen','QA')");
if(mode==="corrected")assert.throws(()=>finish({...frozenPending,request_key:frozenPending.request_key??key(81)},500),e=>String(e.stderr).includes("paused"));
let blocked=0, upgraded=0;
for(const fn of [()=>screenshot(41,"2024-04-01T10:00:00Z",30,5),()=>reserve("frozen")]){
 try{const r=fn();if(r.status==="pending")upgraded++;}catch(e){if(String(e.stderr).includes("paused"))blocked++;else throw e;}
}
sql("select public.set_exp_award_maintenance('open','QA release')");
if(mode==="corrected"){assert.equal(blocked,2);assert.equal(upgraded,0);finish({...frozenPending,request_key:frozenPending.request_key??key(81)},500);}
else assert.ok(upgraded>=1,"N4 baseline upgrade bypass");
if(mode==="corrected"){
 imported("pre","2019-01-01T10:00:00Z",30,5000);
 imported("partial","2024-05-01T10:00:00Z",30,5000,"partial");
 assert.equal(reserve("pre").status,"pre_registration");
 assert.equal(reserve("partial").status,"awaiting_data");
 assert.equal(reserve("pre","automatic").status,"pre_registration"); // existing ledger remains denied
 const foreign=JSON.parse(sql("select public.preview_garmin_activity_awards("+q(other)+")"));
 assert.equal(foreign.activities.length,0);
}
console.log(mode,"N1 cases passed; N2 preview",row.reason,"N3 P0003",p0003,"N4 blocked",blocked,"upgraded",upgraded);
