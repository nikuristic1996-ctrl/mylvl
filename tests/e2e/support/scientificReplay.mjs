// Final validation (UI): replays a synthetic Package 4 scenario through the real server core (preview → confirm of
// basis review, pace review and progression every Monday, every unit run as planned) up to a given Monday, and returns
// the plan state, activities and links as of that Monday – before that Monday's reviews. The browser tests load it into
// the Supabase double with the server and page clocks fixed to that Monday, so the Package 3/4 cards show a real due
// recommendation. Synthetic data only; nothing here is used in production.
import { SCENARIOS, startOf, step } from "../../../docs/scientific-training/repro-package4/package4-sim.mjs";
import { START } from "../../../docs/scientific-training/repro-package2/package2-sim.mjs";
import { pekiAddDays, pekiMondayOf } from "../../../shared/domain/peki/pekiRunEligibility.ts";

const at = (d, t = "07:00") => `${d}T${t}:00.000Z`;
const units = (plan) => plan.weeks.flatMap((w) => w.workouts).filter((w) => w.scientific && w.kind !== "race");

export async function replayUntil(key, untilMonday) {
  const { s, p, profile, sim } = startOf(key);
  const created = await step(sim, at(START, "18:00"), {}, "create", { profile, readiness: { recovery: "fresh", complaints: "none" } });
  if (!created.ok) throw new Error(key + ": " + JSON.stringify(created.body));
  const mon0 = pekiMondayOf(START);
  for (let w = 0; ; w++) {
    const monday = pekiAddDays(mon0, 7 * (w + 1));
    const events = (s.events ?? []).filter((e) => e.week === w).map((e) => ({ ...e, date: pekiAddDays(mon0, 7 * w + e.offset) }));
    for (const e of events) if (e.rec) sim.acts.push({ id: "race-" + e.date, type: "running", date: at(e.date, "05:00"), duration: e.minutes, distance: e.km, source: "screenshot", validationStatus: "user_confirmed" });
    for (const u of units(sim.state.plan)) {
      if (u.status !== "planned" || pekiMondayOf(u.date) !== pekiAddDays(mon0, 7 * w) || u.date <= START) continue;
      if (events.some((e) => Math.abs(Date.parse(e.date) - Date.parse(u.date)) <= 864e5)) continue;
      const min = u.scientific.durationSeconds / 60;
      const a = { id: "a-" + u.id, type: "running", date: at(u.date, "05:00"), duration: Math.round(min * 10) / 10, distance: Math.round(min * 60 / p.pace * 100) / 100, source: "screenshot", validationStatus: "user_confirmed" };
      sim.acts.push(a); sim.links.push({ activity_id: a.id, workout_id: u.id });
      Object.assign(u, { status: "completed", linkedActivityId: a.id, feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: at(u.date, "08:00") } });
    }
    if (monday >= untilMonday) return { state: sim.state, activities: sim.acts, links: sim.links, now: at(untilMonday) };
    const now = at(monday);
    await step(sim, now, {}, "basis_review");
    for (const e of events.length ? events : [null]) await step(sim, now, {}, "pace_update", e && e.entry !== false ? { performance: { distanceKm: e.km, timeMinutes: e.minutes, date: e.date, kind: "race_best", source: "self_reported" } } : {});
    await step(sim, now, {}, "progression");
  }
}
/** Activity rows of the Supabase double (same shape as the synthetic runs of the other browser tests). */
export const activityRows = (activities) => activities.map((a) => ({ id: a.id, activity_type: "running", activity_date: a.date, duration: a.duration, duration_minutes: a.duration,
  distance_km: a.distance, source: "screenshot", source_key: a.id, validation_status: "user_confirmed", metadata: {} }));
export { SCENARIOS };
