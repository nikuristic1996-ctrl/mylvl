// Running Only (cp-ro-1, E-RO1–E-RO4, E-K1): the 20 acceptance criteria of CP_SCIENTIFIC_RUNNING_ONLY_SCOPE.md §9.2,
// each named by its id. Synthetic data only. Engine: scientific 2.0.0 (unchanged version, scope marker "cp-ro-1"),
// legacy 1.3.0, legacy adaptation rules 6.11.0. The byte comparison against the unmodified base lives in
// tests/pekiRunningCoreMatrix.test.mjs (classification: docs/scientific-training/CP_SCIENTIFIC_RUNNING_ONLY_GOLDEN.md).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { generateScientificPlan } from "../shared/domain/peki/scientific/planner.ts";
import { adaptScientificPlan, previewRevisionUndo } from "../shared/domain/peki/scientific/adapt.ts";
import { SCIENTIFIC_ENGINE_VERSION, SCIENTIFIC_SCOPE_MARKER, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { handleScientificAction, sanitizeProfile } from "../shared/domain/peki/scientific/server.ts";
import { validateScientificDocument } from "../shared/domain/peki/scientific/planDocument.ts";
import { workoutsOf } from "../shared/domain/peki/scientific/revision.ts";
import { externalEventsOn } from "../shared/domain/peki/scientific/calendar.ts";
import { generatePekiPlan, PEKI_ENGINE_VERSION } from "../shared/domain/peki/pekiEngine.ts";
import { PEKI_ADAPTATION_RULE_VERSION, previewPekiAdaptations } from "../shared/domain/peki/pekiAdaptation.ts";
import { analyzePekiTraining } from "../shared/domain/peki/pekiAnalysis.ts";
import { recommendPekiPaces } from "../shared/domain/peki/pekiPace.ts";
import { decodePekiState } from "../shared/domain/peki/pekiState.ts";
import { pekiAddDays } from "../shared/domain/peki/pekiRunEligibility.ts";
import { ACTIVITY_TYPES, calculateActivityXp, XP_RULES_VERSION } from "../shared/domain/exp/gameEngine.ts";
import { createScientificDb } from "./support/scientificDbFake.mjs";
import { EVENT_WEEKS, GOALS, NOW, TODAY, day, freshCheckIn, observedBase, profile } from "./support/scientificFixtures.mjs";

const PLAN_ID = "11111111-2222-4333-8444-555555555555";
const SPORT = { footballDays: [2, 4], footballMatchDays: [0], otherSportDays: [3], otherSportLabel: "Synthetic cycling" };
const SPORT_KEYS = ["footballDays", "footballMatchDays", "otherSportDays", "otherSportLabel"];
const withoutSportFields = (value) => JSON.parse(JSON.stringify(value, (k, v) => (SPORT_KEYS.includes(k) ? undefined : v)));
// The fixture's run ids come from a global counter, so the activity list is built once and shared.
const ACTS = observedBase({ perWeek: 4, minutes: 50, longMinutes: 100 });
const sci = (p, activities = ACTS) =>
  generateScientificPlan({ profile: p, activities, now: NOW, context: TEST_ONLY_CONTEXT, planId: PLAN_ID, createdAt: NOW });
const legacyInput = (goal, extra = {}) => ({ eventName: "RO " + goal, eventDate: day(7 * EVENT_WEEKS[goal]), distanceKm: GOALS[goal], currentWeeklyKm: 30, recentLongestKm: 14,
  experience: "experienced", recentConsistencyWeeks: 10, trainingDays: [1, 3, 5, 6], performanceResults: [], today: TODAY, ...extra });
const isDemanding = (w) => ["demanding", "high"].includes(w.scientific?.load);
const src = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

// ---------------------------------------------------------------------------------------------------------------- Engine
test("RO-E1: both engines plan identically with and without football/match/other-sport fields, for all four distances", () => {
  for (const goal of Object.keys(GOALS)) for (const readiness of [freshCheckIn("fresh"), freshCheckIn("very_tired"), undefined]) {
    const plain = sci(profile({ goal, experience: "experienced", readiness }));
    const sport = sci(profile({ goal, experience: "experienced", readiness, ...SPORT }));
    assert.equal(plain.status, "planCandidate", goal);
    assert.deepEqual(withoutSportFields(sport), withoutSportFields(plain), `${goal}: scientific plan`);
    assert.ok(!(sport.plan.scientific.reasonCodes ?? []).includes("CONGESTED_CALENDAR"), `${goal}: no congested calendar`);
    assert.ok(!(sport.plan.scientific.reasonCodes ?? []).includes("MATCH_RECOVERY_UNCONFIRMED"), goal);
  }
  for (const goal of Object.keys(GOALS)) {
    const plain = generatePekiPlan(legacyInput(goal));
    const sport = generatePekiPlan(legacyInput(goal, SPORT));
    plain.createdAt = sport.createdAt = NOW; plain.planId = sport.planId = PLAN_ID;
    assert.deepEqual(sport, plain, `${goal}: legacy plan (stored profile with empty lists)`);
    assert.deepEqual([sport.profile.footballDays, sport.profile.otherSportDays, sport.profile.otherSportLabel], [[], [], undefined], goal);
    assert.equal(sport.engineVersion, "1.3.0");
    assert.ok(!sport.warnings.some((w) => /football|sport/i.test(w)), `${goal}: no multisport warning`);
  }
});

test("RO-E2: adaptation with historical sport days or calendar events yields the same proposals", () => {
  for (const goal of Object.keys(GOALS)) {
    const plain = sci(profile({ goal, experience: "experienced", readiness: freshCheckIn() })).plan;
    const historical = sci(profile({ goal, experience: "experienced", readiness: freshCheckIn(), ...SPORT })).plan;
    const input = (plan, extra = {}) => ({ state: { schemaVersion: 1, plan, history: [] }, activities: ACTS, now: NOW,
      context: TEST_ONLY_CONTEXT, requestId: "req-ro-e2-" + goal, readiness: { reportedAt: "2026-06-10T07:30:00.000Z", recovery: "tired", complaints: "mild" }, ...extra });
    const base = adaptScientificPlan(input(plain));
    // An older client may still send events; they are not part of AdaptInput any more and change nothing.
    const withEvents = adaptScientificPlan(input(plain, { events: [{ date: day(1), label: "football_match", load: "high" }, { date: day(3), label: "other_sport", load: "high" }] }));
    assert.deepEqual(withEvents, base, `${goal}: events ignored`);
    const hist = adaptScientificPlan(input(historical));
    assert.deepEqual(hist.proposals, base.proposals, `${goal}: historical sport days ignored`);
    assert.equal(hist.status, base.status, goal);
  }
});

test("RO-E3: non-running activities are never runs, evidence or load signals (scientific and legacy)", () => {
  const runs = ACTS;
  const other = ["football", "soccer", "futsal", "cycling", "strength", "swimming"].map((type, i) =>
    ({ id: "ro-e3-" + type, type, date: `${day(-(i + 2))}T09:00:00.000Z`, duration: 90, distance: 30, source: "manual", validationStatus: "user_confirmed" }));
  for (const goal of Object.keys(GOALS)) {
    const p = profile({ goal, experience: "experienced", readiness: freshCheckIn() });
    assert.deepEqual(sci(p, [...runs, ...other]), sci(p, runs), `${goal}: scientific plan ignores non-running activities`);
  }
  const plan = generatePekiPlan(legacyInput("hm"));
  const asOf = NOW;
  const a1 = analyzePekiTraining([...runs, ...other], plan, asOf), a0 = analyzePekiTraining(runs, plan, asOf);
  assert.deepEqual(a1, a0, "legacy analysis");
  assert.deepEqual(recommendPekiPaces(plan.profile, [...runs, ...other], plan, asOf), recommendPekiPaces(plan.profile, runs, plan, asOf), "legacy paces");
  assert.ok(!("additionalSportSessionCount" in a1), "no other-sport count");
});

// Legacy adaptation fixture: a recorded football/soccer/futsal session on Friday, the day before the Saturday long run.
const LEGACY_ASOF = "2026-12-11T12:00:00Z";
function legacyAdapt({ sportType, pain = false, veryTired = false, sportProfile = false } = {}) {
  const plan = generatePekiPlan({ ...legacyInput("hm"), eventDate: "2027-04-25", today: "2026-11-23" });
  plan.planId = PLAN_ID; plan.createdAt = "2026-11-23T08:00:00.000Z";
  // Historical multisport profile fields (as stored by engine 1.1.0); not planning-relevant under Running Only.
  if (sportProfile) Object.assign(plan.profile, { footballDays: [2, 4], footballMatchDays: [0], otherSportDays: [3], otherSportLabel: "Synthetic cycling" });
  if (veryTired) {
    // Three latest completed feedback entries: RPE 5 (below the RPE-8 threshold) and recovery "very_tired", no pain.
    const past = plan.weeks.flatMap((w) => w.workouts).filter((w) => w.date < "2026-12-11" && w.kind !== "race").slice(-3);
    assert.equal(past.length, 3);
    past.forEach((w, i) => { w.status = "completed"; w.feedback = { rpe: 5, recovery: "very_tired", pain: "none", savedAt: `2026-12-${String(8 + i).padStart(2, "0")}T18:00:00Z` }; });
  }
  if (pain) {
    const past = plan.weeks.flatMap((w) => w.workouts).filter((w) => w.date < "2026-12-11" && w.kind !== "race").at(-1);
    past.status = "completed"; past.feedback = { rpe: 5, recovery: "normal", pain: "affects_workout", savedAt: "2026-12-10T18:00:00Z" };
  }
  const runs = Array.from({ length: 8 }, (_, i) => ({ id: `ro-run-${i}`, type: "running", date: new Date(Date.parse(LEGACY_ASOF) - (2 + i * 3) * 86_400_000).toISOString(),
    duration: 50, distance: 9, source: "screenshot", validationStatus: "user_confirmed" }));
  const activities = [...runs, ...(sportType ? [{ id: "ro-sport", type: sportType, date: "2026-12-11T09:00:00Z", duration: 90, source: "manual", validationStatus: "user_confirmed" }] : [])];
  return previewPekiAdaptations(activities, analyzePekiTraining(activities, plan, LEGACY_ASOF), recommendPekiPaces(plan.profile, activities, plan, LEGACY_ASOF), plan, LEGACY_ASOF);
}
const shape = (r) => ({ status: r.status, reasonKey: r.reasonKey, proposals: r.proposals.map((p) => ({ action: p.action, before: p.before, after: p.after })) });

test("RO-E4: legacy football ≤ 48 h creates no account_for_sport and no recovery signal; pain, RPE and very_tired still act", () => {
  assert.equal(PEKI_ADAPTATION_RULE_VERSION, "6.11.0");
  const without = legacyAdapt();
  for (const sportType of ["football", "soccer", "futsal", "Fussball"]) {
    const r = legacyAdapt({ sportType });
    assert.ok(!r.proposals.some((p) => p.action === "account_for_sport"), sportType);
    assert.deepEqual(shape(r), shape(without), `${sportType}: same result as without the activity`);
  }
  // Pain still has priority, with or without a football session.
  for (const sportType of [undefined, "football"]) assert.equal(legacyAdapt({ sportType, pain: true }).proposals[0]?.action, "rest_for_pain", String(sportType));
  // The general recovery signals (pain, repeated high RPE, very tired) remain in the rule set.
  const rules = src("shared/domain/peki/pekiAdaptation.ts");
  assert.match(rules, /const recoverySignal = Boolean\(newestPain \|\| highEffortRepeated\)/);
  assert.match(rules, /very_tired/);
  assert.doesNotMatch(rules, /lastFootball|footballCloseToHard/);
});

// Codex P2: dynamic regression for the very_tired recovery reaction (the case reproduced in the review): three
// relevant feedback entries with very_tired at RPE 5 → reduce_effort on the next quality/long workout. RPE 5 is below
// the RPE-8 threshold, so only the very_tired branch of highEffortRepeated can trigger the proposal.
test("RO-E4b: three very_tired feedback entries at RPE 5 yield reduce_effort, independent of football or multisport inputs", () => {
  const baseline = legacyAdapt();
  assert.ok(!baseline.proposals.some((p) => p.action === "reduce_effort"), "control: without very_tired feedback there is no reduce_effort");
  const tired = legacyAdapt({ veryTired: true });
  assert.equal(tired.proposals[0]?.action, "reduce_effort", "very_tired at RPE 5 → reduce_effort");
  const r = tired.proposals[0];
  assert.equal(r.reasonKey, "Repeated high effort or very tired recovery was reported.");
  assert.ok(r.after.distanceKm < r.before.distanceKm, "the proposed session is shorter");
  assert.ok(!tired.proposals.some((p) => p.action === "account_for_sport"));
  // Same proposal with a recent football/soccer/futsal session and/or historical multisport profile fields.
  for (const sportType of [undefined, "football", "soccer", "futsal"]) for (const sportProfile of [false, true]) {
    if (!sportType && !sportProfile) continue;
    const v = legacyAdapt({ veryTired: true, sportType, sportProfile });
    assert.deepEqual(shape(v), shape(tired), `${sportType ?? "no activity"} / profile fields ${sportProfile}`);
  }
});

test("RO-E5: fatigue and complaint states are unchanged by sport fields (normal / reduced / hold / stop)", () => {
  const cases = [[freshCheckIn("fresh"), "normal"], [freshCheckIn("very_tired"), "reduced"], [freshCheckIn("fresh", { complaints: "affects_running" }), "hold"],
    [freshCheckIn("fresh", { medicalStop: true }), "stopMedical"], [freshCheckIn("fresh", { warningSigns: true }), "stopEmergency"], [undefined, "unknown"]];
  for (const goal of Object.keys(GOALS)) for (const [readiness, expected] of cases) {
    const a = sci(profile({ goal, experience: "experienced", readiness }));
    const b = sci(profile({ goal, experience: "experienced", readiness, ...SPORT }));
    assert.deepEqual(withoutSportFields(b), withoutSportFields(a), `${goal}/${expected}`);
    assert.equal(a.plan?.scientific?.safety ?? a.safety, expected, `${goal}: ${JSON.stringify(readiness)}`);
    if (["hold", "stopMedical", "stopEmergency"].includes(expected)) assert.equal(a.status, "blocked", `${goal}: ${expected} gives no plan candidate`);
  }
});

test("RO-E6: race day ±1 stays free of demanding runs and demanding runs are never on adjacent days", () => {
  for (const goal of Object.keys(GOALS)) {
    const p = profile({ goal, experience: "experienced", readiness: freshCheckIn(), trainingDays: [0, 1, 2, 3, 4, 5, 6], ...SPORT });
    const ws = workoutsOf(sci(p).plan).filter((w) => w.kind !== "race");
    const hard = ws.filter(isDemanding).map((w) => w.date);
    assert.ok(hard.length > 0, goal);
    for (const d of hard) {
      assert.ok(![-1, 0, 1].some((o) => pekiAddDays(d, o) === p.eventDate), `${goal}: ${d} next to the race`);
      assert.ok(!hard.includes(pekiAddDays(d, 1)), `${goal}: ${d} followed by another demanding run`);
    }
    assert.deepEqual(externalEventsOn(p, p.eventDate), [{ date: p.eventDate, label: "race", load: "high" }]);
    assert.deepEqual(externalEventsOn(p, day(1)), [], "sport days are no external events");
  }
});

test("RO-E6: a demanding run next to the race is reduced by the adaptation, without the retired match reason code", () => {
  const plan = sci(profile({ goal: "10k", experience: "experienced", readiness: freshCheckIn() })).plan;
  const forged = structuredClone(plan);
  const hard = workoutsOf(forged).find((w) => isDemanding(w) && w.date > TODAY);
  forged.profile.eventDate = pekiAddDays(hard.date, 1); // the race moves next to a demanding run (test setup only)
  const r = adaptScientificPlan({ state: { schemaVersion: 1, plan: forged, history: [] }, activities: ACTS, now: NOW,
    context: TEST_ONLY_CONTEXT, requestId: "req-ro-e6-race", readiness: freshCheckIn() });
  const reduce = r.proposals.find((p) => p.workoutId === hard.id);
  assert.equal(reduce?.reason, "SAME_OR_ADJACENT_HARD_DAY");
  assert.match(reduce.after, /^W06 /, "replaced by an easy run");
  // The replacement's reason codes (step 2 of the plan check, extracted into reductionPlan by B-2 G-5) no longer
  // include the retired match code.
  const step2 = src("shared/domain/peki/scientific/protection.ts").match(/\/\/ 2\) Calendar conflict[\s\S]*?\/\/ 3\)/)[0];
  assert.match(step2, /easyReplacement\(w, \["SAME_OR_ADJACENT_HARD_DAY"\]\)/);
  assert.doesNotMatch(step2.replace(/\/\/.*$/gm, ""), /MATCH_RECOVERY_UNCONFIRMED/);
});

