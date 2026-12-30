// Development plan, stage 4 (shared/domain/peki/scientific/development*.ts, trainingPace.ts). Synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { DEVELOPMENT_DRAFT, S4_ALL_APPROVALS, STAGE4_DOCUMENTED_APPROVALS, assessAbility, developmentOpen, developmentReference } from "../shared/domain/peki/scientific/development.ts";
import { DEVELOPMENT_TEMPLATES, developmentSegments, developmentVariant } from "../shared/domain/peki/scientific/developmentLibrary.ts";
import { ladderOf } from "../shared/domain/peki/scientific/developmentPlan.ts";
import { totalSeconds, workSeconds, template, variant } from "../shared/domain/peki/scientific/library.ts";
import { estimateRaceMinutes, estimateSegments, planEstimate, trainingPacing } from "../shared/domain/peki/scientific/trainingPace.ts";
import { assessBasis } from "../shared/domain/peki/scientific/observation.ts";
import { SCIENTIFIC_ENGINE_VERSION, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { handleScientificAction, serverDevelopmentOpen, serverValidateNext } from "../shared/domain/peki/scientific/server.ts";
import { workoutsOf } from "../shared/domain/peki/scientific/revision.ts";
import { b2Context } from "../shared/domain/peki/scientific/protection.ts";
import { realLimits } from "../shared/domain/peki/scientific/developmentReview.ts";
import { pekiAddDays, pekiMondayOf } from "../shared/domain/peki/pekiRunEligibility.ts";
import { createScientificDb } from "./support/scientificDbFake.mjs";
import { OWN, simulate } from "../docs/scientific-training/repro-development/development-sim.mjs";

const USER = "00000000-0000-4000-8000-0000000000d4", START = "2027-01-04", HM = 21.0975, M = 42.195;
const at = (d, t = "18:00") => `${d}T${t}:00.000Z`;
const run = (d, minutes, pace = 390) => ({ id: "r-" + d, type: "running", date: at(d, "05:00"), duration: minutes, distance: Math.round(minutes * 6000 / pace) / 100, source: "screenshot", validationStatus: "user_confirmed" });
const weeks = (n, shape = [[1, 45], [2, 45], [4, 40], [6, 80]], pace) => Array.from({ length: n }, (_, w) => shape.map(([d, m]) => run(pekiAddDays(START, -7 * (w + 1) + d), m, pace))).flat();
const perf = (distanceKm, timeMinutes, date) => ({ distanceKm, timeMinutes, date, kind: "race_best", source: "self_reported" });
const profile = (o = {}) => ({ eventName: "Synthetic", eventDate: "2027-05-02", distanceKm: M, experience: "experienced", trainingDays: [0, 2, 3, 5], longRunDay: 0, currentWeeklyKm: 0, recentLongestKm: 0, goalTimeMinutes: 260, performanceResults: [perf(HM, 125, "2026-12-20")], ...o });
const open4 = () => ({ scientific: TEST_ONLY_CONTEXT, approvals: new Set(S4_ALL_APPROVALS) });
/** A small world over the real server path. */
function world({ activities = weeks(6), p = profile(), context = open4 } = {}) {
  const db = createScientificDb({ userId: USER, now: () => db.at, activities }); db.at = at(START);
  db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true);
  let n = 0;
  const call = async (kind, extra = {}, confirm = true) => {
    const requestId = "req-dev-test-" + String(++n).padStart(3, "0"), deps = { ...db.deps(), ...(context ? { developmentContext: context } : {}) }, base = { clientEngine: SCIENTIFIC_ENGINE_VERSION, requestId };
    const preview = await handleScientificAction({ action: "preview", kind, ...base, ...extra }, deps);
    if (preview.body.status !== "preview" || !confirm) return preview.body;
    const confirmed = await handleScientificAction({ action: "confirm", ...base }, deps);
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body)); return preview.body;
  };
  const runWeek = (monday, share = () => 1) => { workoutsOf(db.state.plan).filter((w) => w.scientific && w.kind !== "race" && pekiMondayOf(w.date) === monday && w.date > START).forEach((u, i) => { const f = share(i, u); if (f) db.activities.push({ ...run(u.date, Math.round(u.scientific.durationSeconds / 60 * f)), id: "done-" + u.id }); }); };
  return { db, call, create: () => call("create", { profile: p }), runWeek, plan: () => db.state.plan, dev: () => db.state.plan.scientific.development };
}
const planned = (plan, monday) => Math.round(workoutsOf(plan).filter((w) => w.kind !== "race" && pekiMondayOf(w.date) === monday).reduce((s, w) => s + w.scientific.durationSeconds / 60, 0));

