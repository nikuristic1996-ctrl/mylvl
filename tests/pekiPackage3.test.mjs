// Package 3 (docs/scientific-training/CP_SCIENTIFIC_PACKAGE3_DECISIONS.md): isolated, locked diagnostic prototype for
// cumulative progression. Synthetic data only. Nothing productive imports package3.ts; every entry point is locked
// without the synthetic test_only context and explicit SW-P3 approvals.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { PRODUCTION_CONTEXT, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import {
  P3_ALL_APPROVALS, PACKAGE3_DOCUMENTED_APPROVALS, PACKAGE3_DRAFT, beginnerStartDose, corridorOf, deloadDose, personalLongCap,
  progressionDecision, toleratedDeviation, weekCeiling,
} from "../shared/domain/peki/scientific/package3.ts";
import { GOLDEN_DIR, renderOutputs, runAll } from "../docs/scientific-training/repro-package3/package3-sim.mjs";

const CTX = { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P3_ALL_APPROVALS) };
const PACE = { min: 400, max: 480 };
const REF_I = { level: "I", weekly: 70, d30: 30, l30: 4 };
const DOSE_I = { easy: [20, 20], long: 30, quality: 0 };
const wk = (monday, o = {}) => ({ monday, protected: false, plannedMinutes: 70, doneMinutes: 70, units: 3, completed: 3, missed: 0, negative: false, longMinutes: 30, runs: 3, ...o });
const WEEKS = [wk("2027-01-25"), wk("2027-01-18")];
const base = (o = {}) => ({ goal: "hm", ref: REF_I, dose: DOSE_I, easyPace: PACE, weeks: WEEKS, sinceStep: WEEKS.map((w) => w.monday),
  nextWeekProtected: false, freeNonAdjacentDay: true, sessionsAvailable: 3, adoptionPending: false, ...o });

test("P3 lock: production context, missing approvals and a non-test context stay locked; nothing is documented as approved", () => {
  assert.equal(PACKAGE3_DRAFT.status, "draft");
  assert.equal(PACKAGE3_DOCUMENTED_APPROVALS.size, 0);
  assert.equal(progressionDecision(base(), { scientific: PRODUCTION_CONTEXT, approvals: new Set(P3_ALL_APPROVALS) }).status, "locked");
  assert.equal(progressionDecision(base(), { scientific: TEST_ONLY_CONTEXT }).status, "locked");
  const partial = progressionDecision(base(), { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P3_ALL_APPROVALS.filter((a) => a !== "SW-P3-10")) });
  assert.equal(partial.status, "locked");
  assert.ok(partial.missing.includes("SW-P3-10"));
  assert.equal(beginnerStartDose({ ref: REF_I, current: DOSE_I, sessionsAvailable: 3 }, { scientific: PRODUCTION_CONTEXT }).status, "locked");
});

test("P3 isolation: no server, Edge Function, client or productive shared module imports package3.ts", () => {
  const roots = ["src", "supabase/functions", "shared"];
  const hits = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) { if (name !== "node_modules") walk(p); continue; }
      if (!/\.(ts|tsx|mjs|js)$/.test(name) || p.endsWith("package3.ts")) continue;
      if (/package3(\.ts)?["']/.test(readFileSync(p, "utf8"))) hits.push(p);
    }
  };
  for (const r of roots) walk(r);
  assert.deepEqual(hits, []);
});

test("P3 practical rule set: absolute 5-min floor at low volumes, the relative limits above it", () => {
  assert.equal(weekCeiling(70), 75);
  assert.equal(weekCeiling(200), 210);
  assert.equal(weekCeiling(70, "strict"), 73.5);
  assert.equal(personalLongCap(30), 35);
  assert.equal(personalLongCap(80), 88);
  assert.equal(personalLongCap(30, "strict"), 33);
  const c = corridorOf("hm", REF_I, PACE);
  assert.equal(c.ceiling, 75);
  assert.equal(c.longCap, 35);
  // absolute caps stay: level-I half marathon 60 min / absolute km cap at the fastest easy pace
  const abs = corridorOf("hm", { level: "I", weekly: 75, d30: 58, l30: 8 }, PACE);
  assert.ok(abs.longCap <= 60 && abs.longCapBy === "absolute", JSON.stringify(abs));
});