// Scope of this evidence (Codex P2): RO-E7 checks the planned weekly minutes of the generated BASE plan only –
// deload weeks drop below the previous week, taper and race weeks stay below the build peak, with historical sport
// fields present. It shows that Running Only leaves the existing deload and taper rules of the base plan unchanged.
// It does NOT cover adaptive load increases (revision/AD rules) in deload, taper or race phases: that protection is
// the subject of B-2 and remains open. The taper calendar itself (F6) is out of scope and unchanged as well.
test("RO-E7: base plan – Running Only leaves the deload and taper rules unchanged (adaptive protection: B-2, open)", () => {
  for (const goal of Object.keys(GOALS)) {
    const plan = sci(profile({ goal, experience: "experienced", readiness: freshCheckIn(), ...SPORT })).plan;
    const minutes = (w) => w.scientific.plannedMinutes;
    const buildPeak = Math.max(...plan.weeks.filter((w) => !["taper", "race"].includes(w.phase)).map(minutes));
    for (let i = 1; i < plan.weeks.length; i += 1) {
      const [prev, week] = [plan.weeks[i - 1], plan.weeks[i]];
      if (week.scientific.deload) assert.ok(minutes(week) < minutes(prev), `${goal} deload week ${week.number}`);
      if (["taper", "race"].includes(week.phase)) assert.ok(minutes(week) < buildPeak, `${goal} ${week.phase} week ${week.number}`);
    }
    assert.ok(plan.weeks.some((w) => w.scientific.deload || ["taper", "race"].includes(w.phase)), `${goal}: deload, taper or race week present`);
  }
});

