// Package 2 (docs/scientific-training/CP_SCIENTIFIC_PACKAGE2_DECISIONS.md): beginner path, four-week basis review,
// build-up decision. Synthetic data only. Package 2 is locked in production; tests open it with a synthetic test_only
// context, synthetic foundation approvals and synthetic SW-P2 approvals.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { PRODUCTION_CONTEXT, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan } from "../shared/domain/peki/scientific/planner.ts";
import { validateScientificDocument } from "../shared/domain/peki/scientific/planDocument.ts";
import { REVISION_PREFIX } from "../shared/domain/peki/scientific/revision.ts";
import {
  PACKAGE2_DRAFT, PACKAGE2_DOCUMENTED_APPROVALS, buildUpDecision, decideBasisPreview, lastingActivities, package2Consistency, previewBasisChange,
  proposeBeginnerStep, regularMinutesOfStep, reviewBasis, storedBasis,
} from "../shared/domain/peki/scientific/package2.ts";
import { FOUNDATIONS, GOLDEN_DIR, PROFILES, START, VARIANTS, renderOutputs, runAll, simulate } from "../docs/scientific-training/repro-package2/package2-sim.mjs";
import { pekiAddDays, pekiMondayOf } from "../shared/domain/peki/pekiRunEligibility.ts";

const ALL = new Set(["SW-P2-01", "SW-P2-02", "SW-P2-03", "SW-P2-04", "SW-P2-05", "SW-P2-07", "SW-P2-10"]);
const CTX = { scientific: TEST_ONLY_CONTEXT, foundations: FOUNDATIONS, approvals: ALL };
const at = (d, t = "18:00") => `${d}T${t}:00.000Z`;
const MON = pekiMondayOf(START);
const act = (id, day, min, pace, km = true) => ({ id, type: "running", date: at(day, "05:00"), duration: min, ...(km ? { distance: Math.round(min * 60 / pace * 100) / 100 } : {}), source: "screenshot", validationStatus: "user_confirmed" });
const profileOf = (goal, eventDate, td, exp = "experienced") => ({ eventName: "t", eventDate, distanceKm: { "5k": 5, "10k": 10, hm: 21.0975, m: 42.195 }[goal], currentWeeklyKm: 0, recentLongestKm: 0,
  experience: exp, trainingDays: td, footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [], readiness: { reportedAt: at(START, "06:00"), recovery: "fresh", complaints: "none" } });
const planFor = (profile, acts) => {
  const r = generateScientificPlan({ profile, activities: acts, now: at(START), context: TEST_ONLY_CONTEXT, planId: "11111111-2222-4333-8444-555555555555" });
  assert.equal(r.status, "planCandidate");
  return { schemaVersion: 1, plan: r.plan, history: [] };
};
const beginnerWeek = (over = {}) => ({ easyMinutes: [25], longMinutes: 30, protected: false, freeNonAdjacentDay: true, ...over });
const B = (over = {}) => ({ level: "I", weeklyMinutes: 70, d30Minutes: 30, l30Km: 4, source: "observed", ...over });

// One full run of all profiles and variants, shared by the tests below (≈ 13 s).
const ALL_RESULTS = runAll();
const RUNS = Object.fromEntries(ALL_RESULTS.map((r) => [`${r.key}/${r.variant}`, r]));

