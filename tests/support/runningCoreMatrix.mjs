// Phase 9.5d.8b.2a: deterministic comparison matrix for the scientific running core.
// Running Only (cp-ro-1): the golden base moved to 9e7d2df (main before the Running Only implementation), case ids are
// stable for refused and accepted legacy inputs, and `{ stripSport: true }` builds the same cases without the historical
// sport fields and adaptation events – the counter-check for Running Only deviations (tests/tools/running-only-compare.mjs).
//
// 4 goals × 7 additional-load variants × 3 training bases × 3 readiness states = 252 cases.
// Each case produces: one plan candidate (generateScientificPlan), one adaptation (adaptScientificPlan, four rotating
// scenarios so the adaptation path is actually exercised) and either one upgrade preview (previewScientificUpgrade) of a
// legacy 1.x plan for the SAME goal distance, base and additional loads, or – when the legacy engine refuses that input –
// one recorded refusal. The legacy plan is built from the case's own goal, event date, run days, football, match and
// other-sport days, self-reported details and a weekly volume / longest run derived from the base's last week.
//
// All inputs are synthetic and embedded here (independent of other fixture files), the calendar is fixed
// (NOW = 2026-06-10T08:00Z, Europe/Zurich local day 2026-06-10) and every id/timestamp is passed explicitly.
// The output is the complete engine result serialised with JSON.stringify – nothing is normalised or dropped.
// `root` lets the same matrix run against another checkout (e.g. a worktree of the comparison base).
import { createHash } from "node:crypto";

export const MATRIX_BASE_COMMIT = "9e7d2df46844b1a09a067b622f70ff4a8becead3";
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
// Legacy weekly km and longest run come from the base's most recent week (deterministic, no extra constants).
const lastWeek = (activities) => activities.filter((a) => a.date >= at(addDays(TODAY, -7), "00:00"));
const legacyVolume = (activities) => ({ currentWeeklyKm: Math.round(lastWeek(activities).reduce((s, a) => s + a.distance, 0) * 10) / 10,
  recentLongestKm: Math.max(0, ...lastWeek(activities).map((a) => a.distance)) });
export const BASES = [
  { id: "regular-4w", activities: runs("b0", { perWeek: 3, minutes: 40, longMinutes: 75, weeks: 4 }), profile: () => ({ experience: "experienced", recentConsistencyWeeks: 12 }) },
  { id: "light-4w", activities: runs("b1", { perWeek: 2, minutes: 25, longMinutes: 0, weeks: 4 }), profile: () => ({ experience: "beginner" }) },
  { id: "strong-6w", activities: runs("b2", { perWeek: 5, minutes: 50, longMinutes: 120, weeks: 6 }),
    profile: (goal) => ({ experience: "experienced", ...(goal === "hm" || goal === "m" ? { recentConsistencyWeeks: 12 } : {}) }) },
];
export const ADAPT_SCENARIOS = ["same_day", "after_week_good", "after_week_negative", "tired_checkin_with_event"];

/** Legacy 1.x input for the case: same goal distance and event date as the scientific profile (EVENT_WEEKS). */
export function legacyInput(goal, variant, base) {
  const self = base.profile(goal);
  return { eventName: "Legacy " + goal, eventDate: addDays(TODAY, 7 * EVENT_WEEKS[goal]), distanceKm: GOALS[goal], ...legacyVolume(base.activities),
    experience: self.experience, ...(self.recentConsistencyWeeks !== undefined ? { recentConsistencyWeeks: self.recentConsistencyWeeks } : {}),
    trainingDays: variant.trainingDays ?? [1, 3, 5, 6], footballDays: variant.footballDays ?? [], footballMatchDays: variant.footballMatchDays ?? [],
    otherSportDays: variant.otherSportDays ?? [], performanceResults: [], today: addDays(TODAY, -8) };
}

function profile(goal, variant, readiness, base) {
  const { id, ...fields } = variant;
  return { eventName: "Synthetic " + goal, eventDate: addDays(TODAY, 7 * EVENT_WEEKS[goal]), distanceKm: GOALS[goal], currentWeeklyKm: 0, recentLongestKm: 0,
    trainingDays: [1, 3, 5, 6], footballDays: [], footballMatchDays: [], otherSportDays: [], performanceResults: [], readiness, ...base.profile(goal), ...fields };
}