test("RO-E8: AD-07 unchanged – a check-in older than the newest activity (also a non-running one) is not sufficient", () => {
  const p = profile({ goal: "hm", experience: "experienced", readiness: freshCheckIn("fresh") });
  const late = { id: "ro-e8", type: "football", date: "2026-06-10T07:45:00.000Z", duration: 90, source: "manual", validationStatus: "user_confirmed" };
  assert.equal(sci(p, [...observedBase({ perWeek: 4, minutes: 50, longMinutes: 100 }), late]).plan.scientific.safety, "unknown");
  assert.equal(sci(p).plan.scientific.safety, "normal");
});

// ---------------------------------------------------------------------------------------------------------------- Server
const USER = "00000000-0000-4000-8000-0000000000c3";
const V = SCIENTIFIC_ENGINE_VERSION;
let n = 0;
const rid = () => "req-ro-" + String(++n).padStart(6, "0");
function env(state = null) {
  const db = createScientificDb({ userId: USER, now: () => NOW, state, activities: observedBase({ perWeek: 4, minutes: 50, longMinutes: 100 }) });
  db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true);
  let k = 0;
  const call = (body) => handleScientificAction(body, db.deps({ newPlanId: () => `aaaaaaaa-bbbb-4ccc-8ddd-${String(++k).padStart(12, "0")}` }));
  return { db, call };
}
const goalProfile = (extra = {}) => ({ ...profile({ goal: "hm", experience: "experienced" }), footballMatchDays: undefined, readiness: undefined, ...extra });