test("S4 lock: draft, nothing documented as approved, closed in production, in the pilot and with a missing approval", async () => {
  assert.equal(DEVELOPMENT_DRAFT.status, "draft"); assert.equal(STAGE4_DOCUMENTED_APPROVALS.size, 0);
  assert.equal(developmentOpen(undefined), false); assert.equal(serverDevelopmentOpen({}), false);
  for (const id of S4_ALL_APPROVALS) assert.equal(developmentOpen({ scientific: TEST_ONLY_CONTEXT, approvals: new Set(S4_ALL_APPROVALS.filter((x) => x !== id)) }), false, id);
  assert.equal(developmentOpen({ scientific: { mode: "server_pilot", reason: "x" }, approvals: new Set(S4_ALL_APPROVALS) }), false);
  const w = world({ context: null }), reads = [], deps = w.db.deps.bind(w.db);
  w.db.deps = () => { const d = deps(); return { ...d, readBasis: (since) => { reads.push(since); return d.readBasis(since); } }; };
  await w.create();
  assert.equal(w.dev(), undefined);
  assert.ok(workoutsOf(w.plan()).every((u) => Number(u.scientific.templateId.slice(1)) <= 24), "only approved templates");
  assert.deepEqual([...new Set(reads)], [pekiAddDays(START, -62) + "T00:00:00.000Z"], "no longer history is read");
  assert.deepEqual((await w.call("development")).status, "locked");
});

test("S4 library: units are rebuilt from their key; malformed or oversized keys are refused", () => {
  assert.deepEqual(Object.keys(DEVELOPMENT_TEMPLATES).length >= 10, true);
  const reps = developmentSegments("W25", "w12_6x400m126F.400m190_c10");
  assert.equal(reps.filter((s) => s.part === "work").length, 6); assert.equal(workSeconds(reps), 6 * 126);
  assert.equal(totalSeconds(reps), 12 * 60 + 6 * 126 + 5 * 190 + 10 * 60, "warm-up, recoveries and cool-down all count");
  assert.ok(reps.filter((s) => s.part === "work").every((s) => s.meters === 400));
  for (const bad of ["", "w12", "w12_6x400m126F.400m190_c10_x", "w12_99x400m126F.400m190_c10", "w12_6x400m126Q.400m190_c10", "w12_U400_c10", "__proto__"]) assert.equal(developmentVariant("W25", bad), undefined, bad);
  assert.throws(() => variant("W25", "w12_nonsense_c10"));
  for (const goal of ["5k", "10k", "hm", "m"]) for (const family of ["strides", "fartlek", "progression", "distance", "time", "threshold", "tempo", "race"]) for (const category of ["I", "E", "X"]) {
    const p = trainingPacing({ goalKm: { "5k": 5, "10k": 10, hm: HM, m: M }[goal], today: START, performances: [{ distanceKm: 10, timeMinutes: 50, date: "2026-12-20", recorded: true, race: true }], runs: [], category });
    const steps = ladderOf(family, goal, category, p); assert.ok(steps.length >= 2, family);
    let before = 0;
    for (const s of steps) { const segments = developmentSegments(s.id, s.key); assert.ok(segments, s.id + "/" + s.key); assert.equal(template(s.id).id, s.id); assert.ok(workSeconds(segments) >= before * 0.75, "the ladder grows: " + s.key); before = workSeconds(segments); }
  }
});

