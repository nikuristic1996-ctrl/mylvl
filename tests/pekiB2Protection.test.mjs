// B-2 (rules cp-b2-1): no adaptive load increase in deload, taper and race periods; safe undo. Spec:
// docs/scientific-training/CP_SCIENTIFIC_9_5D8B4A1_B2_FINAL_SPEC.md (§2 rule, §3 stages, §4 undo, §8 matrix levels).
// Real engine plans and paths; synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { H, SCIENTIFIC_RULES_MARKER, SCIENTIFIC_SCOPE_MARKER, SCIENTIFIC_TEMPLATES_VERSION, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { buildWorkout } from "../shared/domain/peki/scientific/planner.ts";
import { TEMPLATES, longVariants, template } from "../shared/domain/peki/scientific/library.ts";
import { adaptScientificPlan, previewRevisionUndo } from "../shared/domain/peki/scientific/adapt.ts";
import { REVISION_PREFIX, previewScientificUpgrade, validateScientificRevision, workoutsOf } from "../shared/domain/peki/scientific/revision.ts";
import { b2Context, classifyProtectedDay, downgradeProven, isDemanding, planReference, protectionOf, reductionPlan, zonewiseNotHigher } from "../shared/domain/peki/scientific/protection.ts";
import { pekiAddDays } from "../shared/domain/peki/pekiRunEligibility.ts";
import { generatePekiPlan } from "../shared/domain/peki/pekiEngine.ts";
import { handleScientificAction, serverValidateNext } from "../shared/domain/peki/scientific/server.ts";
import { SCIENTIFIC_ENGINE_VERSION as V } from "../shared/domain/peki/scientific/config.ts";
import { createScientificDb } from "./support/scientificDbFake.mjs";
import { ACTS, at, isQuality, makePlan, readinessAt, seedEvidence, state } from "./support/b2Scenarios.mjs";
import { GOALS, NOW, TODAY, day, freshCheckIn } from "./support/scientificFixtures.mjs";

const GOAL_KEYS = Object.keys(GOALS);
const PLANS = Object.fromEntries(GOAL_KEYS.map((g) => [g, makePlan(g)]));
const GROWTH = new Set(["progress_quality", "progress_long", "intro_quality"]);
const linkedOf = (plan) => workoutsOf(plan).filter((w) => w.linkedActivityId).map((w) => w.id);
const rebuild = (plan, w, templateId, variant, extra = {}) => buildWorkout({ id: extra.id ?? w.id, date: w.date, week: w.week, templateId, variant,
  status: extra.status ?? w.scientific.status, reasons: extra.reasons ?? w.scientific.reasonCodes, pace: plan.scientific.pace, profile: plan.profile });
/** Next state with exactly one revision entry and the given workout replacements (id → workout | null), built like adapt.ts. */
function forgeRevision(prev, replace, { requestId = "req-forged", add = [], rules = true, mutate } = {}) {
  const plan = prev.plan;
  const rev = plan.scientific.revision + 1;
  const weeks = plan.weeks.map((week) => ({ ...week, workouts: [...week.workouts.flatMap((w) => replace.has(w.id) ? (replace.get(w.id) ? [replace.get(w.id)] : []) : [w]),
    ...add.filter((a) => a.week === week.number)].sort((a, b) => a.date.localeCompare(b.date)) }));
  const change = { revision: rev, engine: plan.engineVersion, scope: SCIENTIFIC_SCOPE_MARKER, ...(rules ? { rules: SCIENTIFIC_RULES_MARKER } : {}),
    before: [...replace.keys()].map((id) => workoutsOf(plan).find((w) => w.id === id)), after: [...replace.values(), ...add].filter(Boolean), readinessCheckIn: null };
  const next = { ...prev, plan: { ...plan, weeks, scientific: { ...plan.scientific, revision: rev },
    adjustments: [...plan.adjustments, { id: REVISION_PREFIX + requestId, createdAt: NOW, reason: "forged", change: JSON.stringify(change) }] } };
  if (mutate) mutate(next.plan);
  return next;
}
const validate = (prev, next, today = TODAY, ctx) => validateScientificRevision(prev, next, today, linkedOf(prev.plan), ctx);
/** A protected quality unit that has a next (higher) variant of its template. */
const growable = (w) => { const t = template(w.scientific.templateId); return t.variants.findIndex((v) => v.key === w.scientific.variant) < t.variants.length - 1; };
const firstWhere = (plan, pred) => workoutsOf(plan).find((w) => w.status === "planned" && w.kind !== "race" && pred(w));

// ---------------------------------------------------------------- level 1: comparison rule (pure functions)

test("1.1 protected days: P-a taper window per distance, deload weeks, week markers; nothing else; time-zone independent", () => {
  const check = () => {
    for (const goal of GOAL_KEYS) {
      const plan = PLANS[goal];
      const event = plan.profile.eventDate;
      const taperFrom = pekiAddDays(event, -H.taper.value[goal].days);
      assert.equal(protectionOf(plan, taperFrom), "TAPER_PROTECT", `${goal}: first taper day (P-a)`);
      assert.equal(protectionOf(plan, event), "TAPER_PROTECT", `${goal}: race day`);
      const deload = plan.weeks.find((w) => w.scientific.deload);
      assert.equal(protectionOf(plan, deload.startsOn), "DELOAD_WEEK", `${goal}: deload week (P-c)`);
      const loading = plan.weeks.find((w) => !w.scientific.deload && w.phase !== "taper" && w.phase !== "race" && !w.scientific.reasonCodes.includes("TAPER_PROTECT"));
      for (let i = 0; i < 7; i += 1) assert.equal(protectionOf(plan, pekiAddDays(loading.startsOn, i)), null, `${goal}: loading week unprotected`);
      // P-c via a TAPER_PROTECT week marker alone (forged previous state) and P-b via stored phases alone.
      const forged = structuredClone(plan);
      const w = forged.weeks.indexOf(forged.weeks.find((x) => x.startsOn === loading.startsOn));
      forged.weeks[w].scientific.reasonCodes = [...forged.weeks[w].scientific.reasonCodes, "TAPER_PROTECT"];
      assert.equal(protectionOf(forged, loading.startsOn), "TAPER_PROTECT");
      const phased = structuredClone(plan);
      phased.scientific.phases = [...phased.scientific.phases, { phase: "taper", from: loading.startsOn, to: loading.startsOn }];
      assert.equal(protectionOf(phased, loading.startsOn), "TAPER_PROTECT");
    }
  };
  const tz = process.env.TZ;
  try { for (const zone of [undefined, "UTC", "Pacific/Auckland", "America/Los_Angeles"]) { if (zone) process.env.TZ = zone; check(); } }
  finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});

