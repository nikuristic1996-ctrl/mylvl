import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { ACTIVITY_VIEW_COLUMNS, activityFromViewRow } from "../../src/services/cloudColumns.ts";
import { scientificDeps } from "../../supabase/functions/peki-scientific/handler.ts";
import { loadActivities } from "../../supabase/functions/peki-adaptive/handler.ts";
import { freshEvidence } from "../../shared/domain/peki/scientific/evidence.ts";
import assert from "node:assert/strict";
import { activityFromDatabaseRow } from "../../shared/domain/activity/activityRow.ts";
import { buildActivityTimeline } from "../../shared/domain/activity/activityTimeline.ts";
import { selectPekiRuns } from "../../shared/domain/peki/pekiRunEligibility.ts";
import { recommendPekiPaces } from "../../shared/domain/peki/pekiPace.ts";

const profile = { performanceDistanceKm: 5, performanceTimeMinutes: 30, performanceDate: "2026-12-23" };
const range = { from: "2026-12-01", to: "2027-01-04" };

export function checkRepairedRun(row, current) {
  assert.equal(row.validation_status, "user_confirmed");
  assert.equal(row.metadata.peki_objective, false);
  assert.equal(row.metadata.duration_seconds, 2750);
  assert.ok(row.source_key.startsWith("screenshot:") && !row.source_key.startsWith("screenshot:v2:"));
  checkMatrix(activityFromDatabaseRow(row,610), activityFromDatabaseRow(current), "database");
}

function checkMatrix(repaired, current, path) {
  const imports = [10, 17, 24, 30].map(day => ({
    provider_activity_id: String(day), activity_type: "running", started_at: "2026-12-" + day + "T10:00:00Z",
    data_quality: "complete", distance_meters: 6000, duration_seconds: 2400,
  }));
  const three = imports.slice(0, 3);
  const matrix = [[[],three], [[current],three], [[repaired],three], [[],imports]].map(([activities, history]) => {
    const rows = buildActivityTimeline(activities, history);
    const { used, objective } = selectPekiRuns(rows, range);
    assert.equal(used.length, rows.length);
    const pace = recommendPekiPaces(profile, rows, null, "2027-01-04T12:00:00Z");
    assert.equal(pace.recentRunCount, objective.length);
    return [objective.length, pace.status];
  });
  console.log("QA107-F01 repaired matrix", path, JSON.stringify(matrix));
  assert.deepEqual(matrix, [[3,"effort_fallback"], [3,"effort_fallback"], [3,"effort_fallback"], [4,"estimated"]]);
  assert.equal(selectPekiRuns([repaired], range).objective.length, 0);
}

export async function repairSession(base, anon) {
  assert.equal(new URL(base).hostname, "127.0.0.1");
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(base, process.env.MYLVL_TEST_ADMIN_KEY, options);
  const credentials = { email: randomUUID() + "@example.com", password: randomUUID() };
  const created = await admin.auth.admin.createUser({ ...credentials, email_confirm: true });
  assert.ifError(created.error);
  const client = createClient(base, anon, options);
  const { data, error } = await client.auth.signInWithPassword(credentials);
  assert.ifError(error);
  return { client, user: data.user, token: data.session.access_token };
}

