// Stage A: the personal development plan without the weekly development (docs/scientific-training/CP_SCIENTIFIC_STAGE_A.md).
// Synthetic data only; every approval used here exists only inside this test.
import test from "node:test";
import assert from "node:assert/strict";
import { DOCUMENTED_BASE_CONDITIONS, S4_ALL_APPROVALS, STAGE4_DOCUMENTED_APPROVALS, STAGE_A_APPROVALS, STAGE_A_BASE_CONDITIONS, developmentOpen, missingStageA, personalPlanOpen, returnApproved } from "../shared/domain/peki/scientific/development.ts";
import { dataCheck, planReassessment, previousPlan, reassessmentNeedsReturn, recentBreak, returnToPreviousPlan } from "../shared/domain/peki/scientific/personalPlan.ts";
import { SCIENTIFIC_ENGINE_VERSION, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { handleScientificAction, SERVER_PILOT_CONTEXT, serverDevelopmentOpen, serverPersonalPlanOpen } from "../shared/domain/peki/scientific/server.ts";
import { workoutsOf } from "../shared/domain/peki/scientific/revision.ts";
import { generatePekiPlan } from "../shared/domain/peki/pekiEngine.ts";
import { canLinkRun, suggestWorkoutMatches } from "../shared/domain/peki/pekiWorkoutMatching.ts";
import { checkStatusTransitions } from "../shared/domain/peki/pekiPlanActions.ts";
import { pekiAddDays, pekiMondayOf } from "../shared/domain/peki/pekiRunEligibility.ts";
import { createScientificDb } from "./support/scientificDbFake.mjs";

const USER = "00000000-0000-4000-8000-0000000000a7", START = "2027-01-04", at = (d, t = "18:00") => `${d}T${t}:00.000Z`;
const run = (d, minutes, o = {}) => ({ id: "r-" + d, type: "Running", date: at(d, "05:00"), duration: minutes, distance: Math.round(minutes / 0.065) / 100, source: "screenshot", validationStatus: "user_confirmed", ...o });
const history = (n = 6, last = START) => Array.from({ length: n }, (_, w) => [[1, 45], [3, 45], [6, 75]].map(([d, m]) => run(pekiAddDays(last, -7 * (w + 1) + d), m))).flat();
const profile = { eventName: "Synthetic", eventDate: "2027-05-02", distanceKm: 21.0975, experience: "experienced", trainingDays: [0, 2, 4], longRunDay: 0, currentWeeklyKm: 28, recentLongestKm: 12, performanceResults: [] };
const all = () => new Set(STAGE_A_BASE_CONDITIONS), only = (...more) => () => ({ scientific: TEST_ONLY_CONTEXT, approvals: new Set([...STAGE_A_APPROVALS, ...more]), base: all() });
const legacyState = () => ({ schemaVersion: 1, history: [], plan: generatePekiPlan({ ...profile, today: "2026-12-14" }) });

/** Real server core over the database double, with the personal plan guard of the migration switched on. */
function world({ activities = history(), context = only(), state = legacyState(), personal = true, update = false } = {}) {
  const db = createScientificDb({ userId: USER, now: () => db.at, activities, state }); db.at = at(START); db.personalGuard = true;
  db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true); if (personal) db.setPersonalPlan(USER, true);
  let n = 0;
  const deps = () => ({ ...db.deps(), upgradeInPlace: update, ...(context ? { developmentContext: context } : {}) });
  const act = (body) => handleScientificAction({ clientEngine: SCIENTIFIC_ENGINE_VERSION, ...body }, deps());
  const preview = (kind = "create", extra = kind === "create" ? { profile, personal: true } : {}) => act({ action: "preview", kind, requestId: "req-stage-a-" + String(++n).padStart(3, "0"), ...extra });
  const confirm = (p) => act({ action: "confirm", requestId: p.body.requestId });
  return { db, act, preview, confirm, status: () => handleScientificAction({ action: "status" }, deps()), create: async () => { const p = await preview(); assert.equal(p.body.status, "preview", JSON.stringify(p.body).slice(0, 300)); assert.equal((await confirm(p)).status, 200); return p.body; },
    /** Runs the planned sessions of one week with a share of their time. */
    runWeek: (monday, share = () => 1) => workoutsOf(db.state.plan).filter((w) => w.kind !== "race" && pekiMondayOf(w.date) === monday).forEach((u) => { const f = share(u); if (f) db.activities.push(run(u.date, Math.round(u.scientific.durationSeconds / 60 * f))); }) };
}
const check = (w) => planReassessment({ state: w.db.state, activities: w.db.activities, now: w.db.at });

