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
  const attemptUpdates = [...topLevel.matchAll(/\bupdate\s+public\.activity_award_attempts\b([\s\S]*?);/gi)];
  assert.equal(attemptUpdates.length, 2);
  // 9.4c.4: re-date local_date to the Zurich day and keep the original value.
  assert.match(attemptUpdates[0][1], /^\s*aa\s+set local_date_recorded = coalesce\(aa\.local_date_recorded, aa\.local_date\),\s+local_date = \(a\.activity_date at time zone 'Europe\/Zurich'\)::date\s/);
  assert.match(attemptUpdates[0][1], /aa\.local_date is distinct from \(a\.activity_date at time zone 'Europe\/Zurich'\)::date/);
  // 9.4c.6: re-issue open reservations only – snapshot recomputed, original kept, never awarded/finalized rows.
  assert.match(attemptUpdates[1][1], /^\s*aa\s+set daily_metric_before_recorded = coalesce\(aa\.daily_metric_before_recorded, aa\.daily_metric_before\),\s+daily_metric_before = b\.daily_before,\s+basis_reissued_at = now\(\)\s/);
  assert.match(attemptUpdates[1][1], /aa\.status = 'pending'/);
  assert.match(attemptUpdates[1][1], /aa\.daily_metric_before is distinct from b\.daily_before/);
  for (const [, body] of attemptUpdates) {
    const setClause = body.split(/\bfrom\b/i)[0];
    assert.doesNotMatch(setClause, /\b(exp_amount|result_xp|status|metric_amount|counts_toward_cap|activity_type|metric_type|transaction_id|season_id)\s*=(?!=)/);
  }
  assert.match(topLevel, /lock table public\.activity_award_attempts in exclusive mode;/);
  assert.match(topLevel, /and aa\.user_id in \(select c\.user_id from award_calendar_changed_users c\)/);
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
  assert.match(code, /lock table public\.profiles in access exclusive mode;/);
  assert.match(code, /revoke update \(timezone\) on public\.profiles from anon, authenticated;/);
  assert.match(code, /create trigger profiles_pin_zurich_timezone\s+before insert or update of timezone on public\.profiles/);
  assert.match(code, /add column if not exists local_date_recorded date;/);
  // Season of the activity time; ended seasons are never changed.
  assert.match(code, /s\.starts_at<=v_import\.started_at and v_import\.started_at<s\.ends_at and now\(\)<s\.ends_at/);
});

test("finalization guard: Phase 2 finalize body untouched, snapshot checks enforced by a status trigger (9.4c.6)", () => {
  const code = read(PROPOSAL).replace(/--.*$/gm, "");
  // The booking function itself is not redefined; the guard also applies to calls still running the old body.
  assert.doesNotMatch(code, /function public\.finalize_activity_award\(/);
  const guard = code.match(/create or replace function public\.activity_award_attempts_finalize_guard\(\)[\s\S]*?\n\$\$;/)[0];
  assert.match(guard, /returns trigger/);
  assert.match(guard, /security definer/);
  assert.match(guard, /set search_path = ''/);
  assert.doesNotMatch(guard.replace(/'[^']*'/g, "''"), /\b(insert|update|delete)\b/i, "the guard writes nothing");
  assert.equal((guard.match(/using errcode = 'MP412'/g) ?? []).length, 3);
  assert.match(guard, /\(new\.result_metadata->>'daily_metric_before'\)::numeric\(12,3\) is distinct from old\.daily_metric_before/);
  assert.match(guard, /elsif old\.basis_reissued_at is not null then/);
  assert.match(guard, /l\.status='pending' and l\.award_mode is null/);
  assert.match(code, /revoke all on function public\.activity_award_attempts_finalize_guard\(\) from public, anon, authenticated, service_role;/);
  assert.match(code, /create trigger activity_award_attempts_finalize_guard\s+before update of status on public\.activity_award_attempts\s+for each row when \(old\.status = 'pending' and new\.status is distinct from 'pending'\)/);
  // Only finalize_activity_award changes an attempt status, so the trigger sees every finalization and nothing else.
  const statusWriters = readdirSync(join(ROOT, "supabase/migrations")).filter((name) =>
    /update public\.activity_award_attempts set\s+status=/.test(read(`supabase/migrations/${name}`)));
  assert.deepEqual(statusWriters, ["20261113011810_phase_2_secure_progression.sql"]);
  assert.doesNotMatch(code, /update public\.activity_award_attempts set\s+status/);
});

test("a retry of an own open screenshot reservation returns its current snapshot (9.4c.6)", () => {
  const extract = (text) => text.replace(/--.*$/gm, "").match(/create or replace function public\.reserve_screenshot_activity_award\([\s\S]*?\n\$\$;/)[0];
  const original = extract(read("supabase/migrations/20261205021012_garmin_activity_exp_awards.sql"));
  const proposed = extract(read(PROPOSAL));
  const early = "  if exists (select 1 from public.activity_award_attempts where user_id=p_user_id and request_key=p_request_key) then\n    return public.reserve_activity_award(p_user_id,p_request_key,p_activity);\n  end if;\n";
  assert.ok(proposed.includes(early));
  const normalize = (text) => text.replace(/\s+/g, " ").trim();
  assert.equal(normalize(proposed.replace(early, "")), normalize(original));
  assert.match(read(PROPOSAL), /grant execute on function public\.reserve_screenshot_activity_award\(uuid,uuid,jsonb\) to service_role;/);
});

test("finalization confirms the exact snapshot the EXP were computed from (9.4c.6)", () => {
  // Reproduction: 25 km already awarded on the same Zurich day, 10 km reserved with a stale UTC snapshot of 0 km.
  const stale = prepareAward(pending("stale", 10, 0), "req-stale");
  const current = prepareAward(pending("current", 10, 25), "req-current");
  assert.equal(stale.xp, 1000);
  assert.equal(current.xp, 750);
  assert.equal(stale.metadata.daily_metric_before, 0);
  assert.equal(current.metadata.daily_metric_before, 25);
  assert.equal(prepareAward(pending("fraction", 10, 12.5), "req-fraction").metadata.daily_metric_before, 12.5);
  // A missing snapshot is computed and confirmed as 0; the database rejects it if the reservation holds another value.
  const missing = pending("missing", 10, 0);
  delete missing.daily_metric_before;
  assert.equal(prepareAward(missing, "req-missing").metadata.daily_metric_before, 0);
  for (const file of ["supabase/functions/award-activity/index.ts", "supabase/functions/garmin-personal/index.ts"]) {
    assert.match(read(file), /p_result_metadata: (result|payload)\.metadata/, `${file} sends the metadata (with the snapshot) to finalize`);
  }
});

test("Garmin switch status mirrors the effective switches and the rollout gate fails closed (9.4c.6)", () => {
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
