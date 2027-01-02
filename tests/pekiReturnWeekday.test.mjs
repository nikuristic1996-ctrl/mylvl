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
      const weekday = new Date(today + "T12:00:00Z").getUTCDay(), open = weekday >= 1 && weekday <= 5;
      if (gap < 14) { assert.deepEqual(noon, { hint: false, status: "noChange", changes: [], today: false }, label); continue; }
      // Monday to Friday: open units of this week are left. Saturday: only today's long run, named as too early. Sunday: none.
      assert.equal(noon.status, open ? "proposals" : "noChange", label);
      assert.equal(noon.changes.length > 0, open, label);
      assert.ok(noon.changes.every(([, reason, date]) => reason === "INTERRUPTION_REVIEW" && date > today && date <= sunday), label);
      assert.equal(noon.hint, weekday !== 0, label);
      if (weekday === 6) assert.equal(noon.today, true, label);
    }
  });

test("a weekend without a change does not lose the break: on Monday the same plan is checked and reduced", () => {
  for (const today of ["2027-01-02", "2027-01-03", "2027-03-27", "2027-03-28", "2027-10-30", "2027-10-31"]) {
    const data = runner(today, 21), monday = pekiAddDays(pekiMondayOf(today), 7);
    assert.deepEqual(check(data, zurich(today, "23:59:59")).changes, [], today);
    const next = check(data, zurich(monday, "00:00:01"));
    assert.equal(next.hint, true, today);
    assert.ok(next.changes.length > 0, today);
  }
});
