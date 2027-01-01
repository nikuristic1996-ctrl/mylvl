// Evaluation of quality sessions that were really run (stage 4, locked in production). Synthetic data only.
// Scenarios A–P: first the evidence of one session, then its effect on whole courses over the real server path.
import test from "node:test";
import assert from "node:assert/strict";
import { DEVELOPMENT_DRAFT, STAGE4_DOCUMENTED_APPROVALS } from "../shared/domain/peki/scientific/development.ts";
import { developmentSegments } from "../shared/domain/peki/scientific/developmentLibrary.ts";
import { ladderOf } from "../shared/domain/peki/scientific/developmentPlan.ts";
import { reviewDevelopment } from "../shared/domain/peki/scientific/developmentReview.ts";
import { validateScientificDocument } from "../shared/domain/peki/scientific/planDocument.ts";
import { plannedWork, qualityAnswerOk, qualityBasis, qualityReasons, qualityResult, readSections, zoneOfKey } from "../shared/domain/peki/scientific/qualityEvidence.ts";
import { workoutsOf } from "../shared/domain/peki/scientific/revision.ts";
import { serverDevelopmentOpen } from "../shared/domain/peki/scientific/server.ts";
import { pekiAddDays } from "../shared/domain/peki/pekiRunEligibility.ts";
import { BAD, course, GOOD, PAIN } from "./support/pekiCourse.mjs";
import { scenarios } from "./support/pekiQualityScenarios.mjs";

const sum = (v) => v.reduce((a, b) => a + b, 0), DAY = "2027-02-02", BAND = { min: 300, max: 320 };
const I3 = "w12_3x180sF.120_c10", D5 = "w12_5x400m126F.400m190_c10", T3 = "w12_3x360sT.120_c10", U20 = "w12_U20_c10";
/** One planned session with an answer; `extra` minutes make the run longer than planned (null = no run). */
function unit(id, key, quality, { feeling = GOOD, date = DAY, paceBand = BAND } = {}) {
  const segments = developmentSegments(id, key), work = segments.filter((s) => s.part === "work");
  return { id: "u-" + date, date, week: 1, kind: "intervals", status: "completed", linkedActivityId: "r-" + date, ...(feeling ? { feedback: { ...feeling, savedAt: date + "T08:00:00.000Z", ...(quality ? { quality } : {}) } } : {}),
    scientific: { templateId: id, variant: key, segments, durationSeconds: sum(segments.map((s) => s.seconds)), qualityWorkSeconds: sum(work.map((s) => s.seconds)), paceBand } };
}
const runOf = (u, extra = 0, km) => ({ id: u.linkedActivityId, day: u.date, minutes: u.scientific.durationSeconds / 60 + extra, ...(km ? { km } : {}) });
const judge = (u, extra = 0, more = {}) => qualityResult({ unit: u, ...(extra === null ? {} : { run: runOf(u, extra, more.km) }), ...more });
/** Laps of a structured workout: warm-up, n × (work, recovery), cool-down. */
const laps = (n, seconds, rest, { pace = 310, warm = 720, cool = 600, step = true, trigger = "time" } = {}) => [
  { seconds: warm, meters: warm / 0.4, intensity: "warmup", trigger, ...(step ? { step: 0 } : {}) },
  ...Array.from({ length: n }, (_, i) => [{ seconds, meters: seconds * 1000 / pace, intensity: "active", trigger, ...(step ? { step: 1 } : {}) }, ...(i < n - 1 ? [{ seconds: rest, meters: rest / 0.42, intensity: "rest", trigger, ...(step ? { step: 2 } : {}) }] : [])]).flat(),
  { seconds: cool, meters: cool / 0.4, intensity: "cooldown", trigger, ...(step ? { step: 3 } : {}) }];
const minutesOf = (sections) => sum(sections.map((s) => s.seconds)) / 60;