test("1.6 checked downgrade table: 297 lower-variant pairs of the library, 292 proven, exactly the 5 unproven pairs of the spec", () => {
  const w = (t, v) => ({ scientific: { templateId: t.id, variant: v.key, segments: v.segments, durationSeconds: v.segments.reduce((s, x) => s + x.seconds, 0) } });
  const unproven = [];
  let pairs = 0;
  for (const t of TEMPLATES) for (let i = 0; i < t.variants.length; i += 1) for (let j = 0; j < i; j += 1) {
    pairs += 1;
    if (!downgradeProven(w(t, t.variants[j]), w(t, t.variants[i]))) unproven.push(`${t.id} ${t.variants[i].key}→${t.variants[j].key}`);
  }
  assert.equal(pairs, 297); // 286 + 11 pairs of W05 55/60 (load model stage 2)
  assert.deepEqual(unproven.sort(), ["W03 5x2/1→5x1.5/1.5", "W16 4x2.5→5x2", "W21 X-2x10-in-long→2x10", "W22 7→5", "W23 10→8"]);
  // K4: every strictly shorter long run of the family W07–W10 is easy-only and therefore proven zone-wise.
  const longs = TEMPLATES.filter((t) => ["W07", "W08", "W09", "W10"].includes(t.id)).flatMap((t) => t.variants.map((v) => w(t, v)));
  let shorter = 0;
  for (const a of longs) for (const b of longs) if (b.scientific.durationSeconds < a.scientific.durationSeconds) { shorter += 1; assert.ok(zonewiseNotHigher(b, a)); }
  assert.ok(shorter > 600);
});

test("1.2–1.12 K-table on real units: unchanged, drop, authoritative replacement, downgrade, shorter long run; growth and not comparable", () => {
  const plan = PLANS["10k"];
  const prev = state(plan);
  const q = firstWhere(plan, (w) => w.scientific.templateId === "W13");
  const long = firstWhere(plan, (w) => w.kind === "long" && w.scientific.templateId === "W08");
  const easy = firstWhere(plan, (w) => w.kind === "easy" && w.scientific.templateId === "W05");
  const c = (p, n, extra = {}) => classifyProtectedDay(p, n, { plan, undo: false, ...extra });
  assert.equal(c([q], [q]), "unchanged", "K0");
  assert.equal(c([q], []), "reduction", "K1 drop");
  assert.equal(c([q, easy], [easy]), "reduction", "K1 drop one of two");
  // K2: authoritative replacement from reductionPlan with a reduced check-in.
  const today = pekiAddDays(q.date, -1);
  const reducedCtx = b2Context(prev, ACTS, at(today), readinessAt(today, "fresh", { complaints: "mild" }));
  const auth = reductionPlan(prev, reducedCtx).replace;
  assert.ok(auth.get(q.id), "reduced → W06 replacement");
  const repl = auth.get(q.id);
  assert.equal(repl.scientific.templateId, "W06");
  assert.equal(c([q], [repl], { ctx: reducedCtx, authoritative: auth }), "reduction", "K2");
  // K2 bypasses: no ctx (V-5), other variant, faster pace band, wrong id, non-demanding p, trigger not confirmed.
  assert.notEqual(c([q], [repl]), "reduction", "without ctx K2 is unavailable");
  assert.notEqual(c([q], [rebuild(plan, repl, "W06", "25", { id: repl.id })], { ctx: reducedCtx, authoritative: auth }), "reduction", "variant 25");
  const faster = structuredClone(repl); faster.scientific.paceBand = { ...faster.scientific.paceBand, min: faster.scientific.paceBand.min - 20, max: faster.scientific.paceBand.max - 20 };
  assert.notEqual(c([q], [faster], { ctx: reducedCtx, authoritative: auth }), "reduction", "pace band changed");
  assert.notEqual(c([q], [{ ...repl, id: "sci9-" + q.date + "-w06" }], { ctx: reducedCtx, authoritative: auth }), "reduction", "wrong id");
  assert.notEqual(c([easy], [{ ...repl, date: easy.date }], { ctx: reducedCtx, authoritative: auth }), "reduction", "p not demanding");
  const normalCtx = b2Context(prev, ACTS, at(today), readinessAt(today, "fresh"));
  assert.notEqual(c([q], [repl], { ctx: normalCtx, authoritative: reductionPlan(prev, normalCtx).replace }), "reduction", "reason code without a confirmed trigger");
  // K3 / growth / not comparable inside W13; K4 / growth for long runs.
  const v = (key) => rebuild(plan, q, "W13", key);
  assert.equal(c([v("4x3")], [v("3x3")]), "reduction", "K3 W13 4x3→3x3");
  assert.equal(c([v("3x3")], [v("2x3")]), "reduction", "K3 W13 3x3→2x3");
  assert.equal(c([v("3x3")], [v("4x3")]), "growth", "W13 3x3→4x3");
  const w22 = (key) => rebuild(plan, q, "W22", key);
  assert.equal(c([w22("7")], [w22("5")]), "not_comparable", "W22 7→5 trades demanding for easy seconds");
  assert.equal(c([w22("5")], [w22("7")]), "growth");
  assert.equal(c([v("3x3")], [rebuild(plan, q, "W15", template("W15").variants[0].key)]), "not_comparable", "zone change W13→W15");
  const oldVersion = structuredClone(v("4x3")); oldVersion.scientific.templateVersion = "s4-draft-0";
  assert.equal(c([oldVersion], [v("3x3")]), "not_comparable", "other template version");
  const longVariant = (sec) => longVariants("E").find((x) => x.seconds === sec);
  const l = (sec) => { const o = longVariant(sec); return rebuild(plan, long, o.id, o.key); };
  assert.equal(c([l(60 * 60)], [l(55 * 60)]), "reduction", "K4 60→55");
  assert.equal(c([l(55 * 60)], [l(60 * 60)]), "growth", "long run +5 min");
  assert.equal(c([easy], [easy, v("3x3")]), "growth", "additional unit");
  assert.equal(c([], [easy]), "growth", "unit moved onto the day");
  assert.equal(c([rebuild(plan, easy, "W05", "40")], [rebuild(plan, easy, "W22", "5")]), "growth", "easy → quality");
  const bandless = structuredClone(v("3x3")); bandless.scientific.distanceBandKm = { min: 3, max: 4 };
  assert.equal(c([v("3x3")], [bandless]), "not_comparable", "distance band added to a quality unit");
});

