// Phase 9.5d.2: 400-combination matrix (S6 §7), 12 audit scenarios before/after and longitudinal simulations of the
// scientific engine 2.0.0 with synthetic data and fixed reference times. Software behaviour only – no clinical validation.
import test from "node:test";
import assert from "node:assert/strict";
import { H, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan, longRunCaps } from "../shared/domain/peki/scientific/planner.ts";
import { validatePlanInvariants, validateScientificRevision, workoutsOf } from "../shared/domain/peki/scientific/revision.ts";
import { adaptScientificPlan } from "../shared/domain/peki/scientific/adapt.ts";
import { b2Context, protectionOf } from "../shared/domain/peki/scientific/protection.ts";
import { validateScientificDocument } from "../shared/domain/peki/scientific/planDocument.ts";
import { hardDayConflict } from "../shared/domain/peki/scientific/calendar.ts";
import { pekiAddDays } from "../shared/domain/peki/pekiRunEligibility.ts";
import { AUDIT_SCENARIOS, runAudit, runScientificAudit } from "./tools/peki-plan-audit.mjs";
import { GOALS, NOW, TODAY, allWorkouts, day, freshCheckIn, observedBase, profile, run } from "./support/scientificFixtures.mjs";

const PLAN_ID = "11111111-2222-4333-8444-555555555555";
const BASES = {
  U: { activities: () => [], extra: { experience: "beginner" } },
  I: { activities: () => [run(-3, 25, 4), run(-10, 25, 4)], extra: { experience: "beginner" } },
  E: { activities: () => observedBase(), extra: {} },
  X: { activities: () => observedBase({ perWeek: 4, minutes: 50, longMinutes: 100 }), extra: { experience: "experienced", consistentWeeks: 16 } },
  R: { activities: () => observedBase({ startOffset: 20 }), extra: {} },
};
const CALENDARS = {
  "3 days": { trainingDays: [2, 4, 6] },
  "5 days": { trainingDays: [1, 2, 3, 5, 6] },
  // Running Only (E-K1): these two calendars carry historical sport fields; they must plan exactly like the same run
  // days without them (RO-E1). The former "no run on a sport day" assertion is obsolete (S-1 removed).
  "Tue/Thu sport (historical fields)": { trainingDays: [1, 3, 5, 6], footballDays: [2, 4] },
  "Tue/Thu sport + Sun match (historical fields)": { trainingDays: [1, 3, 5, 6], footballDays: [2, 4], footballMatchDays: [0] },
};
const SIGNALS = {
  normal: () => freshCheckIn("fresh"),
  missing: () => undefined,
  fatigue: () => freshCheckIn("tired"),
  stop: () => freshCheckIn("normal", { warningSigns: true }),
  "confirmed pause": () => ({ ...freshCheckIn("normal"), confirmedBreakSince: day(-16) }),
};
const weekday = (d) => new Date(d + "T00:00:00Z").getUTCDay();
const demanding = (w) => w.kind !== "race" && (w.scientific.load === "demanding" || w.scientific.load === "high");

