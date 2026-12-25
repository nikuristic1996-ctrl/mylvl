// Final validation – ten practical whole-plan simulations through the REAL server path (Packages 1–4 integrated, locked in
// production, Scientific off). Run (absolute path!):
//   node --experimental-strip-types --no-warnings "$PWD/docs/scientific-training/repro-final/final-plans.mjs"
// Synthetic data only. REAL: plan creation, every basis review, Package 3 step, pace step and every rejection is a server
// preview + confirmation (handleScientificAction → validators → in-memory DB mirror with CAS and idempotency).
// SIM: the runner, with NORMAL deviations – shorter and longer runs, missed units, day form, new results, declined
// recommendations, interruptions. No plan, state or pace is edited by this script. No promise of improvement or of
// training without injury follows from these examples.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SCENARIOS, startOf, step, band } from "../repro-package4/package4-sim.mjs";
import { FOUNDATIONS } from "../repro-package4/package4-sim.mjs";
import { workoutsOf, validatePlanInvariants } from "../../../shared/domain/peki/scientific/revision.ts";
import { validateScientificDocument } from "../../../shared/domain/peki/scientific/planDocument.ts";
import { currentGoalCheck } from "../../../shared/domain/peki/scientific/package4.ts";
import { pekiAddDays, pekiMondayOf } from "../../../shared/domain/peki/pekiRunEligibility.ts";
import { START } from "../repro-package2/package2-sim.mjs";

const MON0 = pekiMondayOf(START);
const at = (d, t = "07:00") => `${d}T${t}:00.000Z`;
const day = (week, offset = 0) => pekiAddDays(MON0, 7 * week + offset);
const ref = (distanceKm, timeMinutes, date) => ({ distanceKm, timeMinutes, date, kind: "race_best", source: "self_reported" });
const run = (id, d, minutes, km) => ({ id, type: "running", date: at(d, "05:00"), duration: Math.round(minutes * 10) / 10, distance: Math.round(km * 100) / 100, source: "screenshot", validationStatus: "user_confirmed" });

/** The ten runner types. `poor`: weeks with poor tolerance; `rejectP3`/`rejectPace`: weeks in which the runner declines. */
export const PROFILES = {
  "1-5K-beginner": { scenario: "5K-beginner", label: "Anfänger 5 km" },
  "2-M-beginner": { scenario: "M-beginner", label: "Anfänger, langfristiges Marathonziel" },
  "3-10K-experienced": { scenario: "10K-experienced", label: "Erfahrener 10-km-Läufer", rejectPace: [2] },
  "4-HM-sub2": { scenario: "HM-sub2", label: "Halbmarathon unter 2 h", rejectP3: [3] },
  "5-M-4:20": { scenario: "M-4:20", label: "Marathon unter 4:20 h" },
  "6-short-history": { scenario: "HM-short-history", label: "Erfahren, kurze App-Historie" },
  "7-interruption": { scenario: "HM-interruption", label: "Unterbrechung und Wiederaufbau" },
  "8-poor-tolerance": { scenario: "10K-experienced", label: "Wiederholt schlechte Verträglichkeit", poor: [3, 4, 8, 9] },
  "9-improvement": { scenario: "10K-improved", label: "Deutliche Leistungsverbesserung" },
  "10-ambitious": { scenario: "M-ambitious", label: "Ehrgeiziges Ziel bei unzureichender Fitness" },
};

/** Normal deviations, deterministic: every 11th unit missed, every 7th 20 % shorter, every 5th 10 % longer; RPE 3–6. */
const deviation = (n) => process.env.NODEV ? 1 : n % 11 === 5 ? "missed" : n % 7 === 3 ? 0.8 : n % 5 === 2 ? 1.1 : 1;
const units = (plan) => workoutsOf(plan).filter((w) => w.scientific && w.kind !== "race");
const minutesOf = (w) => w.scientific.durationSeconds / 60;
const mmss = (s) => Math.floor(s / 60) + ":" + String(Math.round(s % 60)).padStart(2, "0");
const hm = (m) => m == null ? "–" : Math.floor(m / 60) + ":" + String(Math.round(m % 60)).padStart(2, "0") + " h";

