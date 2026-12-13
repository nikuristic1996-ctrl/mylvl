import assert from "node:assert/strict";
import test from "node:test";
import { adjacentCalendarWeek, generatePekiPlan, normalizePlanCalendar, selectCalendarWeek, weekCalendar, weeklySummary } from "../shared/domain/peki/pekiEngine.ts";

const makeWorkout = (id, date, distanceKm, status = "planned", extra = {}) => ({
  id, date, week: Number(id.match(/w(\\d+)/)?.[1] ?? 1), kind: "easy", title: id, distanceKm,
  structure: "easy", effort: "easy", purpose: "training", status, ...extra,
});
const legacy = [
  { number: 1, startsOn: "2026-11-29", endsOn: "2026-12-05", phase: "build", plannedKm: 30, objective: "Legacy week one", workouts: [
    makeWorkout("w1-2026-11-29-easy", "2026-11-29", 6),
    makeWorkout("w1-2026-11-30-quality", "2026-11-30", 6),
    makeWorkout("w1-2026-12-01-easy", "2026-12-01", 6),
    makeWorkout("w1-2026-12-03-long", "2026-12-03", 12),
  ] },
  { number: 2, startsOn: "2026-12-06", endsOn: "2026-12-12", phase: "build", plannedKm: 30, objective: "Legacy week two", workouts: [
    makeWorkout("w2-2026-12-06-easy", "2026-12-06", 6),
    makeWorkout("w2-2026-12-10-long", "2026-12-10", 12),
  ] },
];
const ids = (weeks) => weeks.flatMap((week) => week.workouts.map((item) => item.id));

test("production legacy plan displays Nov 30, Dec 1 and Dec 3 on the correct Monday-Sunday dates", () => {
  const normalized = normalizePlanCalendar(legacy);
  assert.deepEqual([normalized[0].startsOn, normalized[0].endsOn], ["2026-11-23", "2026-11-29"]);
  assert.deepEqual(normalized[0].workouts.map((item) => item.date), ["2026-11-29"]);
  assert.deepEqual([normalized[1].startsOn, normalized[1].endsOn], ["2026-11-30", "2026-12-06"]);
  assert.deepEqual(normalized[1].workouts.map((item) => item.date), ["2026-11-30", "2026-12-01", "2026-12-03", "2026-12-06"]);
  assert.deepEqual([normalized[0].plannedKm, normalized[1].plannedKm], [6, 30]);
  assert.equal(ids(normalized).length, ids(legacy).length);
});

test("legacy arbitrary weekday buckets are regrouped by date without mutating stored records", () => {
  const source = [{ ...legacy[0], startsOn: "2026-12-02", endsOn: "2026-12-08", workouts: [
    makeWorkout("legacy-a", "2026-12-03", 5, "completed", { linkedActivityId: "activity-a", feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: "2026-12-03T18:00:00Z" } }),
    makeWorkout("legacy-b", "2026-12-08", 8, "missed"),
  ] }];
  const before = structuredClone(source);
  const normalized = normalizePlanCalendar(source);
  assert.deepEqual(normalized.map((week) => [week.startsOn, week.endsOn]), [["2026-11-30", "2026-12-06"], ["2026-12-07", "2026-12-13"]]);
  assert.equal(normalized[0].workouts[0].id, "legacy-a");
  assert.equal(normalized[0].workouts[0].status, "completed");
  assert.equal(normalized[0].workouts[0].linkedActivityId, "activity-a");
  assert.deepEqual(normalized[0].workouts[0].feedback, source[0].workouts[0].feedback);
  assert.equal(normalized[1].workouts[0].date, "2026-12-08");
  assert.deepEqual(source, before);
});

test("new Monday-Sunday plans remain intact and every workout appears exactly once", () => {
  const plan = generatePekiPlan({
    eventName: "New year race", eventDate: "2027-01-20", distanceKm: 10, currentWeeklyKm: 20, recentLongestKm: 10,
    experience: "experienced", trainingDays: [1, 3, 5], footballDays: [], longRunDay: 5, today: "2026-12-21",
  });
  const normalized = normalizePlanCalendar(plan.weeks);
  assert.deepEqual([normalized[0].startsOn, normalized.at(-1).startsOn, normalized.at(-1).endsOn], ["2026-12-21", "2027-01-18", "2027-01-24"]);
  assert.deepEqual(ids(normalized).sort(), ids(plan.weeks).sort());
  assert.equal(new Set(ids(normalized)).size, ids(normalized).length);
  assert.ok(normalized.every((week) => week.workouts.every((item) => item.date >= week.startsOn && item.date <= week.endsOn)));
});

