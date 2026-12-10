import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { generatePekiPlan } from "../src/pekiEngine.ts";
import { checkStatusTransitions, pekiPlanIdentity } from "../src/pekiPlanActions.ts";
import { ACTIVITY_COLUMNS, GARMIN_IMPORT_COLUMNS } from "../supabase/functions/peki-adaptive/handler.ts";

// Phase 6.18 (Codex review of PR #57): plan identity and identical data basis. Synthetic data only.
const migration = await readFile(new URL("../supabase/migrations/20261210120000_peki_adaptation_safety.sql", import.meta.url), "utf8");
const input = { eventName: "Synthetic", eventDate: "2027-04-18", distanceKm: 42.195, goalTimeMinutes: 260, currentWeeklyKm: 25,
  recentLongestKm: 22, experience: "experienced", trainingDays: [2, 4, 5, 0], longRunDay: 0, today: "2026-11-29" };

test("P2: every new plan gets its own immutable planId; older plans keep createdAt as identity", () => {
  const a = generatePekiPlan(input), b = generatePekiPlan(input);
  assert.match(a.planId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(a.planId, b.planId, "two plans never share an identity, even with an identical createdAt");
  b.createdAt = a.createdAt;
  assert.notEqual(pekiPlanIdentity(a), pekiPlanIdentity(b));
  const legacy = { ...a }; delete legacy.planId;
  assert.equal(pekiPlanIdentity(legacy), "createdAt:" + a.createdAt, "existing production plans are neither changed nor re-created");
  assert.notEqual(pekiPlanIdentity(legacy), pekiPlanIdentity(a), "prefixed, so a planId never equals a createdAt identity");
});

test("P2: the database derives the same identity, and an adaptation cannot change planId", () => {
  // Same expression for the current plan and for the plan stored with the undone event.
  const expression = "coalesce('id:' || nullif(%s #>> '{plan,planId}',''), 'createdAt:' || (%s #>> '{plan,createdAt}'))";
  for (const column of ["v_current", "e.before_state"]) assert.ok(migration.includes(expression.replaceAll("%s", column)), column);
  // The apply step only lets weeks and adjustments change, so planId (like createdAt) stays as it is.
  assert.ok(migration.includes("((p_next_state->'plan') - array['weeks','adjustments']::text[]) is distinct from ((v_current->'plan') - array['weeks','adjustments']::text[])"));
});

test("P2: the save-path guard treats a different planId as a confirmed new plan, an unchanged one as the same plan", () => {
  const plan = generatePekiPlan(input);
  const future = plan.weeks.flatMap((week) => week.workouts).find((workout) => workout.date > "2026-12-20");
  const prev = { schemaVersion: 1, plan, history: [] };
  const next = structuredClone(prev);
  for (const week of next.plan.weeks) for (const workout of week.workouts) if (workout.id === future.id) workout.status = "missed";
  assert.equal(checkStatusTransitions(prev, next, "2026-12-10T08:00:00Z"), "future_workout");
  const replaced = structuredClone(next); replaced.plan.planId = crypto.randomUUID();
  assert.equal(checkStatusTransitions(prev, replaced, "2026-12-10T08:00:00Z"), null);
});

test("P4: the database function returns exactly the columns the Edge Function maps, in one fixed order and filter", () => {
  const keys = (block) => [...block.matchAll(/'([a-z_]+)', [xy]\.[a-z_]+/g)].map((match) => match[1]);
  const activityBlock = migration.slice(migration.indexOf("from (select count(*) as n"), migration.indexOf("from public.activities x"));
  const importBlock = migration.slice(migration.indexOf("from public.activities x"), migration.indexOf("from public.garmin_activity_imports y"));
  assert.deepEqual(keys(activityBlock), ACTIVITY_COLUMNS.split(","));
  assert.deepEqual(keys(importBlock), GARMIN_IMPORT_COLUMNS.split(","));
  assert.ok(migration.includes("where x.user_id = p_user_id and x.activity_date >= p_since"));
  assert.ok(migration.includes("where y.user_id = p_user_id and y.started_at >= p_since"));
  assert.ok(migration.includes("order by x.activity_date desc, x.id"));
  assert.ok(migration.includes("order by y.started_at desc, y.provider_activity_id"));
  assert.match(migration, /exceeds 1000 rows per table' using errcode = '54000'/, "too many rows is an error, not a silent cut");
  assert.doesNotMatch(migration, /\blimit\s+\d/i, "no silent row limit");
});

test("P3: owner, SECURITY settings and grants are explicit in the migration", () => {
  assert.match(migration, /alter function public\.peki_read_activity_basis\(uuid,timestamptz\) owner to postgres;/);
  assert.match(migration, /alter function public\.peki_apply_adaptation\(uuid,jsonb,timestamptz,text,jsonb,jsonb\) owner to postgres;/);
  assert.match(migration, /revoke all on function public\.peki_read_activity_basis\(uuid,timestamptz\) from public, anon, authenticated, service_role;\ngrant execute on function public\.peki_read_activity_basis\(uuid,timestamptz\) to authenticated;/);
  assert.doesNotMatch(migration, /peki_activity_basis_fingerprint/, "the separate pre-read fingerprint is gone");
  assert.doesNotMatch(migration, /create (table|trigger|policy)|alter table|grant (select|insert|update|delete)/i, "no schema, trigger, policy or table grant change");
});