function weekView(plan, monday) {
  const ws = units(plan).filter((u) => pekiMondayOf(u.date) === monday);
  const week = plan.weeks.find((w) => pekiMondayOf(w.startsOn) === monday);
  const long = ws.filter((u) => u.kind === "long").map(minutesOf);
  return { monday, phase: week?.phase ?? "–", deload: Boolean(week?.scientific?.deload), minutes: Math.round(ws.reduce((s, u) => s + minutesOf(u), 0)), runs: ws.length,
    long: long.length ? Math.round(Math.max(...long)) : null, quality: ws.filter((u) => u.scientific.qualityWorkSeconds > 0).map((u) => u.scientific.templateId),
    units: ws.map((u) => u.date.slice(5) + " " + u.scientific.templateId + " " + Math.round(minutesOf(u)) + "′" + (u.scientific.paceBand ? " " + band(u.scientific.paceBand) : "")) };
}

export async function simulateProfile(key) {
  const P = PROFILES[key], { s, p, profile, sim } = startOf(P.scenario);
  const created = await step(sim, at(START, "18:00"), {}, "create", { profile, readiness: { recovery: "fresh", complaints: "none" } });
  if (!created.ok) throw new Error(key + ": " + JSON.stringify(created.body));
  const first = pekiAddDays(MON0, 7);
  const out = { key, label: P.label, goal: p.goal, race: p.race, goalTime: profile.goalTimeMinutes ?? null, level: sim.state.plan.scientific.basis.level, start: weekView(sim.state.plan, first),
    weeks: [], confirmed: [], declined: [], holds: {}, deviations: { missed: 0, shorter: 0, longer: 0 }, violations: sim.violations };
  let n = 0;
  for (let w = 0; ; w++) {
    const events = (s.events ?? []).filter((e) => e.week === w).map((e) => ({ ...e, date: day(w, e.offset) }));
    for (const e of events) if (e.rec) sim.acts.push(run("race-" + e.date, e.date, e.minutes, e.km));
    const poor = P.poor?.includes(w);
    for (const u of units(sim.state.plan)) {
      if (u.status !== "planned" || pekiMondayOf(u.date) !== day(w) || u.date <= START || u.date >= p.race) continue;
      if (s.breakWeeks?.includes(w) || events.some((e) => Math.abs(Date.parse(e.date) - Date.parse(u.date)) <= 864e5)) continue;
      const dv = deviation(n++);
      if (dv === "missed") { out.deviations.missed++; continue; }
      if (dv < 1) out.deviations.shorter++; else if (dv > 1) out.deviations.longer++;
      const m = minutesOf(u) * dv, a = run("a-" + u.id, u.date, m, m * 60 / p.pace);
      sim.acts.push(a); sim.links.push({ activity_id: a.id, workout_id: u.id });
      const feedback = poor ? { rpe: 8, recovery: "very_tired", pain: "mild" } : { rpe: 3 + (n % 4), recovery: "normal", pain: "none" };
      Object.assign(u, { status: "completed", linkedActivityId: a.id, feedback: { ...feedback, savedAt: at(u.date, "08:00") } });
    }
    const monday = day(w + 1), now = at(monday);
    if (monday > p.race) break;
    const note = (kind, r) => { if (r.ok) out.confirmed.push(monday + " " + kind + ":" + (r.body.package4?.decision ?? r.body.package3?.details?.decision ?? r.body.package2?.decision ?? r.body.status) + (r.body.package3?.details?.decision === "reduce" ? "(" + (r.body.package3.details.reasons ?? []).join("/") + ")" : ""));
      else if (r.body?.error) sim.violations.push(monday + ":" + kind + ":" + r.body.error); else for (const c of r.body?.reasons ?? []) out.holds[c] = (out.holds[c] ?? 0) + 1; };
    note("basis", await step(sim, now, {}, "basis_review"));
    for (const e of events.length ? events : [null]) {
      if (P.rejectPace?.includes(w)) { const r = await step(sim, now, {}, "pace_reject"); if (r.ok) out.declined.push(monday + " pace:" + r.body.package4.decision); continue; }
      note("pace", await step(sim, now, {}, "pace_update", e && e.entry !== false ? { performance: ref(e.km, e.minutes, e.date) } : {}));
    }
    if (P.rejectP3?.includes(w)) { const r = await step(sim, now, {}, "progression_reject"); if (r.ok) out.declined.push(monday + " load:" + (r.body.package3?.details?.decision ?? "?")); else note("load_reject", r); }
    else note("load", await step(sim, now, {}, "progression"));
    const plan = sim.state.plan, next = pekiAddDays(monday, 7);
    const doc = validateScientificDocument(sim.state, monday), inv = validatePlanInvariants({ ...plan, weeks: plan.weeks.filter((x) => x.startsOn >= next) }, monday);
    if (doc || inv) sim.violations.push(monday + ":" + (doc ?? inv));
    out.weeks.push(weekView(plan, monday));
  }
  const plan = sim.state.plan, pacing = plan.scientific.package4?.pacing;
  const goal = currentGoalCheck(plan, sim.acts, at(pekiAddDays(p.race, -14)), FOUNDATIONS);
  return { ...out, endLevel: plan.scientific.basis.level, pace: pacing ? { index: mmss(pacing.index), easy: band(pacing.zones.easy), tempo: band(pacing.zones.tempo), race: band(pacing.race?.band) } : null,
    goalCheck: goal ? { category: goal.category, estimate: goal.estimateMinutes ?? null } : null, mode: plan.scientific.package2?.mode ?? "race" };
}