test("RO-S1: create with multisport fields (old client payload) → 200; the stored profile carries empty lists", async () => {
  const e = env();
  const requestId = rid();
  const p = await e.call({ action: "preview", kind: "create", requestId, clientEngine: V, profile: goalProfile({ footballDays: [2, 4], footballMatchDays: [0], otherSportDays: [3], otherSportLabel: "Synthetic" }) });
  assert.equal(p.status, 200, JSON.stringify(p.body));
  const c = await e.call({ action: "confirm", requestId, clientEngine: V });
  assert.equal(c.status, 200);
  const stored = e.db.state.plan.profile;
  assert.deepEqual([stored.footballDays, stored.footballMatchDays, stored.otherSportDays, stored.otherSportLabel], [[], [], [], undefined]);
  // Same plan as a client that never sent the fields (current client: footballDays: [] only).
  const e2 = env();
  const r2 = rid();
  await e2.call({ action: "preview", kind: "create", requestId: r2, clientEngine: V, profile: goalProfile({ footballDays: [] }) });
  await e2.call({ action: "confirm", requestId: r2, clientEngine: V });
  assert.deepEqual(withoutSportFields(e2.db.state.plan), withoutSportFields(e.db.state.plan));
  assert.equal(sanitizeProfile(goalProfile({ footballDays: [1, 2, 3, 4, 5] }), TODAY).footballDays.length, 0, "even an invalid historical list is stored empty, never refused");
  const status = await e.call({ action: "status" });
  assert.equal(status.body.scope, SCIENTIFIC_SCOPE_MARKER);
  assert.equal(SCIENTIFIC_SCOPE_MARKER, "cp-ro-1");
  assert.equal(V, "2.0.0");
});

