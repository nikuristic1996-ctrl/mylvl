// Package 4 – reproducible simulation through the REAL server path (integrated, locked in production).
// Run (absolute path!): node --experimental-strip-types --no-warnings "$PWD/docs/scientific-training/repro-package4/package4-sim.mjs"
// Synthetic data only; synthetic test_only context and approvals injected as test context. In production Package 2, 3 and 4
// stay locked and Scientific is off.
//
// REAL: the plan (create), every basis review, progression step and pace step is a server preview + confirmation
// (handleScientificAction → validators → in-memory DB mirror with CAS, fingerprint, link table, expiry, idempotency).
// SIM: the runner. Units are linked to new activities with tolerated feedback (in production the separate link path), races
// are recorded or only entered, and every recommendation is confirmed. No plan, state or pace is edited by this script.
// Each scenario also runs with Package 4 locked ("control"): this shows what Package 4 changes in the planned minutes.
import { writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { SCIENTIFIC_ENGINE_VERSION as V, TEST_ONLY_CONTEXT } from "../../../shared/domain/peki/scientific/config.ts";
import { handleScientificAction } from "../../../shared/domain/peki/scientific/server.ts";
import { validatePlanInvariants, workoutsOf } from "../../../shared/domain/peki/scientific/revision.ts";
import { validateScientificDocument } from "../../../shared/domain/peki/scientific/planDocument.ts";
import { P3_ALL_APPROVALS } from "../../../shared/domain/peki/scientific/package3.ts";
import { P4_ALL_APPROVALS } from "../../../shared/domain/peki/scientific/package4.ts";
import { RUNNING_FOUNDATIONS } from "../../../shared/domain/peki/scientific/runningFoundations.ts";
import { FOUNDATIONS as P2_FOUNDATIONS, PROFILES as P2_PROFILES, START } from "../repro-package2/package2-sim.mjs";
import { createScientificDb } from "../../../tests/support/scientificDbFake.mjs";
import { pekiAddDays, pekiMondayOf } from "../../../shared/domain/peki/pekiRunEligibility.ts";

const MON0 = pekiMondayOf(START), HM = 21.0975, M = 42.195;
const DIST = { "5k": 5, "10k": 10, hm: HM, m: M };
const at = (d, t = "07:00") => `${d}T${t}:00.000Z`;
const day = (week, offset = 0) => pekiAddDays(MON0, 7 * week + offset);
const ref = (distanceKm, timeMinutes, date, kind = "race_best") => ({ distanceKm, timeMinutes, date, kind, source: "self_reported" });
const run = (id, d, minutes, km) => ({ id, type: "running", date: at(d, "05:00"), duration: Math.round(minutes * 10) / 10, distance: Math.round(km * 100) / 100, source: "screenshot", validationStatus: "user_confirmed" });
const recorded = (r) => run("race-" + r.date, r.date, r.timeMinutes, r.distanceKm);
/** Four complete weeks before the start: [days after Monday, minutes]. */
const hist = (perWeek, pace) => [1, 2, 3, 4].flatMap((w) => perWeek.map(([o, min]) => { const d = pekiAddDays(MON0, -7 * w + o); return run("h-" + d, d, min, min * 60 / pace); }));
const BASE = { ...P2_PROFILES,
  "R-M": { goal: "m", exp: "experienced", race: "2027-05-16", td: [1, 2, 4, 6], pace: 345, acts: hist([[0, 55], [1, 60], [3, 55], [5, 135]], 345) },
  "R-5K": { goal: "5k", exp: "experienced", race: "2027-04-18", td: [2, 4, 0], pace: 350, acts: hist([[1, 40], [3, 40], [5, 60]], 350) } };
/** Foundations of Packages 1/2 and 4, all synthetic. */
const P4_BLOCKS = ["pace_from_reference", "race_specific_quality", "goal_time_check"];
export const FOUNDATIONS = {
  documented: new Set([...P2_FOUNDATIONS.documented, ...P4_BLOCKS.flatMap((k) => RUNNING_FOUNDATIONS[k].approvals)]),
  values: { ...P2_FOUNDATIONS.values, ...Object.fromEntries(P4_BLOCKS.map((k) => [k, Object.fromEntries(Object.keys(RUNNING_FOUNDATIONS[k].parameters).map((n) => [n, 1]))])) },
  enabled: new Map([...P2_FOUNDATIONS.enabled, ...P4_BLOCKS.map((k) => [k, "sim"])]),
};

/** `refs`: performances of the plan profile; `events`: later races (week, offset) – `rec` = also recorded as an activity. */
export const SCENARIOS = {
  "5K-beginner": { label: "Anfänger, 5 km, eigene Zeit 5 km 36:00", base: "B-5K", refs: [ref(5, 36, "2026-12-06")] },
  "M-beginner": { label: "Anfänger, Marathonziel, 5 km 36:00", base: "B-M", refs: [ref(5, 36, "2026-12-06")], goalMin: 300 },
  "10K-experienced": { label: "Erfahrener 10-km-Läufer, 10 km 52:00 (aufgezeichnet)", base: "R-10K", refs: [ref(10, 52, "2026-12-20")], rec: true, goalMin: 51, events: [{ week: 7, offset: 6, km: 10, minutes: 51.8, rec: true }] },
  "HM-sub2": { label: "Halbmarathon unter 2 h, 10 km 54:30", base: "HM-2h", refs: [ref(10, 54.5, "2026-12-13")], goalMin: 119, events: [{ week: 8, offset: 6, km: 10, minutes: 54, rec: true }] },
  "M-4:20": { label: "Marathon 4:20 h, HM 2:02", base: "M-4:20", refs: [ref(HM, 122, "2026-12-06")], goalMin: 260, events: [{ week: 9, offset: 6, km: HM, minutes: 121, rec: true }] },
  "M-experienced": { label: "Erfahrener Marathonläufer mit ausreichender Ausdauerbasis, HM 1:45", base: "R-M", refs: [ref(HM, 105, "2026-12-20")], rec: true, goalMin: 225, events: [{ week: 8, offset: 6, km: HM, minutes: 104.5, rec: true }] },
  "5K-experienced": { label: "Erfahrener 5-km-Läufer, 5 km 23:00", base: "R-5K", refs: [ref(5, 23, "2026-12-20")], rec: true, goalMin: 22, events: [{ week: 7, offset: 6, km: 5, minutes: 22.9, rec: true }] },
  "HM-short-history": { label: "Erfahren, 1 Woche App-Historie, 10 km 50:00", base: "S-HM", refs: [ref(10, 50, "2026-12-06")], goalMin: 110 },
  "10K-no-reference": { label: "Keine geeignete Referenz (Test ohne Aufzeichnung)", base: "R-10K", refs: [ref(5, 26, "2026-12-05", "training_test")], goalMin: 50 },
  "M-ambitious": { label: "Ehrgeizige Zielzeit 3:45 bei HM 2:02", base: "M-4:20", refs: [ref(HM, 122, "2026-12-06")], goalMin: 225 },
  "10K-improved": { label: "Verbesserung: 10 km 52:00 → 49:30 in Woche 6 → 48:30 in Woche 11", base: "R-10K", refs: [ref(10, 52, "2026-12-13")], rec: true, goalMin: 50, events: [{ week: 6, offset: 6, km: 10, minutes: 49.5, rec: true }, { week: 11, offset: 6, km: 10, minutes: 48.5, rec: true }] },
  "10K-worse": { label: "Verschlechterung: 52:00 → 55:00 (Woche 4) → 55:30 (Woche 7)", base: "R-10K", refs: [ref(10, 52, "2026-12-20")], rec: true, goalMin: 50, events: [{ week: 4, offset: 6, km: 10, minutes: 55, rec: true }, { week: 7, offset: 6, km: 10, minutes: 55.5, rec: true }] },
  "HM-outdated": { label: "Veraltete Referenz (10 km, 73 Tage alt)", base: "HM-2h", refs: [ref(10, 54.5, "2026-10-11")], goalMin: 119 },
  "HM-interruption": { label: "3 Wochen Pause, danach neuer Lauf 10 km 57:00 (Woche 11)", base: "BRK-HM", refs: [ref(10, 54.5, "2026-12-13")], goalMin: 119, breakWeeks: [4, 5, 6], events: [{ week: 11, offset: 6, km: 10, minutes: 57, rec: true }] },
  "10K-fast-training": { label: "Einzelner schneller Trainingslauf, nicht als Wettkampf eingetragen", base: "R-10K", refs: [ref(10, 52, "2026-12-20")], rec: true, goalMin: 50, events: [{ week: 3, offset: 6, km: 10, minutes: 48, rec: true, entry: false }] },
  "10K-contradictory": { label: "Widersprüchlich: 52:00 aufgezeichnet, 8 Tage später 47:00 nur eingetragen", base: "R-10K", refs: [ref(10, 52, "2026-12-13")], rec: true, goalMin: 50, events: [{ week: 0, offset: 6, km: 10, minutes: 47, rec: false }] },
};

const FRESH = { recovery: "fresh", complaints: "none" };
const USER = "00000000-0000-4000-8000-0000000000e4";
export const P2_APPROVALS = ["SW-P2-01", "SW-P2-02", "SW-P2-03", "SW-P2-04", "SW-P2-05", "SW-P2-07", "SW-P2-09", "SW-P2-10"];
export function serverFor(sim, now, { p4 = true } = {}) {
  const db = createScientificDb({ userId: USER, now: () => now, state: sim.state, activities: sim.acts });
  db.links = structuredClone(sim.links);
  db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true);
  const p2 = { scientific: TEST_ONLY_CONTEXT, foundations: FOUNDATIONS, approvals: new Set(P2_APPROVALS) };
  const p3 = { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P3_ALL_APPROVALS) };
  const c4 = { scientific: TEST_ONLY_CONTEXT, approvals: new Set(P4_ALL_APPROVALS), foundations: FOUNDATIONS };
  const deps = () => ({ ...db.deps(), package2Context: () => p2, package3Context: () => p3, ...(p4 ? { package4Context: () => c4 } : {}) });
  return { db, call: (body) => handleScientificAction({ clientEngine: V, ...body }, deps()) };
}
let seq = 0;
export async function step(sim, now, opts, kind, extra = {}) {
  const env = serverFor(sim, now, opts), requestId = "req-p4sim-" + String(++seq).padStart(7, "0");
  const pv = await env.call({ action: "preview", kind, requestId, ...(kind === "create" ? {} : { readiness: FRESH }), ...extra });
  if (pv.status !== 200 || pv.body.status !== "preview") return { ok: false, body: pv.body };
  const cf = await env.call({ action: "confirm", requestId });
  if (cf.status !== 200) return { ok: false, body: cf.body };
  const replay = await env.call({ action: "confirm", requestId });
  if (!replay.body.replayed) sim.violations.push(now.slice(0, 10) + ":REPLAY_NOT_IDEMPOTENT");
  sim.state = env.db.state;
  return { ok: true, body: pv.body };
}
export function startOf(key) {
  const s = SCENARIOS[key], p = BASE[s.base];
  const profile = { eventName: key, eventDate: p.race, distanceKm: DIST[p.goal], currentWeeklyKm: 0, recentLongestKm: 0, experience: p.exp, trainingDays: p.td, performanceResults: s.refs, goalTimeMinutes: s.goalMin, ...(p.self ?? {}) };
  if (!s.goalMin) delete profile.goalTimeMinutes;
  return { s, p, profile, sim: { state: null, acts: [...p.acts, ...(s.rec ? s.refs.map(recorded) : [])], links: [], violations: [] } };
}
const units = (plan) => workoutsOf(plan).filter((w) => w.scientific && w.kind !== "race");
const minutes = (w) => w.scientific.durationSeconds / 60;
const mmss = (s) => Math.floor(s / 60) + ":" + String(Math.round(s % 60)).padStart(2, "0");
export const band = (b) => b ? mmss(b.min) + "–" + mmss(b.max) : "nach Gefühl";
const bandsOf = (p) => p ? { index: mmss(p.index), regeneration: band(p.zones.recovery), locker: band(p.zones.easy), lang: band(p.zones.long), steady: band(p.zones.steady), tempo: band(p.zones.tempo), schwelle: band(p.zones.threshold), intervall: band(p.zones.interval), wettkampf: band(p.race?.band), gueltigBis: p.validUntil } : null;
const RACE = ["W18", "W19", "W20", "W21"];
const shapeOf = (plan, from) => JSON.stringify(units(plan).filter((w) => w.date >= from).map((w) => [w.date, w.scientific.templateId, w.scientific.variant]));

