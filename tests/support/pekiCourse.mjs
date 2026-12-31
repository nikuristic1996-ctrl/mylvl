import assert from "node:assert/strict";
import { S4_ALL_APPROVALS } from "../../shared/domain/peki/scientific/development.ts";
import { SCIENTIFIC_ENGINE_VERSION, TEST_ONLY_CONTEXT } from "../../shared/domain/peki/scientific/config.ts";
import { handleScientificAction } from "../../shared/domain/peki/scientific/server.ts";
import { validateScientificDocument } from "../../shared/domain/peki/scientific/planDocument.ts";
import { workoutsOf } from "../../shared/domain/peki/scientific/revision.ts";
import { pekiAddDays, pekiMondayOf } from "../../shared/domain/peki/pekiRunEligibility.ts";
import { createScientificDb } from "./scientificDbFake.mjs";

/** Courses of a synthetic runner over the real server path (create, weekly review, plan check; preview and confirmation). */
export const USER = "00000000-0000-4000-8000-0000000000e1", START = "2026-12-28", RACE = "2027-05-30", WEEKS = 12;
export const at = (d, t = "07:00") => `${d}T${t}:00.000Z`, sum = (v) => v.reduce((a, b) => a + b, 0);
const context = () => ({ scientific: TEST_ONLY_CONTEXT, approvals: new Set(S4_ALL_APPROVALS) });
/** hm: about 31 km a week with easy runs of 6 to 7 km. m: about 47 km a week with a long run of 22 to 24 km. */
export const RUNNERS = {
  "5k": { km: 5, pace: 345, shape: [40, 45, 40, 65], ref: [5, 23.5], self: { currentWeeklyKm: 33, recentLongestKm: 11.5, recentConsistencyWeeks: 20, trainingYears: 3 } },
  "10k": { km: 10, pace: 345, shape: [40, 45, 40, 70], ref: [10, 49], self: { currentWeeklyKm: 34, recentLongestKm: 12, recentConsistencyWeeks: 20, trainingYears: 3 } },
  hm: { km: 21.0975, pace: 360, shape: [36, 42, 36, 75], ref: [10, 52], self: { currentWeeklyKm: 31, recentLongestKm: 12.5, recentConsistencyWeeks: 20, trainingYears: 3 } },
  m: { km: 42.195, pace: 370, shape: [55, 50, 55, 135], ref: [21.0975, 110], self: { currentWeeklyKm: 47, recentLongestKm: 22, recentConsistencyWeeks: 30, trainingYears: 6 } },
};
export const GOOD = { rpe: 4, recovery: "normal", pain: "none" }, BAD = { rpe: 7, recovery: "tired", pain: "none" }, PAIN = { rpe: 7, recovery: "tired", pain: "mild" };
/** Every row also names the quality sessions of its week (`quality`: key, minutes of work). A `share` above 1 is one longer run. share(week, unit, index) → part of the planned minutes really run (0 = missed); answer(...) → feedback or null (none given). */
export async function course(runner, { share = () => 1, answer = () => GOOD, weeks = WEEKS } = {}) {
  const R = RUNNERS[runner];
  let state = null, links = [], n = 0;
  const activities = Array.from({ length: 10 }, (_, i) => R.shape.map((m, j) => run(`h${i}-${j}`, pekiAddDays(START, -7 * (10 - i) + [1, 2, 4, 6][j]), m))).flat();
  function run(id, day, minutes) { return { id, type: "running", date: at(day, "05:00"), duration: Math.round(minutes * 10) / 10, distance: Math.round(minutes * 6000 / R.pace) / 100, source: "screenshot", validationStatus: "user_confirmed" }; }
  const step = async (now, kind, extra = {}) => {
    const db = createScientificDb({ userId: USER, now: () => now, state, activities }); db.links = structuredClone(links); db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true);
    const requestId = "req-over-" + String(++n).padStart(6, "0"), call = (x) => handleScientificAction({ clientEngine: SCIENTIFIC_ENGINE_VERSION, requestId, ...x }, { ...db.deps(), developmentContext: context });
    const preview = await call({ action: "preview", kind, readiness: { recovery: "fresh", complaints: "none" }, ...extra });
    assert.equal(preview.body.error, undefined, "the server refuses nothing it planned itself: " + JSON.stringify(preview.body));
    if (preview.body.status !== "preview") return preview.body;
    const confirmed = await call({ action: "confirm" }); assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body)); state = db.state; return preview.body;
  };
  await step(at(START, "18:00"), "create", { profile: { eventName: "Synthetic", eventDate: RACE, distanceKm: R.km, experience: "experienced", trainingDays: [2, 3, 5, 0], longRunDay: 0, performanceResults: [{ distanceKm: R.ref[0], timeMinutes: R.ref[1], date: "2026-12-13", kind: "race_best", source: "self_reported" }], ...R.self } });
  const rows = [];
  for (let w = 1; w <= weeks; w += 1) {
    const monday = pekiAddDays(START, 7 * (w - 1)), own = workoutsOf(state.plan).filter((u) => u.scientific && u.kind !== "race" && pekiMondayOf(u.date) === monday), minutes = (u) => u.scientific.durationSeconds / 60;
    const row = { planned: sum(own.map(minutes)), long: Math.max(0, ...own.filter((u) => u.kind === "long").map(minutes)), work: sum(own.map((u) => u.scientific.qualityWorkSeconds)) / 60, done: 0, decision: "", reasons: [], check: [], quality: own.filter((u) => u.scientific.qualityWorkSeconds).map((u) => ({ date: u.date, key: u.scientific.variant, work: u.scientific.qualityWorkSeconds / 60 })) };
    own.filter((u) => u.status === "planned" && u.date > START).forEach((u, i) => {
      const f = share(w, u, i); if (!f) return;
      const id = "a-" + u.id, reply = answer(w, u, i); activities.push(run(id, u.date, minutes(u) * f)); row.done += minutes(u) * f;
      if (reply) { links.push({ activity_id: id, workout_id: u.id }); Object.assign(u, { status: "completed", linkedActivityId: id, feedback: { ...reply, savedAt: at(u.date, "08:00") } }); }
    });
    const day = pekiAddDays(monday, 7), review = await step(at(day), "development"), check = await step(at(day), "revision");
    if (review.status === "preview") Object.assign(row, { decision: review.development.decision.kind, reasons: review.development.decision.reasons }); else row.reasons = review.reasons ?? [];
    row.check = (check.proposals ?? []).map((p) => p.reason);
    assert.equal(validateScientificDocument(state, day), null, "the stored plan stays valid");
    rows.push(row);
  }
  return { rows, state };
}