test("S4 paces: goal pace, realistic race pace and training pace stay apart; age only widens and slows", () => {
  const base = { goalKm: M, today: START, runs: [], category: "E", weeklyKm: 40 }, ref = (date) => [{ distanceKm: HM, timeMinutes: 120, date, recorded: true, race: true }];
  const now = trainingPacing({ ...base, performances: ref("2026-12-20") }), dream = trainingPacing({ ...base, goalMinutes: 180, performances: ref("2026-12-20") });
  assert.deepEqual(dream.zones, now.zones, "the goal never changes the training paces");
  const real = estimateRaceMinutes(now.index, M, 40) * 60 / M;
  assert.equal(dream.race.from, "estimate"); assert.ok(dream.race.band.min >= real * 0.95 && dream.race.band.min > 180 * 60 / M * 1.1, "an unrealistic goal gives no unrealistic pace");
  assert.equal(trainingPacing({ ...base, goalMinutes: Math.round(real * M / 60 * 1.02), performances: ref("2026-12-20") }).race.from, "goal");
  const older = trainingPacing({ ...base, performances: ref("2026-10-25") }), historic = trainingPacing({ ...base, performances: ref("2026-06-01") });
  assert.deepEqual([now.confidence, older.confidence, historic.confidence], ["current", "older", "historic"]);
  assert.ok(now.index < older.index && older.index < historic.index);
  assert.deepEqual([now.testSuggested, older.testSuggested, historic.testSuggested], [false, true, true]);
  // Somebody who kept training regularly loses less by the calendar alone; still offered a test.
  const kept = trainingPacing({ ...base, performances: ref("2026-06-01"), trainedSince: () => true });
  assert.ok(kept.index < historic.index && kept.testSuggested);
  const none = trainingPacing({ ...base, performances: [] });
  assert.deepEqual([none.source, none.confidence, none.testSuggested], ["effort", "rough", true]);
  // A goal far too slow for the distance is no stimulus either.
  assert.ok(trainingPacing({ ...base, goalKm: 10, goalMinutes: 260, performances: ref("2026-12-20") }).race.band.max < now.zones.easy.max * 1.1);
});

test("S4 estimate: every segment with its own pace; distance-led sessions keep their metres", () => {
  const p = trainingPacing({ goalKm: 10, today: START, runs: [], category: "E", performances: [{ distanceKm: 5, timeMinutes: 25, date: "2026-12-20", recorded: true, race: true }] }), table = { zones: p.zones, race: p.race.band };
  const reps = estimateSegments(table, "W25", developmentSegments("W25", "w12_5x400m115F.400m180_c10"));
  assert.equal(reps.primary, "distance"); assert.ok(reps.km > 5 * 0.4 + 4 * 0.4 + 2.5 && reps.km < 8, String(reps.km)); assert.ok(reps.kmMin <= reps.km && reps.km <= reps.kmMax);
  const tempo = estimateSegments(table, "W29", developmentSegments("W29", "w12_U20_c10")), easy = estimateSegments(table, "W05", variant("W05", "40").segments);
  assert.equal(tempo.primary, "time"); assert.ok(tempo.minutes === 42 && tempo.km / 42 > easy.km / easy.minutes, "faster parts cover more distance");
});

