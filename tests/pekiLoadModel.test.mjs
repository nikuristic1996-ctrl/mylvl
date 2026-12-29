// Coach Peki – shared load model, stage 2 (docs/scientific-training/CP_SCIENTIFIC_LOAD_MODEL_STAGE2.md): one computed
// training load for the basis review, the progression, the plan check and the validation. Synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { simulate } from "../docs/scientific-training/repro-progression/progression-sim.mjs";
import { loadState, loadStateChanged } from "../shared/domain/peki/scientific/loadState.ts";
import { TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { axisOrderOf, P3_ALL_APPROVALS, progressionDecision } from "../shared/domain/peki/scientific/package3.ts";
import { longStepTarget } from "../shared/domain/peki/scientific/package3Core.ts";
import { longVariants, longVariantsFine, TEMPLATES, totalSeconds, variantsOf } from "../shared/domain/peki/scientific/library.ts";
import { SCIENTIFIC_TEMPLATES_VERSION_P2 } from "../shared/domain/peki/scientific/config.ts";
import { returnHintDue } from "../shared/domain/peki/scientific/protection.ts";
import { pekiAddDays } from "../shared/domain/peki/pekiRunEligibility.ts";

const START = "2027-01-04", at = (d) => `${d}T07:00:00.000Z`;
/** Plan with three runs per week (easy, easy, long); `weeks`: planned [easy, easy, long], run minutes and marks. */
function planOf(weeks, { basis = {}, current, adjustments = [] } = {}) {
  const activities = [], out = [];
  weeks.forEach((w, i) => {
    const monday = pekiAddDays(START, 7 * i), workouts = w.planned.map((m, j) => {
      const date = pekiAddDays(monday, [1, 3, 6][j]), id = `w${i}-${j}`, run = (w.run ?? w.planned)[j];
      const unit = { id, date, kind: j === 2 ? "long" : "easy", status: run === null ? "missed" : "completed", scientific: { templateId: j === 2 ? "W08" : "W05", durationSeconds: m * 60, qualityWorkSeconds: 0, reasonCodes: w.deload ? ["DELOAD_WEEK"] : [] } };
      if (run !== null) {
        activities.push({ id: "a" + id, type: "running", date: at(date), duration: run, distance: run / 6 });
        Object.assign(unit, { linkedActivityId: "a" + id, feedback: { rpe: w.bad ? 9 : 4, recovery: w.bad ? "very_tired" : "normal", pain: "none" } });
      }
      return unit;
    });
    out.push({ number: i + 1, startsOn: monday, endsOn: pekiAddDays(monday, 6), phase: "base", workouts, scientific: { deload: Boolean(w.deload), reasonCodes: w.deload ? ["DELOAD_WEEK"] : [] } });
  });
  const b = { level: "E", weeklyMinutes: 150, d30Minutes: 60, l30Km: 10, source: "observed", ...basis };
  const plan = { planId: "p", profile: { eventDate: "2027-12-05", distanceKm: 21.0975, trainingDays: [2, 4, 0] }, weeks: out, adjustments,
    scientific: { today: START, phases: [], basis: current ? { ...b, weeklyMinutes: current.weeklyMinutes ?? b.weeklyMinutes, d30Minutes: current.d30Minutes ?? b.d30Minutes } : b,
      ...(current ? { package2: { mode: "race_plan", longTerm: { level: b.level, weeklyMinutes: b.weeklyMinutes, d30Minutes: b.d30Minutes, l30Km: b.l30Km, source: b.source }, current } } : {}) } };
  return { plan, activities, today: pekiAddDays(START, 7 * weeks.length) };
}
const state = (weeks, o) => { const p = planOf(weeks, o); return loadState(p.plan, p.activities, p.today); };
const W = (planned, o = {}) => ({ planned, ...o });

test("R1: an increase belongs to the load once it was run and tolerated twice – not after one week", () => {
  assert.equal(state([W([45, 45, 60]), W([45, 50, 65])]).basis.weeklyMinutes, 150);
  const twice = state([W([45, 45, 60]), W([45, 50, 65]), W([45, 50, 65])]);
  assert.deepEqual([twice.basis.weeklyMinutes, twice.basis.d30Minutes], [160, 65]);
  // A tolerated deload week in between is neither evidence nor an interruption.
  const deload = state([W([45, 50, 65]), W([30, 30, 45], { deload: true }), W([45, 50, 65])]);
  assert.deepEqual([deload.basis.weeklyMinutes, deload.weeks.length], [160, 2]);
});

test("R2: missed, shortened and badly felt weeks never lower the load and never raise it", () => {
  for (const weeks of [[W([45, 50, 65], { run: [45, null, 65] }), W([45, 50, 65], { run: [45, 50, null] })], [W([45, 50, 65], { bad: true }), W([45, 50, 65], { bad: true })], [W([30, 30, 45], { deload: true })]]) {
    const p = planOf(weeks), s = loadState(p.plan, p.activities, p.today);
    assert.equal(loadStateChanged(p.plan, s), false, JSON.stringify(s.basis));
  }
});

test("take-over is limited to +10 % per confirmed change; normal deviations up to +10 % count as planned", () => {
  assert.equal(state([W([45, 45, 60], { run: [70, 70, 90] }), W([45, 45, 60], { run: [70, 70, 90] })]).basis.weeklyMinutes, 165);
  assert.equal(state([W([45, 45, 60], { run: [48, 48, 64] }), W([45, 45, 60], { run: [48, 48, 64] })]).basis.weeklyMinutes, 150);
});

test("R6: after a reduction the evidenced load rises first; the earlier load stays as orientation, never as a dose", () => {
  const back = state([W([35, 35, 50]), W([35, 35, 50])], { current: { weeklyMinutes: 110, d30Minutes: 45 } });
  assert.deepEqual([back.weeklyMinutes, back.d30Minutes, back.basis.weeklyMinutes, back.earlier], [120, 49.5, 150, { weeklyMinutes: 150, d30Minutes: 60 }]);
  const reached = state([W([45, 45, 60]), W([45, 45, 60])], { current: { weeklyMinutes: 140, d30Minutes: 58 } });
  assert.deepEqual([reached.basis.currentWeeklyMinutes, reached.weeklyMinutes, reached.earlier], [undefined, 150, undefined]);
  // Weeks before the confirmed reduction are answered: they are no evidence for a new increase.
  const entry = { id: "peki-revision:p2-basis:x", createdAt: at(START), reason: "", change: JSON.stringify({ decision: "lower", effectiveFrom: pekiAddDays(START, 14) }) };
  assert.equal(state([W([45, 45, 60]), W([45, 45, 60])], { current: { weeklyMinutes: 110 }, adjustments: [entry] }).weeklyMinutes, 110);
});

test("E3/E8: long-run steps prefer round 5-minute values and use the exact remainder below a limit", () => {
  assert.deepEqual([[75, 90], [80, 88], [82, 90.2], [35, 38.5], [42, 46.2], [44, 44.5], [60, 58]].map(([c, l]) => longStepTarget(c, l)), [80, 85, 85, 38, 45, null, null]);
  for (const [level, from, to] of [["I", 30, 45], ["E", 30, 149], ["X", 45, 179]]) {
    const minutes = new Set(longVariantsFine(level).map((v) => v.seconds / 60));
    const first = Math.min(...minutes);
    for (let m = Math.max(from, first); m <= Math.min(to, Math.max(...minutes)); m += 1) assert.ok(minutes.has(m), `${level} ${m} min`);
    for (const v of longVariantsFine(level)) assert.equal(totalSeconds(variantsOf(v.id, v.version).find((x) => x.key === v.key).segments), v.seconds);
    assert.ok(longVariants(level).every((v) => v.seconds % 300 === 0), "the regular library keeps its 5-minute units");
  }
  for (const t of TEMPLATES) if (["W07", "W08", "W09", "W10"].includes(t.id)) assert.ok(variantsOf(t.id, SCIENTIFIC_TEMPLATES_VERSION_P2).length > t.variants.length);
});

test("E4: the axis follows the race distance and the actual need, without rotation", () => {
  const dose = (easy, long) => ({ easy, long, quality: 0 });
  assert.equal(axisOrderOf("hm", "E", dose([40, 40], 70))[0], "long");
  assert.equal(axisOrderOf("m", "X", dose([50, 50], 100))[0], "long");
  assert.equal(axisOrderOf("5k", "E", dose([40, 40], 50))[0], "volume");
  assert.equal(axisOrderOf("10k", "X", dose([40, 40], 50))[0], "volume");
  assert.equal(axisOrderOf("hm", "I", dose([20], 30))[0], "frequency");
  assert.equal(axisOrderOf("m", "E", dose([30, 30], 125))[0], "volume", "long run sufficient, weekly minutes not");
});

test("a break after a long run slightly above the stored value: the protective review is not refused", async () => {
  const r = await simulate("M-Anfaenger-42Wo", "krank");
  assert.deepEqual(r.violations, []);
  assert.ok(r.steps.some((s) => s.kind === "basis" && s.dec === "interruption"));
  const back = r.weeks.findIndex((w, i) => i > 7 && w.done > 0);
  assert.equal(r.weeks[back].qm, 0);
  assert.ok(r.weeks[back + 1].plan <= 75);
});

test("transition into the taper: the last week before it keeps its easy runs", async () => {
  const r = await simulate("10k-Freizeit", "gut"), i = r.weeks.findIndex((w) => w.mark === "T"), before = r.weeks[i - 1], w = r.weeks[i];
  assert.ok(w.n >= 2 && w.plan >= 0.5 * before.plan && w.plan < before.plan, `${before.plan} → ${w.plan}`);
});

test("R2: a missing check-in blocks growth but never takes a tolerated step back; complaints still do", () => {
  const dose = { level: "E", easy: [55], long: 60, weeklyMinutes: 140, runs: 3 }, previous = { ...dose, easy: [50], weeklyMinutes: 135 };
  const input = (loadSignal) => ({ goal: "10k", ref: { level: "E", weekly: 135, d30: 60, l30: 9 }, dose, previousDose: previous, weeks: [], loadSignal, trainingDays: 3 });
  const ctx = { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P3_ALL_APPROVALS) };
  const missing = progressionDecision(input("SAFETY_unknown"), ctx);
  assert.equal(missing.decision, "maintain");
  assert.deepEqual(missing.reasons, ["CHECK_IN_MISSING"]);
  assert.equal(progressionDecision(input("SAFETY_reduced"), ctx).decision, "reduce");
});