export async function simulate(key, p4 = true) {
  const { s, p, profile, sim } = startOf(key);
  const opts = { p4 };
  const created = await step(sim, at(START, "18:00"), opts, "create", { profile, readiness: FRESH });
  if (!created.ok) throw new Error(key + ": " + JSON.stringify(created.body));
  const out = { key, label: s.label, goal: p.goal, level: sim.state.plan.scientific.basis.level, steps: [], holds: {}, planned: [], violations: sim.violations };
  const raceDays = new Set();
  for (let w = 0; ; w++) {
    // The runner: one race of the week replaces the runs of that and the neighbouring days; units run as planned.
    const events = (s.events ?? []).filter((e) => e.week === w).map((e) => ({ ...e, date: day(w, e.offset) }));
    for (const e of events) { raceDays.add(e.date); if (e.rec) sim.acts.push(run("race-" + e.date, e.date, e.minutes, e.km)); }
    for (const u of units(sim.state.plan)) {
      if (u.status !== "planned" || pekiMondayOf(u.date) !== day(w) || u.date <= START || u.date >= p.race) continue;
      if (s.breakWeeks?.includes(w) || events.some((e) => Math.abs(Date.parse(e.date) - Date.parse(u.date)) <= 864e5)) continue;
      const a = run("a-" + u.id, u.date, minutes(u), minutes(u) * 60 / p.pace);
      sim.acts.push(a); sim.links.push({ activity_id: a.id, workout_id: u.id });
      Object.assign(u, { status: "completed", linkedActivityId: a.id, feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: at(u.date, "08:00") } });
    }
    const monday = day(w + 1), now = at(monday), next = pekiAddDays(monday, 7);
    if (monday > p.race) break;
    await step(sim, now, opts, "basis_review");
    // Pace step; a race of the last week is entered now, unless the runner treats it as an ordinary run.
    let paced = false;
    for (const e of events.length ? events : [null]) {
      const extra = e && e.entry !== false ? { performance: ref(e.km, e.minutes, e.date) } : {};
      const before = sim.state.plan, r = await step(sim, now, opts, "pace_update", extra);
      if (!r.ok) { if (r.body.error) sim.violations.push(monday + ":" + r.body.error + ":" + (r.body.violation ?? "")); else for (const c of r.body.reasons ?? []) out.holds[c] = (out.holds[c] ?? 0) + 1; continue; }
      const c = r.body.package4, after = sim.state.plan;
      if (c.decision !== "record") paced = true;
      // Independent check: a pace step keeps every session, day, variant and minute.
      if (c.decision !== "race_specific" && shapeOf(before, next) !== shapeOf(after, next)) sim.violations.push(monday + ":DOSE_CHANGED");
      const row = { date: monday, decision: c.decision, reasons: c.reasons, units: c.changedUnits, before: c.before ? mmss(c.before.index) : null, after: bandsOf(c.after), minutes: [c.weeks.reduce((x, y) => x + y.beforeMinutes, 0), c.weeks.reduce((x, y) => x + y.afterMinutes, 0)] };
      if (c.decision === "race_specific") row.specific = units(after).filter((u) => u.date >= next && RACE.includes(u.scientific.templateId)).map((u) => u.date + " " + u.scientific.templateId + " " + u.scientific.variant);
      out.steps.push(row);
    }
    const p3 = await step(sim, now, opts, "progression");
    if (p3.ok && paced && out.steps.at(-1).decision !== "refresh" && ["faster", "race_specific"].includes(out.steps.at(-1).decision) && p3.body.package3.details.decision !== "reduce") sim.violations.push(monday + ":PACE_AND_LOAD_TOGETHER");
    if (p3.ok) out.p3 = (out.p3 ?? 0) + 1;
    const plan = sim.state.plan, doc = validateScientificDocument(sim.state, monday), inv = validatePlanInvariants({ ...plan, weeks: plan.weeks.filter((x) => x.startsOn >= next) }, monday);
    if (doc || inv) sim.violations.push(monday + ":" + (doc ?? inv));
  }
  const plan = sim.state.plan, all = units(plan);
  const quality = all.filter((u) => u.scientific.qualityWorkSeconds > 0);
  const count = {}; for (const u of quality) count[u.scientific.templateId] = (count[u.scientific.templateId] ?? 0) + 1;
  const weeks = plan.weeks.map((w) => ({ t: w.workouts.filter((u) => u.kind !== "race").reduce((x, u) => x + minutes(u), 0), q: w.workouts.reduce((x, u) => x + (u.scientific?.qualityWorkSeconds ?? 0) / 60, 0), n: w.workouts.filter((u) => u.scientific?.qualityWorkSeconds > 0).length }));
  const intense = weeks.filter((x) => x.t > 0);
  if (weeks.some((x) => x.n > 1)) sim.violations.push("TWO_QUALITY_SESSIONS");
  const reference = plan.scientific.package4?.pacing;
  return { ...out, endLevel: plan.scientific.basis.level, final: bandsOf(reference), raceSpecific: plan.scientific.package4?.raceSpecific ?? false, quality: count,
    totalMinutes: Math.round(intense.reduce((x, y) => x + y.t, 0)), demandingMinutes: Math.round(intense.reduce((x, y) => x + y.q, 0)), maxShare: Math.round(Math.max(...intense.map((x) => x.q / x.t)) * 100) };
}

