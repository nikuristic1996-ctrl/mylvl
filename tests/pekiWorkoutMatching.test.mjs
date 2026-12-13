import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildActivityTimeline } from "../shared/domain/activity/activityTimeline.ts";
import { activityFromDatabaseRow } from "../shared/domain/activity/activityRow.ts";
import { analyzePekiTraining } from "../shared/domain/peki/pekiAnalysis.ts";
import { recommendPekiPaces } from "../shared/domain/peki/pekiPace.ts";
import { previewPekiAdaptations } from "../shared/domain/peki/pekiAdaptation.ts";
import { canLinkRun, linkedActivityIds, suggestWorkoutMatches, MATCH_WINDOW_DAYS } from "../shared/domain/peki/pekiWorkoutMatching.ts";

// Phase 6.16: link suggestions between completed runs and planned workouts. Synthetic data only.
const TODAY = "2026-12-09";

function dbRun(id, day, km, minutes, extra = {}) {
  return { id, activity_type: "running", activity_date: day + "T07:00:00.000Z", duration_minutes: minutes, distance_km: km,
    source: "screenshot", source_key: "shot:" + id, validation_status: "user_confirmed", metadata: {}, ...extra };
}
function garmin(pid, day, km, seconds, extra = {}) {
  return {
    provider_activity_id: pid, activity_type: "running", started_at: day + "T06:30:00.000Z",
    duration_seconds: seconds, elapsed_duration_seconds: seconds, moving_duration_seconds: seconds,
    distance_meters: km * 1000, average_heart_rate_bpm: 145, maximum_heart_rate_bpm: 170, calories_kcal: 400,
    elevation_gain_meters: 20, average_cadence_steps_per_minute: 165, data_quality: "complete", linked_activity_id: null,
    exp_award_status: "history_only", exp_award_reason: null, possible_duplicate_count: 0, ...extra,
  };
}
const timeline = (rows, imports) => buildActivityTimeline(rows.map((row) => activityFromDatabaseRow(row)), imports);
const workout = (id, date, kind, km, extra = {}) => ({ id, date, week: 1, kind, title: kind, distanceKm: km, structure: "", effort: "RPE 3–4", purpose: "", status: "planned", ...extra });
const plan = (workouts, extra = {}) => ({
  engineVersion: "1.1.0", createdAt: "2026-11-01T00:00:00Z",
  profile: { eventName: "Test", eventDate: "2027-04-18", distanceKm: 42.195, currentWeeklyKm: 30, recentLongestKm: 15, experience: "experienced",
    trainingDays: [0, 1, 2, 4], footballDays: [], otherSportDays: [], ...extra },
  weeks: [{ number: 1, startsOn: "2026-11-23", endsOn: "2027-01-10", phase: "base", plannedKm: 30, objective: "", workouts }],
  warnings: [], adjustments: [],
});

test("a Garmin history run without EXP is suggested for the planned workout of the same day", () => {
  const activities = timeline([], [garmin("g1", "2026-12-08", 8, 3550)]);
  const result = suggestWorkoutMatches(plan([workout("w-easy", "2026-12-08", "easy", 5.4), workout("w-long", "2026-12-13", "long", 15)]), activities, TODAY);
  assert.equal(result.suggestions.length, 1);
  const [item] = result.suggestions;
  assert.deepEqual([item.activityId, item.origin, item.status], ["garmin-import:g1", "garmin_history", "single"]);
  assert.deepEqual(item.candidates.map((c) => [c.workoutId, c.dayOffset]), [["w-easy", 0]]);
});

