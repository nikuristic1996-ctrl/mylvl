// Package 3 – reproducible simulation through the REAL server path (integrated, locked in production).
// Run (absolute path!): node --experimental-strip-types --no-warnings "$PWD/docs/scientific-training/repro-package3/package3-sim.mjs"
// Synthetic data only; synthetic test_only context and synthetic approvals injected as test context (package2Context /
// package3Context). In production every Package 2 and Package 3 entry point stays locked and Scientific is off.
//
// REAL: every plan change is a server preview + confirmation (handleScientificAction → serverValidateNext →
// validateScientificRevision → in-memory DB mirror with CAS, fingerprint, link table, expiry and idempotency): Package 2B
// basis review, Package 2B beginner step (variant 2B), Package 3 progression (variants P3, P3-MED), the one-off long-run
// step (kind "revision", M-4:20). The planner applies the confirmed Package 3 dose (planner.ts `package3`); later Package 2
// re-plans carry it (package2.ts `replan`).
// SIM (this script): the runner's behaviour per scenario (links each completed unit to a new activity – in production the
// separate link path), every recommendation is confirmed, and the independent checks below (reported, never corrected).
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SCIENTIFIC_ENGINE_VERSION as V, TEST_ONLY_CONTEXT } from "../../../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan } from "../../../shared/domain/peki/scientific/planner.ts";
import { SERVER_PILOT_CONTEXT, handleScientificAction } from "../../../shared/domain/peki/scientific/server.ts";
import { consumedEvidence } from "../../../shared/domain/peki/scientific/evidence.ts";
import { validatePlanInvariants, workoutsOf } from "../../../shared/domain/peki/scientific/revision.ts";
import { validateScientificDocument } from "../../../shared/domain/peki/scientific/planDocument.ts";
import { effectiveBasis, storedBasis } from "../../../shared/domain/peki/scientific/package2.ts";
import { P3_ALL_APPROVALS, P3_MED_DECISIONS } from "../../../shared/domain/peki/scientific/package3.ts";
import { PACKAGE3_ENTRY } from "../../../shared/domain/peki/scientific/package3Core.ts";
import { FOUNDATIONS, PROFILES as P2_PROFILES, START } from "../repro-package2/package2-sim.mjs";
import { createScientificDb } from "../../../tests/support/scientificDbFake.mjs";
import { pekiAddDays, pekiMondayOf } from "../../../shared/domain/peki/pekiRunEligibility.ts";

const MON0 = pekiMondayOf(START);
const DIST = { "5k": 5, "10k": 10, hm: 21.0975, m: 42.195 };
const at = (d, t = "18:00") => `${d}T${t}:00.000Z`;
const act = (id, day, min, pace) => ({ id, type: "running", date: at(day, "05:00"), duration: Math.round(min * 10) / 10,
  distance: Math.round(min * 60 / pace * 100) / 100, source: "screenshot", validationStatus: "user_confirmed" });