// ---------- locks ----------
test("P2 locks: production and pilot contexts are always locked; drafts are not activatable", () => {
  assert.equal(PACKAGE2_DRAFT.status, "draft");
  assert.equal(PACKAGE2_DOCUMENTED_APPROVALS.size, 0);
  const input = { goal: "5k", basis: B(), week: beginnerWeek(), toleratedLoadWeeks: 2 };
  const prod = proposeBeginnerStep(input, { scientific: PRODUCTION_CONTEXT, foundations: FOUNDATIONS, approvals: ALL });
  assert.equal(prod.status, "locked");
  assert.ok(prod.missing.includes("SCIENTIFIC_POLICY") && prod.missing.includes("DRAFT_NOT_ACTIVATABLE"));
  const pilot = proposeBeginnerStep(input, { scientific: { mode: "server_pilot", reason: "x" }, foundations: FOUNDATIONS, approvals: ALL });
  assert.equal(pilot.status, "locked");
  assert.ok(pilot.missing.includes("DRAFT_NOT_ACTIVATABLE"));
  // Default context: no foundation, no SW-P2 approval documented.
  const none = proposeBeginnerStep(input, { scientific: TEST_ONLY_CONTEXT });
  assert.deepEqual(none.missing, ["FOUNDATION:beginner_plan", "SW-P2-07"]);
  const state = planFor(profileOf("10k", "2027-04-18", [2, 4, 0]), PROFILES["R-10K"].acts);
  assert.equal(reviewBasis({ state, activities: [], now: at(START) }, { scientific: TEST_ONLY_CONTEXT, foundations: FOUNDATIONS }).status, "locked");
  assert.equal(buildUpDecision({ plan: state.plan, today: START }, { scientific: PRODUCTION_CONTEXT, foundations: FOUNDATIONS, approvals: ALL }).status, "locked");
});

test("P2 locks: the I envelope exception (SW-P2-08) and the fine grid (SW-P2-09) are separately locked", () => {
  const input = { goal: "5k", basis: B(), week: beginnerWeek({ easyMinutes: [30, 30], longMinutes: null }), toleratedLoadWeeks: 2, lastAxis: "long" };
  // easy at maximum → frequency: 30+30+20 = 80 > 73.5 (B-5) → rejected without SW-P2-08.
  const r = proposeBeginnerStep({ ...input, week: beginnerWeek({ easyMinutes: [30], longMinutes: 30 }), lastAxis: "long" }, CTX);
  assert.equal(r.status, "no_step");
  assert.ok(r.checks.some((c) => c.axis === "frequency" && c.reason === "B5_WEEK_BUDGET" && c.weekAfter === 80));
  const exc = proposeBeginnerStep({ ...input, week: beginnerWeek({ easyMinutes: [30], longMinutes: 30 }), lastAxis: "long" }, { ...CTX, approvals: new Set([...ALL, "SW-P2-08"]) });
  assert.equal(exc.status, "step");
  assert.equal(exc.envelope.used, "exception_draft");
  // Exception only in a test_only context.
  const prodExc = proposeBeginnerStep(input, { scientific: PRODUCTION_CONTEXT, foundations: FOUNDATIONS, approvals: new Set([...ALL, "SW-P2-08"]) });
  assert.equal(prodExc.status, "locked");
  // Long run: 5-min grid 30 → 35 > 33 (personal cap 1.10 × 30) is rejected; the 1-min grid steps to 33 (unit of the fine
  // library version) – but 33 / 63 min raises the long-run share above H.longRunShareReview (0.45): Package 2B keeps that
  // separately locked (SW-P2-11) until a domain decision.
  const coarse = proposeBeginnerStep({ goal: "5k", basis: B(), week: beginnerWeek({ easyMinutes: [30] }), toleratedLoadWeeks: 2, lastAxis: "frequency", easyPaceSecondsPerKm: 450 }, CTX);
  assert.ok(coarse.status === "no_step" || coarse.axis !== "long");
  assert.ok((coarse.checks ?? []).some((c) => c.reason === "LONG_RUN_CAP_5MIN_GRID"));
  const shareLocked = proposeBeginnerStep({ goal: "5k", basis: B(), week: beginnerWeek({ easyMinutes: [30], longMinutes: 30 }), toleratedLoadWeeks: 2, lastAxis: "frequency", easyPaceSecondsPerKm: 450 },
    { ...CTX, approvals: new Set([...ALL, "SW-P2-09"]) });
  assert.ok(shareLocked.checks.some((c) => c.axis === "long" && c.reason === "LONG_SHARE_REVIEW_PENDING"));
  const fine = proposeBeginnerStep({ goal: "5k", basis: B(), week: beginnerWeek({ easyMinutes: [30], longMinutes: 30 }), toleratedLoadWeeks: 2, lastAxis: "frequency", easyPaceSecondsPerKm: 450 },
    { ...CTX, approvals: new Set([...ALL, "SW-P2-09", "SW-P2-11"]) });
  assert.equal(fine.status, "step");
  assert.equal(fine.axis, "long");
  assert.equal(fine.after.longMinutes, 33);
  assert.equal(fine.draftUnit, true);
});

