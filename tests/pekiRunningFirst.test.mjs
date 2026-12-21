// Phase 9.5d.8b.1 (Running First): running planning without football context, layer-B adapter for known additional loads
// and the D15 explanations. Synthetic data only. No plan output may change compared with 2.0.0 (equivalence tests below).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleScientificAction, sanitizeProfile } from "../shared/domain/peki/scientific/server.ts";
import { SCIENTIFIC_ENGINE_VERSION, TEST_ONLY_CONTEXT } from "../shared/domain/peki/scientific/config.ts";
import { generateScientificPlan } from "../shared/domain/peki/scientific/planner.ts";
import { additionalLoadsOnWeekday, knownAdditionalLoads, hasKnownAdditionalLoads, withoutAdditionalLoads } from "../shared/domain/peki/scientific/additionalLoad.ts";
import { hardDayConflict, hasExternalHardLoad, isSportDay, weekday } from "../shared/domain/peki/scientific/calendar.ts";
import { explainPlan, explainWeek } from "../shared/domain/peki/scientific/explain.ts";
import { validateScientificDocument } from "../shared/domain/peki/scientific/planDocument.ts";
import { generatePekiPlan } from "../shared/domain/peki/pekiEngine.ts";
import { pekiAddDays } from "../shared/domain/peki/pekiRunEligibility.ts";
import { scientificProfilePayload } from "../src/features/peki/scientificProtocol.ts";
import { createScientificDb } from "./support/scientificDbFake.mjs";
import { GOALS, NOW, TODAY, day, freshCheckIn, observedBase, profile } from "./support/scientificFixtures.mjs";

const V = SCIENTIFIC_ENGINE_VERSION;
const PLAN_ID = "11111111-2222-4333-8444-555555555555";
const plan = (p, activities = observedBase()) => generateScientificPlan({ profile: p, activities, now: NOW, context: TEST_ONLY_CONTEXT, planId: PLAN_ID, createdAt: NOW });
const runningOnly = (goal, extra = {}) => {
  const p = profile({ goal, experience: goal === "5k" ? "beginner" : "experienced", readiness: freshCheckIn(), ...extra });
  delete p.footballDays; delete p.footballMatchDays; delete p.otherSportDays;
  return p;
};
const allWorkouts = (p) => p.weeks.flatMap((w) => w.workouts);
const DEMANDING = new Set(["quality", "long", "race"]);

test("server profile validation accepts a profile without football or other sports, and still rejects invalid values", () => {
  for (const goal of Object.keys(GOALS)) {
    const p = runningOnly(goal, { readiness: undefined });
    const clean = sanitizeProfile(p, TODAY);
    assert.ok(clean, goal);
    assert.equal("footballDays" in clean, false, "a missing list is not invented");
    assert.ok(sanitizeProfile({ ...p, footballDays: [] }, TODAY));
    assert.ok(sanitizeProfile({ ...p, footballDays: null }, TODAY), "null is treated as missing");
  }
  const p = runningOnly("10k", { readiness: undefined });
  assert.equal(sanitizeProfile({ ...p, footballDays: [9] }, TODAY), null);
  assert.equal(sanitizeProfile({ ...p, otherSportDays: ["Tue"] }, TODAY), null);
  assert.equal(sanitizeProfile({ ...p, trainingDays: [] }, TODAY), null, "run days stay required");
  const { trainingDays, ...noDays } = p;
  assert.equal(sanitizeProfile(noDays, TODAY), null);
});

test("missing and empty sport lists plan identically for all four goals", () => {
  for (const goal of Object.keys(GOALS)) {
    const missing = plan(runningOnly(goal));
    const empty = plan({ ...runningOnly(goal), footballDays: [], footballMatchDays: [], otherSportDays: [] });
    assert.equal(missing.status, "planCandidate", `${goal}: ${JSON.stringify(missing).slice(0, 200)}`);
    assert.deepEqual(missing.plan.weeks, empty.plan.weeks, goal);
    assert.deepEqual(missing.plan.scientific, empty.plan.scientific, goal);
    assert.deepEqual(missing.plan.warnings, empty.plan.warnings, goal);
    const kinds = new Set(allWorkouts(missing.plan).map((w) => w.kind));
    assert.ok(kinds.has("easy") && kinds.has("race"), goal);
    assert.equal(explainPlan(missing.plan).additionalLoads.length, 0, `${goal}: no artificial load`);
    for (const w of missing.plan.weeks) {
      const e = explainWeek(missing.plan, w);
      assert.equal(e.blockedDays.filter((b) => b.rule !== "next_to_race").length, 0, `${goal}: no load block without loads`);
    }
  }
});

