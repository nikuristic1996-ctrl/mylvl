// Running Only (cp-ro-1): classification of every difference between this repository and the unmodified base
// 9e7d2df46844b1a09a067b622f70ff4a8becead3 (main before the Running Only implementation).
//
// For every case of the running-core matrix (tests/support/runningCoreMatrix.mjs) three outputs are produced:
//   head  – this repository,
//   base  – the unmodified base checkout,
//   strip – the unmodified base checkout with the case's historical sport fields and adaptation events removed.
// A difference is explained only by one of the following, checked in this order:
//   version  – identical after masking ONLY the version metadata listed in MASKS (legacy engine version 1.1.0 → 1.3.0,
//              the `scope: "cp-ro-1"` audit marker in change entries, and the removed hard-sport count in the legacy
//              load explanation, which reads "0 hard-sport day(s)" for every profile without other sports);
//   S-1 / S-2 / input-cleanup – head equals `strip` after the same masks: the case changed exactly as if the sport fields
//              had never been entered. S-1 = scientific calendar (plan, adaptation, upgrade preview), S-2 = legacy
//              plan (progression deduction and run-day exclusion next to sport days), input-cleanup = the legacy engine
//              refused the base input ("Keep at least two training days clear of football …") and now accepts it.
// Anything else is "unexplained" and fails. Masks are applied to both sides; nothing else is normalised.
// S-3 (legacy 48-hour football signal) is covered by `legacyAdaptationS3` below, because the matrix has no legacy
// adaptation cases.
import { buildRunningCoreMatrix, caseSummary, firstDifference, loadProfile, sha256 } from "./runningCoreMatrix.mjs";

export const BASE_COMMIT = "9e7d2df46844b1a09a067b622f70ff4a8becead3";
const SPORT_KEYS = new Set(["footballDays", "footballMatchDays", "otherSportDays", "otherSportLabel"]);
export const MASKS = [
  "legacy engineVersion 1.1.0 | 1.3.0 → LEGACY (also inside change strings)",
  "audit marker \"scope\":\"cp-ro-1\" in change strings removed",
  "legacy load explanation: \", N hard-sport day(s)\" removed",
  "historical profile fields footballDays/footballMatchDays/otherSportDays/otherSportLabel removed (only for the strip comparison)",
  "derived digests (keys ending in \"Digest\") replaced: they hash state and plan content that is itself compared",
];

function maskString(text) {
  return text.replace(/"scope":"cp-ro-1",/g, "").replace(/, \d+ hard-sport day\(s\)/g, "").replace(/\b1\.(1|3)\.0\b/g, "LEGACY");
}
/** Masks only the documented metadata; `dropSport` also removes the historical profile fields. */
export function mask(value, dropSport = false) {
  if (typeof value === "string") return maskString(value);
  if (Array.isArray(value)) return value.map((v) => mask(v, dropSport));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (dropSport && SPORT_KEYS.has(k)) continue;
      out[k] = k === "engineVersion" && (v === "1.1.0" || v === "1.3.0") ? "LEGACY" : /Digest$/.test(k) && typeof v === "string" ? "DIGEST" : mask(v, dropSport);
    }
    return out;
  }
  return value;
}
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** SHA-256 of the masked output without historical sport fields (recorded so CI can re-check without the base). */
export const maskedSha = (c) => sha256(JSON.stringify(mask(c.output, true)));

function classify(head, base, strip) {
  if (equal(head.output, base.output)) return { reason: "unchanged" };
  if (equal(mask(head.output), mask(base.output))) return { reason: "version" };
  if (equal(mask(head.output, true), mask(strip.output, true))) {
    if (head.kind === "plan" || head.kind === "adapt") return { reason: "S-1" };
    if (base.kind === "upgradeRefused" && head.kind === "upgrade") return { reason: "input-cleanup" };
    if (head.kind === "upgrade") {
      const legacyChanged = !equal(mask(head.output.legacy, true), mask(base.output.legacy, true));
      const previewChanged = !equal(mask(head.output.upgrade, true), mask(base.output.upgrade, true));
      return { reason: legacyChanged ? "S-2" : "S-1", alsoS1: legacyChanged && previewChanged };
    }
  }
  return { reason: "unexplained", firstDifference: firstDifference(mask(head.output, true), mask(strip.output, true))?.path ?? null };
}

const delta = (a, b) => {
  if (!a || !b) return null;
  const out = {};
  for (const k of ["totalSeconds", "peakWeekSeconds", "longestLongRunSeconds", "qualitySessions", "qualityWorkSeconds", "maxRpe"]) out[k] = b[k] - a[k];
  const hard = (l) => (l.loadClasses.high ?? 0) + (l.loadClasses.demanding ?? 0);
  out.demandingSessions = hard(b) - hard(a);
  out.paceBasisEqual = equal(a.paceBasis, b.paceBasis);
  out.safetyEqual = a.safety === b.safety;
  return out;
};
const legacyFacts = (plan) => plan ? {
  weeks: plan.weeks.length,
  totalKm: Math.round(plan.weeks.reduce((s, w) => s + w.plannedKm, 0) * 10) / 10,
  peakKm: Math.max(...plan.weeks.map((w) => w.plannedKm)),
  longestKm: Math.max(0, ...plan.weeks.flatMap((w) => w.workouts).filter((w) => w.kind === "long").map((w) => w.distanceKm)),
  quality: plan.weeks.flatMap((w) => w.workouts).filter((w) => w.kind === "quality").length,
  runDays: [...new Set(plan.weeks.flatMap((w) => w.workouts).filter((w) => w.kind !== "race").map((w) => new Date(w.date + "T00:00:00Z").getUTCDay()))].sort(),
  calculatedPeakKm: plan.loadAssessment?.calculatedPeakKm ?? null,
} : null;
/** Load comparison base → head for one case (scientific plan/preview load, legacy plan volume). */
function comparison(head, base) {
  const plan = (c) => c.kind === "plan" ? c.output.plan : c.kind === "adapt" ? c.output.preview?.next?.plan : c.kind === "upgrade" ? c.output.upgrade?.next?.plan : null;
  const proposals = (c) => c.kind === "adapt" ? (c.output.proposals ?? []).map((p) => p.action).join(",") : undefined;
  return {
    scientificLoad: delta(loadProfile(plan(base)), loadProfile(plan(head))),
    legacy: head.kind === "upgrade" || base.kind === "upgrade" ? { base: legacyFacts(base.output.legacy), head: legacyFacts(head.output.legacy) } : undefined,
    proposals: head.kind === "adapt" ? { base: proposals(base), head: proposals(head) } : undefined,
  };
}

