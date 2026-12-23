// F6 (variant C, decision E-1/E-2 open): taper anchored to the race date. Real engine plans for all 7 race weekdays,
// 4 distances, 3 experience levels and 2 training-day sets. Before/after against the previous stage is recorded in the
// staged running-core matrix (tests/fixtures/peki-running-core-matrix.safety.json, stage F6: K-U and K-Z per case).
// The taper durations and reductions stay those of H.taper; nothing here declares them scientifically approved.
import test from "node:test";
import assert from "node:assert/strict";
import { H, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan, longRunCaps, taperDayFactor } from "../shared/domain/peki/scientific/planner.ts";
import { adaptScientificPlan } from "../shared/domain/peki/scientific/adapt.ts";
import { protectionOf } from "../shared/domain/peki/scientific/protection.ts";
import { workoutsOf } from "../shared/domain/peki/scientific/revision.ts";
import { pekiAddDays } from "../shared/domain/peki/pekiRunEligibility.ts";
import { NOW, day, freshCheckIn, observedBase, profile } from "./support/scientificFixtures.mjs";

const GOALS = ["5k", "10k", "hm", "m"];
const EXPERIENCE = ["experienced", "regular", "beginner"];
const DAY_SETS = { all: [0, 1, 2, 3, 4, 5, 6], four: [1, 3, 5, 6] };
const WEEKS = { "5k": 10, "10k": 12, hm: 14, m: 18 };
const ENVELOPE = H.weeklyEnvelopeReviewRatio.value;
const EPS = 1e-6;
const daysBetween = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
const weekday = (d) => new Date(d + "T00:00:00Z").getUTCDay();
const minutes = (ws) => ws.filter((w) => w.kind !== "race").reduce((s, w) => s + w.scientific.durationSeconds / 60, 0);

/** Independent reference of spec §2.1 (written from the table, not from the implementation). */
const REFERENCE = { "5k": [[7, 0.7]], "10k": [[7, 0.65]], hm: [[10, 0.6]], m: [[7, 0.5], [17, 0.725]] };
const reference = (goal, k) => (REFERENCE[goal].find(([upTo]) => k <= upTo)?.[1]) ?? 1;

function plans() {
  const out = [];
  for (const goal of GOALS) for (const experience of EXPERIENCE) for (const [setName, trainingDays] of Object.entries(DAY_SETS)) for (let wd = 0; wd < 7; wd += 1) {
    const anchor = day(7 * WEEKS[goal]);
    const eventDate = pekiAddDays(anchor, wd - ((weekday(anchor) + 6) % 7)); // wd 0 = Monday … 6 = Sunday
    const r = generateScientificPlan({ profile: profile({ goal, experience, trainingDays, eventDate, readiness: freshCheckIn() }), activities: observedBase(), now: NOW,
      context: TEST_ONLY_CONTEXT, planId: "11111111-2222-4333-8444-555555555555" });
    if (r.status === "planCandidate") out.push({ goal, experience, setName, wd, eventDate, plan: r.plan });
  }
  return out;
}
const ALL = plans();

test("F6 K-D: the day factor equals the independent reference for every day of every distance (k = 1 … 30)", () => {
  for (const goal of GOALS) for (let k = 1; k <= 30; k += 1) assert.equal(Math.round(taperDayFactor(goal, k) * 1e9) / 1e9, reference(goal, k), `${goal} k=${k}`);
  // No reduction before the taper start (transition days, E-2): k = T + 1 has factor 1.
  for (const goal of GOALS) assert.equal(taperDayFactor(goal, H.taper.value[goal].days + 1), 1);
});

test("F6 coverage: real plans for 7 race weekdays × 4 distances × 3 experience levels × 2 training-day sets", () => {
  assert.equal(ALL.length, 7 * 4 * 3 * 2, "every combination yields a plan");
  for (const goal of GOALS) assert.deepEqual([...new Set(ALL.filter((x) => x.goal === goal).map((x) => weekday(x.eventDate)))].sort(), [0, 1, 2, 3, 4, 5, 6]);
});

