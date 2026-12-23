// Package 1 decision basis (docs/scientific-training/CP_SCIENTIFIC_PACKAGE1_DECISIONS.md): read-only analysis with the
// real scientific engine and synthetic data only. Changes no plan, no configuration and no data.
//   node --experimental-strip-types --no-warnings tests/tools/peki-package1-analysis.mjs
// Sections: [1] plans of the four profiles, [2] long-run progression as technically available today (adaptation loop
// with tolerated executions, every growth proposal confirmed), [3] personal caps and potential after P2/P3 (hypothetical
// rule set, documented in the decision template), [4] goal-time estimates, [5] E-11 taper transition matrix.
import { H, TEST_ONLY_CONTEXT } from "../../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan, longRunCaps } from "../../shared/domain/peki/scientific/planner.ts";
import { adaptScientificPlan } from "../../shared/domain/peki/scientific/adapt.ts";
import { workoutsOf } from "../../shared/domain/peki/scientific/revision.ts";
import { pekiAddDays, pekiMondayOf } from "../../shared/domain/peki/pekiRunEligibility.ts";

const TODAY = "2026-12-23", MON = pekiMondayOf(TODAY), PLAN_ID = "11111111-2222-4333-8444-555555555555";
const DIST = { "5k": 5, "10k": 10, hm: 21.0975, m: 42.195 };
const DN = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const at = (d, t = "18:00") => `${d}T${t}:00.000Z`;
const wd = (d) => DN[new Date(d + "T12:00:00Z").getUTCDay()];
const act = (id, day, min, pace) => ({ id, type: "running", date: at(day, "05:00"), duration: min, distance: Math.round(min * 60 / pace * 100) / 100, source: "screenshot", validationStatus: "user_confirmed" });
/** `weeks` complete calendar weeks before the current one; pattern [weekday offset from Monday, minutes]. */
function hist(weeks, pattern, pace, current = []) {
  const a = [];
  for (let w = 1; w <= weeks; w++) for (const [d, m] of pattern) a.push(act(`h${w}-${d}`, pekiAddDays(MON, -7 * w + d), m, pace));
  for (const [d, m] of current) if (pekiAddDays(MON, d) <= TODAY) a.push(act(`c-${d}`, pekiAddDays(MON, d), m, pace));
  return a;
}
const PROFILES = [
  { key: "B-5K", goal: "5k", exp: "beginner", race: "2027-03-06", td: [2, 4, 6], pace: 450, acts: hist(3, [[1, 20], [3, 20], [5, 30]], 450), goalMin: 35, ref: null },
  { key: "R-10K", goal: "10k", exp: "regular", race: "2027-03-21", td: [2, 4, 0], pace: 375, acts: hist(4, [[1, 35], [3, 40], [6, 60]], 375, [[1, 35]]), goalMin: 55, ref: { km: 5, min: 26, date: "2026-12-05" } },
  { key: "HM-2h", goal: "hm", exp: "regular", race: "2027-04-04", td: [1, 3, 4, 0], pace: 360, acts: hist(4, [[0, 40], [2, 45], [3, 40], [6, 80]], 360, [[0, 40], [2, 45]]), goalMin: 119, ref: { km: 10, min: 54.5, date: "2026-11-29" } },
  { key: "M-4:20", goal: "m", exp: "experienced", race: "2027-04-25", td: [1, 2, 4, 6], pace: 370, acts: hist(4, [[1, 45], [2, 50], [4, 45], [6, 105]], 370, [[1, 45], [2, 50]]), goalMin: 260, ref: { km: 21.0975, min: 122, date: "2026-11-15" } },
];
const profileOf = (p, extra = {}) => ({ eventName: p.key, eventDate: p.race, distanceKm: DIST[p.goal], currentWeeklyKm: 0, recentLongestKm: 0, experience: p.exp, trainingDays: p.td,
  footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [], readiness: { reportedAt: at(TODAY, "06:00"), recovery: "fresh", complaints: "none" }, ...extra });
const plan = (p, extra) => generateScientificPlan({ profile: profileOf(p, extra), activities: p.acts, now: at(TODAY), context: TEST_ONLY_CONTEXT, planId: PLAN_ID }).plan;
const mins = (ws) => Math.round(ws.reduce((s, w) => s + w.scientific.durationSeconds / 60, 0));
const fmt = (m) => { const t = Math.round(m * 60), h = Math.floor(t / 3600), mm = Math.floor((t % 3600) / 60), ss = t % 60; const two = (x) => String(x).padStart(2, "0"); return h ? `${h}:${two(mm)}:${two(ss)}` : `${mm}:${two(ss)}`; };

