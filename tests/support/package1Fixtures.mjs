// Synthetic Package 1 profiles (decision template §3) shared by the Package 1 UI and E2E tests.
import { TEST_ONLY_CONTEXT } from "../../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan } from "../../shared/domain/peki/scientific/planner.ts";
import { RUNNING_FOUNDATIONS } from "../../shared/domain/peki/scientific/runningFoundations.ts";
import { pekiAddDays, pekiMondayOf } from "../../shared/domain/peki/pekiRunEligibility.ts";

export const TODAY = "2026-12-23", MON = pekiMondayOf(TODAY);
const DIST = { "5k": 5, "10k": 10, hm: 21.0975, m: 42.195 };
const at = (d, t = "18:00") => `${d}T${t}:00.000Z`;
const act = (id, day, min, pace) => ({ id, type: "running", date: at(day, "05:00"), duration: min, distance: Math.round(min * 60 / pace * 100) / 100, source: "screenshot", validationStatus: "user_confirmed" });
export function hist(weeks, pattern, pace, current = []) {
  const a = [];
  for (let w = 1; w <= weeks; w++) for (const [d, m] of pattern) a.push(act(`h${w}-${d}`, pekiAddDays(MON, -7 * w + d), m, pace));
  for (const [d, m] of current) if (pekiAddDays(MON, d) <= TODAY) a.push(act(`c-${d}`, pekiAddDays(MON, d), m, pace));
  return a;
}
export const ref = (km, min, date, kind = "race_best") => ({ distanceKm: km, timeMinutes: min, date, kind });
export const PROFILES = {
  "B-5K": { goal: "5k", exp: "beginner", race: "2027-03-06", td: [2, 4, 6], acts: hist(3, [[1, 20], [3, 20], [5, 30]], 450), goalMin: 35, refs: [] },
  "R-10K": { goal: "10k", exp: "experienced", race: "2027-03-21", td: [2, 4, 0], acts: hist(4, [[1, 35], [3, 40], [6, 60]], 375, [[1, 35]]), goalMin: 55, refs: [ref(5, 26, "2026-12-05")] },
  "HM-2h": { goal: "hm", exp: "experienced", race: "2027-04-04", td: [1, 3, 4, 0], acts: hist(4, [[0, 40], [2, 45], [3, 40], [6, 80]], 360, [[0, 40], [2, 45]]), goalMin: 119, refs: [ref(10, 54.5, "2026-11-29")] },
  "M-4:20": { goal: "m", exp: "experienced", race: "2027-04-25", td: [1, 2, 4, 6], acts: hist(4, [[1, 45], [2, 50], [4, 45], [6, 105]], 370, [[1, 45], [2, 50]]), goalMin: 260, refs: [ref(21.0975, 122, "2026-11-15")] },
};
export function planOf(key, extra = {}) {
  const p = { ...PROFILES[key], ...extra.base };
  const profile = { eventName: key, eventDate: p.race, distanceKm: DIST[p.goal], currentWeeklyKm: 0, recentLongestKm: 0, experience: p.exp, trainingDays: p.td,
    footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: p.refs, goalTimeMinutes: p.goalMin,
    readiness: { reportedAt: at(TODAY, "06:00"), recovery: "fresh", complaints: "none" }, ...extra.profile };
  return generateScientificPlan({ profile, activities: extra.acts ?? p.acts, now: at(TODAY), context: TEST_ONLY_CONTEXT, planId: "11111111-2222-4333-8444-555555555555" }).plan;
}
export const BLOCKS = ["short_history", "goal_capacity_check", "goal_time_check", "progression_corridor"];
export const approvalsFor = (blocks = BLOCKS, med = true) => ({
  documented: new Set([...blocks.flatMap((k) => RUNNING_FOUNDATIONS[k].approvals), ...(med ? ["MED-19"] : [])]),
  values: Object.fromEntries(blocks.map((k) => [k, Object.fromEntries(Object.keys(RUNNING_FOUNDATIONS[k].parameters).map((n) => [n, 1]))])),
  enabled: new Map(blocks.map((k) => [k, "p1-test"])),
});

/**
 * Codex P2 case (PR #81): HM, weekly basis 225 min, regular long run 85 min (long runs faster than easy runs, so the
 * personal km cap allows a +5 min step). `confirmLongSteps(n)` runs the real adaptation day by day (every unit executed
 * and tolerated, check-in normal) and confirms the first `n` long-run step proposals (progress_long, +5 min on the next
 * long run only). Returns the plans after each confirmed step, viewed on the day of the step.
 */
export function codexHmCase() {
  const acts = [];
  for (let w = 1; w <= 4; w++) for (const [d, m, p] of [[0, 45, 380], [2, 50, 380], [3, 45, 380], [6, 85, 330]]) acts.push(act(`h${w}-${d}`, pekiAddDays(MON, -7 * w + d), m, p));
  const profile = { eventName: "Codex HM", eventDate: "2027-04-25", distanceKm: 21.0975, currentWeeklyKm: 0, recentLongestKm: 0, experience: "experienced", trainingDays: [1, 3, 4, 0],
    footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [], readiness: { reportedAt: at(TODAY, "06:00"), recovery: "fresh", complaints: "none" } };
  const plan = generateScientificPlan({ profile, activities: acts, now: at(TODAY), context: TEST_ONLY_CONTEXT, planId: "11111111-2222-4333-8444-555555555555" }).plan;
  return { plan, acts };
}
export async function confirmLongSteps({ plan, acts }, n) {
  const { adaptScientificPlan } = await import("../../shared/domain/peki/scientific/adapt.ts");
  const { workoutsOf } = await import("../../shared/domain/peki/scientific/revision.ts");
  const activities = [...acts];
  let state = { schemaVersion: 1, plan, history: [] };
  const steps = [];
  for (let d = pekiAddDays(TODAY, 1); d < plan.profile.eventDate && steps.length < n; d = pekiAddDays(d, 1)) {
    const next = structuredClone(state.plan);
    for (const w of workoutsOf(next)) if (w.date === d && w.status === "planned" && w.kind !== "race") {
      const a = act("x-" + w.id, d, w.scientific.durationSeconds / 60, w.kind === "long" ? 330 : 380); activities.push(a);
      Object.assign(w, { status: "completed", linkedActivityId: a.id, feedback: { rpe: 3, recovery: "normal", pain: "none", savedAt: at(d) } });
    }
    state = { ...state, plan: next };
    const r = adaptScientificPlan({ state, activities, now: at(d), context: TEST_ONLY_CONTEXT, requestId: "codex-" + d, readiness: { reportedAt: at(d, "17:30"), recovery: "normal", complaints: "none" } });
    const growth = r.proposals.filter((x) => x.action === "progress_long");
    if (r.preview && growth.length) {
      state = r.preview.next;
      const view = structuredClone(state.plan);
      view.scientific.today = d;
      steps.push({ day: d, before: growth[0].before, after: growth[0].after, plan: view });
    }
  }
  return steps;
}