test("F6 K-F / K-V / C: prorated week budgets, hard cap on taper days, no compressed race week, long run by its own day", () => {
  for (const { goal, experience, setName, eventDate, plan } of ALL) {
    const label = `${goal}/${experience}/${setName}/race ${eventDate}`;
    const base = plan.scientific.basis.weeklyMinutes;
    const taperFrom = pekiAddDays(eventDate, -H.taper.value[goal].days);
    const budget = (from, to) => { let s = 0; for (let d = from; d <= to; d = pekiAddDays(d, 1)) if (d < eventDate) s += base / 7 * reference(goal, daysBetween(d, eventDate)); return s; };
    let phaseMinutes = 0, phaseBudget = 0;
    for (const week of plan.weeks) {
      const taperWeek = week.workouts.some((w) => w.date >= taperFrom) || week.planEndsOn >= taperFrom;
      if (!taperWeek || base === undefined) continue;
      assert.ok(week.scientific.reasonCodes.includes("TAPER_PROTECT"), `${label} ${week.startsOn}: taper week marked`);
      const from = week.planStartsOn, to = week.planEndsOn;
      // K-F / F-3: week minutes ≤ prorated budget × envelope (K-V: also the shortened race week).
      assert.ok(minutes(week.workouts) <= budget(from, to) * ENVELOPE + EPS, `${label} ${week.startsOn}: ${minutes(week.workouts)} > ${budget(from, to) * ENVELOPE}`);
      // C: minutes on taper days ≤ the sum of their prorated budgets (per week and therefore per phase).
      const onTaper = week.workouts.filter((w) => w.date >= taperFrom);
      const cap = budget(from < taperFrom ? taperFrom : from, to);
      assert.ok(minutes(onTaper) <= cap + EPS, `${label} ${week.startsOn}: taper days ${minutes(onTaper)} > ${cap}`);
      phaseMinutes += minutes(onTaper); phaseBudget += cap;
      // F-7: a long run follows f(k) of its own day (caps unchanged, rounded down); W21 excluded.
      const caps = longRunCaps(goal, plan.scientific.basis.level === "R" ? "I" : plan.scientific.basis.level, plan.scientific.basis, plan.scientific.pace.easyBand);
      for (const long of week.workouts.filter((w) => w.kind === "long" && w.scientific.templateId !== "W21")) {
        const limit = Math.min(caps.minutesCap, plan.scientific.basis.d30Minutes) * reference(goal, daysBetween(long.date, eventDate)) * 60;
        assert.ok(long.scientific.durationSeconds <= limit + EPS, `${label} ${long.id}: ${long.scientific.durationSeconds} > ${limit}`);
      }
    }
    assert.ok(phaseMinutes <= phaseBudget + EPS, `${label}: taper phase ${phaseMinutes} > ${phaseBudget}`);
    // The specified reduction is reached in the last 7 days (no compressed race week, no under-reduction).
    // 5 km / 10 km: the taper is exactly the last 7 days, so the window equals the phase (hm/m: phase sum above).
    if (base !== undefined && H.taper.value[goal].days === 7) {
      const last7 = minutes(workoutsOf(plan).filter((w) => w.date >= pekiAddDays(eventDate, -7) && w.date < eventDate));
      assert.ok(last7 <= base * reference(goal, 1) + EPS, `${label}: last 7 days ${last7} > ${base * reference(goal, 1)}`);
    }
  }
});

test("F6 K-Z: no unit on a non-training day, on the race day or later; the race stays the only event on its day", () => {
  for (const { goal, setName, eventDate, plan } of ALL) {
    const trainingDays = DAY_SETS[setName];
    for (const w of workoutsOf(plan)) {
      if (w.kind === "race") { assert.equal(w.date, eventDate); continue; }
      assert.ok(w.date < eventDate, `${goal} ${w.id}: before the race`);
      assert.ok(trainingDays.includes(weekday(w.date)), `${goal} ${w.id}: on a training day`);
    }
    const byDay = new Map();
    for (const w of workoutsOf(plan)) byDay.set(w.date, (byDay.get(w.date) ?? 0) + 1);
    assert.ok([...byDay.values()].every((n) => n === 1), `${goal}: at most one session per day`);
  }
});

test("F6 F-8 / B-2: taper quality stays the start variant marked TAPER_PROTECT; growth in the taper stays blocked", () => {
  for (const { goal, eventDate, plan } of ALL.filter((x) => x.experience === "experienced" && x.setName === "all")) {
    const taperFrom = pekiAddDays(eventDate, -H.taper.value[goal].days);
    for (const w of workoutsOf(plan).filter((x) => x.date >= taperFrom && x.kind !== "race")) {
      assert.equal(protectionOf(plan, w.date), "TAPER_PROTECT", `${goal} ${w.id}: protected`);
      if ((w.scientific.qualityWorkSeconds ?? 0) > 0) assert.ok(w.scientific.reasonCodes.includes("TAPER_PROTECT"), `${goal} ${w.id}: taper quality marker`);
    }
  }
});

test("F6 K-S: safety reductions stay effective in the F6 taper (reduced → W04 / easy replacement, stop → overlay only)", () => {
  for (const { goal, eventDate, plan } of ALL.filter((x) => x.experience === "experienced" && x.setName === "all" && x.wd === 5)) {
    const today = pekiAddDays(eventDate, -6);
    const p = structuredClone(plan);
    for (const w of workoutsOf(p)) if (w.date <= today && w.kind !== "race") w.status = "completed";
    const s = { schemaVersion: 1, plan: p, history: [] };
    const at = `${today}T18:00:00.000Z`;
    const reduced = adaptScientificPlan({ state: s, activities: observedBase(), now: at, context: TEST_ONLY_CONTEXT, requestId: "req-f6-red-" + goal, readiness: { reportedAt: `${today}T17:30:00.000Z`, recovery: "fresh", complaints: "mild" } });
    const demanding = workoutsOf(p).filter((w) => w.date > today && w.date <= pekiAddDays(today, H.reviewHorizonDays.value) && w.kind !== "race" && (w.scientific.load === "demanding" || w.scientific.load === "high"));
    for (const w of demanding) assert.ok(reduced.proposals.some((x) => (x.action === "reduce" || x.action === "drop") && x.workoutId === w.id), `${goal} ${w.id}: reduced`);
    assert.ok(!reduced.proposals.some((x) => x.action === "progress_long" || x.action === "progress_quality" || x.action === "intro_quality"));
    const stop = adaptScientificPlan({ state: s, activities: observedBase(), now: at, context: TEST_ONLY_CONTEXT, requestId: "req-f6-stop-" + goal, readiness: { reportedAt: `${today}T17:30:00.000Z`, recovery: "fresh", complaints: "none", warningSigns: true } });
    assert.equal(stop.status, "overlayOnly");
    assert.equal(stop.preview, undefined);
  }
});
