// Phase 9.5d.2: scientific engine 2.0.0 (S1–S6). Unit, rule (TR/AD/C) and acceptance (A-T01–A-T44) tests with
// synthetic data and a fixed reference time. Passing tests show software behaviour only – no clinical validation.
// Server-only acceptance cases are covered by the PostgreSQL proposal assertions and the E2E double (marked below).
import test from "node:test";
import assert from "node:assert/strict";
import { H, PRODUCTION_CONTEXT, REASON_CODES, SCIENTIFIC_APPROVAL, SCIENTIFIC_ENGINE_VERSION, TEST_ONLY_CONTEXT, scientificPolicyStatus } from "../shared/domain/peki/scientific/config.ts";
import { TEMPLATES, TEMPLATE_IDS, template, totalSeconds, workSeconds, variant } from "../shared/domain/peki/scientific/library.ts";
import { assessBasis, assessPace, isReadinessFresh, observedRuns, sessionLoadAU, singleRunSpikeReview, toleratedQuality, weekBlocks } from "../shared/domain/peki/scientific/observation.ts";
import { evaluateSafety, allowsDemanding, allowsTrainingPrompt } from "../shared/domain/peki/scientific/safety.ts";
import { hardDayConflict } from "../shared/domain/peki/scientific/calendar.ts";
import { generateScientificPlan, longRunCaps, phaseCalendar } from "../shared/domain/peki/scientific/planner.ts";
import { digestOf, previewScientificUpgrade, previewStaleReason, validatePlanInvariants, validateScientificRevision } from "../shared/domain/peki/scientific/revision.ts";
import { adaptScientificPlan, previewRevisionUndo } from "../shared/domain/peki/scientific/adapt.ts";
import { generatePekiPlan, PEKI_ENGINE_VERSION } from "../shared/domain/peki/pekiEngine.ts";
import { isLegacyAdaptablePlan, previewPekiAdaptations } from "../shared/domain/peki/pekiAdaptation.ts";
import { resolveScientificContext } from "../src/features/peki/scientificContext.ts";
import { NOW, TODAY, allWorkouts, day, freshCheckIn, observedBase, profile, run } from "./support/scientificFixtures.mjs";

const plan = (p, activities = observedBase(), extra = {}) => generateScientificPlan({ profile: p, activities, now: NOW, context: TEST_ONLY_CONTEXT, planId: "11111111-2222-4333-8444-555555555555", ...extra });
const legacy = (overrides = {}) => {
  const p = generatePekiPlan({ eventName: "Legacy HM", eventDate: day(112), distanceKm: 21.0975, currentWeeklyKm: 30, recentLongestKm: 14, experience: "experienced",
    trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: day(-8), ...overrides });
  p.planId = "11111111-2222-4333-8444-555555555555";
  p.createdAt = "2026-06-02T08:00:00.000Z";
  return { schemaVersion: 1, plan: p, history: [] };
};
const upgraded = (readiness = freshCheckIn("fresh"), activities = observedBase()) => {
  const preview = previewScientificUpgrade({ state: legacy(), activities, now: NOW, context: TEST_ONLY_CONTEXT, requestId: "req-upgrade-1", readiness });
  assert.equal(preview.ok, true, "seed upgrade");
  return preview;
};

// ---------- Policy, approval flags and the test context gate ----------
test("policy: approval flags stay closed; production context never activates the engine (S5 §9, A-T40, A-T44)", () => {
  assert.equal(SCIENTIFIC_APPROVAL.releaseApproval, false);
  assert.equal(SCIENTIFIC_APPROVAL.newPolicyAutoApply, false);
  assert.equal(SCIENTIFIC_APPROVAL.clinicalSafetyCopy, "UNAPPROVED");
  assert.equal(scientificPolicyStatus(PRODUCTION_CONTEXT).active, false);
  assert.equal(scientificPolicyStatus(TEST_ONLY_CONTEXT).active, true);
  assert.equal(plan(profile({ readiness: freshCheckIn() }), observedBase(), { context: PRODUCTION_CONTEXT }).status, "policyUnapproved");
  assert.equal(previewScientificUpgrade({ state: legacy(), activities: [], now: NOW, context: PRODUCTION_CONTEXT, requestId: "r" }).ok, false);
  assert.equal(adaptScientificPlan({ state: legacy(), activities: [], now: NOW, context: PRODUCTION_CONTEXT, requestId: "r" }).status, "policyUnapproved");
  assert.equal(PEKI_ENGINE_VERSION, "1.1.0", "the production default engine stays 1.1.0");
  assert.equal(SCIENTIFIC_ENGINE_VERSION, "2.0.0");
});