test("workouts crossing legacy week boundaries stay on their date with duplicate IDs shown once", () => {
  const source = [
    { ...legacy[0], startsOn: "2026-11-28", endsOn: "2026-12-04", workouts: [makeWorkout("sat", "2026-11-28", 4), makeWorkout("sun", "2026-11-29", 5), makeWorkout("mon", "2026-11-30", 6)] },
    { ...legacy[1], startsOn: "2026-12-05", endsOn: "2026-12-11", workouts: [makeWorkout("mon", "2026-11-30", 6), makeWorkout("tue", "2026-12-01", 7), makeWorkout("fri", "2026-12-04", 8)] },
  ];
  const normalized = normalizePlanCalendar(source);
  assert.deepEqual(ids(normalized).sort(), ["fri", "mon", "sat", "sun", "tue"]);
  assert.equal(normalized.flatMap((week) => week.workouts).filter((item) => item.id === "mon").length, 1);
  assert.deepEqual(normalized.flatMap((week) => week.workouts).map((item) => item.date), ["2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-04"]);
});

test("weekly mileage and completion summary use actual displayed dates rather than stored week numbers", () => {
  const visible = normalizePlanCalendar(legacy)[1];
  const records = visible.workouts.map((item, index) => ({ ...item, status: index < 2 ? "completed" : item.status }));
  const summary = weeklySummary(visible, records);
  assert.deepEqual([summary.plannedSessions, summary.completedSessions, summary.plannedKm, summary.completedKm], [4, 2, 30, 12]);
});

test("current-week selection, navigation and year transition align to calendar Mondays", () => {
  const normalized = normalizePlanCalendar(legacy);
  const current = selectCalendarWeek(normalized, "2026-12-02");
  assert.equal(current?.startsOn, "2026-11-30");
  assert.equal(adjacentCalendarWeek(normalized, current.number, -1)?.startsOn, "2026-11-23");
  assert.equal(adjacentCalendarWeek(normalized, current.number, 1)?.startsOn, "2026-12-07");
  const acrossYear = normalizePlanCalendar([{ ...legacy[0], startsOn: "2026-12-30", endsOn: "2027-01-05", workouts: [
    makeWorkout("year-a", "2026-12-31", 5), makeWorkout("year-b", "2027-01-01", 6),
  ] }]);
  assert.deepEqual([acrossYear[0].startsOn, acrossYear[0].endsOn], ["2026-12-28", "2027-01-03"]);
  assert.deepEqual(weekCalendar(acrossYear[0]).map((day) => day.date), ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
});

test("partial start, midweek race, completed and linked workout data are preserved", () => {
  const plan = generatePekiPlan({
    eventName: "Midweek event", eventDate: "2027-04-14", distanceKm: 10, currentWeeklyKm: 20, recentLongestKm: 10,
    experience: "experienced", trainingDays: [1, 3, 5], footballDays: [], longRunDay: 5, today: "2026-11-25",
  });
  const last = normalizePlanCalendar(plan.weeks).at(-1);
  assert.deepEqual([last.startsOn, last.endsOn], ["2027-04-12", "2027-04-18"]);
  assert.ok(last.workouts.some((item) => item.kind === "race" && item.date === "2027-04-14"));
  assert.deepEqual(weekCalendar(last).filter((day) => day.boundary === "after").map((day) => day.date), ["2027-04-15", "2027-04-16", "2027-04-17", "2027-04-18"]);
  const linked = normalizePlanCalendar([{ ...legacy[0], workouts: [makeWorkout("done", "2026-12-01", 7, "completed", { linkedActivityId: "existing-run" })] }]);
  assert.equal(linked.flatMap((week) => week.workouts).find((item) => item.id === "done")?.linkedActivityId, "existing-run");
});

test("calendar normalization leaves plan history unchanged", () => {
  const state = { plan: { weeks: structuredClone(legacy) }, history: [{ marker: "old plan" }] };
  const before = structuredClone(state);
  normalizePlanCalendar(state.plan.weeks);
  assert.deepEqual(state, before);
});
