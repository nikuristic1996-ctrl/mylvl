// Package 2 – reproducible simulation with the REAL engine and the REAL (locked, draft) Package 2 components.
// Run: node --experimental-strip-types --no-warnings docs/scientific-training/repro-package2/package2-sim.mjs
// Synthetic data only. Package 2 is evaluated with a synthetic test_only context and synthetic approvals; in production
// every Package 2 entry point stays locked (shared/domain/peki/scientific/package2.ts).
//
// Real: planner (incl. B-5 weekly budget, caps, deload/taper), basis assessment, B-2 signals, B-4 evidence, Package 1
// capacity check, Package 2 review/preview/confirm, beginner step, build-up decision, consistency check.
// SIM (this script): executing the plan as activities with tolerated feedback, applying a confirmed beginner step to the
// week's units, the one-off long-run step of M-4:20 (as a B-4 revision entry), runner behaviour, all confirmations "yes".
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TEST_ONLY_CONTEXT } from "../../../shared/domain/peki/scientific/config.ts";
import { buildWorkout, generateScientificPlan } from "../../../shared/domain/peki/scientific/planner.ts";
import { assessBasis } from "../../../shared/domain/peki/scientific/observation.ts";
import { goalCapacity } from "../../../shared/domain/peki/scientific/package1.ts";
import { RUNNING_FOUNDATIONS } from "../../../shared/domain/peki/scientific/runningFoundations.ts";
import { template, totalSeconds } from "../../../shared/domain/peki/scientific/library.ts";
import { REVISION_PREFIX } from "../../../shared/domain/peki/scientific/revision.ts";
import { PACKAGE2_DRAFT, buildUpDecision, decideBasisPreview, package2Consistency, previewBasisChange, previewBeginnerStep, reviewBasis, storedBasis, toleratedBeginnerWeeks } from "../../../shared/domain/peki/scientific/package2.ts";
import { pekiAddDays, pekiMondayOf } from "../../../shared/domain/peki/pekiRunEligibility.ts";

export const START = "2026-12-23";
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
const BLOCKS = ["beginner_plan", "basis_rebasing", "build_up_plan", "goal_capacity_check"];
export const FOUNDATIONS = {
  documented: new Set(BLOCKS.flatMap((k) => RUNNING_FOUNDATIONS[k].approvals)),
  values: Object.fromEntries(BLOCKS.map((k) => [k, Object.fromEntries(Object.keys(RUNNING_FOUNDATIONS[k].parameters).map((n) => [n, 1]))])),
  enabled: new Map(BLOCKS.map((k) => [k, "sim"])),
};
const BASE_APPROVALS = ["SW-P2-01", "SW-P2-02", "SW-P2-03", "SW-P2-04", "SW-P2-05", "SW-P2-07", "SW-P2-10"];
export const VARIANTS = {
  today: { label: "heute (ohne Paket 2)", approvals: null },
  p2: { label: "Paket 2, B-5 wirksam, 5-min-Raster", approvals: BASE_APPROVALS },
  p2fine: { label: "Paket 2, B-5 wirksam, 1-min-Raster (SW-P2-09)", approvals: [...BASE_APPROVALS, "SW-P2-09"] },
  p2exc: { label: "Diagnose: + I-Ausnahme, Feinraster, Long-Run-Anteil (SW-P2-08/09/11, gesperrt)", approvals: [...BASE_APPROVALS, "SW-P2-08", "SW-P2-09", "SW-P2-11"] },
};

