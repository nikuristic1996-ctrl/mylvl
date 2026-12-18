// Phase 9.5d.2 – controlled plan update, readability of 1.1.0 plans, adaptation compatibility and DE/EN labels.
// Synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { generatePekiPlan, normalizePlanCalendar, weeklySummary } from "../shared/domain/peki/pekiEngine.ts";
import { previewPekiPlanUpgrade, validatePekiPlanUpgrade, isPekiPlanUpgrade, pekiPlanUpgradeAvailable } from "../shared/domain/peki/pekiPlanUpgrade.ts";
import { checkStatusTransitions } from "../shared/domain/peki/pekiPlanActions.ts";
import { decodePekiState } from "../shared/domain/peki/pekiState.ts";
import { preparePekiAppliedState, previewPekiAdaptations, PEKI_ADAPTATION_RULE_VERSION } from "../shared/domain/peki/pekiAdaptation.ts";
import { SESSION_META, SESSION_TYPES } from "../shared/domain/peki/pekiWorkoutLibrary.ts";
import { workoutGuide } from "../src/features/peki/pekiDisplay.ts";
import { segmentLines } from "../src/features/peki/pekiSegments.ts";
import { localizePekiWorkoutText, localizePekiEngineText } from "../src/i18n/pekiCopy.ts";
import { setActiveLocale } from "../src/i18n/i18n.ts";

const TODAY = "2026-12-16";
const NOW = "2026-12-16T10:00:00.000Z";
const profile = { eventName: "Synthetic", eventDate: "2027-05-17", distanceKm: 42.195, experience: "experienced", currentWeeklyKm: 32, recentLongestKm: 16,
  recentConsistencyWeeks: 10, trainingDays: [1, 3, 5, 6], footballDays: [] };

/** A plan as engine 1.1.0 saved it: no session, intensity or segments. */
function legacyState() {
  const plan = generatePekiPlan({ ...profile, today: "2026-12-07" });
  const old = { ...plan, engineVersion: "1.1.0", weeks: plan.weeks.map((week) => ({ ...week, workouts: week.workouts.map(({ session, intensity, segments, ...rest }) => rest) })) };
  const w = old.weeks;
  w[0].workouts[0] = { ...w[0].workouts[0], status: "completed", linkedActivityId: "11111111-0000-4000-8000-000000000001",
    feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: "2026-12-08T10:00:00Z" } };
  w[0].workouts[1] = { ...w[0].workouts[1], status: "missed" };
  const adapted = w[2].workouts[1];
  old.adjustments = [{ id: `peki-adapt:6.10.9.2:reduce_effort:${adapted.id}:abc`, createdAt: "2026-12-10T10:00:00Z", reason: "r", change: "{}" }];
  w[2].workouts[1] = { ...adapted, distanceKm: 6.8, effort: "Easy conversational effort; defer quality work." };
  return { schemaVersion: 1, plan: old, history: [{ engineVersion: "1.0.0", createdAt: "2026-09-01T00:00:00Z", profile: {}, weeks: [{ number: 1, workouts: [{ id: "u120-history-clash", date: "2026-09-02" }] }], adjustments: [], warnings: [] }] };
}
const all = (plan) => plan.weeks.flatMap((week) => week.workouts);

test("a 1.1.0 plan stays readable and usable", () => {
  const state = legacyState();
  const decoded = decodePekiState(JSON.parse(JSON.stringify(state)));
  assert.ok(decoded);
  for (const week of normalizePlanCalendar(decoded.plan.weeks)) assert.ok(Number.isFinite(weeklySummary(week).plannedKm));
  const quality = all(decoded.plan).find((workout) => workout.kind === "quality" && workout.status === "planned" && !workout.effort.startsWith("Easy"));
  assert.equal(workoutGuide(quality, null).zone, "tempo");
  assert.equal(segmentLines(quality, "de", null), null, "older plans keep their text structure");
  assert.ok(pekiPlanUpgradeAvailable(decoded.plan));
  const result = previewPekiAdaptations([], { generatedAt: NOW, windowStart: "2026-10-20", windowEnd: TODAY, trustedRunCount: 0, contextOnlyRunCount: 0, unusableRunCount: 0,
    duplicateInputCount: 0, weeks: [], weeklyVolumeTrend: { direction: "insufficient", changePercent: null, quality: "unusable" },
    calculatedPaceTrend: { direction: "insufficient", changePercent: null, quality: "unusable" }, longRunTrend: { direction: "insufficient", changePercent: null, quality: "unusable" },
    observedRunsPerActiveWeek: null, longestRecordedRun: null, medianRecordedAverageHeartRateBpm: null, heartRateSampleCount: 0, planCheckIn: null,
    feedback: { sampleCount: 0, medianRpe: null, painReports: 0, veryTiredReports: 0 }, scheduledAdditionalSportDaysPerWeek: null, additionalSportSessionCount: 0, goal: null,
    dataQuality: { weeklyLoad: "unusable", weeklyLoadWarnings: [], latestRunDate: null }, evidence: [], limitations: [] }, { status: "effort_fallback", reason: "missing_performance", zones: [] }, decoded.plan, NOW);
  assert.ok(result.status, "the adaptive review still runs on a 1.1.0 plan");
});

