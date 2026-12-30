/**
 * Stage 1 of the progression model (docs/scientific-training/CP_SCIENTIFIC_PROGRESSION_STAGE1.md): D1–D4, phantom steps and
 * the return after breaks and weak weeks. Complete preparations over the real server path; synthetic data only.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { BEH, simulate } from "../docs/scientific-training/repro-progression/progression-sim.mjs";
import { fitStoredState } from "../shared/domain/peki/scientific/package3Core.ts";
import { reductionAnsweredUntil, stepReachesPlan } from "../shared/domain/peki/scientific/evidence.ts";
import { reductionPlan, returnLoadAllows } from "../shared/domain/peki/scientific/protection.ts";
import { ACTS, at, makePlan, readinessAt, state } from "./support/b2Scenarios.mjs";
import { b2Context } from "../shared/domain/peki/scientific/protection.ts";
import { adaptScientificPlan } from "../shared/domain/peki/scientific/adapt.ts";
import { validateScientificRevision, workoutsOf } from "../shared/domain/peki/scientific/revision.ts";
import { TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { pekiAddDays, pekiMondayOf } from "../shared/domain/peki/pekiRunEligibility.ts";

const jumps = (r) => r.weeks.filter((w, i) => i >= 4 && !w.mark && w.plan > Math.max(75, 1.1 * Math.max(...r.weeks.slice(i - 4, i).map((x) => x.done))) + 1);
const qualityDays = (r) => r.weeks.flatMap((w) => w.u.split(", ").filter((u) => u.endsWith("Q")).map((u) => Date.parse((u.startsWith("12") ? "2026-" : "2027-") + u.slice(0, 5))));

test("D1/D3: marathon with race-pace blocks in the long run – no refused own proposal, 7 days between quality units, no 340-min week", async () => {
  const r = await simulate("M-Erfahren", "leistung");
  assert.deepEqual(r.violations, []);
  assert.ok(r.weeks.some((w) => w.u.includes("W21/X-2x10-in-long")), "the race-specific long run is planned");
  const days = qualityDays(r);
  for (let i = 1; i < days.length; i += 1) assert.ok((days[i] - days[i - 1]) / 864e5 >= 7, "quality spacing");
  assert.deepEqual(jumps(r).map((w) => w.m), []);
  assert.ok(Math.max(...r.weeks.map((w) => w.plan)) <= 300); // basis 345 min, ≤ 110 % of the weeks actually run
});

test("D2: a stored E/X dose fitted to a lower basis stays consistent (parts add up, second fit changes nothing)", () => {
  const dose = { level: "X", easy: [50, 25, 25, 25], long: 125, runs: 6, weeklyMinutes: 285 };
  const stored = { dose, rules: { week: "b5", long: "distance_protected" }, fineLong: true, step: { decision: "start", confirmedOn: "2027-01-04", effectiveFrom: "2027-01-11" } };
  for (const weekly of [270, 240, 200, 160, 120, 80]) {
    const ref = { weekly, d30: 125, l30: 23 };
    const fitted = fitStoredState(stored, "m", "X", ref, undefined), d = fitted.dose;
    const parts = d.easy.reduce((s, m) => s + m, 0) + (d.long ?? 0);
    assert.ok(d.weeklyMinutes <= weekly * 1.05 + 1e-6, `${weekly}: week ceiling`);
    assert.ok(parts <= d.weeklyMinutes + 1e-6, `${weekly}: parts ≤ week`);
    assert.equal(d.runs, d.easy.length + (d.long !== null ? 1 : 0) + (d.weeklyMinutes - parts > 1e-6 ? 1 : 0), `${weekly}: runs`);
    assert.ok(d.easy.every((m) => m >= 5), `${weekly}: valid easy units`);
    assert.deepEqual(fitStoredState(fitted, "m", "X", ref, undefined), fitted, `${weekly}: idempotent`);
  }
});

test("D4: weeks before a confirmed reduction are answered; growth steps answer nothing", () => {
  const entry = (id, change) => ({ id: "peki-revision:" + id, createdAt: at("2027-02-01"), reason: "x", change: JSON.stringify(change) });
  const plan = (...adjustments) => ({ adjustments });
  assert.equal(reductionAnsweredUntil(plan()), null);
  assert.equal(reductionAnsweredUntil(plan(entry("p3-step:a", { decision: "develop_volume", effectiveFrom: "2027-02-08" }))), null);
  assert.equal(reductionAnsweredUntil(plan(entry("p3-step:a", { decision: "change_frequency", effectiveFrom: "2027-02-08", doseBefore: { runs: 3 }, doseAfter: { runs: 4 } }))), null);
  assert.equal(reductionAnsweredUntil(plan(entry("p3-step:a", { decision: "change_frequency", effectiveFrom: "2027-02-08", doseBefore: { runs: 5 }, doseAfter: { runs: 4 } }),
    entry("p2-basis:b", { decision: "lower", effectiveFrom: "2027-02-15" }))), "2027-02-15");
  assert.equal(reductionAnsweredUntil({ adjustments: [{ id: "peki-revision:x", change: "{broken" }] }), null);
});

test("D4 and return after a break: one reduction, no intensity and no old long run in the first week back", async () => {
  const r = await simulate("HM-Erfahren", "pause");
  assert.deepEqual(r.violations, []);
  const fewer = r.steps.filter((s) => s.dec === "change_frequency" && s.to[2] < s.from[2]);
  assert.ok(fewer.length <= 1, "the same weeks reduce the frequency once");
  const back = r.weeks[BEH.pause.off.at(-1) + 1];
  assert.deepEqual(back.q, []);
  assert.ok(back.long > 0 && back.long <= 45, "restart long run " + back.long);
  assert.ok(back.n <= 3 && back.plan <= 90, "first week back " + back.plan);
});

test("return after weak weeks: the next week follows the load actually run", async () => {
  for (const key of ["HM-Freizeit", "5k-Freizeit"]) {
    const r = await simulate(key, "schlecht");
    assert.deepEqual(r.violations, [], key);
    assert.deepEqual(jumps(r).map((w) => w.m), [], key);
  }
});

test("phantom steps: every confirmed growth step raises its axis in the plan; a good course is not reduced", async () => {
  for (const key of ["M-Freizeit", "10k-Anfaenger"]) {
    const r = await simulate(key, "gut");
    assert.deepEqual(r.violations, [], key);
    const growth = r.steps.filter((s) => s.reaches !== undefined);
    assert.ok(growth.length > 0 && growth.every((s) => s.reaches), key);
    assert.ok(!r.steps.some((s) => /RECENT_LOAD_LIMIT|INTERRUPTION_REVIEW/.test(s.dec ?? "")), key + ": rule 2c stays silent");
  }
});

test("phantom check compares regular weeks only", () => {
  const plan = makePlan("hm"), from = pekiAddDays(pekiMondayOf(plan.scientific.today), 7);
  for (const axis of ["long", "volume", "frequency"]) assert.equal(stepReachesPlan(plan, plan, from, axis), false, axis);
  const longer = structuredClone(plan);
  for (const w of workoutsOf(longer)) if (w.kind === "long") w.scientific.durationSeconds += 300;
  assert.equal(stepReachesPlan(plan, longer, from, "long"), true);
  assert.equal(stepReachesPlan(plan, longer, from, "frequency"), false);
});

test("break rule: confirmed plan check only, passes the server validation, never raises a unit, blocks growth", () => {
  const plan = makePlan("hm");
  const today = pekiAddDays(pekiMondayOf(plan.scientific.today), 28); // no run since the plan started
  const s = state(plan), before = structuredClone(s), readiness = readinessAt(today);
  const ctx = b2Context(s, ACTS, at(today), readiness);
  assert.equal(ctx.returnLoad.afterBreak, true);
  const r = adaptScientificPlan({ state: s, activities: ACTS, now: at(today), context: TEST_ONLY_CONTEXT, requestId: "req-break", readiness });
  assert.equal(r.status, "proposals");
  assert.deepEqual(s, before, "nothing changes without a confirmation");
  assert.ok(r.proposals.filter((p) => p.requiresConfirmation).every((p) => p.reason === "INTERRUPTION_REVIEW" && (p.action === "reduce" || p.action === "drop")));
  assert.equal(validateScientificRevision(s, r.preview.next, today, [], ctx), null);
  const old = new Map(workoutsOf(plan).map((w) => [w.date, w.scientific?.durationSeconds ?? 0]));
  const week = workoutsOf(r.preview.next.plan).filter((w) => w.date > today && w.date <= pekiAddDays(today, 6));
  for (const w of week) { assert.ok(w.scientific.durationSeconds <= old.get(w.date)); assert.equal(w.scientific.qualityWorkSeconds, 0); }
  // Weeks after this one stay as they are.
  const later = (p) => workoutsOf(p).filter((w) => w.date > pekiAddDays(today, 6));
  assert.deepEqual(later(r.preview.next.plan), later(plan));
  const unit = workoutsOf(plan).find((w) => w.date > today && w.date <= ctx.weekEnd);
  assert.equal(returnLoadAllows(plan, ctx, unit, unit), false);
  // Nothing more to reduce after the confirmation.
  assert.equal(reductionPlan(r.preview.next, b2Context(r.preview.next, ACTS, at(today), readiness)).replace.size, 0);
});

test("medical stop wins over the return rule", () => {
  const plan = makePlan("hm"), today = pekiAddDays(pekiMondayOf(plan.scientific.today), 28);
  const r = adaptScientificPlan({ state: state(plan), activities: ACTS, now: at(today), context: TEST_ONLY_CONTEXT, requestId: "req-stop", readiness: readinessAt(today, "fresh", { warningSigns: true }) });
  assert.equal(r.status, "overlayOnly");
  assert.ok(!r.preview);
});