export const PROFILES = {
  "B-5K": { label: "Anfänger, 5-km-Ziel", goal: "5k", exp: "beginner", race: "2027-06-12", td: [2, 4, 6], pace: 450, acts: hist(3, [[1, 20], [3, 20], [5, 30]], 450) },
  "B-M": { label: "Anfänger, Marathonziel", goal: "m", exp: "beginner", race: "2027-10-17", td: [2, 4, 6], pace: 450, acts: hist(3, [[1, 20], [3, 20], [5, 30]], 450) },
  "S-HM": { label: "Erfahren, kurze App-Historie", goal: "hm", exp: "experienced", race: "2027-05-02", td: [1, 3, 4, 0], pace: 340,
    self: { currentWeeklyKm: 40, recentLongestKm: 18, recentConsistencyWeeks: 16 }, acts: hist(1, [[1, 45], [3, 50], [6, 95]], 340) },
  "R-10K": { label: "Regelmässiger 10-km-Läufer", goal: "10k", exp: "experienced", race: "2027-04-18", td: [2, 4, 0], pace: 375, acts: hist(4, [[1, 35], [3, 40], [6, 60]], 375) },
  "HM-2h": { label: "Halbmarathon unter 2 h", goal: "hm", exp: "experienced", race: "2027-05-02", td: [1, 3, 4, 0], pace: 360, acts: hist(4, [[0, 40], [2, 45], [3, 40], [6, 80]], 360) },
  "M-4:20": { label: "Erstmarathon 4:20 h", goal: "m", exp: "experienced", race: "2027-05-16", td: [1, 2, 4, 6], pace: 370, acts: hist(4, [[1, 45], [2, 50], [4, 45], [6, 105]], 370),
    behaviour: { oneOffStepWeek: 1 } },
  "BRK-HM": { label: "Unterbrechung (3 Wochen)", goal: "hm", exp: "experienced", race: "2027-06-06", td: [1, 3, 4, 0], pace: 360, acts: hist(4, [[0, 40], [2, 45], [3, 40], [6, 80]], 360),
    behaviour: { breakWeeks: [4, 5, 6] } },
  "DEC-10K": { label: "Stagnierend/rückläufig", goal: "10k", exp: "experienced", race: "2027-05-30", td: [2, 4, 0], pace: 375, acts: hist(4, [[1, 35], [3, 40], [6, 60]], 375),
    behaviour: { fromWeek: 2, fixedRunMinutes: 30, skipLong: true } },
};

const profileOf = (key, p) => ({ eventName: key, eventDate: p.race, distanceKm: DIST[p.goal], currentWeeklyKm: 0, recentLongestKm: 0, experience: p.exp, trainingDays: p.td,
  footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [], ...(p.self ?? {}),
  readiness: { reportedAt: at(START, "06:00"), recovery: "fresh", complaints: "none" } });
const units = (plan) => plan.weeks.flatMap((w) => w.workouts).filter((w) => w.scientific && w.kind !== "race");
const inWeek = (plan, monday) => units(plan).filter((w) => w.date >= monday && w.date <= pekiAddDays(monday, 6));
const taperFrom = (plan) => plan.scientific.phases.find((x) => x.phase === "taper")?.from ?? plan.profile.eventDate;
const isProtected = (plan, monday) => monday >= taperFrom(plan) || plan.weeks.some((w) => pekiMondayOf(w.startsOn) === monday && w.scientific?.deload)
  || inWeek(plan, monday).some((w) => (w.scientific.reasonCodes ?? []).includes("DELOAD_WEEK"));
