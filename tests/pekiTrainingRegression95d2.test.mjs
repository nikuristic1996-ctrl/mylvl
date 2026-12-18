// Phase 9.5d.2 – active regression tests for PEKI engine 1.2.0. They replace the 9.5d.1 characterization tests
// (which pinned the 1.1.0 findings B1–B12) and assert the corrected behaviour. Synthetic profiles only.
import test from "node:test";
import assert from "node:assert/strict";
import { generatePekiPlan, isHardWorkout, PEKI_ENGINE_VERSION, trainingConfidenceBasis, workoutPaceZone } from "../shared/domain/peki/pekiEngine.ts";
import { segmentsDistanceKm, SESSION_META, SESSION_TYPES, sessionPaceZone, activeSegments } from "../shared/domain/peki/pekiWorkoutLibrary.ts";
import { deriveObservedTraining } from "../shared/domain/peki/pekiObservedTraining.ts";
import { AUDIT_SCENARIOS, BEFORE_1_1_0, summarizePlan } from "./tools/peki-plan-audit.mjs";

const scenario = (id) => AUDIT_SCENARIOS.find((entry) => entry.id === id).input;
const plan = (id) => generatePekiPlan(scenario(id));
const summary = (id) => summarizePlan(plan(id));
const dayNumber = (iso) => Math.round(Date.parse(iso + "T00:00:00Z") / 86_400_000);
const LONG_CAP = { 5: 14, 10: 18, 21.0975: 24, 42.195: 32 };
const workoutsOf = (p) => p.weeks.flatMap((week) => week.workouts);

/** Invariants every 1.2.0 plan must satisfy, whatever the distance, level or schedule. */
function assertPlanInvariants(p, label) {
  const all = workoutsOf(p);
  assert.equal(p.engineVersion, "1.2.0", label);
  // Hard sessions (quality, long, race) are never on consecutive days, week boundaries included.
  const hard = all.filter(isHardWorkout).map((workout) => dayNumber(workout.date)).sort((a, b) => a - b);
  hard.forEach((day, index) => { if (index) assert.ok(day - hard[index - 1] >= 2, `${label}: hard sessions on consecutive days`); });
  // No two workouts on one day, nothing after the event, the race is the last workout.
  assert.equal(new Set(all.map((workout) => workout.date)).size, all.length, `${label}: one workout per day`);
  assert.ok(all.every((workout) => workout.date <= p.profile.eventDate), `${label}: nothing after the event`);
  // Session structure: segments add up to the distance and the coarse kind matches the session type.
  for (const workout of all.filter((item) => item.session)) {
    assert.equal(workout.kind, SESSION_META[workout.session].kind, `${label}: kind of ${workout.session}`);
    if (workout.segments) assert.ok(Math.abs(segmentsDistanceKm(workout.segments) - workout.distanceKm) <= 0.05, `${label}: segment sum of ${workout.session}`);
    assert.match(workout.effort, /RPE/, `${label}: effort cue`);
  }
  // Long runs stay under the distance cap; week-to-week growth at most 10 %.
  const cap = LONG_CAP[p.profile.distanceKm] * (p.profile.experience === "beginner" ? 0.85 : 1);
  const longs = p.weeks.map((week) => week.workouts.find((workout) => workout.kind === "long")?.distanceKm ?? null);
  longs.forEach((km, index) => {
    if (km !== null) assert.ok(km <= cap + 0.05, `${label}: long run ${km} above cap ${cap}`);
    if (index && km !== null && longs[index - 1] !== null) assert.ok(km <= longs[index - 1] * 1.1 + 0.11, `${label}: long run jump ${longs[index - 1]} → ${km}`);
  });
  // Weekly volume (from the first full week) grows at most +10 % or +2 km over the largest earlier week.
  const km = p.weeks.map((week) => week.plannedKm);
  for (let index = 2; index < km.length - 1; index++) {
    const previous = Math.max(...km.slice(1, index));
    assert.ok(km[index] <= Math.max(previous * 1.1, previous + 2) + 0.5, `${label}: weekly jump to ${km[index]} after ${previous}`);
  }
  // No long run or quality session directly before the race.
  const race = dayNumber(p.profile.eventDate);
  for (const workout of all) {
    const before = race - dayNumber(workout.date);
    if (workout.kind === "quality") assert.ok(before >= 3, `${label}: quality ${before} days before the race`);
    if (workout.kind === "long") assert.ok(before >= 4, `${label}: long run ${before} days before the race`);
  }
}