const ability = (p, history, today = START) => assessAbility({ profile: p, history, basis: assessBasis({ profile: p, activities: history, today, now: at(today), tolerated: [] }), today });
test("S4 ability: category, evidence and statements stay separate", () => {
  const self = { performanceResults: [], currentWeeklyKm: 45, recentLongestKm: 22, recentConsistencyWeeks: 30, trainingYears: 6, raceExperience: "marathon" };
  const own = ability(profile(self), []).ability;
  assert.deepEqual([own.category, own.evidence, own.notes], ["X", "self_reported", []]);
  assert.deepEqual([own.endurance.runs, own.endurance.longestMinutes, own.endurance.over20km], [0, 0, 0], "a statement is never shown as a recorded run");
  assert.ok(own.stated.weekKm === 45 && own.load.weekMinutes < own.stated.weekMinutes, "start a little below the statement");
  const odd = ability(profile({ ...self, experience: "pro", currentWeeklyKm: 20, recentLongestKm: 30, recentConsistencyWeeks: 1, trainingYears: 0 }), []).ability;
  assert.ok(odd.notes.includes("LONGEST_ABOVE_WEEK") && odd.notes.includes("YEARS_VS_RACES") && odd.category === "I");
  assert.deepEqual([ability(profile({ performanceResults: [] }), []).ability.evidence, ability(profile({ performanceResults: [] }), []).ability.category], ["none", "I"]);
  // Long history: long runs weeks ago count, one single outlier does not set the present load.
  const long = [...weeks(6), run(pekiAddDays(START, -80), 150), run(pekiAddDays(START, -101), 135)], a = ability(profile(), long).ability;
  assert.deepEqual([a.category, a.evidence, a.endurance.over120, a.endurance.longestMinutes], ["X", "recorded", 2, 150]);
  assert.equal(ability(profile({ experience: "beginner" }), weeks(6)).ability.category, "E", "beginners never start with the caps of experienced runners");
  const outlier = ability(profile(), [...weeks(6), run(pekiAddDays(START, -5), 150)]).ability;
  assert.ok(outlier.load.longMinutes <= 80 && outlier.load.weekMinutes <= 230);
});

test("S4 plan: longer and more specific until the taper, all chosen days, time and distance everywhere", async () => {
  const w = world(); await w.create();
  const plan = w.plan(), path = w.dev().weeks, load = path.filter((x) => x.kind === "load"), full = load.slice(1);
  assert.ok(Math.max(...load.map((x) => x.long)) >= 120 && load.at(-1).minutes > load[0].minutes * 1.2, JSON.stringify(load.map((x) => [x.minutes, x.long])));
  assert.equal(Math.max(...load.map((x) => x.minutes)), load.at(-1).minutes, "the last loading week is the highest");
  for (const [i, x] of load.entries()) if (i) { assert.ok(x.minutes <= load[i - 1].minutes * 1.1 + 1.5); assert.ok(x.long <= load[i - 1].long * 1.1 + 1.01); }
  assert.ok(full.every((x) => workoutsOf(plan).filter((u) => pekiMondayOf(u.date) === x.monday && u.kind !== "race").length === 4), "four chosen days, four units");
  const quality = workoutsOf(plan).filter((u) => u.scientific.qualityWorkSeconds > 0);
  assert.ok(new Set(quality.map((u) => u.scientific.templateId)).size >= 6 && quality.some((u) => ["W31", "W32"].includes(u.scientific.templateId)));
  for (const [i, u] of quality.entries()) { assert.ok(u.scientific.qualityWorkSeconds <= 1800); if (i) assert.ok((Date.parse(u.date) - Date.parse(quality[i - 1].date)) / 864e5 >= 7, "one stimulus in seven days"); }
  const e = planEstimate(plan), total = e.total();
  for (const u of workoutsOf(plan)) if (u.kind !== "race") { const x = e.unit(u); assert.ok(x.km > 0 && x.minutes > 0 && Math.abs(x.km - u.distanceKm) < 0.11); }
  assert.ok(total.km > 400 && total.minutes > 2500 && total.longest.minutes === Math.max(...load.map((x) => x.long)));
  assert.ok(plan.weeks.every((x) => e.week(x).workShare <= 0.17), "the intensive share stays small");
  assert.ok(w.dev().goal.estimate && w.dev().goal.realism && w.dev().goal.baseNow && w.dev().goal.basePlanned);
});

test("S4 distances: each race has its own character", async () => {
  const kinds = {}, longest = {};
  for (const [goal, km, minutes] of [["5k", 5, 25], ["10k", 10, 52], ["hm", HM, 118], ["m", M, 260]]) {
    const w = world({ p: profile({ distanceKm: km, goalTimeMinutes: minutes }) }); await w.create();
    kinds[goal] = workoutsOf(w.plan()).filter((u) => u.scientific.qualityWorkSeconds > 120).map((u) => u.scientific.templateId).join(); longest[goal] = Math.max(...w.dev().weeks.map((x) => x.long));
  }
  assert.equal(new Set(Object.values(kinds)).size, 4, JSON.stringify(kinds));
  assert.ok(longest["5k"] <= longest["10k"] && longest["10k"] < longest.hm && longest.hm <= longest.m, JSON.stringify(longest));
  assert.ok(!kinds["5k"].includes("W32") && kinds.m.includes("W32"));
});

