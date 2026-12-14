// Phase 7.2d: backend request profile of the real, built app against the Supabase test double.
//
// Counts every request the app sends to Auth/PostgREST/RPC/Edge Functions per step (signed-in cold start,
// navigation through all pages, a cloud refresh as after an EXP award, a Settings visit) and the response
// bytes per request, with a synthetic, production-shaped data set (no real account, no network, no
// production data). The double answers only the selected columns, like PostgREST.
//
// Usage: npm run test:e2e -- --build-only   (or any e2e run, which builds node_modules/.cache/mylvl-e2e/dist)
//        node --experimental-strip-types tests/tools/request-profile.mjs [--json out.json]
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { localDay, skipReason, startApp } from "../e2e/support/harness.mjs";

if (skipReason) { console.error(`request-profile: ${skipReason}`); process.exit(1); }

const ACTIVITIES = 100;
const TRANSACTIONS = 300;
const GARMIN_IMPORTS = 200;

const app = await startApp();
const { double } = app;
const user = double.addUser({ email: "request-profile@example.test" });

// Synthetic, production-shaped rows (column set and metadata size modelled on the production schema).
const day = (offset) => new Date(Date.now() - offset * 86_400_000).toISOString();
for (let index = 0; index < ACTIVITIES; index += 1) {
  const id = randomUUID();
  double.db.activities.push({
    id, user_id: user.id, activity_type: index % 3 ? "running" : "pushups", activity_date: day(index), duration: 30, duration_minutes: 30,
    distance: index % 3 ? 5 : null, distance_km: index % 3 ? 5 : null, distance_meters: index % 3 ? 5000 : null, steps: null, calories: null,
    active_calories: null, repetitions: index % 3 ? null : 20, hold_seconds: null, notes: null, source: "manual", source_key: null,
    validation_status: "unverified", validation_method: null, validation_confidence: null, validation_deviation_percent: null,
    request_key: randomUUID(), exp_rule_version: "2026-11-v1", created_at: day(index),
    metadata: { demo: false, client: "web", exercise_validation: { version: "v3", frames: 900, accepted: 20, rejected: 1, confidence: 0.93, notes: "synthetic" } },
  });
  double.db.experience_transactions.push({
    id: randomUUID(), user_id: user.id, activity_id: id, exp_amount: 40, transaction_type: "activity_award", idempotency_key: randomUUID(),
    created_at: day(index), rule_version: "2026-11-v1", season_id: null,
    metadata: { activity_type: "running", local_date: day(index).slice(0, 10), measured_amount: 5, daily_metric_before: 0, base_xp: 40, multiplier: 1,
      cap_applied: false, rule: { per_km: 8, daily_cap: 400 }, validation: { status: "unverified", method: "manual" }, request_key: randomUUID() },
  });
}
for (let index = ACTIVITIES; index < TRANSACTIONS; index += 1) {
  double.db.experience_transactions.push({ id: randomUUID(), user_id: user.id, activity_id: null, exp_amount: 10, transaction_type: "daily_steps",
    idempotency_key: randomUUID(), created_at: day(index), rule_version: "2026-11-v1", season_id: null, metadata: { steps: 8000, local_date: day(index).slice(0, 10) } });
}
for (let index = 0; index < GARMIN_IMPORTS; index += 1) {
  double.db.garmin_activity_imports.push({ user_id: user.id, provider_activity_id: String(9_000_000 + index), activity_type: "running", started_at: day(index),
    duration_seconds: 1800, moving_duration_seconds: 1750, elapsed_duration_seconds: 1820, distance_meters: 5000, average_heart_rate_bpm: 150,
    maximum_heart_rate_bpm: 175, calories_kcal: 350, elevation_gain_meters: 40, average_cadence_steps_per_minute: 170, data_quality: "complete",
    possible_duplicate_activity_id: null, possible_duplicate_activity_ids: [], possible_duplicate_count: 0, linked_activity_id: null,
    imported_at: day(index), updated_at: day(index), exp_award_status: "history_only", exp_award_reason: "before_activation" });
}
const plan = generatePekiPlan({ eventName: "Profile 10K", eventDate: localDay(60), distanceKm: 10, currentWeeklyKm: 20, recentLongestKm: 8,
  experience: "experienced", trainingDays: [1, 3, 5], footballDays: [], otherSportDays: [], performanceResults: [], today: localDay(-8) });