/** Deterministic adaptation input for a plan candidate. */
function adaptInput(scenario, plan, activities, readiness, context, caseId, stripSport = false) {
  const requestId = `req-matrix-${caseId}`.replace(/[^A-Za-z0-9_-]/g, "_");
  if (scenario === "same_day") return { state: { schemaVersion: 1, plan, history: [] }, activities, now: NOW, context, requestId, readiness };
  if (scenario === "tired_checkin_with_event") {
    return { state: { schemaVersion: 1, plan, history: [] }, activities, now: NOW, context, requestId,
      readiness: { reportedAt: "2026-06-10T07:30:00.000Z", recovery: "tired", complaints: "mild" },
      ...(stripSport ? {} : { events: [{ date: addDays(TODAY, 3), label: "other_sport", load: "high" }] }) };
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
export async function buildRunningCoreMatrix(root = new URL("../..", import.meta.url).pathname.replace(/\/$/, ""), { stripSport = false } = {}) {
  const { generateScientificPlan } = await import(root + "/shared/domain/peki/scientific/planner.ts");
  const { TEST_ONLY_CONTEXT } = await import(root + "/shared/domain/peki/scientific/config.ts");
  const { adaptScientificPlan } = await import(root + "/shared/domain/peki/scientific/adapt.ts");
  const { previewScientificUpgrade } = await import(root + "/shared/domain/peki/scientific/revision.ts");
  const { generatePekiPlan } = await import(root + "/shared/domain/peki/pekiEngine.ts");
  const cases = [];
  let index = 0;
  for (const goal of Object.keys(GOALS)) for (const fullVariant of VARIANTS) for (const base of BASES) for (const readiness of READINESS) {
    // stripSport keeps the case id and run days but drops football, match and other-sport days (counter-check only).
    const variant = stripSport ? { id: fullVariant.id, ...(fullVariant.trainingDays ? { trainingDays: fullVariant.trainingDays } : {}) } : fullVariant;
    const id = `${goal}|${variant.id}|${base.id}|${readiness.id}`;
    const p = profile(goal, variant, readiness.value, base);
    const planArgs = { profile: p, activities: base.activities, now: NOW, context: TEST_ONLY_CONTEXT, planId: PLAN_ID, createdAt: NOW };
    const plan = generateScientificPlan(planArgs);
    const meta = { goal, variant: variant.id, base: base.id, readiness: readiness.id };
    cases.push({ id: "plan|" + id, kind: "plan", meta, input: planArgs, output: plan });
    const scenario = ADAPT_SCENARIOS[index % ADAPT_SCENARIOS.length];
    if (plan.status === "planCandidate") {
      // Errors are part of the output (never swallowed into a pass).
      const adaptArgs = adaptInput(scenario, plan.plan, base.activities, readiness.value, TEST_ONLY_CONTEXT, `${index}`, stripSport);
      let adapt;
      try { adapt = adaptScientificPlan(adaptArgs); }
      catch (error) { adapt = { thrown: String(error?.message ?? error) }; }
      // The input hash covers the matrix definition (scenario, plan input, case index), not the engine-produced plan.
      cases.push({ id: `adapt|${scenario}|${id}`, kind: "adapt", meta: { ...meta, scenario }, input: { scenario, planArgs, index }, output: adapt });
    } else cases.push({ id: `adapt|${scenario}|${id}`, kind: "adapt", meta: { ...meta, scenario }, input: { scenario, planArgs, index }, output: { skipped: "no plan candidate", planStatus: plan.status } });
    const legacyArgs = legacyInput(goal, variant, base);
    let legacy = null, legacyError = null;
    try { legacy = generatePekiPlan(legacyArgs); } catch (error) { legacyError = String(error?.message ?? error); }
    // One case id and one input per legacy case, whether the legacy engine accepts or refuses the input (Running Only
    // turned refused multisport inputs into accepted ones; the comparison must see the same case on both sides).
    const upgradeRequest = { activities: base.activities, now: NOW, context: TEST_ONLY_CONTEXT, requestId: `req-upgrade-${index}`, readiness: readiness.value };
    const legacyCaseInput = { legacyArgs, upgradeArgs: { ...upgradeRequest, state: undefined } };
    if (legacy) {
      legacy.planId = PLAN_ID; legacy.createdAt = LEGACY_CREATED;
      const upgrade = previewScientificUpgrade({ state: { schemaVersion: 1, plan: legacy, history: [] }, ...upgradeRequest });
      // The legacy plan is part of the compared output, so its distance and content are checked byte for byte too.
      cases.push({ id: "upgrade|" + id, kind: "upgrade", meta, input: legacyCaseInput, output: { legacy, upgrade } });
    } else cases.push({ id: "upgrade|" + id, kind: "upgradeRefused", meta, input: legacyCaseInput, output: { legacyError } });
    index += 1;
  }
  return cases;
}

export const sha256 = (text) => createHash("sha256").update(text).digest("hex");

/**
 * Training load of a scientific plan (diagnosis and load comparison base vs. head): total and peak-week volume, longest
 * long run, quality work, highest planned RPE, load classes, pace basis and safety state. Read-only, from the output.
 */
export function loadProfile(plan) {
  if (!plan?.weeks) return null;
  const ws = plan.weeks.flatMap((w) => w.workouts).filter((w) => w.kind !== "race");
  const sec = (w) => w.scientific?.durationSeconds ?? (w.durationMinutes ?? 0) * 60;
  const loads = {};
  for (const w of ws) { const k = w.scientific?.load ?? "none"; loads[k] = (loads[k] ?? 0) + 1; }
  const sci = plan.scientific;
  return {
    totalSeconds: ws.reduce((s, w) => s + sec(w), 0),
    peakWeekSeconds: Math.max(0, ...plan.weeks.map((week) => week.workouts.filter((w) => w.kind !== "race").reduce((s, w) => s + sec(w), 0))),
    longestLongRunSeconds: Math.max(0, ...ws.filter((w) => w.kind === "long").map(sec)),
    qualitySessions: ws.filter((w) => (w.scientific?.qualityWorkSeconds ?? 0) > 0).length,
    qualityWorkSeconds: ws.reduce((s, w) => s + (w.scientific?.qualityWorkSeconds ?? 0), 0),
    maxRpe: Math.max(0, ...ws.map((w) => w.scientific?.rpe?.max ?? 0)),
    loadClasses: Object.fromEntries(Object.entries(loads).sort(([a], [b]) => a.localeCompare(b))),
    paceBasis: sci ? { raceReference: Boolean(sci.pace?.raceReference), racePaceBand: sci.pace?.racePaceBand ?? null, racePaceSecondsPerKm: plan.racePaceSecondsPerKm ?? null } : null,
    safety: sci?.safety ?? null,
  };
}

/** Short, human-readable facts per case so a hash mismatch can be traced without the full output. */
export function caseSummary(c) {
  const o = c.output ?? {};
  if (c.kind === "plan") {
    const ws = o.plan?.weeks?.flatMap((w) => w.workouts) ?? [];
    return { status: o.status, level: o.plan?.scientific?.basis?.level ?? null, distanceKm: o.plan?.profile?.distanceKm ?? null, workouts: ws.length,
      kinds: [...new Set(ws.map((w) => w.kind))].sort().join(","), seconds: ws.reduce((s, w) => s + (w.scientific?.durationSeconds ?? 0), 0),
      reasons: (o.plan?.scientific?.reasonCodes ?? o.reasons ?? []).length, load: loadProfile(o.plan) };
  }
  if (c.kind === "adapt") return { status: o.status ?? (o.thrown ? "thrown" : o.skipped ? "skipped" : "?"), proposals: (o.proposals ?? []).map((p) => p.action).join(","), preview: Boolean(o.preview),
    level: o.preview?.next?.plan?.scientific?.basis?.level ?? null, load: loadProfile(o.preview?.next?.plan) };
  if (c.kind === "upgrade") {
    const u = o.upgrade ?? {};
    return { ok: u.ok, reason: u.reason ?? null, legacyDistanceKm: o.legacy?.profile?.distanceKm ?? null, legacyEventDate: o.legacy?.profile?.eventDate ?? null,
      previewDistanceKm: u.next?.plan?.profile?.distanceKm ?? null, level: u.next?.plan?.scientific?.basis?.level ?? null,
      workouts: u.next?.plan?.weeks?.flatMap((w) => w.workouts).length ?? null, load: loadProfile(u.next?.plan) };
  }
  return { legacyError: o.legacyError, attemptedDistanceKm: c.input?.legacyArgs?.distanceKm ?? null };
}

/** Golden record: SHA-256 of the full serialised output plus the summary, per case id. */
export function matrixRecord(cases) {
  const counts = {};
  for (const c of cases) counts[c.kind] = (counts[c.kind] ?? 0) + 1;
  return { base: MATRIX_BASE_COMMIT, now: NOW, counts,
    cases: Object.fromEntries(cases.map((c) => [c.id, { sha256: sha256(JSON.stringify(c.output)), inputSha256: sha256(JSON.stringify(c.input)), meta: c.meta, summary: caseSummary(c) }])) };
}

/** First differing JSON path between two values (for diagnosis only; the comparison itself uses the full output). */
export function firstDifference(a, b, path = "$") {
  if (Object.is(a, b)) return null;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object" || Array.isArray(a) !== Array.isArray(b)) return { path, a, b };
  const keys = Array.isArray(a) ? [...Array(Math.max(a.length, b.length)).keys()] : [...new Set([...Object.keys(a), ...Object.keys(b)])];
  for (const k of keys) { const d = firstDifference(a[k], b[k], `${path}.${k}`); if (d) return d; }
  return null;
}