test("P2 beginner step: one axis per step, I limits, tolerated weeks, protected weeks, no level-up by time", () => {
  assert.deepEqual(proposeBeginnerStep({ goal: "5k", basis: B(), week: beginnerWeek(), toleratedLoadWeeks: 1 }, CTX).reasons, ["NEEDS_TOLERATED_LOAD_WEEKS"]);
  assert.deepEqual(proposeBeginnerStep({ goal: "5k", basis: B(), week: beginnerWeek({ protected: true }), toleratedLoadWeeks: 9 }, CTX).reasons, ["PROTECTED_WEEK"]);
  assert.deepEqual(proposeBeginnerStep({ goal: "5k", basis: B({ level: "R" }), week: beginnerWeek(), toleratedLoadWeeks: 9 }, CTX).reasons, ["R_PATH_ONLY"]);
  assert.deepEqual(proposeBeginnerStep({ goal: "5k", basis: B({ level: "E" }), week: beginnerWeek(), toleratedLoadWeeks: 9 }, CTX).reasons, ["NOT_LEVEL_I"]);
  const s = proposeBeginnerStep({ goal: "5k", basis: B(), week: beginnerWeek(), toleratedLoadWeeks: 2 }, CTX);
  assert.equal(s.status, "step");
  assert.equal(s.axis, "easy");
  assert.deepEqual(s.after, { easyMinutes: [30], longMinutes: 30 });
  // Three runs (I maximum) and easy at 30: frequency is never a fourth run.
  const full = proposeBeginnerStep({ goal: "5k", basis: B({ weeklyMinutes: 200 }), week: beginnerWeek({ easyMinutes: [30, 30] }), toleratedLoadWeeks: 2, lastAxis: "easy" }, CTX);
  assert.ok(full.checks.some((c) => c.axis === "frequency" && c.reason === "I_MAX_RUNS"));
  // The beginner step never changes the level: levels change only through a confirmed basis review.
  assert.equal("level" in s, false);
});

// ---------- simulations ----------
test("P2 sim: eight profiles reproduce the checked-in golden files (JSON and text) byte for byte", () => {
  assert.equal(Object.keys(PROFILES).length, 8);
  assert.equal(ALL_RESULTS.length, 8 * Object.keys(VARIANTS).length);
  const { json, text } = renderOutputs(ALL_RESULTS);
  const goldenJson = readFileSync(GOLDEN_DIR + "package2-sim-results.json", "utf8");
  const goldenText = readFileSync(GOLDEN_DIR + "package2-sim-output.txt", "utf8");
  // Structured comparison first (readable diff), then byte equality: any stale golden file fails.
  assert.deepEqual(JSON.parse(json), JSON.parse(goldenJson), "package2-sim-results.json is stale: rerun package2-sim.mjs");
  assert.equal(json, goldenJson, "package2-sim-results.json differs in formatting");
  assert.equal(text, goldenText, "package2-sim-output.txt is stale: rerun package2-sim.mjs");
  assert.ok(!goldenText.endsWith("\n\n"), "no blank line at end of file");
});

test("P2 sim: a stale golden file is detected", () => {
  const { json, text } = renderOutputs(ALL_RESULTS);
  const stale = JSON.parse(json);
  stale[0].end.weeklyMinutes += 1;
  assert.notDeepEqual(stale, JSON.parse(json));
  assert.notEqual(renderOutputs(stale).text, text);
});

