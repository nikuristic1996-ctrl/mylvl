// B-3 / B-5: the weekly budget is the calendar week (Monday–Sunday, Europe/Zurich) and the same unit as the weekly basis;
// short-term peaks are a separate check (single-run spike and spacing to units actually run, also moved ones and across
// the turn of a calendar week). Existing rules only; real engine plans; synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { H, REASON_CODES, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan, buildWorkout } from "../shared/domain/peki/scientific/planner.ts";
import { adaptScientificPlan } from "../shared/domain/peki/scientific/adapt.ts";
import { assessBasis, calendarWeekRuns } from "../shared/domain/peki/scientific/observation.ts";
import { b2Context, executedHardUnits, isDemanding, protectionOf, reductionPlan } from "../shared/domain/peki/scientific/protection.ts";
import { REVISION_PREFIX, validatePlanInvariants, validateScientificRevision, workoutsOf } from "../shared/domain/peki/scientific/revision.ts";
import { SCIENTIFIC_RULES_MARKER, SCIENTIFIC_SCOPE_MARKER } from "../shared/domain/peki/scientific/config.ts";
import { pekiAddDays, pekiMondayOf } from "../shared/domain/peki/pekiRunEligibility.ts";
import { NOW, TODAY, freshCheckIn, observedBase, profile } from "./support/scientificFixtures.mjs";

const PLAN_ID = "11111111-2222-4333-8444-555555555555";
const GOALS = ["5k", "10k", "hm", "m"];
const SPACING = new Set(["SAME_OR_ADJACENT_HARD_DAY", "QUALITY_SPACING"]);
const weekday = (d) => new Date(d + "T00:00:00Z").getUTCDay();
const dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
/** A trusted run at a given UTC instant. */
const act = (id, iso, minutes, km = Math.round(minutes / 6 * 10) / 10) => ({ id, type: "running", date: iso, duration: minutes, distance: km, source: "screenshot", validationStatus: "user_confirmed" });
/** 07:00 local (summer time) on day d. */
const morning = (d) => d + "T05:00:00.000Z";
const readinessAt = (d) => ({ reportedAt: d + "T17:30:00.000Z", recovery: "normal", complaints: "none" });
const at = (d) => d + "T18:00:00.000Z";
const minutesOf = (w) => (w.scientific?.durationSeconds ?? 0) / 60;

function plan(goal, extra = {}, activities = observedBase()) {
  const r = generateScientificPlan({ profile: profile({ goal, readiness: freshCheckIn(), ...extra }), activities, now: NOW, context: TEST_ONLY_CONTEXT, planId: PLAN_ID });
  assert.equal(r.status, "planCandidate", goal + " " + JSON.stringify(extra));
  return r.plan;
}
/** The athlete follows the plan exactly up to day t: every unit until t is run on its day and linked. */
function followed(p, t, { move = new Map() } = {}) {
  const st = structuredClone(p);
  const acts = [...observedBase()];
  for (const w of workoutsOf(st)) {
    if (w.kind === "race") continue;
    const runDay = move.get(w.id) ?? w.date;
    if (runDay > t) continue;
    w.status = "completed"; w.linkedActivityId = "sim-" + w.id;
    acts.push(act("sim-" + w.id, morning(runDay), minutesOf(w)));
  }
  return { state: { schemaVersion: 1, plan: st, history: [] }, activities: acts };
}

