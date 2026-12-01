import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

const base = process.env.MYLVL_TEST_SUPABASE_URL;
const adminKey = process.env.MYLVL_TEST_ADMIN_KEY;
assert.ok(base && adminKey, "A disposable local Supabase URL and service key are required.");
const envFile = process.env.GITHUB_ENV;
assert.ok(envFile, "GitHub Actions environment file is required.");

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
