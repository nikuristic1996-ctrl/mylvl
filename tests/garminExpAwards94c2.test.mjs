// Phase 9.4c.2: confirmed Garmin history awards + automatic awards. Synthetic data only.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  MAX_CONFIRMED_AWARDS_PER_REQUEST, evaluateGarminRolloutGate, garminAwardSwitchStatus, parseConfirmedAwardSelection,
  planConfirmedAwards, prepareAward, runAwardBatch, summarizeAwardResults,
} from "../shared/domain/exp/awardService.ts";

const ROOT = new URL("..", import.meta.url).pathname;
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const PROPOSAL = "supabase/proposals/garmin_exp_awards_9_4c2.sql";
const MAINTENANCE = "supabase/proposals/exp_award_maintenance_9_4c8.sql";

const garminActivity = (km, overrides = {}) => ({
  activity_type: "Running", source: "garmin", distance_km: km, duration_minutes: km * 5, metadata: {}, ...overrides,
});
const pending = (id, km, dailyBefore = 0) => ({
  duplicate: false, status: "pending", request_key: `req-${id}`, activity_id: `act-${id}`, xp: 0,
  daily_metric_before: dailyBefore, activity: garminActivity(km),
});

test("the owner's selection accepts only bounded provider ids and never client EXP values", () => {
  assert.deepEqual(parseConfirmedAwardSelection(["1", "2", "1"]), { ok: true, ids: ["1", "2"] });
  assert.deepEqual(parseConfirmedAwardSelection(undefined), { ok: false, code: "selection_required" });
  assert.deepEqual(parseConfirmedAwardSelection([]), { ok: false, code: "selection_required" });
  assert.deepEqual(parseConfirmedAwardSelection("123"), { ok: false, code: "selection_required" });
  assert.deepEqual(parseConfirmedAwardSelection([{ id: "1", xp: 99999 }]), { ok: false, code: "invalid_selection" });
  assert.deepEqual(parseConfirmedAwardSelection(["1; drop table"]), { ok: false, code: "invalid_selection" });
  assert.deepEqual(parseConfirmedAwardSelection(["x".repeat(129)]), { ok: false, code: "invalid_selection" });
  const tooMany = Array.from({ length: MAX_CONFIRMED_AWARDS_PER_REQUEST + 1 }, (_, i) => String(i));
  assert.deepEqual(parseConfirmedAwardSelection(tooMany), { ok: false, code: "selection_too_large" });
});

test("only own eligible (or unfinished) imports from the fresh server preview are reserved", () => {
  const preview = [
    { provider_activity_id: "eligible", reason: "eligible" },
    { provider_activity_id: "unfinished", reason: "pending" },
    { provider_activity_id: "booked", reason: "awarded" },
    { provider_activity_id: "screenshot", reason: "duplicate_suppressed" },
    { provider_activity_id: "review", reason: "requires_review" },
    { provider_activity_id: "old", reason: "pre_registration" },
    { provider_activity_id: "walk", reason: "unsupported" },
  ];
  const plan = planConfirmedAwards(preview, ["eligible", "unfinished", "booked", "screenshot", "review", "old", "walk", "someone-else"]);
  assert.deepEqual(plan.map((item) => `${item.providerActivityId}:${item.action}:${item.reason}`), [
    "eligible:reserve:eligible", "unfinished:reserve:pending", "booked:skip:already_awarded",
    "screenshot:skip:duplicate_suppressed", "review:skip:requires_review", "old:skip:pre_registration",
    "walk:skip:unsupported", "someone-else:skip:not_found",
  ]);
});

test("a batch books each item once with server-computed EXP and reports skipped and failed items", async () => {
  const finalized = [];
  const reservations = {
    a: pending("a", 10),
    b: { duplicate: true, status: "awarded", request_key: "req-b", activity_id: "act-b", xp: 1000 },
    c: { duplicate: false, status: "skipped", reason: "before_activation", xp: 0 },
    d: { duplicate: false, status: "duplicate_suppressed", xp: 0 },
    e: pending("e", 10, 25),
  };
  const results = await runAwardBatch(Object.keys(reservations).concat("f"), async (id) => {
    if (id === "f") throw Object.assign(new Error("busy"), { code: "55P03" });
    return reservations[id];
  }, async (payload) => {
    finalized.push(payload);
    return { duplicate: false, status: "awarded", xp: payload.xp };
  });
  assert.deepEqual(results.map((r) => `${r.providerActivityId}:${r.outcome}:${r.xp}:${r.reason}`), [
    "a:awarded:1000:null", "b:skipped:0:already_awarded", "c:skipped:0:before_activation",
    "d:skipped:0:duplicate_suppressed", "e:awarded:750:null", "f:failed:0:sync_in_progress",
  ]);
  // EXP come from the shared engine and the reserved snapshot (daily limit 30 km, then x0.5), never from a client.
  assert.deepEqual(finalized.map((p) => [p.requestKey, p.xp, p.validationStatus]), [["req-a", 1000, "provider_verified"], ["req-e", 750, "provider_verified"]]);
  assert.deepEqual(summarizeAwardResults(results), { awarded: 2, skipped: 3, failed: 1, notAttempted: 0, expAwarded: 1750, status: "partial" });
});

