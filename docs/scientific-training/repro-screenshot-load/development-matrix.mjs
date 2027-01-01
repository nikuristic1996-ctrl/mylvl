// Order 83600: the binding comparison over 15 weeks as a table. Real server path, synthetic data.
//   node --experimental-strip-types --no-warnings development-matrix.mjs      ROOT=<checkout> calculates another version
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const root = resolve(process.env.ROOT ?? new URL("../../..", import.meta.url).pathname);
const { sourceCourse } = await import(pathToFileURL(resolve(root, "tests/support/pekiSourceCourse.mjs")).href);
const CASES = [
  ["1 Garmin-only", "garmin", "full"], ["2 Screenshot-only", "screenshot", "full"], ["3 Gemischte Historie", "mixed", "full"],
  ["4a Wechsel wöchentlich", "alternating", "full"], ["4b Garmin, ab Woche 5 Screenshots", "switchedLater", "full"],
  ["5 Drei Wochen Pause", "screenshot", "pauseThree"], ["6 Wiederholte Untererfüllung", "screenshot", "incomplete"], ["7 Müdigkeit", "screenshot", "tired"], ["8 Gemeldeter Schmerz", "screenshot", "pain"],
  ["9 Volle Erfüllung nach Pause, 27 Wochen", "screenshot", "pause", { weeks: 27, race: "2027-08-01" }],
  ["10 30 % mehr, Screenshots", "screenshot", "more"], ["11 30 % mehr, Garmin", "garmin", "more"],
  ["12a Neuberechnung alle 2 Wochen", "screenshot", "recalculated"], ["12b dasselbe mit 30 % mehr", "screenshot", "moreRecalculated"], ["12c 30 % mehr, Garmin", "garmin", "moreRecalculated"],
  ["13a Stufe A, Garmin", "garmin", "unreviewed"], ["13b Stufe A, Screenshots", "screenshot", "unreviewed"], ["13c Stufe A, gemischt", "mixed", "unreviewed"],
];
console.log("| Fall | Ausgang | Plan-Spitze | tatsächlich geplant, Woche 1–15 (Fall 9: 1–27) | tiefste Woche | Wiederherstellungsziel | Progressionsgrenze | Entscheidungsgründe |\n|---|---|---|---|---|---|---|---|");
for (const [name, source, behaviour, options] of CASES) {
  const c = await sourceCourse(source, behaviour, { weeks: 15, ...options }), d = c.first.scientific.development, load = c.rows.filter((r) => r.kind === "load").map((r) => r.planned), count = new Map();
  for (const r of c.rows) for (const x of r.reasons.length ? r.reasons : [r.decision]) count.set(x, (count.get(x) ?? 0) + 1);
  const targets = [...new Set(c.rows.map((r) => r.restore).filter(Boolean))], limits = [...new Set(c.rows.map((r) => r.upTo ?? "frei"))];
  console.log(`| ${name} | ${d.ability.load.weekMinutes} | ${Math.max(...d.weeks.filter((w) => w.kind === "load").map((w) => w.minutes))} | ${c.rows.map((r) => r.planned + (r.kind === "deload" ? "d" : "")).join(" ")} | ${Math.min(...load)} | ${targets.join(", ") || "–"} | ${limits.join(", ")} | ${[...count].map(([k, n]) => `${k} ${n}×`).join(", ")}${c.errors.length ? " **Serverfehler " + c.errors.length + "**" : ""} |`);
}