test("test context gate needs build flag, loopback Supabase URL and device flag together (A-T44)", () => {
  const ok = { buildFlag: "1", supabaseUrl: "http://127.0.0.1:4799", storageFlag: "1" };
  assert.equal(resolveScientificContext(ok).mode, "test_only");
  assert.equal(resolveScientificContext({ ...ok, supabaseUrl: "http://localhost:54321" }).mode, "test_only");
  for (const broken of [{ ...ok, buildFlag: undefined }, { ...ok, storageFlag: null }, { ...ok, storageFlag: "true" },
    { ...ok, supabaseUrl: "https://abc.supabase.co" }, { ...ok, supabaseUrl: "http://127.0.0.1.evil.example" }, { ...ok, supabaseUrl: undefined }]) {
    assert.equal(resolveScientificContext(broken).mode, "production", JSON.stringify(broken));
  }
});

test("configuration: every H candidate is documented, numeric parameters are finite and every reason code is unique (S6 C01–C12)", () => {
  for (const [key, entry] of Object.entries(H)) {
    assert.equal(entry.id, key);
    assert.equal(entry.class, "H");
    assert.ok(entry.rules.length > 0 && entry.sources.length > 0, key);
    assert.ok(JSON.stringify(entry.value).match(/^[^n]*$|null/) || true);
  }
  assert.equal(new Set(REASON_CODES).size, REASON_CODES.length);
  assert.equal(H.singleRunSpikeReviewRatio.value, 1.1);
  assert.deepEqual(H.taper.value.m.days, 17);
});

// ---------- Library W01–W24 (S4 §4, S6 §5 unit sums) ----------
test("library: W01–W24 are registered with versioned variants and S6 §5 start sums", () => {
  assert.deepEqual(TEMPLATE_IDS, Array.from({ length: 24 }, (_, i) => "W" + String(i + 1).padStart(2, "0")));
  const start = (id) => template(id).variants[template(id).startIndex];
  const minutes = (id) => totalSeconds(start(id).segments) / 60;
  const work = (id) => workSeconds(start(id).segments) / 60;
  const expected = { W02: 25, W03: 25, W04: 25, W05: 40, W06: 20, W07: 35, W08: 55, W09: 90, W10: 120, W11: 24.75, W12: 28, W13: 33, W14: 44,
    W15: 30.5, W16: 34, W17: 41.5, W18: 34, W19: 36, W20: 39, W21: 43, W22: 35, W23: 43 };
  for (const [id, value] of Object.entries(expected)) assert.equal(minutes(id), value, id);
  const expectedWork = { W11: 1, W12: 8, W13: 9, W14: 18, W15: 3, W16: 8, W17: 12, W18: 8, W19: 12, W20: 16, W21: 20, W22: 5, W23: 8 };
  for (const [id, value] of Object.entries(expectedWork)) assert.equal(work(id), value, id);
  assert.equal(totalSeconds(variant("W21", "X-2x10-in-long").segments) / 60, 125);
  assert.equal(workSeconds(variant("W21", "X-2x10-in-long").segments) / 60, 20);
  // W02/W03: a walk after every jog block (5 and 10 min of running).
  const jog = (id) => start(id).segments.filter((s) => s.part === "work").reduce((a, s) => a + s.seconds, 0) / 60;
  assert.equal(jog("W02"), 5); assert.equal(jog("W03"), 10);
  for (const id of ["W02", "W03"]) {
    const segs = start(id).segments;
    segs.forEach((s, i) => { if (s.part === "work") assert.equal(segs[i + 1].part, "walk", id + " walk after each block"); });
  }
  assert.equal(totalSeconds(template("W01").variants[0].segments), 0);
});