test("P2 sim: beginner blockade with today's engine (stays I 55/30, documented never E)", () => {
  for (const key of ["B-5K", "B-M"]) {
    const r = RUNS[`${key}/today`];
    assert.equal(r.start.level, "I");
    assert.deepEqual([r.start.plan.minutes, r.start.plan.long], [55, 30]);
    for (const c of r.checkpoints) { assert.equal(c.basis.level, "I"); assert.equal(c.documented.level, "I"); assert.deepEqual([c.plan.minutes, c.plan.long], [55, 30]); }
  }
});

test("P2 sim: E is NOT reached after eight weeks; with the B-5 budget kept the planned beginner path does not reach E before the race", () => {
  // Package 2B: every beginner step runs through the real preview → validation → confirmation path. Planned load is never
  // evidence: a beginner who runs exactly the plan stays I in every variant (5-min grid: 30 → 35 > 33; 1-min grid: the
  // long-run share above 0.45 stays locked, SW-P2-11; even the diagnostic variant with all three locks open keeps d30 30).
  for (const key of ["B-5K", "B-M"]) for (const v of ["p2", "p2fine", "p2exc"]) {
    assert.equal(RUNS[`${key}/${v}`].end.level, "I", `${key}/${v}`);
    assert.equal(RUNS[`${key}/${v}`].firstE, null, `${key}/${v}`);
  }
  assert.ok(RUNS["B-5K/p2"].steps.some((s) => (s.rejected ?? []).includes("LONG_RUN_CAP_5MIN_GRID")));
  assert.ok(RUNS["B-5K/p2fine"].steps.some((s) => (s.rejected ?? []).includes("LONG_SHARE_REVIEW_PENDING")));
  // Steps never land in protected weeks and the server-side validation accepted every confirmed step.
  for (const r of Object.values(RUNS)) for (const s of r.steps) assert.ok(!(s.rejected ?? []).some((x) => x.startsWith("p2_") || x === "invalid"), `${r.key}/${r.variant} ${s.date}`);
  // Basis correction 28.12.2026: S-HM (one recorded week 45/50/95 min plus self-report) starts at level I and reaches E at
  // the first review, from its OWN documented weeks; every other runner still needs more than nine weeks.
  for (const r of Object.values(RUNS)) if (r.firstE && r.key !== "S-HM") assert.ok(r.firstE > pekiAddDays(MON, 7 * 9), r.key + "/" + r.variant);
  assert.equal(RUNS["S-HM/p2"].start.level, "I");
  assert.equal(RUNS["S-HM/p2"].firstE, RUNS["S-HM/p2"].checkpoints[0].date);
});

test("P2 sim: beginner development keeps the effective weekly budget (B-5) without the locked exception", () => {
  for (const key of ["B-5K", "B-M", "BRK-HM"]) for (const v of ["p2", "p2fine"]) {
    for (const s of RUNS[`${key}/${v}`].steps.filter((x) => x.axis)) {
      assert.equal(s.envelope.used, "b5", `${key}/${v} ${s.date}`);
      assert.ok(Number(s.week.split("→")[1]) <= s.envelope.b5 + 1e-6);
    }
  }
});

test("P2 sim: level, stored basis and plan are consistent after every confirmed review", () => {
  for (const r of Object.values(RUNS).filter((x) => x.variant !== "today")) {
    assert.deepEqual(r.violations, [], `${r.key}/${r.variant}`);
    for (const c of r.checkpoints.filter((x) => x.confirmed === "confirmed")) {
      assert.equal(c.basis.level, c.proposed.level, `${r.key} ${c.date}`);
      assert.equal(c.basis.weeklyMinutes, c.proposed.weeklyMinutes);
      assert.equal(c.basis.d30Minutes, c.proposed.d30Minutes);
    }
    // No preview of a changed review was refused by the engine's own invariants.
    assert.ok(r.checkpoints.every((c) => !c.changed || c.confirmed === "confirmed"), `${r.key}/${r.variant}`);
  }
});