test("B3-1 calendar week: Monday reset, no minutes of the previous week, turn of the year and both DST changes", () => {
  const runs = [
    act("sun-prev", "2026-06-07T16:00:00.000Z", 90), // Sunday before the current week
    act("mon", "2026-06-08T05:00:00.000Z", 40), act("tue", "2026-06-09T05:00:00.000Z", 30),
    act("later", "2026-06-10T15:00:00.000Z", 50), // later today than `now` – not completed yet
  ];
  assert.deepEqual(calendarWeekRuns(runs, TODAY, NOW).map((r) => r.id), ["mon", "tue"]);
  // Monday: the new week starts empty although Sunday had a long run.
  assert.deepEqual(calendarWeekRuns(runs, "2026-06-08", "2026-06-08T04:00:00.000Z").map((r) => r.id), []);
  // Turn of the year: Friday 2027-01-01 belongs to the week of Monday 2026-12-28; Sunday 2026-12-27 does not.
  const year = [act("y1", "2026-12-27T10:00:00.000Z", 60), act("y2", "2026-12-28T10:00:00.000Z", 45), act("y3", "2026-12-31T10:00:00.000Z", 30), act("y4", "2027-01-01T10:00:00.000Z", 20)];
  assert.equal(pekiMondayOf("2027-01-01"), "2026-12-28");
  assert.deepEqual(calendarWeekRuns(year, "2027-01-01", "2027-01-01T20:00:00.000Z").map((r) => r.id), ["y2", "y3", "y4"]);
  // DST end (Sunday 2026-10-25, UTC+1 afterwards): 22:30Z is still Sunday 23:30 local, 23:30Z is Monday 00:30 local.
  const autumn = [act("a1", "2026-10-25T22:30:00.000Z", 40), act("a2", "2026-10-25T23:30:00.000Z", 40)];
  assert.deepEqual(calendarWeekRuns(autumn, "2026-10-25", "2026-10-26T12:00:00.000Z").map((r) => r.id), ["a1"]);
  assert.deepEqual(calendarWeekRuns(autumn, "2026-10-26", "2026-10-26T12:00:00.000Z").map((r) => r.id), ["a2"]);
  // DST start (Sunday 2027-03-28, UTC+2 afterwards): 21:30Z is Sunday 23:30 local, 22:30Z is Monday 00:30 local.
  const spring = [act("s1", "2027-03-28T21:30:00.000Z", 40), act("s2", "2027-03-28T22:30:00.000Z", 40)];
  assert.deepEqual(calendarWeekRuns(spring, "2027-03-28", "2027-03-29T12:00:00.000Z").map((r) => r.id), ["s1"]);
  assert.deepEqual(calendarWeekRuns(spring, "2027-03-29", "2027-03-29T12:00:00.000Z").map((r) => r.id), ["s2"]);
});

test("B3-2 the weekly basis uses the same unit: four complete calendar weeks before the current week", () => {
  for (const today of [TODAY, "2027-01-01", "2026-10-26", "2027-03-29"]) {
    const basis = assessBasis({ profile: profile({ goal: "10k" }), activities: [], today, now: at(today) });
    const monday = pekiMondayOf(today);
    assert.deepEqual(basis.blocks.map((b) => [b.from, b.to]), [1, 2, 3, 4].map((i) => [pekiAddDays(monday, -7 * i), pekiAddDays(monday, -7 * i + 6)]), today);
    for (const b of basis.blocks) { assert.equal(weekday(b.from), 1); assert.equal(weekday(b.to), 0); }
  }
  // Runs of the current week never enter the basis; a run on Sunday belongs to the week it closes.
  const acts = [act("cur", morning("2026-06-08"), 300), act("sun", "2026-06-07T19:00:00.000Z", 60)];
  const basis = assessBasis({ profile: profile({ goal: "10k" }), activities: acts, today: TODAY, now: NOW });
  assert.deepEqual(basis.blocks.map((b) => b.minutes), [60, 0, 0, 0]);
  assert.ok(String(H.weeklyEnvelopeReviewRatio.note).includes("calendar week"));
});

test("B3-3 plan-following athlete: no weekly-budget signal and no spacing reduction on any day (4 distances, levels, training and long-run days)", () => {
  const variants = [];
  for (const goal of GOALS) {
    variants.push({ goal, experience: "regular", trainingDays: [1, 3, 5, 6] });
    variants.push({ goal, experience: "experienced", trainingDays: [0, 1, 2, 3, 4, 5, 6], longRunDay: 0 });
    variants.push({ goal, experience: "beginner", trainingDays: [2, 4, 6], longRunDay: 6 });
    variants.push({ goal, experience: "experienced", trainingDays: [0, 2, 3, 5], longRunDay: 3 });
  }
  for (const v of variants) {
    const p = plan(v.goal, v);
    const end = pekiAddDays(p.profile.eventDate, -1);
    for (let t = TODAY; t <= end; t = pekiAddDays(t, 1)) {
      const { state, activities } = followed(p, t);
      const ctx = b2Context(state, activities, at(t), readinessAt(t));
      assert.notEqual(ctx.loadSignal, "WEEK_BUDGET_REVIEW", `${JSON.stringify(v)} ${t}`);
      const spacing = reductionPlan(state, ctx).proposals.filter((x) => SPACING.has(x.reason));
      assert.deepEqual(spacing, [], `${JSON.stringify(v)} ${t}: the plan already keeps the spacing`);
    }
  }
});

