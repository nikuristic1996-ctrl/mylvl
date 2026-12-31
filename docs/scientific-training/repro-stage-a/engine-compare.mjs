// Stage A: is the training calculation still the one of another revision? Synthetic inputs, no network, nothing is written.
//   node --experimental-strip-types --no-warnings engine-compare.mjs <root of revision 1> <root of revision 2> [private input.json]
// Compares the complete planner result (every week, session, segment and pace) as JSON text. The optional third argument
// is a private file { profile, activities, now } (activities as in shared/domain/activity/activity.ts). It is only read:
// the output shows whether the results are equal, never a value of the file. Such a file does not belong into the repository.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const load = async (root) => { const p = resolve(root) + "/shared/domain/peki/scientific/"; return { ...(await import(p + "planner.ts")), ...(await import(p + "config.ts")) }; };
const [, , one, two, privateFile] = process.argv;
if (!one || !two) throw new Error("two source roots are needed");
const A = await load(one), B = await load(two), START = "2027-01-04", planId = "00000000-0000-4000-8000-000000000001";
const day = (n) => new Date(Date.parse(START) + n * 864e5).toISOString().slice(0, 10);
const hash = createHash("sha256"), count = { cases: 0, equal: 0, different: 0, plans: 0 };
function compare(input, into) {
  const [a, b] = [A, B].map((m) => JSON.stringify(m.generateScientificPlan({ ...input, planId, context: m.TEST_ONLY_CONTEXT })));
  into.cases++; into[a === b ? "equal" : "different"]++; if (JSON.parse(a).status === "planCandidate") into.plans++; return a;
}
// 5 goals x 3 frequencies x 4 volumes x 2 levels x base plan and development plan = 240 cases.
for (const [distanceKm, weeks] of [[5, 10], [10, 12], [21.0975, 16], [42.195, 20], [42.195, 28]]) for (const perWeek of [3, 4, 5]) for (const minutes of [25, 40, 60, 80]) for (const experience of ["beginner", "experienced"]) for (const development of [false, true]) {
  const trainingDays = [1, 3, 5, 6, 0].slice(0, perWeek), longRunDay = trainingDays.at(-1);
  const activities = Array.from({ length: 12 }, (_, w) => trainingDays.map((d) => { const m = d === longRunDay ? minutes * 1.6 : minutes; return { id: `${w}-${d}`, type: "Running", date: day(-7 * (w + 1) + (d + 6) % 7) + "T06:00:00.000Z", duration: Math.round(m), distance: Math.round(m / 6 * 100) / 100, source: "screenshot", validationStatus: "user_confirmed" }; })).flat();
  const profile = { eventName: "S", eventDate: day(weeks * 7 - 1), distanceKm, experience, trainingDays, longRunDay, currentWeeklyKm: Math.round(minutes * perWeek / 6), recentLongestKm: Math.round(minutes * 1.6 / 6), performanceResults: [] };
  hash.update(compare({ profile, activities, now: START + "T08:00:00.000Z", ...(development ? { development: { history: activities } } : {}) }, count));
}
console.log("synthetic", JSON.stringify({ ...count, sha256: hash.digest("hex").slice(0, 16) }));
let failed = count.different;
if (privateFile) {
  const { profile, activities, now } = JSON.parse(readFileSync(privateFile, "utf8")), own = { cases: 0, equal: 0, different: 0, plans: 0 };
  for (const development of [false, true]) compare({ profile, activities, now, ...(development ? { development: { history: activities } } : {}) }, own);
  console.log("private", JSON.stringify(own)); failed += own.different;
}
process.exit(failed ? 1 : 0);