// A 2.x plan saved before Running Only: created with football days (historical profile), demanding runs moved away
// from the sport days by the former calendar rule. It stays as stored.
function historicalScientificState() {
  const plan = sci(profile({ goal: "hm", experience: "experienced", readiness: freshCheckIn(), footballDays: [2, 4], footballMatchDays: [0], otherSportDays: [3] })).plan;
  return { schemaVersion: 1, plan, history: [] };
}

test("RO-S2: revision and undo of a 2.x plan with historical fields work without errors and without sport-day reductions", async () => {
  const old = historicalScientificState();
  const e = env(structuredClone(old));
  const requestId = rid();
  const p = await e.call({ action: "preview", kind: "revision", requestId, clientEngine: V, readiness: { recovery: "very_tired" } });
  assert.equal(p.status, 200, JSON.stringify(p.body).slice(0, 300));
  assert.equal(p.body.status, "preview");
  const c = await e.call({ action: "confirm", requestId, clientEngine: V });
  assert.equal(c.status, 200);
  const revised = e.db.state;
  assert.deepEqual(revised.plan.profile.footballDays, [2, 4], "the historical profile is not rewritten by a revision");
  const entry = revised.plan.adjustments.at(-1);
  const change = JSON.parse(entry.change);
  assert.equal(change.scope, "cp-ro-1", "revision audit marker");
  assert.equal(change.engine, "2.0.0");
  for (const w of workoutsOf(revised.plan)) assert.ok(!(w.scientific?.reasonCodes ?? []).includes("MATCH_RECOVERY_UNCONFIRMED") || workoutsOf(old.plan).some((o) => o.id === w.id && o.scientific?.reasonCodes?.includes("MATCH_RECOVERY_UNCONFIRMED")), w.id);
  // Undo follows the current rules (no automatic undo); with a current check-in it passes and is marked as well.
  revised.plan.profile.readiness = { reportedAt: NOW, recovery: "fresh", complaints: "none" }; // test setup only
  const u = previewRevisionUndo({ state: revised, adjustmentId: entry.id, activities: e.db.activities, now: NOW, context: TEST_ONLY_CONTEXT, requestId: "req-ro-s2-undo" });
  assert.equal(u.ok, true, JSON.stringify(u).slice(0, 300));
  const undoEntry = u.next.plan.adjustments.at(-1);
  assert.deepEqual(Object.keys(JSON.parse(undoEntry.change)).slice(0, 2), ["undo", "scope"]);
  assert.equal(JSON.parse(undoEntry.change).scope, "cp-ro-1");
  assert.equal(validateScientificDocument(u.next, TODAY), null);
});