test("P3 decision: two regular weeks → one axis, +5 min; never above the corridor", () => {
  const d = progressionDecision(base({ dose: { easy: [20, 20], long: 30, quality: 0 } }), CTX);
  assert.equal(d.status, "decided");
  assert.equal(d.decision, "develop_long");
  assert.deepEqual(d.dose, { easy: [20, 20], long: 35, quality: 0 });
  assert.ok(d.checks.at(-1).weekAfter <= d.corridor.ceiling);
  assert.equal(d.evidenceWeeks.length, 2);
  const strict = progressionDecision(base({ rules: "strict" }), CTX);
  assert.ok(strict.dose.long < 35, "strict: min(5 min, 10 %) and the km cap at the fastest easy pace");
});

test("P3 tolerance: 85 % fulfilment with one missed unit counts as regular; strict needs everything", () => {
  const weeks = [wk("2027-01-25", { doneMinutes: 60, completed: 2, missed: 1 }), wk("2027-01-18", { doneMinutes: 62 })];
  assert.equal(progressionDecision(base({ weeks }), CTX).decision, "develop_long");
  assert.equal(progressionDecision(base({ weeks, rules: "strict" }), CTX).decision, "maintain");
  const low = [wk("2027-01-25", { doneMinutes: 50 }), wk("2027-01-18")];
  assert.equal(progressionDecision(base({ weeks: low }), CTX).decision, "maintain");
});

test("P3 protection unchanged: B-2 signal, negative feedback, protected week, adoption pending", () => {
  assert.equal(progressionDecision(base({ loadSignal: "RECOVERY_REDUCE" }), CTX).decision, "reduce");
  const neg = [wk("2027-01-25", { negative: true }), wk("2027-01-18", { negative: true })];
  assert.equal(progressionDecision(base({ weeks: neg }), CTX).decision, "reduce");
  assert.equal(progressionDecision(base({ nextWeekProtected: true }), CTX).decision, "maintain");
  assert.equal(progressionDecision(base({ ref: { ...REF_I, level: "R" } }), CTX).decision, "block");
  const pending = progressionDecision(base({ dose: { easy: [20, 20], long: 35, quality: 0 }, adoptionPending: true }), CTX);
  assert.notEqual(pending.decision, "develop_long");
});

test("P3 normal deviation: +10 % over the plan is normal, more is not; deload dose is a real reduction", () => {
  assert.equal(toleratedDeviation({ runKm: 5.2, runMinutes: 38, plannedMinutes: 35, l30Km: 4.3, easyPaceMin: 400 }), true);
  assert.equal(toleratedDeviation({ runKm: 6.5, runMinutes: 48, plannedMinutes: 35, l30Km: 4.3, easyPaceMin: 400 }), false);
  const d = deloadDose({ easy: [25, 20], long: 35, quality: 0 }, "I");
  assert.ok(d.easy.reduce((s, m) => s + m, 0) + (d.long ?? 0) <= 80 * 0.8);
});

test("P3 sim: reproduces the golden files; 0 violations, 0 evidence reuse, 0 unplanned units; beginners reach E without extra sessions", () => {
  const results = runAll();
  const { json, text } = renderOutputs(results);
  assert.deepEqual(JSON.parse(json), JSON.parse(readFileSync(GOLDEN_DIR + "package3-sim-results.json", "utf8")), "package3-sim-results.json is stale: rerun package3-sim.mjs");
  assert.equal(text, readFileSync(GOLDEN_DIR + "package3-sim-output.txt", "utf8"), "package3-sim-output.txt is stale");
  for (const r of results) {
    assert.deepEqual(r.violations, [], r.key + "/" + r.variant);
    assert.deepEqual(r.evidenceReuse, [], r.key + "/" + r.variant);
    assert.equal(r.extraUnits, 0, r.key + "/" + r.variant);
  }
  const p3 = (k) => results.find((r) => r.key === k && r.variant === "P3");
  for (const k of ["B-24", "B-36", "B-52", "B-52-variance", "B-52-partial"]) assert.equal(p3(k).end.level, "E", k);
  for (const k of ["B-24", "B-52"]) assert.equal(results.find((r) => r.key === k && r.variant === "2B").end.level, "I", k);
  // repeated poor tolerance: no development
  assert.equal(p3("B-52-poor").end.level, "I");
  assert.ok(p3("B-52-poor").end.weeklyMinutes <= 70);
});