test("O5: a small week after weak weeks keeps a 20-minute run instead of being empty", async () => {
  const r = await simulate("X-Klein-40", "schlecht");
  assert.deepEqual(r.violations, []);
  assert.deepEqual(r.weeks.filter((w) => w.plan === 0 && !["taper", "race"].includes(w.phase)).map((w) => w.m), []);
  assert.ok(r.weeks.every((w) => w.plan <= 40));
});

test("E7/O4: without opening the plan check the hint is shown in the return weeks and nothing is changed by it", async () => {
  const r = await simulate("X-20km-Longruns", "pauseOhneCheck");
  assert.deepEqual(r.violations, []);
  assert.ok(r.steps.filter((s) => s.kind === "hint").length >= 1);
  assert.ok(!r.steps.some((s) => s.kind === "check"));
});

const jumps = (r) => r.weeks.filter((w, i) => i >= 4 && !w.mark && w.plan > Math.max(75, 1.1 * Math.max(...r.weeks.slice(i - 4, i).map((x) => x.done))) + 1);
test("complete preparations: the load does not erode, steps reach the plan, no jump, no refused proposal", async () => {
  for (const [key, beh] of [["HM-Freizeit", "gut"], ["10k-Erfahren", "verpasst"], ["M-Anfaenger", "gut"], ["M-Freizeit", "schwankung"]]) {
    const r = await simulate(key, beh), name = `${key} ${beh}`;
    assert.equal(r.error, undefined, name);
    assert.deepEqual(r.violations, [], name);
    assert.ok(r.basis1.w >= r.basis0.w && r.basis1.d >= r.basis0.d, `${name}: ${JSON.stringify([r.basis0, r.basis1])}`);
    const steps = r.steps.filter((s) => s.reaches !== undefined);
    assert.ok(steps.length >= 1 && steps.every((s) => s.reaches), `${name}: steps reach the plan`);
    assert.deepEqual(jumps(r).map((w) => w.m), [], name);
    assert.deepEqual(r.weeks.filter((w) => w.plan === 0).map((w) => w.m), [], `${name}: no unexplained empty week`);
    assert.ok(!r.steps.some((s) => /progress_long/.test(s.dec ?? "")), `${name}: no one-off long-run step beside the progression`);
  }
});