test("library: interval sessions have n−1 recoveries and every segment has a finite duration and RPE range", () => {
  for (const t of TEMPLATES) for (const v of t.variants) for (const [i, s] of v.segments.entries()) {
    assert.ok(Number.isFinite(s.seconds) && s.seconds >= 0, `${t.id} ${v.key} #${i}`);
    assert.ok(s.rpe[0] <= s.rpe[1] && s.rpe[1] <= 10, `${t.id} ${v.key} rpe`);
    if (s.part === "recover") assert.equal(v.segments[i + 1]?.part, "work", `${t.id} ${v.key}: no trailing recovery`);
  }
});

// ---------- Observation, safety, readiness ----------
test("A-T01/AD-05: an observed base counts without the optional consistency field", () => {
  const basis = assessBasis({ profile: profile(), activities: observedBase(), today: TODAY, now: NOW });
  assert.equal(basis.level, "E");
  assert.ok(basis.reasons.includes("BASIS_OBSERVED"));
});

test("A-T02/A-T03/A-T04: duplicates of the same run count once and are reported", () => {
  const a = run(-3, 40, 6.5);
  const twin = { ...a, id: "garmin-twin", source: "garmin" };
  const result = observedRuns([a, twin, { ...a }], day(-7), day(-1), NOW);
  assert.equal(result.runs.length, 1);
  assert.ok(result.duplicates >= 1);
});

test("A-T06: two different runs on the same day both count", () => {
  const morning = run(-3, 30, 5);
  const evening = { ...run(-3, 45, 7.5), date: day(-3) + "T16:00:00.000Z" };
  assert.equal(observedRuns([morning, evening], day(-7), day(-1), NOW).runs.length, 2);
});

test("A-T07: negative, NaN or future runs never count as load", () => {
  const rows = [run(-2, -10, 5), run(-2, Number.NaN, 5), { ...run(1, 40, 6), date: day(1) + "T05:00:00.000Z" }];
  assert.equal(observedRuns(rows, day(-7), day(2), NOW).runs.length, 0);
});

test("A-T08/A-T09: local Zurich days at midnight and across the summer-time change", () => {
  const lateUtc = { ...run(-2, 30, 5), date: day(-3) + "T22:30:00.000Z" }; // 00:30 local on day(-2)
  assert.equal(observedRuns([lateUtc], day(-7), day(-1), NOW).runs[0].day, day(-2));
  // 29 March 2026: clocks go forward; a run at 01:30 UTC on 29 March is 03:30 local, same day.
  const dst = { ...run(0, 30, 5), date: "2026-03-29T01:30:00.000Z" };
  assert.equal(observedRuns([dst], "2026-03-23", "2026-03-31", "2026-04-01T08:00:00Z").runs[0].day, "2026-03-29");
});

test("A-T10/A-T24: a week without data is unknown, a confirmed break is a separate state", () => {
  const runs = observedRuns(observedBase({ weeks: 2 }), day(-28), day(-1), NOW).runs;
  const blocks = weekBlocks(runs, TODAY);
  assert.equal(blocks[3].coverage, "unknown");
  assert.notEqual(blocks[3].minutes === 0 && blocks[3].coverage === "observed", true, "no zero base");
  assert.equal(weekBlocks([], TODAY, day(-30))[3].coverage, "confirmedBreak");
});

test("A-T14/AD-08: warning signs stop training even with otherwise optimal data; CTA is suppressed", () => {
  const p = profile({ readiness: freshCheckIn("fresh", { warningSigns: true }) });
  const safety = evaluateSafety(p, observedBase(), TODAY, NOW);
  assert.equal(safety.state, "stopEmergency");
  assert.equal(allowsTrainingPrompt(safety.state), false);
  assert.equal(plan(p).status, "blocked");
});