test("approvals: nothing is documented; every single missing condition keeps stage A closed", () => {
  assert.equal(STAGE4_DOCUMENTED_APPROVALS.size, 0); assert.equal(DOCUMENTED_BASE_CONDITIONS.size, 0); assert.equal(STAGE_A_BASE_CONDITIONS.length, 23 + 18 + 2);
  assert.deepEqual([...STAGE_A_APPROVALS], ["SW-S4-1", "SW-S4-2", "SW-S4-3", "SW-S4-4", "SW-S4-5"]);
  const ctx = only()(); assert.equal(personalPlanOpen(ctx), true); assert.equal(personalPlanOpen(undefined), false);
  for (const id of STAGE_A_APPROVALS) assert.equal(personalPlanOpen({ ...ctx, approvals: new Set(STAGE_A_APPROVALS.filter((x) => x !== id)) }), false, id);
  for (const id of STAGE_A_BASE_CONDITIONS) { const one = { ...ctx, base: new Set(STAGE_A_BASE_CONDITIONS.filter((x) => x !== id)) }; assert.equal(personalPlanOpen(one), false, id); assert.deepEqual(missingStageA(one), [id]); }
  // The rules are a draft: outside synthetic tests even a complete list opens nothing, neither A nor B.
  const complete = { scientific: SERVER_PILOT_CONTEXT, approvals: new Set(S4_ALL_APPROVALS), base: all() };
  assert.equal(personalPlanOpen(complete), false); assert.equal(developmentOpen(complete), false);
  // Outside synthetic tests no development plan is possible without the personal grant, so the check for recorded runs always applies.
  assert.equal(serverPersonalPlanOpen({ developmentContext: () => complete }, { mode: "pilot", granted: true, optedIn: true }), false);
  assert.equal(serverPersonalPlanOpen({}, { mode: "pilot", granted: true, optedIn: true, personalPlan: true }), false); assert.equal(serverDevelopmentOpen({}), false);
});

test("stages: A opens nothing of B; every one of the eight approvals still locks B; the return needs MED-S4-2", async () => {
  const a = only()(); assert.equal(developmentOpen(a), false); assert.equal(returnApproved(a), false); assert.equal(returnApproved(only("MED-S4-2")()), true);
  for (const id of S4_ALL_APPROVALS) assert.equal(developmentOpen({ ...a, approvals: new Set(S4_ALL_APPROVALS.filter((x) => x !== id)) }), false, id);
  const w = world(), body = (await w.status()).body;
  assert.deepEqual([body.stages.personal.open, body.stages.personal.missing, body.stages.weekly.open, body.stages.sections.open, body.upgradeInPlace], [true, [], false, false, false]);
  assert.deepEqual(body.stages.weekly.missing, S4_ALL_APPROVALS.filter((id) => !STAGE_A_APPROVALS.includes(id)));
  await w.create(); const before = structuredClone(w.db.state); w.db.at = at(pekiAddDays(START, 7));
  assert.deepEqual((await w.preview("development")).body, { status: "locked", kind: "development", reasons: ["STAGE4_LOCKED"] });
  for (const kind of ["basis_review", "progression", "pace_update"]) assert.equal((await w.preview(kind)).body.status, "not_allowed", kind);
  assert.deepEqual(w.db.state, before);
});

