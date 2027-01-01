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
  assert.match(page, /canLinkRun\(saved\.plan, activities, activityId, workout\.id, today, saved\.history\)/, "every link is re-checked before saving");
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

// Phase 9.5d.6a (Codex P2 on a928ab5): Garmin history imports on scientific 2.x plans. The client offers exactly the
// imports the server guard accepts (mirror tests/support/scientificDbFake.mjs, tested against the real SQL in CI).
test("9.5d.6a: a 2.x plan offers a Garmin history import only when the server guard would accept the link", async () => {
  const { eligibleGarminImportRow } = await import("./support/scientificDbFake.mjs");
  const { scientificGarminLinkHeldBack } = await import("../shared/domain/peki/pekiWorkoutMatching.ts");
  const sci = (workouts) => ({ ...plan(workouts), engineVersion: "2.0.0", scientific: {} });
  const cases = [
    { label: "eligible import", rows: [], imports: [garmin("g1", "2026-12-08", 8, 2900)], offered: true },
    { label: "trusted screenshot of the same run", rows: [dbRun("a1", "2026-12-08", 8.05, 48)], imports: [garmin("g1", "2026-12-08", 8, 2900)], offered: false },
    { label: "unconfirmed manual entry of the same run (stricter on 2.x)", rows: [dbRun("a1", "2026-12-08", 8.05, 48, { source: "manual", validation_status: "unverified" })],
      imports: [garmin("g1", "2026-12-08", 8, 2900)], offered: false, legacyOffered: true },
    { label: "rejected entry does not hold it back", rows: [dbRun("a1", "2026-12-08", 8.05, 48, { validation_status: "rejected" })], imports: [garmin("g1", "2026-12-08", 8, 2900)], offered: true },
    { label: "different run on the same day", rows: [dbRun("a1", "2026-12-08", 4, 24)], imports: [garmin("g1", "2026-12-08", 8, 2900)], offered: true },
    { label: "flagged possible duplicate", rows: [], imports: [garmin("g1", "2026-12-08", 8, 2900, { possible_duplicate_count: 1 })], offered: false },
    { label: "duplicate under review", rows: [], imports: [garmin("g1", "2026-12-08", 8, 2900, { exp_award_status: "duplicate_review" })], offered: false },
    { label: "partial record", rows: [], imports: [garmin("g1", "2026-12-08", 8, 2900, { data_quality: "partial" })], offered: false },
  ];
  for (const item of cases) {
    const activities = timeline(item.rows, item.imports);
    const workouts = [workout("w-easy", "2026-12-08", "easy", 8)];
    const offered = canLinkRun(sci(workouts), activities, "garmin-import:g1", "w-easy", TODAY);
    assert.equal(offered, item.offered, item.label);
    assert.equal(suggestWorkoutMatches(sci(workouts), activities, TODAY).suggestions.some((s) => s.activityId === "garmin-import:g1"), item.offered, item.label + " (suggestion)");
    // Same verdict as the server guard mirror on the database rows.
    assert.equal(eligibleGarminImportRow("garmin-import:g1", { imports: item.imports, activities: item.rows.map((r) => ({ ...r, user_id: "u" })) }, TODAY), item.offered, item.label + " (guard)");
    // Legacy 1.1.0 plans keep their previous behaviour.
    assert.equal(canLinkRun(plan(workouts), activities, "garmin-import:g1", "w-easy", TODAY), item.legacyOffered ?? item.offered, item.label + " (legacy)");
    assert.equal(scientificGarminLinkHeldBack(plan(workouts), activities, "garmin-import:g1"), false, "never held back on legacy plans");
  }
});

test("9.5d.6a: the guard mirror refuses foreign, manipulated, merged, future and double Garmin links", async () => {
  const { eligibleGarminImportRow, guardStateWrite, GuardError } = await import("./support/scientificDbFake.mjs");
  const own = [garmin("g1", "2026-12-08", 8, 2900), garmin("g2", "2026-12-07", 7, 2500), garmin("merged", "2026-12-06", 8, 2900, { linked_activity_id: "a-merged" }),
    garmin("future", "2026-12-12", 8, 2900)];
  const opts = { imports: own, activities: [] };
  for (const id of ["garmin-import:other-user", "garmin-import:g1:x", "Garmin-import:g1", "g1", "garmin-import:merged", "garmin-import:future"]) {
    assert.equal(eligibleGarminImportRow(id, opts, TODAY), false, id);
  }
  // A state change linking one import to two workouts is refused as a whole.
  const { generateScientificPlan } = await import("../shared/domain/peki/scientific/planner.ts");
  const { SERVER_PILOT_CONTEXT } = await import("../shared/domain/peki/scientific/server.ts");
  const now = new Date().toISOString();
  const { pekiLocalDay, pekiAddDays } = await import("../shared/domain/peki/pekiRunEligibility.ts");
  const today = pekiLocalDay(now);
  const r = generateScientificPlan({ profile: { eventName: "HM", eventDate: pekiAddDays(today, 112), distanceKm: 21.0975, currentWeeklyKm: 0, recentLongestKm: 0,
    experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [] }, activities: Array.from({ length: 16 }, (_, i) => ({
      id: `fx-${i}`, type: "running", date: pekiAddDays(today, -(1 + Math.floor(i / 4) * 7 + (i % 4) * 2)) + "T06:00:00.000Z", duration: i % 4 === 3 ? 100 : 50,
      distance: i % 4 === 3 ? 16 : 8.3, source: "screenshot", validationStatus: "user_confirmed" })), now, context: SERVER_PILOT_CONTEXT,
    planId: "a0000000-0000-4000-8000-0000000000aa" });
  assert.equal(r.status, "planCandidate");
  const base = { schemaVersion: 1, plan: r.plan, history: [] };
  const day = (offset) => pekiAddDays(today, offset);
  const rows = [garmin("x1", day(-3), 8, 2900), garmin("x2", day(-4), 7, 2500)];
  const complete = (state, link, n = 0) => {
    const next = structuredClone(state);
    const w = next.plan.weeks.flatMap((week) => week.workouts).filter((item) => item.status === "planned" && item.kind !== "race")[n];
    Object.assign(w, { status: "completed", linkedActivityId: link, feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: now } });
    next.plan.adjustments.push({ id: crypto.randomUUID(), createdAt: now, reason: "keep_plan", change: "Synthetic." });
    return next;
  };
  const once = complete(base, "garmin-import:x1");
  assert.doesNotThrow(() => guardStateWrite(base, once, [], today, { imports: rows, activities: [] }));
  assert.throws(() => guardStateWrite(once, complete(once, "garmin-import:x1"), [], today, { imports: rows, activities: [] }), (e) => e instanceof GuardError && e.code === "scientific_link_duplicate");
  assert.throws(() => guardStateWrite(base, once, [], today, { imports: [], activities: [] }), (e) => e instanceof GuardError && e.code === "scientific_link_missing");
  assert.doesNotThrow(() => guardStateWrite(once, complete(once, "garmin-import:x2"), [], today, { imports: rows, activities: [] }));
});
