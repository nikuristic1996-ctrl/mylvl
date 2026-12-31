// The target shown for a session after an adjustment: no view may present the pace of the former tempo session as the
// current one (review finding on PR 104). Synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { generatePekiPlan } from "../shared/domain/peki/pekiEngine.ts";
import { recommendPekiPaces } from "../shared/domain/peki/pekiPace.ts";
import { preparePekiAppliedState, previewPekiAdaptations } from "../shared/domain/peki/pekiAdaptation.ts";
import { analyzePekiTraining } from "../shared/domain/peki/pekiAnalysis.ts";
import { loadTrainingView, textOf } from "./support/trainingViewRender.mjs";
import { PACES, unit } from "./support/trainingViewFixtures.mjs";

const view = await loadTrainingView();
const NOW = "2027-03-10T08:00:00.000Z";
const DEFER = "Easy conversational effort; defer quality work.", STOP = "Easy conversational effort; stop if pain worsens.", REST = "Rest and reassess; no diagnosis.";
const TEMPO = { min: 290, max: 305 }, SLOW = { min: 380, max: 420 };
const base = generatePekiPlan({ eventName: "Test", eventDate: "2027-06-06", distanceKm: 21.0975, currentWeeklyKm: 30, recentLongestKm: 14, experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], recentConsistencyWeeks: 12, recoveryBaseline: "normal",
  performanceResults: [{ distanceKm: 10, timeMinutes: 50, date: "2027-02-20", kind: "race_best", source: "self_reported" }], today: "2027-03-01" });
const all = (plan) => plan.weeks.flatMap((w) => w.workouts), future = (kind) => all(base).find((w) => w.kind === kind && w.date > "2027-03-10");
const quality = future("quality"), long = future("long"), easy = future("easy");
// The estimated model of a runner with a recent result: every kind of session has a range.
const model = { status: "estimated", zones: [["easy", 360, 400], ["long", 365, 410], ["tempo", 295, 310], ["interval", 270, 285]].map(([id, minSecondsPerKm, maxSecondsPerKm]) => ({ id, pace: { minSecondsPerKm, maxSecondsPerKm } })) };
const none = { status: "effort_fallback", zones: [] };
const snap = (w) => ({ date: w.date, distanceKm: w.distanceKm, effort: w.effort, ...(w.paceSecondsPerKm ? { paceSecondsPerKm: w.paceSecondsPerKm } : {}) });
let n = 0;
/** One applied adjustment, stored exactly as the earlier engine stores it (`...workout`, new effort, distance and pace). */
const adjust = (plan, id, action, change) => {
  const next = structuredClone(plan), w = all(next).find((x) => x.id === id), before = snap(w);
  Object.assign(w, change);
  next.adjustments.push({ id: `peki-adapt:6.11.0:${action}:${id}:${++n}`, createdAt: new Date(Date.parse(NOW) + n * 1000).toISOString(), reason: "Test", change: JSON.stringify({ before, after: snap(w), ruleVersion: "6.11.0" }) });
  return next;
};
/** Everything the views show about a session: range of row, next session and detail; graphic; instruction; latest change. */
const shown = (plan, id, paces = model) => {
  const w = all(plan).find((x) => x.id === id), guide = view.workoutGuide(w, paces, null, view.paceChanges(plan, id)), structure = view.workoutStructure(w);
  const html = textOf(view.structureHtml({ structure, original: w.structure, paceShown: Boolean(guide.pace) }));
  const units = view.changeOf({ plan, events: [], legacyAdaptable: true, undoablePlanCheck: null })?.units ?? [];
  const pace = guide.pace && [guide.pace.minSecondsPerKm, guide.pace.maxSecondsPerKm];
  // The instruction names a range exactly when one is shown.
  if (!["rest", "recovery", "walkRun"].includes(structure.type)) assert.equal(/Der Tempobereich gilt/.test(html), Boolean(pace)), assert.equal(/Eine verlässliche Pace gibt es noch nicht/.test(html), !pace);
  return { pace, source: guide.paceSource, zone: guide.zone, type: structure.type, work: structure.blocks.some((b) => b.role === "work"), effort: view.adjustedEffort(w), html, change: units[0]?.fields.find((f) => f.key === "fieldPace") ?? null };
};
const withTempo = adjust(base, quality.id, "refresh_pace", { paceSecondsPerKm: TEMPO });
const expectEased = (s) => { assert.deepEqual([s.pace, s.source, s.zone, s.type, s.work], [null, null, "easy", "easy", false]); assert.ok(s.effort); assert.match(s.html, /wurde angepasst/); };