/** One scenario with its control run; independent of the others, so they run in up to four worker threads. */
export async function runOne(key) {
  const c = await simulate(key, false);
  return { ...(await simulate(key)), control: { quality: c.quality, totalMinutes: c.totalMinutes, demandingMinutes: c.demandingMinutes, maxShare: c.maxShare, violations: c.violations } };
}
export async function runAll(keys = Object.keys(SCENARIOS), threads = Math.min(4, availableParallelism())) {
  const results = new Map(), queue = [...keys];
  await Promise.all(Array.from({ length: threads }, () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: "package4-sim" });
    const next = () => { const key = queue.shift(); if (key) worker.postMessage(key); else { void worker.terminate(); resolve(); } };
    worker.on("message", (r) => { results.set(r.key, r); next(); }); worker.on("error", reject);
    next();
  })));
  return keys.map((k) => results.get(k));
}
if (!isMainThread && workerData === "package4-sim") parentPort.on("message", async (key) => parentPort.postMessage(await runOne(key)));
const list = (o) => Object.entries(o).sort().map(([k, v]) => k + "×" + v).join(" ") || "–";
export function renderOutputs(results) {
  const lines = ["Paket 4 – Simulation über den echten Serverpfad (synthetische Daten, gesperrt in Produktion)", "Tempi in min/km; «nach Gefühl» = keine Vorgabe, Steuerung über RPE.", ""];
  for (const r of results) {
    lines.push("== " + r.key + " – " + r.label, "   Stufe " + r.level + " → " + r.endLevel + " · wettkampfspezifisch: " + (r.raceSpecific ? "ja" : "nein") + " · Regelverletzungen: " + r.violations.length + (r.violations.length ? " " + r.violations.join(" ") : ""));
    for (const s of r.steps) {
      lines.push("   " + s.date + " " + s.decision + " (" + s.reasons.join(", ") + ") · " + s.units + " Einheiten · Minuten " + s.minutes[0] + " → " + s.minutes[1]);
      if (s.after && !["record", "race_specific"].includes(s.decision)) lines.push("      Basis " + (s.before ? s.before + " → " : "") + s.after.index + " | Regeneration " + s.after.regeneration + " | locker " + s.after.locker + " | lang " + s.after.lang + " | steady " + s.after.steady, "      Tempo " + s.after.tempo + " | Schwelle " + s.after.schwelle + " | Intervall " + s.after.intervall + " | Wettkampf " + s.after.wettkampf + " | gültig bis " + s.after.gueltigBis);
      if (s.specific) lines.push("      " + (s.specific.join(", ") || "keine"));
    }
    lines.push("   Halten: " + list(r.holds), "   Qualität: " + list(r.quality) + " (ohne Paket 4: " + list(r.control.quality) + ")",
      "   Minuten gesamt/fordernd: " + r.totalMinutes + "/" + r.demandingMinutes + ", höchster Wochenanteil " + r.maxShare + " % (ohne Paket 4: " + r.control.totalMinutes + "/" + r.control.demandingMinutes + ", " + r.control.maxShare + " %)", "");
  }
  return { text: lines.join("\n") + "\n", json: JSON.stringify(results, null, 1) + "\n" };
}
export const GOLDEN_DIR = fileURLToPath(new URL(".", import.meta.url));
if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const { text, json } = renderOutputs(await runAll());
  writeFileSync(GOLDEN_DIR + "package4-sim-output.txt", text); writeFileSync(GOLDEN_DIR + "package4-sim-results.json", json);
  process.stdout.write(text);
}