test("S4 review: a good week goes on without a check-in, one missed run changes nothing, repeated gaps reduce", async () => {
  const w = world(); await w.create();
  const M1 = START, M2 = pekiAddDays(START, 7), M3 = pekiAddDays(START, 14), M4 = pekiAddDays(START, 21), next = (m) => { w.db.at = at(pekiAddDays(m, 7), "07:00"); };
  w.runWeek(M1); next(M1);
  const before = w.dev().weeks.find((x) => x.monday === M3).minutes, one = await w.call("development");
  assert.ok(one.status === "no_change" || one.development.decision.kind === "continue", JSON.stringify(one));
  // One easy run missed: the week still counts (at least 70 %), nothing is made up for.
  w.runWeek(M2, (i) => i === 0 ? 0 : 1); next(M2); await w.call("development");
  assert.ok(w.dev().weeks.find((x) => x.monday === M3).minutes >= before - 1);
  assert.equal(w.dev().ability.endurance.longestMinutes, Math.max(...w.db.activities.map((a) => Math.round(a.duration))), "only real runs are shown as ability");
  // Weeks with little more than half of the plan: less from now on, but no collapse.
  for (const m of [M3, M4, pekiAddDays(M4, 7)]) if (w.dev().decision.kind !== "reduce") { w.runWeek(m, () => 0.6); next(m); await w.call("development"); }
  assert.equal(w.dev().decision.kind, "reduce"); assert.deepEqual(w.dev().decision.reasons, ["REPEATED_INCOMPLETE"]);
  assert.ok(w.dev().weeks.find((x) => x.monday >= w.dev().decision.on && x.kind === "load").minutes < before);
  assert.ok(w.dev().anchor.week >= before * 0.55, "no collapse of the plan");
});

test("S4 review: three weeks with hardly any running are treated like a break, never better than none at all", async () => {
  const w = world(); await w.create(); w.runWeek(START); w.db.at = at(pekiAddDays(START, 7), "07:00"); await w.call("development");
  for (const i of [1, 2, 3]) { const m = pekiAddDays(START, 7 * i); w.db.activities.push({ ...run(pekiAddDays(m, 2), 25), id: "few-" + i }); }
  w.db.at = at(pekiAddDays(START, 28), "07:00"); await w.call("development", { breakReason: "everyday" });
  assert.deepEqual([w.dev().decision.kind, w.dev().decision.reasons], ["rebuild", ["HEALTHY_BREAK"]]);
  assert.ok(w.dev().weeks.find((x) => x.monday === pekiAddDays(START, 28)).minutes <= 150);
  assert.ok(w.dev().weeks.at(-3).minutes > 180, "and it leads back towards the earlier volume");
});

test("S4 break: the way back starts low and is slower after an illness or without a reason", async () => {
  const start = {};
  for (const [name, extra] of [["everyday", { breakReason: "everyday" }], ["illness", { breakReason: "illness", readiness: { recovery: "normal", complaints: "none" } }], ["none", {}]]) {
    const w = world(); await w.create(); w.runWeek(START);
    w.db.at = at(pekiAddDays(START, 28), "07:00");
    const body = await w.call("development", extra); assert.equal(body.status, "preview", JSON.stringify(body));
    assert.equal(w.dev().decision.kind, "rebuild"); assert.deepEqual(w.dev().decision.reasons, [name === "everyday" ? "HEALTHY_BREAK" : "CAREFUL_RETURN"]);
    const monday = pekiAddDays(START, 28); start[name] = planned(w.plan(), monday);
    assert.ok(workoutsOf(w.plan()).filter((u) => pekiMondayOf(u.date) === monday).every((u) => !u.scientific.qualityWorkSeconds), "no quality in the first week");
  }
  assert.ok(start.everyday <= 150 && start.illness < start.everyday && start.none === start.illness, JSON.stringify(start));
});

