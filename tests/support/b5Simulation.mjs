// B-5 budget simulation (reproducible): fixed synthetic inputs, independent budget checks, no randomness.
//
// For each case a plan is generated on a fixed day and the minutes already completed in the current calendar week
// (Monday–today, Europe/Zurich) are checked together with the planned minutes against the valid budget:
//   - calendar week containing today, non-taper: completed + planned ≤ weekly basis × H.weeklyEnvelopeReviewRatio;
//   - calendar week containing today, taper/transition: completed + planned ≤ prorated budget of all its days before the
//     race × the same ratio, and on its taper days completed + planned ≤ the date-exact taper budget of those days (F6);
//   - taper phase from the current week on (all weeks until the race): completed taper minutes + planned ≤ phase budget.
// Further checks: no demanding units on consecutive days, week 1 never has more units or a longer unit than later
// weeks (outside taper weeks, where later weeks are smaller by design), the race is kept. Only existing parameters are read (H.weeklyEnvelopeReviewRatio, H.taper via taperDayFactor).
//
// Run: node --experimental-strip-types tests/tools/peki-b5-simulation.mjs          (prints the summary)
//      node --experimental-strip-types tests/tools/peki-b5-simulation.mjs --write  (rewrites the fixture)
import { generateScientificPlan, goalKey, taperDayFactor } from "../../shared/domain/peki/scientific/planner.ts";
import { H, TEST_ONLY_CONTEXT } from "../../shared/domain/peki/scientific/config.ts";
import { isDemanding } from "../../shared/domain/peki/scientific/protection.ts";
import { pekiAddDays, pekiMondayOf } from "../../shared/domain/peki/pekiRunEligibility.ts";

export const B5_REFERENCE_MONDAY = "2026-06-08";
export const B5_GOALS = ["5k", "10k", "hm", "m"];
export const B5_EXPERIENCE = ["beginner", "regular", "experienced"];
export const B5_TRAINING_DAYS = [[1, 3, 5, 6], [0, 1, 2, 3, 4, 5, 6], [2, 4, 6]];
const DISTANCE = { "5k": 5, "10k": 10, hm: 21.0975, m: 42.195 };
const EVENT_WEEKS = { "5k": 10, "10k": 12, hm: 16, m: 20 };
const DAY_NAMES = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const PLAN_ID = "11111111-2222-4333-8444-555555555555";
const EPS = 1e-6;

const weekday = (d) => new Date(d + "T00:00:00Z").getUTCDay();
const dayDiff = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
const act = (id, day, minutes) => ({ id, type: "running", date: day + "T05:00:00.000Z", duration: minutes, distance: Math.round(minutes / 6 * 10) / 10,
  source: "screenshot", validationStatus: "user_confirmed" });
const minutesOf = (w) => w.scientific.durationSeconds / 60;
const round = (x) => Math.round(x * 100) / 100;

/** Four observed weeks relative to today (rolling, as in the original diagnosis): 3 × 40 min + 75 min long run. */
function rollingHistory(today, tag) {
  const rows = [];
  for (let wk = 0; wk < 4; wk += 1) {
    const b = -(1 + wk * 7);
    for (let i = 0; i < 3; i += 1) rows.push(act(`${tag}-${wk}-${i}`, pekiAddDays(today, b - i * 2), 40));
    rows.push(act(`${tag}-${wk}-L`, pekiAddDays(today, b - 6), 75));
  }
  return rows;
}
/** Four complete calendar weeks of 30/30/30/75 min (Mon, Tue, Wed, Sun) plus, optionally, 30 min every day of the current week up to today. */
function calendarHistory(today, tag, currentDaily) {
  const monday = pekiMondayOf(today), rows = [];
  for (let wk = 1; wk <= 4; wk += 1) for (const [i, m] of [[0, 30], [1, 30], [2, 30], [6, 75]]) rows.push(act(`${tag}-${wk}-${i}`, pekiAddDays(monday, -7 * wk + i), m));
  if (currentDaily) for (let d = monday; d <= today; d = pekiAddDays(d, 1)) rows.push(act(`${tag}-c-${d}`, d, currentDaily));
  return rows;
}

