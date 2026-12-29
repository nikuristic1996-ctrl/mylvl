/**
 * Before/after report of progression-sim.mjs: compare.mjs <before-prefix> <after-prefix> <out.txt>
 * (each prefix names four shard files <prefix>0.json … <prefix>3.json). Pure evaluation, no engine code.
 */
import { readFileSync, writeFileSync } from "node:fs";
const load = (p) => [0, 1, 2, 3].flatMap((i) => JSON.parse(readFileSync(p + i + ".json", "utf8"))).sort((a, b) => (a.beh + a.key).localeCompare(b.beh + b.key));
const [, , pa, pb, file] = process.argv;
const A = load(pa), B = load(pb), out = [];
const say = (s = "") => out.push(s);
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const regular = (r) => r.weeks.filter((w) => !w.mark && w.phase !== "race" && w.plan > 0);
const avg = (r) => Math.round(regular(r).reduce((s, w) => s + w.done, 0) / regular(r).length);
const metrics = (R) => {
  const count = (f) => R.reduce((s, r) => s + f(r), 0);
  // Regular week more than 10 % above the highest of the last four weeks actually run (below 75 min not counted).
  const jumps = (r) => r.weeks.filter((w, i) => i >= 4 && !w.mark && w.plan > Math.max(75, 1.1 * Math.max(...r.weeks.slice(i - 4, i).map((x) => x.done))) + 1);
  const back = (r) => r.beh === "pause" ? r.weeks[8] : null;
  const fewer = (r) => r.steps.filter((s) => s.kind === "P3" && s.dec === "change_frequency" && s.to[2] < s.from[2]);
  return {
    "Vollständige Verläufe": R.filter((r) => !r.error).length,
    "Abgelehnte eigene Servervorschläge / Regelverletzungen": count((r) => r.violations.length),
    "Belastungssprünge (> 10 % über dem höchsten der letzten 4 gelaufenen Wochen)": count((r) => jumps(r).length),
    "Höchste geplante Woche (min)": Math.max(...R.flatMap((r) => r.weeks.map((w) => w.plan))),
    "Phantom-Schritte (Achse steigt in den nächsten 3 Belastungswochen nicht)": count((r) => r.steps.filter((s) => s.reaches === false).length),
    "Bestätigte Aufbauschritte, die im Plan ankommen": count((r) => r.steps.filter((s) => s.reaches === true).length),
    "Zweite Häufigkeitsreduktion innert 28 Tagen": count((r) => fewer(r).filter((s, i, l) => i > 0 && days(l[i - 1].today, s.today) < 28).length),
    "Erste Woche nach 3 Wochen Pause: Qualitätseinheiten": count((r) => back(r)?.q.length ?? 0),
    "Erste Woche nach 3 Wochen Pause: längster langer Lauf (min)": Math.max(...R.map((r) => back(r)?.long ?? 0)),
    "Erste Woche nach 3 Wochen Pause: höchster Umfang (min)": Math.max(...R.map((r) => back(r)?.plan ?? 0)),
    "Leere Wochen vor dem Taper (offen, Stufe 2/3)": count((r) => r.weeks.filter((w) => w.plan === 0 && !["taper", "race"].includes(w.phase)).length),
  };
};
const ma = metrics(A), mb = metrics(B);
say("Coach Peki – 119 Trainingsverläufe, vorher (main 44ad08b) und nachher (Stufe 1). Synthetische Daten, Testkontext."); say();
for (const k of Object.keys(ma)) say(k.padEnd(82) + String(ma[k]).padStart(6) + String(mb[k]).padStart(8));
say(); say("Mittlere gelaufene Minuten pro Belastungswoche und letzte Belastungswoche (min/langer Lauf), Läufe mit Qualität"); say();
const q = (r) => regular(r).filter((w) => w.q.length).length, last = (r) => { const w = regular(r).at(-1); return w.plan + "/" + w.long; };
for (const a of A) {
  const b = B.find((x) => x.key === a.key && x.beh === a.beh);
  const d = Math.round(100 * (avg(b) / avg(a) - 1));
  say((a.beh + " " + a.key).padEnd(32) + `Mittel ${avg(a)} → ${avg(b)} (${d > 0 ? "+" : ""}${d} %)`.padEnd(30) + `letzte ${last(a)} → ${last(b)}`.padEnd(30) + `Q-Wochen ${q(a)} → ${q(b)}`);
}
say(); say("Vollständige Wochen: geplant/langer Lauf>gelaufen, E = Entlastung, T = Taper");
for (const [name, R] of [["VORHER", A], ["NACHHER", B]]) { say(); say(name);
  for (const r of R) say(r.beh + " " + r.key + ": " + r.weeks.map((w) => `${w.plan}/${w.long}>${w.done}${w.mark}`).join(" ")); }
if (file) writeFileSync(file, out.join("\n") + "\n"); else console.log(out.join("\n"));
