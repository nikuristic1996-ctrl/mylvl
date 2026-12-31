import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
const url = process.env.DATABASE_URL;
assert.ok(url);
const run = promisify(execFile);
const sql = q => execFileSync("psql",[url,"-X","-qAt","-v","ON_ERROR_STOP=1","-c",q],{encoding:"utf8"}).trim();
const u="a0000000-0000-4000-8000-000000000001";
const key="a3000000-0000-4000-8000-000000000001";
const payload={activity_type:"running",activity_date:"2025-04-01T10:00:00Z",duration_minutes:30,distance_km:5,source:"manual"};
const literal=x=>"'"+JSON.stringify(x).replaceAll("'","''")+"'::jsonb";
sql("select public.reserve_screenshot_activity_award('"+u+"','"+key+"',"+literal(payload)+")");
sql("insert into public.garmin_sync_state(user_id) values ('"+u+"') on conflict do nothing;"+
  "insert into public.garmin_activity_imports(user_id,provider_activity_id,activity_type,started_at,duration_seconds,distance_meters,data_quality) values ('"+
  u+"','qa-manual-proof','running','2025-04-01T10:00:00Z',1800,5000,'complete')");
const expressions=[
  "public.reserve_screenshot_activity_award('"+u+"','a3000000-0000-4000-8000-000000000002',"+literal({...payload,source:"screenshot",screenshot_confirmed:true})+")",
  "public.reserve_screenshot_activity_award('"+u+"','a3000000-0000-4000-8000-000000000003',"+literal({...payload,source:"screenshot",screenshot_confirmed:true})+")",
  "public.reserve_garmin_activity_award('"+u+"','qa-manual-proof','confirmed')"
];
await Promise.all(expressions.map(expr=>run("psql",[url,"-X","-q","-v","ON_ERROR_STOP=1","-c",
  "do $race$ declare r jsonb; begin perform set_config('request.jwt.claim.role','service_role',true); r := "+expr+";"+
  "if r->>'status'='pending' then perform public.finalize_activity_award('"+u+"',(r->>'request_key')::uuid,'eligible',500,'user_confirmed','1.0.0','{}'); end if; end $race$;"
])));
assert.equal(sql("select count(*) from public.activities where user_id='"+u+"' and activity_date='2025-04-01T10:00:00Z'"),"1");
assert.equal(sql("select count(*)||':'||sum(t.exp_amount) from public.experience_transactions t join public.activities a on a.id=t.activity_id where a.user_id='"+u+"' and a.activity_date='2025-04-01T10:00:00Z'"),"1:500");
console.log("parallel manual, screenshot and Garmin validation passed");