test("engine version is 1.2.0", () => assert.equal(PEKI_ENGINE_VERSION, "1.2.0"));

test("every audit scenario satisfies the plan invariants", () => {
  for (const { id, input } of AUDIT_SCENARIOS) assertPlanInvariants(generatePekiPlan(input), id);
});

test("matrix: all distances, levels and schedules satisfy the plan invariants", () => {
  const today = "2026-12-15";
  for (const distanceKm of [5, 10, 21.0975, 42.195]) for (const [experience, weekly, longest] of [["beginner", 12, 6], ["experienced", 35, 15], ["pro", 70, 28]]) {
    for (const trainingDays of [[1, 3, 5, 6], [2, 4, 6, 0], [1, 2, 3, 4, 6, 0], [1, 4, 6]]) for (const weeks of [8, 16, 24]) {
      const eventDate = new Date(Date.parse(today) + weeks * 7 * 86_400_000).toISOString().slice(0, 10);
      const label = `${distanceKm}/${experience}/${trainingDays.join("")}/${weeks}w`;
      assertPlanInvariants(generatePekiPlan({ eventName: "Matrix", eventDate, distanceKm, experience, currentWeeklyKm: weekly, recentLongestKm: longest,
        recentConsistencyWeeks: 10, trainingDays, footballDays: [], today }), label);
    }
  }
});

test("B1/B2 fixed: an empty consistency field no longer blocks quality when recorded history is sufficient", () => {
  const s = summary("po-marathon");
  assert.equal(BEFORE_1_1_0["po-marathon"].quality, 0);
  assert.equal(s.confidence, "moderate");
  assert.equal(s.confidenceSource, "observed");
  assert.ok(s.kinds.quality >= 10, "structured quality sessions are planned");
  assert.equal(s.qualityAfterLong, 0, "no quality session the day after the long run (was 17 in 1.1.0)");
  for (const type of ["fartlek", "threshold", "race_pace", "long_with_tempo"]) assert.ok(s.sessions[type] > 0, type);
});

test("no PO special case: the same inputs under another name and dates give the same structure", () => {
  const input = scenario("po-marathon");
  const renamed = generatePekiPlan({ ...input, eventName: "Anyone", goalTimeMinutes: undefined });
  assert.deepEqual(summarizePlan(renamed).sessions, summary("po-marathon").sessions);
  assert.deepEqual(summarizePlan(renamed).weeklyKm, summary("po-marathon").weeklyKm);
});

test("missing data stays cautious: no history and no observed runs keep limited confidence and no quality", () => {
  const s = summary("beginner-10k");
  assert.equal(s.confidence, "limited");
  assert.equal(s.confidenceSource, "none");
  assert.equal(s.kinds.quality, 0);
  const cold = summary("missing-data");
  assert.equal(cold.kinds.quality, 0);
  assert.equal(cold.calculatedPeakKm, 0, "no volume is invented");
});

test("confidence basis: observed, self-reported, combined and contradictory histories", () => {
  const observed = (weeklyKm, runCount, distinctWeeks, consistentWeeks) => ({ weeklyKm, longestKm: 10, runCount, distinctWeeks, asOf: "2026-12-15", quality: "trusted", consistentWeeks });
  assert.deepEqual(trainingConfidenceBasis({ currentWeeklyKm: 30 }, undefined), { source: "none", conflict: false });
  assert.equal(trainingConfidenceBasis({ currentWeeklyKm: 30 }, observed(29, 18, 6, 6)).usedWeeks, 6);
  assert.equal(trainingConfidenceBasis({ currentWeeklyKm: 30 }, observed(29, 18, 6)).usedWeeks, 6, "without consistentWeeks: distinct weeks, at most half the runs");
  assert.equal(trainingConfidenceBasis({ currentWeeklyKm: 30 }, observed(29, 6, 6)).usedWeeks, 3);
  const combined = trainingConfidenceBasis({ currentWeeklyKm: 30, recentConsistencyWeeks: 10 }, observed(29, 18, 6, 6));
  assert.deepEqual([combined.source, combined.usedWeeks, combined.conflict], ["combined", 10, false]);
  const conflict = trainingConfidenceBasis({ currentWeeklyKm: 60, recentConsistencyWeeks: 12 }, observed(20, 18, 6, 6));
  assert.deepEqual([conflict.source, conflict.usedWeeks, conflict.conflict], ["combined", 6, true], "contradiction: the smaller week count is used");
  const onlyObservedConflict = trainingConfidenceBasis({ currentWeeklyKm: 60 }, observed(20, 24, 6, 10));
  assert.equal(onlyObservedConflict.usedWeeks, 5);
});