test("all four goals can be created and confirmed on the server without football context", async () => {
  for (const goal of Object.keys(GOALS)) {
    const db = createScientificDb({ userId: "00000000-0000-4000-8000-0000000000a1", now: () => NOW, state: null, activities: observedBase({ perWeek: 4, minutes: 50, longMinutes: 100 }) });
    db.setMode("pilot"); db.setGrant("00000000-0000-4000-8000-0000000000a1", true); db.setOptIn(true);
    let n = 0;
    const call = (body) => handleScientificAction(body, db.deps({ newPlanId: () => `aaaaaaaa-bbbb-4ccc-8ddd-${String(++n).padStart(12, "0")}` }));
    const requestId = `req-rf-${goal}-000001`;
    const p = await call({ action: "preview", kind: "create", requestId, clientEngine: V, profile: runningOnly(goal, { readiness: undefined }) });
    assert.equal(p.status, 200, `${goal}: ${JSON.stringify(p.body).slice(0, 300)}`);
    assert.equal(p.body.status, "preview", goal);
    const c = await call({ action: "confirm", requestId, clientEngine: V });
    assert.equal(c.status, 200, goal);
    assert.equal(c.body.state.plan.engineVersion, V);
    assert.equal(c.body.state.plan.profile.footballDays, undefined, `${goal}: nothing is invented in the stored profile`);
  }
});

test("existing sport data is kept: stored profile, adapter helper and client payload never drop it", () => {
  const p = profile({ goal: "hm", experience: "experienced", footballDays: [2, 4], footballMatchDays: [0], otherSportDays: [3], otherSportLabel: "Swimming", readiness: freshCheckIn() });
  const snapshot = structuredClone(p);
  const stripped = withoutAdditionalLoads(p);
  assert.deepEqual(p, snapshot, "withoutAdditionalLoads does not mutate");
  assert.deepEqual([stripped.footballDays, stripped.footballMatchDays, stripped.otherSportDays], [[], [], []]);
  const r = plan(p);
  assert.equal(r.status, "planCandidate");
  assert.deepEqual(r.plan.profile.footballDays, [2, 4]);
  assert.deepEqual(r.plan.profile.footballMatchDays, [0]);
  assert.deepEqual(r.plan.profile.otherSportDays, [3]);
  assert.equal(r.plan.profile.otherSportLabel, "Swimming");
  const payload = scientificProfilePayload({ ...p });
  assert.deepEqual(payload.footballDays, [2, 4]);
  assert.deepEqual(payload.otherSportDays, [3]);
  // Deployed Edge Function v1 still lists footballDays as required: the client sends an empty list when it is missing.
  const noFootball = scientificProfilePayload(runningOnly("10k"));
  assert.deepEqual(noFootball.footballDays, []);
});

test("adapter classifies known loads exactly like 2.0.0 (match high, training and other sports unknown)", () => {
  const p = profile({ footballDays: [2, 0], footballMatchDays: [0], otherSportDays: [4] });
  assert.deepEqual(additionalLoadsOnWeekday(p, 0), [{ weekday: 0, source: "football_match", load: "high" }]);
  assert.deepEqual(additionalLoadsOnWeekday(p, 2), [{ weekday: 2, source: "football_training", load: "unknown" }]);
  assert.deepEqual(additionalLoadsOnWeekday(p, 4), [{ weekday: 4, source: "other_sport", load: "unknown" }]);
  assert.deepEqual(additionalLoadsOnWeekday(p, 1), []);
  assert.deepEqual(knownAdditionalLoads(p).map((l) => l.weekday), [2, 4, 0], "Monday first");
  assert.equal(hasKnownAdditionalLoads(p), true);
  assert.equal(hasKnownAdditionalLoads(runningOnly("10k")), false);
  assert.equal(hasKnownAdditionalLoads({ ...runningOnly("10k"), footballDays: [] }), false);
  // Calendar rules still see the loads (conservative handling unchanged).
  const tue = (() => { let d = TODAY; while (weekday(d) !== 2) d = pekiAddDays(d, 1); return d; })();
  assert.equal(isSportDay(p, tue), true);
  assert.equal(hasExternalHardLoad(p, tue), true, "unknown load counts as hard");
  assert.equal(hardDayConflict(p, pekiAddDays(tue, 1), new Set()), "external");
  assert.equal(hardDayConflict(withoutAdditionalLoads(p), pekiAddDays(tue, 1), new Set()), null);
});

