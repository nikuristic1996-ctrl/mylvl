// Running more than planned, stage 4 (development*.ts, locked in production) and the unchanged 1.x engine. Synthetic data only.
// Every course runs over the real server path (create, weekly review, plan check; preview and confirmation) and is compared
// with the same runner doing exactly the plan.
import test from "node:test";
import assert from "node:assert/strict";
import { DEVELOPMENT_DRAFT, S4_ALL_APPROVALS, STAGE4_DOCUMENTED_APPROVALS, assessAbility, developmentOpen, developmentReference, provenLoad, toleranceOf } from "../shared/domain/peki/scientific/development.ts";
import { SCIENTIFIC_ENGINE_VERSION, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { handleScientificAction, serverDevelopmentOpen } from "../shared/domain/peki/scientific/server.ts";
import { validateScientificDocument } from "../shared/domain/peki/scientific/planDocument.ts";
import { workoutsOf } from "../shared/domain/peki/scientific/revision.ts";
import { assessBasis, canonicalRuns } from "../shared/domain/peki/scientific/observation.ts";
import { coachAfterWorkout, generatePekiPlan } from "../shared/domain/peki/pekiEngine.ts";
import { volumeNoteMode } from "../shared/domain/peki/pekiVolumeCheck.ts";
import { pekiAddDays, pekiMondayOf } from "../shared/domain/peki/pekiRunEligibility.ts";
import { createScientificDb } from "./support/scientificDbFake.mjs";

const USER = "00000000-0000-4000-8000-0000000000e1", START = "2026-12-28", RACE = "2027-05-30", WEEKS = 12;
const at = (d, t = "07:00") => `${d}T${t}:00.000Z`, sum = (v) => v.reduce((a, b) => a + b, 0);
const context = () => ({ scientific: TEST_ONLY_CONTEXT, approvals: new Set(S4_ALL_APPROVALS) });
/** hm: about 31 km a week with easy runs of 6 to 7 km. m: about 47 km a week with a long run of 22 to 24 km. */
const RUNNERS = {
  hm: { km: 21.0975, pace: 360, shape: [36, 42, 36, 75], ref: [10, 52], self: { currentWeeklyKm: 31, recentLongestKm: 12.5, recentConsistencyWeeks: 20, trainingYears: 3 } },
  m: { km: 42.195, pace: 370, shape: [55, 50, 55, 135], ref: [21.0975, 110], self: { currentWeeklyKm: 47, recentLongestKm: 22, recentConsistencyWeeks: 30, trainingYears: 6 } },
};
const GOOD = { rpe: 4, recovery: "normal", pain: "none" }, BAD = { rpe: 7, recovery: "tired", pain: "none" }, PAIN = { rpe: 7, recovery: "tired", pain: "mild" };
/** share(week, unit, index) → part of the planned minutes really run (0 = missed); answer(...) → feedback or null (none given). */
async function course(runner, { share = () => 1, answer = () => GOOD } = {}) {
  const R = RUNNERS[runner];
  let state = null, links = [], n = 0;
  const activities = Array.from({ length: 10 }, (_, i) => R.shape.map((m, j) => run(`h${i}-${j}`, pekiAddDays(START, -7 * (10 - i) + [1, 2, 4, 6][j]), m))).flat();
  function run(id, day, minutes) { return { id, type: "running", date: at(day, "05:00"), duration: Math.round(minutes * 10) / 10, distance: Math.round(minutes * 6000 / R.pace) / 100, source: "screenshot", validationStatus: "user_confirmed" }; }
  const step = async (now, kind, extra = {}) => {
    const db = createScientificDb({ userId: USER, now: () => now, state, activities }); db.links = structuredClone(links); db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true);
    const requestId = "req-over-" + String(++n).padStart(6, "0"), call = (x) => handleScientificAction({ clientEngine: SCIENTIFIC_ENGINE_VERSION, requestId, ...x }, { ...db.deps(), developmentContext: context });
    const preview = await call({ action: "preview", kind, readiness: { recovery: "fresh", complaints: "none" }, ...extra });
    assert.equal(preview.body.error, undefined, "the server refuses nothing it planned itself: " + JSON.stringify(preview.body));
    if (preview.body.status !== "preview") return preview.body;
    const confirmed = await call({ action: "confirm" }); assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body)); state = db.state; return preview.body;
  };
  await step(at(START, "18:00"), "create", { profile: { eventName: "Synthetic", eventDate: RACE, distanceKm: R.km, experience: "experienced", trainingDays: [2, 3, 5, 0], longRunDay: 0, performanceResults: [{ distanceKm: R.ref[0], timeMinutes: R.ref[1], date: "2026-12-13", kind: "race_best", source: "self_reported" }], ...R.self } });
  const rows = [];
  for (let w = 1; w <= WEEKS; w += 1) {
    const monday = pekiAddDays(START, 7 * (w - 1)), own = workoutsOf(state.plan).filter((u) => u.scientific && u.kind !== "race" && pekiMondayOf(u.date) === monday), minutes = (u) => u.scientific.durationSeconds / 60;
    const row = { planned: sum(own.map(minutes)), long: Math.max(0, ...own.filter((u) => u.kind === "long").map(minutes)), work: sum(own.map((u) => u.scientific.qualityWorkSeconds)) / 60, done: 0, decision: "", reasons: [], check: [] };
    own.filter((u) => u.status === "planned" && u.date > START).forEach((u, i) => {
      const f = share(w, u, i); if (!f) return;
      const id = "a-" + u.id, reply = answer(w, u, i); activities.push(run(id, u.date, minutes(u) * f)); row.done += minutes(u) * f;
      if (reply) { links.push({ activity_id: id, workout_id: u.id }); Object.assign(u, { status: "completed", linkedActivityId: id, feedback: { ...reply, savedAt: at(u.date, "08:00") } }); }
    });
    const day = pekiAddDays(monday, 7), review = await step(at(day), "development"), check = await step(at(day), "revision");
    if (review.status === "preview") Object.assign(row, { decision: review.development.decision.kind, reasons: review.development.decision.reasons }); else row.reasons = review.reasons ?? [];
    row.check = (check.proposals ?? []).map((p) => p.reason);
    assert.equal(validateScientificDocument(state, day), null, "the stored plan stays valid");
    rows.push(row);
  }
  return { rows, state };
}
const between = (w, from, count) => w >= from && w < from + count, easy = (f, from, count) => (w, u) => between(w, from, count) && u.kind === "easy" && !u.scientific.qualityWorkSeconds ? f : 1;
const long = (f, from, count) => (w, u) => between(w, from, count) && u.kind === "long" ? f : 1;
const cache = new Map();
const control = (r) => { if (!cache.has(r)) cache.set(r, course(r)); return cache.get(r); };
const figures = (c, key) => c.rows.map((r) => Math.round(r[key])), extra = (c, k) => sum(figures(c, "planned")) - sum(figures(k, "planned"));
const same = (a, b, why) => { for (const key of ["planned", "long", "work"]) assert.deepEqual(figures(a, key), figures(b, key), why + " (" + key + ")"); };
const reasons = (c) => new Set(c.rows.flatMap((r) => r.reasons));

