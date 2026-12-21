// Phase 9.5d.8b.2a: deterministic comparison matrix for the scientific running core.
//
// 4 goals × 7 additional-load variants × 3 training bases × 3 readiness states = 252 cases.
// Each case produces: one plan candidate (generateScientificPlan), one adaptation (adaptScientificPlan, four rotating
// scenarios so the adaptation path is actually exercised) and, when the legacy 1.x engine accepts the variant, one
// upgrade preview (previewScientificUpgrade) – 216 cases, because the legacy engine refuses variants that leave fewer
// than two run days clear of football.
//
// All inputs are synthetic and embedded here (independent of other fixture files), the calendar is fixed
// (NOW = 2026-06-10T08:00Z, Europe/Zurich local day 2026-06-10) and every id/timestamp is passed explicitly.
// The output is the complete engine result serialised with JSON.stringify – nothing is normalised or dropped.
// `root` lets the same matrix run against another checkout (e.g. a worktree of the comparison base).
import { createHash } from "node:crypto";

export const MATRIX_BASE_COMMIT = "435549157ad870156b0f7c3f198b4849ffbbbdc7";
export const NOW = "2026-06-10T08:00:00.000Z";
const PLAN_ID = "11111111-2222-4333-8444-555555555555";
const LEGACY_CREATED = "2026-06-02T08:00:00.000Z";

