// Coach Peki – load model, stage 3 (docs/scientific-training/CP_SCIENTIFIC_LOAD_MODEL_STAGE3_PROPOSAL.md): rules behind
// closed approvals, evaluated only in the synthetic test context. Synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { setStage3, simulate } from "../docs/scientific-training/repro-progression/progression-sim.mjs";
import { SCIENTIFIC_ENGINE_VERSION, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { handleScientificAction, SERVER_PILOT_CONTEXT, serverPackage2Context, serverPackage3Context, serverStage3Rules } from "../shared/domain/peki/scientific/server.ts";
import * as S3 from "../shared/domain/peki/scientific/stage3.ts";
import { returnHintDue } from "../shared/domain/peki/scientific/protection.ts";
import { pekiAddDays, pekiMondayOf } from "../shared/domain/peki/pekiRunEligibility.ts";
import { createScientificDb } from "./support/scientificDbFake.mjs";

const ALL = new Set(S3.S3_ALL_APPROVALS), OPEN = S3.stage3Rules({ scientific: TEST_ONLY_CONTEXT, approvals: ALL });
const START = "2027-01-04", at = (d) => `${d}T07:00:00.000Z`;
/** Three runs per week: `weeks` = planned [easy, easy, long]; `off` = not run; `bad`/`pain` = feedback; `run` = other minutes. */
function planOf(weeks, { note } = {}) {
  const activities = [], out = [];
  weeks.forEach((w, i) => {
    const monday = pekiAddDays(START, 7 * i), workouts = w.planned.map((m, j) => {
      const date = pekiAddDays(monday, [1, 3, 6][j]), id = `w${i}-${j}`, ran = w.off || w.missed === j ? null : (w.run ?? w.planned)[j];
      const u = { id, date, kind: j === 2 ? "long" : "easy", status: ran === null ? "missed" : "completed", scientific: { templateId: "W05", durationSeconds: m * 60, qualityWorkSeconds: 0, reasonCodes: [] } };
      if (ran !== null) { activities.push({ id: "a" + id, type: "running", date: at(date), duration: ran, distance: ran / 6, source: "screenshot", validationStatus: "user_confirmed" });
        Object.assign(u, { linkedActivityId: "a" + id, feedback: { rpe: w.bad ? 9 : 4, recovery: w.bad ? "very_tired" : "normal", pain: w.pain ? "mild" : "none" } }); }
      return u;
    });
    out.push({ number: i + 1, startsOn: monday, endsOn: pekiAddDays(monday, 6), phase: "base", workouts, scientific: { deload: Boolean(w.deload), reasonCodes: w.deload ? ["DELOAD_WEEK"] : [] } });
  });
  const noted = weeks.findIndex((w) => w.off) + 1;
  const adjustments = (note ?? []).map((healthyBreak, i) => ({ id: "peki-revision:n" + i, createdAt: at(pekiAddDays(START, 7 * noted + i)), reason: "x", change: JSON.stringify({ healthyBreak }) }));
  const plan = { planId: "p", profile: { eventDate: "2027-12-05", distanceKm: 21.0975, trainingDays: [2, 4, 0] }, weeks: out, adjustments,
    scientific: { today: START, phases: [], basis: { level: "X", weeklyMinutes: 240, d30Minutes: 120, l30Km: 20, source: "observed" } } };
  return { plan, activities, today: pekiAddDays(START, 7 * weeks.length) };
}
const full = { planned: [60, 60, 120] }, off = { planned: [60, 60, 120], off: true }, back = (planned, o = {}) => ({ planned, ...o });
const rebuild = (weeks, o = { note: [true] }, rules = OPEN) => { const p = planOf(weeks, o); return S3.rebuildOf(p.plan, p.activities, p.today, rules); };

test("stage 3 is closed: no documented approval, no rule outside a synthetic test context, no opening in productive code", () => {
  assert.equal(S3.STAGE3_DOCUMENTED_APPROVALS.size, 0);
  assert.equal(S3.STAGE3_DRAFT.status, "draft");
  assert.equal(S3.stage3Rules(undefined), undefined);
  assert.equal(S3.stage3Rules({ scientific: TEST_ONLY_CONTEXT }), undefined, "no approval documented");
  assert.equal(S3.stage3Rules({ scientific: SERVER_PILOT_CONTEXT, approvals: ALL }), undefined, "the pilot cannot evaluate a draft");
  assert.equal(serverStage3Rules({}), undefined);
  assert.equal(serverPackage2Context({}, true).stage3, undefined);
  assert.equal(serverPackage3Context({}).stage3, undefined);
  // Every rule needs its own approvals; a rule with two subjects needs both.
  const only = (...ids) => S3.stage3Rules({ scientific: TEST_ONLY_CONTEXT, approvals: new Set(ids) });
  assert.deepEqual(only("SW-S3-1"), { small: true, rebuild: false, steps: false, stable: false });
  assert.equal(only("SW-S3-2"), undefined);
  assert.equal(only("MED-S3-1"), undefined);
  assert.equal(only("SW-S3-2", "MED-S3-2").rebuild, true);
  for (const dir of ["supabase/functions/peki-scientific", "supabase/functions/peki-adaptive", "src/features/peki"])
    for (const f of readdirSync(dir).filter((x) => /\.(ts|tsx)$/.test(x))) assert.ok(!/stage3Context|S3_ALL_APPROVALS|stage3Rules/.test(readFileSync(`${dir}/${f}`, "utf8")), `${dir}/${f}`);
});

test("reason of the break: only a healthy reason without complaints counts; unknown never does; a later correction takes it back", () => {
  assert.equal(S3.breakReasonHealthy("everyday"), true);
  for (const reason of ["illness", "injury", "other", "unspecified", undefined]) assert.equal(S3.breakReasonHealthy(reason), false, String(reason));
  for (const r of [{ complaints: "mild" }, { illness: "mild" }, { warningSigns: true }, { medicalStop: true }, { guard: { hold: "illness" } }, { guard: { returnPhase: true } }])
    assert.equal(S3.breakReasonHealthy("everyday", r), false, JSON.stringify(r));
  const noted = planOf([full, full, full, off, off, back([25, 20, 45])], { note: [true] }), fresh = planOf([full, full, full, off, off, back([25, 20, 45])]);
  assert.equal(S3.breakNote(fresh.plan, fresh.activities, fresh.today, "everyday"), true);
  for (const reason of ["illness", "injury", "other", "unspecified"]) assert.equal(S3.breakNote(fresh.plan, fresh.activities, fresh.today, reason), undefined, "nothing stored: " + reason);
  assert.equal(S3.breakNote(noted.plan, noted.activities, noted.today, "injury"), false);
  assert.equal(S3.breakNote(noted.plan, noted.activities, noted.today, "unspecified"), undefined, "no answer does not overwrite an answer");
  const regular = planOf([full, full, full, full]);
  assert.equal(S3.breakNote(regular.plan, regular.activities, regular.today, "everyday"), undefined, "no break, nothing to note");
});

test("rebuild: starts far below the earlier load, moves by successful units and is never more than two steps ahead", () => {
  const before = [full, full, full, full, off, off];
  const start = rebuild(before);
  assert.deepEqual([start.returned, start.weekly, start.long, start.quality], [false, 90, 45, false]);
  const one = rebuild([...before, back([25, 20, 45])]);
  assert.deepEqual([one.steps, one.weekly, one.long], [1, 108, 54]);
  assert.equal(Math.round(one.weekLimit), 108, "the current week stays one step above what was carried");
  // A missed unit only delays: the two successful ones count towards the next step.
  const missed = rebuild([...before, back([25, 20, 45], { missed: 0 })]);
  assert.deepEqual([missed.steps, missed.weekly], [0, 90]);
  assert.equal(rebuild([...before, back([25, 20, 45], { missed: 0 }), back([25, 20, 45])]).steps, 1);
  // Clearly shortened units are no evidence; a lighter week gives no step.
  assert.equal(rebuild([...before, back([25, 20, 45], { run: [12, 10, 20] })]).steps, 0);
  assert.equal(rebuild([...before, back([25, 20, 45]), back([20, 20, 30], { deload: true })]).steps, 1);
  // Every step of a full course stays at or below +20 % (small weeks +10 min) and ends at the earlier load, never above it.
  let weeks = before, last = 90;
  for (let i = 0; i < 12; i += 1) { const r = rebuild(weeks); if (r.finished) break; assert.ok(i === 0 || r.weekly <= Math.max(last * 1.2, last + 10) + 1e-6); assert.ok(r.weekly <= 240 && r.long <= 120); last = r.weekly; weeks = [...weeks, back([(r.weekly - r.long) / 2, (r.weekly - r.long) / 2, r.long])]; }
  assert.equal(rebuild(weeks).finished, true);
});

test("rebuild: a bad week goes one step back; pain, a second bad week, an unknown reason, a correction or more than 35 days end it", () => {
  const before = [full, full, full, full, off, off], w = back([25, 20, 45]), up = back([30, 30, 50]);
  const good = rebuild([...before, w, up]), bad = rebuild([...before, w, up, back([35, 35, 60], { bad: true })]);
  assert.equal(good.steps, 2);
  assert.equal(bad.steps, 1);
  assert.equal(rebuild([...before, w, back([30, 30, 50], { bad: true }), back([30, 30, 50], { bad: true })]), null);
  assert.equal(rebuild([...before, w, back([30, 30, 50], { pain: true })]), null);
  assert.equal(rebuild([...before, w], { note: [] }), null, "no reason named");
  assert.equal(rebuild([...before, w], { note: [true, false] }), null, "corrected to illness, injury or another reason");
  assert.equal(rebuild([...before, w], { note: [true] }, { ...OPEN, healthyBreak: false }), null, "corrected in this request");
  assert.equal(rebuild([full, full, full, full, off, off, off, off, off, w]), null, "more than 35 days");
  assert.equal(rebuild([...before, w], { note: [true] }, null), null, "closed");
});

test("small weeks: at most +10 min up to 75 min; a 5-min step needs the longer series the larger it is", () => {
  assert.equal(S3.smallWeekLimit(40, 1.1), 50);
  assert.equal(Math.round(S3.smallWeekLimit(70, 1.1)), 77);
  assert.equal(S3.smallWeekLimit(120, 1.1), 132);
  assert.deepEqual([S3.stableWeeksRequired(100, 105, 0, 2), S3.stableWeeksRequired(60, 65, 0, 2), S3.stableWeeksRequired(25, 30, 0, 2), S3.stableWeeksRequired(40, 45, 50, 2)], [2, 3, 4, 2]);
  const unit = { status: "completed", scientific: { durationSeconds: 1800 }, feedback: { rpe: 4, recovery: "normal", pain: "none" } };
  assert.equal(S3.smallStepAsPlanned(unit, 30, 25), true);
  assert.equal(S3.smallStepAsPlanned(unit, 36, 25), false, "longer than planned stays a signal");
  assert.equal(S3.smallStepAsPlanned(unit, 30, 20), false, "+10 min stays a signal");
  assert.equal(S3.smallStepAsPlanned({ ...unit, feedback: { ...unit.feedback, pain: "mild" } }, 30, 25), false);
  assert.equal(S3.smallStepAsPlanned({ ...unit, scientific: { durationSeconds: 3000 } }, 50, 45), false, "only short units");
});

test("server: the reason is accepted only for the plan check and the basis review and is never stored itself", async () => {
  const USER = "00000000-0000-4000-8000-0000000000c3", now = "2026-06-10T08:00:00.000Z";
  const db = createScientificDb({ userId: USER, now: () => now, state: null, activities: [] });
  db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true);
  const call = (body) => handleScientificAction({ clientEngine: SCIENTIFIC_ENGINE_VERSION, requestId: "req-s3-0001", action: "preview", ...body }, db.deps());
  for (const body of [{ kind: "revision", breakReason: "holiday" }, { kind: "revision", breakReason: 1 }, { kind: "progression", breakReason: "everyday" }, { kind: "undo", breakReason: "everyday" }]) {
    const r = await call(body);
    assert.deepEqual([r.status, r.body.error], [400, "invalid_request"], JSON.stringify(body));
  }
});

