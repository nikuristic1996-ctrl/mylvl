// B-4: the same performance (tolerated execution) is the basis of at most one progression. Mechanism: evidence record in
// the change entry (evidence.ts), consumption = union of all records, CAS digest for parallel/repeated confirmations.
// Real engine plans and paths; synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { H, REASON_CODES, SCIENTIFIC_ENGINE_VERSION as V, SCIENTIFIC_SCOPE_MARKER, SCIENTIFIC_RULES_MARKER, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { adaptScientificPlan, previewRevisionUndo } from "../shared/domain/peki/scientific/adapt.ts";
import { buildWorkout } from "../shared/domain/peki/scientific/planner.ts";
import { template } from "../shared/domain/peki/scientific/library.ts";
import { REVISION_PREFIX, validateScientificRevision, workoutsOf } from "../shared/domain/peki/scientific/revision.ts";
import { consumedEvidence, freshEvidence } from "../shared/domain/peki/scientific/evidence.ts";
import { b2Context, protectionOf } from "../shared/domain/peki/scientific/protection.ts";
import { handleScientificAction, serverValidateNext } from "../shared/domain/peki/scientific/server.ts";
import { pekiAddDays } from "../shared/domain/peki/pekiRunEligibility.ts";
import { createScientificDb } from "./support/scientificDbFake.mjs";
import { ACTS, at, isQuality, makePlan, readinessAt, seedEvidence, state } from "./support/b2Scenarios.mjs";

const GOAL_KEYS = ["5k", "10k", "hm", "m"];
const GROWTH = new Set(["progress_quality", "progress_long"]);
const evidenceOf = (s) => JSON.parse(s.plan.adjustments.at(-1).change).evidence;
const adapt = (s, activities, day, requestId, readiness = readinessAt(day)) =>
  adaptScientificPlan({ state: s, activities, now: at(day), context: TEST_ONLY_CONTEXT, requestId, readiness });
const linkedOf = (plan) => workoutsOf(plan).filter((w) => w.linkedActivityId).map((w) => w.id);

/** A confirmed progression of `kind` in a loading week of a real plan (seeded tolerated executions, lead 1 day). */
function confirmed(goal, kind, accept = () => true) {
  const plan = makePlan(goal);
  const targets = workoutsOf(plan).filter((w) => w.status === "planned" && !protectionOf(plan, w.date) && (kind === "quality" ? isQuality(w) : w.kind === "long") && accept(plan, w));
  for (const target of targets) {
    const today = pekiAddDays(target.date, -1);
    let seeded;
    try { seeded = seedEvidence(plan, target, today); } catch { continue; }
    const s0 = state(seeded.plan);
    const r = adapt(s0, seeded.activities, today, "req-b4-" + goal + "-" + kind);
    const p = r.proposals.find((x) => GROWTH.has(x.action));
    if (!p || !r.preview) continue;
    return { s0, s1: r.preview.next, today, target, seeded, activities: seeded.activities, proposal: p };
  }
  return null;
}
/** Goals with a confirmable step per kind (5k/10k long-run steps exceed the personal cap in these profiles). */
function scenarios() {
  const out = [];
  for (const goal of GOAL_KEYS) for (const kind of ["quality", "long"]) { const c = confirmed(goal, kind); if (c) out.push({ goal, kind, c }); }
  return out;
}