test("locked: no approval, no grant or no pilot gives no development plan and never silently another plan", async () => {
  for (const [name, o, granted] of [["production approvals", { context: null }, true], ["no personal grant", { personal: false }, false], ["one approval missing", { context: () => ({ ...only()(), approvals: new Set(STAGE_A_APPROVALS.slice(1)) }) }, true]]) {
    const w = world(o), before = structuredClone(w.db.state), p = await w.preview();
    assert.deepEqual([p.body.status, p.body.reasons, p.body.granted], ["locked", ["STAGE_A_LOCKED"], granted], name); assert.equal(w.db.previews.size, 0); assert.deepEqual(w.db.state, before);
    assert.equal((await w.status()).body.stages.personal.open, false);
  }
  const off = world(); off.db.setMode("off"); assert.equal((await off.preview()).body.error, "not_enabled"); assert.equal((await off.status()).body.stages, undefined, "an account without access learns nothing new");
  // A plan of stage A is not replaced by a base plan once the approval is gone.
  let context = only(); const w = world({ context: () => context() }); await w.create(); context = () => ({ scientific: SERVER_PILOT_CONTEXT });
  assert.equal((await w.preview("create", { profile })).body.status, "locked");
  assert.equal((await w.preview("revision")).status, 200, "the plan check stays reachable");
  assert.equal((await w.preview("revision", { personal: true })).body.error, "invalid_request"); assert.equal((await w.preview("create", { profile, personal: "yes" })).body.error, "invalid_request");
});

test("database double: a stored preview is worthless once the personal grant is gone; another account cannot confirm it", async () => {
  const w = world(), p = await w.preview(); w.db.setPersonalPlan(USER, false);
  assert.equal((await w.confirm(p)).body.error, "not_enabled"); w.db.setPersonalPlan(USER, true);
  const other = world({ personal: false }); assert.equal((await other.act({ action: "confirm", requestId: p.body.requestId })).body.error, "not_found");
  assert.equal((await w.confirm(p)).status, 200); assert.equal((await w.confirm(p)).body.replayed, true, "a repeated request changes nothing");
});

test("switch: starts after today, archives the previous plan unchanged and is refused when something changed meanwhile", async () => {
  const w = world(), before = structuredClone(w.db.state), one = await w.preview(), two = await w.preview();
  assert.ok(one.body.plan.scientific.development); assert.equal(one.body.weekly, false); assert.deepEqual(w.db.state, before, "a preview saves nothing");
  assert.equal((await w.confirm(one)).status, 200); assert.equal((await w.confirm(two)).body.error, "stale_state");
  const { plan, history: archive } = w.db.state; assert.deepEqual(archive, [before.plan]); assert.notEqual(plan.planId, before.plan.planId);
  assert.ok(workoutsOf(plan).every((u) => u.date > START && u.status === "planned")); assert.equal(plan.weeks[0].number, 1);
  const fresh = world(), late = await fresh.preview(); fresh.db.activities.push(run(START, 30)); assert.equal((await fresh.confirm(late)).body.error, "stale_basis");
});

test("the former plan update is locked: old and new weeks are never mixed in one plan", async () => {
  const w = world(), before = structuredClone(w.db.state);
  assert.deepEqual((await w.preview("upgrade")).body, { status: "not_allowed", kind: "upgrade", reasons: ["PLAN_SWITCH_ONLY"] }); assert.deepEqual(w.db.state, before); assert.equal(w.db.previews.size, 0);
});

test("training calculation: stage A stores exactly the plan the engine calculates with every rule open", async () => {
  const plain = (b) => { const { planId: _p, ...p } = b.plan; return p; };
  const a = await world().preview(), b = await world({ context: () => ({ scientific: TEST_ONLY_CONTEXT, approvals: new Set(S4_ALL_APPROVALS) }) }).preview();
  assert.deepEqual(plain(a.body), plain(b.body));
});

test("a break of two weeks: no plan without MED-S4-2, also after the first runs back; no recorded run is no basis", async () => {
  const gone = history(6, pekiAddDays(START, -21)), back = [...gone, run(pekiAddDays(START, -3), 20), run(pekiAddDays(START, -1), 20)];
  for (const [activities, reason] of [[gone, "RETURN_NOT_APPROVED"], [back, "RETURN_NOT_APPROVED"], [[], "NO_RUNS_RECORDED"]]) {
    const w = world({ activities }), p = await w.preview(); assert.deepEqual([p.body.status, p.body.reasons], ["not_allowed", [reason]]); assert.ok(p.body.data); assert.equal(w.db.previews.size, 0);
  }
  assert.equal((await world({ activities: back, context: only("MED-S4-2") }).preview()).body.status, "preview");
  assert.equal(recentBreak(history(), START), null); assert.equal(recentBreak(gone, START).days >= 14, true); assert.equal(recentBreak(back, pekiAddDays(START, 40)).lastRun, pekiAddDays(START, -1), "a later break counts anew");
  // Exactly the limit of the existing rule: 13 days are none, 14 are one.
  assert.equal(recentBreak([run(START, 40)], pekiAddDays(START, 13)), null); assert.equal(recentBreak([run(START, 40)], pekiAddDays(START, 14)).days, 14);
});