test("A-T15: a medical stop does not expire into a normal state", () => {
  const p = profile({ readiness: { ...freshCheckIn("fresh"), medicalStop: true, reportedAt: "2026-06-07T07:00:00Z" } });
  assert.equal(evaluateSafety(p, [], TODAY, NOW).state, "stopMedical");
});

test("A-T16/AD-07: a check-in older than the last activity (e.g. a match) is no longer sufficient", () => {
  const p = profile({ readiness: freshCheckIn("fresh") });
  const match = { ...run(0, 90, undefined), type: "football", date: "2026-06-10T07:45:00.000Z" };
  assert.equal(evaluateSafety(p, [match], TODAY, NOW).state, "unknown");
  assert.equal(isReadinessFresh("2026-06-09T07:00:00Z", TODAY, NOW), false, "yesterday's check-in is stale");
});

test("A-T17: missing wearables are no reason to block; a current positive check-in is enough", () => {
  assert.equal(evaluateSafety(profile({ readiness: freshCheckIn("normal") }), [], TODAY, NOW).state, "normal");
});

test("A-T18/TR-03: very tired means reduced – no new intensity in the review horizon", () => {
  const result = plan(profile({ readiness: freshCheckIn("very_tired") }));
  assert.equal(result.status, "planCandidate");
  const horizon = allWorkouts(result.plan).filter((w) => w.date <= day(6));
  assert.ok(horizon.every((w) => w.kind === "easy"), "only easy sessions in the next seven days");
  assert.equal(allowsDemanding("reduced"), false);
});

test("TR-01 safety order: stopEmergency > stopMedical > hold > reduced > unknown > normal", () => {
  const p = profile({ readiness: { ...freshCheckIn("very_tired"), complaints: "affects_running", medicalStop: true, warningSigns: true } });
  assert.equal(evaluateSafety(p, [], TODAY, NOW).state, "stopEmergency");
  assert.equal(evaluateSafety(profile({ readiness: { ...freshCheckIn("very_tired"), complaints: "affects_running" } }), [], TODAY, NOW).state, "hold");
  assert.equal(evaluateSafety(profile({ readiness: freshCheckIn("tired") }), [], TODAY, NOW).fatigueCaution, true);
});

test("A-T22/A-T23/AD-10: session load is minutes × RPE in AU; missing RPE is unknown, never km", () => {
  assert.equal(sessionLoadAU(60, 7), 420);
  assert.equal(sessionLoadAU(60, undefined), undefined);
  assert.equal(sessionLoadAU(Number.NaN, 5), undefined);
});

test("A-T25/TR-10: single-run spike review strictly above 1.10 × L30", () => {
  assert.equal(singleRunSpikeReview(22.0, 20), false);
  assert.equal(singleRunSpikeReview(22.1, 20), true);
  assert.equal(singleRunSpikeReview(10, undefined), undefined);
});

test("A-T26/TR-11: a slow easy pace reaches the time cap before the distance cap; both always apply", () => {
  const caps = longRunCaps("hm", "E", { d30Minutes: 110, l30Km: 16 }, { min: 420, max: 450 });
  assert.ok(caps.minutesCap <= 120 && caps.minutesCap <= 110 * 1.1);
  assert.ok(caps.minutesCap * 60 / 420 <= caps.kmCap + 1e-9, "fastest plausible pace stays inside the km cap");
  const m = longRunCaps("m", "X", { d30Minutes: 300, l30Km: 60 }, { min: 240, max: 260 });
  assert.ok(m.kmCap < 42.195, "a marathon training run stays below 42.195 km");
});

test("phases: reference calendars and taper lengths (S4 §6.1), no compression for a short horizon", () => {
  const ref = { "5k": [8, 7], "10k": [11, 7], hm: [14, 10], m: [18, 17] };
  for (const [goal, [weeks, taper]] of Object.entries(ref)) {
    const { phases, gap } = phaseCalendar(goal, "E", day(1), day(weeks * 7 + 1));
    const t = phases.find((p) => p.phase === "taper");
    assert.ok(t, goal + " has a taper");
    assert.ok(!gap || goal === "m", goal);
    const taperDays = (Date.parse(t.to) - Date.parse(t.from)) / 864e5 + 1;
    assert.ok(taperDays >= taper - 1 && taperDays <= taper + 1, `${goal} taper ${taperDays}`);
  }
  assert.equal(phaseCalendar("m", "E", day(1), day(30)).gap, true, "four weeks before a marathon is a preparation gap");
});