test("a finalize duplicate (parallel booking) is reported as already booked, not as new EXP", async () => {
  const results = await runAwardBatch(["a"], async () => pending("a", 5), async () => ({ duplicate: true, status: "awarded", xp: 500 }));
  assert.deepEqual(results, [{ providerActivityId: "a", outcome: "skipped", xp: 0, reason: "already_awarded" }]);
  assert.equal(summarizeAwardResults(results).expAwarded, 0);
});

test("permanent errors stop after three consecutive failures without retry loops; a later retry books only the rest", async () => {
  let reserveCalls = 0;
  const failing = await runAwardBatch(["a", "b", "c", "d", "e"], async () => {
    reserveCalls++;
    throw Object.assign(new Error("permanent"), { code: "P0001" });
  }, async () => assert.fail("finalize must not run"));
  assert.equal(reserveCalls, 3, "each item is attempted at most once per request");
  assert.deepEqual(failing.map((r) => r.outcome), ["failed", "failed", "failed", "not_attempted", "not_attempted"]);
  assert.equal(summarizeAwardResults(failing).status, "failed");

  // Partial success: item 1 booked, item 2 aborted between reserve and finalize. The retry resumes item 2 with its
  // original request key; item 1 is reported as already booked by the durable ledger.
  const ledger = new Map([["one", "awarded"]]);
  const finalizedKeys = [];
  const retry = await runAwardBatch(["one", "two"], async (id) => ledger.get(id) === "awarded"
    ? { duplicate: true, status: "awarded", request_key: "req-one", xp: 500 }
    : pending("two", 5), async (payload) => {
    finalizedKeys.push(payload.requestKey);
    return { duplicate: false, status: "awarded", xp: payload.xp };
  });
  assert.deepEqual(finalizedKeys, ["req-two"]);
  assert.deepEqual(summarizeAwardResults(retry), { awarded: 1, skipped: 1, failed: 0, notAttempted: 0, expAwarded: 500, status: "completed" });
});

test("incomplete or non-Garmin reservations cannot mint EXP through the batch", async () => {
  const finalized = [];
  const results = await runAwardBatch(["no-distance", "wrong-source"], async (id) => id === "no-distance"
    ? { ...pending(id, 5), activity: garminActivity(null) }
    : { ...pending(id, 5), activity: garminActivity(5, { source: "unknown" }) }, async (payload) => {
    finalized.push(payload);
    return { duplicate: false, status: payload.status, xp: payload.xp };
  });
  assert.ok(finalized.every((payload) => payload.xp === 0));
  assert.ok(results.every((item) => item.outcome === "skipped"));
});

test("the Edge Function reads only provider ids, books with an explicit mode and reports import and EXP separately", () => {
  const edge = read("supabase/functions/garmin-personal/index.ts");
  assert.match(edge, /parseConfirmedAwardSelection\(body\.providerActivityIds\)/);
  assert.doesNotMatch(edge, /body\.(xp|exp|expAmount|estimatedXp|p_exp_amount)\b/);
  assert.match(edge, /p_award_mode: mode/);
  // 9.4c.4 (P2): every reservation passes an explicit mode; no call shape relies on a database default.
  const reserveCalls = [...edge.matchAll(/\.rpc\("reserve_garmin_activity_award",\s*\{([^}]*)\}/g)];
  assert.ok(reserveCalls.length >= 1);
  for (const [, args] of reserveCalls) assert.match(args, /p_award_mode: mode/);
  assert.match(edge, /function reserveAward\(admin: AdminClient, ownerId: string, providerActivityId: string, mode: "automatic" \| "confirmed"\)/);
});