test("easy runs: once longer changes nothing; two weeks raise the volume below 115 % of the week, with a reason", async () => {
  const k = await control("hm"), [once, seven, eight, six] = await Promise.all([course("hm", { share: (w, u, i) => w === 3 && u.kind === "easy" && i <= 1 ? 8 / 6 : 1 }), course("hm", { share: easy(7 / 6, 3, 2) }), course("hm", { share: easy(8 / 6, 3, 2) }), course("hm", { share: easy(8 / 6, 3, 6) })]);
  same(once, k, "one longer run"); assert.equal(reasons(k).has("REPEATED_EXTRA_WEEK") || reasons(k).has("EXTRA_LONG_RUN"), false, "a planned course names no extra running");
  assert.ok(eight.rows[2].done / eight.rows[2].planned < DEVELOPMENT_DRAFT.review.more, "below the 115 % rule");
  for (const c of [seven, eight]) { assert.ok(extra(c, k) > 0); assert.ok(c.rows[3].reasons.includes("REPEATED_EXTRA_WEEK"), "named when the plan changes, not only from 115 %"); }
  assert.ok(extra(six, k) >= extra(eight, k) && extra(eight, k) > extra(seven, k), "more tolerated running, more development");
});

test("easy runs: clearly more than planned twice follows the runner; the reason is not doubled", async () => {
  const c = await course("hm", { share: easy(1.5, 3, 4) }), more = c.rows.filter((r) => r.decision === "more");
  assert.ok(more.length > 0); for (const r of more) assert.ok(r.reasons.includes("MORE_THAN_PLANNED") && !r.reasons.includes("REPEATED_EXTRA_WEEK"));
});