// ---------------------------------------------------------------- level 2: real engine paths

/** Protected growth targets per goal on real plans (the base proposed growth for each of them, see the PR evidence). */
function protectedGrowthCases(goal) {
  const plan = PLANS[goal];
  const out = [];
  for (const target of workoutsOf(plan).filter((w) => w.status === "planned" && w.kind !== "race" && protectionOf(plan, w.date) && (isQuality(w) || w.kind === "long"))) {
    for (const lead of [1, 2]) {
      const today = pekiAddDays(target.date, -lead);
      let seeded;
      try { seeded = seedEvidence(plan, target, today); } catch { continue; }
      out.push({ target, today, seeded });
      break;
    }
  }
  return out;
}

test("2.1–2.2 G-1: no progress_long / progress_quality on a protected target day (deload and taper, 4 distances); info instead", () => {
  let blocked = 0, kinds = new Set();
  for (const goal of GOAL_KEYS) {
    for (const { target, today, seeded } of protectedGrowthCases(goal)) {
      const r = adaptScientificPlan({ state: state(seeded.plan), activities: seeded.activities, now: at(today), context: TEST_ONLY_CONTEXT, requestId: "req-g1", readiness: readinessAt(today) });
      const growth = r.proposals.filter((p) => GROWTH.has(p.action));
      for (const p of growth) assert.equal(protectionOf(seeded.plan, p.date), null, `${goal} ${target.id}: growth only on unprotected days`);
      const info = r.proposals.find((p) => p.action === "info" && p.date === target.date);
      if (info) { blocked += 1; kinds.add(protectionOf(seeded.plan, target.date) + "|" + (isQuality(target) ? "quality" : "long")); assert.equal(info.reason, protectionOf(seeded.plan, target.date)); }
    }
  }
  assert.ok(blocked >= 30, `blocked growth steps: ${blocked}`);
  assert.deepEqual([...kinds].sort(), ["DELOAD_WEEK|long", "DELOAD_WEEK|quality", "TAPER_PROTECT|long", "TAPER_PROTECT|quality"]);
});

test("2.1 control: the same scenario with the deload marker removed proposes the step again (the filter is the cause)", () => {
  for (const goal of GOAL_KEYS) {
    const c = protectedGrowthCases(goal).find((x) => protectionOf(PLANS[goal], x.target.date) === "DELOAD_WEEK");
    const forged = structuredClone(c.seeded.plan);
    const week = forged.weeks.find((w) => c.target.date >= w.startsOn && c.target.date <= w.endsOn);
    week.scientific.deload = false; week.scientific.reasonCodes = week.scientific.reasonCodes.filter((x) => x !== "DELOAD_WEEK");
    const r = adaptScientificPlan({ state: state(forged), activities: c.seeded.activities, now: at(c.today), context: TEST_ONLY_CONTEXT, requestId: "req-ctrl", readiness: readinessAt(c.today) });
    assert.ok(r.proposals.some((p) => GROWTH.has(p.action) && p.workoutId === c.target.id), `${goal}: growth without the marker`);
  }
});

test("2.4 loading weeks: growth is still proposed and validates with the server context (no regression)", () => {
  let grown = 0;
  for (const goal of GOAL_KEYS) {
    const plan = PLANS[goal];
    for (const target of workoutsOf(plan).filter((w) => w.status === "planned" && !protectionOf(plan, w.date) && (isQuality(w) || w.kind === "long")).slice(0, 12)) {
      const today = pekiAddDays(target.date, -1);
      let seeded;
      try { seeded = seedEvidence(plan, target, today); } catch { continue; }
      const input = { state: state(seeded.plan), activities: seeded.activities, now: at(today), context: TEST_ONLY_CONTEXT, requestId: "req-load", readiness: readinessAt(today) };
      const r = adaptScientificPlan(input);
      if (!r.proposals.some((p) => GROWTH.has(p.action))) continue;
      // Unchanged engine rule: a step that breaks a cap (e.g. the personal long-run cap) is discarded before B-2.
      if (!r.preview) { assert.ok(r.proposals.some((p) => p.reason === "CONFIGURATION_UNAPPROVED")); continue; }
      grown += 1;
      assert.equal(validate(input.state, r.preview.next, today, b2Context(input.state, input.activities, input.now, input.readiness)), null);
      assert.match(r.preview.next.plan.adjustments.at(-1).change, /"scope":"cp-ro-1","rules":"cp-b2-1"/, "both markers, scope kept");
    }
  }
  assert.ok(grown >= 8, `growth proposals in loading weeks: ${grown}`);
});

