// Phase 9.5d.5: prints SQL that loads synthetic scientific (2.x) state documents into the temp table sci_fx for
// tests/fixtures/peki-scientific-server-assertions.sql (run in the SAME psql session: psql -f out.sql -f assertions.sql).
// Documents are built with the shared server core modules at the real current time, so the Europe/Zurich day matches
// the database clock. Each mutation carries the TypeScript verdict (validateScientificDocument) for the SQL/TS parity
// check. Synthetic data only; no production data.
import { generateScientificPlan } from "../../shared/domain/peki/scientific/planner.ts";
import { SERVER_PILOT_CONTEXT } from "../../shared/domain/peki/scientific/server.ts";
import { validateScientificDocument } from "../../shared/domain/peki/scientific/planDocument.ts";
import { generatePekiPlan } from "../../shared/domain/peki/pekiEngine.ts";
import { pekiAddDays, pekiLocalDay } from "../../shared/domain/peki/pekiRunEligibility.ts";

const now = new Date().toISOString();
const today = pekiLocalDay(now);
const day = (offset) => pekiAddDays(today, offset);
const activities = [];
for (let week = 0; week < 4; week += 1) for (let i = 0; i < 4; i += 1) {
  const offset = -(1 + week * 7 + i * 2);
  activities.push({ id: `fx-run-${week}-${i}`, type: "running", date: day(offset) + "T06:00:00.000Z", duration: i === 3 ? 100 : 50, distance: i === 3 ? 16 : 8.3,
    source: "screenshot", validationStatus: "user_confirmed" });
}
const profile = (extra = {}) => ({ eventName: "Synthetic HM", eventDate: day(16 * 7), distanceKm: 21.0975, currentWeeklyKm: 0, recentLongestKm: 0,
  experience: "experienced", trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], ...extra });
const plan = (planId, extra) => {
  const r = generateScientificPlan({ profile: profile(extra), activities, now, context: SERVER_PILOT_CONTEXT, planId });
  if (r.status !== "planCandidate") throw new Error("fixture plan not generated: " + r.status);
  return r.plan;
};
const A = { schemaVersion: 1, plan: plan("a0000000-0000-4000-8000-000000000001"), history: [] };
const B = { schemaVersion: 1, plan: plan("b0000000-0000-4000-8000-000000000002", { eventName: "Synthetic HM 2" }), history: [A.plan] };
const legacyPlan = generatePekiPlan({ eventName: "Legacy", eventDate: day(100), distanceKm: 10, currentWeeklyKm: 20, recentLongestKm: 8, experience: "experienced",
  trainingDays: [1, 3, 5], footballDays: [], otherSportDays: [], performanceResults: [], today });
legacyPlan.planId = "c0000000-0000-4000-8000-000000000003";
const L = { schemaVersion: 1, plan: legacyPlan, history: [A.plan] };