console.log("[1] Pläne (Produktionsstand der Engine, synthetische Profile, Stichtag " + TODAY + ")");
for (const p of PROFILES) {
  const pl = plan(p), sc = pl.scientific, b = sc.basis;
  const taperFrom = sc.phases.find((x) => x.phase === "taper").from;
  console.log(`== ${p.key}: Level ${b.level}, Basis ${b.weeklyMinutes} min/Woche, D30 ${b.d30Minutes} min, L30 ${b.l30Km} km, Codes ${sc.reasonCodes.join(",")}, Taper ab ${taperFrom}, Rennen ${p.race}`);
  for (const w of pl.weeks) {
    const ws = w.workouts.filter((x) => x.kind !== "race");
    const long = Math.max(0, ...ws.filter((x) => x.kind === "long").map((x) => x.scientific.durationSeconds / 60));
    const codes = (w.scientific?.reasonCodes ?? []).filter((c) => ["DELOAD_WEEK", "TAPER_PROTECT"].includes(c)).join(",");
    console.log(`   W${w.number} ${w.startsOn} ${String(mins(ws)).padStart(3)} min, Long ${long}, Einheiten ${ws.length} ${codes}`);
  }
}

console.log("\n[2] Long-Run-Progression, technisch heute (Anpassungsschleife: jede Einheit toleriert ausgeführt, jeder Vorschlag bestätigt)");
for (const p of PROFILES) {
  let state = { schemaVersion: 1, plan: plan(p), history: [] };
  const acts = [...p.acts], steps = [];
  const taperFrom = state.plan.scientific.phases.find((x) => x.phase === "taper").from;
  const infos = new Map();
  for (let d = pekiAddDays(TODAY, 1); d < p.race; d = pekiAddDays(d, 1)) {
    const next = structuredClone(state.plan);
    for (const w of workoutsOf(next)) if (w.date === d && w.status === "planned" && w.kind !== "race") {
      const a = act("x-" + w.id, d, w.scientific.durationSeconds / 60, p.pace); acts.push(a);
      Object.assign(w, { status: "completed", linkedActivityId: a.id, feedback: { rpe: w.scientific.qualityWorkSeconds ? 6 : 3, recovery: "normal", pain: "none", savedAt: at(d) } });
    }
    state = { ...state, plan: next };
    const r = adaptScientificPlan({ state, activities: acts, now: at(d), context: TEST_ONLY_CONTEXT, requestId: "pkg1-" + d, readiness: { reportedAt: at(d, "17:30"), recovery: "normal", complaints: "none" } });
    for (const x of r.proposals.filter((x) => x.action === "info")) infos.set(x.reason, (infos.get(x.reason) ?? 0) + 1);
    const growth = r.proposals.filter((x) => x.requiresConfirmation && /progress|intro/.test(x.action));
    if (r.preview && growth.length) { state = r.preview.next; for (const g of growth) steps.push(`${d} ${g.action}: ${g.before} → ${g.after}`); }
  }
  const longs = workoutsOf(state.plan).filter((w) => w.kind === "long" && w.status === "completed" && w.date < taperFrom).map((w) => w.scientific.durationSeconds / 60);
  console.log(`== ${p.key}: Long Runs vor Taper ${longs.join(",")} → max ${Math.max(...longs)} min; Long-Schritte ${steps.filter((s) => s.includes("progress_long")).length}; Hinweise ${[...infos].map(([k, v]) => k + "×" + v).join(", ")}`);
  for (const s of steps) console.log("   " + s);
}

console.log("\n[3] Persönliche Grenzen und Potenzial nach P2/P3 (hypothetisch: Schritt nach 2 tolerierten Ausführungen der aktuellen Dauer, nur Ladewochen,");
console.log("    Schritt ≤ min(5 min, 10 %), persönliche und absolute Grenzen unverändert, D30/L30 nach jeder Ausführung neu bewertet)");
for (const p of PROFILES) {
  const pl = plan(p), b = pl.scientific.basis, band = pl.scientific.pace.easyBand;
  const caps = longRunCaps(p.goal, b.level, b, band);
  const taperFrom = pl.scientific.phases.find((x) => x.phase === "taper").from;
  const eligible = pl.weeks.filter((w) => !(w.scientific?.reasonCodes ?? []).some((c) => c === "DELOAD_WEEK" || c === "TAPER_PROTECT") && w.workouts.some((x) => x.kind === "long" && x.date < taperFrom)).length;
  const abs = H.longRunAbsoluteCaps.value[p.goal][b.level === "X" ? "X" : b.level === "E" ? "E" : "I"][0];
  const kmFactor = H.personalDistanceFactor.value * band.min / p.pace;
  const sim = (grid, withKmCap = true) => {
    let D = b.d30Minutes, sinceStep = 0, steps = 0;
    for (let i = 0; i < eligible; i++) {
      sinceStep += 1;
      if (sinceStep >= 2 && i + 1 < eligible) {
        const s = Math.min(5, 0.1 * D, abs - D, withKmCap ? D * kmFactor - D : Infinity);
        const g = Math.floor(s / grid + 1e-9) * grid;
        if (g > 0) { D += g; steps += 1; sinceStep = 0; }
      }
    }
    return `${Math.round(D)} min (${steps} Schritte)`;
  };
  console.log(`== ${p.key}: Level ${b.level}; Grenze heute ${caps.minutesCap?.toFixed(1)} min (D30×${H.personalDurationFactor.value}, L30×${H.personalDistanceFactor.value} km bei schnellster lockerer Pace ${band.min} s/km; wirksam ≈ ×${kmFactor.toFixed(3)}), absolut ${abs} min; Ladewochen mit Long Run vor Taper ${eligible}`);
  console.log(`   Potenzial: 5-min-Raster ${sim(5)} · 1-min-Raster ${sim(1)} · 5-min-Raster ohne km-Grenze ${sim(5, false)}`);
}

