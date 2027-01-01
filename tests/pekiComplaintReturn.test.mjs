// Return after complaints (order 83613, finding P2 of review 83612): a confirmed complaint and a week without running must not lead
// straight back to the full load. Real server path (check-in, health entry, confirmation, weekly review, recalculation), synthetic data.
import assert from "node:assert/strict";
import test from "node:test";
import { STAGE_A_APPROVALS } from "../shared/domain/peki/scientific/development.ts";
import { healthClosedOn } from "../shared/domain/peki/scientific/health.ts";
import { reviewDevelopment } from "../shared/domain/peki/scientific/developmentReview.ts";
import { planReassessment } from "../shared/domain/peki/scientific/personalPlan.ts";
import { sourceCourse } from "./support/pekiSourceCourse.mjs";

const course = async (source, behaviour, options) => { const c = await sourceCourse(source, behaviour, { weeks: 8, ...options }); assert.deepEqual(c.errors, [], behaviour); return c; };
const planned = (c) => c.rows.map((r) => r.planned);
/** Loading weeks from `week` on never grow by more than the careful step (10 %, at most 20 min, one unit of rounding). */
const carefulFrom = (c, week) => c.rows.filter((r) => r.week >= week && r.kind === "load").forEach((r, i, all) => { if (i) assert.ok(r.planned <= Math.min(all[i - 1].planned * 1.1, all[i - 1].planned + 20) + 5, `week ${r.week}: ${all[i - 1].planned} -> ${r.planned}`); });

test("complaints and a missed week: the careful way back instead of the full load, for every source", async () => {
  for (const source of ["garmin", "screenshot", "manual"]) {
    const c = await course(source, "complaintOne");
    assert.deepEqual([c.rows[1].done, c.rows[2].done], [310, 0]);
    assert.deepEqual([c.rows[2].decision, c.rows[2].reasons, c.rows[2].from], ["rebuild", ["CAREFUL_RETURN"], 106]);
    assert.ok(c.rows[3].planned <= 110 && c.rows[3].quality === 0, `${source}: ${c.rows[3].planned}`);
    carefulFrom(c, 4);
  }
});
test("one and two missed weeks after complaints lead to the same start", async () => {
  const one = await course("garmin", "complaintOne"), two = await course("garmin", "complaintTwo");
  assert.equal(one.rows[3].planned, two.rows[4].planned); assert.equal(one.rows[2].from, two.rows[3].from);
});
test("a loading week missed or only run easily after complaints: never above what was really run, and growing in careful steps", async () => {
  const missed = await course("garmin", "complaintLoad"), easy = await course("garmin", "complaintShort");
  assert.ok(missed.rows[5].planned <= 115); carefulFrom(missed, 6);
  assert.equal(easy.rows[4].done, 135); assert.equal(easy.rows[5].planned, 135); carefulFrom(easy, 6);
});
test("calculating again is no way around it: blocked while the complaint is open, careful after the confirmation, also after two good runs", async () => {
  const open = await course("garmin", "complaintOpen", { weeks: 3 });
  assert.deepEqual(open.rows[2].reasons, ["blocked:RECOVERY_HOLD"]); assert.equal(open.state.history?.length ?? 0, 0);
  const again = await course("garmin", "complaintRecalculated"); assert.equal(again.state.history.length, 1); assert.ok(again.rows[3].planned <= 110); carefulFrom(again, 4);
  const late = await course("garmin", "complaintLate"); assert.equal(late.state.history.length, 1); assert.ok(late.rows[4].planned <= 110); carefulFrom(late, 5);
});
test("stage A: the way back after complaints stays behind MED-S4-2 and is open with it", async () => {
  const closed = await course("garmin", "complaintRecalculated", { weeks: 3, stageA: true, approvals: STAGE_A_APPROVALS });
  assert.deepEqual(closed.rows[2].reasons, ["not_allowed:RETURN_NOT_APPROVED"]); assert.equal(closed.state.history?.length ?? 0, 0);
  const open = await course("garmin", "complaintRecalculated", { weeks: 4, stageA: true, approvals: [...STAGE_A_APPROVALS, "MED-S4-2"] });
  assert.equal(open.state.history.length, 1); assert.ok(open.rows[3].planned <= 110);
});
test("without a health entry nothing changes: a missed week alone keeps the existing rules", async () => {
  const deload = await course("garmin", "missedOne", { weeks: 4 }), load = await course("garmin", "missedLoad", { weeks: 6 });
  assert.deepEqual(planned(deload), [292, 310, 246, 323]); assert.deepEqual([load.rows[4].decision, load.rows[4].reasons, load.rows[5].planned], ["hold", ["WEEK_INCOMPLETE"], 341]);
});
test("the rule looks at the week of the confirmation and the one before; a week carried since ends it", async () => {
  const c = await course("garmin", "missedLoad", { weeks: 5 }), plan = c.state;
  const weeks = plan.plan.scientific.development.weeks.map((w) => w.monday), at = (i) => weeks[i], now = at(5) + "T07:00:00.000Z";
  // The review of week 5 is already confirmed in this state; a second look decides from the same facts.
  const review = (healthClosedOn) => reviewDevelopment({ state: plan, activities: c.activities, history: c.activities, now, ...(healthClosedOn ? { healthClosedOn } : {}) });
  assert.equal(review(at(5)).decision.kind, "rebuild"); assert.equal(review(at(4)).decision.kind, "hold", "week 4 was run completely after this confirmation's week before"); assert.equal(review(undefined).decision.kind, "hold");
  assert.ok(planReassessment({ state: { ...plan, plan: { ...plan.plan, scientific: { ...plan.plan.scientific, development: { ...plan.plan.scientific.development, decision: { kind: "start", reasons: [], on: weeks[0] } } } } }, activities: c.activities, now, healthClosedOn: at(5) }).reasons.includes("CAREFUL_RETURN"));
  assert.equal(healthClosedOn({ open: [], closed: { pain: "2027-01-10T23:30:00Z", illness: "2027-01-02T08:00:00Z" } }), "2027-01-11"); assert.equal(healthClosedOn({ open: [], closed: {} }), undefined);
});
