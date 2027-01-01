// Orders 83600 and 83606: the binding comparison over 15 weeks as a table; "gleich wie Garmin" compares every planned session. Real server path, synthetic data.
//   node --experimental-strip-types --no-warnings development-matrix.mjs      ROOT=<checkout> calculates another version
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const root = resolve(process.env.ROOT ?? new URL("../../..", import.meta.url).pathname);
const { sourceCourse, SOURCES } = await import(pathToFileURL(resolve(root, "tests/support/pekiSourceCourse.mjs")).href);
const CASES = [
  ["1 Vollständig erfüllt", "full"], ["2 Drei Wochen Pause", "pause"], ["3 Wiederholte Untererfüllung", "incomplete"], ["4 Müdigkeit", "tired"], ["5 Gemeldeter Schmerz", "pain"],
  ["6 Pause, dann Müdigkeit", "tiredReturn"], ["7 30 % mehr als geplant", "more"], ["8 Neuberechnung alle 2 Wochen", "recalculated"], ["9 dasselbe mit 30 % mehr", "moreRecalculated"], ["10 Neuberechnung nach Müdigkeit", "tiredRecalculated"],
  ["11 Lückenhafte Historie", "incompleteBefore"], ["12 Ungeklärte Kopien", "duplicates"], ["13 Stufe A ohne Wochenauswertung", "unreviewed"],
].filter((_, i) => { const [k, n] = (process.env.SHARD ?? "0/1").split("/").map(Number); return i % n === k; });
const OTHERS = ["screenshot", "manual", "mixed", "all", "switched", "switchedLater", "alternating"].filter((s) => s in SOURCES);
const weeksOf = (c) => c.rows.map((r) => r.planned + (r.kind === "deload" ? "d" : "")).join(" "), sessions = (c) => JSON.stringify([c.rows, c.state.plan.weeks.map((w) => w.workouts.map((u) => [u.date, u.kind, u.scientific?.variant, u.scientific?.durationSeconds]))]);
if (!process.env.SHARD) console.log("| Fall | Garmin: Minuten, Woche 1–15 | langer Lauf | Qualität (min) | gleich wie Garmin |\n|---|---|---|---|---|");
for (const [name, behaviour] of CASES) {
  const g = await sourceCourse("garmin", behaviour, { weeks: 15 }), same = [], other = [];
  for (const s of OTHERS) { const c = await sourceCourse(s, behaviour, { weeks: 15 }); if (sessions(c) === sessions(g)) same.push(s); else other.push(`${s}: ${weeksOf(c)}${c.errors.length ? " **Serverfehler " + c.errors.length + "**" : ""}`); }
  console.log(`| ${name} | ${weeksOf(g)}${g.errors.length ? " **Serverfehler**" : ""} | ${g.rows.map((r) => r.long).join(" ")} | ${g.rows.map((r) => r.quality).join(" ")} | ${same.length === OTHERS.length ? `alle ${same.length}` : `${same.join(", ") || "keine"}; anders: ${other.join("; ")}`} |`);
}