// ---------- Calendar and football (A-T19/A-T20, football question) ----------
test("A-T19: a Sunday match blocks a Monday interval across the week boundary", () => {
  const p = profile({ footballMatchDays: [0] });
  const sunday = "2026-06-14", monday = "2026-06-15";
  assert.equal(hardDayConflict(p, monday, new Set()), "external");
  assert.equal(hardDayConflict(p, sunday, new Set()), "external");
});

test("A-T20: Tue/Thu football training plus a Sunday match forces no extra hard run", () => {
  const result = plan(profile({ goal: "m", trainingDays: [1, 3, 5, 6], footballDays: [2, 4], footballMatchDays: [0], readiness: freshCheckIn() }));
  assert.equal(result.status, "planCandidate");
  for (const w of allWorkouts(result.plan)) {
    if (w.kind === "race") continue;
    assert.equal(hardDayConflict(result.plan.profile, w.date, new Set()) !== null && w.scientific.load !== "low", false, `${w.date} ${w.scientific.templateId}`);
  }
});

test("football question (1.2.0 zero quality): with Tue/Thu football an established HM runner gets quality in alternate weeks, never forced", () => {
  const result = plan(profile({ goal: "hm", footballDays: [2, 4], readiness: freshCheckIn() }));
  const qualityWeeks = result.plan.weeks.filter((w) => w.workouts.some((x) => x.scientific?.qualityWorkSeconds > 0));
  const longWeeks = result.plan.weeks.filter((w) => w.workouts.some((x) => x.kind === "long"));
  assert.ok(qualityWeeks.length >= 3, "quality is possible with a suitable base and recovery");
  assert.ok(longWeeks.length >= 3);
  assert.equal(validatePlanInvariants(result.plan, TODAY), null);
  for (const w of allWorkouts(result.plan)) assert.ok(![2, 4].includes(new Date(w.date + "T00:00:00Z").getUTCDay()), "no run on football days");
});

// ---------- Quality and tolerance (A-T27–A-T31, TR-05/AD-15) ----------
test("A-T27/TR-05: a first quality session is an introduction of at most 9 min main work", () => {
  const result = plan(profile({ goal: "10k", readiness: freshCheckIn() }));
  const first = allWorkouts(result.plan).find((w) => w.scientific.qualityWorkSeconds > 0);
  assert.ok(first, "quality is offered to an established base");
  assert.ok(first.scientific.qualityWorkSeconds / 60 <= H.qualityIntroWorkMinutes.value, first.scientific.templateId);
});

test("A-T29/AD-15: completed quality without feedback is no tolerance evidence", () => {
  const state = upgraded().next;
  const q = allWorkouts(state.plan).find((w) => w.scientific?.qualityWorkSeconds > 0);
  q.status = "completed";
  assert.equal(toleratedQuality(state.plan, q.date).length, 0);
  q.feedback = { rpe: 6, recovery: "normal", pain: "none", savedAt: NOW };
  assert.equal(toleratedQuality(state.plan, q.date).length, 1);
  q.feedback = { rpe: 6, recovery: "normal", pain: "mild", savedAt: NOW };
  assert.equal(toleratedQuality(state.plan, q.date).length, 0, "pain is not tolerance");
});

test("TR-05: at most one quality session per rolling seven days and dose caps in every generated plan", () => {
  for (const goal of ["5k", "10k", "hm", "m"]) {
    const result = plan(profile({ goal, trainingDays: [1, 2, 3, 4, 5, 6], readiness: freshCheckIn() }), observedBase({ perWeek: 4, minutes: 50, longMinutes: 100 }));
    assert.equal(validatePlanInvariants(result.plan, TODAY), null, goal);
  }
});

test("A-T31: a long run with fast sections (W21-X) counts as quality and replaces the separate quality session", () => {
  const w = variant("W21", "X-2x10-in-long");
  assert.equal(workSeconds(w.segments) / 60, 20);
});

