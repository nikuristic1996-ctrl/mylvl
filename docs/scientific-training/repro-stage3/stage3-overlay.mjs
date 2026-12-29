/**
 * Coach Peki – load model, stage 3: the preferred rule variant as an ISOLATED simulation (not approved, not productive).
 *
 * Builds a temporary copy of `shared/` and `tests/support/` and changes only that copy; the repository, the Edge Function and
 * the browser never contain these rules. Every change must find its place exactly once, otherwise nothing is built.
 *
 *   node docs/scientific-training/repro-stage3/stage3-overlay.mjs <empty target directory>
 *   node --experimental-strip-types docs/scientific-training/repro-progression/progression-sim.mjs --root <target> --out x.json
 *
 * Rules (docs/scientific-training/CP_SCIENTIFIC_LOAD_MODEL_STAGE3_PROPOSAL.md):
 *  S3-1 Small weeks: a week is at most the highest of the last four run weeks + 10 %, or up to 75 min + 15 min if that
 *       is more; never below 40 min (two run-walk units of 20 min) – instead of allowing 75 min at once.
 *       When a run has to be left out, the remaining easy runs may use the room again, never longer than planned;
 *       the planner fills a small week with the runs that fit (2 × 20 min) instead of losing whole runs,
 *       with a long run where it costs at most 10 min.
 *  S3-2 Healthy break of 14–35 days: the earlier load stays known. After the careful return week the plan grows with
 *       successful weeks (≥ 3 tolerated runs or all planned runs, ≥ 80 % of the minutes, no negative feedback):
 *       35 % → 50 % → 70 % → 85 % of the earlier week; a week that does not succeed repeats the stage, a
 *       deload week is no step, and up to 75 min S3-1 applies as well.
 *       Long run: at most 45 min on return, then at most 10 min longer than the longest tolerated run since the return
 *       and at most the same share of the earlier long run (never below the 45 min).
 *  S3-3 Quality returns only after two successful weeks, growth beyond 85 % follows the regular progression.
 *  S3-4 No accelerated way with illness, complaints, warning signs, an unknown reason or a break of more than 35 days.
 *  S3-5 Steps worth taking: a long-run step has at least 3 min (full 5-minute values first, at most 5 min as before); a
 *       smaller remainder is held, never saved up. The +10 % distance limit is computed with the runner's own pace
 *       of the long runs instead of the fastest easy pace. +10 % in time and distance stay the limit (MED-P3-2 stays closed).
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const target = process.argv[2];
if (!target || (existsSync(target) && readdirSync(target).length)) { console.error("usage: stage3-overlay.mjs <empty target directory>"); process.exit(2); }
const root = fileURLToPath(new URL("../../..", import.meta.url));
mkdirSync(target, { recursive: true });
cpSync(join(root, "shared"), join(target, "shared"), { recursive: true });
mkdirSync(join(target, "tests"), { recursive: true });
cpSync(join(root, "tests/support"), join(target, "tests/support"), { recursive: true });
writeFileSync(join(target, "package.json"), '{"type":"module"}');
const sci = join(target, "shared/domain/peki/scientific");
const patch = (file, pairs) => {
  let s = readFileSync(join(sci, file), "utf8");
  for (const [a, b] of pairs) { if (s.split(a).length !== 2) throw new Error(`${file}: "${a.slice(0, 70)}" found ${s.split(a).length - 1} times`); s = s.replace(a, () => b); }
  writeFileSync(join(sci, file), s);
};

writeFileSync(join(sci, "stage3.ts"), `
import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan } from "../pekiEngine.ts";
import { pekiAddDays, pekiLocalDay, pekiMondayOf } from "../pekiRunEligibility.ts";
import { negativeFeedback } from "./protection.ts";
import { storedBasis } from "./package2Core.ts";
export const S3 = { shares: [0.35, 0.50, 0.70, 0.85], minDays: 14, maxDays: 35, returnLong: 45, longStep: 10, smallStep: 15, smallWeek: 40, smallTop: 75, qualityFrom: 2 };
/** S3-1 */
export const smallWeekLimit = (highest: number, ratio: number) => Math.max(S3.smallWeek, Math.min(S3.smallTop, highest + S3.smallStep), highest * ratio);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export type Ramp = { returned: boolean; successes: number; stage: number; weekly: number; long: number; quality: boolean; finished: boolean };
/** S3-2…S3-4: the way back after a healthy break inside the plan; null = existing rules. */
export function rampOf(plan: PekiPlan, activities: Activity[], today: string): Ramp | null {
  if ((globalThis as { __S3_BREAK?: string }).__S3_BREAK !== "healthy" || !plan.scientific) return null;
  const start = plan.scientific.today, runs = activities.filter((a) => String(a.type).toLowerCase() === "running" && a.duration > 0)
    .map((a) => ({ id: a.id, day: pekiLocalDay(a.date)!, minutes: a.duration })).filter((r) => r.day && r.day <= today).sort((a, b) => a.day.localeCompare(b.day));
  const days = [...new Set(runs.map((r) => r.day))];
  let from: string | undefined, back: string | undefined;
  for (let i = 0; i < days.length; i += 1) { const next = days[i + 1] ?? today; if (next > start && dayDiff(days[i], next) >= S3.minDays) { from = days[i]; back = days[i + 1]; } }
  if (!from || dayDiff(from, back ?? today) > S3.maxDays) return null;
  const workouts = plan.weeks.flatMap((w) => w.workouts).filter((w) => w.scientific && w.kind !== "race");
  // Earlier load: the highest repeated week and long run of the eight weeks before the break, never above the stored basis.
  const before = new Map<string, number>(), longs: number[] = [];
  for (const r of runs) if (r.day <= from && r.day >= pekiAddDays(from, -56)) { const m = pekiMondayOf(r.day); before.set(m, (before.get(m) ?? 0) + r.minutes); longs.push(r.minutes); }
  const second = (v: number[]) => v.sort((a, b) => b - a)[1] ?? v[0] ?? 0, b = storedBasis(plan);
  const weekly = Math.min(b.weeklyMinutes ?? Infinity, second([...before.values()])), long = Math.min(b.d30Minutes ?? Infinity, second(longs));
  if (!back) return { returned: false, successes: 0, stage: 0, weekly: Math.max(S3.smallWeek, S3.shares[0] * weekly), long: Math.min(long, S3.returnLong), quality: false, finished: false };
  const byId = new Map(runs.map((r) => [r.id, r]));
  let successes = 0, longest = 0, highest = 0;
  for (let m = pekiMondayOf(back); pekiAddDays(m, 7) <= today; m = pekiAddDays(m, 7)) {
    const units = workouts.filter((w) => pekiMondayOf(w.date) === m), done = units.filter((w) => w.status === "completed" && w.feedback);
    if (units.some((w) => w.feedback && (negativeFeedback(w) || (w.feedback.pain && w.feedback.pain !== "none")))) return null;
    const planned = units.reduce((s, w) => s + w.scientific!.durationSeconds / 60, 0), ran = runs.filter((r) => pekiMondayOf(r.day) === m).reduce((s, r) => s + r.minutes, 0);
    for (const w of done) longest = Math.max(longest, Math.min(byId.get(w.linkedActivityId ?? "")?.minutes ?? 0, w.scientific!.durationSeconds / 60));
    highest = Math.max(highest, ran);
    if (plan.weeks.some((w) => w.startsOn === m && w.scientific?.deload)) continue; // an easy week is no step
    if (units.length && done.length >= Math.min(3, units.length) && ran >= 0.8 * planned) successes += 1;
  }
  const stage = Math.min(successes, S3.shares.length - 1), share = S3.shares[stage], top = S3.shares.at(-1)!;
  return { returned: true, successes, stage, weekly: share * weekly > S3.smallTop ? share * weekly : Math.max(S3.smallWeek, Math.min(share * weekly, highest + S3.smallStep)), long: Math.min(long, Math.max(Math.min(S3.returnLong, long), Math.min(share * long, longest + S3.longStep))),
    quality: successes >= S3.qualityFrom, finished: successes > S3.shares.length && longest >= Math.min(top * long, long) - 2.5 };
}
`);
patch("protection.ts", [
  ['import { loadState', 'import { rampOf, smallWeekLimit } from "./stage3.ts";\nimport { loadState'],
  ["{ weekLimit: Math.max(R.floorMinutes, highest * R.ratio) }", "{ weekLimit: Math.max(smallWeekLimit(highest, R.ratio), ramp && ramp.returned && !ramp.finished ? ramp.weekly * 1.05 : 0) }"],
  ["  const highest = Math.max(0, ...weekBlocks(runs, today).map((b) => b.minutes));", "  const highest = Math.max(0, ...weekBlocks(runs, today).map((b) => b.minutes));\n  const ramp = rampOf(plan, activities, today);"],
]);
patch("package2.ts", [
  ['import { loadState', 'import { rampOf } from "./stage3.ts";\nimport { loadState'],
  ['  if (fresh.level === "R" && current.level !== "R") {', `  const ramp = rampOf(plan, input.activities, today);
  if (ramp && !ramp.finished && current.level !== "R") {
    if (safetyNotNormal(input.readiness)) return out("unchanged", current, ["S3_HOLD"]);
    const w = Math.floor(ramp.weekly), d = Math.round(ramp.long), cw = current.weeklyMinutes, cd = current.d30Minutes;
    const next: StoredBasis = { ...current, level: w >= 75 && d >= 35 ? "E" : "I", source: "observed",
      ...(cw !== undefined && w < cw ? { currentWeeklyMinutes: w } : { currentWeeklyMinutes: undefined }), ...(cd !== undefined && d < cd ? { currentD30Minutes: d } : { currentD30Minutes: undefined }) };
    if (next.currentWeeklyMinutes === undefined) delete next.currentWeeklyMinutes; if (next.currentD30Minutes === undefined) delete next.currentD30Minutes;
    const signal = b2Context(input.state, input.activities, input.now, input.readiness).loadSignal;
    if (signal) return out("unchanged", current, ["S3_HOLD", "LOAD_SIGNAL:" + signal]);
    return out(ramp.successes > 0 ? "raise" : "lower", next, ["S3_RETURN_STAGE_" + ramp.stage]);
  }
  if (fresh.level === "R" && current.level !== "R") {`],
  ["export function reviewBasis(", `const safetyNotNormal = (r?: PekiReadiness) => Boolean(r && (r.complaints !== "none" || r.recovery === "very_tired"));
export function reviewBasis(`],
  ["    sustainedQuality: toleratedQuality(plan, today),\n", "    sustainedQuality: toleratedQuality(plan, today),\n    ...(rampOf(plan, input.activities, today)?.quality === false ? { noQuality: true } : {}),\n"],
]);
patch("protection.ts", [
  ["export type ReturnLoad = { afterBreak: boolean;", "export type ReturnLoad = { afterBreak: boolean; noQuality?: boolean;"],
  ["  return { afterBreak, ...(covered", "  return { afterBreak, ...(ramp && !ramp.finished && !ramp.quality ? { noQuality: true } : {}), ...(covered"],
  ["  if (load.afterBreak) return false;", "  if (load.afterBreak || load.noQuality) return false;"],
]);
patch("package2.ts", [["  if (!p3 && plan.scientific!.package3 && goalNow) {", "  const way = rampOf(plan, input.activities, today);\n  if (!p3 && way && !way.finished) p3 = { state: null };\n  if (!p3 && plan.scientific!.package3 && goalNow) {"],
  ["protectedWeekCaps, ...(regularLongs.length ?", "protectedWeekCaps, ...(way && !way.finished ? { regularLongMinutes: way.long } : regularLongs.length ?"]]);
patch("protection.ts", [["  const spike = recentRuns.some((run) => {\n", "  const way = rampOf(plan, activities, today), onTheWay = Boolean(way && !way.finished);\n  // The planned long-run steps of the way back are known in advance (+10 min), the longer runs before the break are not in L30.\n  const spike = recentRuns.some((run) => {\n    if (onTheWay && run.minutes <= way!.long * 1.1 + 1) return false;\n"]]);
patch("protection.ts", [["      else break;\n    }\n  }\n", `      else break;
    }
    // S3-1: when a run was left out, the remaining easy runs use the room again, never longer than planned.
    if (week.some((w) => !now(w))) for (const w of week) {
      const n = now(w), most = Math.min(minutesOf(w), minutesOf(n) + limit - total());
      if (!n || isDemanding(n) || most <= minutesOf(n)) continue;
      const v = ["W04", "W05"].slice(0, ["E", "X"].includes(plan.scientific!.basis.level) ? 2 : 1).flatMap((id) => template(id).variants.map((x) => ({ id, key: x.key, minutes: totalSeconds(x.segments) / 60 })))
        .filter((x) => x.minutes <= most + 1e-6 && x.minutes > minutesOf(n)).sort((x, y) => x.minutes - y.minutes).pop();
      if (v) planned.set(w.id, unit(w, v.id, v.key));
    }
  }
