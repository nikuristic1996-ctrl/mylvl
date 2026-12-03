import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migration = await readFile(new URL("../supabase/migrations/20261202193000_garmin_activity_match_rpc.sql", import.meta.url), "utf8");
const handler = await readFile(new URL("../supabase/functions/garmin-personal/index.ts", import.meta.url), "utf8");
const diagnostics = await readFile(new URL("../supabase/functions/_shared/garminDiagnostics.ts", import.meta.url), "utf8");

test("Garmin duplicate matching uses a bounded owner-scoped RPC without table grants", () => {
  assert.match(migration, /security definer\s+set search_path = ''/i);
  assert.match(migration, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/);
  assert.match(migration, /p_user_id is null or p_from is null or p_until is null/);
  assert.match(migration, /p_until - p_from > interval '369 days'/);
  assert.match(migration, /a\.user_id = p_user_id[\s\S]*a\.activity_date >= p_from[\s\S]*a\.activity_date < p_until/);
  assert.match(migration, /revoke all on function public\.garmin_activity_match_candidates[\s\S]*from public, anon, authenticated, service_role/i);
  assert.match(migration, /grant execute on function public\.garmin_activity_match_candidates[\s\S]*to service_role/i);
  assert.doesNotMatch(migration, /grant\s+select\s+on\s+public\.activities/i);
  assert.doesNotMatch(migration, /insert into public\.activities|update public\.activities|delete from public\.activities/i);
});

test("Garmin handler consumes the scoped RPC and separates storage operation diagnostics", () => {
  assert.match(handler, /admin\.rpc\("garmin_activity_match_candidates"/);
  assert.doesNotMatch(handler, /admin\.from\("activities"\)/);
  assert.match(handler, /stage = "database_read"/);
  assert.match(handler, /stage = "database_save"/);
  assert.match(handler, /stage = "sync_finalize"/);
  const claimStart = handler.indexOf('const result = await admin.rpc("claim_garmin_sync"');
  const claimEnd = handler.indexOf("if (typeof lockToken", claimStart);
  assert.notEqual(claimStart, -1, "claim lease operation should exist");
  assert.notEqual(claimEnd, -1, "claim lease error block should end before lock-token handling");
  const claimFailure = handler.slice(claimStart, claimEnd);
  assert.ok(claimFailure.includes('code: "garmin_storage_error"'));
  assert.ok(claimFailure.includes('diagnostic: safeGarminDiagnostic("garmin_storage_error", "lease")'));
  assert.ok(!claimFailure.includes('diagnostic: safeGarminDiagnostic("garmin_storage_error", "sync_finalize")'));
  assert.ok(handler.indexOf("if (auth.user.id !== ownerId)") < handler.indexOf('admin.rpc("garmin_activity_match_candidates"'));
  assert.match(handler, /p_user_id: ownerId, p_from: lower, p_until: upperDate/);
  assert.match(diagnostics, /"database_read"[\s\S]*"database_save"[\s\S]*"sync_finalize"/);
  assert.match(diagnostics, /garmin_storage_error/);
});

const durationMigration = await readFile(new URL("../supabase/migrations/20261203193000_garmin_duration_fields.sql", import.meta.url), "utf8");

test("duration migration is additive and its idempotent upsert preserves confirmed links", () => {
  assert.match(durationMigration, /add column if not exists elapsed_duration_seconds integer/i);
  assert.match(durationMigration, /create or replace function public\.upsert_garmin_activity_imports/i);
  for (const metric of [
    "duration_seconds", "elapsed_duration_seconds", "moving_duration_seconds", "distance_meters",
    "average_heart_rate_bpm", "maximum_heart_rate_bpm", "calories_kcal",
    "elevation_gain_meters", "average_cadence_steps_per_minute",
  ]) {
    assert.ok(
      durationMigration.includes(`${metric} = coalesce(excluded.${metric}, public.garmin_activity_imports.${metric})`),
      `missing Garmin metric ${metric} must preserve its last known value when an import omits it`,
    );
  }
  assert.ok(durationMigration.includes("data_quality = case"));
  assert.ok(durationMigration.includes("coalesce(excluded.duration_seconds, public.garmin_activity_imports.duration_seconds)"));
  assert.ok(durationMigration.includes("coalesce(excluded.distance_meters, public.garmin_activity_imports.distance_meters)"));
  assert.match(durationMigration, /case when r\.duration_seconds is not null and r\.distance_meters is not null then 'complete' else 'partial' end/i);
  assert.match(durationMigration, /on conflict \(user_id, provider_activity_id\) do update/i);
  assert.match(durationMigration, /revoke all on function public\.upsert_garmin_activity_imports[\s\S]*grant execute on function public\.upsert_garmin_activity_imports[\s\S]*to service_role/i);
  assert.doesNotMatch(durationMigration, /linked_activity_id\s*=\s*excluded\.linked_activity_id/i);
  assert.doesNotMatch(durationMigration, /delete from public\.(activities|experience_transactions|peki_)/i);
});