test("recorded consistent weeks count only completed past weeks", () => {
  const run = (id, date, distance = 6) => ({ id, date: date + "T07:00:00Z", type: "running", distance, duration: 36, source: "manual", validationStatus: "user_confirmed", demo: false });
  const runs = [];
  for (let week = 1; week <= 6; week++) {
    const monday = new Date(Date.parse("2026-12-14") - week * 7 * 86_400_000).toISOString().slice(0, 10);
    runs.push(run(`a${week}`, monday), run(`b${week}`, new Date(Date.parse(monday) + 2 * 86_400_000).toISOString().slice(0, 10)));
  }
  // Two runs in the current week (Monday 14th and today) must not count as a completed consistent week.
  runs.push(run("c1", "2026-12-14"), run("c2", "2026-12-16"));
  const observed = deriveObservedTraining(runs, "2026-12-16");
  assert.equal(observed.consistentWeeks, 6);
  assert.equal(deriveObservedTraining(runs.slice(0, 2), "2026-12-16"), undefined, "too little history stays undefined");
});

test("B3 fixed: phase-dependent stimuli, progression and taper", () => {
  const p = generatePekiPlan(scenario("experienced-hm"));
  const byPhase = {};
  for (const week of p.weeks) for (const workout of week.workouts.filter((item) => item.kind === "quality")) (byPhase[week.phase] ??= new Set()).add(workout.session);
  assert.ok(!byPhase.base || [...byPhase.base].every((type) => ["fartlek", "tempo_run", "progression"].includes(type)), "base: gentle stimuli");
  assert.ok(byPhase.specific.has("race_pace") || byPhase.peak.has("race_pace"), "specific/peak: race pace");
  assert.equal(p.weeks[0].workouts.some((workout) => workout.kind === "quality"), false, "first plan week: no quality");
  for (const week of p.weeks.filter((item) => item.objective.startsWith("Recovery week"))) {
    assert.equal(week.workouts.some((workout) => workout.kind === "quality"), false, "recovery weeks: no quality");
  }
  const taper = p.weeks.filter((week) => week.phase === "taper").map((week) => week.plannedKm);
  const peak = Math.max(...p.weeks.filter((week) => week.phase !== "taper" && week.phase !== "race").map((week) => week.plannedKm));
  assert.ok(taper.every((km, index) => km < (index ? taper[index - 1] : peak)), "taper volume decreases");
  // Threshold repeats progress over the plan (more or longer repeats).
  const threshold = workoutsOf(p).filter((workout) => workout.session === "threshold").map((workout) => segmentsDistanceKm(workout.segments.filter((segment) => segment.part === "work")));
  if (threshold.length >= 2) assert.ok(threshold.at(-1) >= threshold[0]);
});

test("B7 fixed: absolute long-run cap and realistic peak for high-volume runners", () => {
  const s = summary("advanced-marathon");
  assert.ok(s.longRunKm.max <= 32);
  assert.ok(s.calculatedPeakKm < BEFORE_1_1_0["advanced-marathon"].peak);
  assert.ok(s.sessions.recovery > 0, "six run days use recovery runs after demanding days");
});

test("available days limit volume instead of producing overly long easy runs", () => {
  const p = generatePekiPlan({ eventName: "Few days", eventDate: "2027-04-18", distanceKm: 42.195, experience: "pro", currentWeeklyKm: 90, recentLongestKm: 28,
    recentConsistencyWeeks: 10, trainingDays: [1, 4, 6], footballDays: [], today: "2026-12-15" });
  const easy = workoutsOf(p).filter((workout) => workout.kind === "easy");
  assert.ok(easy.every((workout) => workout.distanceKm <= 16), "easy runs stay at most about 90 minutes");
  assert.ok(p.warnings.some((warning) => warning.startsWith("Your available run days limit the weekly distance")));
  assertPlanInvariants(p, "few days");
});