test("S4 validation: the server refuses growth, long runs and changes nobody earned", async () => {
  const w = world(); await w.create(); w.runWeek(START, () => 0.5); w.db.at = at(pekiAddDays(START, 7), "07:00");
  const previous = structuredClone(w.db.state), body = await w.call("development"); assert.equal(body.status, "preview", JSON.stringify(body));
  const next = w.db.state, today = pekiAddDays(START, 7), ctx = { ...b2Context(previous, w.db.activities, w.db.at), development: realLimits(previous.plan, w.db.activities, today) };
  const check = (change, context = ctx) => { const x = structuredClone(next); change(x.plan, x.plan.scientific.development); return serverValidateNext("revision", previous, x, today, [], context); };
  assert.equal(check(() => {}), null);
  assert.equal(check(() => {}, { ...ctx, development: undefined }), "dev_locked");
  const load = (d) => d.weeks.find((x) => x.monday >= today && x.kind === "load");
  assert.match(String(check((_p, d) => { load(d).minutes += 80; })), /^dev_/);
  assert.match(String(check((_p, d) => { load(d).long += 40; })), /^dev_/);
  assert.match(String(check((_p, d) => { d.anchor.week += 100; load(d).minutes += 80; })), /^dev_/, "a raised anchor does not help either");
  assert.match(String(check((p) => { p.weeks[0].workouts[0].title += "!"; })), /protected_workout_changed|dev_past_changed/);
  assert.equal(check((_p, d) => { d.weeks[0].minutes -= 10; }), "dev_past_changed");
  assert.equal(check((_p, d) => { d.planStart = "2026-01-05"; }), "dev_metadata_changed");
  assert.match(String(check((p) => { const u = workoutsOf(p).find((x) => x.date > today && x.scientific.templateId === "W05"); const t = variant("W33", "w5_e80_c5", "s4-draft-1+dev-1"); Object.assign(u.scientific, { templateId: "W33", variant: "w5_e80_c5", templateVersion: "s4-draft-1+dev-1", segments: t.segments, durationSeconds: totalSeconds(t.segments) }); u.durationMinutes = 90; })), /./, "a longer unit than its week allows");
  // Another confirmed change never touches the development state.
  const other = structuredClone(next); other.plan.adjustments.at(-1).id = "peki-revision:req-x"; assert.ok(serverValidateNext("revision", previous, other, today, [], ctx));
});

test("S4 reference: what was not run never counts as run", async () => {
  const w = world({ activities: weeks(6) }); await w.create();
  const today = pekiAddDays(START, 7), week = planned(w.plan(), START);
  const none = developmentReference(w.plan(), [], today); assert.deepEqual([none.week, none.long], [0, 0]);
  const half = developmentReference(w.plan(), [{ day: START, minutes: week * 0.5 }], today); assert.equal(half.week, week * 0.5);
  assert.ok(developmentReference(w.plan(), [{ day: START, minutes: week * 0.8 }], today).week <= w.dev().weeks[0].minutes, "a counted week is never more than its target");
});

test("S4 paces stay stable in a well-run plan: planned easy running never makes the runner slower on paper", async () => {
  for (const key of ["HM-Freizeit", "M-Erfahren", "10k-Anfaenger", "O-M-Erfahren-Dok"]) {
    const { weeks } = await simulate(key, "gut"), pace = weeks.filter((w) => w.km).map((w) => w.plan / w.km);
    for (const [i, p] of pace.entries()) { if (i) assert.ok(Math.abs(p / pace[i - 1] - 1) < 0.06, `${key} week ${i}: ${pace[i - 1].toFixed(2)} → ${p.toFixed(2)}`); assert.ok(p < pace[0] * 1.05, key); }
  }
  // Slower for good: only a clear difference changes the easy range; an easy pace never replaces a performance.
  const base = { goalKm: 10, today: START, performances: [], runs: [], category: "E" }, first = trainingPacing({ ...base, observedEasy: 400 });
  const same = (x) => assert.ok(x.zones.easy.min === first.zones.easy.min && Math.abs(x.zones.easy.max - first.zones.easy.max) <= 5, JSON.stringify(x.zones.easy));
  same(trainingPacing({ ...base, observedEasy: 415, previous: first }));
  same(trainingPacing({ ...base, previous: first })); // no observation in the last weeks
  assert.ok(trainingPacing({ ...base, observedEasy: 440, previous: first }).zones.easy.min > first.zones.easy.min);
  assert.equal(trainingPacing({ ...base, observedEasy: 300, performances: [{ distanceKm: 10, timeMinutes: 60, date: "2026-09-20", recorded: true, race: true }] }).source, "performance");
});