const hist = (weeks, pattern, pace) => {
  const a = [];
  for (let w = 1; w <= weeks; w++) for (const [d, m] of pattern) a.push(act(`h${w}-${d}`, pekiAddDays(MON0, -7 * w + d), m, pace));
  return a;
};
const BEGINNER = { goal: "10k", exp: "beginner", td: [2, 4, 6], pace: 450, acts: hist(3, [[1, 20], [3, 20], [5, 30]], 450) };
const raceAfter = (weeks) => pekiAddDays(MON0, 7 * weeks + 6); // Sunday of the last week: observation window = weeks
/** All eight Package 2 profiles (identical data) plus longer beginner build-up windows and the beginner scenarios. */
export const PROFILES = {
  ...Object.fromEntries(Object.entries(P2_PROFILES).map(([k, p]) => [k, { ...p, scenario: k === "BRK-HM" ? "break" : k === "DEC-10K" ? "decline" : "full" }])),
  "B-12": { ...BEGINNER, label: "Anfänger, 12 Wochen", race: raceAfter(12), scenario: "full" },
  "B-24": { ...BEGINNER, label: "Anfänger, 24 Wochen", race: raceAfter(24), scenario: "full" },
  "B-36": { ...BEGINNER, label: "Anfänger, 36 Wochen", goal: "hm", race: raceAfter(36), scenario: "full" },
  "B-52": { ...BEGINNER, label: "Anfänger, 52 Wochen", goal: "hm", race: raceAfter(52), scenario: "full" },
  "B-52-partial": { ...BEGINNER, label: "Anfänger 52 W, teilweise Planerfüllung", goal: "hm", race: raceAfter(52), scenario: "partial" },
  "B-52-poor": { ...BEGINNER, label: "Anfänger 52 W, wiederholt schlechte Verträglichkeit", goal: "hm", race: raceAfter(52), scenario: "poor" },
  "B-52-break": { ...BEGINNER, label: "Anfänger 52 W, Unterbrechung 3 Wochen", goal: "hm", race: raceAfter(52), scenario: "break", behaviour: { breakWeeks: [14, 15, 16] } },
  "B-52-stagnant": { ...BEGINNER, label: "Anfänger 52 W, stagnierend (läuft nur die Startdosis)", goal: "hm", race: raceAfter(52), scenario: "stagnant" },
  "B-52-rebuild": { ...BEGINNER, label: "Anfänger 52 W, Rückgang und erneuter Aufbau", goal: "hm", race: raceAfter(52), scenario: "rebuild", behaviour: { declineWeeks: [10, 11, 12, 13, 14] } },
  "B-52-variance": { ...BEGINNER, label: "Anfänger 52 W, normale Abweichungen (±10 % Dauer je Einheit)", goal: "hm", race: raceAfter(52), scenario: "variance" },
};
export const VARIANTS = { "2B": "Paket-2B-Stand (Basisprüfung + Anfängerschritt, 1-min-Raster SW-P2-09)",
  P3: "Paket 3 integriert, SW-P3-01…11 offen, MED gesperrt (B-5-Wochendecke, Distanzschutz, B-2-Signale blockieren)",
  "P3-MED": "Paket 3 integriert, zusätzlich MED-P3-1…3 offen (+5 min Wochendecke, Long Run ohne km-Deckel, Toleranz gegen B-2)" };
/** The MED variant only for the beginner profiles with complete fulfilment and the variance scenario. */
const SENSITIVITY = ["B-5K", "B-M", "B-12", "B-24", "B-36", "B-52", "B-52-variance"];
const APPROVALS_2B = ["SW-P2-01", "SW-P2-02", "SW-P2-03", "SW-P2-04", "SW-P2-05", "SW-P2-07", "SW-P2-09", "SW-P2-10"];
const P3_APPROVALS = { "2B": [], P3: [...P3_ALL_APPROVALS], "P3-MED": [...P3_ALL_APPROVALS, ...P3_MED_DECISIONS] };
const USER = "00000000-0000-4000-8000-0000000000e3";
const FRESH = { recovery: "fresh", complaints: "none" };
const READY = (day) => ({ reportedAt: at(day, "06:30"), recovery: "fresh", complaints: "none" });
const profileOf = (key, p) => ({ eventName: key, eventDate: p.race, distanceKm: DIST[p.goal], currentWeeklyKm: 0, recentLongestKm: 0, experience: p.exp, trainingDays: p.td,
  footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [], ...(p.self ?? {}), readiness: { reportedAt: at(START, "06:00"), recovery: "fresh", complaints: "none" } });
const units = (plan) => workoutsOf(plan).filter((w) => w.scientific && w.kind !== "race");
const inWeek = (plan, monday) => units(plan).filter((w) => pekiMondayOf(w.date) === monday);
const min = (w) => w.scientific.durationSeconds / 60;
const r1 = (x) => x === undefined || x === null ? x : Math.round(x * 10) / 10;
const weekMinutes = (plan, monday) => inWeek(plan, monday).reduce((s, w) => s + min(w), 0);
const isDeload = (plan, monday) => Boolean(plan.weeks.find((w) => pekiMondayOf(w.startsOn) === monday)?.scientific?.deload);
const isProtected = (plan, monday) => { const c = plan.weeks.find((w) => pekiMondayOf(w.startsOn) === monday); return !c || c.phase === "taper" || c.phase === "race" || Boolean(c.scientific?.deload) || inWeek(plan, monday).some((w) => (w.scientific.reasonCodes ?? []).includes("TAPER_PROTECT")); };