test("known loads are never silently ignored: no run on a load day, no demanding run on or next to one", () => {
  const variants = [
    { footballDays: [2, 4] }, { footballDays: [2, 4], footballMatchDays: [6] }, { otherSportDays: [1, 3] }, { footballDays: [5], otherSportDays: [2] },
  ];
  for (const goal of Object.keys(GOALS)) for (const v of variants) {
    const p = profile({ goal, experience: "experienced", trainingDays: [0, 1, 2, 3, 4, 5, 6], readiness: freshCheckIn(), ...v });
    const r = plan(p);
    if (r.status !== "planCandidate") continue;
    for (const w of allWorkouts(r.plan)) {
      if (w.kind === "race") continue;
      assert.equal(isSportDay(p, w.date), false, `${goal} ${JSON.stringify(v)}: run on load day ${w.date}`);
      if (DEMANDING.has(w.kind)) {
        for (const o of [-1, 0, 1]) assert.equal(hasExternalHardLoad(p, pekiAddDays(w.date, o)), false, `${goal} ${JSON.stringify(v)}: ${w.kind} next to load`);
      }
    }
    const e = explainPlan(r.plan);
    assert.ok(e.additionalLoads.length > 0, "the explanation lists the known loads");
  }
});

test("explanations are pure, name calendar conflicts and only offer alternatives that satisfy the rules", () => {
  const p = profile({ goal: "m", experience: "experienced", footballDays: [2, 4], footballMatchDays: [0], readiness: freshCheckIn() });
  const r = plan(p);
  assert.equal(r.status, "planCandidate");
  const before = structuredClone(r.plan);
  const whole = explainPlan(r.plan);
  const weeks = r.plan.weeks.map((w) => explainWeek(r.plan, w));
  assert.deepEqual(r.plan, before, "explanations do not mutate the plan");
  assert.ok(whole.calendarConflictWeeks.length > 0);
  const withConflict = weeks.filter((e) => e.missing.some((m) => m.causes.includes("calendar_conflict")));
  assert.ok(withConflict.length > 0);
  assert.ok(weeks.some((e) => e.blockedDays.some((b) => (b.rule === "additional_load_day" || b.rule === "next_to_additional_load") && b.sources.length)));
  for (const [i, e] of weeks.entries()) {
    for (const a of e.alternatives) {
      if (a.kind !== "add_run_day") continue;
      assert.equal(p.trainingDays.includes(a.weekday), false);
      assert.equal(additionalLoadsOnWeekday(p, a.weekday).length, 0, `alternative ${a.weekday} in week ${i + 1} is a load day`);
    }
  }
  // Running only: no load-driven conflict anywhere, missing quality for beginners is explained by the base level.
  const beginner = plan(profile({ goal: "5k", experience: "beginner", readiness: freshCheckIn() }), observedBase({ perWeek: 2, minutes: 25, longMinutes: 0 }));
  if (beginner.status === "planCandidate") {
    for (const w of beginner.plan.weeks) {
      const e = explainWeek(beginner.plan, w);
      assert.equal(e.blockedDays.some((b) => b.rule !== "next_to_race"), false);
      const q = e.missing.find((m) => m.item === "quality");
      if (q) assert.deepEqual(q.causes, ["base_level"]);
    }
  }
});

