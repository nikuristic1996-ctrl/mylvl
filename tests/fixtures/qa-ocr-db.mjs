import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { parseActivityScreenshot } from "../../src/features/import/screenshotOcr.ts";
import { confirmedImportMetrics } from "../../src/features/import/confirmedImportMetrics.ts";
import { activityAwardBody } from "../../src/services/activityAwardBody.ts";
import { prepareAward } from "../../shared/domain/exp/awardService.ts";
const url=process.env.DATABASE_URL;
assert.ok(url);
const sql=q=>execFileSync("psql",[url,"-X","-qAt","-v","ON_ERROR_STOP=1","-c",q],{encoding:"utf8"}).trim();
const quote=x=>"'"+String(x).replaceAll("'","''")+"'";
const json=x=>quote(JSON.stringify(x))+"::jsonb";
const user="a4000000-0000-4000-8000-000000000001";
sql("insert into auth.users(id) values ("+quote(user)+") on conflict do nothing;"+
 "insert into public.profiles(id,username,timezone) values ("+quote(user)+",'QA OCR','Europe/Zurich') on conflict do nothing;");
function submit(draft,date,expected){
 const metrics=confirmedImportMetrics(draft);
 const body=activityAwardBody({id:randomUUID(),type:draft.type,date,duration:metrics.duration,
   ...metrics,xp:0,source:"screenshot",validationStatus:"user_confirmed"});
 const a=body.activity;
 const snapshot={activity_type:a.type,activity_date:a.date,duration_minutes:a.duration,distance_km:a.distance,
   distance_meters:a.distanceMeters,calories:a.calories,active_calories:a.activeCalories,
   source:a.source,screenshot_confirmed:a.screenshotConfirmed};
 const r=JSON.parse(sql("select public.reserve_screenshot_activity_award("+quote(user)+","+quote(body.requestKey)+","+json(snapshot)+")"));
 assert.equal(r.status,"pending");
 const p=prepareAward(r,r.request_key??body.requestKey);
 assert.equal(p.xp,expected);
 sql("select public.finalize_activity_award("+quote(user)+","+quote(p.requestKey)+","+quote(p.status)+","+p.xp+","+
   quote(p.validationStatus)+","+quote(p.ruleVersion)+","+json(p.metadata)+")");
 assert.equal(sql("select exp_amount from public.experience_transactions where user_id="+quote(user)+" and activity_id="+quote(r.activity_id)),String(expected));
}
submit(parseActivityScreenshot("Swimming\nDistance 500 m\nDuration 15 min"),"2025-01-01T10:00:00Z",250);
submit(parseActivityScreenshot("Strength training\nDuration 60 min\nActive calories 360 kcal\nTotal calories 420 kcal"),"2025-01-02T10:00:00Z",216);
console.log("OCR confirmation, API payload, reservation and actual EXP transaction passed");