test("disabled award switches stop every booking path before any reservation (9.4c.4 rollout gate)", () => {
  const edge = read("supabase/functions/garmin-personal/index.ts");
  const disabledGuard = edge.indexOf('if (body.action === "award_pending" && !awardEnabled)');
  const confirmedReserve = edge.indexOf('reserveAward(admin, ownerId, providerActivityId, "confirmed")');
  assert.ok(disabledGuard > 0 && confirmedReserve > disabledGuard, "confirmed bookings are refused (409) while GARMIN_EXP_AWARDS_ENABLED is off");
  assert.match(edge, /const awardEnabled = Deno\.env\.get\("GARMIN_EXP_AWARDS_ENABLED"\) === "true";/);
  const autoGuard = edge.indexOf('if (Deno.env.get("GARMIN_EXP_AUTO_AWARDS_ENABLED") === "true") {');
  const activation = edge.indexOf('admin.rpc("activate_garmin_auto_awards"');
  const automaticReserve = edge.indexOf('reserveAward(admin, ownerId, providerActivityId, "automatic")');
  assert.ok(autoGuard > 0 && activation > autoGuard && automaticReserve > activation, "automatic bookings need GARMIN_EXP_AUTO_AWARDS_ENABLED and a server activation");
  assert.equal(edge.split('admin.rpc("activate_garmin_auto_awards"').length, 2, "activation is called from exactly one guarded place");
  assert.match(edge, /reserveAward\(admin, ownerId, providerActivityId, "confirmed"\)/);
  assert.match(edge, /reserveAward\(admin, ownerId, providerActivityId, "automatic"\)/);
  assert.match(edge, /award: automaticAwardsActivatedAt === null \? \{ status: "disabled" \}/);
  // A booking failure after a stored import is reported in `award`, never as a sync error.
  assert.match(edge, /automaticAwardFailed = true;/);
  assert.doesNotMatch(edge, /throw new Error\("garmin_award_storage_error"\);\n\s*const result = finalized/);
});