test("S6 §7 matrix: 4 goals × 5 bases × 4 calendars × 5 signals = 400 combinations keep every invariant (TR-01, TR-05, TR-10/11, AD-08, AD-11, C08, C11)", () => {
  const started = performance.now();
  const statuses = {};
  let combos = 0;
  for (const goal of Object.keys(GOALS)) for (const [baseKey, base] of Object.entries(BASES)) for (const [calKey, cal] of Object.entries(CALENDARS)) for (const [signal, readiness] of Object.entries(SIGNALS)) {
    combos += 1;
    const label = `${goal}/${baseKey}/${calKey}/${signal}`;
    const p = profile({ goal, ...cal, readiness: readiness(), ...base.extra });
    const result = generateScientificPlan({ profile: p, activities: base.activities(), now: NOW, context: TEST_ONLY_CONTEXT, planId: PLAN_ID });
    statuses[result.status] = (statuses[result.status] ?? 0) + 1;
    if (cal.footballDays) {
      const plain = generateScientificPlan({ profile: { ...p, footballDays: [], footballMatchDays: [] }, activities: base.activities(), now: NOW, context: TEST_ONLY_CONTEXT, planId: PLAN_ID });
      assert.deepEqual({ ...result, plan: result.plan && { ...result.plan, profile: null } }, { ...plain, plan: plain.plan && { ...plain.plan, profile: null } }, label + ": RO-E1 equal to the plan without sport fields");
    }
    if (signal === "stop") { assert.equal(result.status, "blocked", label + ": a stop never yields a plan"); continue; }
    if (result.status !== "planCandidate") { assert.equal(result.status, "needsInput", label); assert.ok(result.missing.length > 0, label); continue; }
    const plan = result.plan;
    assert.equal(validatePlanInvariants(plan, TODAY), null, label);
    assert.equal(validateScientificDocument({ schemaVersion: 1, plan, history: [] }, TODAY), null, label + ": strict document validation (9.5d.5)");
    assert.equal(plan.planId, PLAN_ID);
    assert.equal(plan.engineVersion, "2.0.0");
    const workouts = allWorkouts(plan);
    const level = plan.scientific.basis.level;
    for (const w of workouts) {
      assert.ok(w.date > TODAY && w.date <= p.eventDate, `${label}: ${w.date} inside tomorrow..event (C11)`);
      if (w.kind === "race") continue;
      const sum = w.scientific.segments.reduce((a, s) => a + s.seconds, 0);
      assert.equal(sum, w.scientific.durationSeconds, `${label}: segment sum = duration`);
      assert.ok(Number.isFinite(w.distanceKm) && Number.isFinite(w.durationMinutes), label);
      if (demanding(w)) {
        assert.equal(hardDayConflict(p, w.date, new Set(workouts.filter((x) => x !== w && demanding(x)).map((x) => x.date))), null, `${label}: hard-day spacing ${w.date}`);
        if (w.date <= day(6)) assert.equal(plan.scientific.safety, "normal", `${label}: demanding work in the review horizon only when safety is normal`);
      }
      if (w.kind === "long") {
        const caps = longRunCaps(plan.scientific.goal, level === "R" || level === "U" ? "I" : level, plan.scientific.basis, plan.scientific.pace.easyBand);
        assert.ok(w.scientific.durationSeconds <= caps.absoluteMinutes * 60, `${label}: long ≤ absolute time cap`);
        if (w.scientific.distanceBandKm) assert.ok(w.scientific.distanceBandKm.max <= caps.kmCap + 0.15, `${label}: long ≤ distance cap`);
        if (goal === "m") assert.ok(!w.scientific.distanceBandKm || w.scientific.distanceBandKm.max < 42.195, label);
      }
    }
    if (level === "U" || level === "I" || level === "R") assert.ok(!workouts.some((w) => w.scientific?.qualityWorkSeconds > 0), `${label}: no quality without an established base`);
    if (signal === "fatigue" || signal === "missing") assert.ok(!workouts.some((w) => w.date <= day(6) && w.scientific?.qualityWorkSeconds > 0), `${label}: no new quality under fatigue/missing check-in`);
    if (signal === "confirmed pause") assert.ok(["R", "I", "U"].includes(level), `${label}: a confirmed break of ≥ 14 days is a restart (${level})`);
  }
  assert.equal(combos, 400);
  const ms = Math.round(performance.now() - started);
  console.log(`# matrix 400 combinations in ${ms} ms: ${JSON.stringify(statuses)}`);
  assert.ok(statuses.planCandidate >= 200, "most combinations produce a plan");
});