/** Runs the full classification. `baseRoot` must be an unmodified checkout of BASE_COMMIT. */
export async function compareRunningOnly(baseRoot) {
  const [head, base, strip] = [await buildRunningCoreMatrix(), await buildRunningCoreMatrix(baseRoot), await buildRunningCoreMatrix(baseRoot, { stripSport: true })];
  const B = new Map(base.map((c) => [c.id, c])), S = new Map(strip.map((c) => [c.id, c]));
  const cases = {};
  const counts = {};
  for (const h of head) {
    const b = B.get(h.id), s = S.get(h.id);
    if (!b || !s) throw new Error(`case ${h.id} missing in the base matrix`);
    const c = classify(h, b, s);
    counts[c.reason] = (counts[c.reason] ?? 0) + 1;
    if (c.reason === "unchanged") continue;
    cases[h.id] = { ...c, kind: h.kind, baseKind: b.kind, baseSha256: sha256(JSON.stringify(b.output)), sha256: sha256(JSON.stringify(h.output)),
      maskedSha256: maskedSha(h), stripMaskedSha256: maskedSha(s),
      base: caseSummary(b), now: caseSummary(h), comparison: comparison(h, b) };
  }
  return { base: BASE_COMMIT, masks: MASKS, counts, cases };
}

/**
 * S-3: legacy adaptation (rule version 6.10.9.2 → 6.11.0). For a synthetic legacy plan with a recorded football, soccer
 * or futsal activity within 48 hours of the next demanding workout, the base produced `account_for_sport`; head must
 * produce exactly the base result WITHOUT the non-running activity (masking only rule version, the input fingerprint
 * that contains the activity, and the idempotency key derived from it).
 */
export async function legacyAdaptationS3(baseRoot, headRoot = new URL("../..", import.meta.url).pathname.replace(/\/$/, "")) {
  const load = async (root) => ({
    ...(await import(root + "/shared/domain/peki/pekiAdaptation.ts")),
    ...(await import(root + "/shared/domain/peki/pekiEngine.ts")),
    ...(await import(root + "/shared/domain/peki/pekiAnalysis.ts")),
    ...(await import(root + "/shared/domain/peki/pekiPace.ts")),
  });
  const [H, Bm] = [await load(headRoot), await load(baseRoot)];
  // Friday 2026-12-11: the football session is recorded the day before the Saturday long run (inside 48 hours).
  const asOf = "2026-12-11T12:00:00Z";
  const runsFor = () => Array.from({ length: 8 }, (_, i) => ({ id: `s3-run-${i}`, type: "running", date: new Date(Date.parse(asOf) - (2 + i * 3) * 86_400_000).toISOString(),
    duration: 50, distance: 9, xp: 0, source: "screenshot", validationStatus: "user_confirmed" }));
  const rows = [];
  for (const [goal, km] of [["5k", 5], ["10k", 10], ["hm", 21.0975], ["m", 42.195]]) for (const type of ["football", "soccer", "futsal"]) {
    const input = { eventName: "S3 " + goal, eventDate: "2027-04-25", distanceKm: km, currentWeeklyKm: 30, recentLongestKm: 14, experience: "experienced",
      trainingDays: [1, 3, 5, 6], footballDays: [], otherSportDays: [], performanceResults: [], recentConsistencyWeeks: 10, today: "2026-11-23" };
    const run = (M, withSport) => {
      const plan = M.generatePekiPlan(input);
      plan.planId = "11111111-2222-4333-8444-555555555555"; plan.createdAt = "2026-11-23T08:00:00.000Z";
      const activities = [...runsFor(), ...(withSport ? [{ id: "s3-sport", type, date: "2026-12-11T09:00:00Z", duration: 90, xp: 0, source: "manual", validationStatus: "user_confirmed" }] : [])];
      const analysis = M.analyzePekiTraining(activities, plan, asOf);
      const paces = M.recommendPekiPaces(plan.profile, activities, plan, asOf);
      return M.previewPekiAdaptations(activities, analysis, paces, plan, asOf);
    };
    const strip = (r) => mask(JSON.parse(JSON.stringify(r).replace(/6\.1[01]\.\d+(\.\d+)?/g, "RULE")), true);
    const noIds = (r) => ({ ...r, proposals: (r.proposals ?? []).map(({ idempotencyKey, inputFingerprint, basePlanFingerprint, basePlanVersion, ...p }) => p) });
    const baseWith = run(Bm, true), baseWithout = run(Bm, false), headWith = run(H, true);
    rows.push({ goal, type,
      baseAction: (baseWith.proposals ?? []).map((p) => p.action).join(",") || baseWith.status,
      headAction: (headWith.proposals ?? []).map((p) => p.action).join(",") || headWith.status,
      baseReason: baseWith.reasonKey, headEqualsBaseWithoutSport: equal(noIds(strip(headWith)), noIds(strip(baseWithout))) });
  }
  return rows;
}