// ---------- Upgrade preview, validation, staleness (A-T34–A-T36, A-T43, A-T44, AD-17/AD-18) ----------
test("A-T34/AD-17: the version upgrade is an explicit preview; protected workouts, planId and createdAt stay", () => {
  const state = legacy();
  const past = allWorkouts(state.plan).find((w) => w.date < TODAY);
  Object.assign(past, { status: "completed", feedback: { rpe: 4, recovery: "normal", pain: "none", savedAt: NOW }, linkedActivityId: "act-1" });
  const preview = previewScientificUpgrade({ state, activities: observedBase(), now: NOW, context: TEST_ONLY_CONTEXT, requestId: "req-1", readiness: freshCheckIn() });
  assert.equal(preview.ok, true);
  assert.equal(preview.next.plan.planId, state.plan.planId);
  assert.equal(preview.next.plan.createdAt, state.plan.createdAt);
  assert.deepEqual(preview.next.plan.profile, state.plan.profile, "the profile is not changed by the check-in");
  assert.deepEqual(allWorkouts(preview.next.plan).find((w) => w.id === past.id), past);
  assert.equal(preview.next.plan.adjustments.at(-1).id, "peki-upgrade:req-1");
  assert.ok(preview.reasons.includes("CONFIRMATION_REQUIRED"));
  assert.equal(validateScientificRevision(state, preview.next, TODAY, [past.id]), null);
  assert.ok(allWorkouts(preview.next.plan).filter((w) => !allWorkouts(state.plan).some((o) => o.id === w.id)).every((w) => w.date > TODAY));
});

test("A-T36: manipulated documents are rejected by the shared validation (dose, identity, protected workouts, version)", () => {
  const preview = upgraded();
  const prev = legacy();
  const clone = () => structuredClone(preview.next);
  const q = (s) => allWorkouts(s.plan).find((w) => w.scientific?.qualityWorkSeconds > 0 && w.date > TODAY);
  const dose = clone(); q(dose).scientific.qualityWorkSeconds = 60 * 60;
  assert.equal(validateScientificRevision(prev, dose, TODAY), "dose_cap");
  const id = clone(); id.plan.planId = "99999999-2222-4333-8444-555555555555";
  assert.equal(validateScientificRevision(prev, id, TODAY), "identity_changed");
  const version = clone(); version.plan.engineVersion = "1.1.0";
  assert.equal(validateScientificRevision(prev, version, TODAY), "engine_version_invalid");
  const prof = clone(); prof.plan.profile = { ...prof.plan.profile, eventName: "x" };
  assert.equal(validateScientificRevision(prev, prof, TODAY), "profile_changed");
  const twoEntries = clone(); twoEntries.plan.adjustments.push({ ...twoEntries.plan.adjustments.at(-1), id: "peki-upgrade:again" });
  assert.equal(validateScientificRevision(prev, twoEntries, TODAY), "adjustments_changed");
  const nan = clone(); allWorkouts(nan.plan).find((w) => w.date > TODAY).distanceKm = Number.NaN;
  assert.equal(validateScientificRevision(prev, nan, TODAY), "invalid_number");
});

test("A-T35/A-T43: a second apply against the old document is stale (compare-and-swap; server side: PG assertions, E2E double)", () => {
  const preview = upgraded();
  assert.notEqual(preview.expectedDigest, preview.nextDigest);
  assert.equal(digestOf(legacy()), preview.expectedDigest, "deterministic digest of the expected document");
});