/** Server environment for one call sequence (state, activities and link rows of the simulated user). */
function serverFor(sim, now, variant) {
  const db = createScientificDb({ userId: USER, now: () => now, state: sim.state, activities: sim.acts });
  db.links = structuredClone(sim.links);
  db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true);
  const p2 = { scientific: TEST_ONLY_CONTEXT, foundations: FOUNDATIONS, approvals: new Set(APPROVALS_2B) };
  const p3 = { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P3_APPROVALS[variant]) };
  const deps = () => ({ ...db.deps(), package2Context: () => p2, package3Context: () => p3 });
  return { db, call: (body) => handleScientificAction(body, deps()) };
}
let seq = 0;
/** Preview + confirmation through the server. Returns { ok, status, body } – the committed state is in sim.state. */
async function step(sim, now, variant, kind) {
  const env = serverFor(sim, now, variant);
  const requestId = "req-p3sim-" + String(++seq).padStart(7, "0");
  const pv = await env.call({ action: "preview", kind, requestId, clientEngine: V, readiness: FRESH });
  if (pv.status !== 200 || pv.body.status !== "preview") return { ok: false, status: pv.body.status ?? pv.body.error, body: pv.body };
  const cf = await env.call({ action: "confirm", requestId, clientEngine: V });
  if (cf.status !== 200) return { ok: false, status: "confirm:" + cf.body.error, body: pv.body };
  // Idempotency: a replay of the same request id returns the stored result, never a second change.
  const replay = await env.call({ action: "confirm", requestId, clientEngine: V });
  if (replay.status !== 200 || !replay.body.replayed) sim.violations.push(now.slice(0, 10) + ":REPLAY_NOT_IDEMPOTENT");
  sim.state = env.db.state;
  return { ok: true, status: "confirmed", body: pv.body };
}
async function overview(sim, now, variant) {
  const r = await serverFor(sim, now, variant).call({ action: "package2", clientEngine: V, readiness: FRESH });
  return r.body;
}

/**
 * Independent checks of a committed state (reported, never corrected): document, plan invariants of the future weeks,
 * deload never above the regular week (P3-D), 200/80 (effective basis = min(long-term, current)), a P3 step changes one
 * axis only, no evidence unit is used twice.
 */
function audit(sim, prevPlan, from, today) {
  const plan = sim.state.plan;
  const tag = today + ":";
  const doc = validateScientificDocument(sim.state, today); if (doc) sim.violations.push(tag + "DOCUMENT:" + doc);
  const inv = validatePlanInvariants({ ...plan, weeks: plan.weeks.filter((w) => pekiMondayOf(w.startsOn) >= from) }, today); if (inv) sim.violations.push(tag + "INVARIANT:" + inv);
  let lastLoading = null;
  for (const w of plan.weeks) {
    const m = pekiMondayOf(w.startsOn);
    if (w.phase === "taper" || w.phase === "race") continue;
    const minutes = weekMinutes(plan, m);
    if (isDeload(plan, m)) { if (m >= from && lastLoading !== null && minutes > lastLoading + 1e-6) sim.violations.push(tag + "DELOAD_OVER_REGULAR@" + m); }
    // Reference: the regular week as planned (a later B-3 spacing removal of a single unit does not make it a lighter
    // regular week).
    else lastLoading = Math.max(minutes, w.scientific?.plannedMinutes ?? 0);
  }
  const sb = storedBasis(plan), eff = effectiveBasis(sb);
  if (sb.currentWeeklyMinutes !== undefined && eff.weeklyMinutes !== undefined && eff.weeklyMinutes > Math.min(sb.weeklyMinutes ?? Infinity, sb.currentWeeklyMinutes) + 1e-6) sim.violations.push(tag + "EFFECTIVE_OVER_CURRENT(200/80)");
  const uses = new Map();
  for (const a of plan.adjustments) {
    let c; try { c = JSON.parse(a.change); } catch { continue; }
    for (const u of c?.evidence?.units ?? []) uses.set(u, (uses.get(u) ?? 0) + 1);
    if (String(a.id).startsWith(PACKAGE3_ENTRY + "step:") && c.doseBefore && c.doseAfter && !prevPlan.adjustments.some((x) => x.id === a.id)) {
      const d0 = c.doseBefore, d1 = c.doseAfter;
      const longUp = (d1.long ?? 0) > (d0.long ?? 0), runsUp = d1.runs > d0.runs, volUp = d1.long === d0.long && d1.runs === d0.runs && d1.weeklyMinutes > d0.weeklyMinutes;
      if ([longUp, runsUp, volUp].filter(Boolean).length > 1) sim.violations.push(tag + "COMBINED_INCREASE");
    }
  }
  sim.evidenceReuse = [...uses].filter(([, n]) => n > 1).map(([u]) => u);
}