test("audit: 12 synthetic scenarios before (1.1.0) and after (2.0.0) – the 7 audit findings are addressed", () => {
  const before = Object.fromEntries(runAudit().map((r) => [r.id, r.summary]));
  const after = Object.fromEntries(runScientificAudit().map((r) => [r.id, r.summary]));
  assert.equal(Object.keys(after).length, AUDIT_SCENARIOS.length);
  for (const [id, s] of Object.entries(after)) {
    if (s.status !== "planCandidate") continue;
    assert.equal(s.invariantViolation, null, id);
    assert.equal(s.hardOnConsecutiveDays, 0, id + ": no hard sessions on consecutive days");
  }
  // B1 (9.5d.1): the PO marathon got zero quality because of an empty consistency field; observed history now counts.
  assert.equal(before["po-marathon"].kinds.quality, 0);
  assert.ok(after["po-marathon"].qualitySessions > 0);
  // B2: with six consistency weeks 1.1.0 placed quality the day after the long run (17 ×); never in 2.0.0.
  assert.ok(before["po-marathon-consistency-6"].qualityAfterLong > 0);
  // Football (Tue/Thu): the 1.1.0 finding (hard sessions on consecutive days next to football) is historical. Since
  // Running Only (1.3.0 / cp-ro-1) both engines ignore the sport days; 2.0.0 still never plans hard sessions on
  // consecutive days (loop above) and plans quality for this established runner.
  assert.equal(before["football-hm"].engineVersion, "1.3.0");
  assert.ok(after["football-hm"].qualitySessions > 0);
  // Complaints affecting running: 1.1.0 planned 16 quality sessions; 2.0.0 plans nothing until the complaint is resolved.
  assert.equal(after["tired-pain"].status, "blocked");
  // Advanced marathon: 1.1.0 long run up to 49.1 km; 2.0.0 stays inside the absolute caps (≤ 180 min, < 42.195 km).
  assert.ok(before["advanced-marathon"].longRunKm.max > 42.195);
  assert.ok(after["advanced-marathon"].longRunMinutes.max <= 180);
  // No base, no data: walk-run only, no quality.
  assert.equal(after["missing-data"].qualitySessions, 0);
  assert.equal(after["beginner-10k"].qualitySessions, 0);
});

/**
 * Longitudinal simulation: every planned session is run as prescribed and reported; once a week a plan check with a
 * fresh check-in runs and its preview is confirmed. Variant "good": RPE in range, recovery normal. Variant "negative":
 * from week 3 recovery "tired"/RPE 9 feedback. Checks: every revision validates, invariants hold, history is never
 * changed, growth happens only after tolerated sessions and only in the good variant.
 */
