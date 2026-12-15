// Phase 9.4c.8: the booking logic of the currently deployed Edge Functions (prepareAward from the production `main`) and
// of this branch, against the maintenance phase and the migrated database. Disposable database only, synthetic data.
// Usage: DATABASE_URL=... node --experimental-strip-types tests/tools/deployed-edge-compat.mjs --deployed=<dir with shared/>
// Expects garmin-exp-9-4c8-race-setup.sql, the maintenance proposal and the time-zone migration; bookings frozen.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const deployedRoot = process.argv.find((arg) => arg.startsWith("--deployed="))?.slice("--deployed=".length);
if (!deployedRoot || !process.env.DATABASE_URL) throw new Error("--deployed=<dir> and DATABASE_URL are required");
const deployed = await import(pathToFileURL(resolve(deployedRoot, "shared/domain/exp/awardService.ts")).href);
const current = await import(pathToFileURL(resolve("shared/domain/exp/awardService.ts")).href);

const sql = (query) => execFileSync("psql", [process.env.DATABASE_URL, "-qAt", "-v", "ON_ERROR_STOP=1",
  "-c", "set request.jwt.claim.role = 'service_role'", "-c", query], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const attempt = (fn) => {
  try {
    return { ok: true, result: fn() };
  } catch (error) {
    const text = String(error.stderr ?? error.message);
    return { ok: false, code: /paused for maintenance/.test(text) ? "MP503" : text };
  }
};
const user = "c9480000-0000-4000-8000-0000000000e1";
const reserve = (key, at, km) => JSON.parse(sql(`select public.ci948r_shot('${user}', '${key}', '${at}', ${km})`));
const finalize = (prepared) => JSON.parse(sql(`select public.finalize_activity_award('${user}', '${prepared.requestKey}',
  '${prepared.status}', ${prepared.xp}, '${prepared.validationStatus}', ${prepared.ruleVersion ? `'${prepared.ruleVersion}'` : "null"},
  '${JSON.stringify(prepared.metadata).replaceAll("'", "''")}'::jsonb)`));
const txCount = () => Number(sql(`select count(*) from public.experience_transactions where user_id='${user}'`));

// The deployed and the updated Edge Functions compute identical bookings (no snapshot protocol is needed any more).
const sample = { duplicate: false, status: "pending", xp: 0, activity_id: "x", daily_metric_before: 25,
  activity: { activity_type: "running", source: "screenshot", distance_km: 10, duration_minutes: 55, metadata: {} } };
assert.deepEqual(deployed.prepareAward(sample, "k"), current.prepareAward(sample, "k"));

// 1. Frozen (after the migration, before the release): every booking of either Edge version is refused by the database,
//    nothing is written.
assert.equal(sql("select public.exp_award_maintenance_state()"), "frozen");
const before = txCount();
const frozen = attempt(() => reserve("c9480000-0000-4000-8000-0000000000b3", "2025-01-15T00:30:00Z", 10));
assert.deepEqual(frozen, { ok: false, code: "MP503" });
assert.equal(txCount(), before);
assert.equal(sql(`select count(*) from public.activity_award_attempts where user_id='${user}' and status='pending'`), "0");

// 2. Released: both Edge versions book on the Zurich day. 25 km awarded on 14 Jan / 14 Feb 23:30 UTC (= 15 Jan / 15 Feb
//    in Zurich); a 10 km run on 15 Jan / 15 Feb 00:30 UTC now counts it: exactly 750 EXP each.
sql("select public.set_exp_award_maintenance('open', 'ci948r: released after the migration')");
const oldKey = "c9480000-0000-4000-8000-0000000000b3";
const oldReservation = reserve(oldKey, "2025-01-15T00:30:00Z", 10);
assert.equal(Number(oldReservation.daily_metric_before), 25);
const oldBooked = finalize(deployed.prepareAward(oldReservation, oldKey));
assert.equal(oldBooked.xp, 750);
const newKey = "c9480000-0000-4000-8000-0000000000b4";
const newReservation = reserve(newKey, "2025-02-15T00:30:00Z", 10);
assert.equal(Number(newReservation.daily_metric_before), 25);
const newBooked = finalize(current.prepareAward(newReservation, newKey));
assert.equal(newBooked.xp, 750);

// 3. Finalizing again (either version): duplicate answer, no second EXP transaction.
const count = txCount();
assert.equal(finalize(deployed.prepareAward(newReservation, newKey)).duplicate, true);
assert.equal(finalize(current.prepareAward(oldReservation, oldKey)).duplicate, true);
assert.equal(txCount(), count);
assert.equal(sql(`select string_agg(exp_amount::text, ',' order by created_at) from public.experience_transactions where user_id='${user}'`),
  "2500,2500,750,750");
console.log("Deployed Edge compatibility: both Edge versions refused while frozen (MP503) and book 750 EXP on the Zurich day after the release.");
