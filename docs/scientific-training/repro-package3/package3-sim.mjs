// Package 3 – reproducible simulation: Paket-2B stand vs. proposed Package 3 progression rules (diagnostic, locked).
// Run: node --experimental-strip-types --no-warnings docs/scientific-training/repro-package3/package3-sim.mjs
// Synthetic data only; synthetic test_only context and synthetic approvals. In production every Package 2 and Package 3
// entry point stays locked (package2.ts, package3.ts) and Scientific is off.
//
// REAL (unchanged production code): planner (B-5, caps, deload, F-6 taper), basis assessment, B-2 context, B-4 evidence,
// basis review → preview → validateScientificRevision → confirmation (Package 2B), beginner step (2B variant), the
// one-off long-run step through adaptScientificPlan → serverValidateNext (M-4:20; fixes the 2B simulation limit),
// package2Consistency, validatePlanInvariants, validateScientificDocument.
// PROTOTYPE (package3.ts, not integrated): start dose, progression decision, corridor, dose application with real library
// units (buildWorkout). SIM (this script): the runner's behaviour per scenario, all confirmations "yes", and re-applying
// the confirmed P3 dose after a confirmed basis revision (in an integration the planner would honour the persisted dose).
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TEST_ONLY_CONTEXT } from "../../../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan } from "../../../shared/domain/peki/scientific/planner.ts";
import { adaptScientificPlan } from "../../../shared/domain/peki/scientific/adapt.ts";
import { serverValidateNext } from "../../../shared/domain/peki/scientific/server.ts";
import { b2Context } from "../../../shared/domain/peki/scientific/protection.ts";
import { consumedEvidence } from "../../../shared/domain/peki/scientific/evidence.ts";
import { digestOf, validatePlanInvariants, workoutsOf } from "../../../shared/domain/peki/scientific/revision.ts";
import { validateScientificDocument } from "../../../shared/domain/peki/scientific/planDocument.ts";
import { decideBasisPreview, effectiveBasis, package2Consistency, previewBasisChange, previewBeginnerStep, reviewBasis, storedBasis } from "../../../shared/domain/peki/scientific/package2.ts";
import { P3_ALL_APPROVALS, PACKAGE3_DRAFT, applyDeltaEX, applyDose, beginnerStartDose, fitDose, doseMinutes, doseOfPlan, doseRuns, isProtectedWeek, personalLongCap, progressionDecision, toleratedDeviation, weekCeiling, weekFacts } from "../../../shared/domain/peki/scientific/package3.ts";
import { FOUNDATIONS, PROFILES as P2_PROFILES, START } from "../repro-package2/package2-sim.mjs";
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
  P3: "Paket-3-Vorschlag praxisnah (+5 min absolut, Toleranz 80 %, Prototyp, gesperrt)",
  "P3-strict": "Vergleich: erster Paket-3-Entwurf strikt (min(5 min, 10 %), 1-min-Raster, B-5 = 5 %)" };
/** The strict comparison variant only for the beginner profiles with complete fulfilment and the variance scenario. */
const SENSITIVITY = ["B-5K", "B-M", "B-12", "B-24", "B-36", "B-52", "B-52-variance"];
const APPROVALS_2B = ["SW-P2-01", "SW-P2-02", "SW-P2-03", "SW-P2-04", "SW-P2-05", "SW-P2-07", "SW-P2-09", "SW-P2-10"];
const READY = (day) => ({ reportedAt: at(day, "06:30"), recovery: "fresh", complaints: "none" });
const profileOf = (key, p) => ({ eventName: key, eventDate: p.race, distanceKm: DIST[p.goal], currentWeeklyKm: 0, recentLongestKm: 0, experience: p.exp, trainingDays: p.td,
  footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [], ...(p.self ?? {}), readiness: { reportedAt: at(START, "06:00"), recovery: "fresh", complaints: "none" } });