test("long run: one longer run counts only with a positive answer and less than 10 % above the repeated one", async () => {
  const k = await control("m"), last = (w, u) => w === 3 && u.kind === "long";
  const [good, silent, bad, plain] = await Promise.all([course("m", { share: long(26 / 24, 3, 1) }), course("m", { share: long(26 / 24, 3, 1), answer: (w, u) => last(w, u) ? null : GOOD }),
    course("m", { share: long(26 / 24, 3, 1), answer: (w, u) => last(w, u) ? BAD : GOOD }), course("m", { answer: (w, u) => last(w, u) ? BAD : GOOD })]);
  assert.ok(good.rows[4].long > k.rows[4].long && good.rows[2].reasons.includes("EXTRA_LONG_RUN"), "the agreed exception");
  same(silent, k, "without an answer: neither a step up nor a reduction");
  same(bad, plain, "26 km rated badly is no reason for a later step: like the planned run rated badly");
  assert.ok(figures(bad, "long").every((v, i) => v <= k.rows[i].long), "never above the planned course");
});

test("long run: repeated longer runs count without any answer; a repeated bad answer reduces", async () => {
  const k = await control("m"), [silent, bad] = await Promise.all([course("m", { share: long(26 / 24, 1, 3), answer: (w) => w <= 3 ? null : GOOD }), course("m", { share: long(26 / 24, 3, 2), answer: (w, u) => between(w, 3, 2) && u.kind === "long" ? BAD : GOOD })]);
  assert.ok(sum(figures(silent, "long")) > sum(figures(k, "long")), "objective repeated runs are enough");
  assert.ok(bad.rows.some((r) => r.decision === "reduce") && figures(bad, "long").every((v, i) => v <= k.rows[i].long));
});

test("tolerance: no answer is neutral; bad weeks carry no growth; pain and repeated bad answers protect", async () => {
  const k = await control("hm"), share = easy(8 / 6, 3, 2), first = (w, u, i) => between(w, 3, 2) && i === 1;
  const [good, silent, bad, plain, pain, worse] = await Promise.all([course("hm", { share }), course("hm", { share, answer: (w) => between(w, 3, 2) ? null : GOOD }), course("hm", { share, answer: (w, u, i) => first(w, u, i) ? BAD : GOOD }), course("hm", { answer: (w, u, i) => first(w, u, i) ? BAD : GOOD }),
    course("hm", { share, answer: (w, u, i) => w === 4 && i === 3 ? PAIN : GOOD }), course("hm", { share: easy(8 / 6, 3, 6), answer: (w, u, i) => between(w, 4, 5) && i === 0 ? BAD : GOOD })]);
  same(silent, good, "repeated runs count without an answer as well");
  same(bad, plain, "two bad weeks: the extra running changes nothing compared with the planned weeks rated the same");
  assert.equal(reasons(bad).has("REPEATED_EXTRA_WEEK"), false);
  assert.ok(["RECOVERY_REDUCE"].every((r) => bad.rows.some((x) => x.check.includes(r))), "the plan check still protects");
  assert.ok(pain.rows[3].check.includes("RECOVERY_REDUCE") || pain.rows[3].reasons.includes("ONE_NEGATIVE_FEEDBACK"));
  assert.ok(sum(figures(pain, "planned").slice(4, 7)) < sum(figures(good, "planned").slice(4, 7)));
  assert.ok(extra(worse, k) < 0 && worse.rows.filter((r) => r.decision === "reduce").length >= 3);
});

test("more running with missed units: the week is even, nothing grows and nothing is taken away", async () => {
  const k = await control("hm"), missed = (w, i) => between(w, 3, 6) && w % 2 === 0 && i === 1;
  const c = await course("hm", { share: (w, u, i) => missed(w, i) ? 0 : easy(8 / 6, 3, 6)(w, u) });
  assert.deepEqual(figures(c, "long"), figures(k, "long")); figures(c, "planned").forEach((v, i) => assert.ok(Math.abs(v - k.rows[i].planned) < 5, "less than one unit of rounding, week " + (i + 1)));
});

test("a large jump still answers with protection, also when the runner feels well", async () => {
  const c = await course("m", { share: long(30 / 24, 3, 1) });
  assert.ok(c.rows[2].check.includes("DISTANCE_SPIKE_REVIEW"));
});

test("quality: extra repetitions cannot be told from extra easy minutes, so the ladder follows the plan", async () => {
  const k = await control("hm"), c = await course("hm", { share: (w, u) => between(w, 3, 6) && u.scientific.qualityWorkSeconds ? 1.35 : 1 });
  assert.deepEqual(figures(c, "work").slice(0, 8), figures(k, "work").slice(0, 8), "known limit: no lap data");
});