test("several fitting workouts or several runs for one workout require the user's choice", () => {
  const twoWorkouts = suggestWorkoutMatches(plan([workout("w-mon", "2026-12-07", "easy", 5), workout("w-tue", "2026-12-08", "easy", 8)]),
    timeline([], [garmin("g1", "2026-12-08", 8, 3000)]), TODAY);
  assert.equal(twoWorkouts.suggestions[0].status, "choose");
  assert.deepEqual(twoWorkouts.suggestions[0].candidates.map((c) => c.workoutId), ["w-tue", "w-mon"], "same day first");

  const twoRuns = suggestWorkoutMatches(plan([workout("w-tue", "2026-12-08", "easy", 6)]),
    timeline([], [garmin("g1", "2026-12-08", 6, 2200), garmin("g2", "2026-12-08", 4, 1500)]), TODAY);
  assert.equal(twoRuns.suggestions.length, 2, "two real runs on one day are both offered, never merged");
  assert.ok(twoRuns.suggestions.every((s) => s.status === "choose"));
});

test("linked runs, linked or finished workouts, far dates and future workouts are not offered", () => {
  const activities = timeline([], [garmin("g1", "2026-12-08", 8, 3000), garmin("g2", "2026-12-05", 13, 4800), garmin("g3", "2026-12-02", 12, 4800),
    garmin("old", pastDay(MATCH_WINDOW_DAYS + 2), 8, 3000)]);
  const workouts = [
    workout("w-done", "2026-12-08", "easy", 5, { status: "completed", linkedActivityId: "garmin-import:g1" }),
    workout("w-missed", "2026-12-05", "easy", 5, { status: "missed" }),
    workout("w-sun", "2026-12-06", "long", 15),
    workout("w-fut", "2026-12-12", "easy", 5),
    workout("w-old", pastDay(MATCH_WINDOW_DAYS + 2), "easy", 8),
  ];
  const result = suggestWorkoutMatches(plan(workouts), activities, TODAY);
  assert.deepEqual(result.suggestions.map((s) => [s.activityId, s.candidates.map((c) => c.workoutId)]), [["garmin-import:g2", ["w-sun"]]]);
  assert.ok(linkedActivityIds(plan(workouts)).has("garmin-import:g1"));
});

test("possible duplicates are held back; a confirmed MYLVL↔Garmin pair is offered once under the MYLVL id", () => {
  const rows = [dbRun("shot-a", "2026-12-08", 8, 59), dbRun("shot-b", "2026-12-05", 13.2, 81)];
  const imports = [
    garmin("g-a", "2026-12-08", 8, 59 * 60, { linked_activity_id: "shot-a", possible_duplicate_count: 1 }),
    garmin("g-b", "2026-12-05", 13.2, 81 * 60), // same run, not linked: possible duplicate
  ];
  const workouts = [workout("w-tue", "2026-12-08", "easy", 5.4), workout("w-sat", "2026-12-05", "easy", 5), workout("w-sun", "2026-12-06", "long", 15)];
  const result = suggestWorkoutMatches(plan(workouts), timeline(rows, imports), TODAY);
  const ids = result.suggestions.map((s) => s.activityId).sort();
  assert.deepEqual(ids, ["shot-a", "shot-b"], "each real run once; the unlinked copy is not offered");
  assert.equal(result.heldBackDuplicates, 1);
  assert.equal(result.suggestions.find((s) => s.activityId === "shot-a").origin, "mylvl");
});

test("canLinkRun accepts only an eligible unlinked run and an open planned workout", () => {
  const activities = timeline([], [garmin("g1", "2026-12-08", 8, 3000), garmin("g2", "2026-12-07", 6, 2200)]);
  const p = plan([workout("w1", "2026-12-08", "easy", 5), workout("w2", "2026-12-07", "easy", 5, { status: "completed", linkedActivityId: "garmin-import:g2" })]);
  assert.equal(canLinkRun(p, activities, "garmin-import:g1", "w1", TODAY), true);
  assert.equal(canLinkRun(p, activities, "garmin-import:g2", "w1", TODAY), false, "already linked");
  assert.equal(canLinkRun(p, activities, "garmin-import:g1", "w2", TODAY), false, "workout no longer planned");
  assert.equal(canLinkRun(p, activities, "garmin-import:missing", "w1", TODAY), false, "unknown run");
});