test("P2-01: without a recorded run there is no plan, whatever MED-S4-2 says; the approval only decides about a real break", async () => {
  const day = (n) => pekiAddDays(START, n), none = { empty: [], walks: history().map((r) => ({ ...r, type: "Walking" })), unconfirmed: history().map((r) => ({ ...r, validationStatus: "unverified" })), demo: history().map((r) => ({ ...r, demo: true })) };
  for (const [state, context] of [["closed", only()], ["open", only("MED-S4-2")], ["open, with every other approval", () => ({ ...only()(), approvals: new Set(S4_ALL_APPROVALS) })]]) {
    for (const [name, activities] of Object.entries(none)) for (const claims of [{}, { currentWeeklyKm: 80, recentLongestKm: 30, recentConsistencyWeeks: 40, trainingYears: 12, performanceResults: [{ distanceKm: 10, timeMinutes: 42, date: day(-20), kind: "race_best", source: "self_reported" }] }]) {
      const w = world({ activities, context }), before = structuredClone(w.db.state), p = await w.preview("create", { profile: { ...profile, ...claims }, personal: true });
      assert.deepEqual([p.body.status, p.body.reasons], ["not_allowed", ["NO_RUNS_RECORDED"]], `MED-S4-2 ${state}, ${name}: own statements never replace runs`);
      assert.equal((await w.preview("create", { profile: { ...profile, ...claims } })).body.reasons?.[0], "NO_RUNS_RECORDED", "also without the marker of the app");
      assert.equal(p.body.plan, undefined); assert.equal(w.db.previews.size, 0); assert.deepEqual(w.db.state, before);
    }
    assert.equal((await world({ context }).preview()).body.status, "preview", `MED-S4-2 ${state}: a valid history`);
    // The unchanged limit of the break: 13 days are none, 14 are one and need the approval; so does one that ended two days ago.
    for (const [name, activities, isBreak] of [["13 days", history(6, day(-13)).concat(run(day(-13), 45)), false], ["14 days", history(6, day(-14)).concat(run(day(-14), 45)), true], ["ended", [...history(6, day(-21)), run(day(-2), 20)], true]]) {
      const p = await world({ activities, context }).preview();
      if (isBreak && state === "closed") assert.deepEqual([p.body.status, p.body.reasons], ["not_allowed", ["RETURN_NOT_APPROVED"]], name); else assert.equal(p.body.status, "preview", `MED-S4-2 ${state}, ${name}: ${JSON.stringify(p.body.reasons)}`);
    }
  }
});

test("reassessment: a plan followed as planned goes on; a missed or incomplete week locks the next ones", async () => {
  const good = world(); await good.create();
  for (let i = 0; i < 5; i++) { good.runWeek(pekiAddDays(START, 7 * i)); good.db.at = at(pekiAddDays(START, 7 * (i + 1)), "06:00"); assert.deepEqual([i, check(good).required, check(good).reasons], [i, false, []]); }
  const missed = world(); await missed.create(); missed.runWeek(START); missed.db.at = at(pekiAddDays(START, 14), "06:00");
  const r = check(missed); assert.equal(r.required, true); assert.ok(r.reasons.includes("NO_RUNS_RECORDED")); assert.equal(r.lastWeek.done, 0); assert.ok(r.lastWeek.planned > 60);
  const partly = world(); await partly.create(); partly.runWeek(START); partly.runWeek(pekiAddDays(START, 7), (u) => u.kind === "long" ? 1 : 0); partly.db.at = at(pekiAddDays(START, 14), "06:00");
  assert.ok(check(partly).reasons.includes("WEEK_INCOMPLETE"), JSON.stringify(check(partly)));
  const noLong = world(); await noLong.create(); noLong.runWeek(START); noLong.runWeek(pekiAddDays(START, 7), (u) => u.kind === "long" ? 0 : u.kind === "quality" ? 1.7 : 1.1); noLong.db.at = at(pekiAddDays(START, 14), "06:00");
  assert.ok(check(noLong).reasons.includes("LONG_RUN_MISSED"), JSON.stringify(check(noLong)));
  // A missed lighter week counts too, although the weekly review compares loading weeks only.
  const light = world(); await light.create(); const easy = light.db.state.plan.scientific.development.weeks.find((x) => x.kind === "deload").monday;
  for (let m = START; m < easy; m = pekiAddDays(m, 7)) light.runWeek(m); light.runWeek(easy, (u) => u.kind === "long" ? 1 : 0); light.db.at = at(pekiAddDays(easy, 7), "06:00"); assert.equal(check(light).required, true, JSON.stringify(check(light)));
  // The check only locks: it changes neither the plan nor a single session.
  const before = structuredClone(missed.db.state); check(missed); assert.deepEqual(missed.db.state, before);
  const legacy = world(); assert.equal(check(legacy).required, false, "plans of the previous engine are not affected");
});