test("repeated weak weeks lower the load once, a fully run easy week afterwards is not cut further", async () => {
  const r = await simulate("HM-Erfahren", "schlecht");
  assert.deepEqual(r.violations, []);
  assert.deepEqual(jumps(r), []);
  assert.equal(r.steps.filter((s) => s.kind === "basis" && s.dec === "lower").length, 1);
  assert.ok(r.basis1.w >= 150, JSON.stringify(r.basis1));
});

test("E7/O4: the return hint is due after two weeks without a run, without a plan check, and only for scientific plans", () => {
  const p = planOf([W([45, 45, 60]), W([45, 45, 60]), W([45, 45, 60]), W([45, 45, 60])]);
  for (const w of p.plan.weeks.slice(1).flatMap((x) => x.workouts)) { w.status = "missed"; delete w.linkedActivityId; delete w.feedback; }
  p.activities = p.activities.slice(0, 3);
  for (const w of p.plan.weeks[3].workouts) w.status = "planned";
  Object.assign(p.plan.scientific, { pace: {}, revision: 0, reviewHorizonEnd: "2027-02-10" });
  const now = at(pekiAddDays(START, 21)), st = { plan: p.plan, history: [] };
  const before = JSON.stringify(st);
  assert.equal(returnHintDue(st, p.activities, now), true);
  assert.equal(JSON.stringify(st), before, "a hint changes nothing");
  assert.equal(returnHintDue(st, [...p.activities, { id: "x", type: "running", date: at(pekiAddDays(START, 16)), duration: 40, distance: 6, source: "screenshot", validationStatus: "user_confirmed" }], now), false);
  assert.equal(returnHintDue({ plan: { ...p.plan, scientific: undefined } }, p.activities, now), false);
});

test("stage 3 stays an isolated simulation: no trace in productive code, the overlay still fits the engine", () => {
  const files = readdirSync("shared/domain/peki/scientific").map((f) => join("shared/domain/peki/scientific", f));
  for (const f of files) assert.ok(!/__S3_BREAK|stage3\.ts|S3_RETURN/.test(readFileSync(f, "utf8")), f);
  const target = mkdtempSync(join(tmpdir(), "peki-stage3-"));
  try {
    execFileSync(process.execPath, ["docs/scientific-training/repro-stage3/stage3-overlay.mjs", target]);
    assert.ok(existsSync(join(target, "shared/domain/peki/scientific/stage3.ts")));
  } finally { rmSync(target, { recursive: true, force: true }); }
});