const units = (plan) => workoutsOf(plan).filter((w) => w.scientific && w.kind !== "race");
const inWeek = (plan, monday) => units(plan).filter((w) => pekiMondayOf(w.date) === monday);
const min = (w) => w.scientific.durationSeconds / 60;
const r1 = (x) => x === undefined || x === null ? x : Math.round(x * 10) / 10;

/** Mondays whose long run is consumed evidence (B-4) – a long-run step may not rest on them again. */
function consumedLongWeeks(plan) {
  const consumed = consumedEvidence(plan);
  return [...new Set(workoutsOf(plan).filter((w) => w.kind === "long" && consumed.has(w.id)).map((w) => pekiMondayOf(w.date)))];
}
/**
 * Validators with the P3 caps of the rule set. Practical rule set: the production validators compare with d30 × 1.1 and
 * weekly × 1.05; the sim validates a copy whose reference is scaled so that exactly the SW-P3-10 limits
 * (max(d30 × 1.1, d30 + 5), max(weekly × 1.05, weekly + 5)) are enforced – in an integration the validators would take
 * the approved rule directly. Everything else (template, hard days, quality spacing, absolute caps, document) is unchanged.
 */
function forRules(plan, rules) {
  if (rules !== "practical") return { plan, exceptionRatio: undefined };
  const b = plan.scientific.basis;
  const d30 = b.d30Minutes === undefined ? undefined : personalLongCap(b.d30Minutes) / H_PDF;
  const weekly = b.weeklyMinutes ?? (b.level === "E" || b.level === "X" ? undefined : 75);
  return { plan: { ...plan, scientific: { ...plan.scientific, basis: { ...b, ...(d30 !== undefined ? { d30Minutes: d30 } : {}) } } }, exceptionRatio: weekly ? weekCeiling(weekly) / weekly : undefined };
}
const H_PDF = 1.1;
function checks(prev, next, from, today, rules = "strict") {
  const v = [];
  const adj = forRules(next.plan, rules);
  for (const c of package2Consistency(adj.plan, from, adj.exceptionRatio ? { exceptionRatio: adj.exceptionRatio } : {})) v.push("CONSISTENCY:" + c.code + "@" + c.date);
  // Invariants for the re-planned weeks (from `from`); the kept current week is not re-validated (as in production, where
  // a confirmed revision keeps it unchanged).
  const inv = validatePlanInvariants({ ...adj.plan, weeks: adj.plan.weeks.filter((w) => pekiMondayOf(w.startsOn) >= from) }, today); if (inv) v.push("INVARIANT:" + inv);
  const doc = validateScientificDocument(next, today); if (doc) v.push("DOCUMENT:" + doc);
  const past = (s) => digestOf(s.plan.weeks.filter((w) => pekiMondayOf(w.startsOn) < from));
  if (past(prev) !== past(next)) v.push("PAST_WEEKS_CHANGED");
  if (prev.plan.planId !== next.plan.planId) v.push("PLAN_ID_CHANGED");
  return v;
}