test("S4 without recorded history: experienced runners get no beginner plan, contradictions start careful", async () => {
  const course = {}; for (const k of ["O-M-Erfahren", "O-M-Erfahren-Dok", "O-M-OhneLeistung", "O-M-Anfaenger-Ehrgeiz", "O-M-Widerspruch"]) { course[k] = await simulate(k, "gut"); assert.deepEqual([course[k].error, course[k].violations], [undefined, []], k); }
  const peak = (k) => Math.max(...course[k].weeks.map((x) => x.plan)), long = (k) => Math.max(...course[k].weeks.map((x) => x.long));
  assert.ok(peak("O-M-Erfahren") >= peak("O-M-Erfahren-Dok") * 0.85 && long("O-M-Erfahren") >= long("O-M-Erfahren-Dok") * 0.85, "not clearly worse only for lack of digital proof");
  assert.deepEqual([course["O-M-Erfahren"].evidence, course["O-M-Erfahren-Dok"].evidence, course["O-M-Erfahren"].goal0.baseNow], ["self_reported", "recorded", "not_recorded"]);
  assert.deepEqual([course["O-M-OhneLeistung"].pacing.source, course["O-M-OhneLeistung"].pacing.test, course["O-M-OhneLeistung"].goal0.realism], ["effort", true, "not_assessable"]);
  assert.ok(peak("O-M-OhneLeistung") > 250);
  // An ambitious goal does not change what a beginner is given.
  assert.ok(course["O-M-Anfaenger-Ehrgeiz"].category === "I" && peak("O-M-Anfaenger-Ehrgeiz") < 160 && course["O-M-Anfaenger-Ehrgeiz"].goal0.basePlanned === "thin");
  assert.ok(course["O-M-Widerspruch"].notes.length >= 2 && peak("O-M-Widerspruch") < peak("O-M-Erfahren") * 0.7);
  assert.ok(Object.keys(OWN).length >= 10);
});

test("S4 courses: runners and behaviours stay inside every rule on the real server path", async () => {
  for (const [key, beh] of [["5k-Anfaenger", "gut"], ["5k-Erfahren", "schwankung"], ["10k-Freizeit", "verpasst"], ["HM-Freizeit", "pause"], ["M-Freizeit", "schlecht"], ["M-Erfahren", "schmerz"], ["M-Freizeit", "krank"], ["HM-Freizeit", "ohneRueckmeldung"], ["O-5k-Neustart", "gut"]]) {
    const r = await simulate(key, beh); assert.equal(r.error, undefined, key); assert.deepEqual(r.violations, [], key + " " + beh);
  }
});

test("S4 texts: every name and purpose of the library has its German text on the page", async () => {
  const { localizePekiWorkoutText } = await import("../src/i18n/pekiCopy.ts"), { TEMPLATES } = await import("../shared/domain/peki/scientific/library.ts");
  for (const x of [...TEMPLATES, ...DEVELOPMENT_TEMPLATES]) for (const text of [x.name, x.purpose]) { const own = localizePekiWorkoutText(text.en, "de"); assert.ok(own === text.de || (own !== text.en && !/\b(run|with|and|the|easy)\b/i.test(own)), own); assert.equal(localizePekiWorkoutText(text.en, "en"), text.en); }
});
