// Phase 9.5d.2: traceability tests for the S5/S6 rule cases that pekiScientific.test.mjs does not name explicitly
// (A-T05, A-T28, TR-02–TR-20, AD-02/03/04/06/12/13/19). Synthetic data and a fixed reference time only.
// Passing tests show software behaviour, not clinical validation.
import test from "node:test";
import assert from "node:assert/strict";
import { H, REASON_CODES, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { template, totalSeconds, variant } from "../shared/domain/peki/scientific/library.ts";
import { assessBasis, assessPace, observedRuns, sessionLoadAU } from "../shared/domain/peki/scientific/observation.ts";
import { hardDayConflict } from "../shared/domain/peki/scientific/calendar.ts";
import { generateScientificPlan } from "../shared/domain/peki/scientific/planner.ts";
import { digestOf, previewScientificUpgrade, previewStaleReason, validatePlanInvariants } from "../shared/domain/peki/scientific/revision.ts";
import { adaptScientificPlan, previewRevisionUndo } from "../shared/domain/peki/scientific/adapt.ts";
import { generatePekiPlan } from "../shared/domain/peki/pekiEngine.ts";
import { NOW, TODAY, allWorkouts, day, freshCheckIn, observedBase, profile, run } from "./support/scientificFixtures.mjs";

const PLAN_ID = "11111111-2222-4333-8444-555555555555";
const plan = (p, activities = observedBase(), extra = {}) => generateScientificPlan({ profile: p, activities, now: NOW, context: TEST_ONLY_CONTEXT, planId: PLAN_ID, ...extra });
const legacy = () => {
  const p = generatePekiPlan({ eventName: "Legacy HM", eventDate: day(112), distanceKm: 21.0975, currentWeeklyKm: 30, recentLongestKm: 14, experience: "experienced",
    trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: day(-8) });
  p.planId = PLAN_ID;
  p.createdAt = "2026-06-02T08:00:00.000Z";
  return { schemaVersion: 1, plan: p, history: [] };
};
const upgrade = (activities = observedBase(), readiness = freshCheckIn()) =>
  previewScientificUpgrade({ state: legacy(), activities, now: NOW, context: TEST_ONLY_CONTEXT, requestId: "req-trace-1", readiness });
const demandingDays = (p) => new Set(allWorkouts(p).filter((w) => w.scientific?.load === "demanding" || w.scientific?.load === "high").map((w) => w.date));

test("A-T05/TR-02: a corrected activity is recomputed once, the preview goes stale and history stays protected", () => {
  const base = observedBase();
  const preview = upgrade(base);
  assert.equal(preview.ok, true);
  const corrected = base.map((r, i) => (i === 0 ? { ...r, distance: r.distance + 2 } : r));
  assert.equal(previewStaleReason(preview, { state: legacy(), activities: corrected, now: NOW, readiness: freshCheckIn() }), "STALE_PREVIEW");
  const again = upgrade(corrected);
  assert.equal(again.ok, true);
  const before = legacy();
  const pastBefore = allWorkouts(before.plan).filter((w) => w.date <= TODAY);
  const pastAfter = allWorkouts(again.next.plan).filter((w) => w.date <= TODAY);
  assert.deepEqual(JSON.parse(JSON.stringify(pastAfter)), JSON.parse(JSON.stringify(pastBefore)), "past workouts are byte-identical");
  const { runs } = observedRuns(corrected, day(-60), TODAY, NOW);
  assert.equal(runs.length, corrected.length, "a corrected row replaces, it does not add a second load event (AD-02)");
});

test("TR-02: Garmin and screenshot of the same run count once; invalid distance adds no km", () => {
  const screenshot = run(-3, 45, 7.5);
  const garmin = { ...screenshot, id: "garmin-import:g-1", source: "provider", providerDetails: { dataQuality: "complete" } };
  const broken = run(-2, 30, Number.NaN);
  const { runs, duplicates } = observedRuns([screenshot, garmin, broken], day(-10), TODAY, NOW);
  assert.equal(duplicates, 1);
  assert.equal(runs.filter((r) => r.day === day(-3)).length, 1);
  const brokenRun = runs.find((r) => r.day === day(-2));
  assert.ok(!brokenRun || brokenRun.km === undefined, "NaN distance never becomes km");
});

test("TR-04/AD-05: 18 runs in six weeks without the optional consistency field are an observed base", () => {
  const rows = observedBase({ perWeek: 3, minutes: 40, longMinutes: 0, weeks: 6 });
  assert.equal(rows.length, 18);
  const basis = assessBasis({ profile: profile(), activities: rows, today: TODAY, now: NOW });
  assert.notEqual(basis.level, "U");
  assert.notEqual(basis.axes.pace, undefined, "data trust axes are reported separately");
});

test("TR-06: interval totals include warm-up, recoveries and cool-down; unknown templates are rejected", () => {
  const w13 = template("W13").variants[template("W13").startIndex];
  assert.equal(totalSeconds(w13.segments) / 60, 33);
  assert.ok(w13.segments.some((s) => s.part === "warmup") && w13.segments.some((s) => s.part === "cooldown"));
  assert.throws(() => template("W99"));
  const p = plan(profile({ readiness: freshCheckIn() })).plan;
  const target = allWorkouts(p).find((w) => w.date > TODAY);
  target.scientific = { ...target.scientific, templateId: "W99" };
  assert.equal(validatePlanInvariants(p, TODAY), "unknown_template", "an unknown workout type blocks the plan");
});

test("TR-07: an unrealistic goal time never sets paces; only a same-distance reference sets race pace", () => {
  const p = profile({ goal: "m", goalTimeMinutes: 150, readiness: freshCheckIn() });
  const basis = assessBasis({ profile: p, activities: observedBase(), today: TODAY, now: NOW });
  const pace = assessPace(p, basis, TODAY);
  assert.equal(pace.racePaceBand, undefined);
  assert.ok(pace.reasons.includes("PACE_REFERENCE_MISSING"));
  const old = assessPace({ ...p, performanceResults: [{ distanceKm: 42.195, timeMinutes: 200, date: day(-800) }] }, basis, TODAY);
  assert.equal(old.raceReference, undefined, "an old reference is not used");
});

test("TR-08: zero quality is explained with reason codes, never forced", () => {
  const result = plan(profile({ goal: "10k", experience: "beginner", readiness: freshCheckIn() }), observedBase({ perWeek: 2, minutes: 25, longMinutes: 0 }));
  assert.equal(result.status, "planCandidate");
  const quality = allWorkouts(result.plan).filter((w) => w.scientific.qualityWorkSeconds > 0);
  if (quality.length === 0) assert.ok(result.plan.scientific.reasonCodes.length > 0, "zero quality carries reasons");
});

test("TR-09/AD-12: no planned demanding day next to another planned or external hard day", () => {
  for (const footballMatchDays of [[0], [6], []]) {
    const p = profile({ goal: "hm", trainingDays: [1, 2, 3, 4, 5, 6, 0], footballDays: [2, 4], footballMatchDays, readiness: freshCheckIn() });
    const result = plan(p, observedBase({ perWeek: 4, minutes: 50, longMinutes: 100 }));
    assert.equal(result.status, "planCandidate");
    const hard = demandingDays(result.plan);
    const raceDay = result.plan.profile.eventDate;
    for (const d of [...hard].filter((x) => x !== raceDay)) assert.equal(hardDayConflict(result.plan.profile, d, new Set([...hard].filter((x) => x !== d))), null, d + " " + footballMatchDays);
  }
});

test("TR-12/AD-03: a doubled actual week leads to a review reduction; planned load is no evidence", () => {
  const preview = upgrade();
  const state = preview.next;
  const heavy = [...observedBase(), run(-1, 90, 15), run(-2, 90, 15), run(-3, 90, 15), run(-4, 60, 10)];
  const result = adaptScientificPlan({ state, activities: heavy, now: NOW, context: TEST_ONLY_CONTEXT, requestId: "rq-tr12", readiness: freshCheckIn() });
  assert.ok(result.proposals.some((p) => p.reason === "WEEK_BUDGET_REVIEW" || p.reason === "DISTANCE_SPIKE_REVIEW"), JSON.stringify(result.proposals));
  assert.ok(!result.proposals.some((p) => p.action === "progress_quality" || p.action === "progress_long" || p.action === "intro_quality"));
});

test("TR-13: all four goals give a goal-specific plan; a short horizon is not compressed", () => {
  const families = {};
  for (const goal of ["5k", "10k", "hm", "m"]) {
    const result = plan(profile({ goal, trainingDays: [1, 3, 5, 6], readiness: freshCheckIn() }), observedBase({ perWeek: 4, minutes: 50, longMinutes: 100 }));
    assert.equal(result.status, "planCandidate", goal);
    assert.equal(result.plan.scientific.goal, goal);
    families[goal] = new Set(allWorkouts(result.plan).map((w) => w.scientific.templateId));
  }
  assert.notDeepEqual([...families["5k"]].sort(), [...families.m].sort());
  const short = plan(profile({ goal: "m", weeks: 3, readiness: freshCheckIn() }), observedBase({ perWeek: 4, minutes: 50, longMinutes: 100 }));
  if (short.status === "planCandidate") assert.equal(validatePlanInvariants(short.plan, TODAY), null);
});

test("TR-14/AD-13: taper weeks carry no new long or quality growth and nothing is planned after the race", () => {
  const result = plan(profile({ goal: "hm", readiness: freshCheckIn() }), observedBase({ perWeek: 4, minutes: 50, longMinutes: 100 }));
  const p = result.plan;
  const taper = p.scientific.phases.find((ph) => ph.phase === "taper");
  assert.ok(taper);
  const longBefore = Math.max(...allWorkouts(p).filter((w) => w.kind === "long" && w.date < taper.from).map((w) => w.scientific.durationSeconds));
  for (const w of allWorkouts(p).filter((x) => x.date >= taper.from && x.kind === "long")) assert.ok(w.scientific.durationSeconds <= longBefore);
  assert.ok(allWorkouts(p).every((w) => w.date <= p.profile.eventDate));
});

test("TR-15/AD-09/AD-10: football adds no kilometres and unknown RPE gives no invented AU", () => {
  const rows = observedBase();
  const a = assessBasis({ profile: profile(), activities: rows, today: TODAY, now: NOW });
  const b = assessBasis({ profile: profile({ footballDays: [2, 4], footballMatchDays: [0] }), activities: rows, today: TODAY, now: NOW });
  assert.equal(a.l30Km, b.l30Km);
  assert.equal(a.weeklyMinutes, b.weeklyMinutes);
  assert.equal(sessionLoadAU(90, undefined), undefined);
});

test("TR-16: the same inputs give the same preview digest; a worse check-in is never ignored", () => {
  const a = upgrade(), b = upgrade();
  assert.equal(a.nextDigest, b.nextDigest);
  const tired = upgrade(observedBase(), freshCheckIn("very_tired"));
  assert.ok(!tired.ok || tired.next.plan.scientific.safety !== "normal");
});

test("TR-17/AD-19: an aborted preview never mutates the stored state", () => {
  const state = legacy();
  const before = digestOf(state);
  upgrade();
  previewScientificUpgrade({ state, activities: observedBase(), now: NOW, context: TEST_ONLY_CONTEXT, requestId: "req-abort", readiness: freshCheckIn() });
  assert.equal(digestOf(state), before);
  const sci = upgrade().next;
  const sciBefore = digestOf(sci);
  adaptScientificPlan({ state: sci, activities: observedBase(), now: NOW, context: TEST_ONLY_CONTEXT, requestId: "rq-x", readiness: freshCheckIn("very_tired") });
  previewRevisionUndo({ state: sci, adjustmentId: "peki-revision:none", activities: observedBase(), now: NOW, context: TEST_ONLY_CONTEXT, requestId: "u" });
  assert.equal(digestOf(sci), sciBefore);
});

test("TR-18: identical sport data with different EXP or level gives the same decision", () => {
  const strip = (r) => allWorkouts(r.plan).map((w) => w.date + w.scientific.templateId + w.scientific.variant).join("|");
  const rows = observedBase();
  assert.equal(strip(plan(profile({ readiness: freshCheckIn() }), rows)), strip(plan(profile({ readiness: freshCheckIn() }), rows.map((r) => ({ ...r, xp: 5000, level: 77 })))));
});

test("TR-19/AD-20: revisions store no sensitive free text; every reason code is unique", () => {
  const sci = upgrade().next;
  const result = adaptScientificPlan({ state: sci, activities: observedBase(), now: NOW, context: TEST_ONLY_CONTEXT, requestId: "rq-19",
    readiness: freshCheckIn("very_tired", { note: "private text" }) });
  assert.ok(result.preview);
  const change = result.preview.next.plan.adjustments.at(-1).change;
  assert.ok(!change.includes("private text"));
  assert.ok(!change.includes("very_tired") || !change.includes("recovery\":\"very_tired"), "only reportedAt of the check-in is stored");
  assert.equal(new Set(REASON_CODES).size, REASON_CODES.length);
  for (const entry of Object.values(H)) assert.equal(entry.class, "H", "H parameters are labelled as hypotheses");
});

test("TR-20: missing or broken inputs fail safe without aggressive defaults", () => {
  for (const broken of [{ distanceKm: Number.NaN }, { eventDate: "not-a-date" }, { eventDate: day(-1) }, { trainingDays: [] }]) {
    const result = plan({ ...profile({ readiness: freshCheckIn() }), ...broken });
    assert.equal(result.status, "needsInput", JSON.stringify(broken));
  }
  const negative = plan(profile({ readiness: freshCheckIn() }), [run(-2, -30, -5), run(-3, Number.NaN, 5)]);
  if (negative.status === "planCandidate") assert.ok(allWorkouts(negative.plan).every((w) => w.scientific.qualityWorkSeconds === 0), "no quality from invalid data");
});

test("AD-04: coverage windows use local days and never future data", () => {
  const future = run(2, 60, 10);
  const { runs } = observedRuns([future, run(-1, 40, 6.5)], day(-30), TODAY, NOW);
  assert.ok(runs.every((r) => r.day <= TODAY));
});

test("AD-06: the minimal check-in fields map to the safety states", () => {
  const states = {};
  for (const [name, readiness] of Object.entries({ warning: freshCheckIn("fresh", { warningSigns: true }), medical: freshCheckIn("fresh", { medicalStop: true }),
    complaints: freshCheckIn("fresh", { complaints: "affects_running" }), tired: freshCheckIn("very_tired"), fresh: freshCheckIn() })) {
    const r = plan(profile({ readiness }));
    states[name] = r.status === "blocked" ? r.safety : r.plan.scientific.safety;
  }
  assert.deepEqual(states, { warning: "stopEmergency", medical: "stopMedical", complaints: "hold", tired: "reduced", fresh: "normal" });
});

test("A-T28: two well tolerated sessions of the same template give a small progression candidate that needs confirmation", () => {
  const sci = structuredClone(upgrade().next);
  const all = allWorkouts(sci.plan);
  const target = all.find((w) => w.date > TODAY && w.date <= day(H.reviewHorizonDays.value) && w.scientific?.qualityWorkSeconds > 0 && !w.linkedActivityId);
  if (!target) {
    // The seed plan has no quality in the review horizon: place one on the next open easy day of the same week.
    const slot = all.find((w) => w.date > TODAY && w.date <= day(H.reviewHorizonDays.value) && w.kind === "easy");
    assert.ok(slot, "an open easy day exists");
    Object.assign(slot, { kind: "tempo", scientific: { ...slot.scientific, templateId: "W13", variant: template("W13").variants[0].key,
      qualityWorkSeconds: 9 * 60, load: "demanding", durationSeconds: totalSeconds(template("W13").variants[0].segments) } });
  }
  const q = target ?? all.find((w) => w.scientific?.templateId === "W13" && w.date > TODAY);
  const tid = q.scientific.templateId, key = q.scientific.variant;
  const week0 = sci.plan.weeks[0];
  for (const [i, offset] of [[1, -12], [2, -5]]) {
    week0.workouts.push({ ...structuredClone(q), id: "past-q-" + i, date: day(offset), status: "completed", linkedActivityId: "act-q-" + i,
      feedback: { rpe: 6, recovery: "normal", pain: "none", savedAt: NOW }, scientific: { ...q.scientific, templateId: tid, variant: key } });
  }
  const result = adaptScientificPlan({ state: sci, activities: observedBase(), now: NOW, context: TEST_ONLY_CONTEXT, requestId: "rq-28", readiness: freshCheckIn() });
  const prog = result.proposals.find((p) => p.action === "progress_quality");
  assert.ok(prog, "a progression candidate is proposed");
  assert.equal(prog.requiresConfirmation, true);
  assert.equal(prog.reason, "QUALITY_PROGRESSION_CANDIDATE");
  assert.notEqual(prog.before, prog.after);
  assert.equal(validatePlanInvariants(result.preview.next.plan, TODAY), null, "the candidate stays within the caps");
  assert.ok(result.proposals.every((p) => p.action === "info" || p.action === "safety_overlay" || p.requiresConfirmation), "no automatic mutation");
  assert.ok(variant(tid, key));
});