export function simulate(key, variant) {
  const p = PROFILES[key];
  const isP3 = variant !== "2B";
  const rules = variant === "P3" ? "practical" : "strict";
  const ctx2 = { scientific: TEST_ONLY_CONTEXT, foundations: FOUNDATIONS, approvals: new Set(APPROVALS_2B) };
  const ctx3 = { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P3_ALL_APPROVALS) };
  const r = generateScientificPlan({ profile: profileOf(key, p), activities: p.acts, now: at(START), context: TEST_ONLY_CONTEXT, planId: "11111111-2222-4333-8444-555555555555", idPrefix: "s0" });
  if (r.status !== "planCandidate") throw new Error(key + ": " + r.status);
  let state = { schemaVersion: 1, plan: r.plan, history: [] };
  const acts = [...p.acts];
  const actMin = new Map(acts.map((a) => [a.id, a.duration]));
  const b0 = storedBasis(state.plan);
  const out = { key, label: p.label, variant, scenario: p.scenario, start: b0, rows: [], violations: [], firstE: null, steps: 0, oneOff: null, evidenceReuse: [], extraUnits: 0 };
  // P3 state (in an integration: persisted in plan.scientific.package3).
  const p3 = { dose: null, delta: { long: null, extraEasy: 0 }, lastAxis: undefined, previousDose: undefined, pendingSince: null, stepFrom: pekiMondayOf(START), n: 0, usedWeeks: new Set(), reviewsWithoutAdoption: 0 };
  const isI = () => ["I", "R"].includes(state.plan.scientific.basis.level);
  if (isP3) {
    const ref = effectiveBasis(storedBasis(state.plan));
    const first = doseOfPlan(state.plan, START);
    const start = first && beginnerStartDose({ ref: { level: ref.level, weekly: ref.weeklyMinutes, d30: ref.d30Minutes, l30: ref.l30Km }, current: first, sessionsAvailable: p.td.length }, ctx3);
    if (start && start.dose) {
      const next = { ...state, plan: applyDose(state.plan, start.dose, MON0, "p3s0") };
      const v = checks(state, next, MON0, START, rules);
      if (!v.length) { state = next; p3.dose = start.dose; out.startDose = { from: first, to: start.dose, reasons: start.reasons }; } else out.violations.push(...v.map((x) => "START:" + x));
    }
  }
  let oneOffDone = false;
  // SIM: the first, partial plan week (from START + 1) is executed as planned in every scenario.
  for (const u of inWeek(state.plan, MON0).filter((x) => x.status === "planned" && x.date > START && x.date < p.race)) {
    const a = act("a-" + u.id, u.date, min(u), p.pace);
    acts.push(a); actMin.set(a.id, a.duration);
    Object.assign(u, { status: "completed", linkedActivityId: a.id, feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: at(u.date, "08:00") } });
  }
  for (let w = 0; ; w++) {
    const monday = pekiAddDays(MON0, 7 * (w + 1));
    if (monday > p.race) break;
    const now = at(monday, "07:00");
    const nextMonday = pekiAddDays(monday, 7);
    const row = { week: w + 1, monday, decision: "–", blockers: [], evidence: [], review: null };
    // 1) Basis review → preview → validateScientificRevision → confirmation (both variants, real Package 2B path).
    const review = reviewBasis({ state, activities: acts, now, readiness: READY(monday) }, ctx2);
    if (review?.status === "review" && review.decision !== "not_due" && review.decision !== "protected_phase") {
      row.review = review.decision + (review.changed ? "" : "(=)");
      // Practical rule set (SW-P3-11): single/normal deviations trigger no lowering revision – a "lower" needs the share of
      // done/planned minutes over the last four complete loading weeks below 80 %. Interruption, safety and R stay as they are.
      let skipLower = false;
      if (rules === "practical" && review.decision === "lower") {
        const wk = [];
        for (let m = pekiAddDays(monday, -7); m >= MON0 && wk.length < 4; m = pekiAddDays(m, -7)) { const f = weekFacts(state.plan, m, (id) => actMin.get(id)); if (!f.protected && f.units) wk.push(f); }
        const share = wk.reduce((s2, f) => s2 + f.doneMinutes, 0) / Math.max(1, wk.reduce((s2, f) => s2 + f.plannedMinutes, 0));
        if (wk.length === 4 && share >= PACKAGE3_DRAFT.tolerance.value.reviewLowerBelowShare) { skipLower = true; row.review += "→keine Revision (Toleranz " + Math.round(share * 100) + " %)"; }
      }
      if (review.changed && !skipLower) {
        const preview = previewBasisChange({ state, activities: acts, now, requestId: `${key}-r-${monday}`, review }, ctx2);
        const decision = preview.ok ? decideBasisPreview(preview, { state, activities: acts, now }, "confirm") : null;
        if (decision?.status === "confirmed") {
          row.review += "→ok";
          if (review.window.evidenceUnits.length) row.evidence.push(...review.window.evidenceUnits.map((id) => "R:" + id));
          let next = decision.state;
          // SIM: re-apply the confirmed P3 dose after the planner re-planned (integration: planner honours the dose).
          if (isP3) {
            const lvlI = ["I", "R"].includes(next.plan.scientific.basis.level);
            if (lvlI && p3.dose && next.plan.scientific.basis.level !== "R") {
              // A lowered corridor shrinks the confirmed dose (reduction only); a raised one keeps it.
              const e2 = effectiveBasis(storedBasis(next.plan));
              const fitted = fitDose(p3.dose, p.goal, { level: e2.level, weekly: e2.weeklyMinutes, d30: e2.d30Minutes, l30: e2.l30Km }, next.plan.scientific.pace.easyBand, rules);
              if (JSON.stringify(fitted) !== JSON.stringify(p3.dose)) { row.decision = "reduce:corridor_lowered"; p3.dose = fitted; p3.previousDose = fitted; }
              next = { ...next, plan: applyDose(next.plan, p3.dose, preview.effectiveFrom, `p3a${w}`) };
            }
            else if (!lvlI && (p3.delta.long !== null || p3.delta.extraEasy)) next = { ...next, plan: applyDeltaEX(next.plan, p3.delta, preview.effectiveFrom, `p3a${w}`, rules) };
            if (next.plan.scientific.basis.level === "R") { p3.dose = null; p3.delta = { long: null, extraEasy: 0 }; }
            const v = checks(decision.state, next, preview.effectiveFrom, monday, rules);
            if (v.length) { out.violations.push(...v.map((x) => monday + ":" + x)); next = decision.state; }
            // Adoption: the confirmed dose is now covered by the reference → the corridor moves; previous dose = adopted dose.
            const eff = effectiveBasis(storedBasis(next.plan));
            const covered = p3.dose ? doseMinutes(p3.dose) <= (eff.weeklyMinutes ?? 75) + 1e-6 && (p3.dose.long ?? 0) <= (eff.d30Minutes ?? 0) + 1e-6 : true;
            if (covered) { p3.pendingSince = null; p3.previousDose = p3.dose ?? undefined; }
            if (!lvlI && p3.delta.extraEasy) p3.delta = { long: p3.delta.long, extraEasy: 0 };
          }
          state = next;
          p3.reviewsWithoutAdoption = 0;
        } else row.review += "→" + (preview.ok ? decision?.status + ":" + (decision?.reason ?? "") : preview.reason);
      } else p3.reviewsWithoutAdoption += 1;
    }
    const after = storedBasis(state.plan);
    if (!out.firstE && b0.level !== "E" && b0.level !== "X" && after.level === "E") out.firstE = monday;
    // 2) Progression.
    if (variant === "2B" && isI()) {
      const prev = previewBeginnerStep({ state, activities: acts, now, requestId: `${key}-b-${monday}` }, ctx2);
      if (prev.ok) {
        const decision = decideBasisPreview(prev, { state, activities: acts, now }, "confirm");
        if (decision.status === "confirmed") { state = decision.state; row.decision = "beginner_step:" + prev.details.axis; out.steps += 1; row.evidence.push(...(prev.next.plan.adjustments.at(-1) ? [] : [])); }
        else row.decision = "beginner_step_rejected", row.blockers.push(decision.reason ?? decision.status);
      } else { row.decision = prev.reason === "no_step" ? "maintain" : prev.reason; row.blockers.push(...prev.detail); }
    } else if (variant === "2B") {
      row.decision = "maintain"; row.blockers.push("NO_E_X_PROGRESSION_IN_2B");
    } else {
      const eff = effectiveBasis(storedBasis(state.plan));
      const ref = { level: eff.level, weekly: eff.weeklyMinutes, d30: eff.d30Minutes, l30: eff.l30Km };
      const complete = [];
      for (let m = pekiAddDays(monday, -7); m >= pekiMondayOf(START); m = pekiAddDays(m, -7)) complete.push(weekFacts(state.plan, m, (id) => actMin.get(id)));
      const lvlI = isI();
      const planned = doseOfPlan(state.plan, nextMonday) ?? doseOfPlan(state.plan, monday);
      const cur = lvlI ? (p3.dose ?? planned) : planned;
      const nextUnits = inWeek(state.plan, nextMonday);
      const usedDays = new Set(nextUnits.map((u) => u.date));
      const freeNonAdjacentDay = Array.from({ length: 7 }, (_, i) => pekiAddDays(nextMonday, i)).some((d) => p.td.includes(new Date(d + "T12:00:00Z").getUTCDay()) && !usedDays.has(d)
        && ![...usedDays].some((u) => Math.abs(Math.round((Date.parse(u) - Date.parse(d)) / 864e5)) <= 1));
      const ctxB2 = b2Context(state, acts, now, READY(monday));
      let loadSignal = ctxB2.safety.state !== "normal" && ctxB2.safety.state !== "unknown" ? "SAFETY_" + ctxB2.safety.state : ctxB2.loadSignal;
      // Practical rule set (SW-P3-11): a week-budget or spike signal caused only by planned units run within the normal
      // deviation (≤ +10 % of the plan, distance within the P3 caps) is a normal deviation, not a load signal. Negative
      // feedback (RECOVERY_REDUCE) and safety states stay unchanged.
      if (rules === "practical" && (loadSignal === "WEEK_BUDGET_REVIEW" || loadSignal === "DISTANCE_SPIKE_REVIEW")) {
        const recent = workoutsOf(state.plan).filter((u) => u.linkedActivityId && u.date >= pekiAddDays(monday, -7) && u.date < monday && u.scientific);
        const pace = state.plan.scientific.pace.easyBand?.min ?? p.pace;
        const ok = recent.every((u) => {
          const a = acts.find((x) => x.id === u.linkedActivityId);
          const l30 = Math.max(0, ...acts.filter((x) => x.date.slice(0, 10) >= pekiAddDays(u.date, -29) && x.date.slice(0, 10) < u.date).map((x) => x.distance));
          return toleratedDeviation({ runKm: a.distance, runMinutes: a.duration, plannedMinutes: min(u), l30Km: l30 || undefined, easyPaceMin: pace });
        });
        const w7 = recent.reduce((s2, u) => s2 + (actMin.get(u.linkedActivityId) ?? 0), 0);
        const plannedWeek = recent.reduce((s2, u) => s2 + min(u), 0);
        const budgetOk = loadSignal !== "WEEK_BUDGET_REVIEW" || w7 <= Math.max(weekCeiling(eff.weeklyMinutes ?? 75), plannedWeek * (1 + PACKAGE3_DRAFT.tolerance.value.overPlan)) + 1e-6;
        if (ok && budgetOk) { row.blockers.push("B-2:" + loadSignal + "→normale Abweichung"); loadSignal = null; }
      }
      const sinceStep = complete.map((f) => f.monday).filter((m) => m >= p3.stepFrom && !p3.usedWeeks.has(m));
      const dec = cur && ref.level !== "R" ? progressionDecision({ goal: p.goal, ref, dose: cur, easyPace: state.plan.scientific.pace.easyBand,
        weeks: complete, sinceStep, nextWeekProtected: isProtectedWeek(state.plan, nextMonday), freeNonAdjacentDay, sessionsAvailable: p.td.length,
        ...(loadSignal ? { loadSignal } : {}), consumedLongWeeks: consumedLongWeeks(state.plan), rules, lastAxis: p3.lastAxis, ...(p3.previousDose ? { previousDose: p3.previousDose } : {}), adoptionPending: p3.pendingSince !== null && !(doseMinutes(cur) <= (ref.weekly ?? 75) + 1e-6 && (cur.long ?? 0) <= (ref.d30 ?? 0) + 1e-6) }, ctx3)
        : { status: "decided", decision: ref.level === "R" ? "block" : "maintain", blockers: ref.level === "R" ? ["R_PATH"] : ["PROTECTED_PHASE"], reasons: [], evidenceWeeks: [] };
      row.decision = dec.decision + (dec.axis ? ":" + dec.axis : "");
      row.blockers.push(...dec.blockers);
      if (p3.reviewsWithoutAdoption >= 3 && dec.decision !== "develop_long" && dec.decision !== "develop_volume") row.blockers.push("STAGNATION_HINT");
      const changes = ["develop_long", "develop_volume", "change_frequency", "reduce"].includes(dec.decision) && JSON.stringify(dec.dose) !== JSON.stringify(cur);
      if (changes && !isProtectedWeek(state.plan, nextMonday)) {
        p3.n += 1;
        let nextPlan;
        let delta = p3.delta;
        if (lvlI) nextPlan = applyDose(state.plan, dec.dose, nextMonday, `p3s${p3.n}`);
        else {
          delta = { long: dec.dose.long !== cur.long ? dec.dose.long : p3.delta.long, extraEasy: p3.delta.extraEasy + Math.max(0, dec.dose.easy.reduce((s, x) => s + x, 0) - cur.easy.reduce((s, x) => s + x, 0)) };
          nextPlan = applyDeltaEX(state.plan, delta, nextMonday, `p3s${p3.n}`, rules);
        }
        const next = { ...state, plan: nextPlan };
        const v = checks(state, next, nextMonday, monday, rules);
        if (v.length) { row.decision += " (abgelehnt)"; row.blockers.push(...v); out.violations.push(...v.map((x) => monday + ":P3:" + x)); }
        else {
          const reuse = (dec.evidenceWeeks ?? []).filter((m) => p3.usedWeeks.has(m));
          if (reuse.length) out.evidenceReuse.push(monday + ":" + reuse.join(","));
          for (const m of dec.evidenceWeeks ?? []) p3.usedWeeks.add(m);
          row.evidence.push(...(dec.evidenceWeeks ?? []).map((m) => "W:" + m));
          state = next; out.steps += 1;
          if (dec.decision === "reduce") p3.pendingSince = null; else p3.pendingSince = monday;
          // A reduction becomes the new reference dose (no flip-back); a step remembers the dose it started from.
          const prevDose = dec.decision === "reduce" ? dec.dose : cur;
          if (lvlI) { p3.previousDose = prevDose; p3.dose = dec.dose; } else { p3.previousDose = prevDose; p3.delta = delta; }
          p3.lastAxis = dec.axis ?? p3.lastAxis; p3.stepFrom = nextMonday;
        }
      }
    }
    // 3) Profile behaviour: one confirmed one-off long-run step (M-4:20) through the REAL adaptive revision path.
    if (p.behaviour?.oneOffStepWeek !== undefined && !oneOffDone && w >= p.behaviour.oneOffStepWeek) {
      const res = adaptScientificPlan({ state, activities: acts, now, context: TEST_ONLY_CONTEXT, requestId: `${key}-oneoff-${monday}`, readiness: READY(monday) });
      const step = res.proposals.find((x) => x.action === "progress_long");
      if (res.preview && step) {
        const linked = workoutsOf(state.plan).filter((x) => x.linkedActivityId).map((x) => x.id);
        const violation = serverValidateNext("revision", state, res.preview.next, monday, linked, b2Context(state, acts, now, READY(monday)));
        out.oneOff = { monday, before: step.before, after: step.after, violation: violation ?? null };
        if (!violation) { state = res.preview.next; row.decision += " +one_off_long"; }
        oneOffDone = true;
      } else if (w >= p.behaviour.oneOffStepWeek + 6) { out.oneOff = { monday, none: res.proposals.map((x) => x.reason) }; oneOffDone = true; }
    }
    // 4) SIM runner: executes this week's planned units (never an unplanned extra unit).
    const bh = p.behaviour ?? {};
    const sc = p.scenario;
    for (const u of inWeek(state.plan, monday).filter((x) => x.status === "planned" && x.date > START && x.date < p.race)) {
      if (bh.breakWeeks?.includes(w)) continue;
      let m = min(u);
      let fb = { rpe: 4, recovery: "normal", pain: "none", savedAt: at(u.date, "08:00") };
      if (sc === "partial" && w % 3 === 2 && u.kind === "easy" && inWeek(state.plan, monday).filter((x) => x.kind === "easy").indexOf(u) === 0) { u.status = "missed"; continue; }
      if (sc === "poor" && (w % 6 === 4 || w % 6 === 5) && u.kind === "long") fb = { ...fb, recovery: "tired", rpe: 6 };
      if (sc === "stagnant") m = Math.min(m, u.kind === "long" ? 30 : 20);
      if (sc === "decline" && w >= 2) { if (u.kind === "long") { u.status = "missed"; continue; } m = Math.min(m, 30); }
      if (sc === "rebuild" && bh.declineWeeks?.includes(w)) m = Math.round(m * 0.6);
      if (sc === "variance") m = Math.round(m * [0.9, 1.05, 1.1, 0.95, 1.0, 0.92, 1.08][(w * 3 + inWeek(state.plan, monday).indexOf(u)) % 7]);
      const a = act("a-" + u.id, u.date, m, p.pace);
      acts.push(a); actMin.set(a.id, a.duration);
      Object.assign(u, { status: "completed", linkedActivityId: a.id, feedback: fb });
    }
    // 5) Weekly matrix row (week of `monday`).
    const sb = storedBasis(state.plan), eff = effectiveBasis(sb);
    const us = inWeek(state.plan, monday);
    const long = Math.max(0, ...us.filter((x) => x.kind === "long").map(min));
    const planned = Math.round(us.reduce((s, x) => s + min(x), 0));
    const done = Math.round(us.filter((x) => x.status === "completed").reduce((s, x) => s + (actMin.get(x.linkedActivityId) ?? 0), 0));
    const container = state.plan.weeks.find((x) => pekiMondayOf(x.startsOn) === monday);
    const status = us.some((x) => x.kind === "race") || workoutsOf(state.plan).some((x) => x.kind === "race" && pekiMondayOf(x.date) === monday) ? "race"
      : container?.phase === "taper" || us.some((x) => (x.scientific.reasonCodes ?? []).includes("TAPER_PROTECT")) ? "taper" : container?.scientific?.deload ? "deload" : "–";
    Object.assign(row, { level: sb.level, longTerm: sb.weeklyMinutes, current: sb.currentWeeklyMinutes ?? null, currentD30: sb.currentD30Minutes ?? null, effWeekly: eff.weeklyMinutes, effD30: r1(eff.d30Minutes),
      planned, done, long: r1(long), share: planned ? Math.round(long / planned * 100) : 0, runs: us.length, status, consumed: consumedEvidence(state.plan).size + p3.usedWeeks.size });
    out.rows.push(row);
  }
  // Integrity: in "full" scenarios every activity of the plan period belongs to a planned unit (no unplanned extra run).
  const linked = new Set(workoutsOf(state.plan).map((x) => x.linkedActivityId).filter(Boolean));
  out.extraUnits = acts.filter((a) => a.id.startsWith("a-") && !linked.has(a.id)).length;
  out.end = storedBasis(state.plan);
  out.endEffective = effectiveBasis(out.end);
  return out;
}

