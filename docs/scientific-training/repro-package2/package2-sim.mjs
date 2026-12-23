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
import { generateScientificPlan, longRunCaps } from "../../../shared/domain/peki/scientific/planner.ts";
import { assessBasis } from "../../../shared/domain/peki/scientific/observation.ts";
import { goalCapacity } from "../../../shared/domain/peki/scientific/package1.ts";
import { RUNNING_FOUNDATIONS } from "../../../shared/domain/peki/scientific/runningFoundations.ts";
import { template } from "../../../shared/domain/peki/scientific/library.ts";
import { REVISION_PREFIX } from "../../../shared/domain/peki/scientific/revision.ts";
import { PACKAGE2_DRAFT, buildUpDecision, decideBasisPreview, package2Consistency, previewBasisChange, proposeBeginnerStep, reviewBasis, storedBasis } from "../../../shared/domain/peki/scientific/package2.ts";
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
  p2exc: { label: "Diagnose: + I-Ausnahme (SW-P2-08, gesperrt)", approvals: [...BASE_APPROVALS, "SW-P2-08", "SW-P2-09"] },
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
const W04 = (key) => template("W04").variants.find((v) => v.key === key);
const W07 = (min) => template("W07").variants.find((v) => Number(v.key) === min);

/** SIM: apply a confirmed beginner dose to the open units of a loading week (library variants; fine-grid long = draft unit). */
function applyDose(plan, monday, dose, p, fromDay) {
  const us = inWeek(plan, monday).filter((w) => w.status === "planned" && w.date >= fromDay);
  const easy = us.filter((w) => w.kind === "easy").sort((a, b) => a.date.localeCompare(b.date));
  const long = us.find((w) => w.kind === "long");
  if (!easy.length && !long) return;
  const setEasy = (w, m) => { const v = W04(String(m)); Object.assign(w.scientific, { templateId: "W04", variant: v.key, segments: v.segments, durationSeconds: m * 60 }); w.durationMinutes = m; };
  dose.easy.slice(0, easy.length).forEach((m, i) => setEasy(easy[i], m));
  if (long && dose.long !== null) {
    const v = W07(dose.long);
    Object.assign(long.scientific, v ? { variant: v.key, segments: v.segments, durationSeconds: dose.long * 60 }
      : { variant: String(dose.long), durationSeconds: dose.long * 60, reasonCodes: [...new Set([...(long.scientific.reasonCodes ?? []), "P2_DRAFT_FINE_GRID"])] });
    long.durationMinutes = dose.long;
  }
  for (let i = easy.length; i < dose.easy.length; i++) {
    const day = freeDay(plan, monday, p, fromDay);
    if (!day) break;
    const week = plan.weeks.find((w) => w.workouts.some((x) => x.date >= monday && x.date <= pekiAddDays(monday, 6)));
    const base = structuredClone(easy[0] ?? long);
    const w = { ...base, id: `p2f-${day}`, date: day, kind: "easy", status: "planned", scientific: { ...base.scientific, reasonCodes: ["P2_BEGINNER_FREQUENCY"] } };
    setEasy(w, dose.easy[i]);
    week.workouts.push(w);
    week.workouts.sort((a, b) => a.date.localeCompare(b.date));
  }
}
function freeDay(plan, monday, p, fromDay) {
  const used = inWeek(plan, monday).map((w) => w.date);
  return Array.from({ length: 7 }, (_, i) => pekiAddDays(monday, i)).find((d) => d >= fromDay && !used.includes(d)
    && p.td.includes(new Date(d + "T12:00:00Z").getUTCDay()) && !used.some((u) => Math.abs(Date.parse(u) - Date.parse(d)) <= 864e5));
}
const weekDose = (plan, monday) => {
  const us = inWeek(plan, monday), long = us.find((w) => w.kind === "long");
  return { easy: us.filter((w) => w.kind === "easy").map(minutes).sort((a, b) => a - b), long: long ? minutes(long) : null };
};
/** A confirmed dose is carried into a re-planned week only if it fits the NEW stored basis (B-5, caps, I limits). */
function doseFits(dose, plan, p, exceptionOpen) {
  const b = plan.scientific.basis;
  if (b.level !== "I") return false;
  const total = dose.easy.reduce((s, m) => s + m, 0) + (dose.long ?? 0);
  const limit = (b.weeklyMinutes ?? 75) * (exceptionOpen ? PACKAGE2_DRAFT.beginnerEnvelopeExceptionRatio.value : 1.05);
  const caps = longRunCaps(p.goal, "I", b);
  return total <= limit + 1e-6 && dose.easy.length + (dose.long !== null ? 1 : 0) <= 3 && (dose.long ?? 0) <= Math.min(caps.minutesCap ?? caps.absoluteMinutes, caps.kmCap * p.pace / 60) + 1e-6;
}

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
  const beginner = { tolerated: 0, lastAxis: undefined, dose: null };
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
              if (!(beginner.dose && doseFits(beginner.dose, state.plan, p, exceptionOpen))) beginner.dose = null;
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
    // 2. Beginner step (level I, loading weeks, B-5 kept; exception and fine grid only where separately approved).
    const prot = isProtected(state.plan, monday);
    if (ctx && state.plan.scientific.basis.level === "I" && !prot && inWeek(state.plan, monday).length) {
      if (beginner.dose) applyDose(state.plan, monday, beginner.dose, p, monday);
      const now0 = weekDose(state.plan, monday);
      const step = proposeBeginnerStep({ goal: p.goal, basis: storedBasis(state.plan), toleratedLoadWeeks: beginner.tolerated, lastAxis: beginner.lastAxis, easyPaceSecondsPerKm: p.pace,
        week: { easyMinutes: now0.easy, longMinutes: now0.long, protected: prot, freeNonAdjacentDay: Boolean(freeDay(state.plan, monday, p, monday)) } }, ctx);
      if (step.status === "step") {
        beginner.dose = { easy: step.after.easyMinutes, long: step.after.longMinutes }; beginner.lastAxis = step.axis; beginner.tolerated = 0;
        applyDose(state.plan, monday, beginner.dose, p, monday);
        out.steps.push({ date: monday, axis: step.axis, week: `${step.weekBefore} → ${step.weekAfter}`, envelope: step.envelope, draftUnit: step.draftUnit });
      } else if (step.status === "no_step" && beginner.tolerated >= 2) {
        out.steps.push({ date: monday, axis: null, rejected: step.reasons, checks: step.checks.map((c) => `${c.axis}:${c.reason}${c.weekAfter ? "(" + c.weekAfter + ")" : ""}`), envelope: step.envelope });
      }
      if (!beginner.dose) beginner.dose = weekDose(state.plan, monday);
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
        const step = structuredClone(u);
        step.id = u.id + "-step"; step.scientific.durationSeconds += 300; step.scientific.reasonCodes = [...(step.scientific.reasonCodes ?? []), "LONG_RUN_STEP_CANDIDATE"];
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
    if (!prot && allDone && inWeek(state.plan, monday).length) beginner.tolerated += 1;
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
export function renderOutputs(results) {
  const lines = ["Package 2 simulation (real engine + locked Package 2 draft components, synthetic test context), start " + START, ""];
  for (const r of results) {
    lines.push(`== ${r.key} (${r.label}) · ${VARIANTS[r.variant].label}`);
    lines.push(`   Start: ${r.start.level} · Basis ${r.start.weeklyMinutes} · d30 ${r.start.d30Minutes} · Plan ${r.start.plan.minutes}/${r.start.plan.long}`);
    for (const c of r.checkpoints) {
      lines.push(`   ${c.date} ${c.decision}${c.confirmed ? " → " + c.confirmed : ""}${c.previewError ? " [" + c.previewError + "]" : ""} | gespeichert ${c.basis.level} ${c.basis.weeklyMinutes}/${c.basis.d30Minutes}`
        + (c.documentedMedian !== undefined ? ` | Doku-Median ${c.documentedMedian} vs Plan ${c.plannedMedian}, LR2× ${c.longRef ?? "-"} (frisch ${c.freshLongRef ?? "-"}), vollst. ${c.complete ? "ja" : "nein"}` : "")
        + (c.documented ? ` | Doku ${c.documented.level} ${c.documented.weekly}/${c.documented.d30}` : "")
        + ` | Woche ${c.plan?.minutes}/${c.plan?.long} (${c.plan?.runs})` + (c.capacity ? ` | Kap. ${c.capacity}` : "") + (c.buildUp ? ` | Aufbau ${c.buildUp}` : "")
        + (c.reasons?.length ? ` | ${c.reasons.join(",")}` : ""));
    }
    for (const s of r.steps) lines.push(`     Schritt ${s.date}: ${s.axis ? s.axis + " " + s.week + " (B-5 " + s.envelope.b5 + (s.envelope.used === "exception_draft" ? ", AUSNAHME bis " + s.envelope.exceptionLimit : "") + ")" + (s.draftUnit ? " [Entwurfseinheit]" : "") : "abgelehnt " + s.checks.join(" ")}`);
    lines.push(`   Ende: ${r.end.level} · Basis ${r.end.weeklyMinutes} · d30 ${r.end.d30Minutes}${r.firstE ? " · erstmals E am " + r.firstE : ""} · Konsistenzverletzungen ${r.violations.length}${r.violations.length ? " " + JSON.stringify(r.violations.slice(0, 3)) : ""}`);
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