test("confirmed Garmin-history links with feedback reach the existing adaptive logic unchanged", () => {
  // Two linked long runs in separate weeks with manageable feedback → the existing rule may offer
  // the small capped long-run option. Automatic application stays off (preview only).
  const imports = [];
  for (let i = 0; i < 10; i++) imports.push(garmin("h" + i, pastDay(4 + i * 4), 6, 6 * 380));
  imports.push(garmin("L1", "2026-11-29", 15, 15 * 400), garmin("L2", "2026-12-06", 15, 15 * 400));
  const activities = timeline([], imports);
  const fb = (day) => ({ rpe: 5, recovery: "normal", pain: "none", savedAt: day + "T18:00:00.000Z" });
  const p = plan([
    workout("w-l1", "2026-11-29", "long", 15, { status: "completed", linkedActivityId: "garmin-import:L1", feedback: fb("2026-11-29") }),
    workout("w-l2", "2026-12-06", "long", 15, { status: "completed", linkedActivityId: "garmin-import:L2", feedback: fb("2026-12-06") }),
    workout("w-l3", "2026-12-13", "long", 15),
  ], { currentWeeklyKm: 22 });
  const asOf = TODAY + "T12:00:00.000Z";
  const analysis = analyzePekiTraining(activities, p, asOf);
  const preview = previewPekiAdaptations(activities, analysis, recommendPekiPaces(p.profile, activities, p, asOf), p, asOf);
  assert.equal(preview.canApply, false, "nothing is applied by the preview");
  const progress = preview.proposals.find((item) => item.action === "progress_long_run");
  assert.ok(progress, preview.reasonKey);
  assert.equal(progress.targetWorkoutId, "w-l3");
  assert.ok(progress.after.distanceKm <= 15.5, "existing cap unchanged");

  // Pain in confirmed feedback takes precedence through the same existing rule.
  const painful = { ...p, weeks: [{ ...p.weeks[0], workouts: p.weeks[0].workouts.map((w) => w.id === "w-l2" ? { ...w, feedback: { ...w.feedback, pain: "mild" } } : w) }] };
  const hold = previewPekiAdaptations(activities, analyzePekiTraining(activities, painful, asOf), recommendPekiPaces(painful.profile, activities, painful, asOf), painful, asOf);
  assert.equal(hold.proposals[0]?.action, "hold_for_pain");
});

test("the reflection dialog never pre-fills effort, pain or recovery and reuses the existing link paths", async () => {
  // Since Phase 7.2b loading/saving of the plan document lives in usePekiCoachState (same feature).
  const page = (await readFile(new URL("../src/features/peki/PekiPage.tsx", import.meta.url), "utf8"))
    + (await readFile(new URL("../src/features/peki/usePekiCoachState.ts", import.meta.url), "utf8"));
  assert.match(page, /useState<number \| null>\(null\)/, "RPE starts empty");
  assert.match(page, /useState<RecoveryStatus \| null>\(null\)/);
  assert.match(page, /useState<PainStatus \| null>\(null\)/);
  assert.ok(!/useState\(5\)/.test(page), "no default RPE");
  assert.match(page, /disabled=\{saving \|\| rpe === null \|\| pain === null \|\| recovery === null\}/, "saving needs every value");
  assert.match(page, /if \(!saved \|\| rpe === null \|\| recovery === null \|\| pain === null\) return;/);
  assert.match(page, /peki_complete_linked_workout/, "MYLVL activities keep the locked server RPC");
  assert.match(page, /canLinkRun\(saved\.plan, activities, activityId, workout\.id, today\)/, "every link is re-checked before saving");
  const { deCH, en } = await import("../src/i18n/catalogs.ts");
  for (const key of ["Link completed runs", "Garmin history, no EXP", "Several workouts fit; choose the right one.",
    "Choose effort, pain and recovery; nothing is filled in for you.", "{count} run(s) are held back until a possible duplicate is resolved."]) {
    assert.ok(deCH[key] && en[key], key);
  }
});

function pastDay(days) {
  const d = new Date(TODAY + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}