console.log("\n[4] Zielzeit (nur Information)");
const riegel = (t, d1, d2, k = 1.06) => t * Math.pow(d2 / d1, k);
for (const p of PROFILES) {
  if (!p.ref) { console.log(`== ${p.key}: keine Referenz → nicht beurteilbar`); continue; }
  const pl = plan(p);
  const km4w = p.acts.filter((a) => a.date >= at(pekiAddDays(MON, -28), "00:00") && a.date < at(MON, "00:00")).reduce((s, a) => s + a.distance, 0) / 4;
  const r = riegel(p.ref.min, p.ref.km, DIST[p.goal]);
  let line = `== ${p.key}: Referenz ${p.ref.km} km ${fmt(p.ref.min)} (${p.ref.date}), Wochenumfang dokumentiert ${km4w.toFixed(1)} km; Riegel(1,06) ${fmt(r)}; Ziel ${fmt(p.goalMin)} (${((p.goalMin / r - 1) * 100).toFixed(1)} %)`;
  if (p.goal === "m" && p.ref.km > 20) {
    // Vickers & Vertosick 2016, model 1 (one prior race + typical weekly mileage). Coefficients as in the original
    // "Additional file 1" (Formulae for Prediction Models), checked 23.12.2026; race difficulty taken as "average".
    const vR = 42195 / (p.ref.min * 60 * Math.pow(42.195 / p.ref.km, 1.07));
    const v = 0.16018617 + 0.83076202 * vR + 0.06423826 * (km4w / 1.609344 / 10);
    const t = 42195 / v / 60;
    line += `; Vickers-Modell 1 ${fmt(t)} (Ziel ${((p.goalMin / t - 1) * 100).toFixed(1)} %)`;
    // Tanda 2011 pace equation (valid range of the sample ≈ 2:47–3:36 h; here outside → not usable).
    const pm = 17.1 + 140 * Math.exp(-0.0053 * km4w) + 0.55 * p.pace;
    line += `; Tanda 2011 ${fmt(pm * 42.195 / 60)} (ausserhalb des Gültigkeitsbereichs)`;
  }
  console.log(line + `; Level ${pl.scientific.basis.level}`);
}

console.log("\n[5] E-11 Taperübergang R-10K-Basis (135 min/Woche, Long 60 min), Varianten Trainingstage/Renntag");
const r10 = PROFILES[1];
const cases = [["A Di/Do/So, Rennen So 21.03.", [2, 4, 0], "2027-03-21"], ["B Di/Do/Sa, Rennen So 21.03.", [2, 4, 6], "2027-03-21"], ["C Di/Do/So, Rennen Sa 20.03.", [2, 4, 0], "2027-03-20"],
  ["D Di/Mi/Do/So, Rennen So 21.03.", [2, 3, 4, 0], "2027-03-21"], ["E Mo/Mi/Fr, Rennen So 21.03.", [1, 3, 5], "2027-03-21"]];
for (const [name, td, race] of cases) {
  const pl = generateScientificPlan({ profile: profileOf({ ...r10, td, race }), activities: r10.acts, now: at(TODAY), context: TEST_ONLY_CONTEXT, planId: PLAN_ID }).plan;
  const taperFrom = pl.scientific.phases.find((x) => x.phase === "taper").from;
  const ws = pl.weeks.flatMap((w) => w.workouts).filter((w) => w.kind !== "race");
  const sum = (a, b) => mins(ws.filter((w) => w.date >= a && w.date <= b));
  const week = pl.weeks.find((w) => w.startsOn <= taperFrom && pekiAddDays(w.startsOn, 6) >= taperFrom);
  const units = week.workouts.filter((w) => w.kind !== "race").map((w) => `${wd(w.date)} ${w.date.slice(5)} ${w.scientific.templateId} ${w.scientific.durationSeconds / 60}`).join(", ");
  console.log(`${name.padEnd(32)} Taper ab ${wd(taperFrom)} ${taperFrom.slice(5)} | Kalenderwoche ${mins(week.workouts.filter((w) => w.kind !== "race"))} min | 7 Tage vor Taper ${sum(pekiAddDays(taperFrom, -7), pekiAddDays(taperFrom, -1))} min | Taper ${sum(taperFrom, pekiAddDays(race, -1))} min | ${units}`);
}