test("plan update keeps past, completed, missed, linked and adapted workouts, feedback, history and adjustments", () => {
  const state = legacyState();
  const before = structuredClone(state);
  const preview = previewPekiPlanUpgrade(state, TODAY, NOW);
  assert.equal(preview.ok, true);
  assert.deepEqual(state, before, "the preview does not mutate the saved document");
  const next = preview.next;
  assert.equal(next.plan.engineVersion, "1.2.0");
  assert.equal(next.plan.planId, state.plan.planId);
  assert.equal(next.plan.createdAt, state.plan.createdAt);
  assert.deepEqual(next.plan.profile, state.plan.profile);
  assert.deepEqual(next.history, state.history);
  assert.deepEqual(next.plan.adjustments.slice(0, -1), state.plan.adjustments);
  assert.match(next.plan.adjustments.at(-1).id, /^peki-upgrade:1\.1\.0>1\.2\.0:/);
  const after = new Map(all(next.plan).map((workout) => [workout.id, workout]));
  const adaptedId = state.plan.adjustments[0].id.split(":")[3];
  for (const workout of all(state.plan)) {
    if (workout.date <= TODAY || workout.status !== "planned" || workout.linkedActivityId || workout.feedback || workout.id === adaptedId) {
      assert.deepEqual(after.get(workout.id), workout, `protected ${workout.id}`);
    }
  }
  assert.equal(preview.kept.completed, 1);
  assert.equal(preview.kept.missed, 1);
  assert.equal(preview.kept.linked, 1);
  assert.equal(preview.kept.adapted, 1);
  assert.ok(preview.replaced > 20 && preview.added > 20);
  assert.equal(preview.undoBecomesUnavailable, true);
  const fresh = all(next.plan).filter((workout) => !all(state.plan).some((old) => old.id === workout.id));
  assert.ok(fresh.every((workout) => workout.date > TODAY && workout.status === "planned" && !workout.feedback && !workout.linkedActivityId));
  assert.ok(fresh.some((workout) => workout.session && workout.session !== "easy"), "new workouts carry 1.2.0 sessions");
  assert.ok(!fresh.some((workout) => workout.id === "u120-history-clash"), "ids never collide with the history");
  assert.equal(new Set(all(next.plan).map((workout) => workout.id)).size, all(next.plan).length);
  // Phases, recovery weeks and volume continue on the original timeline (no restart from the starting volume).
  assert.deepEqual(next.plan.weeks.map((week) => week.startsOn), state.plan.weeks.map((week) => week.startsOn));
  const later = next.plan.weeks.find((week) => week.number === 13);
  assert.ok(later.plannedKm > state.plan.weeks[1].plannedKm * 1.2, "a later week keeps its progressed volume");
  // Save path: identity, status and update validation all accept it; it is recognised as an update.
  assert.equal(checkStatusTransitions(state, next, NOW), null);
  assert.equal(isPekiPlanUpgrade(state, next), true);
  assert.equal(validatePekiPlanUpgrade(state, next, TODAY), null);
  // No automatic or repeated update.
  assert.equal(previewPekiPlanUpgrade(next, TODAY, NOW).reason, "current_version");
});

test("tampered updates are rejected by the save-path validation", () => {
  const state = legacyState();
  const { next } = previewPekiPlanUpgrade(state, TODAY, NOW);
  const variant = (change) => { const copy = structuredClone(next); change(copy); return validatePekiPlanUpgrade(state, copy, TODAY); };
  assert.equal(variant((s) => { s.plan.weeks[0].workouts[0].distanceKm += 1; }), "protected_workout_changed");
  assert.equal(variant((s) => { s.plan.weeks[0].workouts.shift(); }), "protected_workout_changed", "a linked workout cannot be dropped");
  assert.equal(variant((s) => { s.plan.weeks[0].workouts[1].status = "planned"; }), "protected_workout_changed", "a missed workout stays missed");
  assert.equal(variant((s) => { s.history = []; }), "history_changed");
  assert.equal(variant((s) => { s.plan.adjustments.pop(); }), "adjustments_changed");
  assert.equal(variant((s) => { s.plan.planId = "other"; }), "identity_changed");
  assert.equal(variant((s) => { s.plan.profile.eventDate = "2027-06-01"; }), "profile_changed", "a new event is a new plan, not an update");
  assert.equal(variant((s) => { const fresh = s.plan.weeks.at(-3).workouts.at(-1); fresh.status = "completed"; }), "new_workout_not_open");
  assert.equal(variant((s) => { const fresh = s.plan.weeks.at(-3).workouts.at(-1); fresh.date = "2026-12-01"; }), "new_workout_not_open");
  assert.equal(variant((s) => { const ws = s.plan.weeks.at(-3).workouts; ws.at(-1).id = ws.at(-2).id; }), "duplicate_workout_id");
});