test("P2 sim: raises are capped (+10 %) and never come from planned but unexecuted units", () => {
  for (const r of Object.values(RUNS).filter((x) => x.variant !== "today")) {
    let prev = r.start.weeklyMinutes;
    for (const c of r.checkpoints) {
      if (c.decision === "raise" && prev !== undefined && c.basis.weeklyMinutes > prev) assert.ok(c.basis.weeklyMinutes <= Math.floor(prev * 1.1) && c.basis.weeklyMinutes <= c.documentedMedian, `${r.key} ${c.date}`);
      if (c.decision === "lower" && prev !== undefined) assert.ok(c.basis.weeklyMinutes >= Math.min(prev, Math.max(c.documentedMedian, Math.ceil(prev * 0.8))), `${r.key} ${c.date}`);
      if (c.confirmed === "confirmed") prev = c.basis.weeklyMinutes;
    }
  }
  // DEC-10K skips its long runs: the long-run reference is never raised by the planned (skipped) units.
  for (const c of RUNS["DEC-10K/p2"].checkpoints) assert.ok(!c.reasons.includes("LONG_REFERENCE_RAISED"));
});

test("P2 sim: decline is floored at −20 % per review, interruption uses the R path, self-report replaced once", () => {
  // Package 2B (Codex P2): the long-term basis falls at most −20 % per review, but the PLAN follows the documented load
  // (currentWeeklyMinutes): 135 → long-term 108 / evidenced 97 → long-term 87 / evidenced 30; no further decline is
  // triggered because the plan already matches what was documented.
  const dec = RUNS["DEC-10K/p2"].checkpoints.map((c) => [c.basis.weeklyMinutes, c.basis.currentWeeklyMinutes ?? null]);
  assert.deepEqual(dec, [[108, 97], [87, 30], [87, 30], [87, 30], [87, 30]]);
  for (const c of RUNS["DEC-10K/p2"].checkpoints.slice(2)) assert.ok(c.plan.minutes <= 30 * 1.05, `plan ${c.plan.minutes} follows the evidenced 30 min`);
  const brk = RUNS["BRK-HM/p2"].checkpoints;
  assert.equal(brk[1].decision, "interruption");
  assert.equal(brk[1].basis.level, "R");
  assert.equal(brk[1].basis.weeklyMinutes, undefined);
  assert.ok(RUNS["BRK-HM/p2"].end.level === "I", "no accelerated return to the pre-break basis");
  const shm = RUNS["S-HM/p2"].checkpoints;
  assert.equal(shm[0].decision, "replace_self_report");
  assert.equal(shm[0].basis.weeklyMinutes, 192); // 240 × 0.8 (−20 % floor); 200 before the basis correction (level-X weeks were run)
  assert.ok(shm.slice(1).every((c) => c.decision !== "replace_self_report"));
  for (const v of ["p2", "p2fine"]) assert.ok(RUNS[`R-10K/${v}`].checkpoints.every((c) => c.decision === "unchanged"));
});

test("P2 sim: a one-off long-run step does not raise the long-run reference (M-4:20 105, not 110)", () => {
  const today = RUNS["M-4:20/today"].checkpoints[0];
  assert.equal(today.documented.d30, 110);
  for (const c of RUNS["M-4:20/p2"].checkpoints) { assert.equal(c.longRef, 105); assert.equal(c.basis.d30Minutes, 105); }
});

test("P2 sim: build-up decision keeps the race and never promises reachability", () => {
  const bm = RUNS["B-M/p2fine"].checkpoints;
  assert.ok(bm.every((c) => c.capacity === "not_yet_sufficient" && c.buildUp.startsWith("build_up/capacity_missing")));
  for (const c of RUNS["HM-2h/p2"].checkpoints) assert.equal(c.capacity, "future_possible");
  assert.ok(RUNS["HM-2h/p2"].checkpoints.every((c) => c.buildUp.startsWith("race_plan/not_needed")));
});

