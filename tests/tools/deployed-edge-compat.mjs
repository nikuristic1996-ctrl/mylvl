// Phase 9.4c.6: the booking logic of the currently deployed Edge Functions (prepareAward from the production `main`)
// against the corrected database, next to the updated logic of this branch. Disposable database only, synthetic data.
// Usage: DATABASE_URL=... node --experimental-strip-types tests/tools/deployed-edge-compat.mjs --deployed=<dir with shared/>
// Expects garmin-exp-9-4c6-race-setup.sql (before the proposal) and the proposal to have run.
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
const user = "c9460000-0000-4000-8000-0000000000e1";
const payload = (key, at, km) => `public.ci946r_payload('${key}', '${at}', ${km})`;
const reserve = (key, at, km) => JSON.parse(sql(`select public.reserve_screenshot_activity_award('${user}', '${key}', ${payload(key, at, km)})`));
const finalize = (prepared) => {
  const metadata = JSON.stringify(prepared.metadata).replaceAll("'", "''");
  try {
    return { ok: true, result: JSON.parse(sql(`select public.finalize_activity_award('${user}', '${prepared.requestKey}', '${prepared.status}', ${prepared.xp}, '${prepared.validationStatus}', ${prepared.ruleVersion ? `'${prepared.ruleVersion}'` : "null"}, '${metadata}'::jsonb)`)) };
  } catch (error) {
    return { ok: false, code: /MP412|basis changed|re-issued/.test(String(error.stderr ?? error.message)) ? "MP412" : String(error.stderr ?? error.message) };
  }
};
const txCount = () => Number(sql(`select count(*) from public.experience_transactions where user_id='${user}'`));

// 1. Re-issued reservation (12 km, snapshot 0 -> 20). The deployed Edge cannot book it, neither with the snapshot it held
//    before the migration nor after a retry (it does not confirm the snapshot) -> refused, nothing written, still open.
const staleKey = "c9460000-0000-4000-8000-0000000000e3";
const retry = reserve(staleKey, "2025-01-15T00:30:00Z", 12);
assert.equal(retry.status, "pending");
assert.equal(Number(retry.daily_metric_before), 20);
const before = txCount();
const deployedStale = deployed.prepareAward({ ...retry, daily_metric_before: 0 }, staleKey);
assert.equal(deployedStale.xp, 1200);
assert.equal("daily_metric_before" in deployedStale.metadata, false, "the deployed Edge sends no snapshot");
assert.deepEqual(finalize(deployedStale), { ok: false, code: "MP412" });
const deployedRetry = deployed.prepareAward(retry, staleKey);
assert.equal(deployedRetry.xp, 1100);
assert.deepEqual(finalize(deployedRetry), { ok: false, code: "MP412" });
assert.equal(txCount(), before);
assert.equal(sql(`select status from public.activity_award_attempts where request_key='${staleKey}'`), "pending");
// The updated Edge with an old snapshot is refused too; with the current snapshot it books 12 km after 20 km = 1100 EXP.
assert.deepEqual(finalize(current.prepareAward({ ...retry, daily_metric_before: 0 }, staleKey)), { ok: false, code: "MP412" });
const booked = finalize(current.prepareAward(retry, staleKey));
assert.equal(booked.ok, true);
assert.equal(booked.result.xp, 1100);
assert.equal(booked.result.status, "awarded");

// 2. Open reservation with an unchanged snapshot, and a new reservation after the migration: the deployed Edge books both.
const unchangedKey = "c9460000-0000-4000-8000-0000000000e4";
const unchanged = deployed.prepareAward(reserve(unchangedKey, "2025-03-01T10:00:00Z", 4), unchangedKey);
const unchangedBooked = finalize(unchanged);
assert.equal(unchangedBooked.ok, true);
assert.equal(unchangedBooked.result.xp, 400);
const newKey = "c9460000-0000-4000-8000-0000000000e5";
const fresh = reserve(newKey, "2025-01-15T18:00:00Z", 5);
assert.equal(Number(fresh.daily_metric_before), 32);
const freshBooked = finalize(deployed.prepareAward(fresh, newKey));
assert.equal(freshBooked.ok, true);
assert.equal(freshBooked.result.xp, 250);

// 3. Finalizing booked items again (deployed and updated Edge): duplicate result, no second EXP transaction.
const count = txCount();
assert.equal(finalize(deployedRetry).result.duplicate, true);
assert.equal(finalize(current.prepareAward(retry, staleKey)).result.duplicate, true);
assert.equal(txCount(), count);
assert.equal(sql(`select string_agg(exp_amount::text, ',' order by created_at) from public.experience_transactions where user_id='${user}'`), "2000,1100,400,250");
console.log("Deployed Edge compatibility: re-issued reservations refused (MP412) until the updated Edge books them; unchanged and new reservations unaffected.");