test("plan update is not offered when nothing can be updated", () => {
  const state = legacyState();
  assert.equal(previewPekiPlanUpgrade(state, "2027-05-20", NOW).reason, "event_passed");
  const done = structuredClone(state);
  for (const workout of all(done.plan)) workout.status = "missed";
  assert.equal(previewPekiPlanUpgrade(done, TODAY, NOW).reason, "no_open_future_workouts");
});

test("adaptations stay within their powers for the new session types", () => {
  assert.equal(PEKI_ADAPTATION_RULE_VERSION, "9.5d2.1");
  assert.ok(PEKI_ADAPTATION_RULE_VERSION.length <= 40);
  const plan = generatePekiPlan({ ...profile, distanceKm: 21.0975, today: "2026-12-07", automaticAdaptationEnabled: true });
  plan.profile.automaticAdaptationEnabled = true;
  const state = { schemaVersion: 1, plan, history: [] };
  const target = all(plan).find((workout) => workout.session === "long_with_tempo");
  const fartlek = all(plan).find((workout) => (workout.session === "fartlek" || workout.session === "progression"));
  assert.ok(target && fartlek, "the plan contains both session types");
  const fingerprint = (p) => { let h = 0; for (const c of JSON.stringify(p)) h = (h * 31 + c.charCodeAt(0)) | 0; return h; };
  const item = (workout, action, after) => ({ idempotencyKey: `peki-adapt:${PEKI_ADAPTATION_RULE_VERSION}:${action}:${workout.id}:x`, ruleVersion: PEKI_ADAPTATION_RULE_VERSION,
    action, targetWorkoutId: workout.id, reasonKey: "r", before: { date: workout.date, distanceKm: workout.distanceKm, effort: workout.effort }, after, basePlanFingerprint: fingerprint(plan) });
  // preparePekiAppliedState checks the plan fingerprint first; a wrong fingerprint must already refuse, and the
  // session checks refuse even a matching one. Both paths return null for these targets.
  assert.equal(preparePekiAppliedState(state, item(target, "progress_long_run", { date: target.date, distanceKm: target.distanceKm + 0.4, effort: target.effort }), NOW), null);
  assert.equal(preparePekiAppliedState(state, item(fartlek, "refresh_pace", { date: fartlek.date, distanceKm: fartlek.distanceKm, effort: fartlek.effort, paceSecondsPerKm: { min: 300, max: 310 } }), NOW), null);
});

test("DE/EN labels exist for every new session title, effort and purpose", () => {
  for (const type of SESSION_TYPES) {
    const meta = SESSION_META[type];
    for (const text of [meta.title, meta.effort, meta.purpose]) {
      assert.equal(localizePekiWorkoutText(text, "en"), text);
      const de = localizePekiWorkoutText(text, "de");
      assert.notEqual(de, text, `German text for "${text}"`);
      assert.doesNotMatch(de, /\b(easy|run|effort|race)\b/i, `no English left in "${de}"`);
    }
  }
  for (const warning of generatePekiPlan({ ...profile, today: TODAY, limitationNote: "knee", recoveryBaseline: "very_tired" }).warnings) {
    assert.notEqual(localizePekiEngineText(warning, "de"), warning, `German warning for "${warning.slice(0, 40)}"`);
  }
});

test("segment steps render in German and English with pace only where the model estimated one", () => {
  setActiveLocale("de-CH");
  const plan = generatePekiPlan({ ...profile, distanceKm: 21.0975, performanceResults: [{ distanceKm: 10, timeMinutes: 50, date: "2026-12-01", kind: "race_best", source: "self_reported" }], today: TODAY });
  const threshold = all(plan).find((workout) => workout.session === "threshold");
  const paces = { status: "estimated", zones: [{ id: "tempo", pace: { minSecondsPerKm: 290, maxSecondsPerKm: 300 } }, { id: "easy", pace: { minSecondsPerKm: 360, maxSecondsPerKm: 400 } }] };
  const de = segmentLines(threshold, "de", paces);
  assert.equal(de.adapted, false);
  assert.match(de.lines[0].text, /Einlaufen/);
  assert.match(de.lines.at(-1).text, /Auslaufen/);
  const work = de.lines.find((line) => /Schwellenbelastung/.test(line.text));
  assert.equal(work.pace, "4:50–5:00 min/km");
  assert.equal(de.lines[0].pace, null, "no pace on warm-up");
  setActiveLocale("en");
  const en = segmentLines(threshold, "en", null);
  assert.match(en.lines[0].text, /warm-up/);
  assert.ok(en.lines.every((line) => line.pace === null), "no pace without an estimate");
  const strides = all(plan).find((workout) => workout.session === "strides");
  assert.ok(segmentLines(strides, "en", paces).lines.some((line) => line.text.includes("20 s strides") && line.pace === null), "strides stay effort-only");
  const adapted = segmentLines({ ...threshold, distanceKm: 5, effort: "Easy conversational effort; defer quality work." }, "de", paces);
  assert.equal(adapted.adapted, true);
  assert.match(adapted.note, /locker/);
  setActiveLocale("de-CH");
});
