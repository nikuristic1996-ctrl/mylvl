// Plan matrix of the training view (PR 104): 108 synthetic plans of all engines, one checksum per case.
//
//   node --experimental-strip-types --no-warnings docs/scientific-training/repro-training-view/plan-matrix.mjs [checkout]
//     calculates the matrix with the code of `checkout` (default: this one) and compares it with plan-matrix.json
//     (exit code 1 on any difference). Append --write to record it anew.
//   Compare two states: git worktree add --detach /tmp/base <commit>, then run once with /tmp/base and once without.
//
// The 36 inputs (4 distances × 3 levels × 3 weekly volumes) run through three planners: the earlier engine, the
// scientific engine and its locked development plan. All values are synthetic; the clock is fixed.
// Normalisation, the only one: `createdAt` (time of the call) and `planId` (random in the earlier engine) are removed
// from the plan. Everything else, including every session, pace, load, reason and warning, is part of the checksum.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url)), args = process.argv.slice(2), write = args.includes("--write");
const root = resolve(args.find((a) => !a.startsWith("--")) ?? resolve(here, "../../.."));
const load = (path) => import(pathToFileURL(resolve(root, path)).href);
const { generatePekiPlan } = await load("shared/domain/peki/pekiEngine.ts");
const { generateScientificPlan } = await load("shared/domain/peki/scientific/planner.ts");
const { TEST_ONLY_CONTEXT } = await load("shared/domain/peki/scientific/config.ts");
const { planEstimate } = await load("shared/domain/peki/scientific/trainingPace.ts");

const EVENT = "2027-06-20", DAYS = [0, 2, 4, 6];
/** 14 runs in four weeks: every third 13 km in 80 min, the others 7.5 km in 45 min. */
const runs = Array.from({ length: 14 }, (_, i) => ({ id: "r" + i, type: "running", date: new Date(Date.UTC(2027, 1, 1 + i * 2, 7)).toISOString(), duration: i % 3 ? 45 : 80, distance: i % 3 ? 7.5 : 13, source: "screenshot", validationStatus: "user_confirmed" }));
const normalised = (plan) => { const p = structuredClone(plan); delete p.createdAt; delete p.planId; return JSON.stringify(p); };
const sha = (text) => createHash("sha256").update(text).digest("hex");

const cases = [], total = createHash("sha256");
const add = (engine, distanceKm, experience, weeklyKm, status, weeks, text) => { total.update(text); cases.push({ engine, distanceKm, experience, weeklyKm, status, weeks, sha256: sha(text) }); };
for (const distanceKm of [5, 10, 21.0975, 42.195]) for (const experience of ["beginner", "experienced", "pro"]) for (const weeklyKm of [0, 20, 45]) {
  // The order of the fields is part of the checksum (the plan stores its profile).
  const event = { eventName: "T", eventDate: EVENT, distanceKm }, volume = { currentWeeklyKm: weeklyKm, recentLongestKm: weeklyKm / 3 };
  const plan = generatePekiPlan({ ...event, ...volume, experience, trainingDays: DAYS, recentConsistencyWeeks: 12, performanceResults: [], today: "2027-03-01" });
  add("earlier", distanceKm, experience, weeklyKm, "plan", plan.weeks.length, normalised(plan));
  for (const development of [false, true]) {
    const r = generateScientificPlan({ profile: { ...event, experience, trainingDays: DAYS, longRunDay: 0, ...volume, performanceResults: [] }, activities: runs, now: "2027-03-01T08:00:00.000Z", context: TEST_ONLY_CONTEXT, planId: "00000000-0000-4000-8000-0000000000aa", ...(development ? { development: { history: runs } } : {}) });
    add(development ? "development" : "scientific", distanceKm, experience, weeklyKm, r.status, r.plan?.weeks.length ?? 0, r.status + (r.plan ? normalised(r.plan) + JSON.stringify(planEstimate(r.plan).total()) : ""));
  }
}
const result = { cases: cases.length, sha256: total.digest("hex"), list: cases }, file = resolve(here, "plan-matrix.json");
if (write) writeFileSync(file, `{\n"cases": ${result.cases},\n"sha256": "${result.sha256}",\n"list": [\n${cases.map((c) => JSON.stringify(c)).join(",\n")}\n]\n}\n`);
const recorded = JSON.parse(readFileSync(file, "utf8"));
const different = cases.filter((c, i) => JSON.stringify(c) !== JSON.stringify(recorded.list[i]));
for (const c of different) console.log("different:", JSON.stringify(c));
const equal = !different.length && recorded.cases === result.cases && recorded.sha256 === result.sha256;
console.log(`${result.cases} plans, sha256 ${result.sha256}: ${equal ? "identical to the record" : "DIFFERENT from the record"}`);
process.exitCode = equal ? 0 : 1;