/** The fixed case list (inputs only). */
export function b5Cases() {
  const cases = [];
  for (let shift = 0; shift < 7; shift += 1) {
    const today = pekiAddDays(B5_REFERENCE_MONDAY, shift);
    for (const goal of B5_GOALS) for (const experience of B5_EXPERIENCE) for (const td of B5_TRAINING_DAYS) {
      // S-1: the original 252-plan diagnosis (rolling history; runs of the current week come from that history).
      cases.push({ set: "rolling", today, goal, experience, trainingDays: td, eventDate: pekiAddDays(today, 7 * EVENT_WEEKS[goal]), history: ["rolling"] });
      // S-2: Codex case A family – 30 min every day of the current week up to today (budget used up or exceeded).
      cases.push({ set: "week-filled", today, goal, experience, trainingDays: td, eventDate: pekiAddDays(today, 7 * EVENT_WEEKS[goal]), history: ["calendar", 30] });
    }
    // S-3: taper and turn of the week – race 3, 6, 9 or 13 days ahead; Codex case B family (60 min run today).
    for (const goal of B5_GOALS) for (const raceIn of [3, 6, 9, 13]) for (const td of [[1, 3, 4, 5, 6], [0, 1, 2, 3, 4, 5, 6]]) for (const runToday of [0, 60]) {
      cases.push({ set: "taper", today, goal, experience: "experienced", trainingDays: td, eventDate: pekiAddDays(today, raceIn), history: ["calendar", 0], runToday });
    }
  }
  return cases;
}

function activitiesOf(c, index) {
  const tag = "b5-" + index;
  const rows = c.history[0] === "rolling" ? rollingHistory(c.today, tag) : calendarHistory(c.today, tag, c.history[1]);
  if (c.runToday) rows.push(act(tag + "-today", c.today, c.runToday));
  return rows;
}

