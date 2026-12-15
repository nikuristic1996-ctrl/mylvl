// Phase 9.4c.8: finishes every open EXP reservation of a DISPOSABLE test database while bookings are 'draining', the way
// the Edge Functions finish a retried reservation: EXP are computed by prepareAward (shared/domain/exp/awardService.ts)
// from the stored reservation snapshot and booked once through finalize_activity_award. Synthetic data only; never used
// against production (there, open reservations are finished by the app's own retries, docs section 6).
// Usage: DATABASE_URL=... node --experimental-strip-types tests/tools/drain-open-reservations.mjs [--expect-held=N]
import { execFileSync } from "node:child_process";
import { prepareAward } from "../../shared/domain/exp/awardService.ts";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const expectHeld = Number(process.argv.find((arg) => arg.startsWith("--expect-held="))?.slice("--expect-held=".length) ?? 0);
const sql = (query) => execFileSync("psql", [process.env.DATABASE_URL, "-qAt", "-v", "ON_ERROR_STOP=1",
  "-c", "set request.jwt.claim.role = 'service_role'", "-c", query], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;

if (sql("select public.exp_award_maintenance_state()") !== "draining") throw new Error("bookings must be draining");
const open = JSON.parse(sql(`select coalesce(json_agg(json_build_object('user_id', aa.user_id, 'request_key', aa.request_key,
  'attempt_id', aa.id, 'activity_id', aa.activity_id, 'daily_metric_before', aa.daily_metric_before, 'activity', to_jsonb(a))
  order by aa.created_at, aa.id), '[]') from public.activity_award_attempts aa join public.activities a on a.id = aa.activity_id
  where aa.status = 'pending'`));
const result = { booked: 0, ineligible: 0, held: 0 };
for (const item of open) {
  const prepared = prepareAward({ duplicate: true, status: "pending", xp: 0, attempt_id: item.attempt_id,
    activity_id: item.activity_id, daily_metric_before: Number(item.daily_metric_before), activity: item.activity }, item.request_key);
  if (!prepared) throw new Error(`no booking could be prepared for attempt ${item.attempt_id}`);
  try {
    const booked = JSON.parse(sql(`select public.finalize_activity_award(${quote(item.user_id)}, ${quote(prepared.requestKey)},
      ${quote(prepared.status)}, ${prepared.xp}, ${quote(prepared.validationStatus)},
      ${prepared.ruleVersion ? quote(prepared.ruleVersion) : "null"}, ${quote(JSON.stringify(prepared.metadata))}::jsonb)`));
    if (booked.duplicate) throw new Error(`attempt ${item.attempt_id} was booked twice`);
    result[booked.status === "awarded" ? "booked" : "ineligible"] += 1;
  } catch (error) {
    // MP412: the reservation depends on the time-zone switch and is held for a Product-Owner decision.
    if (!/held for review/.test(String(error.stderr ?? error.message))) throw error;
    result.held += 1;
  }
}
const remaining = Number(sql("select count(*) from public.activity_award_attempts where status = 'pending'"));
console.log(JSON.stringify({ ...result, remaining }));
if (result.held !== expectHeld || remaining !== expectHeld) {
  throw new Error(`expected ${expectHeld} held and remaining reservations, got ${result.held} held and ${remaining} remaining`);
}