/** First Wednesday of a loading (unprotected) week with an open demanding unit later in the same calendar week. */
function overshootDay(p) {
  for (const w of workoutsOf(p)) {
    const t = pekiAddDays(pekiMondayOf(w.date), 2);
    if (t <= TODAY || protectionOf(p, t)) continue;
    const rest = workoutsOf(p).filter((x) => x.date > t && x.date <= pekiAddDays(pekiMondayOf(t), 6) && isDemanding(x));
    if (rest.length) return { t, rest };
  }
  return null;
}

test("B3-4 a real overshoot of the calendar week reduces only inside that week; the next Monday starts a new budget", () => {
  for (const goal of GOALS) {
    const p = plan(goal);
    const found = overshootDay(p);
    assert.ok(found, goal);
    const { t } = found;
    const weekly = p.scientific.basis.weeklyMinutes;
    const { state, activities } = followed(p, t);
    // Two unplanned (unlinked) runs on Monday and Tuesday push the calendar week above weekly × 1.05.
    // Four moderate unplanned runs (each shorter than the longest recent run, so no single-run spike): only the
    // calendar-week budget reacts.
    const mon = pekiMondayOf(t), tue = pekiAddDays(mon, 1);
    const extra = [act("x-mon-1", morning(mon), Math.ceil(weekly * 0.3)), act("x-mon-2", mon + "T16:00:00.000Z", Math.ceil(weekly * 0.25)),
      act("x-tue-1", morning(tue), Math.ceil(weekly * 0.3)), act("x-tue-2", tue + "T16:00:00.000Z", Math.ceil(weekly * 0.25))];
    const acts = [...activities, ...extra];
    const ctx = b2Context(state, acts, at(t), readinessAt(t));
    assert.equal(ctx.loadSignal, "WEEK_BUDGET_REVIEW", goal);
    assert.equal(ctx.weekEnd, pekiAddDays(pekiMondayOf(t), 6));
    assert.deepEqual(ctx.executedHard.filter((e) => e.id.startsWith("x-")), [], "unlinked runs are not classified");
    const r = adaptScientificPlan({ state, activities: acts, now: at(t), context: TEST_ONLY_CONTEXT, requestId: "b3-4-" + goal, readiness: readinessAt(t) });
    const budget = r.proposals.filter((x) => x.reason === "WEEK_BUDGET_REVIEW");
    assert.equal(budget.length, 1, goal);
    assert.equal(budget[0].action, "reduce");
    assert.ok(budget[0].date > t && budget[0].date <= ctx.weekEnd, `${goal}: ${budget[0].date} inside the calendar week`);
    assert.ok(r.preview, "the reduction is a valid revision");
    // Next Monday: the extra minutes belong to the previous week and do not count any more.
    const monday = pekiAddDays(pekiMondayOf(t), 7);
    const next = followed(p, monday);
    const ctxMon = b2Context(next.state, [...next.activities, ...extra], at(monday), readinessAt(monday));
    assert.notEqual(ctxMon.loadSignal, "WEEK_BUDGET_REVIEW", goal + ": the new calendar week starts empty");
    // Without a demanding unit left in the week, the signal stays an info (no reduction of next week).
    const sunday = pekiAddDays(pekiMondayOf(t), 6);
    const late = followed(p, sunday);
    const lateCtx = b2Context(late.state, [...late.activities, ...extra], at(sunday), readinessAt(sunday));
    assert.equal(lateCtx.loadSignal, "WEEK_BUDGET_REVIEW");
    const lateProposals = reductionPlan(late.state, lateCtx).proposals.filter((x) => x.reason === "WEEK_BUDGET_REVIEW");
    assert.deepEqual(lateProposals.map((x) => x.action), ["info"], goal + ": never a reduction in the next week");
  }
});