// ---------- single / multiple long-run adjustments ----------
test("P2 lasting basis: single and chained one-off steps are traced back to the planned value", () => {
  const base = { id: "L1", date: "2027-01-10", kind: "long", status: "completed", linkedActivityId: "a1", scientific: { durationSeconds: 6300, reasonCodes: [] } };
  const s1 = { ...base, id: "L1-s", scientific: { durationSeconds: 6600, reasonCodes: ["LONG_RUN_STEP_CANDIDATE"] } };
  const s2 = { ...base, id: "L1-s2", scientific: { durationSeconds: 6900, reasonCodes: ["LONG_RUN_STEP_CANDIDATE"] } };
  const plan = { weeks: [{ workouts: [s2] }], adjustments: [
    { id: REVISION_PREFIX + "x1", createdAt: at("2027-01-09"), reason: "", change: JSON.stringify({ before: [base], after: [s1] }) },
    { id: REVISION_PREFIX + "x2", createdAt: at("2027-01-09"), reason: "", change: JSON.stringify({ before: [s1], after: [s2] }) },
  ] };
  assert.equal(regularMinutesOfStep(plan, s1), 105);
  assert.equal(regularMinutesOfStep(plan, s2), 105);
  assert.equal(regularMinutesOfStep(plan, base), null);
  // Untraceable step: one step size less.
  assert.equal(regularMinutesOfStep({ weeks: [], adjustments: [] }, { ...s1, id: "orphan" }), 105);
  const clipped = lastingActivities(plan, [{ id: "a1", type: "running", date: at("2027-01-10"), duration: 115, distance: 18.6 }, { id: "a2", type: "running", date: at("2027-01-11"), duration: 40, distance: 6 }]);
  assert.equal(clipped[0].duration, 105);
  assert.equal(clipped[0].distance, Math.round(18.6 * 105 / 115 * 100) / 100);
  assert.equal(clipped[1].duration, 40);
});

// ---------- deload / taper / pauses / missing data / hysteresis ----------
function executed(state, acts, weeks, pace, mutate = () => {}) {
  for (const w of state.plan.weeks.flatMap((x) => x.workouts).filter((x) => x.kind !== "race" && x.scientific && x.date > START && x.date < pekiAddDays(MON, 7 * (weeks + 1)))) {
    const a = act("a-" + w.id, w.date, w.scientific.durationSeconds / 60, pace);
    if (mutate(w, a) === false) continue;
    acts.push(a);
    Object.assign(w, { status: "completed", linkedActivityId: a.id, feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: at(w.date, "08:00") } });
  }
}
const fresh = (day) => ({ reportedAt: at(day, "06:30"), recovery: "fresh", complaints: "none" });

test("P2 review: due rhythm, taper protection, missing data and interruption", () => {
  const p = PROFILES["R-10K"];
  const state = planFor(profileOf("10k", p.race, p.td), p.acts);
  const acts = [...p.acts];
  executed(state, acts, 4, p.pace);
  const day = pekiAddDays(MON, 7 * 4 + 7); // 4 complete weeks after the plan week
  assert.equal(reviewBasis({ state, activities: acts, now: at(pekiAddDays(MON, 21), "07:00"), readiness: fresh(pekiAddDays(MON, 21)) }, CTX).decision, "not_due");
  assert.equal(reviewBasis({ state, activities: acts, now: at(day, "07:00"), readiness: fresh(day) }, CTX).decision, "unchanged");
  const taper = state.plan.scientific.phases.find((x) => x.phase === "taper").from;
  assert.equal(reviewBasis({ state, activities: acts, now: at(taper, "07:00"), readiness: fresh(taper), force: true }, CTX).decision, "protected_phase");
  // Missing data: only one observed week in the window → no change.
  const sparse = planFor(profileOf("10k", p.race, p.td), p.acts);
  const one = [];
  executed(sparse, one, 4, p.pace, (w) => w.date >= pekiAddDays(MON, 28));
  assert.equal(reviewBasis({ state: sparse, activities: one, now: at(day, "07:00"), readiness: fresh(day) }, CTX).decision, "insufficient_data");
  // Interruption (≥ 14 days without a run): R path on any Monday, no weekly basis carried over.
  const brk = planFor(profileOf("10k", p.race, p.td), p.acts);
  const r = reviewBasis({ state: brk, activities: p.acts, now: at(pekiAddDays(MON, 21), "07:00"), readiness: fresh(pekiAddDays(MON, 21)) }, CTX);
  assert.equal(r.decision, "interruption");
  assert.equal(r.next.level, "R");
  assert.equal(r.next.weeklyMinutes, undefined);
});