test("2.5 G-2: a blocked step never moves to the next unit (next long protected, the one after it unprotected)", () => {
  // Marathon plan: protected long runs in the taper; extend the horizon by checking a day before a protected long run
  // whose next long run lies beyond the horizon – the step must not appear anywhere.
  for (const goal of GOAL_KEYS) {
    for (const { target, today, seeded } of protectedGrowthCases(goal).filter((x) => x.target.kind === "long")) {
      const r = adaptScientificPlan({ state: state(seeded.plan), activities: seeded.activities, now: at(today), context: TEST_ONLY_CONTEXT, requestId: "req-g2", readiness: readinessAt(today) });
      assert.ok(!r.proposals.some((p) => p.action === "progress_long"), `${goal} ${target.id}: no long step on another unit`);
    }
  }
});

test("2.3 G-3: intro_quality checks the phase and protection of the target day, not tomorrow's", () => {
  // Remove the quality sessions of a deload week and the week before (forged previous state, no tolerated quality): the
  // only intro slot lies in the deload week → info, no intro. In a loading week the same setup introduces quality.
  for (const goal of ["10k", "hm"]) {
    const plan = structuredClone(PLANS[goal]);
    const deload = plan.weeks.find((w) => w.scientific.deload);
    const today = pekiAddDays(deload.startsOn, -1);
    for (const week of plan.weeks) week.workouts = week.workouts.filter((w) => !(isQuality(w) && w.date > pekiAddDays(today, -8) && w.date <= pekiAddDays(today, 7)));
    for (const w of workoutsOf(plan)) if (w.date <= today && w.kind !== "race") w.status = "completed";
    const r = adaptScientificPlan({ state: state(plan), activities: ACTS, now: at(today), context: TEST_ONLY_CONTEXT, requestId: "req-g3", readiness: readinessAt(today) });
    assert.ok(!r.proposals.some((p) => p.action === "intro_quality" && protectionOf(plan, p.date)), `${goal}: no intro on a protected day`);
    assert.ok(r.proposals.some((p) => p.action === "info" && p.reason === "DELOAD_WEEK"), `${goal}: blocked intro reported`);
  }
});

test("2.6 reductions on protected days: reduced, hold, load signal and race day ±1 build previews that pass stage 2 (4 distances, level I once)", () => {
  for (const goal of [...GOAL_KEYS, "intro"]) {
    const plan = goal === "intro" ? makePlan("5k", { experience: "beginner" }) : PLANS[goal];
    const hard = workoutsOf(plan).filter((w) => w.status === "planned" && isDemanding(w) && protectionOf(plan, w.date));
    if (goal === "intro" && !hard.length) continue;
    const target = hard.find((w) => w.date !== pekiAddDays(plan.profile.eventDate, -1)) ?? hard[0];
    const today = pekiAddDays(target.date, -1);
    const seededPlan = structuredClone(plan);
    for (const w of workoutsOf(seededPlan)) if (w.date <= today && w.kind !== "race") w.status = "completed";
    const scenarios = {
      reduced: { readiness: readinessAt(today, "fresh", { complaints: "mild" }) },
      hold: { readiness: readinessAt(today, "very_tired") },
      loadSignal: { readiness: readinessAt(today), mutate: (p) => { const done = workoutsOf(p).filter((w) => w.date <= today && w.date > pekiAddDays(today, -7) && w.kind !== "race").pop(); done.feedback = { rpe: 9, recovery: "tired", pain: "none", savedAt: at(done.date) }; } },
      // Forged previous state: a demanding run on the day before the race (the planner never places one there).
      raceAdjacent: { readiness: readinessAt(today), mutate: (p) => {
        const d = pekiAddDays(p.profile.eventDate, -1);
        const week = p.weeks.find((w) => d >= w.startsOn && d <= w.endsOn);
        week.workouts = week.workouts.filter((w) => w.date !== d);
        week.workouts.push(buildWorkout({ id: "sci-" + d + "-w13", date: d, week: week.number, templateId: "W13", variant: "2x3", status: "active", reasons: [], pace: p.scientific.pace, profile: p.profile }));
        week.workouts.sort((a, b) => a.date.localeCompare(b.date));
      }, now: (p) => pekiAddDays(p.profile.eventDate, -3), target: (p) => "sci-" + pekiAddDays(p.profile.eventDate, -1) + "-w13" },
    };
    for (const [name, s] of Object.entries(scenarios)) {
      const p = structuredClone(s.now ? plan : seededPlan);
      s.mutate?.(p);
      const checkDay = s.now ? s.now(p) : today;
      if (s.now) for (const w of workoutsOf(p)) if (w.date <= checkDay && w.kind !== "race") w.status = "completed";
      const targetId = s.target ? s.target(p) : target.id;
      const input = { state: state(p), activities: ACTS, now: at(checkDay), context: TEST_ONLY_CONTEXT, requestId: "req-red-" + name, readiness: s.now ? readinessAt(checkDay) : s.readiness };
      const r = adaptScientificPlan(input);
      assert.ok(r.preview, `${goal}/${name}: a reduction preview (proposals ${r.proposals.map((x) => x.action + ":" + x.reason).join(",")})`);
      assert.ok(r.proposals.some((x) => (x.action === "reduce" || x.action === "drop") && x.workoutId === targetId), `${goal}/${name}: the protected demanding run is reduced`);
      const ctx = b2Context(input.state, input.activities, input.now, input.readiness);
      assert.equal(validate(input.state, r.preview.next, checkDay, ctx), null, `${goal}/${name}: stage 2 accepts`);
      // V-5 fail-closed: without the server context only drops remain possible.
      const noCtx = validate(input.state, r.preview.next, checkDay);
      if (r.proposals.some((x) => x.action === "reduce")) assert.equal(noCtx, "protected_change_not_comparable", `${goal}/${name}: K2 needs the context`);
      else assert.equal(noCtx, null, `${goal}/${name}: drops need no context`);
      // §5.4: every calendar trigger produced by the plan check is confirmed by the context.
      for (const x of r.proposals.filter((y) => y.reason === "SAME_OR_ADJACENT_HARD_DAY")) assert.ok([-1, 0, 1].some((o) => ctx.calendarHard(pekiAddDays(x.date, o))));
    }
  }
});