export async function simulate(key, variant) {
  const p = PROFILES[key];
  const r = generateScientificPlan({ profile: profileOf(key, p), activities: p.acts, now: at(START), context: SERVER_PILOT_CONTEXT, planId: "11111111-2222-4333-8444-555555555555", idPrefix: "s0" });
  if (r.status !== "planCandidate") throw new Error(key + ": " + r.status);
  const sim = { state: { schemaVersion: 1, plan: r.plan, history: [] }, acts: [...p.acts], links: [], violations: [], evidenceReuse: [] };
  const actMin = new Map(sim.acts.map((a) => [a.id, a.duration]));
  const b0 = storedBasis(sim.state.plan);
  const out = { key, label: p.label, variant, scenario: p.scenario, start: b0, rows: [], firstE: null, steps: 0, oneOff: null, rejected: [], negativeEvents: 0 };
  /** SIM runner: completes the open units of [from, to]; `fn` may shorten, lengthen or skip (returns minutes or null). */
  const run = (from, to, fn) => {
    for (const u of units(sim.state.plan)) {
      if (u.status !== "planned" || u.date < from || u.date > to || u.date >= p.race) continue;
      const res = fn(u);
      if (res === null) continue;
      const a = act("a-" + u.id, u.date, res.minutes, p.pace);
      sim.acts.push(a); actMin.set(a.id, a.duration); sim.links.push({ activity_id: a.id, workout_id: u.id });
      if (res.feedback.recovery !== "normal" || res.feedback.pain !== "none") out.negativeEvents += 1;
      Object.assign(u, { status: "completed", linkedActivityId: a.id, feedback: res.feedback });
    }
  };
  const fb = (d, extra = {}) => ({ rpe: 4, recovery: "normal", pain: "none", savedAt: at(d, "08:00"), ...extra });
  // SIM: the first, partial plan week (from START + 1) is executed as planned in every scenario.
  run(pekiAddDays(START, 1), pekiAddDays(MON0, 6), (u) => ({ minutes: min(u), feedback: fb(u.date) }));
  let oneOffDone = false;
  for (let w = 0; ; w++) {
    const monday = pekiAddDays(MON0, 7 * (w + 1));
    if (monday > p.race) break;
    const now = at(monday, "07:00");
    const nextMonday = pekiAddDays(monday, 7);
    const row = { week: w + 1, monday, decision: "–", blockers: [], evidence: [], review: null };
    const evidenceOf = (plan) => { try { return JSON.parse(plan.adjustments.at(-1).change).evidence?.units ?? []; } catch { return []; } };
    // 1) Package 2B basis review (server preview → confirmation).
    const before1 = sim.state.plan;
    const rv = await step(sim, now, variant, "basis_review");
    if (rv.ok) { row.review = "ok:" + (rv.body.package2?.details?.decision ?? "change"); row.evidence.push(...evidenceOf(sim.state.plan).map((u) => "R:" + u)); audit(sim, before1, nextMonday, monday); }
    else if (rv.status !== "no_change" && rv.status !== "locked") row.review = rv.status;
    const after = storedBasis(sim.state.plan);
    if (!out.firstE && b0.level !== "E" && b0.level !== "X" && after.level === "E") out.firstE = monday;
    // 2) Progression.
    const before2 = sim.state.plan;
    if (variant === "2B") {
      if (["I", "R"].includes(after.level)) {
        const st = await step(sim, now, variant, "beginner_step");
        if (st.ok) { row.decision = "beginner_step:" + (st.body.package2?.details?.axis ?? "?"); out.steps += 1; audit(sim, before2, nextMonday, monday); }
        else { row.decision = st.status === "no_step" ? "maintain" : st.status; row.blockers.push(...(st.body.reasons ?? [])); }
      } else { row.decision = "maintain"; row.blockers.push("NO_E_X_PROGRESSION_IN_2B"); }
    } else {
      const ov = await overview(sim, now, variant);
      const rec = ov.progression?.review;
      if (!rec) { row.decision = "locked"; row.blockers.push(...(ov.progression?.locked ?? [])); }
      else {
        row.decision = rec.recommendation + (rec.axis ? ":" + rec.axis : "");
        row.blockers.push(...rec.blockers, ...(rec.toleratedSignal ? ["B-2:" + rec.toleratedSignal + "→normale Abweichung (MED-P3-3)"] : []));
        if (rec.previewable) {
          const st = await step(sim, now, variant, "progression");
          if (st.ok) { out.steps += 1; row.evidence.push(...evidenceOf(sim.state.plan).map((u) => "P3:" + u)); audit(sim, before2, nextMonday, monday); }
          else { row.decision += " (" + st.status + ")"; out.rejected.push(monday + ":" + st.status + ":" + JSON.stringify(st.body.violation ?? st.body.reasons ?? [])); if (st.body.violation) sim.violations.push(monday + ":P3:" + st.body.violation); }
        }
      }
    }
    // 3) Profile behaviour: one confirmed one-off long-run step (M-4:20) through the server revision path.
    if (p.behaviour?.oneOffStepWeek !== undefined && !oneOffDone && w >= p.behaviour.oneOffStepWeek) {
      const before3 = sim.state.plan;
      const env = serverFor(sim, now, variant);
      const requestId = "req-p3sim-" + String(++seq).padStart(7, "0");
      const pv = await env.call({ action: "preview", kind: "revision", requestId, clientEngine: V, readiness: FRESH });
      const prop = (pv.body.proposals ?? []).find((x) => x.action === "progress_long");
      if (pv.body.status === "preview" && prop) {
        const cf = await env.call({ action: "confirm", requestId, clientEngine: V });
        out.oneOff = { monday, before: prop.before, after: prop.after, result: cf.status === 200 ? "confirmed" : cf.body.error };
        if (cf.status === 200) { sim.state = env.db.state; row.decision += " +one_off_long"; audit(sim, before3, nextMonday, monday); }
        oneOffDone = true;
      } else if (pv.status === 422) { out.oneOff = { monday, violation: pv.body.violation }; sim.violations.push(monday + ":ONE_OFF:" + pv.body.violation); oneOffDone = true; }
      else if (w >= p.behaviour.oneOffStepWeek + 6) { out.oneOff = { monday, none: (pv.body.proposals ?? []).map((x) => x.reason) }; oneOffDone = true; }
    }
    // 4) SIM runner: executes this week's planned units (never an unplanned extra unit).
    const bh = p.behaviour ?? {};
    const sc = p.scenario;
    const easyFirst = inWeek(sim.state.plan, monday).filter((x) => x.kind === "easy")[0]?.id;
    const order = inWeek(sim.state.plan, monday).map((x) => x.id);
    run(monday, pekiAddDays(monday, 6), (u) => {
      if (bh.breakWeeks?.includes(w)) return null;
      let m = min(u);
      let f = fb(u.date);
      if (sc === "partial" && w % 3 === 2 && u.id === easyFirst) { u.status = "missed"; return null; }
      if (sc === "poor" && (w % 6 === 4 || w % 6 === 5) && u.kind === "long") f = { ...f, recovery: "tired", rpe: 6 };
      if (sc === "stagnant") m = Math.min(m, u.kind === "long" ? 30 : 20);
      if (sc === "decline" && w >= 2) { if (u.kind === "long") { u.status = "missed"; return null; } m = Math.min(m, 30); }
      if (sc === "rebuild" && bh.declineWeeks?.includes(w)) m = Math.round(m * 0.6);
      // Normal deviations: every unit ±10 %; the activity keeps its full duration and distance (load is never reduced).
      if (sc === "variance") m = Math.round(m * [0.9, 1.05, 1.1, 0.95, 1.0, 0.92, 1.08][(w * 3 + order.indexOf(u.id)) % 7]);
      return { minutes: m, feedback: f };
    });
    // 5) Weekly matrix row (week of `monday`).
    const plan = sim.state.plan;
    const sb = storedBasis(plan), eff = effectiveBasis(sb);
    const us = inWeek(plan, monday);
    const long = Math.max(0, ...us.filter((x) => x.kind === "long").map(min));
    const planned = Math.round(us.reduce((s, x) => s + min(x), 0));
    const done = Math.round(us.filter((x) => x.status === "completed").reduce((s, x) => s + (actMin.get(x.linkedActivityId) ?? 0), 0));
    const container = plan.weeks.find((x) => pekiMondayOf(x.startsOn) === monday);
    const status = workoutsOf(plan).some((x) => x.kind === "race" && pekiMondayOf(x.date) === monday) ? "race"
      : container?.phase === "taper" || us.some((x) => (x.scientific.reasonCodes ?? []).includes("TAPER_PROTECT")) ? "taper" : container?.scientific?.deload ? "deload" : "–";
    const dose = plan.scientific.package3?.dose;
    Object.assign(row, { level: sb.level, longTerm: sb.weeklyMinutes, current: sb.currentWeeklyMinutes ?? null, currentD30: sb.currentD30Minutes ?? null, effWeekly: eff.weeklyMinutes, effD30: r1(eff.d30Minutes),
      planned, done, long: r1(long), share: planned ? Math.round(long / planned * 100) : 0, runs: us.length, status, consumed: consumedEvidence(plan).size,
      dose: dose ? `${dose.level}:${dose.weeklyMinutes}/${dose.runs}x/LR${dose.long ?? "-"}` : "-" });
    out.rows.push(row);
    void isProtected;
  }
  // Integrity: every activity of the plan period belongs to a planned unit (no unplanned extra run).
  const linked = new Set(workoutsOf(sim.state.plan).map((x) => x.linkedActivityId).filter(Boolean));
  out.extraUnits = sim.acts.filter((a) => a.id.startsWith("a-") && !linked.has(a.id)).length;
  out.violations = sim.violations;
  out.evidenceReuse = sim.evidenceReuse;
  out.end = storedBasis(sim.state.plan);
  out.endEffective = effectiveBasis(out.end);
  out.endDose = sim.state.plan.scientific.package3?.dose ?? null;
  Object.defineProperty(out, "state", { value: sim.state, enumerable: false });
  const longs = out.rows.filter((x) => x.status === "–").map((x) => x.long);
  out.maxLong = longs.length ? Math.max(...longs) : 0;
  return out;
}

