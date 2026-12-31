// Training view: structure, instructions, week overview and plan changes in DE and EN. Synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { generatePekiPlan } from "../shared/domain/peki/pekiEngine.ts";
import { generateScientificPlan } from "../shared/domain/peki/scientific/planner.ts";
import { TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { estimateSegments, planEstimate, planPaceTable } from "../shared/domain/peki/scientific/trainingPace.ts";
import { loadTrainingView, textOf } from "./support/trainingViewRender.mjs";
import { PACES, SESSIONS, unit } from "./support/trainingViewFixtures.mjs";

const view = await loadTrainingView();
const known = (w) => view.workoutStructure(w, { paces: PACES, estimates: PACES });
const show = (w, options = { paces: PACES, estimates: PACES }, locale) => textOf(view.structureHtml({ structure: view.workoutStructure(w, options) }, locale));
const freeze = (x) => { if (x && typeof x === "object" && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };
const legacyPlan = (extra = {}) => generatePekiPlan({ eventName: "Test", eventDate: "2027-06-06", distanceKm: 21.0975, currentWeeklyKm: 30, recentLongestKm: 14, experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], recentConsistencyWeeks: 12, recoveryBaseline: "normal", today: "2027-03-01", ...extra });
const runs = Array.from({ length: 14 }, (_, i) => ({ id: "r" + i, type: "running", date: new Date(Date.UTC(2027, 1, 1 + i * 2, 7)).toISOString(), duration: i % 3 ? 45 : 80, distance: i % 3 ? 7.5 : 13, source: "screenshot", validationStatus: "user_confirmed", xp: 0 }));
const sciPlan = (development, extra = {}) => {
  const result = generateScientificPlan({ profile: { eventName: "Test", eventDate: "2027-06-20", distanceKm: 42.195, experience: "experienced", trainingDays: [0, 2, 3, 5], longRunDay: 0, currentWeeklyKm: 40, recentLongestKm: 18, trainingYears: 5, raceExperience: "hm",
    performanceResults: [{ distanceKm: 21.0975, timeMinutes: 122, date: "2027-02-10", kind: "race_best", source: "self_reported" }], ...extra }, activities: runs, now: "2027-03-01T08:00:00.000Z", context: TEST_ONLY_CONTEXT, planId: "00000000-0000-4000-8000-0000000000aa", ...(development ? { development: { history: runs } } : {}) });
  assert.equal(result.status, "planCandidate");
  return result.plan;
};

test("every session: all blocks shown once, widths on one basis, sums equal the stored session", () => {
  for (const [name, w] of Object.entries(SESSIONS)) {
    const s = known(w);
    if (name === "race") { assert.equal(s.basis, "distance"); assert.deepEqual(s.distance, { km: 10, estimated: false }); continue; }
    assert.equal(s.blocks.length, w.scientific.segments.length, name);
    assert.equal(s.groups.reduce((n, g) => n + g.count + (g.recover?.count ?? 0), 0), s.blocks.length, `${name}: grouping loses no block`);
    assert.equal(s.blocks.reduce((n, b) => n + view.blockWidth(b, s.basis), 0), w.scientific.durationSeconds, `${name}: width = seconds`);
    assert.equal(s.sections.reduce((n, x) => n + x.seconds, 0), w.scientific.durationSeconds, `${name}: parts add up`);
    assert.equal(s.distance.km, estimateSegments(PACES, w.scientific.templateId, w.scientific.segments).km, `${name}: same estimate as the plan`);
    assert.equal(s.distance.estimated, true, name);
    for (const b of s.blocks) assert.ok(view.blockHeight(b) >= 20 && view.blockHeight(b) <= 100, name);
  }
});

const EXPECT = {
  easy: ["easy", /Einlaufen 5 min .*Locker laufen 30 min .*Auslaufen 5 min/, /unterhalten/], recovery: ["recovery", /Sehr locker laufen 10 min/, /bewusst langsam/], long: ["long", /Locker laufen 1 h 10 min/, /Ausdauerbelastung gleichmässig/],
  "5x400": ["intervals", /5 × 400 m schnell, kontrolliert .*4:30 min\/km · RPE 7–8 · je ≈ 1:48 min .*Pause: 4 × 200 m \(≈ 1:30 min\) locker/, /Distanz der Wiederholungen/], "8x400": ["intervals", /8 × 400 m .*Pause: 7 × 200 m/, /möglichst gleichmässig/],
  "4x800": ["intervals", /4 × 800 m .*je ≈ 3:42 min .*Pause: 3 × 400 m/, /Distanz der Wiederholungen/], "3x3min": ["threshold", /3 × 3 min Schwelle .*Pause: 2 × 2 min/, /Massgebend ist die Zeit/],
  "2x12min": ["threshold", /2 × 12 min Schwelle .*Pause: 1 × 3 min/, /kontrolliert und gleichmässig/], tempo25: ["tempo", /Zügig 25 min/, /ohne Pause/],
  fartlek: ["fartlek", /5 Abschnitte schnell, kontrolliert 1 min · 2 min · 3 min · 2 min · 1 min .*Pause: 4 × 1:30 min/, /nach Gefühl.*nur eine Orientierung/], longMarathon: ["longFast", /Locker laufen 40 min .*2 × 15 min Wettkampftempo .*Pause: 1 × 5 min .*Locker laufen 20 min/, /nur die schnelleren Abschnitte/],
  strides: ["strides", /4 × 20 s Steigerung/, /ohne zu sprinten/], racePace: ["racePace", /3 × 10 min Wettkampftempo/, /nicht schneller/], progression: ["progression", /Gleichmässig zügig 10 min .*Schwelle 8 min/, /Beginne locker/],
  walkRun: ["walkRun", /5 × 1 min laufen .*Gehpause: 5 × 2 min/, /Gehpausen gehören/], race: ["race", /Wettkampf 10 km/, /Veranstalters/],
};
test("each kind of session: structure, recoveries, targets and its own instruction (German)", () => {
  for (const [name, [type, structure, instruction]] of Object.entries(EXPECT)) {
    const s = known(SESSIONS[name]), text = show(SESSIONS[name]);
    assert.equal(s.type, type, name); assert.match(text, structure, name); assert.match(text, instruction, name);
  }
});
test("English: no German text, no missing placeholder; both languages have the same complete texts", () => {
  const { "de-CH": de, en } = view.pekiTrainingCopy;
  assert.deepEqual(Object.keys(de).sort(), Object.keys(en).sort());
  for (const key of Object.keys(de)) { assert.ok(de[key].trim() && en[key].trim(), key); assert.deepEqual([...de[key].matchAll(/\{\w+\}/g)].map(String).sort(), [...en[key].matchAll(/\{\w+\}/g)].map(String).sort(), key); assert.doesNotMatch(de[key], /ß/, key); }
  for (const [name, w] of Object.entries(SESSIONS)) for (const locale of ["de-CH", "en"]) {
    const text = show(w, undefined, locale);
    assert.doesNotMatch(text, /\{|undefined|NaN|null/, `${name} ${locale}`);
    if (locale === "en") assert.doesNotMatch(text, /Einlaufen|Pause:|locker|Schätzung|Vorgabe|laufen/i, name);
  }
  assert.match(show(SESSIONS["5x400"], undefined, "en"), /Warm-up 12 min .*5 × 400 m fast, controlled .*Recovery: 4 × 200 m/);
});
test("instructions contain no medical advice, promise or own number", () => {
  const { "de-CH": de, en } = view.pekiTrainingCopy;
  for (const key of ["easy", "recovery", "long", "longFast", "intervals", "fartlek", "threshold", "tempo", "racePace", "strides", "progression", "walkRun", "controlled", "raceDay", "rest"]) for (const text of [de[key], en[key]])
    assert.doesNotMatch(text, /\d|Schmerz|pain|Verletz|injur|gesund|health|garant|guarant|Arzt|doctor|medizin|medical/i, key);
});
test("target and estimate: time sessions, distance repetitions, missing pace and missing distance", () => {
  const timed = known(SESSIONS["3x3min"]), byDistance = known(SESSIONS["5x400"]);
  assert.deepEqual([timed.guide, timed.duration.estimated, timed.timeEstimated], ["time", false, false]);
  assert.deepEqual([byDistance.guide, byDistance.duration.estimated, byDistance.timeEstimated], ["repetitions", true, true]);
  assert.match(show(SESSIONS["3x3min"]), /Gesamtdauer 33 min Vorgabe .*Gesamtdistanz ≈ [\d.]+ km Schätzung/);
  assert.match(show(SESSIONS["5x400"]), /Gesamtdauer ≈ 37 min Schätzung/);
  // No pace and no distance basis: effort only, nothing invented.
  const bare = show(SESSIONS["2x12min"], {});
  assert.match(bare, /RPE 6–7/); assert.match(bare, /Noch nicht schätzbar/); assert.match(bare, /Eine verlässliche Pace gibt es noch nicht/);
  assert.doesNotMatch(bare, /min\/km|≈/);
  assert.match(show(SESSIONS.easy, { estimates: { ...PACES, rough: true } }), /grobe Schätzung/);
  const band = { ...SESSIONS.easy, scientific: { ...SESSIONS.easy.scientific, distanceBandKm: { min: 5.5, max: 6.2 }, paceBand: { min: 380, max: 420, source: "observed_easy", zone: "easy" } } };
  const s = view.workoutStructure(band);
  assert.deepEqual(s.blocks.map((b) => Boolean(b.pace)), [false, true, false], "the stored range belongs to the easy main part only");
  assert.match(show(band, {}), /≈ 5\.5–6\.2 km Schätzung/);
});

test("plans of the earlier engine: known description, whole runs, race and beginners' run-walk", () => {
  const plan = freeze(legacyPlan()), all = plan.weeks.flatMap((w) => w.workouts), of = (kind) => all.find((w) => w.kind === kind);
  const quality = view.workoutStructure(of("quality"));
  assert.equal(quality.source, "text");
  assert.deepEqual(quality.groups.map((g) => [g.block.role, g.count]), [["warmup", 1], ["work", 3], ["cooldown", 1]]);
  assert.deepEqual(quality.duration, { minutes: 41, maxMinutes: 46, estimated: true });
  assert.deepEqual(quality.distance, { km: Math.floor(of("quality").distanceKm * 2 + 0.5) / 2, estimated: false });
  assert.match(show(of("quality"), {}), /Einlaufen 10–15 min .*3 × 5 min kontrolliert zügig .*Pause: 2 × 3 min .*Gesamtdistanz [\d.]+ km Vorgabe/);
  for (const kind of ["easy", "long"]) { const s = view.workoutStructure(of(kind)); assert.deepEqual([s.source, s.basis, s.blocks.length, s.duration, s.guide], ["total", "distance", 1, null, "distance"]); assert.match(show(of(kind), {}), /Hängt von deinem Tempo ab/); }
  assert.equal(view.workoutStructure(of("race")).distance.km, 21.0975);
  const beginner = legacyPlan({ currentWeeklyKm: 0, recentLongestKm: 0, experience: "beginner", trainingDays: [1, 3, 6] }).weeks.flatMap((w) => w.workouts).find((w) => w.runWalkIntervals);
  const s = view.workoutStructure(beginner);
  assert.deepEqual([s.type, s.distance, s.basis, s.duration.estimated], ["walkRun", null, "time", false]);
  // Adjusted by the earlier engine: the lowered effort wins over the described intervals.
  const adapted = { ...of("quality"), effort: "Easy conversational effort; defer quality work." }, a = view.workoutStructure(adapted);
  assert.deepEqual([a.type, a.adapted, a.blocks.some((b) => b.role === "work")], ["easy", true, false]);
  assert.match(textOf(view.structureHtml({ structure: a, original: "X" })), /wurde angepasst.*Ursprünglicher Aufbau: X/);
  const rest = view.workoutStructure({ ...of("quality"), distanceKm: 0, effort: "Rest and reassess; no diagnosis." });
  assert.deepEqual([rest.type, rest.blocks.length], ["rest", 0]);
  const unknown = view.workoutStructure({ ...of("quality"), structure: "Something else" });
  assert.deepEqual([unknown.source, unknown.blocks.length], ["total", 1], "an unknown description is never interpreted");
});

test("complete plans of every engine render in both languages and stay byte-identical", () => {
  for (const plan of [legacyPlan(), sciPlan(false), sciPlan(true), sciPlan(true, { performanceResults: [] })]) {
    const before = JSON.stringify(plan); freeze(plan);
    const table = plan.scientific ? planPaceTable(plan) : undefined, estimate = planEstimate(plan);
    for (const week of plan.weeks) {
      const o = view.weekOverview(week, { estimate, activities: runs });
      for (const w of week.workouts) {
        const s = view.workoutStructure(w, { paces: table, estimates: table });
        if (estimate?.unit(w)) assert.equal(s.distance.km, estimate.unit(w).km);
        for (const locale of ["de-CH", "en"]) assert.doesNotMatch(textOf(view.structureHtml({ structure: s }, locale)), /\{|undefined|NaN/);
      }
      if (estimate && o.km) assert.equal(o.km.value, estimate.week(week).km, "the week shows the existing estimate");
      for (const locale of ["de-CH", "en"]) assert.doesNotMatch(textOf(view.weekHtml({ week: o }, locale)), /\{|undefined|NaN/);
    }
    assert.equal(JSON.stringify(plan), before);
  }
});

test("week: planned, estimated, done and really run stay apart", () => {
  const plan = sciPlan(true), week = structuredClone(plan.weeks.find((w) => w.workouts.length >= 4)), estimate = planEstimate(plan);
  Object.assign(week.workouts[0], { status: "completed", linkedActivityId: "run-1" }); Object.assign(week.workouts[1], { status: "completed" }); Object.assign(week.workouts[2], { status: "missed" });
  const activities = [{ id: "run-1", type: "running", date: week.workouts[0].date, duration: 47, distance: 8.2, xp: 0, source: "manual" }];
  const o = view.weekOverview(week, { estimate, activities });
  assert.deepEqual([o.units, o.completed, o.missed, o.unlinked, o.actual], [week.workouts.length, 2, 1, 1, { runs: 1, minutes: 47, km: 8.2 }]);
  const text = textOf(view.weekHtml({ week: o }));
  assert.match(text, new RegExp(`Geplant ${o.units} Einheiten · .* min Geschätzt ≈ [\\d.]+ km Erledigt 2 von ${o.units} · 1 verpasst Gelaufen 47 min · 8.2 km · 1 erledigte ohne verknüpften Lauf Langer Lauf`));
  // A preview or simulation is never presented as training that took place.
  assert.doesNotMatch(textOf(view.weekHtml({ week: o, preview: true })), /Erledigt|Gelaufen|verpasst/);
  assert.match(textOf(view.actualHtml({ workout: week.workouts[0], activities })), /Tatsächlich gelaufen: 47 min · 8.2 km/);
  assert.match(textOf(view.actualHtml({ workout: week.workouts[1], activities })), /ohne verknüpften Lauf/);
  assert.equal(view.actualHtml({ workout: week.workouts[2], activities }), "");
});
test("week: recovery week, taper and race day come from the plan of each engine", () => {
  for (const plan of [legacyPlan(), sciPlan(false), sciPlan(true)]) {
    const weeks = plan.weeks.map((w) => view.weekOverview(w)), text = weeks.map((o) => textOf(view.weekHtml({ week: o }))).join("\n");
    assert.match(text, /Regenerationswoche/); assert.match(text, /Tapering/); assert.equal(weeks.filter((o) => o.raceDate).length, 1); assert.match(text, /Wettkampf am So/);
    assert.equal(weeks.filter((o) => o.recovery).length, plan.weeks.filter((w) => w.scientific ? w.scientific.deload : w.objective.startsWith("Recovery week")).length);
  }
  const legacy = view.weekOverview(legacyPlan().weeks[2]);
  assert.equal(legacy.km.estimated, false, "kilometres are the target of the earlier plans"); assert.equal(legacy.minutes, null);
});

test("plan changes: what, why, which session, before and after – only stored values", () => {
  const plan = legacyPlan(), w = plan.weeks[2].workouts.find((x) => x.kind === "quality");
  const event = { id: "e1", action: "reduce_effort", reason_key: "Repeated high effort or very tired recovery was reported.", applied_at: "2027-03-02T08:00:00.000Z", data_basis_keys: [], heuristic_keys: [], evidence_claim_ids: [], reverted_at: null,
    before_snapshot: { date: w.date, distanceKm: 8, effort: w.effort }, after_snapshot: { date: w.date, distanceKm: 6.8, effort: "Easy conversational effort; defer quality work." } };
  const text = textOf(view.changeHtml({ plan, events: [event], legacyAdaptable: true, undoablePlanCheck: null }));
  assert.match(text, /Grund: /); assert.match(text, /Betroffene Einheiten Kontrollierte Tempoeinheit · /); assert.match(text, /Distanz Bisher 8 km → Neu 7 km/); assert.match(text, /Anstrengung Bisher Kontrolliert, RPE 6–7.* → Neu Lockeres Gesprächstempo/);
  assert.doesNotMatch(text, /Tag Bisher/, "an unchanged day is not listed");
  const a = unit("W09", "90", { id: "u1" }), b = unit("W09", "80", { id: "u1" }), gone = unit("W13", "3x3", { id: "u2", date: "2027-03-04" });
  const entry = { id: "peki-revision:x", createdAt: "2027-03-03T08:00:00.000Z", reason: "Confirmed scientific revision 1 (RECOVERY_REDUCE).", change: JSON.stringify({ revision: 1, before: [a, gone], after: [b] }) };
  const revised = { plan: { ...plan, adjustments: [entry] }, events: [], legacyAdaptable: false, undoablePlanCheck: null };
  const de = textOf(view.changeHtml(revised)), en = textOf(view.changeHtml(revised, "en"));
  assert.match(de, /Langer Lauf · .*Dauer Bisher 1 h 30 min → Neu 1 h 20 min .*Distanz Bisher ≈ /); assert.match(de, /Schwellenintervalle · .* entfällt/);
  assert.match(en, /Long run · .*Time Before 1 h 30 min → Now 1 h 20 min/); assert.match(en, /Threshold intervals · .* removed/);
  // Nothing stored about single sessions: no session is made up.
  const empty = { ...entry, change: JSON.stringify({ before: [{}], after: [{}] }) };
  assert.deepEqual(view.changeOf({ ...revised, plan: { ...plan, adjustments: [empty] } }).units, []);
});