test("P2 review: incomplete history is no full evidence; level hysteresis keeps E without a decline", () => {
  const p = PROFILES["R-10K"];
  const state = planFor(profileOf("10k", p.race, p.td), p.acts);
  const acts = [];
  // Runs without distance in one week → km incomplete → no raise, no level change.
  executed(state, acts, 4, p.pace, (w, a) => { if (w.date >= pekiAddDays(MON, 14) && w.date < pekiAddDays(MON, 21)) delete a.distance; });
  const day = pekiAddDays(MON, 35);
  const r = reviewBasis({ state, activities: [...p.acts, ...acts], now: at(day, "07:00"), readiness: fresh(day) }, CTX);
  assert.equal(r.window.complete, false);
  assert.ok(r.decision === "unchanged" || r.decision === "lower");
  assert.equal(r.next.level, "E");
  if (r.decision === "unchanged") assert.ok(r.reasons.includes("WINDOW_INCOMPLETE"));
});

test("P2 review: negative feedback or a load signal blocks any raise", () => {
  const p = PROFILES["B-5K"];
  const state = planFor(profileOf("5k", p.race, p.td, "beginner"), p.acts);
  const acts = [...p.acts];
  executed(state, acts, 4, p.pace, (w, a) => { a.duration += 10; });
  const day = pekiAddDays(MON, 35);
  const ok = reviewBasis({ state, activities: acts, now: at(day, "07:00"), readiness: fresh(day) }, CTX);
  assert.equal(ok.decision, "raise");
  const tired = structuredClone(state);
  tired.plan.weeks.flatMap((w) => w.workouts).find((w) => w.status === "completed" && w.date >= pekiAddDays(MON, 21)).feedback.recovery = "very_tired";
  const blocked = reviewBasis({ state: tired, activities: acts, now: at(day, "07:00"), readiness: fresh(day) }, CTX);
  assert.ok(blocked.reasons.includes("NEGATIVE_FEEDBACK"));
  assert.equal(blocked.next.weeklyMinutes, ok.current.weeklyMinutes);
});

// ---------- preview: confirm, reject, repeat ----------
test("P2 preview: confirm, reject, repeat and stale; only future weeks change", () => {
  const cap = simulate("S-HM", "p2", { captureFirstChange: true });
  const { state, activities, now, review, ctx } = cap;
  const preview = previewBasisChange({ state, activities, now, requestId: "req-1", review }, ctx);
  assert.equal(preview.ok, true);
  assert.equal(preview.before.weeklyMinutes, 240);
  assert.equal(preview.after.weeklyMinutes, 192);
  const old = state.plan.weeks.flatMap((w) => w.workouts);
  const next = preview.next.plan.weeks.flatMap((w) => w.workouts);
  // Everything before effectiveFrom is byte-identical; nothing new lies before it.
  assert.deepEqual(next.filter((w) => w.date < preview.effectiveFrom), old.filter((w) => w.date < preview.effectiveFrom));
  assert.ok(next.filter((w) => !old.some((o) => o.id === w.id)).every((w) => w.date >= preview.effectiveFrom));
  const rejected = decideBasisPreview(preview, { state, activities, now }, "reject");
  assert.equal(rejected.status, "rejected");
  assert.equal(rejected.state, state);
  const confirmed = decideBasisPreview(preview, { state, activities, now }, "confirm");
  assert.equal(confirmed.status, "confirmed");
  assert.equal(storedBasis(confirmed.state.plan).weeklyMinutes, 192);
  assert.equal(decideBasisPreview(preview, { state: confirmed.state, activities, now }, "confirm").status, "already_applied");
  const late = new Date(Date.parse(now) + 31 * 60_000).toISOString();
  assert.equal(decideBasisPreview(preview, { state, activities, now: late }, "confirm").status, "stale");
  assert.equal(decideBasisPreview(preview, { state, activities: [...activities, act("new", pekiAddDays(review.today, -1), 30, 340)], now }, "confirm").status, "stale");
  // The adjustment entry documents before/after and does not delete history.
  const entry = confirmed.state.plan.adjustments.at(-1);
  assert.ok(entry.id.startsWith(REVISION_PREFIX + "p2-basis:"));
  assert.equal(confirmed.state.plan.adjustments.length, state.plan.adjustments.length + 1);
  // Locked context: no preview.
  assert.equal(previewBasisChange({ state, activities, now, requestId: "req-2", review }, { scientific: PRODUCTION_CONTEXT }).ok, false);
});