plan.profile = { ...plan.profile, automaticAdaptationEnabled: true };
double.setCoachState(user, { schemaVersion: 1, plan, history: [] });
double.config.pekiServerEnabled = true;

const context = await app.newContext({ user });
const page = await context.newPage();
const responses = [];
page.on("response", async (response) => {
  const url = new URL(response.url());
  if (!/^\/(auth|rest|functions)\/v1\//.test(url.pathname)) return;
  let bytes = 0;
  try { bytes = (await response.body()).length; } catch { bytes = 0; }
  const request = response.request();
  responses.push({ method: request.method(), path: url.pathname, search: url.search, body: request.postData() ?? "", bytes, status: response.status() });
});

/** Waits until no backend request has been sent or answered for `quietMs`. */
async function settle(quietMs = 700, timeout = 20_000) {
  const end = Date.now() + timeout;
  let last = -1; let stableSince = Date.now();
  while (Date.now() < end) {
    const seen = double.requests.length + responses.length;
    if (seen !== last) { last = seen; stableSince = Date.now(); }
    else if (Date.now() - stableSince >= quietMs) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const steps = [];
async function step(name, action) {
  const from = responses.length;
  await action();
  await settle();
  const items = responses.slice(from);
  const keys = items.map((item) => `${item.method} ${item.path}${item.search} ${item.body}`);
  const duplicates = keys.length - new Set(keys).size;
  const byEndpoint = {};
  for (const item of items) {
    const action = item.body.includes('"action"') ? `:${JSON.parse(item.body).action}` : "";
    const key = `${item.method} ${item.path.replace(/^\/(rest|functions|auth)\/v1\//, "")}${action}`;
    byEndpoint[key] ??= { count: 0, bytes: 0 };
    byEndpoint[key].count += 1; byEndpoint[key].bytes += item.bytes;
  }
  steps.push({ name, requests: items.length, bytes: items.reduce((sum, item) => sum + item.bytes, 0), duplicates, byEndpoint });
}

const navTo = (path) => async () => { await page.locator("nav.side-nav").locator(`a[href="${path}"]`).click(); };
await step("cold start /", async () => { await page.goto("/"); await page.locator("nav.side-nav").waitFor(); });
await step("→ /activities", navTo("/activities"));
await step("→ /progress", navTo("/progress"));
await step("→ /avatar", navTo("/avatar"));
await step("→ /peki", navTo("/peki"));
await step("→ /settings", navTo("/settings"));
await step("→ / (back)", navTo("/"));
await step("cloud refresh (as after an EXP award)", async () => { await page.evaluate(() => window.dispatchEvent(new Event("mylvl:refresh-cloud-data"))); });
await step("second cloud refresh", async () => { await page.evaluate(() => window.dispatchEvent(new Event("mylvl:refresh-cloud-data"))); });
await app.close();

const kb = (bytes) => (bytes / 1024).toFixed(1);
console.log(`Request profile (synthetic: ${ACTIVITIES} activities, ${TRANSACTIONS} EXP transactions, ${GARMIN_IMPORTS} Garmin imports, PEKI plan)`);
for (const item of steps) {
  console.log(`\n${item.name}: ${item.requests} requests, ${kb(item.bytes)} KB, identical repeats ${item.duplicates}`);
  for (const [key, value] of Object.entries(item.byEndpoint).sort()) console.log(`  ${String(value.count).padStart(2)} × ${key.padEnd(52)} ${kb(value.bytes).padStart(7)} KB`);
}
const total = steps.reduce((sum, item) => ({ requests: sum.requests + item.requests, bytes: sum.bytes + item.bytes }), { requests: 0, bytes: 0 });
console.log(`\nTotal: ${total.requests} requests, ${kb(total.bytes)} KB`);
const jsonIndex = process.argv.indexOf("--json");
if (jsonIndex > 0) writeFileSync(process.argv[jsonIndex + 1], JSON.stringify({ steps, total }, null, 2));
