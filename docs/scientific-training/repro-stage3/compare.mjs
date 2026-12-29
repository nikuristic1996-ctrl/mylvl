/**
 * Coach Peki – comparison of complete preparations: engine 2.0.2, load model stage 2 (implemented) and stage 3 (isolated
 * simulation). Input: result files of ../repro-progression/progression-sim.mjs, several files per model joined with commas.
 *
 *   node docs/scientific-training/repro-stage3/compare.mjs prod=a0.json,a1.json stage2=b0.json,b1.json stage3=c0.json,c1.json
 *     [--weeks "HM-Erfahren:gut HM-Erfahren:pause"]   weekly development of these preparations in every model
 */
import { readFileSync } from "node:fs";
const args = process.argv.slice(2), at = args.indexOf("--weeks"), weeksOf = at >= 0 ? args[at + 1].split(/\s+/).filter(Boolean) : [];
const models = args.filter((a, i) => a.includes("=") && (at < 0 || i !== at + 1)).map((a) => { const [name, files] = a.split("="); return { name, runs: files.split(",").flatMap((f) => JSON.parse(readFileSync(f, "utf8"))) }; });
const NAME = { prod: "2.0.2 (Produktion)", stage2: "Stufe 2 (umgesetzt)", stage3: "Stufe 3 (simuliert)" };
const regular = (w) => !w.mark && w.phase !== "race" && w.phase !== "taper";
const recent = (r, i) => Math.max(0, ...r.weeks.slice(Math.max(0, i - 4), i).map((x) => x.done));
const each = (runs, f) => runs.flatMap((r) => r.weeks.map((w, i) => f(r, w, i)).filter(Boolean));
const jumps = (runs, limit) => each(runs, (r, w, i) => i >= 4 && regular(w) && recent(r, i) > 0 && w.plan > limit(recent(r, i)) + 1 ? `${r.key} ${r.beh} W${i}: ${recent(r, i)}→${w.plan}` : null);
const steps = (runs, ok) => runs.flatMap((r) => r.steps.filter((s) => s.reaches === ok));
const median = (v) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN; };
/** After a break: highest regular week and long run from the second week after the return, against the weeks before it. */
export const comeback = (r) => {
  const last = r.weeks.reduce((x, w, i) => w.plan > 0 && w.done === 0 ? i : x, -1), first = r.weeks.findIndex((w) => w.plan > 0 && w.done === 0);
  const before = r.weeks.slice(0, first).filter(regular), after = r.weeks.slice(last + 1).filter(regular);
  const max = (ws, k) => Math.max(0, ...ws.map((w) => w[k]));
  return { week: max(after, "done") / max(before, "done"), long: max(before, "long") ? max(after, "long") / max(before, "long") : NaN };
};
const pct = (x) => Math.round(100 * x) + " %";
const row = (label, f) => console.log(label.padEnd(64), models.map((m) => String(f(m.runs)).padStart(22)).join(""));
console.log("".padEnd(64), models.map((m) => (NAME[m.name] ?? m.name).padStart(22)).join(""));
console.log("— Sicherheit (zwingend)");
row("Verläufe / Fehler", (R) => `${R.length} / ${R.filter((r) => r.error).length}`);
for (const m of models) m.runs = m.runs.filter((r) => !r.error);
row("Abgelehnte eigene Vorschläge, ungültige Pläne (15)", (R) => R.reduce((s, r) => s + r.violations.length, 0));
row("Schritte ohne Wirkung im Plan (4)", (R) => steps(R, false).length);
row("Wochen > 110 % der letzten vier gelaufenen, ab 75 min (9)", (R) => jumps(R, (h) => Math.max(75, 1.1 * h)).filter((x) => !/ pause/.test(x)).length);
row("  davon im Wiederaufbau nach gesunder Pause", (R) => jumps(R, (h) => Math.max(75, 1.1 * h)).filter((x) => / pause/.test(x)).length);
row("Steigerung bei Schmerz oder wiederholt schlecht (11)", (R) => R.flatMap((r) => r.steps.filter((s) => s.kind === "P3" && s.dec.startsWith("develop") && ((r.beh === "schlecht" && s.w >= 5 && s.w <= 7) || (r.beh === "schmerz" && s.w === 6)))).length);
row("Pausenwoche danach mit Qualität (10)", (R) => R.filter((r) => r.beh === "pause").filter((r) => { const i = r.weeks.reduce((x, w, k) => w.plan > 0 && w.done === 0 ? k : x, -1) + 1; return r.weeks[i]?.qm > 0; }).length);
console.log("— Qualitätsziele");
row("Wirksame Steigerungsschritte", (R) => steps(R, true).length);
row("  davon langer Lauf um weniger als 3 min (E8)", (R) => steps(R, true).filter((s) => s.axis === "long" && s.to[1] - s.from[1] < 2.5).length + " / " + steps(R, true).filter((s) => s.axis === "long").length);
row("Wochen unter 75 min mit mehr als +10 % (O1)", (R) => jumps(R, (h) => 1.1 * h).filter((x) => Number(x.split("→")[1]) <= 75).length);
row("  davon mehr als +15 min", (R) => jumps(R, (h) => Math.max(1.1 * h, h + 15)).filter((x) => Number(x.split("→")[1]) <= 75).length);
row("Leere Wochen vor dem Taper", (R) => each(R, (r, w) => w.plan === 0 && !["taper", "race"].includes(w.phase)).length);
row("Letzte Woche vor dem Taper unter der Hälfte der Vorwoche", (R) => each(R, (r, w, i) => { const p = r.weeks[i - 1]; return p && w.mark === "T" && w.phase === "specific" && p.plan >= 60 && w.plan < 0.5 * p.plan; }).length);
row("Verlauf «gut»: Basis am Ende tiefer als am Start", (R) => R.filter((r) => r.beh === "gut" && r.basis0.w && r.basis1.w < r.basis0.w).length + " / " + R.filter((r) => r.beh === "gut").length);
for (const b of ["gut", "verpasst", "schlecht"]) row(`Verlauf «${b}»: höchste Woche gegenüber der ersten (Median)`, (R) => { const v = R.filter((r) => r.beh === b).map((r) => Math.max(...r.weeks.filter(regular).slice(-6).map((w) => w.plan)) / r.weeks[0].plan); return v.length ? pct(median(v)) : "–"; });
row("Pause: höchste Woche danach gegenüber vorher (Median)", (R) => { const v = R.filter((r) => r.beh === "pause").map((r) => comeback(r).week); return v.length ? pct(median(v)) : "–"; });
row("Pause: längster langer Lauf danach gegenüber vorher (Median)", (R) => { const v = R.filter((r) => r.beh === "pause").map((r) => comeback(r).long).filter(Number.isFinite); return v.length ? pct(median(v)) : "–"; });
for (const m of models) { const j = jumps(m.runs, (h) => 1.1 * h).filter((x) => !/ pause/.test(x)); console.log(`\nWochen > +10 % ohne Pausenverläufe, ${NAME[m.name] ?? m.name}: ${j.join("; ") || "keine"}`); }
for (const sel of weeksOf) {
  const [key, beh] = sel.split(":");
  console.log(`\n### ${key}, Verlauf «${beh}» – Umfang/langer Lauf in min · Läufe · Qualitätsminuten (gelaufen, wenn anders)`);
  const found = models.map((m) => ({ m, r: m.runs.find((r) => r.key === key && r.beh === beh) })).filter((x) => x.r);
  console.log("Woche".padEnd(8) + found.map((x) => (NAME[x.m.name] ?? x.m.name).padEnd(34)).join(""));
  const n = Math.max(...found.map((x) => x.r.weeks.length));
  for (let i = 0; i < n; i += 1) console.log(`${String(i + 1).padStart(2)}`.padEnd(8) + found.map(({ r }) => { const w = r.weeks[i]; return w ? (`${w.plan}/${w.long || "–"} · ${w.n} · ${w.qm || "–"}${w.mark ? " " + w.mark : ""}${w.done !== w.plan ? ` (${w.done})` : ""}`).padEnd(34) : "".padEnd(34); }).join(""));
}
if (weeksOf.length) console.log("\nE = Entlastungswoche, T = Woche mit Taper- oder Wettkampftagen.");