/** Evaluates one case: generated plan and the independent budget checks. */
export function evaluateB5Case(c, index) {
  const activities = activitiesOf(c, index);
  const now = c.today + "T18:00:00.000Z";
  const profile = { eventName: "B5 " + c.goal, eventDate: c.eventDate, distanceKm: DISTANCE[c.goal], currentWeeklyKm: 0, recentLongestKm: 0, experience: c.experience,
    trainingDays: c.trainingDays, footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [],
    readiness: { reportedAt: c.today + "T06:00:00.000Z", recovery: "fresh", complaints: "none" } };
  const r = generateScientificPlan({ profile, activities, now, context: TEST_ONLY_CONTEXT, planId: PLAN_ID });
  const id = [c.set, DAY_NAMES[(weekday(c.today) + 6) % 7], c.goal, c.experience, c.trainingDays.join(""), dayDiff(c.today, c.eventDate), c.runToday ?? 0].join("|");
  if (r.status !== "planCandidate") return { id, status: r.status };
  const plan = r.plan, weekly = plan.scientific.basis.weeklyMinutes, goal = goalKey(plan.profile.distanceKm);
  const monday = pekiMondayOf(c.today), sunday = pekiAddDays(monday, 6), race = plan.profile.eventDate;
  const done = activities.filter((a) => a.date.slice(0, 10) >= monday && a.date.slice(0, 10) <= c.today && Date.parse(a.date) <= Date.parse(now));
  const doneMin = done.reduce((s, a) => s + a.duration, 0);
  const all = plan.weeks.flatMap((w) => w.workouts);
  const training = all.filter((w) => w.kind !== "race");
  const inWeek = training.filter((w) => w.date >= monday && w.date <= sunday);
  const plannedWeek = inWeek.reduce((s, w) => s + minutesOf(w), 0);
  const taperFrom = pekiAddDays(race, -H.taper.value[goal].days);
  const ratio = H.weeklyEnvelopeReviewRatio.value;
  const dayBudget = (d) => weekly / 7 * taperDayFactor(goal, dayDiff(d, race));
  const weekDays = Array.from({ length: 7 }, (_, i) => pekiAddDays(monday, i)).filter((d) => d < race);
  const taperWeek = weekDays.some((d) => d >= taperFrom);
  const weekBudget = taperWeek ? weekDays.reduce((s, d) => s + dayBudget(d), 0) * ratio : weekly * ratio;
  const taperDaysWeek = weekDays.filter((d) => d >= taperFrom);
  const taperWeekBudget = taperDaysWeek.reduce((s, d) => s + dayBudget(d), 0);
  const doneOn = (list) => done.filter((a) => list.includes(a.date.slice(0, 10))).reduce((s, a) => s + a.duration, 0);
  const plannedOn = (list) => training.filter((w) => list.includes(w.date)).reduce((s, w) => s + minutesOf(w), 0);
  // Taper phase from the current week on: every taper day from max(taperFrom, monday) until the race.
  const phaseDays = [];
  for (let d = taperFrom > monday ? taperFrom : monday; d < race; d = pekiAddDays(d, 1)) phaseDays.push(d);
  const phaseBudget = phaseDays.reduce((s, d) => s + dayBudget(d), 0);
  const weekTotal = doneMin + plannedWeek;
  const taperWeekTotal = doneOn(taperDaysWeek) + plannedOn(taperDaysWeek);
  const phaseTotal = doneOn(phaseDays) + plannedOn(phaseDays);
  const dem = training.filter(isDemanding).map((w) => w.date).sort();
  // Later loading weeks: completely before the taper (taper weeks are smaller by design).
  const laterWeeks = plan.weeks.filter((w) => w.startsOn > sunday && pekiAddDays(w.startsOn, 6) < taperFrom);
  const units = (w) => w.workouts.filter((x) => x.kind !== "race");
  const week1 = plan.weeks.find((w) => w.startsOn === monday);
  return {
    id, status: r.status, weekly, done: round(doneMin), planned: round(plannedWeek), weekBudget: round(weekBudget), weekRatio: round(weekTotal / (weekBudget / ratio)),
    taper: taperWeek ? { weekTotal: round(taperWeekTotal), weekBudget: round(taperWeekBudget), phaseTotal: round(phaseTotal), phaseBudget: round(phaseBudget) } : null,
    units: inWeek.map((w) => w.scientific.templateId + ":" + minutesOf(w) + (w.scientific.qualityWorkSeconds ? "Q" : "")).join(" "),
    violations: [
      // A budget is violated by the plan only if it plans minutes on top (completed runs are never changed).
      plannedWeek > 0 && weekTotal > weekBudget + EPS ? "week-budget" : null,
      taperWeek && plannedOn(taperDaysWeek) > 0 && taperWeekTotal > taperWeekBudget + EPS ? "taper-week-budget" : null,
      taperWeek && plannedOn(phaseDays) > 0 && phaseTotal > phaseBudget + EPS ? "taper-phase-budget" : null,
      dem.some((d, i) => i > 0 && dayDiff(dem[i - 1], d) <= 1) ? "consecutive-hard" : null,
      week1 && laterWeeks.length && units(week1).length > Math.max(...laterWeeks.map((w) => units(w).length)) ? "week1-more-units" : null,
      week1 && laterWeeks.length && Math.max(0, ...units(week1).map(minutesOf)) > Math.max(0, ...laterWeeks.flatMap((w) => units(w).map(minutesOf))) ? "week1-longer-unit" : null,
      !all.some((w) => w.kind === "race" && w.date === race) ? "race-missing" : null,
      doneMin > weekBudget + EPS && plannedWeek > 0 ? "load-after-exceeded" : null,
      taperWeek && doneOn(taperDaysWeek) > taperWeekBudget + EPS && plannedOn(taperDaysWeek) > 0 ? "taper-load-after-exceeded" : null,
    ].filter(Boolean),
  };
}

/** Runs all cases and summarises them per set. */
export function runB5Simulation() {
  const rows = b5Cases().map((c, i) => evaluateB5Case(c, i));
  const summary = {};
  for (const row of rows) {
    const set = row.id.split("|")[0];
    const s = (summary[set] ??= { cases: 0, plans: 0, notPlanned: {}, violations: {}, maxWeekRatio: 0, maxWeekRatioWithPlanned: 0, doneOverBudget: 0 });
    s.cases += 1;
    if (row.status !== "planCandidate") { s.notPlanned[row.status] = (s.notPlanned[row.status] ?? 0) + 1; continue; }
    s.plans += 1;
    // maxWeekRatio includes weeks already over budget by completed runs alone (nothing is planned on top of them).
    s.maxWeekRatio = Math.max(s.maxWeekRatio, row.weekRatio);
    if (row.planned > 0) s.maxWeekRatioWithPlanned = Math.max(s.maxWeekRatioWithPlanned, row.weekRatio);
    if (row.done > row.weekBudget) s.doneOverBudget += 1;
    for (const v of row.violations) s.violations[v] = (s.violations[v] ?? 0) + 1;
  }
  return { referenceMonday: B5_REFERENCE_MONDAY, ratio: H.weeklyEnvelopeReviewRatio.value, summary, rows };
}
