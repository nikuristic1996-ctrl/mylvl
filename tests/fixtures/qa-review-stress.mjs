import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
const url=process.env.DATABASE_URL;
assert.ok(url);
const run=promisify(execFile);
const q=x=>"'"+String(x).replaceAll("'","''")+"'";
const sql=x=>execFileSync("psql",[url,"-X","-qAt","-v","ON_ERROR_STOP=1","-c",x],{encoding:"utf8"}).trim();
const u="b2000000-0000-4000-8000-000000000001";
const v="b2000000-0000-4000-8000-000000000002";
sql("insert into auth.users(id,created_at) values ("+q(u)+",'2020-01-01'),("+q(v)+",'2020-01-01');"+
 "insert into public.profiles(id,username,timezone) values ("+q(u)+",'stress','Europe/Zurich'),("+q(v)+",'other','Europe/Zurich') on conflict do nothing;"+
 "insert into public.garmin_sync_state(user_id) values ("+q(u)+") on conflict do nothing;"+
 "insert into public.garmin_exp_award_activation(user_id,activated_at) values ("+q(u)+",'2020-01-02') on conflict do nothing;");
const key=(i,k)=>"b3000000-0000-4000-8000-"+String(i*10+k).padStart(12,"0");
const date=i=>new Date(Date.UTC(2024,0,1+i,10)).toISOString();
const payload=(i,source)=>JSON.stringify({activity_type:"running",activity_date:date(i),duration_minutes:30,
 distance_km:5,source,screenshot_confirmed:source==="screenshot"});
for(let i=0;i<24;i++){
 sql("select public.reserve_activity_award("+q(u)+","+q(key(i,0))+","+q(payload(i,"manual"))+"::jsonb);"+
  "insert into public.garmin_activity_imports(user_id,provider_activity_id,activity_type,started_at,duration_seconds,distance_meters,data_quality) values "+
  [1,2].map(k=>"("+[q(u),q("stress-"+i+"-"+k),"'running'",q(date(i)),"1800","5000","'complete'"].join(",")+")").join(","));
}
let cursor=0,errors=[],completed=0;
async function worker(){
 while(true){
  const n=cursor++;if(n>=72)return;
  const i=Math.floor(n/3),kind=n%3;
  const expr=kind===0
   ? "public.reserve_screenshot_activity_award("+q(u)+","+q(key(i,3))+","+q(payload(i,"screenshot"))+"::jsonb)"
   : "public.reserve_garmin_activity_award("+q(u)+","+q("stress-"+i+"-"+kind)+","+q(kind===1?"confirmed":"automatic")+")";
  try{
   await run("psql",[url,"-X","-q","-v","ON_ERROR_STOP=1","-c",
    "set request.jwt.claim.role='service_role'; do $q$ declare r jsonb; begin r := "+expr+"; "+
    "if r->>'status'='pending' then perform public.finalize_activity_award("+q(u)+",(r->>'request_key')::uuid,'eligible',500,'user_confirmed','1.0.0','{}'); end if; end $q$;"]);
   completed++;
  }catch(e){errors.push(String(e.stderr));}
 }
}
await Promise.all(Array.from({length:12},worker));
const p0003=errors.filter(e=>e.includes("more than one row")).length;
const deadlocks=errors.filter(e=>e.includes("deadlock detected")).length;
const pending=Number(sql("select count(*) from public.activity_award_attempts where user_id="+q(u)+" and status='pending'"));
const duplicates=Number(sql("select count(*) from (select a.activity_date::date from public.activities a join public.experience_transactions t on t.activity_id=a.id and t.user_id=a.user_id where a.user_id="+q(u)+" group by 1 having count(*)>1) x"));
const awards=Number(sql("select count(*) from public.experience_transactions where user_id="+q(u)));
const other=Number(sql("select count(*) from public.activities where user_id="+q(v)));
console.log(JSON.stringify({requests:72,completed,P0003:p0003,deadlocks,openReservations:pending,duplicateAwards:duplicates,awards,otherUserActivities:other}));
assert.deepEqual(errors,[]);assert.equal(pending,0);assert.equal(duplicates,0);assert.equal(awards,24);assert.equal(other,0);
