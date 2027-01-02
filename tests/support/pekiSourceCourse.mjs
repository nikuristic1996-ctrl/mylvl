/**
 * Synthetic runner over the real server path: create, then every Monday the weekly review and the plan check, all confirmed.
 * The same training is recorded by a watch (`garmin`), by confirmed screenshots (`screenshot`), by own entries (`manual`) or by several. Stage 4 is open
 * only in the synthetic test context. No production data.
 */
import { SCIENTIFIC_ENGINE_VERSION, TEST_ONLY_CONTEXT } from "../../shared/domain/peki/scientific/config.ts";
import { S4_ALL_APPROVALS, STAGE_A_BASE_CONDITIONS } from "../../shared/domain/peki/scientific/development.ts";
import { validateScientificDocument } from "../../shared/domain/peki/scientific/planDocument.ts";
import { workoutsOf } from "../../shared/domain/peki/scientific/revision.ts";
import { handleScientificAction } from "../../shared/domain/peki/scientific/server.ts";
import { pekiAddDays, pekiMondayOf } from "../../shared/domain/peki/pekiRunEligibility.ts";
import { createScientificDb } from "./scientificDbFake.mjs";

export const START = "2026-12-28", USER = "00000000-0000-4000-8000-0000000000b6";
const at = (d, t = "07:00") => `${d}T${t}:00.000Z`, OFFSET = [1, 2, 4, 6], MIN_PER_KM = 6;
export const WEEK = [60, 55, 60, 120];
export const GOOD = { rpe: 4, recovery: "normal", pain: "none" }, TIRED = { rpe: 9, recovery: "very_tired", pain: "none" }, PAIN = { rpe: 7, recovery: "tired", pain: "mild" };
/** One run as the database rows of each source look after conversion. */
export function run(source, id, day, minutes) {
  const km = Math.round(minutes / MIN_PER_KM * 100) / 100, base = { id, type: "running", date: at(day, "05:00"), duration: Math.round(minutes * 10) / 10, distance: km };
  if (source === "garmin") return { ...base, source: "provider", sourceKey: "garmin:" + id, validationStatus: "provider_verified", providerDetails: { dataQuality: "complete" } };
  // `manual`: typed in with "Log an activity", exactly as the app saves it.
  if (source === "manual") return { ...base, source: "manual", validationStatus: "unverified" };
  // `repaired`: a historical key with the stored exclusion, as after the repair script.
  return { ...base, source: "screenshot", sourceKey: source === "repaired" ? "screenshot:old-" + id : "screenshot:v2:" + id, validationStatus: "user_confirmed", ...(source === "repaired" ? { pekiObjective: false } : {}) };
}
/** Who recorded run `i` of week `w` (history: w <= 0, plan: w >= 1). */
export const SOURCES = {
  garmin: () => "garmin", screenshot: () => "screenshot", repaired: () => "repaired", manual: () => "manual",
  mixed: (_w, i) => i % 2 ? "screenshot" : "garmin",
  /** Watch, screenshot and own entry in the same week. */
  all: (w, i) => ["garmin", "screenshot", "manual"][(i + Math.abs(w)) % 3],
  switched: (w) => w <= 0 ? "garmin" : "screenshot",
  switchedLater: (w) => w <= 4 ? "garmin" : "screenshot",
  /** One week from the watch, the next from screenshots. */
  alternating: (w) => w % 2 ? "garmin" : "screenshot",
};
const PAUSED = { recovery: "normal", complaints: "affects_running" };
export const BEHAVIOURS = {
  full: {},
  pause: { off: (w) => w >= 4 && w <= 6 },
  incomplete: { off: (w, i) => w >= 4 && w <= 6 && i % 2 === 1 },
  tired: { feedback: (w) => w === 4 || w === 5 ? TIRED : GOOD, readiness: (w) => w === 5 ? { recovery: "very_tired", complaints: "none" } : undefined },
  pain: { feedback: (w) => w === 4 ? PAIN : GOOD, readiness: (w) => w === 4 ? { recovery: "tired", complaints: "affects_running" } : undefined, confirm: (w) => w === 5 },
  duplicates: { copies: true },
  more: { factor: () => 1.3 },
  /** Three weeks without a run, then every planned session. */
  pauseThree: { off: (w) => w >= 4 && w <= 6 },
  /** The plan is calculated anew after every second week, with 30 % more than planned or as planned. */
  moreRecalculated: { factor: () => 1.3, recreate: (w) => w % 2 === 0 },
  recalculated: { recreate: (w) => w % 2 === 0 },
  /** Two weeks with bad answers; the plan is calculated anew in between. */
  tiredRecalculated: { feedback: (w) => w === 4 || w === 5 ? TIRED : GOOD, readiness: (w) => w === 5 ? { recovery: "very_tired", complaints: "none" } : undefined, recreate: (w) => w === 4 || w === 6 },
  /** Complaints that affect running, reported after week 2 or 4; one or two weeks without a run; then confirmed as gone. */
  complaintOne: { off: (w) => w === 3, readiness: (w) => w === 2 ? PAUSED : undefined, confirm: (w) => w === 3 },
  complaintLoad: { off: (w) => w === 5, readiness: (w) => w === 4 ? PAUSED : undefined, confirm: (w) => w === 5 },
  complaintTwo: { off: (w) => w === 3 || w === 4, readiness: (w) => w === 2 ? PAUSED : undefined, confirm: (w) => w === 4 },
  complaintOpen: { off: (w) => w === 3, readiness: (w) => w === 2 ? PAUSED : undefined, recreate: (w) => w === 3 },
  complaintRecalculated: { off: (w) => w === 3, readiness: (w) => w === 2 ? PAUSED : undefined, confirm: (w) => w === 3, recreate: (w) => w === 3 },
  /** Calculated again only after two good runs, when the easy phase after the confirmation is already over. */
  complaintLate: { review: false, off: (w, i) => w === 3 || w === 4 && i > 1, report: (w) => w === 2, confirm: (w) => w === 3, recreate: (w) => w === 4 },
  complaintShort: { off: (w, i) => w === 5 && i > 1, readiness: (w) => w === 4 ? PAUSED : undefined, confirm: (w) => w === 5 },
  /** The same week without a run, without any complaint. */
  missedOne: { off: (w) => w === 3 }, missedLoad: { off: (w) => w === 5 }, missedTwo: { off: (w) => w === 3 || w === 4 },
  /** Only created and run, no weekly review (stage A of pull request 106). */
  unreviewed: { review: false },
  /** A break, and bad answers in two weeks of the way back. */
  tiredReturn: { off: (w) => w >= 4 && w <= 5, feedback: (w) => w === 8 || w === 9 ? TIRED : GOOD },
  /** The training ended four weeks before the plan. */
  pauseBefore: { historyGap: 4 },
  /** Before the plan only every second week was run completely, the others with one run. */
  incompleteBefore: { history: (i, j) => i % 2 === 0 || j === 0 },
};
export async function sourceCourse(source, behaviour = "full", { weeks = 12, profile = {}, historyWeeks = 6, shape = WEEK, race = "2027-04-25", distanceKm = 42.195, approvals = S4_ALL_APPROVALS, stageA = false, trend, summary, imported }  = {}) {
  const who = SOURCES[source], b = BEHAVIOURS[behaviour], rows = [], errors = [];
  const activities = Array.from({ length: historyWeeks }, (_, i) => shape.flatMap((m, j) => b.history && !b.history(i, j) ? [] : [run(who(-i, j), `h${i}-${j}`, pekiAddDays(START, -7 * (i + 1 + (b.historyGap ?? 0)) + OFFSET[j]), m)])).flat();
  let state = null, links = [], n = 0, health = { entries: [], seq: 0 };
  const copy = (r) => b.copies && activities.push({ ...run("screenshot", r.id + "-copy", r.date.slice(0, 10), r.duration), date: r.date, validationStatus: "pending_review" });
  if (b.copies) [...activities].forEach(copy);
  const step = async (now, kind, extra = {}) => {
    const db = createScientificDb({ userId: USER, now: () => now, state, activities }); db.links = structuredClone(links); db.health = health.entries; db.seq = health.seq; db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true); if (stageA) db.setPersonalPlan(USER, true);
    const requestId = "req-source-" + String(++n).padStart(6, "0"), deps = { ...db.deps(), developmentContext: () => ({ scientific: TEST_ONLY_CONTEXT, approvals: new Set(approvals), ...(stageA ? { base: new Set(STAGE_A_BASE_CONDITIONS) } : {}) }), ...trend };
    const call = (x) => handleScientificAction({ clientEngine: SCIENTIFIC_ENGINE_VERSION, requestId, ...x }, deps);
    // The health entries outlive a request: only the confirmation of the runner closes one.
    const keep = () => { health = { entries: db.health, seq: db.seq }; };
    if (kind === "health_confirm") { for (const e of db.health.filter((x) => !x.closedAt)) { const r = await handleScientificAction({ clientEngine: SCIENTIFIC_ENGINE_VERSION, action: kind, kind: e.kind, reportedAt: e.reportedAt, confirmed: true }, deps); if (r.status !== 200) errors.push(JSON.stringify(r.body)); } keep(); return {}; }
    const preview = await call({ action: "preview", kind, readiness: { recovery: "fresh", complaints: "none" }, ...extra }); keep();
    if (preview.body.error) errors.push(`${now.slice(0, 10)} ${kind} ${preview.body.violation ?? preview.body.error}`);
    if (preview.body.status !== "preview") return preview.body;
    const confirmed = await call({ action: "confirm" }); if (confirmed.status !== 200) errors.push(`${now.slice(0, 10)} ${kind} confirm ${JSON.stringify(confirmed.body)}`); else state = db.state;
    return preview.body;
  };
  const own0 = { profile: { eventName: "Synthetic", eventDate: race, distanceKm, experience: "experienced", trainingDays: [2, 3, 5, 0], longRunDay: 0, currentWeeklyKm: 0, recentLongestKm: 0, performanceResults: [], ...profile } }, created = await step(at(START, "18:00"), "create", own0);
  if (!state) return { created, rows, errors, state };
  const units = (monday) => workoutsOf(state.plan).filter((u) => u.scientific && u.kind !== "race" && pekiMondayOf(u.date) === monday), minutes = (u) => u.scientific.durationSeconds / 60;
  const first = structuredClone(state.plan);
  for (let w = 1; w <= weeks; w += 1) {
    const monday = pekiAddDays(START, 7 * (w - 1)), own = units(monday), path = state.plan.scientific.development.weeks.find((x) => x.monday === monday);
    const row = { week: w, kind: path?.kind, planned: Math.round(own.reduce((s, u) => s + minutes(u), 0)), long: Math.max(0, ...own.filter((u) => u.kind === "long").map(minutes)), quality: Math.round(own.reduce((s, u) => s + u.scientific.qualityWorkSeconds, 0) / 60), done: 0 };
    for (const [i, u] of own.filter((x) => x.status === "planned" && x.date > START).entries()) {
      if (b.off?.(w, i)) continue;
      const id = `a${w}-` + u.id, r = run(who(w, i), id, u.date, minutes(u) * (b.factor?.(w, i) ?? 1)); if (summary && r.providerDetails) Object.assign(r.providerDetails, summary(w)); activities.push(r); copy(r); row.done += r.duration; await imported?.(w, id);
      links.push({ activity_id: id, workout_id: u.id }); Object.assign(u, { status: "completed", linkedActivityId: id, feedback: { ...(b.feedback?.(w) ?? GOOD), savedAt: at(u.date, "08:00") } });
    }
    const day = pekiAddDays(monday, 7), readiness = b.readiness?.(w), extra = readiness ? { readiness } : {};
    if (b.report?.(w)) await step(at(day, "06:20"), "revision", { readiness: PAUSED });
    if (b.confirm?.(w)) await step(at(day, "06:30"), "health_confirm");
    const again = b.recreate?.(w) ? await step(at(day, b.confirm ? "06:40" : "06:00"), "create", own0) : undefined, review = b.review === false || again ? {} : await step(at(day), "development", extra), check = b.review === false || again ? {} : await step(at(day), "revision", extra);
    const a = state.plan.scientific.development.anchor; Object.assign(row, { from: Math.round(a.week), done: Math.round(row.done), decision: review.development ? review.development.decision.kind : "–", reasons: review.development?.decision.reasons ?? review.reasons ?? (again ? [again.status === "preview" ? "RECALCULATED" : again.status + ":" + (again.reasons ?? []).join()] : []), check: (check.proposals ?? []).filter((p) => p.requiresConfirmation).map((p) => p.reason) });
    const invalid = validateScientificDocument(state, day); if (invalid) errors.push(day + " " + invalid);
    if (review.development?.performance) row.performance = review.development.performance;
    rows.push(row);
  }
  return { created, first, rows, errors, state, activities };
}