test("B4-1 reason code and record: EVIDENCE_CONSUMED exists; a confirmed progression records exactly its tolerated units", () => {
  assert.ok(REASON_CODES.includes("EVIDENCE_CONSUMED"));
  const all = scenarios();
  assert.ok(all.filter((x) => x.kind === "quality").length === 4 && all.filter((x) => x.kind === "long").length >= 2, all.map((x) => x.goal + "/" + x.kind).join(","));
  for (const { goal, kind, c } of all) {
    const e = evidenceOf(c.s1);
    assert.equal(e.kind, kind, `${goal}/${kind}`);
    assert.deepEqual(e.units, [...c.seeded.seeded].sort(), `${goal}/${kind}: the seeded tolerated units are the evidence`);
    if (kind === "quality") assert.equal(e.templateId, c.target.scientific.templateId);
    const change = c.s1.plan.adjustments.at(-1).change;
    assert.match(change, /"scope":"cp-ro-1","rules":"cp-b2-1","evidence":\{/, "markers kept, record next to them");
    assert.deepEqual([...consumedEvidence(c.s1.plan)].sort(), e.units);
    assert.equal(consumedEvidence(c.s0.plan).size, 0, "nothing consumed before the confirmation");
    assert.equal(validateScientificRevision(c.s0, c.s1, c.today, linkedOf(c.s0.plan), b2Context(c.s0, c.activities, at(c.today), readinessAt(c.today))), null);
  }
});

test("B4-2 repeated adaptation after a confirmed long-run step: no second step on the same long runs (hm, m), info instead", () => {
  // Before B-4 the stage-B-2 engine proposed progress_long again two days later (hm/m: 19.07. on sci-…-07-25-w08) on
  // the same two tolerated long runs; see the PR evidence (scratch comparison against the B-2 commit).
  for (const goal of ["hm", "m"]) {
    const c = confirmed(goal, "long");
    let infos = 0;
    for (let i = 1; i <= 6; i += 1) {
      const day = pekiAddDays(c.today, i);
      const r = adapt(c.s1, c.activities, day, "req-b4-rep-" + goal + i);
      assert.ok(!r.proposals.some((p) => p.action === "progress_long"), `${goal} ${day}: no second long-run step`);
      infos += r.proposals.filter((p) => p.reason === "EVIDENCE_CONSUMED").length;
    }
    assert.ok(infos >= 1, `${goal}: the consumed evidence is reported`);
  }
});

test("B4-3 new request ids, repeated refresh and new unlinked activities never reopen consumed evidence", () => {
  for (const { goal, kind, c } of scenarios()) {
    const extraRuns = [1, 2, 3].map((n) => ({ id: "b4-extra-" + n, type: "running", date: at(pekiAddDays(c.today, -n), "06:00"), duration: 45, distance: 8, source: "screenshot", validationStatus: "user_confirmed" }));
    for (const [label, acts] of [["same", c.activities], ["new activities", [...c.activities, ...extraRuns]]]) {
      for (let n = 0; n < 5; n += 1) {
        const r = adapt(c.s1, acts, c.today, "req-b4-refresh-" + label.replace(/ /g, "") + n);
        const growth = r.proposals.filter((p) => GROWTH.has(p.action));
        if (!growth.length) continue;
        // Any remaining growth must rest on other (fresh) evidence than the consumed record.
        const e = evidenceOf(r.preview.next);
        const used = new Set(evidenceOf(c.s1).units);
        assert.ok(!e.units.some((u) => used.has(u)), `${goal}/${kind}/${label}: no unit used twice`);
      }
    }
  }
});

test("B4-4 new relevant performance allows the next regular step (disjoint evidence); safety reductions are never blocked", () => {
  for (const goal of ["hm", "m"]) {
    const c = confirmed(goal, "long");
    // The athlete completes the progressed long run and the following one with tolerated feedback (new performance).
    const plan = structuredClone(c.s1.plan);
    const longs = workoutsOf(plan).filter((w) => w.kind === "long" && w.date > c.today && w.scientific?.templateId !== "W21").sort((a, b) => a.date.localeCompare(b.date));
    const [doneA, doneB] = longs;
    const nextLong = longs.slice(2).find((w) => !protectionOf(plan, w.date));
    const today2 = pekiAddDays(nextLong.date, -1);
    const newActs = [];
    for (const w of workoutsOf(plan)) {
      if (w.date > today2 || w.kind === "race" || w.status === "completed") continue;
      w.status = "completed";
      if (w.id === doneA.id || w.id === doneB.id) {
        const minutes = w.scientific.durationSeconds / 60;
        newActs.push({ id: "b4-" + w.id, type: "running", date: at(w.date, "05:00"), duration: minutes, distance: Math.round(minutes / 6.2 * 10) / 10, source: "screenshot", validationStatus: "user_confirmed" });
        Object.assign(w, { linkedActivityId: "b4-" + w.id, feedback: { rpe: 3, recovery: "normal", pain: "none", savedAt: at(w.date) } });
      }
    }
    const acts = [...c.activities, ...newActs];
    const s = state(plan);
    const r = adapt(s, acts, today2, "req-b4-new-" + goal);
    const step = r.proposals.find((p) => p.action === "progress_long");
    assert.ok(step && r.preview, `${goal}: new tolerated long runs → regular step (${r.proposals.map((p) => p.action + ":" + p.reason).join(",")})`);
    const e = evidenceOf(r.preview.next);
    assert.ok(e.units.includes(doneA.id) || e.units.includes(doneB.id), "the new long runs are the evidence");
    assert.ok(!e.units.some((u) => evidenceOf(c.s1).units.includes(u)), "disjoint from the consumed record");
    // Safety: a reduced check-in on the consumed state still reduces every open demanding run.
    const red = adapt(c.s1, c.activities, pekiAddDays(c.today, 1), "req-b4-red-" + goal, readinessAt(pekiAddDays(c.today, 1), "fresh", { complaints: "mild" }));
    assert.ok(red.preview && red.proposals.some((p) => p.action === "reduce"), `${goal}: reduction proposed`);
    assert.equal(evidenceOf(red.preview.next), undefined, "a reduction records no evidence");
  }
});

test("B4-5 undo of a progression does not release its evidence", () => {
  const c = confirmed("hm", "long");
  const id = c.s1.plan.adjustments.at(-1).id;
  const u = previewRevisionUndo({ state: c.s1, adjustmentId: id, activities: c.activities, now: at(c.today), context: TEST_ONLY_CONTEXT, requestId: "req-b4-undo", readiness: readinessAt(c.today) });
  assert.equal(u.ok, true);
  assert.deepEqual([...consumedEvidence(u.next.plan)].sort(), evidenceOf(c.s1).units);
  const r = adapt(u.next, c.activities, c.today, "req-b4-after-undo");
  assert.ok(!r.proposals.some((p) => p.action === "progress_long"), "no step on released evidence");
  assert.ok(r.proposals.some((p) => p.reason === "EVIDENCE_CONSUMED"));
});

// ---------------------------------------------------------------- stage 2: forged revisions

function forge(prev, target, templateId, variant, { evidence, rules = true, extraGrowth } = {}) {
  const plan = prev.plan;
  const rev = plan.scientific.revision + 1;
  const g = buildWorkout({ id: "sci" + rev + "-" + target.date + "-" + templateId.toLowerCase(), date: target.date, week: target.week, templateId, variant, status: "active",
    reasons: [templateId >= "W07" && templateId <= "W10" ? "LONG_RUN_STEP_CANDIDATE" : "QUALITY_PROGRESSION_CANDIDATE", "CONFIRMATION_REQUIRED"], pace: plan.scientific.pace, profile: plan.profile });
  const replace = new Map([[target.id, g], ...(extraGrowth ? [extraGrowth] : [])]);
  const weeks = plan.weeks.map((week) => ({ ...week, workouts: week.workouts.map((w) => replace.get(w.id) ?? w) }));
  const change = { revision: rev, engine: plan.engineVersion, scope: SCIENTIFIC_SCOPE_MARKER, ...(rules ? { rules: SCIENTIFIC_RULES_MARKER } : {}), ...(evidence !== undefined ? { evidence } : {}),
    before: [...replace.keys()].map((id) => workoutsOf(plan).find((w) => w.id === id)), after: [...replace.values()], readinessCheckIn: null };
  return { ...prev, plan: { ...plan, weeks, scientific: { ...plan.scientific, revision: rev },
    adjustments: [...plan.adjustments, { id: REVISION_PREFIX + "req-b4-forged-" + rev, createdAt: at(pekiAddDays(target.date, -1)), reason: "forged", change: JSON.stringify(change) }] } };
}

test("B4-6 stage 2 rejects growth without, with invalid or with consumed evidence (quality and long run)", () => {
  // Quality: the engine's own confirmed progression gives a valid base; forge a second progression of the next unit.
  // A target that has a later unprotected unit of the same template (the forged second progression needs one).
  const laterSame = (plan, w) => workoutsOf(plan).some((x) => x.status === "planned" && x.date > w.date && x.scientific?.templateId === w.scientific.templateId && !protectionOf(plan, x.date));
  const q = confirmed("10k", "quality", laterSame) ?? confirmed("hm", "quality", laterSame) ?? confirmed("m", "quality", laterSame);
  const s1 = q.s1, plan = s1.plan;
  const today = q.today;
  const tid = q.target.scientific.templateId;
  const next = workoutsOf(plan).find((w) => w.status === "planned" && w.date > q.target.date && w.scientific?.templateId === tid && !protectionOf(plan, w.date));
  const t = template(tid);
  const up = t.variants[t.variants.findIndex((v) => v.key === next.scientific.variant) + 1]?.key ?? next.scientific.variant;
  const ctx = b2Context(s1, q.activities, at(today), readinessAt(today));
  const v = (n) => validateScientificRevision(s1, n, today, linkedOf(plan), ctx);
  const used = evidenceOf(s1).units;
  assert.equal(v(forge(s1, next, tid, up)), "evidence_missing");
  assert.equal(v(forge(s1, next, tid, up, { evidence: { kind: "quality", templateId: tid, units: used } })), "evidence_consumed", "same units again");
  assert.equal(v(forge(s1, next, tid, up, { evidence: { kind: "quality", templateId: tid, units: [used[0]] } })), "evidence_invalid", "one unit");
  assert.equal(v(forge(s1, next, tid, up, { evidence: { kind: "quality", templateId: tid, units: [used[0], used[0]] } })), "evidence_invalid", "duplicate unit");
  assert.equal(v(forge(s1, next, tid, up, { evidence: { kind: "quality", templateId: tid, units: ["sci-x", "sci-y"] } })), "evidence_invalid", "unknown units");
  assert.equal(v(forge(s1, next, tid, up, { evidence: { kind: "long", units: used } })), "evidence_invalid", "wrong kind");
  assert.equal(v(forge(s1, next, tid, up, { evidence: { kind: "quality", templateId: "W99", units: used } })), "evidence_invalid", "wrong template");
  assert.equal(v(forge(s1, next, tid, up, { evidence: "x" })), "evidence_invalid", "malformed record");
  // A record on a non-growth revision (pre-consumption without a step) is refused as well.
  const easy = workoutsOf(q.s0.plan).find((w) => w.status === "planned" && w.kind === "easy" && w.date > today && !protectionOf(q.s0.plan, w.date));
  const dropOnly = structuredClone(q.s0);
  for (const week of dropOnly.plan.weeks) week.workouts = week.workouts.filter((w) => w.id !== easy.id);
  dropOnly.plan.scientific.revision += 1;
  dropOnly.plan.adjustments.push({ id: REVISION_PREFIX + "req-b4-drop", createdAt: at(today), reason: "forged", change: JSON.stringify({ revision: dropOnly.plan.scientific.revision, engine: V,
    scope: SCIENTIFIC_SCOPE_MARKER, rules: SCIENTIFIC_RULES_MARKER, evidence: { kind: "quality", templateId: tid, units: used }, before: [easy], after: [], readinessCheckIn: null }) });
  assert.equal(validateScientificRevision(q.s0, dropOnly, today, linkedOf(q.s0.plan), b2Context(q.s0, q.activities, at(today), readinessAt(today))), "evidence_invalid");
  // The server validator (422 path) applies the same rule.
  assert.equal(serverValidateNext("revision", s1, forge(s1, next, tid, up, { evidence: { kind: "quality", templateId: tid, units: used } }), today, linkedOf(plan), ctx), "evidence_consumed");

  // Long run.
  const l = confirmed("hm", "long");
  const nextLong = workoutsOf(l.s1.plan).find((w) => w.kind === "long" && w.status === "planned" && w.date > l.target.date && !protectionOf(l.s1.plan, w.date));
  const lctx = b2Context(l.s1, l.activities, at(l.today), readinessAt(l.today));
  const target = nextLong.scientific.durationSeconds + H.longRunStepMinutes.value * 60;
  const variants = ["W07", "W08", "W09", "W10"].flatMap((id) => template(id).variants.map((x) => ({ id, key: x.key, s: x.segments.reduce((a, b) => a + b.seconds, 0) })));
  const o = variants.find((x) => x.s === target);
  assert.ok(o, "a +5 min long variant exists");
  assert.equal(validateScientificRevision(l.s1, forge(l.s1, nextLong, o.id, o.key, { evidence: { kind: "long", units: evidenceOf(l.s1).units } }), l.today, linkedOf(l.s1.plan), lctx), "evidence_consumed");
  assert.equal(validateScientificRevision(l.s1, forge(l.s1, nextLong, o.id, o.key), l.today, linkedOf(l.s1.plan), lctx), "evidence_missing");
});

test("B4-7 historical entries without a record: growth units are reconstructed conservatively", () => {
  const c = confirmed("hm", "long");
  const legacy = structuredClone(c.s1);
  const entry = legacy.plan.adjustments.at(-1);
  const change = JSON.parse(entry.change); delete change.evidence; delete change.rules;
  entry.change = JSON.stringify(change);
  const consumed = consumedEvidence(legacy.plan);
  for (const id of evidenceOf(c.s1).units) assert.ok(consumed.has(id), "every seeded long run counts as consumed");
  const r = adapt(legacy, c.activities, pekiAddDays(c.today, 2), "req-b4-legacy");
  assert.ok(!r.proposals.some((p) => p.action === "progress_long"));
  // An unreadable historical entry consumes nothing new but never breaks the reader.
  const broken = structuredClone(c.s1);
  broken.plan.adjustments.at(-1).change = "{oops";
  assert.equal(consumedEvidence(broken.plan).size, 0);
});

// ---------------------------------------------------------------- server: repeated and parallel confirmations

const USER = "00000000-0000-4000-8000-0000000000b4";
function server(initial, activities, today) {
  const clock = { day: today };
  const db = createScientificDb({ userId: USER, now: () => at(clock.day, "16:00"), state: initial, activities });
  db.clock = clock;
  db.setMode("pilot"); db.setGrant(USER, true); db.setOptIn(true);
  let n = 0;
  return { db, call: (body) => handleScientificAction(body, db.deps({ newPlanId: () => "aaaaaaaa-bbbb-4ccc-8ddd-" + String(++n).padStart(12, "0") })) };
}

test("B4-8 server: two previews with new request ids, one confirmation wins, the second is stale; later previews see consumed evidence", async () => {
  const c = confirmed("hm", "long");
  const srv = server(c.s0, c.activities, c.today);
  const body = (requestId) => ({ action: "preview", kind: "revision", requestId, clientEngine: V, readiness: { recovery: "normal" } });
  const a = await srv.call(body("req-b4-srv-a")), b = await srv.call(body("req-b4-srv-b"));
  assert.equal(a.body.status, "preview"); assert.equal(b.body.status, "preview");
  assert.ok(a.body.proposals.some((p) => p.action === "progress_long") && b.body.proposals.some((p) => p.action === "progress_long"));
  const [ca, cb] = await Promise.all([srv.call({ action: "confirm", requestId: "req-b4-srv-a", clientEngine: V }), srv.call({ action: "confirm", requestId: "req-b4-srv-b", clientEngine: V })]);
  const ok = [ca, cb].filter((x) => x.status === 200);
  assert.equal(ok.length, 1, "exactly one parallel confirmation succeeds");
  const lost = [ca, cb].find((x) => x.status !== 200);
  assert.equal(lost.status, 409); assert.equal(lost.body.error, "stale_state");
  assert.equal(srv.db.writes, 1);
  // Idempotent replay of the winner writes nothing; a new preview has no second step.
  const winner = ca.status === 200 ? "req-b4-srv-a" : "req-b4-srv-b";
  await srv.call({ action: "confirm", requestId: winner, clientEngine: V });
  assert.equal(srv.db.writes, 1);
  const same = await srv.call(body("req-b4-srv-c"));
  assert.ok(!(same.body.proposals ?? []).some((p) => GROWTH.has(p.action)), JSON.stringify(same.body.proposals));
  srv.db.clock.day = pekiAddDays(c.today, 2);
  const later = await srv.call(body("req-b4-srv-d"));
  assert.ok(!(later.body.proposals ?? []).some((p) => GROWTH.has(p.action)), JSON.stringify(later.body.proposals));
  assert.ok((later.body.proposals ?? []).some((p) => p.reason === "EVIDENCE_CONSUMED"), JSON.stringify(later.body));
});