test("2.7 stop: overlay only, no preview", () => {
  const plan = PLANS.hm;
  const r = adaptScientificPlan({ state: state(plan), activities: ACTS, now: NOW, context: TEST_ONLY_CONTEXT, requestId: "req-stop", readiness: freshCheckIn("fresh", { warningSigns: true }) });
  assert.equal(r.status, "overlayOnly");
  assert.equal(r.preview, undefined);
});

// ---------------------------------------------------------------- level 3: manipulated revisions (stage 2)

test("3.1 V-1: plan metadata are immutable in revisions (deload marker, phases, pace, race pace, week phase, revision +2)", () => {
  const plan = PLANS.hm;
  const prev = state(plan);
  const easy = firstWhere(plan, (w) => w.kind === "easy" && !protectionOf(plan, w.date));
  const mutations = {
    deload: (p) => { p.weeks.find((w) => w.scientific.deload).scientific.deload = false; },
    phases: (p) => { p.scientific.phases = p.scientific.phases.map((x) => x.phase === "taper" ? { ...x, from: pekiAddDays(x.from, 3) } : x); },
    pace: (p) => { p.scientific.pace = { ...p.scientific.pace, easyBand: p.scientific.pace.easyBand && { ...p.scientific.pace.easyBand, min: p.scientific.pace.easyBand.min - 10 } }; },
    racePace: (p) => { p.racePaceSecondsPerKm = 250; },
    weekPhase: (p) => { p.weeks.at(-2).phase = "build"; },
    revision: (p) => { p.scientific.revision += 1; },
  };
  for (const [name, mutate] of Object.entries(mutations)) {
    const next = forgeRevision(prev, new Map([[easy.id, null]]), { mutate: (p) => { p.weeks = structuredClone(p.weeks); p.scientific = structuredClone(p.scientific); mutate(p); } });
    assert.equal(validate(prev, next), "plan_metadata_changed", name);
  }
  assert.equal(validate(prev, forgeRevision(prev, new Map([[easy.id, null]]))), null, "the same revision without metadata change passes");
});

test("3.2–3.5 V-2/V-4: no growth, shifting or netting on protected days; V-6 relative to the previous state", () => {
  const plan = PLANS["10k"];
  const prev = state(plan);
  const protectedQ = firstWhere(plan, (w) => isQuality(w) && growable(w) && protectionOf(plan, w.date));
  const protectedEasy = firstWhere(plan, (w) => w.kind === "easy" && protectionOf(plan, w.date));
  const freeEasy = firstWhere(plan, (w) => w.kind === "easy" && !protectionOf(plan, w.date));
  const freeQ = firstWhere(plan, (w) => isQuality(w) && !protectionOf(plan, w.date));
  const up = (w) => { const t = template(w.scientific.templateId); const i = t.variants.findIndex((x) => x.key === w.scientific.variant); return rebuild(plan, w, t.id, t.variants[i + 1].key, { id: "sci1-" + w.date + "-" + t.id.toLowerCase() }); };
  assert.equal(validate(prev, forgeRevision(prev, new Map([[protectedQ.id, up(protectedQ)]]))), "growth_in_protected_period", "next variant on a protected day");
  // 3.2: reduction at A (protected) + growth at B (unprotected) passes B-2 (B-4 covers evidence); with B protected it fails.
  assert.equal(validate(prev, forgeRevision(prev, new Map([[protectedEasy.id, null], [freeQ.id, up(freeQ)]]))), null, "B unprotected: outside B-2");
  assert.equal(validate(prev, forgeRevision(prev, new Map([[freeEasy.id, null], [protectedQ.id, up(protectedQ)]]))), "growth_in_protected_period", "no netting (V-4)");
  // 3.4: a unit moved from an unprotected day onto a protected day.
  const moved = rebuild(plan, { ...freeEasy, date: protectedEasy.date, week: protectedEasy.week }, freeEasy.scientific.templateId, freeEasy.scientific.variant, { id: "sci1-" + protectedEasy.date + "-moved" });
  assert.equal(validate(prev, forgeRevision(prev, new Map([[freeEasy.id, null]]), { add: [moved] })), "growth_in_protected_period", "shift onto a protected day");
  // 3.5: same duration but more quality work, strides, easy → quality.
  const w22 = firstWhere(plan, (w) => w.kind === "easy" && protectionOf(plan, w.date));
  assert.equal(validate(prev, forgeRevision(prev, new Map([[w22.id, rebuild(plan, w22, "W22", "5", { id: "sci1-" + w22.date + "-w22" })]]))), "growth_in_protected_period", "easy → W22 on a protected day");
  // 3.3 V-6: an earlier (pre-B-2) growth on a protected day stays; a later reduction elsewhere passes.
  const hist = forgeRevision(prev, new Map([[protectedQ.id, up(protectedQ)]]), { rules: false, requestId: "req-hist" });
  const histState = hist; // accepted earlier by the base engine (no rules marker)
  assert.equal(validate(histState, forgeRevision(histState, new Map([[freeEasy.id, null]]), { requestId: "req-after" })), null, "V-6");
});

// ---------------------------------------------------------------- level 4: undo (real path)

const undoInput = (s, adjustmentId, today, readiness, activities = ACTS) => ({ state: s, adjustmentId, activities, now: at(today), context: TEST_ONLY_CONTEXT, requestId: "req-undo-" + today, readiness });