test("A: 6 × 3 instead of 3 × 3 minutes is recognised as twice the work; once it changes nothing, repeated it carries the next step", () => {
  const a = judge(unit("W26", I3, { done: "different", reps: 6 }), 15);
  assert.deepEqual([a.plan.minutes, a.done.minutes, a.outcome, a.source, a.credit.minutes], [9, 18, "more", "reported", 18]);
  assert.deepEqual(qualityBasis([a]).zones.F.proven, undefined);
  assert.equal(qualityBasis([a]).lift.fast, 0);
  const b = judge(unit("W26", I3, { done: "different", reps: 5 }, { date: "2027-02-16" }), 10), two = qualityBasis([a, b]);
  assert.deepEqual([two.zones.F.proven, two.lift.fast], [{ minutes: 15, each: 180 }, 1], "the smaller of the two counts, and only one step is gained");
});
test("B, C: more repetitions and longer repetitions are told apart", () => {
  const b = judge(unit("W25", D5, { done: "different", reps: 8 }), 16), c = judge(unit("W25", D5, { done: "different", each: 600 }), 6);
  assert.deepEqual([b.done.reps, b.done.each, b.outcome, b.credit.each], [8, 400, "more", 126]);
  assert.deepEqual([c.done.reps, c.done.each, c.outcome, Math.round(c.credit.each)], [5, 600, "more", 189]);
  // Ten short repetitions instead of five long ones are something else, not more of the same.
  assert.equal(judge(unit("W25", D5, { done: "different", reps: 12, each: 200 }), 20).outcome, "as_planned");
});
test("D: faster repetitions count as done, never as more work and never as a new pace", () => {
  const d = [DAY, "2027-02-16"].map((date) => judge(unit("W25", D5, { done: "different", pace: "faster" }, { date })));
  assert.ok(d.every((x) => x.counts && x.outcome === "as_planned" && x.credit.minutes === x.plan.minutes));
  const units = new Map(d.map((x) => [x.id, unit("W25", D5, undefined, { date: x.day })]));
  assert.deepEqual(qualityReasons(d, new Map(), units, qualityBasis(d), "2027-02-17"), ["QUALITY_FASTER"]);
});
test("E, F: a longer run alone proves no fast work, with or without the answer 'as planned'", () => {
  const e = judge(unit("W26", I3, { done: "planned" }), 15), f = judge(unit("W26", I3), 15);
  assert.deepEqual([e.outcome, e.source, e.credit.minutes], ["as_planned", "reported", 9]);
  assert.deepEqual([f.outcome, f.source, f.credit.minutes, f.done], ["unknown", "assumed", 9, undefined]);
  const u = unit("W26", I3), said = (r, x) => qualityReasons([r], new Map([[r.id, runOf(x, 15)]]), new Map([[r.id, x]]), qualityBasis([r]), "2027-02-08");
  assert.deepEqual([said(e, unit("W26", I3, { done: "planned" })), said(f, u)], [[], ["QUALITY_NOT_KNOWN"]], "missing information is named, not guessed");
});
test("G: incomplete or slower sessions do not move the ladder; two in a row are one step back, one good session ends that", () => {
  const less = (date, q = { done: "different", reps: 2 }) => judge(unit("W26", I3, q, { date })), g = less(DAY), h = less("2027-02-16", { done: "different", pace: "slower" }), none = less("2027-02-23", { done: "none" });
  assert.deepEqual([g.outcome, g.counts, h.outcome, h.counts, none.done.minutes, none.counts], ["less", false, "as_planned", false, 0, false]);
  assert.equal(qualityBasis([g]).zones.F.back, undefined);
  assert.equal(qualityBasis([g, h]).zones.F.back, true);
  assert.equal(qualityBasis([g, h, less("2027-03-02", { done: "planned" })]).zones.F.back, undefined);
  assert.equal(qualityBasis([g, less("2027-02-16", undefined), h]).zones.F.back, true, "an unanswered session in between proves nothing");
});
test("H, I, J: strained or painful sessions carry nothing; a missing answer is neutral", () => {
  const more = { done: "different", reps: 5 };
  for (const feeling of [BAD, PAIN]) { const h = judge(unit("W26", I3, more, { feeling }), 10); assert.deepEqual([h.tolerance, h.counts, h.credit.minutes], ["negative", false, 0]); }
  const j = judge(unit("W26", I3, more), 10); assert.deepEqual([j.tolerance, j.credit.minutes], ["positive", 15]);
  // Without any feedback only recorded sections can say what was run.
  const sections = laps(5, 180, 120), i = judge(unit("W26", I3, undefined, { feeling: null }), minutesOf(sections) - 35, { sections });
  assert.deepEqual([i.tolerance, i.source, i.outcome, i.credit.minutes], ["unknown", "recorded", "more", 15]);
});
test("K: answer and recording disagree, or the answer does not fit the run: the smaller value counts", () => {
  const sections = laps(3, 180, 120), k = judge(unit("W26", I3, { done: "different", reps: 6 }), 0, { sections });
  assert.ok(k.notes.includes("CONFLICT")); assert.deepEqual([k.source, k.done.reps, k.credit.minutes], ["recorded", 3, 9]);
  const short = judge(unit("W26", I3, { done: "different", reps: 6 }), 0), far = judge(unit("W25", D5, { done: "different", reps: 10 }), 30, { km: 3.5 }), lost = judge(unit("W26", I3, { done: "different", reps: 6 }), null);
  assert.deepEqual([short.notes, short.outcome, short.credit.minutes], [["IMPLAUSIBLE"], "unknown", 9], "twice the work needs a longer run");
  assert.deepEqual([far.notes, lost.notes, lost.credit.minutes], [["IMPLAUSIBLE"], ["NO_RUN"], 9]);
  // Fewer repetitions are believed: nobody gains by reporting them.
  assert.equal(judge(unit("W26", I3, { done: "different", reps: 2 }), null).outcome, "less");
});
/** Answer against recording, planned 3 × 180 s. */
const versus = (quality, reps, { seconds = 180, rest = 120, ...opts } = {}) => { const s = laps(reps, seconds, rest, opts); return judge(unit("W26", I3, quality), minutesOf(s) - minutesOf(laps(3, 180, 120)), { sections: s }); };
const told = (reps, pace, each) => ({ done: "different", reps, ...(pace ? { pace } : {}), ...(each ? { each } : {}) });
test("K2: an answer and a recording that are both above the plan but differ are a conflict; the larger value proves nothing", () => {
  // Planned 3 × 180 s, answered 5, recorded 8 – and the other way round.
  for (const [mine, seen] of [[5, 8], [8, 5]]) {
    const r = versus(told(mine, "planned"), seen);
    assert.deepEqual([r.done.reps, r.notes, r.outcome, r.credit.minutes], [5, ["CONFLICT"], "as_planned", 9], `answered ${mine}, recorded ${seen}`);
    const twice = [r, { ...r, id: "again", day: "2027-02-16" }]; assert.deepEqual([qualityBasis(twice).zones.F.proven, qualityBasis(twice).lift], [undefined, {}]);
  }
  for (const pace of [undefined, "planned"]) { const agreed = versus(told(8, pace), 8); assert.deepEqual([agreed.done.reps, agreed.notes, agreed.credit.minutes], [8, [], 24]); }
});
test("K3: a pace that was given and contradicts the recording is a conflict; a missing one contradicts nothing", () => {
  const see = (r) => [r.outcome, r.notes.join(), r.credit.minutes, r.done.pace], FAST = { pace: 270 }, SLOW = { pace: 350 };
  assert.deepEqual(see(versus(told(6, "planned"), 6, FAST)), ["as_planned", "CONFLICT", 9, "planned"], "the case of the review of PR 102");
  assert.deepEqual(see(versus(told(6, "faster"), 6)), ["as_planned", "CONFLICT", 9, "planned"]);
  assert.deepEqual(see(versus(told(6, "planned"), 6, SLOW)), ["as_planned", "CONFLICT", 0, "slower"]);
  assert.deepEqual(see(versus(told(6, "slower"), 6)), ["as_planned", "CONFLICT", 0, "slower"], "nobody gains by reporting less: it is believed");
  assert.deepEqual([see(versus(told(6), 6)), see(versus(told(6), 6, FAST))], [["more", "", 18, "planned"], ["more", "", 18, "faster"]], "no pace given");
  assert.deepEqual([see(versus(told(6, "faster"), 6, FAST)), see(versus(told(6), 6, SLOW))], [["more", "", 18, "faster"], ["more", "", 0, "slower"]], "both agree, or only the watch knows");
  // Without a pace range or without clear sections nothing objective speaks about the pace.
  const s = laps(6, 180, 120, FAST), blind = judge(unit("W26", I3, told(6, "planned"), { paceBand: null }), 15, { sections: s }); assert.deepEqual([blind.notes, blind.credit.minutes], [[], 18]);
  const auto = judge(unit("W26", I3, told(6, "planned")), 15, { sections: Array.from({ length: 10 }, () => ({ seconds: 300, trigger: "distance" })) }); assert.deepEqual([auto.notes, auto.source, auto.credit.minutes], [["AUTO_LAPS"], "reported", 18]);
});
test("K4: normal differences of a measurement are no conflict", () => {
  const ok = (r, minutes, note) => assert.deepEqual([r.notes, r.credit.minutes], [[], minutes], note);
  for (const pace of [297, 300, 310, 320, 330]) ok(versus(told(6, "planned"), 6, { pace }), 18, `${pace} s/km counts as planned`);
  ok(versus(told(6, "faster"), 6, { pace: 297 }), 18, "slightly faster than the range, and said so"); assert.ok(versus(told(6, "faster"), 6, { pace: 325 }).notes.includes("CONFLICT"), "the other side of the range");
  ok(versus(told(6, "planned", 180), 6, { seconds: 185 }), 18); ok(versus(told(6, "planned", 240), 6, { seconds: 250 }), 24, "the smaller of two close lengths");
  ok(versus(told(3, "planned", 200), 3, { seconds: 200 }), 9, "close to the plan is the plan");
  assert.equal(versus(told(6, "slower"), 6, { pace: 325 }).counts, false, "said slower, seen slightly slower");
});
test("K5: several differences at once, and recoveries that were longer", () => {
  for (const r of [versus(told(6, "planned"), 4, { seconds: 270 }), versus(told(4, "planned", 270), 6), versus(told(5, "planned"), 8, { pace: 270 }), versus(told(8, "faster", 240), 6, { rest: 200 })]) assert.deepEqual([r.notes.includes("CONFLICT"), r.outcome, r.credit.minutes, r.credit.each], [true, "as_planned", 9, 180]);
  assert.equal(versus(told(2, "planned"), 6, { pace: 270 }).outcome, "less", "fewer repetitions are believed");
  // The recording knows the recoveries, also where the length of the answer is the one that counts.
  const rest = versus(told(6, "planned", 240), 6, { seconds: 250, rest: 200 }); assert.deepEqual([rest.notes, rest.credit.minutes], [["LONGER_REST"], 9]);
  const mixed = versus(told(6, "planned"), 6, { rest: 200, pace: 270 }); assert.deepEqual([mixed.notes, mixed.credit.minutes], [["CONFLICT", "LONGER_REST"], 9]);
});
test("K6: ladders and fartleks with different parts never prove more than planned", () => {
  const key = "w12_L60-120-180-120-60G.90_c10", at = (q, sections) => judge(unit("W27", key, q), 10, sections ? { sections } : {}), plan = plannedWork(unit("W27", key));
  assert.equal(plan.uniform, false);
  for (const r of [at({ done: "different", reps: 9 }), at({ done: "different", reps: 5, each: 300 }), at({ done: "different", reps: 5, pace: "faster" })]) assert.deepEqual([r.outcome, r.credit.minutes], ["as_planned", plan.minutes]);
});
test("L: sections of a recording are read only when they are clear", () => {
  const u = unit("W26", I3), plan = plannedWork(u), read = (sections, minutes = minutesOf(sections), band = BAND) => readSections(sections, plan, { minutes }, band);
  assert.deepEqual([read(laps(5, 180, 120)).done.reps, read(laps(3, 182, 120)).done.each, read(laps(3, 240, 120)).done.each], [5, 180, 240]);
  assert.equal(read(laps(3, 180, 200)).done.longerRest, true);
  assert.deepEqual([read(laps(3, 180, 120, { pace: 270 })).done.pace, read(laps(3, 180, 120, { pace: 350 })).done.pace, read(laps(3, 180, 120)).done.pace], ["faster", "slower", "planned"]);
  const auto = Array.from({ length: 6 }, () => ({ seconds: 350, meters: 1000, intensity: "active", trigger: "distance" }));
  assert.equal(read(auto).note, "AUTO_LAPS");
  assert.equal(read(laps(3, 180, 120), 60).note, "SECTIONS_DO_NOT_FIT", "sections of another run");
  assert.equal(read([]).note, "SECTIONS_DO_NOT_FIT");
  assert.equal(read([{ seconds: 300 }, { seconds: Number.NaN }]).note, "SECTIONS_DO_NOT_FIT");
  const hand = laps(3, 180, 120, { step: false, trigger: "manual" }).map(({ intensity: _i, ...s }) => s);
  assert.equal(read(hand).done.reps, 3, "lap key with clearly separate paces");
  assert.equal(read(hand, undefined, null).note, "SECTIONS_UNCLEAR", "without a pace range nobody can tell fast from easy");
  const mixed = laps(3, 180, 120); mixed[3] = { ...mixed[3], seconds: 60 }; assert.equal(read(mixed).note, "SECTIONS_UNCLEAR", "one repetition was cut: no guess");
  assert.deepEqual(judge(unit("W26", I3), 0, { sections: auto }).notes, ["AUTO_LAPS"]);
});
test("N, O: one session is only named; easier weeks and strides carry nothing", () => {
  const more = { done: "different", reps: 5 }, n = judge(unit("W26", I3, more), 10), said = (r, today = "2027-02-08") => qualityReasons([r], new Map(), new Map(), qualityBasis([r]), today);
  assert.deepEqual([said(n), said(n, "2027-02-20")], [["QUALITY_MORE_ONCE"], []], "named in the week after it, not for ever");
  const o = judge(unit("W26", I3, more), 10, { protectedWeek: true }); assert.deepEqual([o.credit.minutes, said(o)], [9, ["QUALITY_MORE_PROTECTED"]]);
  const s = judge(unit("W34", "e15_4x15sS.75_e10", { done: "different", reps: 8 }), 6); assert.ok(s.credit.minutes <= s.plan.minutes); assert.deepEqual(said(s), []);
});
test("P: the same total time with another share of fast work is judged by the fast work", () => {
  const p = (reps) => judge(unit("W26", "w12_4x180sF.120_c10", { done: "different", reps }), 0);
  assert.deepEqual([p(2).outcome, p(4).outcome], ["less", "as_planned"]);
});
test("threshold, tempo, race pace, fartlek, build-up and long runs with faster parts; every step of every ladder can be judged", () => {
  assert.equal(judge(unit("W28", T3, { done: "different", each: 480 }), 6).done.minutes, 24);
  assert.equal(judge(unit("W29", U20, { done: "different", each: 1500 }), 5).done.minutes, 25);
  assert.equal(judge(unit("W30", "w5_e20_M10_T5_c5", { done: "different", reps: 1 })).outcome, "less");
  const ladder = judge(unit("W27", "w12_L60-120-180-120-60G.90_c10", { done: "different", reps: 5, pace: "faster" })); assert.deepEqual([ladder.outcome, ladder.counts], ["as_planned", true]);
  const pacing = { confidence: "current", zones: { easy: { min: 380, max: 430 }, steady: { min: 350, max: 375 }, tempo: { min: 325, max: 340 }, threshold: { min: 312, max: 325 }, interval: { min: 285, max: 300 }, recovery: { min: 420, max: 470 }, long: { min: 390, max: 440 } }, race: { band: { min: 330, max: 345 } } };
  for (const goal of ["5k", "10k", "hm", "m"]) for (const family of ["strides", "fartlek", "progression", "distance", "time", "threshold", "tempo", "race"]) for (const s of ladderOf(family, goal, "E", pacing)) {
    const plan = plannedWork(unit(s.id, s.key)); assert.ok(plan && plan.zone === zoneOfKey(s.key) && plan.minutes > 0, s.key);
    assert.equal(judge(unit(s.id, s.key, { done: "planned" })).counts, true);
  }
});
test("the answer is optional, checked strictly and belongs to quality sessions of a development plan only", async () => {
  for (const ok of [{ done: "planned" }, { done: "none" }, { done: "different", reps: 6, each: 180, pace: "faster" }]) assert.equal(qualityAnswerOk(ok), true);
  for (const bad of [null, [], {}, { done: "yes" }, { done: ["planned"] }, { done: "different", pace: ["faster"] }, { done: "planned", reps: 3 }, { done: "different", reps: 0 }, { done: "different", reps: 2.5 }, { done: "different", each: 5 }, { done: "different", pace: "fast" }, { done: "different", note: "x" }]) assert.equal(qualityAnswerOk(bad), false, JSON.stringify(bad));
  const { state } = await course("m", { ...scenarios({ GOOD, BAD, PAIN })["J more, well tolerated"](), weeks: 3 }), today = "2027-01-18", copy = (f) => { const s = structuredClone(state); f(s); return validateScientificDocument(s, today); };
  assert.equal(copy(() => {}), null); const easy = (s) => workoutsOf(s.plan).find((u) => u.feedback && !u.scientific.qualityWorkSeconds);
  assert.notEqual(copy((s) => { easy(s).feedback.quality = { done: "planned" }; }), null, "not in an easy run");
  assert.notEqual(copy((s) => { workoutsOf(s.plan).find((u) => u.feedback?.quality).feedback.quality.reps = 99; }), null);
  assert.notEqual(copy((s) => { delete s.plan.scientific.development; }), null);
});