test("the 9.4c.2 database change is a separate, unapplied proposal with safe functions", () => {
  const sql = read(PROPOSAL);
  assert.match(sql.split("\n")[0], /^-- PROPOSAL ONLY \(Phase 9\.4c\.2\) – NOT A MIGRATION, NOT APPLIED\./);
  assert.ok(!readdirSync(join(ROOT, "supabase/migrations")).some((name) => name.includes("9_4c2") || name.includes("confirmed_automatic")));
  const code = sql.replace(/--.*$/gm, "");
  assert.doesNotMatch(code, /errcode\s*=\s*'40[0-9A-Z]{3}'/i, "no PostgREST-retryable SQLSTATE class 40");
  assert.doesNotMatch(code, /\bdelete\s+from\s+public\.(experience_transactions|activity_award_attempts|season_progress|season_history)\b/i);
  // Data changes of the migration itself (outside function bodies). Booking logic inside functions is checked below.
  const topLevel = code.replace(/as \$\$[\s\S]*?\$\$;/g, "as $$ $$;");
  assert.doesNotMatch(topLevel, /\bupdate\s+public\.(experience_transactions|season_progress|season_history|user_progress|activities)\b/i);
  assert.doesNotMatch(topLevel, /\binsert\s+into\s+public\.(experience_transactions|season_progress|season_history|user_progress|activities|activity_award_attempts)\b/i);
  // 9.4c.4: the only data change on attempts re-dates local_date to the Zurich day and keeps the original value.
  const attemptUpdates = [...topLevel.matchAll(/\bupdate\s+public\.activity_award_attempts\b([\s\S]*?);/gi)];
  assert.equal(attemptUpdates.length, 1);
  assert.match(attemptUpdates[0][1], /^\s*aa\s+set local_date_recorded = coalesce\(aa\.local_date_recorded, aa\.local_date\),\s+local_date = \(a\.activity_date at time zone 'Europe\/Zurich'\)::date\s/);
  assert.match(attemptUpdates[0][1], /aa\.local_date is distinct from \(a\.activity_date at time zone 'Europe\/Zurich'\)::date/);
  assert.doesNotMatch(attemptUpdates[0][1].split(/\bfrom\b/i)[0],
    /\b(exp_amount|result_xp|status|metric_amount|daily_metric_before|counts_toward_cap|activity_type|metric_type|transaction_id|season_id)\s*=(?!=)/);
  // 9.4c.8: no open reservation is migrated – no snapshot re-issue, no finalization guard of 9.4c.6.
  assert.doesNotMatch(code, /daily_metric_before_recorded|basis_reissued_at|activity_award_attempts_finalize_guard|award_calendar_changed_users/);
  assert.doesNotMatch(code, /function public\.(finalize_activity_award|reserve_screenshot_activity_award)\(/);
  // 9.4c.8 preconditions: locks first, then the checks in the same transaction, before any change.
  const preconditions = topLevel.slice(0, topLevel.indexOf("alter table public.profiles"));
  const order = ["set local lock_timeout = '15s';",
    "lock table public.exp_award_maintenance in share mode;",
    "lock table public.profiles in access exclusive mode;",
    "lock table public.activity_award_attempts in access exclusive mode;",
    "lock table public.experience_transactions in exclusive mode;",
    "lock table public.garmin_activity_award_ledger in access exclusive mode;",
    "lock table public.garmin_activity_imports in access exclusive mode;",
    "do $$"];
  let last = -1;
  for (const step of order) {
    const at = preconditions.indexOf(step);
    assert.ok(at > last, `${step} in order before the first change`);
    last = at;
  }
  const check = code.match(/do \$\$\s*declare\s+v_state text;[\s\S]*?end \$\$;/)[0];
  assert.match(check, /if v_state is distinct from 'frozen' then/);
  assert.match(check, /from public\.activity_award_attempts where status = 'pending'/);
  assert.match(check, /from public\.garmin_activity_award_ledger where status = 'pending'/);
  assert.equal((check.match(/using errcode = 'MP412'/g) ?? []).length, 3);
  const functions = [...code.matchAll(/create or replace function public\.([a-z_0-9]+)\(([\s\S]*?)\)\s*returns[\s\S]*?as \$\$/g)];
  assert.ok(functions.length >= 7);
  for (const [definition, name] of functions) {
    assert.match(definition, /security definer/, `${name} is security definer`);
    assert.match(definition, /set search_path = ''/, `${name} pins search_path`);
    assert.match(code, new RegExp(`revoke all on function public\\.${name}\\(`), `${name} revokes default grants`);
  }
  assert.match(code, /revoke all on public\.garmin_exp_award_activation from public, anon, authenticated, service_role;/);
  assert.match(code, /drop function if exists public\.reserve_garmin_activity_award\(uuid,text\);/);
  assert.match(code, /grant execute on function public\.reserve_garmin_activity_award\(uuid,text,text\) to service_role;/);
  // 9.4c.4 (P2): fail closed – no default mode, and the old two-argument call shape is refused.
  assert.match(code, /create function public\.reserve_garmin_activity_award\(\s*p_user_id uuid,\s*p_provider_activity_id text,\s*p_award_mode text\s*\)/);
  assert.doesNotMatch(code, /p_award_mode text default/i);
  const stub = code.match(/create function public\.reserve_garmin_activity_award\(p_user_id uuid, p_provider_activity_id text\)[\s\S]*?\$\$;/);
  assert.ok(stub, "two-argument stub exists");
  assert.match(stub[0], /security definer/);
  assert.match(stub[0], /set search_path = ''/);
  assert.match(stub[0], /raise exception 'Garmin award mode is required[^']*' using errcode = '22023'/);
  assert.doesNotMatch(stub[0].replace(/'[^']*'/g, "''"), /\b(insert|update|delete)\b/i, "the stub writes nothing");
  assert.match(code, /revoke all on function public\.reserve_garmin_activity_award\(uuid,text\) from public, anon, authenticated, service_role;/);
  // 9.4c.4 (P1): the limit day cannot drift again – timezone pinned, client grant revoked.
  assert.match(code, /revoke update \(timezone\) on public\.profiles from anon, authenticated;/);
  assert.match(code, /create trigger profiles_pin_zurich_timezone\s+before insert or update of timezone on public\.profiles/);
  assert.match(code, /add column if not exists local_date_recorded date;/);
  // Season of the activity time; ended seasons are never changed.
  assert.match(code, /s\.starts_at<=v_import\.started_at and v_import\.started_at<s\.ends_at and now\(\)<s\.ends_at/);
});

test("EXP maintenance (9.4c.8): owner-only state, guards on every booking table, no automatic transition", () => {
  const sql = read(MAINTENANCE);
  assert.match(sql.split("\n")[0], /^-- PROPOSAL ONLY \(Phase 9\.4c\.8\) – NOT A MIGRATION, NOT APPLIED\./);
  assert.ok(!readdirSync(join(ROOT, "supabase/migrations")).some((name) => name.includes("maintenance")));
  const code = sql.replace(/--.*$/gm, "");
  assert.doesNotMatch(code, /errcode\s*=\s*'40[0-9A-Z]{3}'/i, "no PostgREST-retryable SQLSTATE class 40");
  const topLevel = code.replace(/as \$\$[\s\S]*?\$\$;/g, "as $$ $$;");
  // Applying it writes no booking data; the state starts open (no effect until the owner changes it).
  assert.doesNotMatch(topLevel, /\b(update|delete\s+from|insert\s+into)\s+public\.(experience_transactions|activity_award_attempts|activities|user_progress|season_progress|garmin_activity_award_ledger)\b/i);
  assert.match(topLevel, /insert into public\.exp_award_maintenance\(id, state, reason\) values \(true, 'open', 'initial'\) on conflict \(id\) do nothing;/);
  assert.match(topLevel, /revoke all on public\.exp_award_maintenance from public, anon, authenticated, service_role;/);
  const functions = [...code.matchAll(/create or replace function public\.([a-z_0-9]+)\(([\s\S]*?)\)\s*returns[\s\S]*?as \$\$/g)];
  assert.equal(functions.length, 10);
  for (const [definition, name] of functions) {
    assert.match(definition, /security definer/, `${name} is security definer`);
    assert.match(definition, /set search_path = ''/, `${name} pins search_path`);
    assert.match(code, new RegExp(`revoke all on function public\\.${name}\\(`), `${name} revokes default grants`);
  }
  for (const name of ["set_exp_award_maintenance(text, text)", "exp_award_maintenance_status()", "exp_award_maintenance_state()",
    "exp_award_attempt_calendar_shifted(uuid)"]) {
    assert.ok(code.includes(`revoke all on function public.${name} from public, anon, authenticated, service_role;`), name);
    assert.ok(!new RegExp(`grant execute on function public\\.${name.split("(")[0]}`).test(code), `${name} is owner-only`);
  }
  // Explicit transitions only; nothing moves the state on its own.
  const setter = code.match(/create or replace function public\.set_exp_award_maintenance[\s\S]*?\n\$\$;/)[0];
  assert.match(setter, /\(v_current = 'open' and p_state = 'draining'\)\s+or \(v_current = 'draining' and p_state in \('frozen','open'\)\)\s+or \(v_current = 'frozen' and p_state in \('draining','open'\)\)/);
  assert.equal((code.match(/update public\.exp_award_maintenance set state/g) ?? []).length, 1, "only the owner-called setter changes the state");
  // Guards: every reservation (attempt insert), every finalization (pending -> final) and every EXP transaction.
  assert.match(code, /create trigger exp_award_maintenance_reserve_guard\s+before insert on public\.activity_award_attempts/);
  assert.match(code, /create trigger exp_award_maintenance_finalize_guard\s+before update of status on public\.activity_award_attempts\s+for each row when \(old\.status = 'pending' and new\.status is distinct from 'pending'\)/);
  assert.match(code, /create trigger exp_award_maintenance_transaction_guard\s+before insert on public\.experience_transactions/);
  const guards = code.match(/create or replace function public\.exp_award_maintenance_reserve_guard[\s\S]*?create trigger exp_award_maintenance_transaction_guard/)[0];
  for (const [, body] of guards.matchAll(/as \$\$([\s\S]*?)\$\$;/g)) {
    assert.doesNotMatch(body.replace(/'[^']*'/g, "''"), /\b(insert|update|delete)\b/i, "the guards write nothing");
  }
  assert.match(guards, /if v_state <> 'open' then\s+raise exception '[^']*'[^;]*using errcode = 'MP503'/);
  assert.match(guards, /if v_state = 'frozen' then\s+raise exception '[^']*'[^;]*using errcode = 'MP503'/);
  assert.match(guards, /v_state = 'draining' and public\.exp_award_attempt_calendar_shifted\(old\.id\)/);
  // A missing state row is treated as frozen (fail-closed).
  assert.match(code, /select coalesce\(\(select m\.state from public\.exp_award_maintenance m where m\.id\), 'frozen'\)/);
  // Only finalize_activity_award changes an attempt status, so the finalize guard sees every finalization.
  const statusWriters = readdirSync(join(ROOT, "supabase/migrations")).filter((name) =>
    /update public\.activity_award_attempts set\s+status=/.test(read(`supabase/migrations/${name}`)));
  assert.deepEqual(statusWriters, ["20261113011810_phase_2_secure_progression.sql"]);
  // The only EXP transaction writer is finalize_activity_award (the step settlement table has no writer).
  const txWriters = readdirSync(join(ROOT, "supabase/migrations")).filter((name) =>
    /insert into public\.experience_transactions/.test(read(`supabase/migrations/${name}`)));
  assert.deepEqual(txWriters, ["20261113011810_phase_2_secure_progression.sql"]);
  assert.ok(!readdirSync(join(ROOT, "supabase/migrations")).some((name) => /insert into public\.daily_step_settlements/.test(read(`supabase/migrations/${name}`))));
});

test("calendar check uses the data sources of the daily-limit calculation incl. history without attempt (9.4c.10)", () => {
  const code = read(MAINTENANCE).replace(/--.*$/gm, "");
  const check = code.match(/create or replace function public\.exp_award_attempt_calendar_shifted[\s\S]*?\n\$\$;/)[0];
  const normalize = (text) => text.replace(/\s+/g, " ").trim();
  // (1) other attempts: exactly the filter of every reservation function (status pending/awarded, cap, type, metric).
  assert.match(normalize(check), /o\.activity_type = p\.activity_type and o\.metric_type = p\.metric_type and o\.counts_toward_cap and o\.status in \('pending','awarded'\)/);
  // (2) history without attempt: the same criteria as the Garmin reservation (deployed and proposed).
  const legacy = ["public.canonical_activity_type(la.activity_type) = p.activity_type",
    "et.user_id = la.user_id and et.activity_id = la.id and et.transaction_type = 'activity' and et.exp_amount > 0",
    "old_attempt.user_id = la.user_id and old_attempt.activity_id = la.id",
    "when 'swimming' then coalesce(la.distance_meters, la.distance_km * 1000, la.distance * 1000) else coalesce(la.distance_km, la.distance, la.distance_meters / 1000) end"];
  for (const condition of legacy) assert.ok(normalize(check).includes(condition), condition);
  for (const source of ["supabase/migrations/20261205021012_garmin_activity_exp_awards.sql", PROPOSAL]) {
    const garmin = normalize(read(source).replace(/--.*$/gm, "")).replaceAll(/\ba\./g, "la.").replaceAll("et.user_id=la.user_id", "et.user_id = la.user_id");
    assert.ok(garmin.includes("public.canonical_activity_type(la.activity_type)=v_type"), `${source}: type criterion`);
    assert.ok(garmin.includes("and et.transaction_type='activity' and et.exp_amount>0"), `${source}: positive activity EXP`);
    assert.ok(garmin.includes("where old_attempt.user_id=la.user_id and old_attempt.activity_id=la.id"), `${source}: no attempt`);
    assert.ok(garmin.includes("when 'swimming' then coalesce(la.distance_meters, la.distance_km * 1000, la.distance * 1000) else coalesce(la.distance_km, la.distance, la.distance_meters / 1000) end"), `${source}: metric`);
  }
  // Only the Garmin reservation counts history without attempt; the other reservation functions never do.
  assert.match(check, /where p\.source = 'garmin'/);
  const body = (text, name) => text.replace(/--.*$/gm, "").match(new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?\\n\\$\\$;`))[0];
  for (const [file, name] of [["supabase/migrations/20261113011810_phase_2_secure_progression.sql", "reserve_activity_award"],
    ["supabase/migrations/20261205021012_garmin_activity_exp_awards.sql", "reserve_screenshot_activity_award"],
    [MAINTENANCE, "reserve_screenshot_activity_award"], [MAINTENANCE, "reserve_camera_exercise_award"],
    [MAINTENANCE, "reserve_nose_counter_award"]]) {
    const reserve = body(read(file), name);
    assert.match(reserve, /status in \('pending','awarded'\)|reserve_activity_award\(/, `${name} counts attempts`);
    assert.doesNotMatch(reserve, /experience_transactions|old_attempt/, `${name} never counts history without attempt`);
  }
  // Recorded calendar of the reservation (profile time zone, invalid -> UTC); unknown calendar -> held (fail-closed).
  assert.match(check, /then pr\.timezone else 'UTC' end as recorded_timezone/);
  assert.match(check, /or \(p\.activity_date at time zone p\.recorded_timezone\)::date is distinct from p\.local_date/);
  // calendar_shift_review is reported before the Garmin switch handling, for every source.
  assert.match(code, /case when public\.exp_award_attempt_calendar_shifted\(aa\.id\) then 'calendar_shift_review'\s+when a\.source = 'garmin' then 'garmin_requires_exp_switch'/);
});

test("retries after the maintenance phase: screenshot snapshot, camera and Nose Counter only for the original session (9.4c.8)", () => {
  const extract = (text, name) => text.replace(/--.*$/gm, "").match(new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?\\n\\$\\$;`))[0];
  const normalize = (text) => text.replace(/\s+/g, " ").trim();
  const proposal = read(MAINTENANCE);
  // Screenshot / manual: deployed body plus the early return for the caller's own request key.
  const early = "  if exists (select 1 from public.activity_award_attempts where user_id=p_user_id and request_key=p_request_key) then\n    return public.reserve_activity_award(p_user_id,p_request_key,p_activity);\n  end if;\n";
  const shot = extract(proposal, "reserve_screenshot_activity_award");
  assert.ok(shot.includes(early));
  assert.equal(normalize(shot.replace(early, "")), normalize(extract(read("supabase/migrations/20261205021012_garmin_activity_exp_awards.sql"), "reserve_screenshot_activity_award")));
  // Camera (deployed v3) and Nose Counter: deployed body plus exactly one retry branch after the window.
  for (const [name, migration, window, checks] of [
    ["reserve_camera_exercise_award", "20261213120000_camera_pose_v3_validation.sql", 900,
      ["v_activity.source is distinct from 'camera'", "v_activity.source_key is distinct from v_session::text",
        "v_activity.request_key is distinct from p_request_key", "v_activity.activity_date is distinct from v_date",
        "v_activity.activity_type is distinct from v_type", "v_activity.metadata -> 'exercise_validation' is distinct from v_validation"]],
    ["reserve_nose_counter_award", "20261123190000_nose_counter_pushup_self_report.sql", 10800,
      ["v_activity.source is distinct from 'nose_counter'", "v_source_key is distinct from p_request_key::text",
        "v_activity.request_key is distinct from p_request_key", "v_activity.activity_date is distinct from v_date",
        "v_activity.repetitions is distinct from v_repetitions", "v_activity.duration_minutes is distinct from round(v_duration,2)"]],
  ]) {
    const proposed = extract(proposal, name);
    const branch = proposed.match(new RegExp(`  if v_date is not null and abs\\(extract\\(epoch from \\(now\\(\\) - v_date\\)\\)\\) > ${window} then[\\s\\S]*?\\n  end if;\\n`))[0];
    assert.equal(normalize(proposed.replace(branch, "")), normalize(extract(read(`supabase/migrations/${migration}`), name)), `${name}: only the retry branch is added`);
    assert.match(branch, /where user_id = p_user_id and request_key = p_request_key;/);
    assert.match(branch, /where id = v_attempt\.activity_id and user_id = p_user_id;/);
    for (const condition of checks) assert.ok(branch.includes(condition), `${name}: ${condition}`);
    assert.match(branch, /using errcode = 'MP422'/);
    assert.doesNotMatch(branch.replace(/'[^']*'/g, "''"), /\b(insert|update|delete)\b/i, `${name}: the retry branch writes nothing`);
    assert.match(proposal, new RegExp(`grant execute on function public\\.${name}\\(uuid,uuid,jsonb\\) to service_role;`));
  }
  // The Edge Function lets only such retries reach the database after the window and keeps the original error otherwise.
  const edge = read("supabase/functions/award-activity/index.ts");
  assert.match(edge, /if \(Math\.abs\(Date\.now\(\) - sessionDate\.getTime\(\)\) > 3 \* 60 \* 60_000\) retryOnlyError = NOSE_COUNTER_TIME_ERROR;/);
  assert.match(edge, /if \(Math\.abs\(Date\.now\(\) - sessionDate\.getTime\(\)\) > 15 \* 60_000\) retryOnlyError = CAMERA_TIME_ERROR;/);
  assert.match(edge, /if \(reserveError\) \{\s+if \(retryOnlyError\) return json\(\{ error: retryOnlyError \}, 400, origin\);/);
});

test("fair EXP across the maintenance phase: each reservation keeps its own snapshot (Codex P1, 9.4c.8)", () => {
  // 20 km awarded, two 10 km runs reserved one after the other: snapshots 20 and 30 -> 1000 + 500 = 1500.
  assert.equal(prepareAward(pending("a1", 10, 20), "req-a1").xp + prepareAward(pending("a2", 10, 30), "req-a2").xp, 1500);
  // The 9.4c.6 rule (every other open or awarded attempt) gave both 30 -> 500 + 500.
  assert.equal(prepareAward(pending("b1", 10, 30), "req-b1").xp + prepareAward(pending("b2", 10, 30), "req-b2").xp, 1000);
  // 25 km awarded on the same Zurich day, then 10 km -> 750.
  assert.equal(prepareAward(pending("c", 10, 25), "req-c").xp, 750);
  // The booking metadata carries no snapshot protocol any more (deployed and updated Edge Functions book identically).
  assert.equal("daily_metric_before" in prepareAward(pending("d", 10, 25), "req-d").metadata, false);
});

test("Garmin switch status mirrors the effective switches and the rollout gate G1 fails closed (9.4c.6/9.4c.8)", () => {
  const at = "2026-12-01T10:00:00.000Z";
  // Both switches off (also unset or not exactly "true", which the Edge Function treats as off).
  for (const [awards, automatic] of [[undefined, undefined], ["false", "false"], ["TRUE", "1"], ["", " true"]]) {
    const status = garminAwardSwitchStatus(awards, automatic, at);
    assert.deepEqual(status, { expAwardsEnabled: false, automaticExpAwardsEnabled: false, automaticExpAwardsActivationPending: false });
    assert.deepEqual(evaluateGarminRolloutGate({ ...status, automaticExpAwardsActivatedAt: at }), { open: true, reason: "all_garmin_exp_switches_off" });
  }
  // Auto switch on, activation time missing -> pending; present -> enabled. Exactly one is true, the gate blocks.
  const pendingStatus = garminAwardSwitchStatus("false", "true", null);
  assert.deepEqual(pendingStatus, { expAwardsEnabled: false, automaticExpAwardsEnabled: false, automaticExpAwardsActivationPending: true });
  assert.deepEqual(evaluateGarminRolloutGate(pendingStatus), { open: false, reason: "automaticExpAwardsActivationPending_on" });
  const enabledStatus = garminAwardSwitchStatus("false", "true", at);
  assert.deepEqual(enabledStatus, { expAwardsEnabled: false, automaticExpAwardsEnabled: true, automaticExpAwardsActivationPending: false });
  assert.equal(evaluateGarminRolloutGate({ ...enabledStatus, automaticExpAwardsActivatedAt: at }).open, false);
  assert.deepEqual(evaluateGarminRolloutGate(garminAwardSwitchStatus("true", undefined, null)), { open: false, reason: "expAwardsEnabled_on" });
  // Missing, unverifiable or contradictory information blocks.
  for (const status of [null, undefined, "ok", [], {}, { expAwardsEnabled: false, automaticExpAwardsEnabled: false },
    { expAwardsEnabled: "false", automaticExpAwardsEnabled: false, automaticExpAwardsActivationPending: false },
    { expAwardsEnabled: false, automaticExpAwardsEnabled: null, automaticExpAwardsActivationPending: false },
    { error: "Garmin storage is not deployed yet.", code: "configuration_missing" }]) {
    assert.equal(evaluateGarminRolloutGate(status).open, false, JSON.stringify(status));
  }
  assert.deepEqual(evaluateGarminRolloutGate({ expAwardsEnabled: false, automaticExpAwardsEnabled: true, automaticExpAwardsActivationPending: true, automaticExpAwardsActivatedAt: at }),
    { open: false, reason: "contradictory_automatic_state" });
  assert.deepEqual(evaluateGarminRolloutGate({ expAwardsEnabled: false, automaticExpAwardsEnabled: true, automaticExpAwardsActivationPending: false }),
    { open: false, reason: "contradictory_automatic_state" });
  // The Edge status response is built from this function (no second, diverging derivation).
  const edge = read("supabase/functions/garmin-personal/index.ts");
  assert.match(edge, /\.\.\.garminAwardSwitchStatus\(Deno\.env\.get\("GARMIN_EXP_AWARDS_ENABLED"\), Deno\.env\.get\("GARMIN_EXP_AUTO_AWARDS_ENABLED"\),\s*stateResult\.data\?\.automatic_exp_awards_activated_at\)/);
  assert.doesNotMatch(edge, /automaticExpAwardsActivationPending:/);
});