/** A confirmed progression (loading week) through the real engine; returns the state after confirmation and its entry id. */
function confirmedProgression(goal = "10k") {
  const plan = PLANS[goal];
  for (const target of workoutsOf(plan).filter((w) => w.status === "planned" && isQuality(w) && !protectionOf(plan, w.date))) {
    const today = pekiAddDays(target.date, -2);
    let seeded;
    try { seeded = seedEvidence(plan, target, today); } catch { continue; }
    const input = { state: state(seeded.plan), activities: seeded.activities, now: at(today), context: TEST_ONLY_CONTEXT, requestId: "req-prog-" + target.id.replace(/[^a-z0-9]/g, ""), readiness: readinessAt(today) };
    const r = adaptScientificPlan(input);
    if (r.proposals.some((p) => p.action === "progress_quality")) return { s: r.preview.next, id: r.preview.next.plan.adjustments.at(-1).id, today, target, activities: seeded.activities };
  }
  throw new Error("no progression scenario");
}

test("4.1 undo of a progression: hold, reduced → safety; normal → allowed; stop → safety (R-1, R-3)", () => {
  const { s, id, today, activities } = confirmedProgression();
  assert.equal(previewRevisionUndo(undoInput(s, id, today, readinessAt(today, "very_tired"), activities)).reason, "safety", "hold");
  assert.equal(previewRevisionUndo(undoInput(s, id, today, readinessAt(today, "fresh", { complaints: "mild" }), activities)).reason, "safety", "reduced");
  const ok = previewRevisionUndo(undoInput(s, id, today, readinessAt(today), activities));
  assert.equal(ok.ok, true, "normal");
  assert.match(ok.next.plan.adjustments.at(-1).change, /"undo":"peki-revision:[^"]+","scope":"cp-ro-1","rules":"cp-b2-1"/);
  assert.equal(previewRevisionUndo(undoInput(s, id, today, readinessAt(today, "fresh", { warningSigns: true }), activities)).reason, "safety", "stop");
});

/** A confirmed safety reduction (reduced check-in) of a protected demanding run through the real engine. */
function confirmedReduction(goal, pick = (plan, w) => protectionOf(plan, w.date)) {
  const plan = structuredClone(PLANS[goal]);
  const target = workoutsOf(plan).find((w) => w.status === "planned" && isDemanding(w) && pick(plan, w) && w.date < pekiAddDays(plan.profile.eventDate, -1));
  const today = pekiAddDays(target.date, -1);
  for (const w of workoutsOf(plan)) if (w.date <= today && w.kind !== "race") w.status = "completed";
  const input = { state: state(plan), activities: ACTS, now: at(today), context: TEST_ONLY_CONTEXT, requestId: "req-red-" + goal, readiness: readinessAt(today, "fresh", { complaints: "mild" }) };
  const r = adaptScientificPlan(input);
  assert.ok(r.preview);
  return { s: r.preview.next, id: r.preview.next.plan.adjustments.at(-1).id, today, target };
}

test("4.3/4.4 undo of a safety reduction on a protected day: back to ref(d) only in a normal state (K5, R-3, R-4)", () => {
  for (const goal of GOAL_KEYS) {
    const { s, id, today, target } = confirmedReduction(goal);
    assert.deepEqual(planReference(s.plan, target.date).map((w) => w.id), [target.id], `${goal}: ref(d) is the planner unit`);
    const ok = previewRevisionUndo(undoInput(s, id, today, readinessAt(today)));
    assert.equal(ok.ok, true, `${goal}: normal → restored to ref(d)`);
    const restored = workoutsOf(ok.next.plan).find((w) => w.date === target.date && w.id.endsWith("-undo"));
    assert.deepEqual(JSON.parse(JSON.stringify({ ...restored, id: target.id })), JSON.parse(JSON.stringify(target)), "exactly ref(d)");
    assert.equal(previewRevisionUndo(undoInput(s, id, today, readinessAt(today, "fresh", { complaints: "mild" }))).reason, "safety", `${goal}: still reduced`);
    // Load signal (negative feedback yesterday).
    const signal = structuredClone(s);
    const done = workoutsOf(signal.plan).filter((w) => w.date <= today && w.kind !== "race").pop();
    done.feedback = { rpe: 9, recovery: "tired", pain: "none", savedAt: at(done.date) };
    assert.equal(previewRevisionUndo(undoInput(signal, id, today, readinessAt(today))).reason, "safety", `${goal}: load signal`);
    // Fatigue caution with a quality unit inside the horizon.
    // Fatigue caution: blocks restoring quality inside the horizon, not a long run (entries are atomic, see 4.5).
    const fatigue = previewRevisionUndo(undoInput(s, id, today, readinessAt(today, "tired")));
    const restoresQuality = JSON.parse(s.plan.adjustments.at(-1).change).before.some(isQuality);
    if (restoresQuality) assert.equal(fatigue.reason, "safety", `${goal}: fatigue caution, quality`);
    else assert.equal(fatigue.ok, true, `${goal}: fatigue caution, long run only`);
  }
});

test("4.3 undo blocked next to the race day (R-3, Running Only calendar)", () => {
  const { s, id, today, target } = confirmedReduction("hm", (plan, w) => !protectionOf(plan, w.date));
  const forged = structuredClone(s);
  forged.plan.profile = { ...forged.plan.profile, eventDate: pekiAddDays(target.date, 1) };
  // The profile is immutable in revisions; this forged previous state only models "race tomorrow" for the undo gate.
  assert.equal(previewRevisionUndo(undoInput(forged, id, today, readinessAt(today))).reason, "safety");
});