export async function runAll() {
  const results = [];
  for (const key of Object.keys(PROFILES)) for (const v of Object.keys(VARIANTS)) if (v !== "P3-MED" || SENSITIVITY.includes(key)) results.push(await simulate(key, v));
  return results;
}

const cell = (x) => x === null || x === undefined ? "-" : String(x);
export function renderOutputs(results) {
  const lines = ["Package 3 simulation (real server path: preview → confirmation, integrated Package 3, synthetic test context), start " + START, ""];
  lines.push("Zusammenfassung: Profil | Variante | Start | Ende (gespeichert / wirksam) | Dosis Ende | max. LR | erstmals E | bestätigte Schritte | Regelverletzungen | Server-Ablehnungen | simulierte negative Ereignisse | Evidenz doppelt | ungeplante Einheiten");
  for (const r of results) lines.push(`${r.key} | ${r.variant} | ${r.start.level} ${r.start.weeklyMinutes}/${r.start.d30Minutes} | ${r.end.level} ${r.end.weeklyMinutes}/${r.end.d30Minutes} · wirksam ${r.endEffective.weeklyMinutes}/${r1(r.endEffective.d30Minutes)} | ${r.endDose ? r.endDose.weeklyMinutes + "/" + r.endDose.runs + "x/LR" + (r.endDose.long ?? "-") : "-"} | ${r.maxLong} | ${r.firstE ?? "-"} | ${r.steps} | ${r.violations.length} | ${r.rejected.length} | ${r.negativeEvents} | ${r.evidenceReuse.length} | ${r.extraUnits}`);
  lines.push("", "Regelverletzungen = vom Server oder von den unabhängigen Prüfungen gemeldete Regelbrüche; simulierte negative Ereignisse = vom SIM-Läufer gemeldete schlechte Verträglichkeit (keine echten Verletzungen; echte Verletzungen sind nicht simulierbar).");
  lines.push("");
  for (const r of results) {
    lines.push(`== ${r.key} (${r.label}) · ${VARIANTS[r.variant]} · Szenario ${r.scenario}`);
    lines.push(`   Start: ${r.start.level} · Basis ${r.start.weeklyMinutes} · d30 ${r.start.d30Minutes}`);
    if (r.oneOff) lines.push(`   Einmaliger Long-Run-Schritt (Server-Revision): ${JSON.stringify(r.oneOff)}`);
    if (r.rejected.length) lines.push(`   Server-Ablehnungen: ${JSON.stringify(r.rejected.slice(0, 4))}`);
    lines.push("   Wo | Montag | Stufe | Basis lang | belegt W/d30 | wirksam W/d30 | P3-Dosis | Plan | gelaufen | LR | LR-% | Einh. | Prüfung | Empfehlung | Sperren | Evidenz | verbraucht | Status");
    for (const x of r.rows) lines.push(`   ${x.week} | ${x.monday} | ${x.level} | ${cell(x.longTerm)} | ${cell(x.current)}/${cell(x.currentD30)} | ${cell(x.effWeekly)}/${cell(x.effD30)} | ${x.dose} | ${x.planned} | ${x.done} | ${x.long} | ${x.share} | ${x.runs} | ${cell(x.review)} | ${x.decision} | ${x.blockers.join(",") || "-"} | ${x.evidence.length ? x.evidence.length + " Einh." : "-"} | ${x.consumed} | ${x.status}`);
    lines.push(`   Ende: ${r.end.level} · Basis ${r.end.weeklyMinutes} · d30 ${r.end.d30Minutes} · wirksam ${r.endEffective.weeklyMinutes}/${r1(r.endEffective.d30Minutes)}${r.firstE ? " · erstmals E am " + r.firstE : ""} · Verletzungen ${r.violations.length}${r.violations.length ? " " + JSON.stringify(r.violations.slice(0, 4)) : ""}`);
    lines.push("");
  }
  const json = JSON.stringify(results.map((r) => ({ key: r.key, variant: r.variant, scenario: r.scenario, start: r.start, end: r.end, endEffective: r.endEffective, firstE: r.firstE, steps: r.steps,
    endDose: r.endDose, maxLong: r.maxLong, oneOff: r.oneOff, violations: r.violations, rejected: r.rejected, negativeEvents: r.negativeEvents, evidenceReuse: r.evidenceReuse, extraUnits: r.extraUnits, rows: r.rows })), null, 1) + "\n";
  return { json, text: lines.join("\n").replace(/\n+$/, "") + "\n" };
}

export const GOLDEN_DIR = fileURLToPath(new URL(".", import.meta.url));
async function main() {
  const { json, text } = renderOutputs(await runAll());
  writeFileSync(GOLDEN_DIR + "package3-sim-results.json", json);
  writeFileSync(GOLDEN_DIR + "package3-sim-output.txt", text);
  console.log(text.split("\n\n")[1]);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