const minutes = (w) => w.scientific.durationSeconds / 60;
const shape = (plan, monday) => { const us = inWeek(plan, monday); return { minutes: Math.round(us.reduce((s, w) => s + minutes(w), 0)), long: Math.max(0, ...us.filter((w) => w.kind === "long").map(minutes)), runs: us.length }; };
export function simulate(key, variantKey, opts = {}) {
  const p = PROFILES[key], variant = VARIANTS[variantKey];
  const ctx = variant.approvals && { scientific: TEST_ONLY_CONTEXT, foundations: FOUNDATIONS, approvals: new Set(variant.approvals) };
  const exceptionOpen = Boolean(variant.approvals?.includes("SW-P2-08"));
  const r = generateScientificPlan({ profile: profileOf(key, p), activities: p.acts, now: at(START), context: TEST_ONLY_CONTEXT, planId: "11111111-2222-4333-8444-555555555555", idPrefix: "s0" });
  if (r.status !== "planCandidate") throw new Error(key + ": " + r.status);
  let state = { schemaVersion: 1, plan: r.plan, history: [] };
  const acts = [...p.acts];
  const b0 = storedBasis(state.plan);
  const out = { key, label: p.label, variant: variantKey, start: { ...b0, plan: shape(state.plan, pekiAddDays(MON0, 7)) }, checkpoints: [], steps: [], violations: [], firstE: null };
  let checkFrom = null;
  let mode = "race_plan";
  for (let w = 0; ; w++) {
    const monday = pekiAddDays(MON0, 7 * (w + 1));
    if (monday > p.race) break;
    const now = at(monday, "07:00");
    // 1. Four-week review → preview → explicit confirmation.
    if (ctx) {
      const review = reviewBasis({ state, activities: acts, now, readiness: { reportedAt: at(monday, "06:30"), recovery: "fresh", complaints: "none" } }, ctx);
      if (review?.status === "review" && review.decision !== "not_due" && review.decision !== "protected_phase") {
        let preview = null, decision = null;
        checkFrom = monday;
        if (review.changed && opts.captureFirstChange) return { state, activities: acts, now, review, ctx };
        if (review.changed) {
          preview = previewBasisChange({ state, activities: acts, now, requestId: `${key}-${monday}`, review }, ctx);
          if (preview.ok) {
            decision = decideBasisPreview(preview, { state, activities: acts, now }, "confirm");
            if (decision.status === "confirmed") {
              state = decision.state; checkFrom = preview.effectiveFrom;
            }
          }
        }
        const after = storedBasis(state.plan);
        if (!out.firstE && b0.level !== "E" && b0.level !== "X" && after.level === "E") out.firstE = monday;
        out.checkpoints.push({ date: monday, decision: review.decision, changed: review.changed, confirmed: decision?.status ?? null,
          previewError: preview && !preview.ok ? preview.reason + ":" + preview.detail.join(",") : decision?.reason ?? null,
          proposed: review.next, basis: after, documentedMedian: review.window.documentedMedian, plannedMedian: review.window.plannedMedian, longRef: review.window.longRefMinutes,
          freshLongRef: review.window.freshLongRefMinutes, complete: review.window.complete, consistent: review.window.consistent, reasons: review.reasons });
      }
    }
    // 2. Beginner step through the real preview → validation → confirmation path (Package 2B): the server-side preview
    //    re-plans from the next Monday with the confirmed dose (one axis, B-5 kept; exception and fine grid only where
    //    separately approved). Nothing is written into the plan outside this path.
    if (ctx && state.plan.scientific.basis.level === "I") {
      const tol = toleratedBeginnerWeeks(state.plan, monday);
      const prev = previewBeginnerStep({ state, activities: acts, now, requestId: `${key}-b-${monday}` }, ctx);
      if (prev.ok) {
        const decision = decideBasisPreview(prev, { state, activities: acts, now }, "confirm");
        if (decision.status === "confirmed") {
          state = decision.state; checkFrom = prev.effectiveFrom;
          const dose = state.plan.scientific.package2.beginnerDose;
          out.steps.push({ date: prev.effectiveFrom, axis: prev.details.axis, week: `${prev.details.weekBefore} → ${prev.details.weekAfter}`, envelope: prev.details.envelope, draftUnit: dose.fine });
        } else out.steps.push({ date: prev.effectiveFrom, axis: null, rejected: [decision.reason ?? decision.status] });
      } else if (prev.reason === "no_step" && tol.weeks >= 2) {
        out.steps.push({ date: pekiAddDays(monday, 7), axis: null, rejected: prev.detail });
      }
    }
    // The current week keeps its units after a confirmation (no retroactive change); the new basis governs from effectiveFrom.
    if (ctx) for (const v of package2Consistency(state.plan, checkFrom && checkFrom > monday ? checkFrom : monday, { exceptionRatio: exceptionOpen ? PACKAGE2_DRAFT.beginnerEnvelopeExceptionRatio.value : undefined })) {
      if (!out.violations.some((x) => x.date === v.date && x.code === v.code)) out.violations.push(v);
    }
    // 3. SIM: the runner executes the week (tolerated feedback) according to the behaviour.
    const bh = p.behaviour ?? {};
    let allDone = true;
    for (const u of inWeek(state.plan, monday).filter((x) => x.status === "planned" && x.date >= pekiAddDays(START, 1) && x.date < p.race)) {
      if (bh.breakWeeks?.includes(w)) { allDone = false; continue; }
      let m = minutes(u);
      if (bh.oneOffStepWeek === w && u.kind === "long") {
        // One confirmed one-off long-run step (+5 min, B-4 revision entry with evidence), executed as planned.
        const target = u.scientific.durationSeconds + 300;
        const bigger = template(u.scientific.templateId).variants.find((v) => totalSeconds(v.segments) === target);
        if (!bigger) { acts.push(act("a-" + u.id, u.date, m, p.pace)); Object.assign(u, { status: "completed", linkedActivityId: "a-" + u.id, feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: at(u.date, "08:00") } }); continue; }
        const step = buildWorkout({ id: u.id + "-step", date: u.date, week: u.week, templateId: u.scientific.templateId, variant: bigger.key, status: "active",
          reasons: [...(u.scientific.reasonCodes ?? []), "LONG_RUN_STEP_CANDIDATE"], pace: state.plan.scientific.pace, profile: state.plan.profile });
        const week = state.plan.weeks.find((x) => x.workouts.includes(u));
        week.workouts[week.workouts.indexOf(u)] = step;
        state.plan.adjustments.push({ id: REVISION_PREFIX + "sim-step", createdAt: at(monday, "06:00"), reason: "SIM one-off step",
          change: JSON.stringify({ before: [u], after: [step], evidence: { kind: "long", units: units(state.plan).filter((x) => x.kind === "long" && x.status === "completed").map((x) => x.id) } }) });
        m = minutes(step);
        acts.push(act("a-" + step.id, step.date, m, p.pace));
        Object.assign(step, { status: "completed", linkedActivityId: "a-" + step.id, feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: at(step.date, "08:00") } });
        continue;
      }
      if (bh.fromWeek !== undefined && w >= bh.fromWeek) {
        if (bh.skipLong && u.kind === "long") { allDone = false; continue; }
        m = Math.min(m, bh.fixedRunMinutes);
      }
      acts.push(act("a-" + u.id, u.date, m, p.pace));
      Object.assign(u, { status: "completed", linkedActivityId: "a-" + u.id, feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: at(u.date, "08:00") } });
    }
    // today: diagnostic snapshot every 4 weeks (the plan never changes).
    if (!ctx && w > 0 && w % 4 === 0 && monday < taperFrom(state.plan)) {
      const doc = assessBasis({ profile: state.plan.profile, activities: acts, today: monday, now });
      out.checkpoints.push({ date: monday, decision: "keine (heute)", basis: storedBasis(state.plan), documented: { level: doc.level, weekly: doc.weeklyMinutes, d30: doc.d30Minutes } });
    }
    const cp = out.checkpoints[out.checkpoints.length - 1];
    if (cp && cp.date === monday) {
      cp.plan = shape(state.plan, monday);
      cp.capacity = goalCapacity(state.plan, FOUNDATIONS)?.state;
      if (ctx) { const bu = buildUpDecision({ plan: state.plan, today: monday, currentMode: mode }, ctx); if (bu?.status === "evaluated") mode = bu.mode; cp.buildUp = bu?.status === "evaluated" ? `${bu.mode}/${bu.transition} (${bu.remainingWeeks}/${bu.requiredWeeks} W)` : bu?.status; }
    }
  }
  out.end = { ...storedBasis(state.plan) };
  return out;
}