// ---------------------------------------------------------------------------------------------------------------
// Whole courses: create, weekly review and plan check, preview and confirmation, exactly as in the app
// ---------------------------------------------------------------------------------------------------------------
const cache = new Map(), of = (runner, name) => { const key = runner + name; if (!cache.has(key)) cache.set(key, course(runner, { ...scenarios({ GOOD, BAD, PAIN })[name](), weeks: 18 })); return cache.get(key); };
const table = (c) => c.rows.map((r) => [Math.round(r.planned), r.quality.map((q) => q.key).join()]), work = (c) => sum(c.rows.map((r) => r.work)), minutes = (c) => sum(c.rows.map((r) => r.planned)), said = (c) => new Set(c.rows.flatMap((r) => r.reasons));
for (const runner of ["5k", "10k", "hm", "m"]) test(`courses ${runner}: without extra work nothing changes, extra work moves the ladder inside its limits, failures hold it back`, async () => {
  const base = await of(runner, "0 as planned");
  for (const same of ["0 as planned, answered", "D repeatedly faster", "N more, once", "K answer does not fit the run"]) assert.deepEqual(table(await of(runner, same)), table(base), same);
  // E and F differ only in what is known; the plan is the same and only the volume follows (rules of the extra running).
  const e = await of(runner, "E only cool-down longer"), f = await of(runner, "F longer, sections unknown");
  assert.deepEqual(table(e), table(f)); assert.ok(said(f).has("QUALITY_NOT_KNOWN") && !said(e).has("QUALITY_NOT_KNOWN")); assert.ok(!said(e).has("QUALITY_PROVEN"));
  for (const name of ["G repeatedly incomplete", "P same time, half of the work"]) { const g = await of(runner, name); assert.ok(work(g) < work(base), name); assert.ok(Math.abs(minutes(g) - minutes(base)) < minutes(base) * 0.01, "the volume stays"); assert.ok(said(g).has("QUALITY_INCOMPLETE")); }
  for (const name of ["H more, badly tolerated", "H more, pain"]) { const h = await of(runner, name); assert.ok(work(h) < work(base) && minutes(h) < minutes(base), name); assert.ok(said(h).has("QUALITY_NEGATIVE") && !said(h).has("QUALITY_PROVEN")); }
  for (const name of ["A repetitions doubled", "C repetitions half longer", "J more, well tolerated"]) {
    const c = await of(runner, name); assert.ok(said(c).has("QUALITY_MORE_ONCE"), name);
    // Never above the category limit, and never more than the existing step above what was planned or shown before.
    let best = 9; for (const r of c.rows) { for (const q of r.quality) assert.ok(q.work <= Math.min(30, best + 6) + 1e-6, `${name} ${q.key} after ${best}`); best = Math.max(best, ...r.quality.map((q) => q.work * (name.startsWith("A") ? 2 : 1.6))); }
  }
});
test("half marathon and marathon: repeated extra work brings harder sessions earlier, not more weekly volume; the reason is named", async () => {
  for (const runner of ["hm", "m"]) {
    const base = await of(runner, "0 as planned"), c = await of(runner, "C repetitions half longer"), first = c.rows.findIndex((r, i) => r.work > base.rows[i].work + 0.5);
    assert.ok(first > 0 && work(c) > work(base)); assert.ok(said(c).has("QUALITY_PROVEN"));
    const shown = c.rows.slice(0, first).filter((r) => r.quality.some((q) => q.work >= 4)).length; assert.ok(shown >= 2, "only after at least two sessions");
    for (let i = 0; i < first; i += 1) assert.equal(c.rows[i].quality.map((q) => q.key).join(), base.rows[i].quality.map((q) => q.key).join());
  }
});
test("O: extra work in deload weeks and the taper changes no session", async () => {
  for (const runner of ["hm", "m"]) assert.deepEqual((await of(runner, "O more, only in easier weeks")).rows.map((r) => r.quality.map((q) => q.key)), (await of(runner, "0 as planned")).rows.map((r) => r.quality.map((q) => q.key)));
});
test("M: a duplicate, a link that leads nowhere and one run for two sessions prove a session at most once", async () => {
  const { state } = await of("m", "J more, well tolerated"), units = workoutsOf(state.plan), linked = units.filter((u) => u.feedback?.quality?.reps), last = pekiAddDays("2026-12-28", 7 * 18);
  const runs = units.filter((u) => u.linkedActivityId).map((u) => ({ id: u.linkedActivityId, type: "running", date: u.date + "T05:00:00.000Z", duration: u.scientific.durationSeconds / 60 * 1.6, distance: Math.round(u.scientific.durationSeconds * 1.6 / 370 * 100) / 100, source: "screenshot", validationStatus: "user_confirmed" }));
  const review = (activities, change = () => {}) => { const s = structuredClone(state); change(workoutsOf(s.plan)); return reviewDevelopment({ state: s, activities, history: activities, now: last + "T07:00:00.000Z" }).results; };
  const clean = review(runs), more = (r) => r.filter((x) => x.outcome === "more").length; assert.ok(more(clean) >= 4);
  const twin = { ...runs.find((r) => r.id === linked[0].linkedActivityId), id: "twin", source: "garmin_personal", duration: runs.find((r) => r.id === linked[0].linkedActivityId).duration + 0.4 };
  assert.equal(more(review([...runs, twin])), more(clean), "the same run twice");
  const lost = review(runs, (list) => { list.find((u) => u.id === linked[0].id).linkedActivityId = "gone"; }).find((r) => r.id === linked[0].id); assert.deepEqual([lost.outcome, lost.notes], ["unknown", ["NO_RUN"]]);
  const shared = review(runs, (list) => { list.find((u) => u.id === linked[1].id).linkedActivityId = linked[0].linkedActivityId; }).find((r) => r.id === linked[1].id); assert.equal(shared.outcome, "unknown");
});
test("recorded sections reach the review through the same door, when an authorised source exists one day", async () => {
  const { state } = await of("m", "0 as planned"), units = workoutsOf(state.plan), last = pekiAddDays("2026-12-28", 7 * 18), u = units.filter((x) => x.linkedActivityId && plannedWork(x)?.zone === "T" && plannedWork(x).uniform).at(-1), p = plannedWork(u);
  const s = laps(p.reps + 1, p.seconds, p.rest), activities = [{ id: u.linkedActivityId, type: "running", date: u.date + "T05:00:00.000Z", duration: minutesOf(s), distance: 12, source: "screenshot", validationStatus: "user_confirmed" }];
  const r = (sections) => reviewDevelopment({ state, activities, history: activities, now: last + "T07:00:00.000Z", ...(sections ? { sections } : {}) }).results.find((x) => x.id === u.id);
  assert.deepEqual([r().source, r().outcome], ["assumed", "unknown"]);
  const got = r(new Map([[u.linkedActivityId, s]])); assert.deepEqual([got.source, got.outcome, got.done.reps], ["recorded", "more", p.reps + 1]);
});
for (const runner of ["5k", "10k", "hm", "m"]) test(`contradicting recordings carry nothing in a whole course, matching ones do (${runner})`, async () => {
  const { state } = await of(runner, "J more, well tolerated"), last = pekiAddDays("2026-12-28", 7 * 18), units = workoutsOf(state.plan).filter((u) => u.linkedActivityId && u.feedback?.quality?.reps && plannedWork(u)?.uniform);
  assert.ok(units.length >= 3);
  const review = (reps, pace) => {
    const sections = new Map(units.map((u) => { const p = plannedWork(u), band = u.scientific.paceBand; return [u.linkedActivityId, laps(reps(u.feedback.quality.reps), p.seconds, p.rest, { pace: band ? band[pace] * (pace === "min" ? 0.9 : 1) : 300 })]; }));
    const activities = units.map((u) => ({ id: u.linkedActivityId, type: "running", date: u.date + "T05:00:00.000Z", duration: minutesOf(sections.get(u.linkedActivityId)), distance: 10, source: "screenshot", validationStatus: "user_confirmed" }));
    const s = structuredClone(state); for (const u of workoutsOf(s.plan)) if (u.feedback?.quality?.reps) u.feedback.quality.pace = "planned";
    const r = reviewDevelopment({ state: s, activities, history: activities, now: last + "T07:00:00.000Z", sections }); const of = r.results.filter((x) => x.source === "recorded"); return { basis: qualityBasis(of), of };
  };
  const same = review((n) => n, "max"), more = review((n) => n + 3, "max"), faster = review((n) => n, "min");
  assert.ok(same.of.length >= 3 && Object.values(same.basis.zones).some((z) => z.proven) && same.of.every((x) => !x.notes.includes("CONFLICT")));
  for (const c of [more, faster]) { assert.ok(c.of.length >= 3 && c.of.every((x) => x.notes.includes("CONFLICT") && x.credit.minutes <= x.plan.minutes && x.outcome !== "more")); assert.ok(Object.values(c.basis.zones).every((z) => !z.proven)); assert.deepEqual(c.basis.lift, {}); }
});
test("stage 4 stays locked", () => {
  assert.equal(DEVELOPMENT_DRAFT.status, "draft"); assert.equal(STAGE4_DOCUMENTED_APPROVALS.size, 0); assert.equal(serverDevelopmentOpen({}), false);
});