const list = (o) => Object.entries(o).sort().map(([k, v]) => k + "×" + v).join(" ") || "–";
export function render(results) {
  const L = ["Abschliessende Gesamtvalidierung – 10 praktische Gesamtplan-Simulationen (echter Serverpfad, synthetisch)", "Minuten pro Woche ohne Rennen; Tempi in min/km; keine Garantie für Verbesserung oder Verletzungsfreiheit.", ""];
  for (const r of results) {
    const ws = r.weeks.filter((w) => w.minutes > 0), mid = ws[Math.floor(ws.length / 2)], end = ws.at(-1);
    const max = ws.reduce((a, b) => b.minutes > a.minutes ? b : a, ws[0]);
    L.push("== " + r.key + " – " + r.label, "   Ziel " + r.goal + " am " + r.race + (r.goalTime ? ", Zielzeit " + hm(r.goalTime) : "") + " · Stufe " + r.level + " → " + r.endLevel + " · Modus " + r.mode + " · Regelverletzungen " + r.violations.length + (r.violations.length ? " " + r.violations.join(" ") : ""),
      "   Abweichungen: " + r.deviations.missed + " ausgelassen, " + r.deviations.shorter + " kürzer, " + r.deviations.longer + " länger",
      "   Wochenminuten: Start " + r.start.minutes + " (" + r.start.runs + " Läufe, Long " + (r.start.long ?? "–") + ") · Maximum " + max.minutes + " (" + max.runs + " Läufe, Long " + (max.long ?? "–") + ", " + max.monday + ")",
      "   Verlauf: " + ws.map((w) => w.minutes + (w.deload ? "d" : w.phase === "taper" || w.phase === "race" ? "t" : "")).join(" "));
    for (const [name, w] of [["Start", r.start], ["Mitte", mid], ["Ende", end]]) if (w) L.push("   " + name + " " + w.monday + " (" + w.phase + (w.deload ? ", Deload" : "") + "): " + w.units.join(" | "));
    L.push("   Bestätigt: " + (r.confirmed.filter((c) => !c.endsWith(":unchanged")).join(", ") || "–"), "   Abgelehnt: " + (r.declined.join(", ") || "–"), "   Halten: " + list(r.holds),
      "   Tempi: " + (r.pace ? "Basis " + r.pace.index + " · locker " + r.pace.easy + " · Tempo " + r.pace.tempo + " · Wettkampf " + r.pace.race : "nach Gefühl (keine gültige Referenz)"),
      "   Zielbewertung 2 Wochen vor dem Rennen: " + (r.goalCheck ? r.goalCheck.category + (r.goalCheck.estimate ? ", Schätzung " + hm(r.goalCheck.estimate) : "") : "nicht bewertbar"), "");
  }
  return L.join("\n") + "\n";
}
export const DIR = fileURLToPath(new URL(".", import.meta.url));
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const results = [];
  for (const k of Object.keys(PROFILES)) results.push(await simulateProfile(k));
  const text = render(results);
  writeFileSync(DIR + "final-plans-output.txt", text); writeFileSync(DIR + "final-plans-results.json", JSON.stringify(results, null, 1) + "\n");
  process.stdout.write(text);
}