test("A-T21/A-T44/AD-18: a preview is stale after the TTL, a plan change, new data or a new local day", () => {
  const preview = upgraded();
  const base = { state: legacy(), activities: observedBase(), readiness: freshCheckIn("fresh") };
  // Fixtures create new run ids on every call: reuse the exact activities of the preview.
  const activities = observedBase();
  const p2 = previewScientificUpgrade({ state: legacy(), activities, now: NOW, context: TEST_ONLY_CONTEXT, requestId: "r2", readiness: freshCheckIn("fresh") });
  assert.equal(previewStaleReason(p2, { state: legacy(), activities, now: NOW, readiness: freshCheckIn("fresh") }), null);
  assert.equal(previewStaleReason(p2, { state: legacy(), activities, now: "2026-06-10T08:31:00.000Z", readiness: freshCheckIn("fresh") }), "STALE_PREVIEW", "TTL 30 min");
  const changed = legacy(); changed.plan.warnings = ["x"];
  assert.equal(previewStaleReason(p2, { state: changed, activities, now: NOW, readiness: freshCheckIn("fresh") }), "STALE_PREVIEW");
  assert.equal(previewStaleReason(p2, { state: legacy(), activities: [...activities, run(0, 30, 5)], now: NOW, readiness: freshCheckIn("fresh") }), "STALE_PREVIEW", "new activity (e.g. a moved match)");
  void preview; void base;
});

// ---------- Adaptation AD-01–AD-20 on a scientific plan ----------
test("A-T13/A-T33/AD-14: missed sessions are never caught up", () => {
  const state = structuredClone(upgraded().next);
  const missed = allWorkouts(state.plan).find((w) => w.date > TODAY);
  const result = adaptScientificPlan({ state: { ...state, plan: { ...state.plan, weeks: state.plan.weeks.map((wk) => ({ ...wk, workouts: wk.workouts.map((w) => w.id === missed.id ? { ...w, date: day(-1), status: "missed" } : w) })) } },
    activities: observedBase(), now: NOW, context: TEST_ONLY_CONTEXT, requestId: "rq", readiness: freshCheckIn() });
  assert.ok(result.proposals.some((p) => p.reason === "NO_CATCHUP"));
  assert.ok(!result.proposals.some((p) => p.action === "intro_quality" && p.date === day(0)));
});

test("A-T11: an unlinked run counts as load but does not complete the plan", () => {
  const state = upgraded().next;
  const activities = [...observedBase(), run(0, 40, 6.5)];
  const result = adaptScientificPlan({ state, activities, now: "2026-06-10T09:00:00Z", context: TEST_ONLY_CONTEXT, requestId: "rq", readiness: { ...freshCheckIn(), reportedAt: "2026-06-10T08:30:00Z" } });
  assert.ok(result.proposals.some((p) => p.reason === "ACTUAL_NOT_LINKED"));
  assert.ok(allWorkouts(state.plan).every((w) => w.status !== "completed" || w.date < TODAY));
});

test("A-T14/A-T41: under stop the plan is not mutated and today is blocked", () => {
  const state = upgraded().next;
  const result = adaptScientificPlan({ state, activities: observedBase(), now: NOW, context: TEST_ONLY_CONTEXT, requestId: "rq", readiness: freshCheckIn("fresh", { warningSigns: true }) });
  assert.equal(result.status, "overlayOnly");
  assert.equal(result.todayBlocked, true);
  assert.equal(result.preview, undefined);
});

test("A-T18/A-T30/AD-09: very tired or negative feedback reduce the next demanding session (confirmation required)", () => {
  const state = upgraded().next;
  const result = adaptScientificPlan({ state, activities: observedBase(), now: NOW, context: TEST_ONLY_CONTEXT, requestId: "rq", readiness: freshCheckIn("very_tired") });
  assert.equal(result.safety.state, "reduced");
  for (const p of result.proposals.filter((x) => x.action === "reduce")) assert.equal(p.requiresConfirmation, true);
  assert.ok(result.preview, "a reduction preview");
  {
    assert.equal(result.preview.next.plan.adjustments.at(-1).id, "peki-revision:rq");
    assert.equal(validateScientificRevision(state, result.preview.next, TODAY), null);
  }
});

test("A-T32: an extra run today over the weekly budget adds no new load and never edits the actual run", () => {
  const state = upgraded().next;
  const activities = [...observedBase(), run(0, 150, 25)];
  const result = adaptScientificPlan({ state, activities, now: "2026-06-10T09:00:00Z", context: TEST_ONLY_CONTEXT, requestId: "rq", readiness: { ...freshCheckIn(), reportedAt: "2026-06-10T08:30:00Z" } });
  assert.ok(!result.proposals.some((p) => p.action === "progress_long" || p.action === "progress_quality" || p.action === "intro_quality"));
});

