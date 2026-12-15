// Phase 9.4c.2: confirmed Garmin history awards + automatic awards. Synthetic data only.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  MAX_CONFIRMED_AWARDS_PER_REQUEST, parseConfirmedAwardSelection, planConfirmedAwards, runAwardBatch, summarizeAwardResults,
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
  assert.doesNotMatch(code, /\bupdate\s+public\.(experience_transactions|activity_award_attempts|season_progress|season_history|user_progress)\b/i);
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
  // Season of the activity time; ended seasons are never changed.
  assert.match(code, /s\.starts_at<=v_import\.started_at and v_import\.started_at<s\.ends_at and now\(\)<s\.ends_at/);
});