test("proven load: performance and tolerated load are two answers", () => {
  const today = "2027-03-01", run = (day, minutes) => ({ id: "x" + day, day, minutes }), fb = (day, negative, planned = 90) => ({ day, planned, ran: true, negative });
  const runs = [run("2027-02-07", 100), run("2027-02-14", 100), run("2027-02-21", 150)];
  assert.equal(provenLoad(runs, [], today).long, 100, "unknown, once"); assert.equal(provenLoad(runs, [fb("2027-02-21", false)], today).long, 110, "positive, once: at most +10 %");
  assert.equal(provenLoad(runs, [fb("2027-02-21", true)], today).long, 100, "negative"); assert.equal(provenLoad(runs, [fb("2027-02-21", false)], "2027-04-05").long, 100, "older than 30 days");
  assert.equal(provenLoad([...runs, run("2027-02-28", 150)], [], today).long, 150, "repeated"); assert.equal(provenLoad([run("2027-02-21", 150)], [fb("2027-02-21", false)], today).long, 0, "one run alone proves nothing");
  const weeks = [run("2027-02-02", 100), run("2027-02-09", 200), run("2027-02-16", 200)];
  assert.equal(provenLoad(weeks, [], today).week, 200); assert.equal(provenLoad(weeks, [fb("2027-02-16", true)], today).week, 100);
  assert.equal(provenLoad(weeks, [], today).confirmed, false); assert.equal(provenLoad(weeks, [fb("2027-02-09", false), fb("2027-02-16", false)], today).confirmed, true);
});

// --- Which run does an answer belong to? (review finding P2 on PR 99) ---
const TODAY = "2027-03-01", DAY = "2027-02-21", fb = (o = {}) => ({ day: DAY, planned: 90, ran: true, negative: false, ...o });
const twoRuns = [{ id: "a", day: "2027-02-07", minutes: 100 }, { id: "b", day: "2027-02-14", minutes: 100 }, { id: "long", day: DAY, minutes: 150 }, { id: "short", day: DAY, minutes: 30 }], oneRun = twoRuns.slice(0, 3);
const credit = (runs, f, aliases) => provenLoad(runs, [f], TODAY, undefined, aliases).long;

test("answers: a link counts only for its run; a stale link never moves to another run of the day", () => {
  assert.equal(credit(twoRuns, fb({ runId: "long" })), 110, "linked correctly: the exception"); assert.equal(credit(twoRuns, fb({ runId: "short" })), 100, "the good answer belongs to the short run");
  for (const runs of [twoRuns, oneRun]) assert.equal(credit(runs, fb({ runId: "gone" })), 100, "a stale link gives no credit");
  const good = toleranceOf(twoRuns, [fb({ runId: "gone" })]), bad = toleranceOf(twoRuns, [fb({ runId: "gone", negative: true })]);
  for (const t of [good, bad]) for (const r of twoRuns.slice(2)) assert.equal(t.run(r), "unknown");
  assert.deepEqual([good.blocked(twoRuns[2]), bad.blocked(twoRuns[2]), bad.blocked(twoRuns[1])], [false, true, false]);
});

test("answers: a bad answer hits only its own run and is never lost for the week", () => {
  const short = toleranceOf(twoRuns, [fb({ runId: "short", negative: true }), fb({ runId: "long" })]);
  assert.deepEqual([short.run(twoRuns[2]), short.run(twoRuns[3]), short.blocked(twoRuns[2]), short.week("2027-02-15")], ["positive", "negative", false, "negative"]);
  assert.equal(provenLoad(twoRuns, [fb({ runId: "short", negative: true }), fb({ runId: "long" })], TODAY).long, 110);
  assert.equal(credit(twoRuns, fb({ runId: "long", negative: true })), 100);
  // Two long runs of 150: the second one is only known from a day with a bad answer that has no clear run.
  const repeated = [...oneRun, { id: "c", day: "2027-02-28", minutes: 150 }];
  assert.equal(provenLoad(repeated, [], TODAY).long, 150);
  for (const f of [fb({ runId: "gone", negative: true })]) { assert.equal(credit(repeated, f), 100, "it carries no growth"); assert.equal(toleranceOf(repeated, [f]).week("2027-02-15"), "negative"); }
});

test("answers: without a link only the single run of the day counts", () => {
  assert.equal(credit(oneRun, fb()), 110); assert.equal(credit(oneRun, fb({ negative: true })), 100); assert.equal(toleranceOf(oneRun, [fb({ negative: true })]).run(oneRun[2]), "negative");
  assert.equal(credit(twoRuns, fb()), 100, "two runs: nobody knows which one"); const t = toleranceOf(twoRuns, [fb({ negative: true })]);
  assert.deepEqual([t.run(twoRuns[2]), t.blocked(twoRuns[2]), t.week("2027-02-15")], ["unknown", true, "negative"]);
  assert.equal(toleranceOf(oneRun, [fb({ ran: false, negative: true })]).run(oneRun[2]), "unknown", "a unit that was not run rates no run");
});