test("1, 3: tempo or interval session eased without a new pace: effort only, neither the stored nor the model tempo pace", () => {
  assert.deepEqual(shown(withTempo, quality.id).pace, [290, 305], "before the adjustment the stored pace applies");
  const intervals = adjust(base, quality.id, "refresh_pace", { paceSecondsPerKm: { min: 270, max: 285 } });
  for (const start of [withTempo, intervals, base]) for (const paces of [model, none]) for (const effort of [DEFER, STOP]) {
    const s = shown(adjust(start, quality.id, "reduce_effort", { effort, distanceKm: 6 }), quality.id, paces);
    expectEased(s);
    assert.equal(s.effort, effort);
  }
  // In the change the old pace stands under "before" only.
  assert.deepEqual(shown(adjust(withTempo, quality.id, "reduce_effort", { effort: DEFER }), quality.id).change, { key: "fieldPace", before: "4:50–5:05 min/km", after: null });
});
test("2: eased with a new pace set by the easing itself: that pace applies", () => {
  const plan = adjust(withTempo, quality.id, "reduce_effort", { effort: DEFER, paceSecondsPerKm: SLOW }), s = shown(plan, quality.id);
  assert.deepEqual([s.pace, s.source, s.zone, s.type], [[380, 420], "adaptive", "easy", "easy"]);
  assert.deepEqual(s.change, { key: "fieldPace", before: "4:50–5:05 min/km", after: "6:20–7:00 min/km" });
  // It stays valid when a further easing keeps it, and ends when a tempo pace overwrites it.
  assert.deepEqual(shown(adjust(plan, quality.id, "hold_for_pain", { effort: STOP, distanceKm: 4 }), quality.id).pace, [380, 420]);
  assert.equal(shown(adjust(plan, quality.id, "refresh_pace", { paceSecondsPerKm: TEMPO }), quality.id).pace, null);
});
test("4: threshold session to recovery run or rest: no faster range remains", () => {
  const rest = shown(adjust(withTempo, quality.id, "rest_for_pain", { effort: REST, distanceKm: 0 }), quality.id);
  assert.deepEqual([rest.pace, rest.type, rest.work, rest.effort], [null, "rest", false, REST]);
  const run = unit("W06", "20"), threshold = { min: 280, max: 295, source: "performance_reference", zone: "threshold" };
  const stale = { ...run, scientific: { ...run.scientific, paceBand: threshold } };
  assert.equal(view.workoutGuide(stale, model).pace, null); assert.equal(view.workoutStructure(stale).hasPace, false);
});
test("5, 7: a shortened or unchanged faster session keeps its kind and its pace", () => {
  for (const plan of [withTempo, adjust(withTempo, quality.id, "account_for_sport", { distanceKm: 5 })]) {
    const s = shown(plan, quality.id);
    assert.deepEqual([s.pace, s.source, s.type, s.work, s.effort], [[290, 305], "adaptive", "controlled", true, null]);
  }
  const plain = shown(base, quality.id);
  assert.deepEqual([plain.pace, plain.source, plain.type], [[295, 310], "model", "controlled"]);
});
test("6, 8: shortened long run and unchanged easy run keep their own range", () => {
  for (const effort of [long.effort, STOP]) assert.deepEqual((({ pace, source, type }) => [pace, source, type])(shown(adjust(base, long.id, "hold_for_pain", { effort, distanceKm: 10 }), long.id)), [[365, 410], "model", "long"]);
  assert.deepEqual((({ pace, source, type, effort }) => [pace, source, type, effort])(shown(base, easy.id)), [[360, 400], "model", "easy", null]);
  assert.equal(shown(adjust(base, long.id, "hold_for_pain", { effort: STOP }), long.id, none).effort, STOP);
});
test("9: adjusted several times: the last effort decides, in any order of a refreshed tempo pace", () => {
  let plan = adjust(withTempo, quality.id, "reduce_effort", { effort: DEFER, distanceKm: 6 });
  plan = adjust(plan, quality.id, "hold_for_pain", { effort: STOP, distanceKm: 5 });
  const twice = shown(plan, quality.id);
  expectEased(twice); assert.equal(twice.change, null, "a pace that no longer applied before the change is not listed as current either");
  expectEased(shown(adjust(plan, quality.id, "refresh_pace", { paceSecondsPerKm: { min: 285, max: 300 } }), quality.id));
});
test("10, 12: earlier plans without adjustment records, unknown and impossible pace values", () => {
  const old = structuredClone(base); Object.assign(all(old).find((w) => w.id === quality.id), { effort: DEFER, paceSecondsPerKm: TEMPO });
  expectEased(shown(old, quality.id));
  for (const change of ["no json", "null", "[]", '{"before":1}']) { old.adjustments = [{ id: `peki-adapt:6.10.9:reduce_effort:${quality.id}:x`, createdAt: NOW, reason: "x", change }]; expectEased(shown(old, quality.id)); }
  // The first engine version named its tempo effort differently.
  const first = structuredClone(base); Object.assign(all(first).find((w) => w.id === quality.id), { effort: "Comfortably hard, RPE 6–7; finish with control", paceSecondsPerKm: TEMPO });
  assert.deepEqual((({ pace, type }) => [pace, type])(shown(first, quality.id)), [[290, 305], "controlled"]);
  for (const bad of [null, {}, { min: 0, max: 0 }, { min: 300 }, { min: 320, max: 300 }, { min: "290", max: "305" }, { min: NaN, max: 300 }, { min: 60, max: 5000 }]) {
    const plan = structuredClone(base); all(plan).find((w) => w.id === quality.id).paceSecondsPerKm = bad;
    assert.equal(shown(plan, quality.id, none).pace, null); assert.deepEqual(shown(plan, quality.id).pace, [295, 310], "the known range stays");
  }
});
test("11: scientific preview: the replaced session shows only its own sections and range", () => {
  const before = unit("W28", "w12_2x720sT.180_c10"), after = unit("W05", "40", { id: before.id });
  const band = (min, max, zone) => ({ min, max, source: "development", zone });
  const old = { ...before, scientific: { ...before.scientific, paceBand: band(285, 295, "threshold") } }, now = { ...after, scientific: { ...after.scientific, paceBand: band(370, 400, "easy") } };
  assert.deepEqual(view.workoutGuide(old, model).pace, { minSecondsPerKm: 285, maxSecondsPerKm: 295 });
  assert.deepEqual(view.workoutGuide(now, model), { rpe: view.workoutGuide(now, model).rpe, zone: "easy", pace: { minSecondsPerKm: 370, maxSecondsPerKm: 400 }, paceSource: "session" });
  const s = view.workoutStructure(now, { paces: PACES, estimates: PACES });
  assert.deepEqual([s.type, s.blocks.some((b) => b.role === "work")], ["easy", false]);
  // Without an own range there is none: the model of the earlier engine is no target of a scientific session.
  assert.equal(view.workoutGuide(before, model).pace, null); assert.equal(view.workoutStructure(before).hasPace, false);
});
test("the real adjustment keeps the stored plan as it is; only the view leaves the old pace out", () => {
  const state = { schemaVersion: 1, history: [], plan: structuredClone(withTempo) };
  state.plan.profile.automaticAdaptationEnabled = true;
  const done = all(state.plan).find((w) => w.date < "2027-03-10"); Object.assign(done, { status: "completed", feedback: { rpe: 5, recovery: "normal", pain: "mild", savedAt: "2027-03-09T18:00:00.000Z" } });
  for (const w of all(state.plan)) if (w !== done && w.date < quality.date) w.status = "missed";
  const analysis = analyzePekiTraining([], state.plan, NOW), proposal = previewPekiAdaptations([], analysis, recommendPekiPaces(state.plan.profile, [], state.plan, NOW), state.plan, NOW).proposals[0];
  assert.deepEqual([proposal.action, proposal.targetWorkoutId, proposal.after.paceSecondsPerKm], ["hold_for_pain", quality.id, TEMPO], "cause: the engine carries the tempo pace along");
  const w = all(state.plan).find((x) => x.id === quality.id);
  assert.deepEqual(view.snapshotPaces(proposal.before, proposal.after, w, state.plan), { before: TEMPO, after: null }, "the suggestion shows no tempo pace either");
  const applied = preparePekiAppliedState(state, proposal, NOW), stored = JSON.stringify(applied);
  expectEased(shown(applied.plan, quality.id));
  assert.equal(JSON.stringify(applied), stored, "showing changes nothing");
});
