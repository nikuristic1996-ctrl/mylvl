// B-2 / B-4 test scenarios on real engine plans (synthetic data only). A plan is generated at NOW; the check runs later
// ("today" = target − lead days) after earlier sessions were completed with tolerated feedback, so the engine's own
// growth rules (two tolerated executions, two tolerated long runs) apply to the target unit.
import { generateScientificPlan, buildWorkout } from "../../shared/domain/peki/scientific/planner.ts";
import { TEST_ONLY_CONTEXT } from "../../shared/domain/peki/scientific/config.ts";
import { workoutsOf } from "../../shared/domain/peki/scientific/revision.ts";
import { pekiAddDays } from "../../shared/domain/peki/pekiRunEligibility.ts";
import { NOW, freshCheckIn, observedBase, profile } from "./scientificFixtures.mjs";

export const PLAN_ID = "11111111-2222-4333-8444-555555555555";
export const ACTS = observedBase();
export const state = (plan) => ({ schemaVersion: 1, plan, history: [] });
export const at = (day, hhmm = "18:00") => `${day}T${hhmm}:00.000Z`;
export const readinessAt = (day, recovery = "normal", extra = {}) => ({ reportedAt: at(day, "17:30"), recovery, complaints: "none", ...extra });

export function makePlan(goal, extra = {}) {
  const r = generateScientificPlan({ profile: profile({ goal, experience: "experienced", readiness: freshCheckIn(), ...extra }), activities: ACTS, now: NOW, context: TEST_ONLY_CONTEXT, planId: PLAN_ID });
  if (r.status !== "planCandidate") throw new Error("no plan: " + r.status);
  return r.plan;
}
const isQuality = (w) => (w.scientific?.qualityWorkSeconds ?? 0) > 0 && w.kind !== "race";

/**
 * Seeds `count` tolerated executions of the target's template (quality) or of long runs ≥ the target duration (long)
 * on earlier planned days of the plan (replacing those planned units, status completed, tolerated feedback). Returns
 * the mutated plan copy and the activities that match the seeded sessions.
 */
export function seedEvidence(plan, target, today, { kind = isQuality(target) ? "quality" : "long", count = 2 } = {}) {
  const copy = structuredClone(plan);
  const all = workoutsOf(copy);
  const candidates = all.filter((w) => w.date <= today && w.date >= pekiAddDays(today, -26) && w.kind !== "race" && w.status === "planned")
    .sort((a, b) => b.date.localeCompare(a.date));
  const used = [];
  for (const w of candidates) {
    if (used.length === count) break;
    if (used.some((u) => Math.abs(Date.parse(u.date) - Date.parse(w.date)) < 2 * 86400000)) continue;
    // B-3 short-term check: a seeded execution keeps the existing spacing to the target (≤ 1 quality per rolling 7 days,
    // no demanding run on an adjacent day), as a real athlete following the plan would.
    if ((Date.parse(target.date) - Date.parse(w.date)) / 86400000 < (kind === "quality" ? 7 : 2)) continue;
    used.push(w);
  }
  if (used.length < count) throw new Error("not enough earlier days to seed evidence");
  const acts = [];
  for (const w of used) {
    const s = target.scientific;
    const built = buildWorkout({ id: w.id, date: w.date, week: w.week, templateId: s.templateId, variant: s.variant, status: "active", reasons: [], pace: copy.scientific.pace, profile: copy.profile });
    const minutes = built.scientific.durationSeconds / 60;
    const act = { id: `b2-${w.id}`, type: "running", date: at(w.date, "05:00"), duration: minutes, distance: Math.round(minutes / 6.2 * 10) / 10, source: "screenshot", validationStatus: "user_confirmed" };
    Object.assign(w, built, { status: "completed", linkedActivityId: act.id, feedback: { rpe: kind === "quality" ? 6 : 3, recovery: "normal", pain: "none", savedAt: at(w.date) } });
    acts.push(act);
  }
  // Remaining earlier planned sessions are completed without feedback (no evidence, no catch-up, no load signal).
  for (const w of all) if (w.date <= today && w.status === "planned" && w.kind !== "race") w.status = "completed";
  return { plan: copy, activities: [...ACTS, ...acts], seeded: used.map((w) => w.id) };
}
export { isQuality };