test("RO-S3: a request with events is still rejected (400)", async () => {
  const e = env();
  const r = await e.call({ action: "preview", kind: "create", requestId: rid(), clientEngine: V, profile: goalProfile(), events: [{ date: day(1), label: "football_match", load: "high" }] });
  assert.equal(r.status, 400);
  assert.equal(e.db.previews.size, 0);
});

test("RO-S4: a new non-running activity makes an open preview stale (stale_basis), it is not ignored", async () => {
  const e = env(historicalScientificState());
  const requestId = rid();
  const p = await e.call({ action: "preview", kind: "revision", requestId, clientEngine: V, readiness: { recovery: "very_tired" } });
  assert.equal(p.body.status, "preview");
  e.db.activities.push({ id: "ro-s4-football", type: "football", date: day(0) + "T05:00:00.000Z", duration: 90, source: "garmin", validationStatus: "user_confirmed" });
  assert.equal((await e.call({ action: "confirm", requestId, clientEngine: V })).body.error, "stale_basis");
});

// -------------------------------------------------------------------------------------------------------------------- UI
const en = src("src/i18n/catalog.en.ts"), de = src("src/i18n/catalog.de-CH.ts");
const keyOf = (catalog, key) => { const m = catalog.match(new RegExp(`^\\s*${JSON.stringify(key).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:\\s*(".*"),?$`, "m")); return m ? JSON.parse(m[1]) : null; };
const UI_FILES = ["src/features/peki/PekiPage.tsx", "src/features/peki/PekiPlanExplanation.tsx", "src/features/peki/PekiPlanUpgradeCard.tsx", "src/features/peki/PekiTrainingPaces.tsx",
  "src/features/peki/PekiMethodology.tsx", "src/features/peki/scientificProtocol.ts", "src/features/peki/pekiDisplay.ts", "src/i18n/pekiCopy.ts", "src/features/knowledge/knowledgeContent.ts"];