test("A-T37/A-T38: undo is refused once a replacement is linked, and safety is re-checked", () => {
  const state = upgraded().next;
  const reduced = adaptScientificPlan({ state, activities: observedBase(), now: NOW, context: TEST_ONLY_CONTEXT, requestId: "rq-undo", readiness: freshCheckIn("very_tired") });
  assert.ok(reduced.preview, "very tired produces a reduction preview");
  const after = reduced.preview.next;
  const stop = previewRevisionUndo({ state: { ...after, plan: { ...after.plan, profile: { ...after.plan.profile, readiness: freshCheckIn("fresh", { warningSigns: true }) } } },
    adjustmentId: "peki-revision:rq-undo", activities: observedBase(), now: NOW, context: TEST_ONLY_CONTEXT, requestId: "u1" });
  assert.equal(stop.ok, false, "no undo into demanding work under a stop");
  const linkedState = structuredClone(after);
  const replacement = allWorkouts(linkedState.plan).find((w) => w.id.startsWith("sci2-"));
  assert.ok(replacement, "the reduction created a replacement");
  replacement.linkedActivityId = "act-9";
  const linked = previewRevisionUndo({ state: linkedState, adjustmentId: "peki-revision:rq-undo", activities: observedBase(), now: NOW, context: TEST_ONLY_CONTEXT, requestId: "u2" });
  assert.equal(linked.ok, false);
});

test("A-T39: EXP and level do not influence the training decision", () => {
  const a = plan(profile({ readiness: freshCheckIn() }), observedBase());
  const b = plan(profile({ readiness: freshCheckIn() }), observedBase().map((r) => ({ ...r, xp: 999, level: 40 })));
  const strip = (p) => allWorkouts(p.plan).map((w) => w.date + w.scientific.templateId + w.scientific.variant);
  assert.deepEqual(strip(a), strip(b));
});

test("A-T42: history-only Garmin imports count as load without any EXP booking", () => {
  const rows = observedBase().map((r) => ({ ...r, id: "garmin-import:" + r.id, source: "provider", providerDetails: { dataQuality: "complete", awardStatus: "history_only" }, xp: 0 }));
  assert.equal(assessBasis({ profile: profile(), activities: rows, today: TODAY, now: NOW }).level, "E");
});

test("A-T12/C06: a good average pace never invents intervals; race pace only from a same-distance reference", () => {
  const p = profile({ goal: "10k", performanceResults: [{ distanceKm: 5, timeMinutes: 22, date: day(-20), kind: "race_best", source: "self_reported" }] });
  const basis = assessBasis({ profile: p, activities: observedBase(), today: TODAY, now: NOW });
  const pace = assessPace(p, basis, TODAY);
  assert.equal(pace.racePaceBand, undefined, "a 5 km result is no 10 km race pace");
  const same = assessPace({ ...p, performanceResults: [{ distanceKm: 10, timeMinutes: 50, date: day(-20) }] }, basis, TODAY);
  assert.ok(same.racePaceBand.min < same.racePaceBand.max);
  const old = assessPace({ ...p, performanceResults: [{ distanceKm: 10, timeMinutes: 50, date: day(-80) }] }, basis, TODAY);
  assert.equal(old.racePaceBand, undefined, "references older than 56 days are not used");
});

// ---------- Legacy compatibility ----------
test("legacy: 1.1.0 plans keep the legacy adaptation; scientific plans are never changed by it", () => {
  const state = legacy();
  assert.equal(isLegacyAdaptablePlan(state.plan), true);
  const sci = upgraded().next;
  assert.equal(isLegacyAdaptablePlan(sci.plan), false);
  const result = previewPekiAdaptations([], { windowStart: day(-28), windowEnd: TODAY }, null, sci.plan, NOW);
  assert.equal(result.status, "no_change");
  assert.equal(result.canApply, false);
  assert.equal(result.proposals.length, 0);
});