test("reassessment: the server says the same, a late run lifts the lock, calculating again builds on the real runs", async () => {
  const w = world(); await w.create(); w.runWeek(START); w.runWeek(pekiAddDays(START, 7), (u) => u.kind === "long" ? 0.5 : 0); w.db.at = at(pekiAddDays(START, 14), "06:00");
  assert.equal((await w.preview("revision")).body.reassessment.required, true);
  const synced = structuredClone(w.db.activities), all = workoutsOf(w.db.state.plan).filter((u) => pekiMondayOf(u.date) === pekiAddDays(START, 7));
  const late = [...synced.filter((r) => !all.some((u) => r.id === "r-" + u.date)), ...all.map((u) => run(u.date, u.scientific.durationSeconds / 60))];
  assert.equal(planReassessment({ state: w.db.state, activities: late, now: w.db.at }).required, false, "a run that was only not synchronised yet");
  const replaced = structuredClone(w.db.state.plan), planned = replaced.scientific.development.weeks.find((x) => x.monday === pekiAddDays(START, 14)).minutes;
  await w.create(); const next = w.db.state;
  assert.deepEqual(next.history.at(-1), replaced); assert.equal(next.history.length, 2); assert.equal(check(w).required, false);
  assert.ok(next.plan.scientific.development.weeks[0].minutes <= planned, "no larger week after a missed one");
  const names = new Set(workoutsOf(replaced).map((u) => u.id)); assert.ok(workoutsOf(next.plan).every((u) => !names.has(u.id)), "a session never takes the name of an archived one");
});

test("reassessment: a break during the plan cannot be calculated away without MED-S4-2; a health stop comes first", async () => {
  const w = world(); await w.create(); w.runWeek(START); w.db.at = at(pekiAddDays(START, 23), "06:00");
  const r = check(w); assert.equal(r.required, true); assert.equal(reassessmentNeedsReturn(r), true); assert.ok(r.break.days >= 14);
  assert.deepEqual((await w.preview()).body.reasons, ["RETURN_NOT_APPROVED"]);
  // Two short runs later the old weeks are still locked.
  w.db.activities.push(run(pekiAddDays(START, 22), 20), run(pekiAddDays(START, 23), 20)); w.db.at = at(pekiAddDays(START, 24), "06:00"); assert.equal(check(w).required, true);
  const s = world(); await s.create(); const stopped = await s.preview("create", { profile, personal: true, readiness: { warningSigns: true } });
  assert.ok(stopped.body.status === "blocked" || stopped.body.error === "medical_stop", JSON.stringify(stopped.body)); assert.equal(s.db.state.history.length, 1);
  assert.equal((await s.preview()).body.status, "blocked", "the saved stop also applies without a check-in");
});