`]]);
patch("planner.ts", [
  ['    if (quality && weekPhase === "race") quality = null;\n', '    if (quality && (weekPhase === "race" || (input as { noQuality?: boolean }).noQuality)) quality = null;\n'],
  ["  sustainedQuality?:", "  noQuality?: boolean;\n  sustainedQuality?:"],
]);
patch("planner.ts", [["      while (total > capWithProtection + 1e-6) {", `      // S3-1: a small level-I week is filled with the runs that fit best (at least 20 min each) instead of losing whole runs.
      if (cap === "I" && !p3Week && !taperWeek && !deload && alreadyRun === 0 && weeklyBase! < 75 && total > capWithProtection + 1e-6 && weekWorkouts.every((w) => w.kind === "easy" || w.kind === "long")) {
        const units = [...weekWorkouts].sort((a, b) => a.date.localeCompare(b.date)), longUnit = units.find((w) => w.kind === "long"), easy = units.filter((w) => w !== longUnit);
        const most = Math.max(20, ...easy.map((w) => w.scientific!.durationSeconds / 60));
        let best: { t: number; n: number; m: number; long: boolean } | null = null;
        for (const long of longUnit ? [true, false] : [false]) for (let n = long ? easy.length : units.length; n >= 1; n -= 1) for (const m of [30, 25, 20]) {
          const t = n * m + (long ? longUnit!.scientific!.durationSeconds / 60 : 0);
          if (m <= most && t <= capWithProtection + 1e-6 && (!best || t > best.t + (best.long && !long ? 10 : 0))) best = { t, n, m, long };
        }
        if (best) {
          const days = (best.long ? easy : units).map((w) => w.date), spread = days.filter((d, i) => i % 2 === 0), order = [...spread, ...days.filter((d) => !spread.includes(d))].slice(0, best.n);
          if (!best.long && longUnit) plannedHard.delete(longUnit.date);
          weekWorkouts.splice(0, weekWorkouts.length, ...(best.long ? [longUnit!] : []), ...order.map((d) => make(d, "W04", String(best!.m), [])));
          total = best.t;
        }
      }
      while (total > capWithProtection + 1e-6) {`]]);
patch("package3.ts", [
  ['  if (input.ref.level === "R") return out("block", cur, ["R_PATH_ONLY"], ["R_PATH"]);', '  if (input.ref.level === "R") return out("block", cur, ["R_PATH_ONLY"], ["R_PATH"]);\n  if ((input as { ramp?: boolean }).ramp) return out("maintain", cur, ["S3_RETURN"], ["S3_RETURN"]);'],
  ["  const decision = progressionDecision({\n    goal, ref,", "  const back = rampOf(plan, input.activities, today);\n  const decision = progressionDecision({\n    ...(back && !back.finished ? { ramp: true } : {}),\n    goal, ref,"],
  ["  recentLoad?: { limit", "  ramp?: boolean;\n  recentLoad?: { limit"],
  ['import { loadState', 'import { rampOf } from "./stage3.ts";\nimport { loadState'],
]);
patch("package3Core.ts", [
  ["export function longStepTarget(", `/** S3-5 */
export function longStepTarget(current: number, limit: number): number | null {
  const target = longStepTargetStage2(current, limit);
  return target !== null && target >= current + 3 - 1e-6 ? target : null;
}
function longStepTargetStage2(`],
  ["ref.l30 * H.personalDistanceFactor.value * easyPace.min / 60;", "ref.l30 * H.personalDistanceFactor.value * Math.min(easyPace.max / 60, Math.max(easyPace.min / 60, ref.d30 / ref.l30));"],
]);
console.log(target);