test("answers: a known duplicate leads to the run that counts, through ability and limits alike", () => {
  const act = (id, day, minutes, source) => ({ id, type: "running", date: at(day), duration: minutes, distance: minutes / 6, ...(source ? { source: "provider", providerDetails: { dataQuality: "complete" } } : { source: "screenshot", validationStatus: "user_confirmed" }) });
  const history = [act("a", "2027-02-07", 100), act("b", "2027-02-14", 100), act("own", DAY, 150), act("garmin-import:1", DAY, 150, true), act("other", DAY, 30)], { runs, byId } = canonicalRuns(history, "2027-01-01", TODAY);
  assert.deepEqual([runs.length, byId.get("garmin-import:1").id], [4, "own"], "one of the two records counts");
  assert.equal(credit(runs, fb({ runId: "garmin-import:1" }), byId), 110); assert.equal(credit(runs, fb({ runId: "garmin-import:1", negative: true }), byId), 100); assert.equal(credit(runs, fb({ runId: "garmin-import:2" }), byId), 100);
  const profile = { eventName: "Synthetic", eventDate: RACE, distanceKm: 42.195, experience: "experienced", trainingDays: [0, 2, 3, 5], longRunDay: 0, currentWeeklyKm: 30, recentLongestKm: 16 };
  const ability = (feedback) => assessAbility({ profile, history, today: TODAY, feedback, basis: assessBasis({ profile, activities: history, today: TODAY, now: at(TODAY), tolerated: [] }) }).ability.proven.long;
  assert.deepEqual([ability([fb({ runId: "garmin-import:1" })]), ability([fb({ runId: "gone" })])], [110, 100]);
  const unit = { id: "u", date: DAY, kind: "long", status: "completed", linkedActivityId: "garmin-import:1", feedback: BAD, scientific: { durationSeconds: 5400 } };
  const plan = { weeks: [{ workouts: [unit] }], scientific: { today: "2027-02-15", development: { anchor: {}, weeks: [] } } }, reference = (linkedActivityId, recovery) => developmentReference({ ...plan, weeks: [{ workouts: [{ ...unit, linkedActivityId, feedback: { ...BAD, recovery } }] }] }, runs, TODAY, undefined, byId).long;
  assert.deepEqual([reference("garmin-import:1", "tired"), reference("other", "tired"), reference("garmin-import:1", "normal")], [100, 150, 150], "a bad answer limits its own run only");
  assert.equal(reference("gone", "tired"), 100, "without a clear run the limit stays careful");
});

test("one longer run: the 30-day window is exclusive (29 days inside, exactly 30 days outside)", () => {
  const on = (today) => provenLoad(oneRun, [fb({ runId: "long" })], today).long;
  assert.deepEqual([on(pekiAddDays(DAY, 29)), on(pekiAddDays(DAY, 30))], [110, 100]);
});

test("locks and the 1.x engine: closed in production, plan and advice unchanged, the note fits the engine", () => {
  assert.equal(STAGE4_DOCUMENTED_APPROVALS.size, 0); assert.equal(S4_ALL_APPROVALS.length, 8); assert.equal(DEVELOPMENT_DRAFT.status, "draft"); assert.equal(serverDevelopmentOpen({}), false); assert.equal(developmentOpen(undefined), false);
  const plan = generatePekiPlan({ eventName: "Synthetic", eventDate: RACE, distanceKm: 21.0975, experience: "experienced", trainingDays: [2, 3, 5, 0], longRunDay: 0, currentWeeklyKm: 30, recentLongestKm: 12, today: START }), before = JSON.stringify(plan), unit = plan.weeks[0].workouts.find((w) => w.kind === "easy");
  const advice = coachAfterWorkout({ planned: unit, activity: { id: "a", type: "running", date: at(unit.date), duration: 60, distanceKm: unit.distanceKm * 1.4, source: "screenshot", validationStatus: "user_confirmed" }, ...GOOD });
  assert.match(advice.message, /deutlich länger als geplant/); assert.equal(JSON.stringify(plan), before, "advice only");
  assert.equal(volumeNoteMode(plan, false), "unchanged"); assert.equal(volumeNoteMode(plan, true), "unchanged", "a 1.x plan stays 1.x");
  assert.equal(volumeNoteMode({ scientific: {} }, false), "unchanged"); assert.equal(volumeNoteMode({ scientific: {} }, true), "plan_check"); assert.equal(volumeNoteMode({ scientific: { development: {} } }, true), "weekly_review");
});