const regular = (r) => r.weeks.filter((w) => !w.mark && w.phase !== "race" && w.phase !== "taper");
const course = async (key, beh, open) => { setStage3(open); try { const r = await simulate(key, beh); assert.deepEqual([r.error, r.violations], [undefined, []], `${key} ${beh}`); return r; } finally { setStage3(false); } };

test("full course, healthy 3-week break: closed = stage 2, open = rebuild with steps of at most 20 %", async () => {
  const [closed, open] = [await course("X-20km-Longruns", "pause", false), await course("X-20km-Longruns", "pause", true)];
  const first = open.weeks.findLastIndex((w) => w.plan > 0 && w.done === 0) + 1, after = open.weeks.slice(first);
  const peak = (r) => Math.max(...regular(r).slice(-6).map((w) => w.plan));
  assert.ok(peak(open) > 1.5 * peak(closed), `${peak(open)} / ${peak(closed)}`);
  assert.ok(Math.max(...after.map((w) => w.long)) >= 95);
  after.forEach((w, i) => { const h = Math.max(...after.slice(Math.max(0, i - 4), i).map((x) => x.done)); if (i > 0) assert.ok(w.plan <= Math.max(1.2 * h, h + 10) + 1, `week ${first + i + 1}: ${h} → ${w.plan}`); });
  assert.equal(after[0].qm, 0, "no quality in the first week");
});

