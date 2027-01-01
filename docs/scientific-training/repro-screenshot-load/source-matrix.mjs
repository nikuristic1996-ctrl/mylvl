// The same synthetic training from different sources: planned minutes / long run per week, and the decision of each review.
//   node --experimental-strip-types --no-warnings source-matrix.mjs [--json]      ROOT=<checkout> calculates another version
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const root = resolve(process.env.ROOT ?? new URL("../../..", import.meta.url).pathname);
const { sourceCourse, SOURCES, BEHAVIOURS } = await import(pathToFileURL(resolve(root, "tests/support/pekiSourceCourse.mjs")).href);
const SELF = { currentWeeklyKm: 45, recentLongestKm: 18 }, out = {};
for (const [label, options] of [["no own statement", {}], ["45 km / 18 km stated", { profile: SELF }]]) for (const behaviour of Object.keys(BEHAVIOURS)) {
  if (options.profile && behaviour !== "full") continue;
  for (const source of Object.keys(SOURCES)) out[`${label} | ${behaviour} | ${source}`] = await sourceCourse(source, behaviour, options);
}
if (process.argv.includes("--json")) console.log(JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, c]) => [k, { rows: c.rows, errors: c.errors }]))));
else for (const [k, c] of Object.entries(out)) {
  const d = c.first?.scientific.development;
  console.log(`\n${k}  [${d ? `${d.ability.category}/${d.ability.evidence} load ${d.ability.load.weekMinutes}/${d.ability.load.longMinutes}` : JSON.stringify(c.created)}]${c.errors.length ? "  !! " + c.errors.join("; ") : ""}`);
  if (d) console.log("  created: " + d.weeks.map((w) => `${w.minutes}/${w.long}${w.kind === "load" ? "" : w.kind[0]}`).join("  "));
  console.log("  course:  " + c.rows.map((r) => `${r.planned}/${r.long}${r.kind === "deload" ? "d" : ""}`).join("  "));
  console.log("  reviews: " + c.rows.map((r) => r.decision + (r.reasons.length ? ":" + r.reasons.join("+") : "") + (r.check.length ? " {" + r.check.join(",") + "}" : "")).join(" · "));
}
