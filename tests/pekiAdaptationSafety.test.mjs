import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { generatePekiPlan } from "../shared/domain/peki/pekiEngine.ts";
import { checkStatusTransitions, isPekiPlanReplacement, pekiPlanIdentity } from "../shared/domain/peki/pekiPlanActions.ts";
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

test("P2 (review 2): the browser guard accepts an identity change only as an explicit plan replacement", () => {
  const plan = generatePekiPlan(input);
  const future = plan.weeks.flatMap((week) => week.workouts).find((workout) => workout.date > "2026-12-20");
  const prev = { schemaVersion: 1, plan, history: [] };
  const now = "2026-12-10T08:00:00Z";
  // normal edit: same identity, regular checks run
  const missed = structuredClone(prev);
  for (const week of missed.plan.weeks) for (const workout of week.workouts) if (workout.id === future.id) workout.status = "missed";
  assert.equal(checkStatusTransitions(prev, missed, now), "future_workout");
  // manipulated identity fields can no longer skip the checks
  for (const change of [(p) => { p.planId = crypto.randomUUID(); }, (p) => { p.createdAt = "2026-12-10T09:00:00.000Z"; }, (p) => { delete p.planId; }]) {
    const manipulated = structuredClone(missed); change(manipulated.plan);
    assert.equal(checkStatusTransitions(prev, manipulated, now), "plan_identity_changed");
    const quiet = structuredClone(prev); change(quiet.plan);
    assert.equal(checkStatusTransitions(prev, quiet, now), "plan_identity_changed", "also without any other change");
  }
  // explicit replacement: old plan archived, fresh plan with its own planId
  const fresh = generatePekiPlan({ ...input, eventName: "Synthetic 2" });
  const replacement = { schemaVersion: 1, plan: fresh, history: [plan] };
  assert.equal(isPekiPlanReplacement(prev, replacement), true);
  assert.equal(checkStatusTransitions(prev, replacement, now), null);
  // not a replacement: history not archived, or plan not fresh, or identity reused
  assert.equal(checkStatusTransitions(prev, { ...replacement, history: [] }, now), "plan_identity_changed");
  const used = structuredClone(replacement); used.plan.adjustments.push({ id: "x", createdAt: now, reason: "r", change: "c" });
  assert.equal(checkStatusTransitions(prev, used, now), "plan_identity_changed");
  const done = structuredClone(replacement); done.plan.weeks[0].workouts[0].status = "completed";
  assert.equal(checkStatusTransitions(prev, done, now), "plan_identity_changed");
  const reused = structuredClone(replacement); reused.plan.planId = plan.planId; reused.plan.createdAt = "2026-12-10T09:00:00.000Z";
  assert.equal(checkStatusTransitions(prev, reused, now), "plan_identity_changed", "reusing the old planId is no replacement");
});

test("P4: the database function returns exactly the columns the Edge Function maps, limited before aggregation", () => {
  const keys = (block) => [...block.matchAll(/'([a-z_]+)', [xy]\.[a-z_]+/g)].map((match) => match[1]);
  const inner = (block, alias) => [...block.matchAll(new RegExp("\\b" + alias + "\\.([a-z_]+)", "g"))].map((match) => match[1]);
  const fn = migration.slice(migration.indexOf("create or replace function public.peki_read_activity_basis"), migration.indexOf("alter function public.peki_read_activity_basis"));
  const activityBuild = fn.slice(fn.indexOf("from (select count(*) as n"), fn.indexOf("from (select b.id"));
  const activityInner = fn.slice(fn.indexOf("from (select b.id") + 6, fn.indexOf("from public.activities b"));
  const importBuild = fn.slice(fn.indexOf("from (select b.id"), fn.indexOf("from (select c.provider_activity_id"));
  const importInner = fn.slice(fn.indexOf("from (select c.provider_activity_id") + 6, fn.indexOf("from public.garmin_activity_imports c"));
  assert.deepEqual(keys(activityBuild), ACTIVITY_COLUMNS.split(","));
  assert.deepEqual(inner(activityInner, "b"), ACTIVITY_COLUMNS.split(","));
  assert.deepEqual(keys(importBuild.slice(importBuild.indexOf("(select count(*) as n"))), GARMIN_IMPORT_COLUMNS.split(","));
  assert.deepEqual(inner(importInner, "c"), GARMIN_IMPORT_COLUMNS.split(","));
  assert.ok(fn.includes("where b.user_id = p_user_id and b.activity_date >= p_since\n                   order by b.activity_date desc, b.id\n                   limit 1001) x"));
  assert.ok(fn.includes("where c.user_id = p_user_id and c.started_at >= p_since\n                   order by c.started_at desc, c.provider_activity_id\n                   limit 1001) y"));
  assert.ok(fn.includes("order by x.activity_date desc, x.id), '[]'::jsonb)"), "aggregation keeps the same deterministic order");
  assert.ok(fn.includes("order by y.started_at desc, y.provider_activity_id), '[]'::jsonb)"));
  assert.match(fn, /if v_activity_count > 1000 or v_import_count > 1000 then\s+raise exception 'activity basis exceeds 1000 rows per table' using errcode = '54000'/);
  assert.equal([...fn.matchAll(/\blimit\s+\d+/gi)].length, 2, "only the two 1001-row bounds");
});

test("P3: owner, SECURITY settings and grants are explicit in the migration", () => {
  assert.match(migration, /alter function public\.peki_read_activity_basis\(uuid,timestamptz\) owner to postgres;/);
  assert.match(migration, /alter function public\.peki_apply_adaptation\(uuid,jsonb,timestamptz,text,jsonb,jsonb\) owner to postgres;/);
  assert.match(migration, /revoke all on function public\.peki_read_activity_basis\(uuid,timestamptz\) from public, anon, authenticated, service_role;\ngrant execute on function public\.peki_read_activity_basis\(uuid,timestamptz\) to authenticated;/);
  assert.doesNotMatch(migration, /peki_activity_basis_fingerprint/, "the separate pre-read fingerprint is gone");
  assert.doesNotMatch(migration, /create (table|policy)|alter table|grant (select|insert|update|delete)/i, "no schema, policy or table grant change");
  // The only trigger: the plan identity guard, without EXECUTE for any API role.
  assert.deepEqual([...migration.matchAll(/create trigger (\w+)/g)].map((match) => match[1]), ["peki_coach_state_guard_plan_identity"]);
  assert.match(migration, /alter function public\.peki_guard_plan_identity\(\) owner to postgres;\nrevoke all on function public\.peki_guard_plan_identity\(\) from public, anon, authenticated, service_role;/);
});
