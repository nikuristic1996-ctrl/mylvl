// Phase 9.5d.8b.4a – analytisches Faktormodell für den Variantenvergleich F6 (Dokumentation, keine Produktivlogik).
//
// Liest NUR die bestehenden Taperparameter aus config.ts (H.taper: Tage, Reduktionen); keine neuen Parameter.
// Modell (bewusst vereinfacht, KEIN Engine-Ergebnis):
//   - Basisbelastung gleichmässig: 1/7 Wochenbasis pro Kalendertag; Entlastungswochen werden ignoriert.
//   - 2.0.0: reine Datumszuordnung des Wochenfaktors auf jeden Tag der Montag–Sonntag-Woche (Taperwoche, wenn ein Tag
//     der Woche im Taper liegt; letzte Woche = Rennwoche). Die zusätzliche VERDICHTUNG des Wochenbudgets auf die
//     wenigen Tage einer angebrochenen Rennwoche bildet das Modell NICHT ab; die tatsächliche 2.0.0-Last steht in
//     ../repro-9-5d8b3/results.json («taper», echte Engine).
//   - A: Tagesbudget = Basis/7 × Faktor(Tage bis zum Rennen); Marathon: k ≤ 7 → letzte, sonst erste Reduktion.
//   - B: Tagesbudget = min(2.0.0, A).
//   - C: wie A; zusätzlich eine harte Obergrenze für die Summe der Taperphase (= Summe A). Im Faktormodell identisch
//     mit A; der Unterschied entsteht erst bei Rundung auf Vorlagen und bei Plan-Check-Anpassungen.
// Aufruf (Repository-Root): node --experimental-strip-types --no-warnings docs/scientific-training/repro-9-5d8b4a/taper-variant-model.mjs
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const { H, SCIENTIFIC_ENGINE_VERSION } = await import(join(root, "shared/domain/peki/scientific/config.ts"));

const WD = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const W = 28; // betrachtetes Fenster: Rennen − 28 … Rennen − 1
const r1 = (x) => Math.round(x * 10) / 10;

function model(goal, raceWeekday /* 0 = Mo */) {
  const { days: taperDays, reductions } = H.taper.value[goal];
  const first = 1 - reductions[0], last = 1 - reductions[reductions.length - 1];
  // Tagesindex k = Tage bis zum Rennen (1 … W); Wochentag des Tages k: (raceWeekday − k) mod 7.
  const wd = (k) => ((raceWeekday - k) % 7 + 7) % 7;
  // Montag-Woche: Woche 0 = Rennwoche; Tag k gehört zu Woche floor((k − raceWeekday − 1) / 7) + 1 wenn k > raceWeekday.
  const weekOf = (k) => (k <= raceWeekday ? 0 : Math.floor((k - raceWeekday - 1) / 7) + 1);
  const inTaper = (k) => k >= 1 && k <= taperDays;
  const weeks = new Map();
  for (let k = 1; k <= W; k += 1) { const w = weekOf(k); if (!weeks.has(w)) weeks.set(w, []); weeks.get(w).push(k); }
  const f200 = new Map();
  for (const [w, ks] of weeks) {
    const taperWeek = w === 0 || ks.some(inTaper);
    const lastWeek = w === 0; // 2.0.0: Rennwoche (Montag + 7 > Rennen gilt nur für die Rennwoche)
    const factor = taperWeek ? (lastWeek ? last : first) : 1;
    for (const k of ks) f200.set(k, factor); // reine Datumszuordnung: Wochenfaktor gilt für jeden Tag der Woche
  }
  // Rennwoche am Montag: keine Tage vor dem Rennen → Budget entfällt
  const fA = (k) => (inTaper(k) ? (reductions.length > 1 ? (k <= 7 ? last : first) : last) : 1);
  const rows = [];
  for (let k = 1; k <= W; k += 1) {
    const a = fA(k), z = f200.get(k), b = Math.min(z, a);
    rows.push({ k, wd: WD[wd(k)], f200: z, A: a, B: b });
  }
  const sum = (key, lo, hi) => rows.filter((r) => r.k >= lo && r.k <= hi).reduce((s, r) => s + r[key], 0);
  const red = (key, lo, hi) => r1(100 * (1 - sum(key, lo, hi) / (hi - lo + 1)));
  const reducedDays = (key) => rows.filter((r) => r[key] < 1 - 1e-9).length;
  const earliest = (key) => Math.max(0, ...rows.filter((r) => r[key] < 1 - 1e-9).map((r) => r.k));
  const spec = (k) => fA(k);
  const res = {};
  for (const key of ["f200", "A", "B"]) {
    res[key] = {
      reductionLast7Pct: red(key, 1, 7),
      reductionDays8to14Pct: red(key, 8, 14),
      reductionDays8to17Pct: goal === "m" ? red(key, 8, 17) : undefined,
      reducedDays: reducedDays(key),
      earliestReducedDayBeforeRace: earliest(key),
      loadWindowVs200PctOfWeek: r1(100 * (sum(key, 1, W) - sum("f200", 1, W)) / 7),
      maxDayAbove200PctOfDay: r1(100 * Math.max(0, ...rows.map((r) => r[key] - r.f200))),
      daysAboveBaseDay: rows.filter((r) => r[key] > 1 + 1e-9).length,
      daysBelowSpec: rows.filter((r) => r[key] < spec(r.k) - 1e-9).length,
    };
  }
  return res;
}

const out = { schema: "cp-scientific-taper-variant-model/v1", engineVersion: SCIENTIFIC_ENGINE_VERSION, note: "analytisches Faktormodell (Datumszuordnung), kein Engine-Ergebnis; Entlastungswochen und Budgetverdichtung ignoriert; Lastwerte in Prozent einer Basiswoche", taperConfig: H.taper.value, results: [] };
for (const goal of ["5k", "10k", "hm", "m"]) for (let d = 0; d < 7; d += 1) out.results.push({ goal, raceWeekday: WD[d], ...model(goal, d) });
process.stdout.write(JSON.stringify(out, null, 1) + "\n");