const ws = (s) => s.plan.weeks.flatMap((w) => w.workouts);
const open = (s, pred = () => true) => ws(s).find((w) => w.date > today && w.kind !== "race" && w.status === "planned" && pred(w));
const mutations = {
  // Allowed changes on the completion/feedback path (status, link via RPC, feedback).
  status_missed: (s) => { open(s).status = "missed"; },
  feedback_missed: (s) => { const w = open(s); w.status = "missed"; w.feedback = { rpe: 6, recovery: "tired", pain: "mild", savedAt: now }; },
  // Codex review P1 cases and further structural attacks.
  km_500: (s) => { open(s).distanceKm = 500; },
  km_over_cap: (s) => { open(s).distanceKm = 30; },
  minutes_500: (s) => { open(s).durationMinutes = 500; },
  seconds_forged: (s) => { open(s).scientific.durationSeconds = 30000; },
  quality_20000: (s) => { open(s, (w) => w.scientific.qualityWorkSeconds > 0).scientific.qualityWorkSeconds = 20000; },
  date_missing: (s) => { delete open(s).date; },
  date_null: (s) => { open(s).date = null; },
  date_impossible: (s) => { open(s).date = "2026-02-30"; },
  date_format: (s) => { open(s).date = "12.06.2026"; },
  date_timestamp: (s) => { open(s).date = day(2) + "T08:00:00Z"; },
  outside_week: (s) => { open(s).date = day(40); },
  after_event: (s) => { const w = open(s); s.plan.weeks.at(-1).workouts.push({ ...structuredClone(w), id: "late-1", date: pekiAddDays(s.plan.profile.eventDate, 1) }); },
  duplicate_id: (s) => { const x = ws(s).filter((w) => w.date > today); x[1].id = x[0].id; },
  bad_id: (s) => { open(s).id = "x'; drop table"; },
  negative_km: (s) => { open(s).distanceKm = -1; },
  string_km: (s) => { open(s).distanceKm = "8"; },
  bad_kind: (s) => { open(s).kind = "tempo"; },
  bad_status: (s) => { open(s).status = "skipped"; },
  link_planned: (s) => { open(s).linkedActivityId = "e1e1e1e1-0000-4000-8000-000000000009"; },
  feedback_planned: (s) => { open(s).feedback = { rpe: 5, recovery: "normal", pain: "none", savedAt: now }; },
  bad_feedback: (s) => { const w = open(s); w.status = "completed"; w.feedback = { rpe: 50, recovery: "normal", pain: "none", savedAt: now }; },
  second_race: (s) => { const r = ws(s).find((w) => w.kind === "race"); s.plan.weeks.at(-1).workouts.push({ ...structuredClone(r), id: "race-2" }); },
  legacy_open: (s) => { delete open(s).scientific; },
  bad_engine: (s) => { s.plan.engineVersion = "2.0"; },
  no_science: (s) => { delete s.plan.scientific; },
  bad_plan_id: (s) => { s.plan.planId = "not-a-uuid"; },
  bad_event: (s) => { s.plan.profile.eventDate = "2026-02-30"; },
  bad_days: (s) => { s.plan.profile.trainingDays = [1, 9]; },
  test_only_policy: (s) => { s.plan.scientific.policy = "test_only"; },
  // Template-canonical dose (TypeScript-only check, see the proposal header): SQL accepts the shape.
  segments_rpe_forged: (s) => { const w = open(s); w.scientific.segments = w.scientific.segments.map((g) => ({ ...g, rpe: [9, 10] })); },
};
// Save-path audit entries (missed, missed undone, self-reported completion). These documents are structurally valid;
// the append-only rule compares old and new state in the guard trigger (see the assertions).
const AUDIT_ID = "d0d0d0d0-0000-4000-8000-00000000000";
const audit = (n, reason, extra = {}) => ({ id: AUDIT_ID + n, createdAt: now, reason, change: "Synthetic audit entry.", ...extra });
const auditMutations = {
  audit_missed: (s) => { open(s).status = "missed"; s.plan.adjustments.push(audit(1, "missed")); },
  audit_missed_undone: (s) => { s.plan.adjustments.push(audit(1, "missed"), audit(2, "missed_undone")); },
  audit_rewrite: (s) => { open(s).status = "missed"; s.plan.adjustments.push(audit(1, "missed", { change: "Rewritten." })); },
  audit_reserved_id: (s) => { const w = open(s); w.status = "missed"; s.plan.adjustments.push({ ...audit(1, "missed"), id: `peki-adapt:x:y:${w.id}:1` }); },
  audit_two_entries: (s) => { open(s).status = "missed"; s.plan.adjustments.push(audit(1, "missed"), audit(2, "missed")); },
  audit_without_status: (s) => { s.plan.adjustments.push(audit(1, "missed")); },
  audit_extra_key: (s) => { open(s).status = "missed"; s.plan.adjustments.push(audit(1, "missed", { workoutId: "x" })); },
  audit_bad_reason: (s) => { open(s).status = "missed"; s.plan.adjustments.push(audit(1, "revision")); },
  audit_bad_time: (s) => { open(s).status = "missed"; s.plan.adjustments.push(audit(1, "missed", { createdAt: "yesterday" })); },
};
const tsOnly = new Set(["segments_rpe_forged"]);
const sqlOnly = new Set(["test_only_policy"]);

const rows = [["plan_a", A, null, false], ["plan_b", B, null, false], ["legacy_replace", L, null, false]];
for (const [name, mutate] of Object.entries(mutations)) {
  const doc = structuredClone(A);
  mutate(doc);
  const tsError = validateScientificDocument(doc, today);
  const sqlRejects = sqlOnly.has(name) ? true : tsOnly.has(name) ? false : tsError !== null;
  rows.push([name, doc, tsError, sqlRejects]);
}
for (const [name, mutate] of Object.entries(auditMutations)) {
  const doc = structuredClone(A);
  mutate(doc);
  const tsError = validateScientificDocument(doc, today);
  if (tsError) throw new Error(`audit fixture ${name} must be structurally valid: ${tsError}`);
  rows.push([name, doc, null, false]);
}
const lit = (value) => value === null ? "NULL" : "'" + String(value).replaceAll("'", "''") + "'";
console.log("-- generated by tests/fixtures/peki-scientific-sql-fixtures.mjs at " + now + " (Europe/Zurich day " + today + ")");
console.log("CREATE TEMP TABLE sci_fx(name text PRIMARY KEY, doc jsonb NOT NULL, ts_error text, sql_rejects boolean NOT NULL);");
console.log("GRANT ALL ON sci_fx TO authenticated, service_role;");
for (const [name, doc, tsError, sqlRejects] of rows) {
  console.log(`INSERT INTO sci_fx VALUES (${lit(name)}, ${lit(JSON.stringify(doc))}::jsonb, ${lit(tsError)}, ${sqlRejects});`);
}
console.log(`CREATE TEMP TABLE sci_today AS SELECT ${lit(today)}::date AS day;`);