/** Plans whose long run is on Sunday followed by a demanding unit early in the next week (long-run day Sunday). */
function movedLongRun(goal) {
  const p = plan(goal, { trainingDays: [0, 2, 3, 5], longRunDay: 0, experience: "experienced" });
  for (const L of workoutsOf(p).filter((w) => w.kind === "long" && weekday(w.date) === 0 && w.date > TODAY && !protectionOf(p, w.date))) {
    const D = workoutsOf(p).filter((w) => w.date > L.date && isDemanding(w) && w.kind !== "race").sort((a, b) => a.date.localeCompare(b.date))[0];
    if (!D || dayDiff(L.date, D.date) < 2 || protectionOf(p, D.date)) continue;
    return { p, L, D };
  }
  return null;
}

test("B3-5 a long run moved across the turn of the week counts on its real day: the adjacent demanding unit is reduced", () => {
  let crossWeek = 0, scenarios = 0;
  for (const goal of GOALS) {
    const found = movedLongRun(goal);
    if (!found) continue;
    scenarios += 1;
    const { p, L, D } = found;
    const runDay = pekiAddDays(D.date, -1); // run one day before the next demanding unit (Monday or later)
    assert.ok(runDay > L.date);
    if (pekiMondayOf(runDay) !== pekiMondayOf(L.date)) crossWeek += 1;
    const { state, activities } = followed(p, runDay, { move: new Map([[L.id, runDay]]) });
    const ctx = b2Context(state, activities, at(runDay), readinessAt(runDay));
    assert.ok(ctx.executedHard.some((e) => e.id === L.id && e.day === runDay), "executed on the real day");
    const r = adaptScientificPlan({ state, activities, now: at(runDay), context: TEST_ONLY_CONTEXT, requestId: "b3-5-" + goal, readiness: readinessAt(runDay) });
    const p5 = r.proposals.find((x) => x.workoutId === D.id);
    assert.ok(p5, goal);
    assert.equal(p5.action, "reduce");
    assert.equal(p5.reason, "SAME_OR_ADJACENT_HARD_DAY");
    assert.ok(r.preview, "the spacing reduction validates (stage 2 with the server context)");
    // Control: run on the planned Sunday → no spacing reduction.
    const control = followed(p, runDay);
    const cctx = b2Context(control.state, control.activities, at(runDay), readinessAt(runDay));
    assert.deepEqual(reductionPlan(control.state, cctx).proposals.filter((x) => SPACING.has(x.reason)), [], goal + " control");
  }
  assert.ok(scenarios >= 3, "moved long-run scenarios: " + scenarios);
  assert.ok(crossWeek >= 1, "at least one scenario crosses the calendar week");
});

test("B3-6 quality spacing: a quality session run late keeps ≤ 1 quality per rolling 7 days against the next one", () => {
  let checked = 0;
  for (const goal of GOALS) {
    const p = plan(goal, { experience: "experienced" });
    const qs = workoutsOf(p).filter((w) => (w.scientific?.qualityWorkSeconds ?? 0) > 0 && w.kind !== "race" && w.date > TODAY && !protectionOf(p, w.date));
    for (let i = 0; i + 1 < qs.length; i += 1) {
      const [Q, Q2] = [qs[i], qs[i + 1]];
      const runDay = pekiAddDays(Q2.date, -3);
      if (runDay <= Q.date) continue;
      const { state, activities } = followed(p, runDay, { move: new Map([[Q.id, runDay]]) });
      const ctx = b2Context(state, activities, at(runDay), readinessAt(runDay));
      const proposals = reductionPlan(state, ctx).proposals;
      const hit = proposals.find((x) => x.workoutId === Q2.id);
      assert.ok(hit, goal);
      assert.equal(hit.reason, "QUALITY_SPACING");
      const r = adaptScientificPlan({ state, activities, now: at(runDay), context: TEST_ONLY_CONTEXT, requestId: "b3-6-" + goal, readiness: readinessAt(runDay) });
      assert.ok(r.proposals.some((x) => x.workoutId === Q2.id && x.reason === "QUALITY_SPACING") && r.preview, goal + " adapt");
      // No new intro_quality next to or within 7 days of the executed quality session.
      for (const x of r.proposals.filter((x) => x.action === "intro_quality")) assert.ok(Math.abs(dayDiff(runDay, x.date)) >= 7, goal);
      checked += 1;
      break;
    }
  }
  assert.ok(checked >= 3, "quality scenarios: " + checked);
  assert.ok(REASON_CODES.includes("QUALITY_SPACING"));
});

