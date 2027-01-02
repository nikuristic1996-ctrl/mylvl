// Order 83621: what the plan check offers after a running break, for every weekday, at the edges of the Zurich day and across
// the turn of the year, both clock changes and a leap day. Synthetic data, test-only context; nothing is enabled.
import assert from "node:assert/strict";
import test from "node:test";
import { pekiAddDays, pekiLocalDay, pekiMondayOf } from "../shared/domain/peki/pekiRunEligibility.ts";
import { adaptScientificPlan } from "../shared/domain/peki/scientific/adapt.ts";
import { TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan } from "../shared/domain/peki/scientific/planner.ts";
import { returnHintDue } from "../shared/domain/peki/scientific/protection.ts";

const clock = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich", dateStyle: "short", timeStyle: "medium" });
/** UTC instant of a wall time in Zurich (winter or summer time). */
const zurich = (day, time) => ["+01:00", "+02:00"].map((zone) => new Date(`${day}T${time}${zone}`)).find((at) => clock.format(at) === `${day} ${time}`).toISOString();
/** Half marathon plan started six weeks before `today`; no run in the last `gap` days. */
function runner(today, gap) {
  const offsets = Array.from({ length: 70 - gap + 1 }, (_, i) => i - 70).filter((d) => d === -gap || [1, 3, 6].includes(((d % 7) + 7) % 7));
  const activities = offsets.map((d) => ({ id: "r" + d, type: "running", date: pekiAddDays(today, d) + "T05:00:00.000Z", duration: 50, distance: 8, source: "screenshot", validationStatus: "user_confirmed" }));
  const now = pekiAddDays(today, -42) + "T08:00:00.000Z";
  const { status, plan } = generateScientificPlan({ profile: { eventName: "Return", eventDate: pekiAddDays(today, 70), distanceKm: 21.0975, currentWeeklyKm: 0, recentLongestKm: 0, experience: "regular",
    trainingDays: [1, 3, 5, 6], footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [], readiness: { reportedAt: now, recovery: "fresh", complaints: "none" } },
    activities: activities.filter((a) => a.date < now), now, context: TEST_ONLY_CONTEXT, planId: "95f00000-0000-4000-8000-000000000003" });
  assert.equal(status, "planCandidate");
  return { state: { schemaVersion: 1, plan, history: [] }, activities };
}
function check({ state, activities }, now) {
  const result = adaptScientificPlan({ state, activities, now, context: TEST_ONLY_CONTEXT, requestId: "return-weekday", readiness: { reportedAt: now, recovery: "fresh", complaints: "none" } });
  return { hint: returnHintDue(state, activities, now), status: result.status, changes: result.proposals.filter((p) => p.requiresConfirmation).map((p) => [p.action, p.reason, p.date, p.after]),
    today: result.proposals.some((p) => p.action === "info" && p.reason === "INTERRUPTION_REVIEW") };
}

for (const [name, from, days] of [["turn of the year", "2026-12-28", 7], ["start of summer time", "2027-03-25", 7], ["end of summer time", "2027-10-28", 7], ["leap day", "2028-02-26", 7]])
  test(`the check after a break depends on the weekday only, not on the time of day: ${name}`, () => {
    for (let i = 0; i < days; i += 1) for (const gap of [13, 14, 21]) {
      const today = pekiAddDays(from, i), label = `${today}, ${gap} days`, data = runner(today, gap), sunday = pekiAddDays(pekiMondayOf(today), 6);
      const [midnight, noon, late] = ["00:00:01", "12:00:00", "23:59:59"].map((time) => { const now = zurich(today, time); assert.equal(pekiLocalDay(now), today); return check(data, now); });
      assert.deepEqual(midnight, noon, label); assert.deepEqual(late, noon, label);
      const weekday = new Date(today + "T12:00:00Z").getUTCDay(), weekend = weekday === 0 || weekday === 6, monday = pekiAddDays(sunday, 1);
      if (gap < 14) { assert.deepEqual(noon, { hint: false, status: "noChange", changes: [], today: false }, label); continue; }
      // Every weekday: hint and proposal. Nothing of the week is left from Saturday on, so the same rule covers the next one.
      assert.equal(noon.hint, true, label);
      assert.equal(noon.status, "proposals", label);
      assert.ok(noon.changes.length > 0, label);
      const [first, last] = weekend ? [monday, pekiAddDays(monday, 6)] : [pekiAddDays(today, 1), sunday];
      assert.ok(noon.changes.every(([, reason, date]) => reason === "INTERRUPTION_REVIEW" && date >= first && date <= last), label);
      if (weekend) assert.ok(noon.changes.some(([, , date]) => date === monday), label + ": the first session after the weekend is adjusted in time");
      if (weekday === 6) assert.equal(noon.today, true, label);
    }
  });

/** The plan after every proposal was accepted, as the confirmed revision stores it. */
function accept(data, now) {
  const result = adaptScientificPlan({ state: data.state, activities: data.activities, now, context: TEST_ONLY_CONTEXT, requestId: "return-accept", readiness: { reportedAt: now, recovery: "fresh", complaints: "none" } });
  assert.ok(result.preview?.ok, result.status);
  return { ...data, state: result.preview.next };
}
const units = (state, from, to) => state.plan.weeks.flatMap((w) => w.workouts).filter((w) => w.date >= from && w.date <= to);
const minutes = (list) => list.reduce((n, w) => n + w.scientific.durationSeconds / 60, 0);

test("accepted at the weekend: the new week is light from Monday on, later weeks stay, and Monday asks for nothing again", () => {
  for (const today of ["2027-01-02", "2027-01-03", "2027-03-27", "2027-03-28", "2027-10-30", "2027-10-31"]) {
    const data = runner(today, 21), monday = pekiAddDays(pekiMondayOf(today), 7), sunday = pekiAddDays(monday, 6), after = accept(data, zurich(today, "10:00:00"));
    const before = units(data.state, monday, sunday), now = units(after.state, monday, sunday);
    assert.ok(minutes(now) < minutes(before) && now.length <= 3, today);
    assert.ok(now.every((w) => !(w.scientific.qualityWorkSeconds > 0)), today + ": no fast session in the first week back");
    assert.deepEqual(units(after.state, "", today), units(data.state, "", today), today);
    assert.deepEqual(units(after.state, pekiAddDays(sunday, 1), "9999"), units(data.state, pekiAddDays(sunday, 1), "9999"), today);
    for (const [day, time] of [[today, "23:59:59"], [monday, "00:00:01"]]) assert.deepEqual(check(after, zurich(day, time)).changes, [], `${today} → ${day}`);
  }
});

test("the same break is judged alike on Sunday evening and on Monday: a run the day before does not hide it", () => {
  for (const today of ["2027-01-02", "2027-01-03"]) {
    const data = runner(today, 21), sunday = zurich(today, "20:00:00"), back = { ...data.activities[0], id: "back", date: today + "T08:00:00.000Z", duration: 20, distance: 3 };
    const withRun = { ...data, activities: [...data.activities, back] };
    assert.ok(check(withRun, sunday).changes.length > 0, today);
    assert.ok(minutes(units(accept(withRun, sunday).state, pekiAddDays(pekiMondayOf(today), 7), pekiAddDays(pekiMondayOf(today), 13))) < minutes(units(data.state, pekiAddDays(pekiMondayOf(today), 7), pekiAddDays(pekiMondayOf(today), 13))), today);
  }
});