test("4.4 historical growth above ref(d) is never restored on a protected day; a K3 downgrade undo is allowed", () => {
  const plan = PLANS["10k"];
  const prev = state(plan);
  const q = firstWhere(plan, (w) => isQuality(w) && growable(w) && protectionOf(plan, w.date) && w.date > pekiAddDays(TODAY, 2));
  const today = pekiAddDays(q.date, -2);
  const t = template(q.scientific.templateId);
  const higher = rebuild(plan, q, t.id, t.variants[t.variants.findIndex((v) => v.key === q.scientific.variant) + 1].key, { id: "sci1-" + q.date + "-" + t.id.toLowerCase() });
  // Revision 1 (pre-B-2, no rules marker): growth on the protected day, accepted by the base engine back then.
  const s1 = forgeRevision(prev, new Map([[q.id, higher]]), { rules: false, requestId: "req-hist-growth" });
  // K3: undoing that historical progression (back down to ref(d)) is allowed.
  // The runner kept running as planned (after a break or weak weeks the return rule 2c would reduce the unit again: R-4).
  const recent = Array.from({ length: 14 }, (_, i) => 3 + 2 * i).map((d) => ({ ...ACTS[0], duration: 60, id: "recent-" + d, date: pekiAddDays(today, -d) + "T06:00:00.000Z" }));
  const downgrade = previewRevisionUndo(undoInput(s1, s1.plan.adjustments.at(-1).id, today, readinessAt(today), [...ACTS, ...recent]));
  assert.equal(downgrade.ok, true, "undo of a historical progression");
  // Revision 2: safety reduction of the grown unit; undoing it would restore the grown unit above ref(d) → invalid.
  const reduced = buildWorkout({ id: "sci2-" + q.date + "-w06", date: q.date, week: q.week, templateId: "W06", variant: "20", status: "active", reasons: ["RECOVERY_REDUCE"], pace: plan.scientific.pace, profile: plan.profile });
  const s2 = forgeRevision(s1, new Map([[higher.id, reduced]]), { requestId: "req-hist-red" });
  assert.equal(previewRevisionUndo(undoInput(s2, s2.plan.adjustments.at(-1).id, today, readinessAt(today), [...ACTS, ...recent])).reason, "invalid", "growth above ref(d)");
  // 4.7: an unreadable earlier entry makes ref(d) unavailable → K5 unavailable.
  const broken = structuredClone(s2);
  broken.plan.adjustments[broken.plan.adjustments.length - 2].change = "{not json";
  assert.equal(planReference(broken.plan, q.date), null);
});

test("4.2/4.6 undo of an intro (easy restored): allowed under hold, not under stop; linked replacement → linked_or_reviewed", () => {
  const plan = PLANS.hm;
  const prev = state(plan);
  const easy = firstWhere(plan, (w) => w.kind === "easy" && !protectionOf(plan, w.date) && w.date > pekiAddDays(TODAY, 2));
  const today = pekiAddDays(easy.date, -2);
  const intro = rebuild(plan, easy, "W22", "5", { id: "sci1-" + easy.date + "-w22", reasons: ["QUALITY_INTRO_ELIGIBLE", "CONFIRMATION_REQUIRED"], status: "active" });
  const s1 = forgeRevision(prev, new Map([[easy.id, intro]]), { requestId: "req-intro" });
  const id = s1.plan.adjustments.at(-1).id;
  assert.equal(previewRevisionUndo(undoInput(s1, id, today, readinessAt(today, "very_tired"))).ok, true, "hold: easy restored");
  assert.equal(previewRevisionUndo(undoInput(s1, id, today, readinessAt(today, "fresh", { warningSigns: true }))).reason, "safety", "stop");
  const linked = structuredClone(s1);
  workoutsOf(linked.plan).find((w) => w.id === intro.id).linkedActivityId = "act-x";
  assert.equal(previewRevisionUndo(undoInput(linked, id, today, readinessAt(today))).reason, "linked_or_reviewed");
});

test("4.5 combined entry: evaluated per unit, atomic (long run + quality reduced together; fatigue blocks only the quality → whole undo rejected)", () => {
  let checked = 0;
  for (const goal of GOAL_KEYS) {
    const { s, id, today } = confirmedReduction(goal);
    const before = JSON.parse(s.plan.adjustments.at(-1).change).before;
    if (!(before.length >= 2 && before.some(isQuality) && before.some((w) => w.kind === "long"))) continue;
    checked += 1;
    assert.equal(previewRevisionUndo(undoInput(s, id, today, readinessAt(today, "tired"))).reason, "safety", `${goal}: one unit blocked → whole entry`);
    const ok = previewRevisionUndo(undoInput(s, id, today, readinessAt(today)));
    assert.equal(ok.ok, true, `${goal}: all units pass → whole entry`);
    assert.equal(JSON.parse(ok.next.plan.adjustments.at(-1).change).after.length, before.length, "atomic: every unit restored");
  }
  assert.ok(checked >= 1, "a combined entry was exercised");
});

// ---------------------------------------------------------------- level 5: legacy upgrade

test("5.x upgrade: V-1/V-2 not applied, no growth marker (UP-d); manipulated growth marker → upgrade_growth_marker", () => {
  for (const goal of GOAL_KEYS) {
    const legacy = generatePekiPlan({ eventName: "Legacy", eventDate: day(9), distanceKm: GOALS[goal], currentWeeklyKm: 30, recentLongestKm: 14, experience: "experienced",
      trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], today: day(-8) });
    legacy.planId = "11111111-2222-4333-8444-555555555555"; legacy.createdAt = "2026-06-02T08:00:00.000Z";
    const prev = state(legacy);
    const u = previewScientificUpgrade({ state: prev, activities: ACTS, now: NOW, context: TEST_ONLY_CONTEXT, requestId: "req-up-" + goal, readiness: freshCheckIn() });
    assert.equal(u.ok, true, goal);
    assert.equal(validate(prev, u.next), null, `${goal}: upgrade passes`);
    const forged = structuredClone(u.next);
    const w = workoutsOf(forged.plan).find((x) => x.scientific && x.date > TODAY && x.kind !== "race");
    w.scientific.reasonCodes = [...w.scientific.reasonCodes, "LONG_RUN_STEP_CANDIDATE"];
    assert.equal(validate(prev, forged), "upgrade_growth_marker", `${goal}: UP-d`);
    // 5.4: an upgrade of a 2.x plan stays refused (current_version).
    assert.equal(previewScientificUpgrade({ state: u.next, activities: ACTS, now: NOW, context: TEST_ONLY_CONTEXT, requestId: "req-up2", readiness: freshCheckIn() }).reason, "current_version");
  }
});