export function runAll() {
  const results = [];
  for (const key of Object.keys(PROFILES)) for (const variantKey of Object.keys(VARIANTS)) results.push(simulate(key, variantKey));
  return results;
}

/** Golden outputs (package2-sim-results.json, package2-sim-output.txt) exactly as written to disk; compared by the tests. */
/** Package 2B: the currently evidenced load (plan dose) when it is below the long-term basis. */
const belegt = (b) => b.currentWeeklyMinutes !== undefined || b.currentD30Minutes !== undefined ? ` (belegt ${b.currentWeeklyMinutes ?? "-"}/${b.currentD30Minutes ?? "-"})` : "";
export function renderOutputs(results) {
  const lines = ["Package 2 simulation (real engine + locked Package 2 draft components, synthetic test context), start " + START, ""];
  for (const r of results) {
    lines.push(`== ${r.key} (${r.label}) · ${VARIANTS[r.variant].label}`);
    lines.push(`   Start: ${r.start.level} · Basis ${r.start.weeklyMinutes} · d30 ${r.start.d30Minutes} · Plan ${r.start.plan.minutes}/${r.start.plan.long}`);
    for (const c of r.checkpoints) {
      lines.push(`   ${c.date} ${c.decision}${c.confirmed ? " → " + c.confirmed : ""}${c.previewError ? " [" + c.previewError + "]" : ""} | gespeichert ${c.basis.level} ${c.basis.weeklyMinutes}/${c.basis.d30Minutes}${belegt(c.basis)}`
        + (c.documentedMedian !== undefined ? ` | Doku-Median ${c.documentedMedian} vs Plan ${c.plannedMedian}, LR2× ${c.longRef ?? "-"} (frisch ${c.freshLongRef ?? "-"}), vollst. ${c.complete ? "ja" : "nein"}` : "")
        + (c.documented ? ` | Doku ${c.documented.level} ${c.documented.weekly}/${c.documented.d30}` : "")
        + ` | Woche ${c.plan?.minutes}/${c.plan?.long} (${c.plan?.runs})` + (c.capacity ? ` | Kap. ${c.capacity}` : "") + (c.buildUp ? ` | Aufbau ${c.buildUp}` : "")
        + (c.reasons?.length ? ` | ${c.reasons.join(",")}` : ""));
    }
    for (const s of r.steps) lines.push(`     Schritt ${s.date}: ${s.axis ? s.axis + " " + s.week + " (B-5 " + s.envelope.b5 + (s.envelope.used === "exception_draft" ? ", AUSNAHME bis " + s.envelope.exceptionLimit : "") + ")" + (s.draftUnit ? " [Feinraster-Einheit]" : "") : "abgelehnt " + s.rejected.join(" ")}`);
    lines.push(`   Ende: ${r.end.level} · Basis ${r.end.weeklyMinutes} · d30 ${r.end.d30Minutes}${belegt(r.end)}${r.firstE ? " · erstmals E am " + r.firstE : ""} · Konsistenzverletzungen ${r.violations.length}${r.violations.length ? " " + JSON.stringify(r.violations.slice(0, 3)) : ""}`);
    lines.push("");
  }
  return { json: JSON.stringify(results, null, 1) + "\n", text: lines.join("\n").replace(/\n+$/, "") + "\n" };
}

export const GOLDEN_DIR = fileURLToPath(new URL(".", import.meta.url));

function main() {
  const { json, text } = renderOutputs(runAll());
  writeFileSync(GOLDEN_DIR + "package2-sim-results.json", json);
  writeFileSync(GOLDEN_DIR + "package2-sim-output.txt", text);
  console.log(text);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