test("full course, 42 weeks for a marathon beginner: sustained small steps, no lost long run, no unfounded empty week", async () => {
  const [closed, open] = [await course("M-Anfaenger-42Wo", "gut", false), await course("M-Anfaenger-42Wo", "gut", true)];
  const top = (r) => Math.max(...regular(r).map((w) => w.plan));
  assert.ok(top(open) >= top(closed) + 10, `${top(open)} / ${top(closed)}`);
  assert.ok(regular(open).every((w) => w.plan > 0));
  assert.ok(regular(open).slice(-3).every((w) => w.long >= 40));
  regular(open).forEach((w, i, all) => { const h = Math.max(0, ...all.slice(Math.max(0, i - 4), i).map((x) => x.done)); if (i >= 4) assert.ok(w.plan <= Math.max(1.1 * h, h + 10) + 1, `${h} → ${w.plan}`); });
});

test("full course, illness: no accelerated return, but the beginner gets the long run back", async () => {
  const r = await course("M-Anfaenger-42Wo", "krank", true);
  assert.ok(!r.steps.some((s) => s.kind === "basis" && /REBUILD/.test(JSON.stringify(s))));
  assert.ok(regular(r).slice(-4).every((w) => w.long >= 40), JSON.stringify(regular(r).slice(-4).map((w) => w.long)));
});

test("return without a plan check: the hint stays due in the weeks after the first run back, not only during the break", () => {
  const p = planOf([full, full, full, full, off, off, off, back([25, 20, 45]), full]);
  for (const w of p.plan.weeks.at(-1).workouts) { w.status = "planned"; delete w.linkedActivityId; delete w.feedback; }
  p.activities = p.activities.filter((a) => a.date < at(p.plan.weeks.at(-1).startsOn));
  Object.assign(p.plan.scientific, { pace: {}, revision: 0, reviewHorizonEnd: "2027-06-01" });
  const now = at(p.plan.weeks.at(-1).startsOn);
  assert.equal(pekiMondayOf(now.slice(0, 10)), now.slice(0, 10));
  assert.equal(returnHintDue({ plan: p.plan, history: [] }, p.activities, now), true);
  // Once the week fits the careful return, the hint is gone.
  p.plan.weeks.at(-1).workouts.forEach((w, i) => { w.scientific.durationSeconds = [25, 25, 30][i] * 60; });
  assert.equal(returnHintDue({ plan: p.plan, history: [] }, p.activities, now), false);
});