test("B3-7 safety mechanisms unchanged: hold drops demanding units, spike review crosses the week boundary, unlinked runs stay unclassified", () => {
  const p = plan("hm");
  const monday = pekiAddDays(pekiMondayOf(TODAY), 14);
  const { state, activities } = followed(p, pekiAddDays(monday, -1));
  // A very long unlinked run on Sunday: the single-run spike (rolling window) still reacts on Monday, the new week.
  const spikeActs = [...activities, act("spike", morning(pekiAddDays(monday, -1)), 200, 34)];
  const ctx = b2Context(state, spikeActs, at(monday), readinessAt(monday));
  assert.equal(ctx.loadSignal, "DISTANCE_SPIKE_REVIEW");
  assert.equal(calendarWeekRuns(spikeActs, monday, at(monday)).length, 0, "the calendar week itself is still empty");
  assert.ok(!ctx.executedHard.some((e) => e.id === "spike"));
  // Hold (pain): demanding units are dropped as before; no spacing proposal duplicates them.
  const hold = b2Context(state, activities, at(monday), { ...readinessAt(monday), complaints: "affects_running" });
  const rp = reductionPlan(state, hold);
  assert.equal(hold.safety.state, "hold");
  assert.ok(rp.proposals.some((x) => x.action === "drop" && x.reason === "RECOVERY_HOLD"));
  assert.ok(!rp.proposals.some((x) => SPACING.has(x.reason)), "a dropped unit is not reduced a second time");
  // Fatigue (very tired): every open demanding unit becomes easy (RECOVERY_REDUCE), before any spacing step.
  const tired = b2Context(state, activities, at(monday), { ...readinessAt(monday), recovery: "very_tired" });
  assert.equal(tired.safety.state, "reduced");
  assert.ok(reductionPlan(state, tired).proposals.filter((x) => x.action === "reduce").every((x) => x.reason === "RECOVERY_REDUCE"));
});

test("B3-8 stage 2: a revision may not add a demanding unit next to a unit actually run; reductions stay allowed", () => {
  const found = movedLongRun("hm") ?? movedLongRun("m");
  assert.ok(found);
  const { p, L, D } = found;
  const runDay = pekiAddDays(D.date, -1);
  const { state, activities } = followed(p, runDay, { move: new Map([[L.id, runDay]]) });
  const ctx = b2Context(state, activities, at(runDay), readinessAt(runDay));
  // Forge: an easy unit on the day after the executed long run is replaced by the same demanding template as D.
  const target = workoutsOf(state.plan).find((w) => w.status === "planned" && w.date === pekiAddDays(runDay, 1)) ?? D;
  const rev = state.plan.scientific.revision + 1;
  const g = buildWorkout({ id: "sci" + rev + "-" + target.date + "-x", date: target.date, week: target.week, templateId: D.scientific.templateId, variant: D.scientific.variant,
    status: "active", reasons: [], pace: state.plan.scientific.pace, profile: state.plan.profile });
  const next = structuredClone(state);
  for (const week of next.plan.weeks) week.workouts = week.workouts.map((w) => (w.id === target.id ? g : w));
  next.plan.scientific.revision = rev;
  next.plan.adjustments.push({ id: REVISION_PREFIX + "req-b3-forged", createdAt: at(runDay), reason: "forged", change: JSON.stringify({ revision: rev, engine: state.plan.engineVersion,
    scope: SCIENTIFIC_SCOPE_MARKER, rules: SCIENTIFIC_RULES_MARKER, before: [target], after: [g], readinessCheckIn: null }) });
  const linked = workoutsOf(state.plan).filter((w) => w.linkedActivityId).map((w) => w.id);
  assert.equal(validateScientificRevision(state, next, runDay, linked, ctx), "hard_day_conflict");
  // Control: the same forged revision while the long run was run on its planned Sunday is not refused for spacing.
  const control = followed(p, runDay);
  const cnext = structuredClone(next);
  for (const week of cnext.plan.weeks) week.workouts = week.workouts.map((w) => control.state.plan.weeks.flatMap((x) => x.workouts).find((x) => x.id === w.id && x.date <= runDay) ?? w);
  const clinked = workoutsOf(control.state.plan).filter((w) => w.linkedActivityId).map((w) => w.id);
  assert.notEqual(validateScientificRevision(control.state, cnext, runDay, clinked, b2Context(control.state, control.activities, at(runDay), readinessAt(runDay))), "hard_day_conflict");
  // The engine's own spacing reduction of D validates.
  const r = adaptScientificPlan({ state, activities, now: at(runDay), context: TEST_ONLY_CONTEXT, requestId: "b3-8", readiness: readinessAt(runDay) });
  assert.ok(r.preview);
  assert.equal(validateScientificRevision(state, r.preview.next, runDay, linked, ctx), null);
  assert.deepEqual(executedHardUnits(state.plan, activities, runDay).map((e) => e.id).includes(L.id), true);
});