test("B5/B6 fixed: pain or very tired recovery gives a protective plan without intensity", () => {
  const p = plan("tired-pain");
  const all = workoutsOf(p);
  assert.equal(all.filter((workout) => workout.kind === "quality").length, 0);
  assert.ok(!all.some((workout) => workout.session === "strides" || workout.session === "long_with_tempo"), "strides and race-pace long runs are not automatically safe");
  assert.equal(p.loadAssessment.intensityLevel, "none");
  const longs = all.filter((workout) => workout.kind === "long").map((workout) => workout.distanceKm);
  assert.ok(longs.every((km) => km <= longs[0] + 0.05), "long runs never grow beyond the first protective long run");
  assert.ok(Math.max(...p.weeks.slice(0, -1).map((week) => week.plannedKm)) <= p.profile.currentWeeklyKm, "volume stays below the recent level");
  assert.ok(p.warnings.some((warning) => warning.startsWith("Protective plan")));
  assert.ok(p.weeks.slice(0, -1).every((week) => week.objective.startsWith("Protective week") || week.phase === "taper"));
});

test("often tired recovery limits intensity to strides and occasional progression runs", () => {
  const p = generatePekiPlan({ ...scenario("experienced-hm"), recoveryBaseline: "tired" });
  const quality = new Set(workoutsOf(p).filter((workout) => workout.kind === "quality").map((workout) => workout.session));
  assert.ok([...quality].every((type) => type === "progression"), [...quality].join());
  assert.equal(p.loadAssessment.intensityLevel, "light");
});

test("football days: no quality session next to football and a clear note when no slot is left", () => {
  const p = plan("football-hm");
  const football = new Set(p.profile.footballDays);
  for (const workout of workoutsOf(p).filter((item) => item.kind === "quality")) {
    const weekday = new Date(workout.date + "T00:00:00Z").getUTCDay();
    assert.ok(!football.has((weekday + 1) % 7) && !football.has((weekday + 6) % 7), "quality next to football");
  }
  assert.ok(p.warnings.some((warning) => warning.startsWith("Your available days leave no easy day")));
  const freer = generatePekiPlan({ ...scenario("football-hm"), footballDays: [3], trainingDays: [1, 4, 6, 0] });
  assertPlanInvariants(freer, "football Wednesday");
});

test("every session type maps to a pace zone (fartlek effort-only) and old kinds keep their zone", () => {
  const expected = { easy: "easy", recovery: "recovery", long: "long", strides: "easy", threshold: "tempo", tempo_run: "tempo", intervals: "interval",
    fartlek: null, progression: "easy", race_pace: "race", long_with_tempo: "long" };
  for (const type of SESSION_TYPES) assert.equal(sessionPaceZone(type), expected[type], type);
  assert.equal(workoutPaceZone({ kind: "quality" }), "tempo");
  assert.equal(workoutPaceZone({ kind: "easy" }), "easy");
  assert.equal(workoutPaceZone({ kind: "long" }), "long");
  assert.equal(workoutPaceZone({ kind: "race" }), null);
  assert.equal(workoutPaceZone({ kind: "quality", session: "intervals", effort: "Rest and reassess; no diagnosis." }), "easy");
});

test("adapted sessions fall back to easy running instead of showing an outdated structure", () => {
  const session = workoutsOf(plan("experienced-hm")).find((workout) => workout.session === "threshold");
  assert.ok(activeSegments(session));
  assert.equal(activeSegments({ ...session, distanceKm: session.distanceKm * 0.8 }), null, "shortened by an adaptation");
  assert.equal(activeSegments({ ...session, effort: "Easy conversational effort; consider the recorded football session." }), null, "turned into easy running");
});

test("quality sessions carry a complete structure: warm-up, work, recovery and cool-down", () => {
  for (const workout of workoutsOf(plan("experienced-hm")).filter((item) => ["threshold", "intervals", "race_pace"].includes(item.session))) {
    const parts = workout.segments.map((segment) => segment.part);
    assert.equal(parts[0], "warmup");
    assert.equal(parts.at(-1), "cooldown");
    assert.ok(parts.includes("work"));
    const work = workout.segments.find((segment) => segment.part === "work");
    if ((work.repetitions ?? 1) > 1) assert.ok(parts.includes("recovery"), workout.session);
  }
});