test("way back: open sessions only, both plans complete, no run assigned twice", async () => {
  const w = world(), old = workoutsOf(w.db.state.plan).filter((u) => u.date < START); Object.assign(old[0], { status: "completed", linkedActivityId: "r-" + old[0].date, feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: w.db.at } }); old[1].status = "missed";
  const archived = structuredClone(w.db.state.plan); assert.equal(previousPlan(w.db.state), null); await w.create();
  const first = workoutsOf(w.db.state.plan)[0]; w.db.activities.push(run(first.date, 40)); w.db.links.push({ activity_id: "r-" + first.date, workout_id: first.id }); Object.assign(first, { status: "completed", linkedActivityId: "r-" + first.date, feedback: { rpe: 3, recovery: "normal", pain: "none", savedAt: w.db.at } });
  w.db.at = at(pekiAddDays(START, 10), "06:00"); const state = structuredClone(w.db.state), id = "00000000-0000-4000-8000-00000000beef", back = returnToPreviousPlan(state, w.db.activities, w.db.at, id);
  assert.deepEqual(w.db.state, state, "the preview changes nothing"); assert.ok(back.ok); const { plan, history: archive } = back.next, today = pekiAddDays(START, 10);
  assert.deepEqual(archive, [archived, state.plan]); assert.equal(plan.planId, id); assert.equal(plan.scientific, undefined); assert.deepEqual(plan.adjustments, []);
  const units = workoutsOf(plan); assert.ok(units.length > 5 && units.every((u) => u.date >= today && u.status === "planned" && !u.linkedActivityId && !u.feedback));
  for (const u of units) { const { week: _a, ...now } = u, { week: _b, ...then } = workoutsOf(archived).find((x) => x.id === u.id); assert.deepEqual(now, then, "the session itself is unchanged"); }
  assert.deepEqual(plan.weeks.map((x) => x.number), plan.weeks.map((_, i) => i + 1)); assert.equal(back.units, units.filter((u) => u.kind !== "race").length);
  // Client and database rules of the normal save path accept exactly this and nothing under an open health entry.
  assert.equal(checkStatusTransitions(state, back.next, w.db.at), null); w.db.guardLegacyHealth(state, back.next); w.db.recordHealth(["pain"]); assert.throws(() => w.db.guardLegacyHealth(state, back.next), /medical_stop/);
  const forged = structuredClone(back.next); workoutsOf(forged.plan)[0].durationMinutes = 999; w.db.health = []; assert.throws(() => w.db.userWrite(forged), /return_mismatch/);
  w.db.userWrite(back.next); assert.deepEqual(w.db.state.history, archive);
  // Today's session does not come back once something was run today.
  const day = units[0].date, ran = returnToPreviousPlan(state, [...w.db.activities, run(day, 30)], at(day), id); assert.ok(ran.ok && ran.from === pekiAddDays(day, 1) && !workoutsOf(ran.next.plan).some((u) => u.date === day));
  assert.deepEqual(returnToPreviousPlan(state, [], at("2027-05-03"), id), { ok: false, reason: "event_passed" }); assert.deepEqual(returnToPreviousPlan(legacyState(), [], w.db.at, id), { ok: false, reason: "no_previous_plan" });
});

test("a run linked in an archived plan is never offered or linked again", () => {
  const plan = legacyState().plan, u = workoutsOf(plan).find((x) => x.kind !== "race"), r = run(u.date, u.durationMinutes ?? 40), archived = { ...plan, weeks: [{ ...plan.weeks[0], workouts: [{ ...u, id: "old", status: "completed", linkedActivityId: r.id }] }] };
  assert.equal(suggestWorkoutMatches(plan, [r], u.date).suggestions.length, 1); assert.equal(canLinkRun(plan, [r], r.id, u.id, u.date), true);
  assert.equal(suggestWorkoutMatches(plan, [r], u.date, [archived]).suggestions.length, 0); assert.equal(canLinkRun(plan, [r], r.id, u.id, u.date, [archived]), false);
});

test("data check: facts next to the statements; an activity filed as Other is named, never counted or changed", () => {
  const other = { ...run(pekiAddDays(START, -2), 50), id: "o1", type: "Other" }, activities = [...history(4), other], before = structuredClone(activities);
  const d = dataCheck({ ...profile, currentWeeklyKm: 60 }, activities, START); assert.deepEqual(activities, before);
  assert.deepEqual([d.unclassified, d.runs28, d.profileWeeklyKm, d.paceKnown, d.lastRun], [1, 12, 60, false, pekiAddDays(START, -1)]); assert.ok(d.weeklyKm28 > 20 && d.weeklyKm28 < 30);
  assert.deepEqual([dataCheck(profile, [], START).lastRun, dataCheck(profile, [], START).runs28], [undefined, 0]);
});