test("B5-1 week 1: minutes already run in the current calendar week count against its budget (no compression, no extra units)", () => {
  for (const goal of GOALS) for (const trainingDays of [[1, 3, 5, 6], [0, 1, 2, 3, 4, 5, 6], [4, 6]]) {
    const base = observedBase();
    const pre = [...base, act("pre-mon", morning("2026-06-08"), 45), act("pre-tue", morning("2026-06-09"), 30)];
    const without = plan(goal, { trainingDays }, base), withRuns = plan(goal, { trainingDays }, pre);
    const weekly = withRuns.scientific.basis.weeklyMinutes;
    assert.equal(weekly, without.scientific.basis.weeklyMinutes, "the current week is not part of the basis");
    const week1 = (pl) => pl.weeks.find((w) => w.startsOn === pekiMondayOf(TODAY));
    const sum = (w) => w.workouts.filter((x) => x.kind !== "race").reduce((s, x) => s + minutesOf(x), 0);
    const w1 = week1(withRuns);
    assert.ok(75 + sum(w1) <= weekly * H.weeklyEnvelopeReviewRatio.value + 1e-9, `${goal} ${trainingDays}: ${75 + sum(w1)} > ${weekly * 1.05}`);
    assert.ok(sum(w1) <= sum(week1(without)), "week 1 never grows");
    assert.ok(w1.workouts.length <= week1(without).workouts.length, "no extra unit");
    assert.ok(w1.workouts.every((x) => x.date > TODAY && trainingDays.includes(weekday(x.date))), "only remaining training days");
    assert.equal(validatePlanInvariants(withRuns, TODAY), null);
    // Later weeks are unchanged.
    assert.deepEqual(withRuns.weeks.filter((w) => w.startsOn > TODAY), without.weeks.filter((w) => w.startsOn > TODAY));
  }
});

test("B5-2 missed days are not compensated: after a missed unit no proposal adds load", () => {
  for (const goal of GOALS) {
    const p = plan(goal);
    const t = pekiAddDays(pekiMondayOf(TODAY), 9);
    const { state, activities } = followed(p, t);
    const missed = workoutsOf(state.plan).filter((w) => w.date <= t && w.kind !== "race").at(-1);
    missed.status = "missed"; delete missed.linkedActivityId;
    const acts = activities.filter((a) => a.id !== "sim-" + missed.id);
    const r = adaptScientificPlan({ state, activities: acts, now: at(t), context: TEST_ONLY_CONTEXT, requestId: "b5-2-" + goal, readiness: readinessAt(t) });
    for (const x of r.proposals) assert.ok(["info", "reduce", "drop", "safety_overlay"].includes(x.action) || x.requiresConfirmation, `${goal}: ${x.action}`);
    assert.ok(!r.proposals.some((x) => x.action === "intro_quality" && x.date <= pekiAddDays(pekiMondayOf(t), 6) && x.reason === "WEEK_BUDGET_REVIEW"));
    if (r.preview) {
      const after = workoutsOf(r.preview.next.plan).filter((w) => w.date > t && w.date <= pekiAddDays(pekiMondayOf(t), 6)).reduce((s, w) => s + minutesOf(w), 0);
      const before = workoutsOf(state.plan).filter((w) => w.date > t && w.date <= pekiAddDays(pekiMondayOf(t), 6)).reduce((s, w) => s + minutesOf(w), 0);
      assert.ok(after <= before + H.longRunStepMinutes.value, goal + ": the rest of the week is not filled up");
    }
  }
});