export function runAll() {
  const results = [];
  for (const key of Object.keys(PROFILES)) for (const v of Object.keys(VARIANTS)) if (v !== "P3-strict" || SENSITIVITY.includes(key)) results.push(simulate(key, v));
  return results;
}

const cell = (x) => x === null || x === undefined ? "-" : String(x);
export function renderOutputs(results) {
  const lines = ["Package 3 simulation (real engine + Package 2B path + locked Package 3 prototype, synthetic test context), start " + START, ""];
  lines.push("Zusammenfassung: Profil | Variante | Start | Ende (gespeichert / wirksam) | erstmals E | bestätigte Schritte | Verletzungen | Evidenz doppelt | ungeplante Einheiten");
  for (const r of results) lines.push(`${r.key} | ${r.variant} | ${r.start.level} ${r.start.weeklyMinutes}/${r.start.d30Minutes} | ${r.end.level} ${r.end.weeklyMinutes}/${r.end.d30Minutes} · wirksam ${r.endEffective.weeklyMinutes}/${r1(r.endEffective.d30Minutes)} | ${r.firstE ?? "-"} | ${r.steps} | ${r.violations.length} | ${r.evidenceReuse.length} | ${r.extraUnits}`);
  lines.push("");
  for (const r of results) {
    lines.push(`== ${r.key} (${r.label}) · ${VARIANTS[r.variant]} · Szenario ${r.scenario}`);
    lines.push(`   Start: ${r.start.level} · Basis ${r.start.weeklyMinutes} · d30 ${r.start.d30Minutes}` + (r.startDose ? ` · Startdosis ${JSON.stringify(r.startDose.from)} → ${JSON.stringify(r.startDose.to)} (${r.startDose.reasons.join(",")})` : ""));
    if (r.oneOff) lines.push(`   Einmaliger Long-Run-Schritt (adaptScientificPlan → serverValidateNext): ${JSON.stringify(r.oneOff)}`);
    lines.push("   Wo | Montag | Stufe | Basis lang | belegt W/d30 | wirksam W/d30 | Plan | gelaufen | LR | LR-% | Einh. | Prüfung | Entscheidung | Sperren | Evidenz | verbraucht | Status");
    for (const x of r.rows) lines.push(`   ${x.week} | ${x.monday} | ${x.level} | ${cell(x.longTerm)} | ${cell(x.current)}/${cell(x.currentD30)} | ${cell(x.effWeekly)}/${cell(x.effD30)} | ${x.planned} | ${x.done} | ${x.long} | ${x.share} | ${x.runs} | ${cell(x.review)} | ${x.decision} | ${x.blockers.join(",") || "-"} | ${x.evidence.length ? x.evidence.join(",") : "-"} | ${x.consumed} | ${x.status}`);
    lines.push(`   Ende: ${r.end.level} · Basis ${r.end.weeklyMinutes} · d30 ${r.end.d30Minutes} · wirksam ${r.endEffective.weeklyMinutes}/${r1(r.endEffective.d30Minutes)}${r.firstE ? " · erstmals E am " + r.firstE : ""} · Verletzungen ${r.violations.length}${r.violations.length ? " " + JSON.stringify(r.violations.slice(0, 4)) : ""}`);
    lines.push("");
  }
  const json = JSON.stringify(results.map((r) => ({ key: r.key, variant: r.variant, scenario: r.scenario, start: r.start, end: r.end, endEffective: r.endEffective, firstE: r.firstE, steps: r.steps,
    startDose: r.startDose ?? null, oneOff: r.oneOff, violations: r.violations, evidenceReuse: r.evidenceReuse, extraUnits: r.extraUnits, rows: r.rows })), null, 1) + "\n";
  return { json, text: lines.join("\n").replace(/\n+$/, "") + "\n" };
}

export const GOLDEN_DIR = fileURLToPath(new URL(".", import.meta.url));
function main() {
  const { json, text } = renderOutputs(runAll());
  writeFileSync(GOLDEN_DIR + "package3-sim-results.json", json);
  writeFileSync(GOLDEN_DIR + "package3-sim-output.txt", text);
  console.log(text.split("\n\n")[1]);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