const addDays = (day, n) => { const d = new Date(day + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const TODAY = "2026-06-10";
const at = (day, hhmm = "05:00") => `${day}T${hhmm}:00.000Z`;

export const GOALS = { "5k": 5, "10k": 10, hm: 21.0975, m: 42.195 };
const EVENT_WEEKS = { "5k": 10, "10k": 12, hm: 16, m: 20 };
export const VARIANTS = [
  { id: "none" },
  { id: "fb-tue-thu", footballDays: [2, 4] },
  { id: "fb-tue-thu-match-sun", footballDays: [2, 4], footballMatchDays: [0] },
  { id: "other-wed", otherSportDays: [3] },
  { id: "match-sat-runs-mon-tue-thu-fri", footballMatchDays: [6], trainingDays: [1, 2, 4, 5] },
  { id: "fb-on-all-run-days", footballDays: [1, 3, 5, 6] },
  { id: "runs-mon-wed-sat-fb-tue", trainingDays: [1, 3, 6], footballDays: [2] },
];
export const READINESS = [
  { id: "fresh", value: { reportedAt: "2026-06-10T07:30:00.000Z", recovery: "fresh", complaints: "none" } },
  { id: "none", value: undefined },
  { id: "tired", value: { reportedAt: "2026-06-10T07:30:00.000Z", recovery: "tired", complaints: "none" } },
];

function runs(prefix, { perWeek, minutes, longMinutes, weeks }) {
  const rows = [];
  let n = 0;
  const run = (offset, min, km) => rows.push({ id: `${prefix}-${++n}-${offset}`, type: "running", date: at(addDays(TODAY, offset)), duration: min, distance: km,
    source: "screenshot", validationStatus: "user_confirmed" });
  for (let week = 0; week < weeks; week += 1) {
    const base = -(1 + week * 7);
    for (let i = 0; i < perWeek; i += 1) run(base - i * 2, minutes, Math.round(minutes / 6 * 10) / 10);
    if (longMinutes) run(base - 6, longMinutes, Math.round(longMinutes / 6.2 * 10) / 10);
  }
  return rows;
}
// Each base comes with valid self-reported details, so every base level (I, E, X) is reachable:
// light = beginner; regular = experienced with 12 reported consistent weeks (long run below the X limit);
// strong = experienced, 12 reported weeks for HM/M only, no report for 5/10 km (exercises the RC-08 path).
export const BASES = [
  { id: "regular-4w", activities: runs("b0", { perWeek: 3, minutes: 40, longMinutes: 75, weeks: 4 }), profile: () => ({ experience: "experienced", recentConsistencyWeeks: 12 }) },
  { id: "light-4w", activities: runs("b1", { perWeek: 2, minutes: 25, longMinutes: 0, weeks: 4 }), profile: () => ({ experience: "beginner" }) },
  { id: "strong-6w", activities: runs("b2", { perWeek: 5, minutes: 50, longMinutes: 120, weeks: 6 }),
    profile: (goal) => ({ experience: "experienced", ...(goal === "hm" || goal === "m" ? { recentConsistencyWeeks: 12 } : {}) }) },
];
export const ADAPT_SCENARIOS = ["same_day", "after_week_good", "after_week_negative", "tired_checkin_with_event"];

function profile(goal, variant, readiness, base) {
  const { id, ...fields } = variant;
  return { eventName: "Synthetic " + goal, eventDate: addDays(TODAY, 7 * EVENT_WEEKS[goal]), distanceKm: GOALS[goal], currentWeeklyKm: 0, recentLongestKm: 0,
    trainingDays: [1, 3, 5, 6], footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [], readiness, ...base.profile(goal), ...fields };
}

/** Deterministic adaptation input for a plan candidate. */
function adaptInput(scenario, plan, activities, readiness, context, caseId) {
  const requestId = `req-matrix-${caseId}`.replace(/[^A-Za-z0-9_-]/g, "_");
  if (scenario === "same_day") return { state: { schemaVersion: 1, plan, history: [] }, activities, now: NOW, context, requestId, readiness };
  if (scenario === "tired_checkin_with_event") {
    return { state: { schemaVersion: 1, plan, history: [] }, activities, now: NOW, context, requestId,
      readiness: { reportedAt: "2026-06-10T07:30:00.000Z", recovery: "tired", complaints: "mild" },
      events: [{ date: addDays(TODAY, 3), label: "other_sport", load: "high" }] };
  }
  // after_week_*: eight days later, the workouts of the first seven days are completed with feedback and a matching run.
  const good = scenario === "after_week_good";
  const copy = structuredClone(plan);
  const done = [];
  for (const w of copy.weeks.flatMap((week) => week.workouts)) {
    if (w.kind === "race" || w.date > addDays(TODAY, 7)) continue;
    w.status = "completed";
    w.feedback = good ? { rpe: w.kind === "easy" ? 3 : 6, recovery: "normal", pain: "none", savedAt: at(w.date, "18:00") }
      : { rpe: 8, recovery: "tired", pain: "mild", savedAt: at(w.date, "18:00") };
    const minutes = Math.round((w.scientific?.durationSeconds ?? (w.durationMinutes ?? 40) * 60) / 60);
    done.push({ id: `matrix-${caseId}-${w.id}`, type: "running", date: at(w.date), duration: minutes, distance: Math.round(minutes / 6 * 10) / 10,
      source: "screenshot", validationStatus: "user_confirmed" });
  }
  return { state: { schemaVersion: 1, plan: copy, history: [] }, activities: [...activities, ...done], now: "2026-06-18T08:00:00.000Z", context, requestId,
    readiness: readiness ? { ...readiness, reportedAt: "2026-06-18T07:30:00.000Z" } : undefined };
}

/** Runs the matrix against the checkout at `root` (absolute path, default: this repository). */
export async function buildRunningCoreMatrix(root = new URL("../..", import.meta.url).pathname.replace(/\/$/, "")) {
  const { generateScientificPlan } = await import(root + "/shared/domain/peki/scientific/planner.ts");
  const { TEST_ONLY_CONTEXT } = await import(root + "/shared/domain/peki/scientific/config.ts");
  const { adaptScientificPlan } = await import(root + "/shared/domain/peki/scientific/adapt.ts");
  const { previewScientificUpgrade } = await import(root + "/shared/domain/peki/scientific/revision.ts");
  const { generatePekiPlan } = await import(root + "/shared/domain/peki/pekiEngine.ts");
  const cases = [];
  let index = 0;
  for (const goal of Object.keys(GOALS)) for (const variant of VARIANTS) for (const base of BASES) for (const readiness of READINESS) {
    const id = `${goal}|${variant.id}|${base.id}|${readiness.id}`;
    const p = profile(goal, variant, readiness.value, base);
    const plan = generateScientificPlan({ profile: p, activities: base.activities, now: NOW, context: TEST_ONLY_CONTEXT, planId: PLAN_ID, createdAt: NOW });
    cases.push({ id: "plan|" + id, kind: "plan", output: plan });
    const scenario = ADAPT_SCENARIOS[index % ADAPT_SCENARIOS.length];
    if (plan.status === "planCandidate") {
      // Errors are part of the output (never swallowed into a pass).
      let adapt;
      try { adapt = adaptScientificPlan(adaptInput(scenario, plan.plan, base.activities, readiness.value, TEST_ONLY_CONTEXT, `${index}`)); }
      catch (error) { adapt = { thrown: String(error?.message ?? error) }; }
      cases.push({ id: `adapt|${scenario}|${id}`, kind: "adapt", output: adapt });
    } else cases.push({ id: `adapt|${scenario}|${id}`, kind: "adapt", output: { skipped: "no plan candidate", planStatus: plan.status } });
    let legacy = null, legacyError = null;
    try {
      legacy = generatePekiPlan({ eventName: "Legacy HM", eventDate: addDays(TODAY, 112), distanceKm: 21.0975, currentWeeklyKm: 30, recentLongestKm: 14, experience: "experienced",
        trainingDays: [1, 3, 5, 6], footballDays: variant.footballDays ?? [], otherSportDays: variant.otherSportDays ?? [], performanceResults: [], today: addDays(TODAY, -8) });
    } catch (error) { legacyError = String(error?.message ?? error); }
    if (legacy) {
      legacy.planId = PLAN_ID; legacy.createdAt = LEGACY_CREATED;
      const upgrade = previewScientificUpgrade({ state: { schemaVersion: 1, plan: legacy, history: [] }, activities: base.activities, now: NOW, context: TEST_ONLY_CONTEXT,
        requestId: `req-upgrade-${index}`, readiness: readiness.value });
      cases.push({ id: "upgrade|" + id, kind: "upgrade", output: upgrade });
    } else cases.push({ id: "upgrade-refused|" + id, kind: "upgradeRefused", output: { legacyError } });
    index += 1;
  }
  return cases;
}

export const sha256 = (text) => createHash("sha256").update(text).digest("hex");

/** Short, human-readable facts per case so a hash mismatch can be traced without the full output. */
export function caseSummary(c) {
  const o = c.output ?? {};
  if (c.kind === "plan") {
    const ws = o.plan?.weeks?.flatMap((w) => w.workouts) ?? [];
    return { status: o.status, level: o.plan?.scientific?.basis?.level ?? null, workouts: ws.length, kinds: [...new Set(ws.map((w) => w.kind))].sort().join(","),
      seconds: ws.reduce((s, w) => s + (w.scientific?.durationSeconds ?? 0), 0), reasons: (o.plan?.scientific?.reasonCodes ?? o.reasons ?? []).length };
  }
  if (c.kind === "adapt") return { status: o.status ?? (o.thrown ? "thrown" : o.skipped ? "skipped" : "?"), proposals: (o.proposals ?? []).map((p) => p.action).join(","), preview: Boolean(o.preview),
    level: o.preview?.next?.plan?.scientific?.basis?.level ?? null };
  if (c.kind === "upgrade") return { ok: o.ok, reason: o.reason ?? null, level: o.next?.plan?.scientific?.basis?.level ?? null, workouts: o.next?.plan?.weeks?.flatMap((w) => w.workouts).length ?? null };
  return { legacyError: o.legacyError };
}

/** Golden record: SHA-256 of the full serialised output plus the summary, per case id. */
export function matrixRecord(cases) {
  const counts = {};
  for (const c of cases) counts[c.kind] = (counts[c.kind] ?? 0) + 1;
  return { base: MATRIX_BASE_COMMIT, now: NOW, counts,
    cases: Object.fromEntries(cases.map((c) => [c.id, { sha256: sha256(JSON.stringify(c.output)), summary: caseSummary(c) }])) };
}

/** First differing JSON path between two values (for diagnosis only; the comparison itself uses the full output). */
export function firstDifference(a, b, path = "$") {
  if (Object.is(a, b)) return null;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object" || Array.isArray(a) !== Array.isArray(b)) return { path, a, b };
  const keys = Array.isArray(a) ? [...Array(Math.max(a.length, b.length)).keys()] : [...new Set([...Object.keys(a), ...Object.keys(b)])];
  for (const k of keys) { const d = firstDifference(a[k], b[k], `${path}.${k}`); if (d) return d; }
  return null;
}