test("P2 consistency check flags a week above B-5, a long run above the cap, an easy run above the I range and E templates on level I", () => {
  const p = PROFILES["B-5K"];
  const state = planFor(profileOf("5k", p.race, p.td, "beginner"), p.acts);
  const from = pekiAddDays(MON, 7);
  assert.deepEqual(package2Consistency(state.plan, from), []);
  const bad = structuredClone(state.plan);
  const long = bad.weeks.flatMap((w) => w.workouts).find((w) => w.kind === "long" && w.date >= from);
  long.scientific.durationSeconds = 40 * 60;
  const easy = bad.weeks.flatMap((w) => w.workouts).find((w) => w.kind === "easy" && w.date >= from);
  easy.scientific.durationSeconds = 45 * 60;
  Object.assign(easy.scientific, { templateId: "W11" });
  const codes = package2Consistency(bad, from).map((v) => v.code);
  for (const c of ["LONG_OVER_CAP", "WEEK_OVER_B5", "EASY_OVER_I_RANGE", "LEVEL_TEMPLATE"]) assert.ok(codes.includes(c), c);
});

test("P2 fine-grid draft units can never pass the stored document validation", () => {
  const p = PROFILES["B-5K"];
  const state = planFor(profileOf("5k", p.race, p.td, "beginner"), p.acts);
  assert.equal(validateScientificDocument(state, START), null);
  const draft = structuredClone(state);
  const long = draft.plan.weeks.flatMap((w) => w.workouts).find((w) => w.kind === "long");
  Object.assign(long.scientific, { variant: "33", durationSeconds: 33 * 60 });
  assert.notEqual(validateScientificDocument(draft, START), null);
});

// ---------- isolation ----------
test("P2 isolation: only the server core, tests and the repro script import package2; the legacy planner does not", () => {
  const roots = ["src", "shared", "supabase"];
  const hits = [];
  const walk = (dir) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) { if (f !== "node_modules") walk(p); } else if (/\.(ts|tsx|mjs|js)$/.test(f) && !p.endsWith("package2.ts") && !p.endsWith("package2Core.ts") && /(?:from|import)\s*\(?\s*["'][^"']*\/package2(?:Core)?(?:\.ts)?["']/.test(readFileSync(p, "utf8"))) hits.push(p); } };
  for (const r of roots) walk(r);
  // Package 2B: the server core builds every Package 2 preview; the browser only renders the server's overview.
  // package2Core.ts holds shared constants for the revision validation (revision.ts) without an import cycle.
  // Package 3 integration: package3.ts builds its previews through the Package 2 re-plan path (one engine), and
  // Package 4 uses the same re-plan path and the Package 2 basis review (coordination).
  // protection.ts never imports package2.
  assert.deepEqual(hits.sort(), ["shared/domain/peki/scientific/package3.ts", "shared/domain/peki/scientific/package4.ts", "shared/domain/peki/scientific/revision.ts", "shared/domain/peki/scientific/server.ts"]);
  // The planner options (basisOverride, package2) are passed only by package2.ts; adapt.ts and revision.ts never pass them.
  for (const f of ["shared/domain/peki/scientific/server.ts", "shared/domain/peki/scientific/adapt.ts", "shared/domain/peki/scientific/revision.ts"]) assert.ok(!readFileSync(f, "utf8").includes("basisOverride"), f);
});
