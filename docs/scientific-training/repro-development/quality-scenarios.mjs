// Scenarios A–P for the evaluation of quality sessions (stage 4, locked). Synthetic runners over the real server path.
//   node --experimental-strip-types quality-scenarios.mjs [runner …]      ROOT=<checkout> compares another version
// Without ROOT the answers about the session are used; a version without that answer ignores it (PLAIN=1).
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const root = resolve(process.env.ROOT ?? new URL("../../..", import.meta.url).pathname), here = new URL("../../..", import.meta.url).pathname;
const { course, GOOD, BAD, PAIN } = await import(pathToFileURL(resolve(root, "tests/support/pekiCourse.mjs")).href);
const { scenarios } = await import(pathToFileURL(resolve(here, "tests/support/pekiQualityScenarios.mjs")).href);
const plain = Boolean(process.env.PLAIN), runners = process.argv.slice(2).length ? process.argv.slice(2) : ["m"], out = {};
for (const runner of runners) for (const [name, make] of Object.entries(scenarios({ GOOD, BAD, PAIN }))) {
  const opts = make(), answer = opts.answer;
  const c = await course(runner, { ...opts, weeks: 21, ...(plain && answer ? { answer: (...a) => { const x = answer(...a); if (!x) return x; const { quality: _q, ...rest } = x; return rest; } } : {}) });
  out[`${runner} ${name}`] = c.rows.map((r) => ({ min: Math.round(r.planned), q: r.quality.map((x) => x.key.replace(/^(w\d+|e\d+)_|_(c|e)\d+$/g, "") + "=" + Math.round(x.work)).join(" + "), kind: r.decision, why: r.reasons }));
}
console.log(JSON.stringify(out));
