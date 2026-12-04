import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

const base = process.env.MYLVL_TEST_SUPABASE_URL;
const adminKey = process.env.MYLVL_TEST_ADMIN_KEY;
assert.ok(base && adminKey, "A disposable local Supabase URL and service key are required.");
const envFile = process.env.GITHUB_ENV;
assert.ok(envFile, "GitHub Actions environment file is required.");

async function seedDiagnosticImport(userId) {
  const headers = { apikey: adminKey, authorization: `Bearer ${adminKey}`, "content-type": "application/json" };
  const claimResponse = await fetch(`${base}/rest/v1/rpc/claim_garmin_sync`, {
    method: "POST", headers, body: JSON.stringify({ p_user_id: userId }),
  });
  assert.equal(claimResponse.status, 200, "Could not claim the disposable Garmin test lease.");
  const leaseToken = await claimResponse.json();
  assert.equal(typeof leaseToken, "string", "Disposable test lease token must be returned.");
  const saveResponse = await fetch(`${base}/rest/v1/rpc/upsert_garmin_activity_imports`, {
    method: "POST", headers,
    body: JSON.stringify({
      p_user_id: userId, p_lock_token: leaseToken,
      p_rows: [
        {
          provider_activity_id: "ci-partial-history", activity_type: "running", started_at: "2026-12-01T09:00:00Z",
          duration_seconds: null, moving_duration_seconds: null, distance_meters: 5000,
          average_heart_rate_bpm: null, maximum_heart_rate_bpm: null, calories_kcal: null,
          elevation_gain_meters: null, average_cadence_steps_per_minute: null, data_quality: "partial",
          possible_duplicate_activity_id: null, possible_duplicate_activity_ids: [], possible_duplicate_count: 0,
          updated_at: new Date().toISOString(),
        },
        {
          provider_activity_id: "ci-complete-running", activity_type: "running", started_at: new Date(Date.now() - 300000).toISOString(),
          duration_seconds: 1800, elapsed_duration_seconds: 1810, moving_duration_seconds: 1790, distance_meters: 5000,
          average_heart_rate_bpm: 150, maximum_heart_rate_bpm: 175, calories_kcal: 400,
          elevation_gain_meters: 0, average_cadence_steps_per_minute: 160, data_quality: "complete",
          possible_duplicate_activity_id: null, possible_duplicate_activity_ids: [], possible_duplicate_count: 0,
          updated_at: new Date().toISOString(),
        },
      ],
    }),
  });
  assert.equal(saveResponse.status, 200, "Could not create the synthetic Garmin summary through its restricted RPC.");
  const finishResponse = await fetch(`${base}/rest/v1/rpc/finish_garmin_sync`, {
    method: "POST", headers,
    body: JSON.stringify({ p_user_id: userId, p_lock_token: leaseToken, p_success: true, p_error_code: null }),
  });
  assert.equal(finishResponse.status, 200, "Could not finalize the disposable test lease.");
  assert.equal(await finishResponse.json(), true, "Disposable test lease did not finalize.");
}

async function createUser(label) {
  const email = `mylvl-garmin-${label}-${randomBytes(8).toString("hex")}@example.com`;
  const password = randomBytes(24).toString("base64url") + "A9!";
  const response = await fetch(`${base}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: adminKey, authorization: `Bearer ${adminKey}`, "content-type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { username: "Garmin isolated test" } }),
  });
  const payload = await response.json();
  assert.ok(response.ok && payload.id, `Could not create disposable ${label} account (HTTP ${response.status}).`);
  return { id: payload.id, email, password };
}
const owner = await createUser("owner");
const other = await createUser("other");
await seedDiagnosticImport(owner.id);
for (const value of [owner.id, owner.email, owner.password, other.id, other.email, other.password]) {
  console.log("::add-mask::" + value);
}
const fs = await import("node:fs/promises");
await fs.appendFile(envFile, [
  `GARMIN_TEST_OWNER_ID=${owner.id}`,
  `GARMIN_TEST_OWNER_EMAIL=${owner.email}`,
  `GARMIN_TEST_OWNER_PASSWORD=${owner.password}`,
  `GARMIN_TEST_OTHER_ID=${other.id}`,
  `GARMIN_TEST_OTHER_EMAIL=${other.email}`,
  `GARMIN_TEST_OTHER_PASSWORD=${other.password}`,
  "",
].join("\n"));
console.log("Created two temporary authenticated accounts in the disposable local Supabase stack.");
