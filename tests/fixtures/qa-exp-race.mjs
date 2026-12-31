import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
const url = process.env.DATABASE_URL;
assert.ok(url, "disposable DATABASE_URL required");
const mode = process.argv[2];
assert.ok(["baseline","corrected"].includes(mode));
const sql = (query) => execFileSync("psql", [url,"-X","-qAt","-v","ON_ERROR_STOP=1","-c",query], { encoding:"utf8" }).trim();
const user = mode === "baseline" ? "a9000000-0000-4000-8000-000000000001" : "a0000000-0000-4000-8000-000000000001";
const other = mode === "baseline" ? "a9000000-0000-4000-8000-000000000002" : "a0000000-0000-4000-8000-000000000002";
sql(`insert into auth.users(id) values ('${user}'),('${other}'),('a0000000-0000-4000-8000-000000000001'),('a0000000-0000-4000-8000-000000000002') on conflict do nothing;
update auth.users set created_at='2020-01-01T00:00:00Z' where id in ('${user}','${other}');
insert into public.profiles(id,username,timezone) values ('${user}','QA one','Europe/Zurich'),('${other}','QA two','Europe/Zurich')
on conflict(id) do update set timezone=excluded.timezone;`);
const key1 = "a1000000-0000-4000-8000-000000000001", key2 = "a1000000-0000-4000-8000-000000000002";
const call = (key, time, uid=user) => `do $qa$ declare r jsonb; begin
r := public.reserve_screenshot_activity_award('${uid}','${key}',
jsonb_build_object('activity_type','running','activity_date','${time}',
'duration_minutes',30,'distance_km',5,'source','screenshot','screenshot_confirmed',true));
if r->>'status'='pending' then
perform public.finalize_activity_award('${uid}',coalesce((r->>'request_key')::uuid,'${key}'),
'eligible',500,'user_confirmed','1.0.0','{}');
end if; end $qa$;`;
const first = spawn("psql",[url,"-X","-qAt","-v","ON_ERROR_STOP=1"],{stdio:["pipe","pipe","pipe"]});
let err="";
first.stderr.on("data",c=>err+=c);
const done = new Promise((resolve,reject)=>first.on("close",c=>c===0?resolve():reject(Error(err))));
const ready = new Promise((resolve,reject)=>{
  let out="";
  first.stdout.on("data",c=>{out+=c;if(out.includes("QA_READY"))resolve();});
  first.on("close",c=>reject(Error("first transaction ended "+c+" "+err)));
});
first.stdin.write("begin;\n"+call(key1,"2024-01-01T22:59:30Z")+"\n\\echo QA_READY\n");
await ready;
const second = spawn("psql",[url,"-X","-qAt","-v","ON_ERROR_STOP=1","-c",call(key2,"2024-01-01T23:00:30Z")],{stdio:["ignore","ignore","pipe"]});
let secondErr="";
second.stderr.on("data",c=>secondErr+=c);
const secondDone = new Promise((resolve,reject)=>second.on("close",c=>c===0?resolve():reject(Error(secondErr))));
setTimeout(()=>first.stdin.end("commit;\n"),500);
await Promise.all([done,secondDone]);
const count=sql(`select count(*)||':'||coalesce(sum(exp_amount),0) from public.experience_transactions t where t.user_id='${user}' and t.transaction_type='activity' and exists (select 1 from public.activities a where a.id=t.activity_id and a.activity_date between '2024-01-01T22:59:00Z' and '2024-01-01T23:01:00Z')`);
assert.equal(count,mode==="baseline"?"2:1000":"1:500");
if(mode==="corrected") {
  sql(call("a1000000-0000-4000-8000-000000000003","2024-01-01T23:00:30Z",other));
  assert.equal(sql(`select count(*) from public.experience_transactions where user_id='${other}'`),"1");
  sql(call("a1000000-0000-4000-8000-000000000004","2024-01-02T01:00:00Z"));
  assert.equal(sql(`select count(*) from public.experience_transactions t where t.user_id='${user}' and exists (select 1 from public.activities a where a.id=t.activity_id and a.activity_date between '2024-01-01T22:59:00Z' and '2024-01-02T01:01:00Z')`),"2");
}
console.log(mode,"midnight transactions: EXP",count);