export async function checkAdaptive({sql,q,base,anon,origin,auth,pekiSchema,repaired,original,session}) {
  // Install only the production read path in the disposable Garmin stack.
  const migration = readFileSync("supabase/migrations/20261210120000_peki_adaptation_safety.sql","utf8");
  const rpc = migration.match(/create or replace function public\.peki_read_activity_basis[^]*?to authenticated;/i);
  assert.ok(rpc);
  const owner = q(auth.user.id);
  const now = new Date();
  const date = n => new Date(now.getTime() - n * 86400000).toISOString().slice(0,10);
  const state = { schemaVersion: 1, history: [], plan: { profile: { ...profile, performanceDate: date(12) }, weeks: [], adjustments: [] } };
  const planSchema = pekiSchema.match(/create table if not exists public\.peki_coach_state[^]*?using \(auth.uid\(\) = user_id\);/i);
  assert.ok(planSchema);
  sql(planSchema[0] + rpc[0] + " notify pgrst, 'reload schema';");
  sql("insert into public.peki_coach_state(user_id,state) values (" + owner + "," + q(JSON.stringify(state)) + ")");
  // The original date is fixed by the repair. Keep the rolling pace window reproducible in future CI.
  if (repaired.activity_date.slice(0,10) < date(30)) {
    sql("update public.activities set activity_date=" + q(date(8)+"T12:20:00Z") + " where id=" + q(repaired.id));
  }
  for (const n of [9,16,23]) {
    sql("insert into public.garmin_activity_imports(user_id,provider_activity_id,activity_type,started_at,duration_seconds,distance_meters,data_quality) values (" +
      owner + "," + q("repair-"+n) + ",'running'," + q(date(n)+"T10:00:00Z") + ",2400,6000,'complete')");
  }
  const edge = spawn("deno", ["run","--allow-env","--allow-net","-"], {
    env: { ...process.env, SUPABASE_URL: base, SUPABASE_ANON_KEY: anon,
      SUPABASE_SERVICE_ROLE_KEY: process.env.MYLVL_TEST_ADMIN_KEY, ALLOWED_ORIGINS: origin },
    stdio: ["pipe","ignore","inherit"],
  });
  edge.stdin.end('const serve = Deno.serve; Deno.serve = handler => serve({hostname:"127.0.0.1",port:8012},handler); await import("./supabase/functions/peki-adaptive/index.ts");');
  try {
    const url = "http://127.0.0.1:8012/";
    for (let i=0; i<100; i++) {
      await delay(150);
      if (await fetch(url,{method:"OPTIONS",headers:{origin}}).then(r=>r.ok).catch(()=>false)) break;
    }
    const { data, error } = await auth.client.from("activities").select(ACTIVITY_VIEW_COLUMNS).eq("id",repaired.id).single();
    assert.ifError(error);
    const app = activityFromViewRow(data,610);
    assert.equal(app.durationSeconds,2750);
    assert.equal(app.pekiObjective,false);
    const originalUser = createClient(base, anon, { auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: "Bearer " + session.access_token } } });
    const current = await originalUser.from("activities").select(ACTIVITY_VIEW_COLUMNS).eq("id", original).single();
    assert.ifError(current.error);
    checkMatrix({ ...app, date: repaired.activity_date }, activityFromViewRow(current.data), "web");
    const adaptive = await loadActivities(auth.client,auth.user.id,now);
    const scientific = await scientificDeps(auth.client,()=>assert.fail("no admin read"),auth.user.id,()=>now,randomUUID).readBasis(date(42)+"T00:00:00Z");
    for (const rows of [adaptive,scientific.activities]) {
      const {used,objective} = selectPekiRuns(rows,{from:date(42),to:date(0)});
      assert.equal(used.length,4);
      assert.equal(objective.length,3);
      assert.ok(objective.every(r=>r.activity.source==="provider"));
      const run = used.find(r=>r.activity.id===repaired.id);
      assert.equal(run.activity.distance,6.1);
      assert.equal(run.activity.duration,45.83);
      const workout = {id:"repair-link",linkedActivityId:repaired.id,date:run.day,status:"completed",kind:"long",
        feedback:{rpe:5,recovery:"normal",pain:"none"}};
      const plan = {weeks:[{workouts:[workout]}],adjustments:[]};
      // Order 83606: the completed session develops the scientific plan whoever recorded it; as a record it proves nothing (objective: 3 of 4).
      assert.ok(!objective.some(r=>r.activity.id===repaired.id));
      assert.deepEqual(freshEvidence(plan,date(0)).freshLongs.map(w=>w.linkedActivityId),[repaired.id]);
    }
    const preview = async () => {
      const response = await fetch(url,{method:"POST",headers:{origin,authorization:"Bearer "+auth.token,"content-type":"application/json"},body:JSON.stringify({action:"preview"})});
      const result = await response.json();
      assert.equal(response.status,200,JSON.stringify(result));
      assert.equal(result.applied,false);
      return result.dataBasis.paceStatus;
    };
    assert.equal(await preview(),"effort_fallback");
    sql("insert into public.garmin_activity_imports(user_id,provider_activity_id,activity_type,started_at,duration_seconds,distance_meters,data_quality) values (" +
      owner + ",'repair-control','running'," + q(date(3)+"T10:00:00Z") + ",2400,6000,'complete')");
    assert.equal(await preview(),"estimated");
    console.log("QA107-F01 authenticated adaptive preview: effort_fallback, fourth Garmin: estimated; adaptive/scientific 4 training, 3 objective, the repaired session counts as completed training");
  } finally { edge.kill(); }
}