test("legacy engine and document validation work without sport fields", () => {
  const legacyInput = { eventName: "Legacy 10k", eventDate: day(84), distanceKm: 10, currentWeeklyKm: 20, recentLongestKm: 8, experience: "experienced",
    trainingDays: [1, 3, 5, 6], performanceResults: [], today: TODAY };
  const legacy = generatePekiPlan(legacyInput);
  const legacyEmpty = generatePekiPlan({ ...legacyInput, footballDays: [], otherSportDays: [] });
  assert.deepEqual(legacy.weeks, legacyEmpty.weeks);
  const r = plan(runningOnly("hm"));
  assert.equal(validateScientificDocument({ schemaVersion: 1, plan: r.plan, history: [] }, TODAY), null);
});

test("architecture: only the adapter, validation and server read sport fields; no EXP, Garmin or award actions", () => {
  const SPORT = /footballDays|footballMatchDays|otherSportDays/;
  for (const file of ["planner.ts", "calendar.ts", "adapt.ts", "revision.ts", "explain.ts"]) {
    const src = readFileSync(new URL(`../shared/domain/peki/scientific/${file}`, import.meta.url), "utf8");
    assert.equal(SPORT.test(src), false, `${file} must read additional loads through additionalLoad.ts`);
  }
  const FORBIDDEN = /from\s+"[^"]*(\/(exp|Exp)(\/|\.|"|[A-Z])|[Gg]armin|[Aa]ward|supabase)|\.rpc\(/;
  for (const file of ["shared/domain/peki/scientific/additionalLoad.ts", "shared/domain/peki/scientific/explain.ts", "src/features/peki/extraLoads.ts",
    "src/features/peki/PekiExtraLoads.tsx", "src/features/peki/PekiPlanExplanation.tsx"]) {
    const imports = readFileSync(new URL(`../${file}`, import.meta.url), "utf8").split("\n").filter((l) => /^\s*import\b/.test(l)).join("\n");
    assert.equal(FORBIDDEN.test(imports), false, `${file} imports: ${imports}`);
  }
});

test("UI: extra loads are optional and collapsed, the preview asks once whether they are still current (DE/EN keys)", () => {
  const page = readFileSync(new URL("../src/features/peki/PekiPage.tsx", import.meta.url), "utf8");
  const extra = readFileSync(new URL("../src/features/peki/PekiExtraLoads.tsx", import.meta.url), "utf8");
  const upgrade = readFileSync(new URL("../src/features/peki/PekiPlanUpgradeCard.tsx", import.meta.url), "utf8");
  assert.match(extra, /<details[^>]*className="peki-extra-loads"/);
  assert.match(page, /useState\(false\)/, "extra section starts collapsed");
  assert.match(page, /PekiExtraLoadCheck/);
  assert.match(page, /disabled=\{[^}]*pendingNeedsExtraAnswer/);
  assert.match(upgrade, /needsExtraAnswer/);
  const explanation = readFileSync(new URL("../src/features/peki/PekiPlanExplanation.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(extra + explanation, /\bPEKI\b/, "new UI text uses Coach Peki, never PEKI");
  const de = readFileSync(new URL("../src/i18n/catalog.de-CH.ts", import.meta.url), "utf8");
  const en = readFileSync(new URL("../src/i18n/catalog.en.ts", import.meta.url), "utf8");
  for (const key of ["Additional regular training load (optional)", "Yes, still current", "Change entries", "Your load capacity"]) {
    assert.ok(de.includes(JSON.stringify(key)) || de.includes(`"${key}"`), `de-CH: ${key}`);
    assert.ok(en.includes(`"${key}"`), `en: ${key}`);
  }
});

test("prepared running-core blocks carry no thresholds, are not wired into planning and list their approvals", async () => {
  const { RUNNING_FOUNDATIONS, ENABLED_FOUNDATIONS, DOCUMENTED_APPROVALS, foundationStatus, foundationParameters, approvalMatrix } =
    await import("../shared/domain/peki/scientific/runningFoundations.ts");
  const keys = Object.keys(RUNNING_FOUNDATIONS);
  assert.deepEqual([...keys].sort(), ["basis_rebasing", "beginner_plan", "build_up_plan", "deload_and_taper", "frequency_adjustment", "goal_capacity_check",
    "goal_time_check", "long_run_progression", "pace_from_reference", "progression_corridor", "race_specific_quality", "short_history", "weekly_volume_progression"]);
  assert.equal(ENABLED_FOUNDATIONS.size, 0, "nothing enabled");
  assert.equal(DOCUMENTED_APPROVALS.size, 0, "no approval documented in code");
  for (const key of keys) {
    const spec = RUNNING_FOUNDATIONS[key];
    for (const p of Object.values(spec.parameters)) assert.equal(p.value, null, `${key}: no threshold before approval`);
    assert.equal(foundationStatus(key).status, "not_approved", key);
    assert.equal(foundationParameters(key), null, key);
    assert.equal(spec.version, null, `${key}: not implemented yet`);
    assert.ok(spec.approvals.length > 0 && spec.acceptanceTests.length > 0 && spec.current && spec.proposal && spec.basis.length > 0, key);
    for (const p of Object.values(spec.parameters)) assert.ok(spec.approvals.includes(p.approval), `${key}: parameter approval is listed`);
    assert.ok(Object.isFrozen(spec) && Object.isFrozen(spec.parameters), `${key}: contract is immutable`);
  }
  assert.ok(RUNNING_FOUNDATIONS.goal_time_check.invariants.some((i) => i.includes("D20 A")));
  assert.deepEqual(RUNNING_FOUNDATIONS.progression_corridor.decisions, ["D16 A"]);
  const approvals = approvalMatrix().map((row) => row.approval);
  for (const id of ["SW-05", "SW-08", "SW-10", "SW-12", "SW-29", "SW-30", "SW-31", "SW-32", "SW-33", "SW-34", "MED-19"]) assert.ok(approvals.includes(id), id);
  for (const file of ["planner.ts", "adapt.ts", "revision.ts", "server.ts", "calendar.ts", "observation.ts", "config.ts", "library.ts", "safety.ts"]) {
    const src = readFileSync(new URL(`../shared/domain/peki/scientific/${file}`, import.meta.url), "utf8");
    assert.equal(src.includes("runningFoundations"), false, `${file} must not use the prepared blocks yet`);
  }
});

test("each block can later be approved, enabled and versioned on its own without enabling another block", async () => {
  const { RUNNING_FOUNDATIONS, foundationStatus, foundationParameters } = await import("../shared/domain/peki/scientific/runningFoundations.ts");
  // Synthetic placeholder numbers (1, 2, …) only exercise the mechanism; they are not proposals for real values.
  for (const key of Object.keys(RUNNING_FOUNDATIONS)) {
    const spec = RUNNING_FOUNDATIONS[key];
    const values = { [key]: Object.fromEntries(Object.keys(spec.parameters).map((name, i) => [name, i + 1])) };
    const documented = new Set(spec.approvals);
    assert.equal(foundationStatus(key, { values }).status, "not_approved", `${key}: values without approval stay inactive`);
    if (Object.keys(spec.parameters).length) assert.equal(foundationStatus(key, { documented }).status, "not_approved", `${key}: approval without values stays inactive`);
    assert.equal(foundationStatus(key, { documented, values }).status, "approved_not_enabled", `${key}: approved but not enabled`);
    const enabled = new Map([[key, "2.1.0-test"]]);
    assert.deepEqual(foundationStatus(key, { documented, values, enabled }), { key, status: "enabled", version: "2.1.0-test" });
    assert.deepEqual(foundationParameters(key, { documented, values, enabled }), values[key]);
    for (const other of Object.keys(RUNNING_FOUNDATIONS)) {
      if (other === key) continue;
      assert.notEqual(foundationStatus(other, { documented, values, enabled }).status, "enabled", `${key} must not enable ${other}`);
    }
  }
});

test("the approval list in the 8b.2a document covers every building block with its approvals and acceptance tests", async () => {
  const { RUNNING_FOUNDATIONS } = await import("../shared/domain/peki/scientific/runningFoundations.ts");
  const doc = readFileSync(new URL("../docs/scientific-training/CP_SCIENTIFIC_9_5D8B2A_VALIDATION.md", import.meta.url), "utf8");
  for (const spec of Object.values(RUNNING_FOUNDATIONS)) {
    const row = doc.split("\n").find((line) => line.includes("`" + spec.key + "`"));
    assert.ok(row, `${spec.key} listed`);
    for (const a of spec.approvals) assert.ok(row.includes(a), `${spec.key}: ${a}`);
    for (const at of spec.acceptanceTests) assert.ok(row.includes(at), `${spec.key}: ${at}`);
  }
});