function simulate({ goal = "hm", weeks = 10, negativeFrom = Infinity }) {
  const start = TODAY;
  const p = profile({ goal, readiness: freshCheckIn("fresh"), weeks: weeks + 6 });
  const activities = observedBase();
  const created = generateScientificPlan({ profile: p, activities, now: NOW, context: TEST_ONLY_CONTEXT, planId: PLAN_ID });
  assert.equal(created.status, "planCandidate");
  let state = { schemaVersion: 1, plan: created.plan, history: [] };
  const log = { revisions: 0, growth: 0, reductions: 0, completed: 0, protectedGrowthInfo: 0 };
  for (let offset = 1; offset <= weeks * 7; offset += 1) {
    const today = pekiAddDays(start, offset);
    const now = today + "T18:00:00.000Z";
    const negative = offset >= negativeFrom * 7;
    for (const w of workoutsOf(state.plan).filter((x) => x.date === today && x.status === "planned" && x.kind !== "race")) {
      const minutes = w.scientific.durationSeconds / 60;
      const act = { id: `sim-${today}-${w.id}`, type: "running", date: today + "T05:00:00.000Z", duration: Math.max(1, minutes), distance: Math.max(0.5, minutes / 6.1),
        source: "screenshot", validationStatus: "user_confirmed" };
      activities.push(act);
      const before = JSON.stringify(state.plan.weeks);
      w.status = "completed"; w.linkedActivityId = act.id;
      w.feedback = negative ? { rpe: 9, recovery: "tired", pain: "none", savedAt: now } : { rpe: Math.max(2, w.scientific.rpe.max), recovery: "normal", pain: "none", savedAt: now };
      assert.notEqual(JSON.stringify(state.plan.weeks), before);
      log.completed += 1;
    }
    if (offset % 7 === 0) {
      const check = { reportedAt: today + "T18:30:00.000Z", recovery: negative ? "tired" : "normal", complaints: "none" };
      const result = adaptScientificPlan({ state, activities, now: today + "T18:45:00.000Z", context: TEST_ONLY_CONTEXT, requestId: `sim-${offset}`, readiness: check });
      if (negative) assert.ok(!result.proposals.some((x) => x.action === "progress_long" || x.action === "progress_quality" || x.action === "intro_quality"), "no growth under negative signals");
      // B-2 G-1: a growth step never targets a protected day (deload, taper, race); a blocked step is reported as info.
      for (const x of result.proposals.filter((p) => p.action.startsWith("progress") || p.action === "intro_quality")) assert.equal(protectionOf(state.plan, x.date), null, "growth only on unprotected days");
      log.protectedGrowthInfo += result.proposals.filter((x) => x.action === "info" && (x.reason === "TAPER_PROTECT" || x.reason === "DELOAD_WEEK")).length;
      if (result.preview) {
        const linked = workoutsOf(state.plan).filter((x) => x.linkedActivityId).map((x) => x.id);
        // B-2: the server validates revisions with its own context (K2 authoritative safety replacements, fail-closed without).
        const ctx = b2Context(state, activities, today + "T18:45:00.000Z", check);
        assert.equal(validateScientificRevision(state, result.preview.next, today, linked, ctx), null, "every confirmed revision validates");
        // A long-run step is at most +5 min on the same date (S4 §5.4, C03).
        const nextById = new Set(workoutsOf(result.preview.next.plan).map((x) => x.id));
        for (const old of workoutsOf(state.plan).filter((x) => x.kind === "long" && !nextById.has(x.id))) {
          const replacement = workoutsOf(result.preview.next.plan).find((x) => x.date === old.date && x.kind === "long");
          if (replacement) assert.ok(replacement.scientific.durationSeconds - old.scientific.durationSeconds <= H.longRunStepMinutes.value * 60, "long step ≤ 5 min");
        }
        const protectedBefore = workoutsOf(state.plan).filter((x) => x.date <= today || x.status !== "planned").map((x) => JSON.stringify(x));
        state = result.preview.next;
        const after = new Set(workoutsOf(state.plan).map((x) => JSON.stringify(x)));
        assert.ok(protectedBefore.every((x) => after.has(x)), "history and completed sessions are byte-identical");
        log.revisions += 1;
        log.growth += result.proposals.filter((x) => x.action.startsWith("progress") || x.action === "intro_quality").length;
        log.reductions += result.proposals.filter((x) => x.action === "reduce" || x.action === "drop").length;
      }
      assert.equal(validatePlanInvariants(state.plan, today), null, `invariants after week ${offset / 7}`);
    }
  }
  return { state, log };
}

test("longitudinal (AD-15/AD-16, C03/C05): 10 weeks with good feedback – controlled, confirmed growth only, invariants hold", () => {
  const { state, log } = simulate({ goal: "hm", weeks: 10 });
  assert.ok(log.completed > 25);
  assert.ok(log.revisions >= 1, "plan checks propose confirmed revisions");
  // Before B-2 both growth steps of this simulation targeted deload weeks (01.08. week 8, 24.08. week 12); they are now
  // blocked and reported as info. Growth in loading weeks is covered by the progression tests (pekiScientific.test.mjs).
  assert.ok(log.growth + log.protectedGrowthInfo >= 1, "growth after tolerated sessions, or a reported B-2 block");
  assert.ok(log.protectedGrowthInfo >= 1, "B-2 blocks growth on protected days");
  const revisions = state.plan.adjustments.filter((a) => a.id.startsWith("peki-revision:"));
  assert.equal(revisions.length, log.revisions);
  assert.equal(state.plan.scientific.revision, log.revisions, "each confirmed revision increments the plan revision");
});

test("longitudinal counter-variant: negative feedback from week 3 – no growth, reductions instead", () => {
  const { log } = simulate({ goal: "10k", weeks: 8, negativeFrom: 3 });
  assert.ok(log.reductions >= 1, "the next demanding session is reduced");
});

test("longitudinal marathon (20 weeks): invariants and caps hold across all confirmed revisions", () => {
  const { state } = simulate({ goal: "m", weeks: 20 });
  for (const w of workoutsOf(state.plan).filter((x) => x.kind === "long")) {
    assert.ok(w.scientific.durationSeconds <= 150 * 60, "E marathon long run ≤ 150 min");
    assert.ok(!w.scientific.distanceBandKm || w.scientific.distanceBandKm.max < 42.195);
  }
  void weekday;
});