// ---------------------------------------------------------------- level 8: historical documents

test("8.3/8.5 entries without rules stay readable; a revision outside protection is accepted; an entry with rules parses like before", () => {
  const plan = PLANS.hm;
  const prev = state(plan);
  const free = firstWhere(plan, (w) => w.kind === "easy" && !protectionOf(plan, w.date));
  const old = forgeRevision(prev, new Map([[free.id, null]]), { rules: false, requestId: "req-old" });
  assert.equal(validate(prev, old), null);
  const free2 = workoutsOf(old.plan).find((w) => w.status === "planned" && w.kind === "easy" && !protectionOf(plan, w.date) && w.id !== free.id);
  assert.equal(validate(old, forgeRevision(old, new Map([[free2.id, null]]), { requestId: "req-new" })), null);
  const change = JSON.parse(forgeRevision(prev, new Map([[free.id, null]])).plan.adjustments.at(-1).change);
  assert.equal(change.rules, SCIENTIFIC_RULES_MARKER);
  assert.equal(change.scope, SCIENTIFIC_SCOPE_MARKER, "cp-ro-1 is not overwritten");
  assert.ok(Array.isArray(change.before) && Array.isArray(change.after), "the base undo parser reads only before/after");
  void SCIENTIFIC_TEMPLATES_VERSION;
});

// ---------------------------------------------------------------- level 6: server integration (handleScientificAction + DB mirror)

const USER = "00000000-0000-4000-8000-0000000000a1";
function server(initial, activities, today) {
  const db = createScientificDb({ userId: USER, now: () => at(today, "16:00"), state: initial, activities });
  db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true);
  let n = 0;
  const call = (body) => handleScientificAction(body, db.deps({ newPlanId: () => "aaaaaaaa-bbbb-4ccc-8ddd-" + String(++n).padStart(12, "0") }));
  return { db, call };
}
let reqSeq = 0;
const rid = () => "req-b2-srv-" + String(++reqSeq).padStart(5, "0");

test("6.9 status reports the rule set cp-b2-1 next to the scope cp-ro-1", async () => {
  const { call } = server(null, ACTS, TODAY);
  const s = await call({ action: "status" });
  assert.equal(s.body.rules, "cp-b2-1");
  assert.equal(s.body.scope, "cp-ro-1");
});

test("6.2 server: growth on a protected day is not proposed; a protected reduction is stored, confirmed and its undo re-evaluated", async () => {
  // Growth: seeded tolerated evidence before a deload-week quality session.
  const c = protectedGrowthCases("10k").find((x) => protectionOf(PLANS["10k"], x.target.date) === "DELOAD_WEEK" && isQuality(x.target));
  const g = server(state(c.seeded.plan), c.seeded.activities, c.today);
  const p = await g.call({ action: "preview", kind: "revision", requestId: rid(), clientEngine: V, readiness: { recovery: "normal" } });
  assert.equal(p.status, 200);
  assert.ok(!(p.body.proposals ?? []).some((x) => GROWTH.has(x.action)), JSON.stringify(p.body.proposals));
  assert.ok((p.body.proposals ?? []).some((x) => x.action === "info" && x.reason === "DELOAD_WEEK"));
  // Reduction: reduced check-in the day before a protected demanding run.
  const plan = structuredClone(PLANS.hm);
  const target = workoutsOf(plan).find((w) => w.status === "planned" && isDemanding(w) && protectionOf(plan, w.date) && w.date < pekiAddDays(plan.profile.eventDate, -1));
  const today = pekiAddDays(target.date, -1);
  for (const w of workoutsOf(plan)) if (w.date <= today && w.kind !== "race") w.status = "completed";
  const r = server(state(plan), ACTS, today);
  const requestId = rid();
  const prev = await r.call({ action: "preview", kind: "revision", requestId, clientEngine: V, readiness: { recovery: "fresh", complaints: "mild" } });
  assert.equal(prev.body.status, "preview", JSON.stringify(prev.body).slice(0, 300));
  const conf = await r.call({ action: "confirm", requestId, clientEngine: V });
  assert.equal(conf.status, 200);
  const entry = conf.body.state.plan.adjustments.at(-1);
  assert.match(entry.change, /"rules":"cp-b2-1"/);
  // Undo while still reduced → safety; in a normal state → preview.
  const u1 = await r.call({ action: "preview", kind: "undo", requestId: rid(), clientEngine: V, adjustmentId: entry.id, readiness: { recovery: "fresh", complaints: "mild" } });
  assert.equal(u1.body.status, "safety");
  const u2 = await r.call({ action: "preview", kind: "undo", requestId: rid(), clientEngine: V, adjustmentId: entry.id, readiness: { recovery: "normal" } });
  assert.equal(u2.body.status, "preview", JSON.stringify(u2.body).slice(0, 300));
});

test("6.x server validation: a forged growing next state is rejected by serverValidateNext (422 path) with and without context", () => {
  const plan = PLANS["10k"];
  const prev = state(plan);
  const q = firstWhere(plan, (w) => isQuality(w) && growable(w) && protectionOf(plan, w.date));
  const t = template(q.scientific.templateId);
  const next = forgeRevision(prev, new Map([[q.id, rebuild(plan, q, t.id, t.variants[t.variants.findIndex((v) => v.key === q.scientific.variant) + 1].key, { id: "sci1-" + q.date + "-" + t.id.toLowerCase() })]]));
  const ctx = b2Context(prev, ACTS, NOW, freshCheckIn());
  assert.equal(serverValidateNext("revision", prev, next, TODAY, [], ctx), "growth_in_protected_period");
  assert.equal(serverValidateNext("undo", prev, next, TODAY, [], ctx), "growth_in_protected_period");
  assert.equal(serverValidateNext("revision", prev, next, TODAY, []), "growth_in_protected_period");
});