test("RO-U1: no football/multisport questions or settings, no disabled field and no «Coming soon» (DE/EN)", () => {
  for (const removed of ["src/features/peki/PekiExtraLoads.tsx", "src/features/peki/extraLoads.ts", "shared/domain/peki/scientific/additionalLoad.ts"]) assert.equal(existsSync(new URL("../" + removed, import.meta.url)), false, removed);
  const page = src("src/features/peki/PekiPage.tsx");
  assert.doesNotMatch(page, /footballDays|footballMatchDays|otherSportDays|otherSportLabel|extraAck|extraOpen|PekiExtraLoads/);
  for (const file of UI_FILES) assert.doesNotMatch(src(file), /coming soon|demnächst|bald verfügbar/i, file);
  for (const key of ["Do you play football?", "Football days", "Match days", "Other sport days", "Other sport"]) { assert.equal(keyOf(en, key), null, key); assert.equal(keyOf(de, key), null, key); }
  const copy = src("src/i18n/pekiCopy.ts");
  assert.match(copy, /Choose the days you can usually run\./);
  assert.match(copy, /Wähle die Tage, an denen du üblicherweise laufen kannst\./);
});

test("RO-U2: no active multisport hint in plan, explanation, upgrade, undo, pace or methodology; the neutral note exists once", () => {
  for (const file of ["src/features/peki/PekiPlanExplanation.tsx", "src/features/peki/PekiPlanUpgradeCard.tsx", "src/features/peki/PekiTrainingPaces.tsx", "src/features/peki/PekiPage.tsx"])
    assert.doesNotMatch(src(file).replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, ""), /football|Fussball|other sport|andere Sportart/i, file);
  assert.equal(keyOf(en, "Running only scope note"), "Coach Peki plans your running training. Other physical demands are only taken into account through your check-in responses about fatigue, discomfort and recovery.");
  assert.equal(keyOf(de, "Running only scope note"), "Coach Peki plant dein Lauftraining. Andere körperliche Belastungen werden nur über deine Angaben zu Müdigkeit, Beschwerden und Erholung im Check-in berücksichtigt.");
  const page = src("src/features/peki/PekiPage.tsx");
  assert.equal((page.match(/<PekiRunningOnlyNote \/>/g) ?? []).length, 2, "once in the preview, once in the saved plan (never both on one view)");
  const methodology = src("src/features/peki/PekiMethodology.tsx");
  assert.match(methodology, /ACTIVE_CLAIMS/);
  assert.equal(keyOf(en, "Reason adjacent hard day"), "Not next to another demanding day.");
});

test("RO-U3: save/upgrade with a historical profile needs no question; no hidden required field, no broken validation", () => {
  const protocol = src("src/features/peki/scientificProtocol.ts");
  assert.doesNotMatch(protocol.match(/const PROFILE_KEYS[^;]+;/)[0], /football|otherSport/);
  assert.match(protocol, /out\.footballDays = \[\];/);
  const upgrade = src("src/features/peki/PekiPlanUpgradeCard.tsx");
  assert.doesNotMatch(upgrade, /extraAck|extraLoad|ExtraLoads|football/i);
  // The legacy engine accepts a historical profile with sport days on every run day (formerly refused).
  assert.doesNotThrow(() => generatePekiPlan(legacyInput("m", { footballDays: [1, 3, 5, 6], otherSportDays: [0, 2, 4], otherSportLabel: "x".repeat(200) })));
  assert.throws(() => generatePekiPlan(legacyInput("m", { trainingDays: [5] })), /two and six/, "general validation remains");
});

test("RO-U4: DE/EN catalogs are consistent; historical display keys remain translatable", () => {
  const keys = (c) => [...c.matchAll(/^\s*("(?:[^"\\]|\\.)*"):/gm)].map((m) => JSON.parse(m[1]));
  assert.deepEqual(new Set(keys(de)), new Set(keys(en)));
  for (const key of ["Account for recent football", "Reason match recovery", "Football and running"]) {
    assert.ok(keyOf(en, key), `EN ${key}`); assert.ok(keyOf(de, key), `DE ${key}`);
  }
});

// --------------------------------------------------------------------------------------------------------- Compatibility
test("RO-C1: historical profiles and plans stay readable and pass document validation", () => {
  const hist = historicalScientificState();
  assert.equal(validateScientificDocument(hist, TODAY), null, "2.x plan with historical lists");
  const legacyOld = generatePekiPlan(legacyInput("hm"));
  legacyOld.engineVersion = "1.1.0"; legacyOld.profile.footballDays = [2, 4]; legacyOld.profile.otherSportDays = [3]; legacyOld.profile.otherSportLabel = "Synthetic";
  const decoded = decodePekiState({ schemaVersion: 1, plan: legacyOld, history: [] });
  assert.ok(decoded, "a 1.1.0 plan with sport fields decodes");
  assert.deepEqual(decoded.plan.profile.footballDays, [2, 4]);
});

test("RO-C2: loading changes nothing – no automatic recalculation, deletion or version restamp", () => {
  const hist = historicalScientificState();
  const copy = structuredClone(hist);
  decodePekiState(copy);
  validateScientificDocument(copy, TODAY);
  assert.deepEqual(copy, hist);
  const legacyOld = generatePekiPlan(legacyInput("hm"));
  legacyOld.engineVersion = "1.1.0"; legacyOld.profile.footballDays = [2];
  const state = { schemaVersion: 1, plan: legacyOld, history: [] };
  assert.deepEqual(decodePekiState(structuredClone(state)), state, "1.1.0 stays 1.1.0 with its historical fields");
  assert.match(src("src/features/peki/usePekiCoachState.ts"), /isRevisionViaSavePath/);
  assert.equal(PEKI_ENGINE_VERSION, "1.3.0");
});

test("RO-C3: historical revisions with MATCH_RECOVERY_UNCONFIRMED and legacy account_for_sport remain displayable", () => {
  const config = src("shared/domain/peki/scientific/config.ts");
  assert.match(config, /"MATCH_RECOVERY_UNCONFIRMED"/, "reason code stays in the catalogue");
  assert.match(src("src/features/peki/scientificDisplay.ts"), /MATCH_RECOVERY_UNCONFIRMED: "Reason match recovery"/);
  assert.match(src("src/features/peki/planChanges.ts"), /account_for_sport: "Account for recent football"/);
  assert.match(src("shared/domain/peki/pekiAdaptation.ts"), /"account_for_sport"/, "action type stays for historical entries");
  // A historical 2.x document whose workout carries the retired reason code still validates.
  const hist = historicalScientificState();
  const w = workoutsOf(hist.plan).find((x) => isDemanding(x) && x.date > TODAY);
  w.scientific.reasonCodes = [...w.scientific.reasonCodes, "MATCH_RECOVERY_UNCONFIRMED"];
  assert.equal(validateScientificDocument(hist, TODAY), null);
});

test("RO-C4: activities, EXP, Garmin and import stay independent of Coach Peki's Running Only scope", () => {
  // Other sports remain valid activities that earn EXP exactly as before (rules version unchanged).
  assert.equal(XP_RULES_VERSION, "1.0.0");
  for (const type of ["cycling", "swimming", "strength", "yoga"]) assert.ok(ACTIVITY_TYPES.includes(type), type);
  const cycling = calculateActivityXp({ type: "cycling", source: "garmin", metrics: { distanceKm: 20 }, recordedSession: true });
  assert.equal(cycling.xp, 400);
  // No EXP, activity, Garmin or import module depends on Coach Peki code (Running Only cannot reach them).
  for (const file of ["shared/domain/exp/gameEngine.ts", "shared/domain/exp/awardService.ts", "shared/domain/activity/activity.ts", "shared/domain/activity/activityRow.ts"])
    assert.doesNotMatch(src(file), /domain\/peki|scientific\//, file);
  // The suites that cover them run in the same npm test (garmin*, activity*, importReview*, screenshotOcr*).
  for (const suite of ["tests/garminActivityAwards.test.mjs", "tests/activityNormalization.test.mjs", "tests/importReview.test.mjs", "tests/screenshotOcrActivityType.test.mjs"])
    assert.ok(existsSync(new URL("../" + suite, import.meta.url)), suite);
});
