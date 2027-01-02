/**
 * Coach Peki Scientific Training Framework 1.0 – versioned configuration (S3 §10, S4 §10, S5 §9, S6 §4).
 *
 * Every number here is an H candidate (product heuristic) unless a row says otherwise. None of them is a
 * medically validated limit. The approval flags are FALSE/UNAPPROVED: the scientific policy is not active in
 * production. It runs only in an explicit TEST_ONLY context (tests, local E2E build) until the release gates in
 * docs/PEKI_SCIENTIFIC_IMPLEMENTATION_9_5D2.md are signed off. A missing or unapproved value never means
 * "unlimited" (TR-20).
 */
/**
 * Raised with every change of the planning rules: the database refuses to confirm a preview stored by another version
 * (peki_scientific_commit: `engine_version`). Stored plans of older 2.x versions stay valid and are not rewritten; their
 * next confirmed change carries the current version. 2.0.1: basis correction (repeated long run) of 28.12.2026. 2.0.2:
 * safety and progression defects (docs/scientific-training/CP_SCIENTIFIC_PROGRESSION_STAGE1.md) of 29.12.2026. 2.1.0:
 * shared load model, stage 2 (docs/scientific-training/CP_SCIENTIFIC_LOAD_MODEL_STAGE2.md). 2.1.1: the check after a break
 * also covers the next calendar week (docs/scientific-training/CP_SCIENTIFIC_RETURN_WEEKEND.md) of 02.01.2027.
 */
export const SCIENTIFIC_ENGINE_VERSION = "2.1.1";
export const SCIENTIFIC_CONFIG_VERSION = "s4-draft-1+s5-draft-1+s6-c01-c12";
export const SCIENTIFIC_TEMPLATES_VERSION = "s4-draft-1";
/**
 * Package 2B (SW-P2-09, separately locked): library version with whole-minute W07 long-run variants for level I. Only
 * units generated with the open SW-P2-09 option carry it; every existing plan and every unit of the regular planner keeps
 * SCIENTIFIC_TEMPLATES_VERSION and its semantics.
 */
export const SCIENTIFIC_TEMPLATES_VERSION_P2 = "s4-draft-1+p2-fine-1";
export const KNOWN_TEMPLATE_VERSIONS: readonly string[] = Object.freeze([SCIENTIFIC_TEMPLATES_VERSION, SCIENTIFIC_TEMPLATES_VERSION_P2]);
export const CP_RPE_SCALE = "cp-0-10-v1";
/**
 * Audit marker of the Running Only scope (PO decision E-K1/E-RO3). It is NOT a safety mechanism and changes no rule.
 * Semantics: the entry was produced by the running-only engine (calendar = race day + planned demanding runs; other
 * sports, external events and the historical fields footballDays/footballMatchDays/otherSportDays are no planning
 * factor). Storage: key `scope` inside the `change` JSON of every new `peki-revision:` (revision and undo) and
 * `peki-upgrade:` entry, and the `scope` field of the server `status` response. A missing key means "before Running
 * Only"; historical entries are never rewritten. The later B-2 marker uses its own key (`rules: "cp-b2-1"`), so it can
 * never overwrite this one.
 */
export const SCIENTIFIC_SCOPE_MARKER = "cp-ro-1";
/**
 * Audit marker of the B-2 rule set (no load increase in deload, taper and race periods; safe undo). Stored under its own
 * key `rules` in the `change` JSON of every new `peki-revision:` entry (revision and undo) next to `scope`, and reported
 * by the server `status` response. It is NOT a safety mechanism: protection lies in the proposal filter (adapt.ts), the
 * authoritative server validation (revision.ts/protection.ts), CAS and the rollout gates. A missing key means "before
 * B-2"; historical entries are never rewritten.
 */
export const SCIENTIFIC_RULES_MARKER = "cp-b2-1";

/** Release gates (S6 §9). Changing one of these is a product/medical decision, never a code default. */
export const SCIENTIFIC_APPROVAL = Object.freeze({
  releaseApproval: false as boolean,
  clinicalSafetyCopy: "UNAPPROVED" as "UNAPPROVED" | "APPROVED",
  doseParameters: "CANDIDATE" as "CANDIDATE" | "APPROVED",
  newPolicyAutoApply: false as const,
  /** S4 §5.3: a second quality session per 7 days for X needs coach review; disabled until then (C12). */
  experiencedSecondQuality: "REVIEW_REQUIRED" as "REVIEW_REQUIRED" | "APPROVED",
});

/**
 * Where the scientific policy may run. `production` is every real user path: the policy stays inactive there until
 * releaseApproval is TRUE. `test_only` is the explicit synthetic test configuration
 * (unit tests, engine fixtures); no browser code path can select it since 9.5d.5. `server_pilot` is the controlled
 * per-account pilot (9.5d.5): set only inside the Edge Function `peki-scientific` after the server access check
 * (global pilot mode, per-account grant, opt-in; see shared/domain/peki/scientific/server.ts).
 */
export type ScientificContext = { mode: "production" } | { mode: "test_only"; reason: string } | { mode: "server_pilot"; reason: string };
export const PRODUCTION_CONTEXT: ScientificContext = Object.freeze({ mode: "production" });
export const TEST_ONLY_CONTEXT: ScientificContext = Object.freeze({ mode: "test_only", reason: "synthetic tests" });

export type PolicyStatus = { active: true; basis: "approved" | "test_only" | "pilot" } | { active: false; reason: "POLICY_NOT_APPROVED" };
export function scientificPolicyStatus(context: ScientificContext): PolicyStatus {
  if (SCIENTIFIC_APPROVAL.releaseApproval) return { active: true, basis: "approved" };
  if (context.mode === "test_only") return { active: true, basis: "test_only" };
  // 9.5d.5: only the server core builds this context, after the database confirmed global pilot mode, an explicit
  // per-account grant and the user's own opt-in (shared/domain/peki/scientific/server.ts). A client-built value
  // grants nothing: every 2.x write is checked again by the database guard trigger.
  if (context.mode === "server_pilot") return { active: true, basis: "pilot" };
  return { active: false, reason: "POLICY_NOT_APPROVED" };
}

export type EvidenceClass = "E" | "K" | "H";
export type ConfigEntry<T> = { id: string; value: T; class: EvidenceClass; status: "candidate"; rules: string[]; sources: string[]; note: string };
const h = <T,>(id: string, value: T, rules: string[], sources: string[], note: string): ConfigEntry<T> =>
  ({ id, value, class: "H", status: "candidate", rules, sources, note });

export type GoalKey = "5k" | "10k" | "hm" | "m";
export type BaseLevel = "U" | "I" | "R" | "E" | "X";

/** All H candidates of S3/S4/S5 with stable keys (S6 §3: config contains source/rule ids, class, status). */
export const H = Object.freeze({
  observationWindowDays: h("observationWindowDays", 28, ["TR-03", "TR-04", "AD-04"], ["S3 §10"], "W0…W3: four complete calendar weeks (Monday–Sunday, local) before the current week (C01, B-3)."),
  consistencyHint: h("consistencyHint", { blocks: 3, runsPerBlock: 2 }, ["TR-04", "AD-05"], ["S3 §10"], "Documented regular running: required for levels E and X. Self-report alone leads to level I at most (PO decision 28.12.2026)."),
  recentLongestRunDays: h("recentLongestRunDays", 30, ["TR-10", "AD-04"], ["S1 load-injury-2025 (Frandsen)"], "L30 = [today−29, today], completed before the reference time (C01)."),
  longRunReferenceRepeats: h("longRunReferenceRepeats", 2, ["TR-11", "SW-P2-03"], ["S4 §5.2"], "Sustained long run = longest duration reached on at least this many days (L30 at plan start, tolerated plan units in Package 2). The L30 maximum stays the proven capacity: cap and spike reference, never the weekly dose."),
  singleRunSpikeReviewRatio: h("singleRunSpikeReviewRatio", 1.10, ["TR-10"], ["S1 load-injury-2025"], "Review trigger strictly > 1.10; not a safe limit."),
  personalDistanceFactor: h("personalDistanceFactor", 1.10, ["TR-11", "S4 §5.2"], ["S4 §5.2"], "Distance cap = min(profile cap, 1.10 × confirmed normal distance reference)."),
  personalDurationFactor: h("personalDurationFactor", 1.10, ["TR-11", "S4 §5.2"], ["S4 §5.2"], "Time analogy of the distance factor; not validated by Frandsen."),
  /** S4 §5.1: absolute product caps [minutes, km] per goal and base level. Both apply at the same time. */
  longRunAbsoluteCaps: h("longRunAbsoluteCaps", {
    "5k": { I: [45, 6], E: [75, 12], X: [90, 15] }, "10k": { I: [50, 7], E: [90, 14], X: [105, 17] },
    hm: { I: [60, 8], E: [120, 19], X: [145, 24] }, m: { I: [60, 8], E: [150, 26], X: [180, 32] },
  } as Record<GoalKey, Record<"I" | "E" | "X", [number, number]>>, ["TR-11", "C08"], ["S4 §5.1"], "Not minimums; slower runners may stay below classic marathon distances."),
  marathonTrainingOuterDistanceKm: h("marathonTrainingOuterDistanceKm", 42.195, ["TR-11", "C08"], ["S3 TR-11"], "Outer software barrier: a normal training run stays strictly below."),
  qualityIntroWorkMinutes: h("qualityIntroWorkMinutes", 9, ["TR-05", "AD-15", "C05"], ["S4 §5.3"], "First controlled quality: ≤ 9 min demanding main work per rolling 7 days."),
  qualityTimeCaps: h("qualityTimeCaps", { introE: [9, 9], establishedE: [20, 25], X: [30, 40] } as Record<string, [number, number]>, ["TR-05", "S4 §5.3"], ["S4 §5.3"], "[per workout, per 7 days] minutes of demanding main work."),
  typeCaps: h("typeCaps", { E: { threshold: 20, fastAerobic: 12 }, X: { threshold: 24, fastAerobic: 16 } }, ["S4 §5.3"], ["S4 §5.3"], "Threshold and fast aerobic interval work per workout."),
  qualitySessionsPer7Days: h("qualitySessionsPer7Days", { E: 1, X: 1 }, ["TR-05", "S4 §5.3"], ["S4 §5.3"], "X = 2 only after coach review (experiencedSecondQuality)."),
  weeklyEnvelopeReviewRatio: h("weeklyEnvelopeReviewRatio", 1.05, ["TR-12", "C04"], ["S4 §5.3"], "maxWeeklyVolumeIncreaseReviewRatio: review cap, never an automatic increase. B-3: compared per calendar week (Monday–Sunday)."),
  longRunShareReview: h("longRunShareReview", 0.45, ["S4 §5.3", "C08"], ["S4 §5.3"], "Review hint only; never adds runs to improve the share."),
  progressAfterToleratedOccurrences: h("progressAfterToleratedOccurrences", 2, ["AD-15", "S4 §5.4"], ["S4 §5.4"], "Two comparable, tolerated, recent executions before any dose extension."),
  toleranceWindowDays: h("toleranceWindowDays", 28, ["AD-15"], ["S5 §9"], "Recent occurrences count only within 28 local days."),
  longRunStepMinutes: h("longRunStepMinutes", 5, ["S4 §5.4", "C03"], ["S4 §5.4"], "One long-run step after confirmation; never a serial 10 % chain."),
  qualityStepMinutes: h("qualityStepMinutes", 2, ["S4 §5.4"], ["S4 §5.4"], "+1 short repetition or +1–2 min work, not both."),
  referenceReviewDays: h("referenceReviewDays", 56, ["TR-07", "C06"], ["S3 §10"], "Performance reference older than 8 weeks → review, no exact band."),
  readinessFreshnessHours: h("readinessFreshnessHours", 24, ["AD-07"], ["S5 §9"], "Same local day, ≤ 24 h and after the last relevant demanding activity."),
  interruptionReviewDays: h("interruptionReviewDays", { review: 7, noOldQuality: 14 }, ["AD-13"], ["S5 §9"], "Confirmed break ≠ missing sync."),
  recentLoadReturn: h("recentLoadReturn", { weeks: 4, ratio: 1.10, floorMinutes: 75 }, ["AD-13", "AD-16", "SW-P2-02"], ["S5 §9"], "Reduction only: the open units of the current week stay within ratio × the highest of the last complete weeks actually run (never below the level-I week). Same ratio as the upward cap of the basis review; no medical limit."),
  reviewHorizonDays: h("reviewHorizonDays", 6, ["AD-16", "C09", "C11"], ["S5 §9"], "Concrete review horizon today + 6 local days; later weeks provisional."),
  previewTtlMinutes: h("previewTtlMinutes", 30, ["AD-18"], ["S5 §9"], "Preview expires after 30 min or any relevant event."),
  deloadEveryLoadingWeeks: h("deloadEveryLoadingWeeks", 4, ["S4 §6.2"], ["S4 §6.2"], "Review a lighter week after about 3–4 loading weeks."),
  deloadReduction: h("deloadReduction", 0.2, ["S4 §6.2"], ["S4 §6.2"], "15–25 % less running time; extra quality omitted unless familiar."),
  /** S4 §6.3 taper: days before the race and reduction vs. the representative basis (first / last training week). */
  taper: h("taper", {
    "5k": { days: 7, reductions: [0.3] }, "10k": { days: 7, reductions: [0.35] }, hm: { days: 10, reductions: [0.4] }, m: { days: 17, reductions: [0.275, 0.5] },
  } as Record<GoalKey, { days: number; reductions: number[] }>, ["TR-14"], ["S4 §6.3", "S1 taper-2023", "S2-17"], "Windows 5–10 / 5–10 / 7–14 / 14–21 days; mid-range chosen."),
  /** S4 §6.1 synthetic reference calendars (weeks base/build/specific) and minimum windows. */
  phaseWindows: h("phaseWindows", {
    "5k": { ref: [2, 3, 2], min: [2, 2, 2] }, "10k": { ref: [3, 4, 3], min: [2, 3, 2] }, hm: { ref: [4, 5, 4], min: [3, 4, 3] }, m: { ref: [5, 6, 5], min: [4, 5, 4] },
  } as Record<GoalKey, { ref: [number, number, number]; min: [number, number, number] }>, ["TR-13"], ["S4 §6.1"], "Not additive obligations; no compression for short horizons."),
  /** Established-base hint (S4 §3.4 leaves the numbers open): regular running in the observation window. */
  establishedBase: h("establishedBase", { weeklyMinutes: 75, longestMinutes: 35 }, ["TR-04", "TR-05"], ["S6 C02"], "Implementation candidate; documented for review (no S4 number exists)."),
  experiencedBase: h("experiencedBase", { consistencyWeeks: 12, longestMinutes: 90 }, ["S4 §3.4"], ["S6 C05"], "X needs confirmed specific endurance; self-declared experience alone is not enough."),
  /** Conservative conversion of self-reported kilometres to minutes when no pace basis exists (fewer minutes = lower load). */
  selfReportMinutesPerKm: h("selfReportMinutesPerKm", 6, ["TR-03", "S4 §5.3"], ["S6 C02"], "Only for a provisional time budget from self-reported km; never a pace prescription."),
  easyMinutesRange: h("easyMinutesRange", { I: [15, 30], E: [20, 60], X: [25, 60] } as Record<"I" | "E" | "X", [number, number]>, ["S4 W04–W06"], ["S4 §4.1"], "Easy run durations derived from W04/W05 start examples and P↑ steps. E up to 60 min since load model stage 2 (E3, product direction; SW confirmation open)."),
  observedEasyPaceBand: h("observedEasyPaceBand", 0.04, ["TR-07", "S4 §3.3"], ["S4 §3.3"], "Descriptive ±4 % band around the median of comparable observed runs."),
  racePaceBand: h("racePaceBand", 0.025, ["TR-07", "C06"], ["S4 §3.3"], "±2.5 % around a same-distance reference pace."),
});

/** S4 Explain codes and S5 reason codes (stable ids, AD-20). */
export const REASON_CODES = [
  "SAFETY_STOP", "READINESS_UNKNOWN", "RECOVERY_REDUCE", "RECOVERY_HOLD", "HISTORY_PARTIAL", "DUPLICATE_UNRESOLVED", "ACTUAL_NOT_LINKED",
  "QUALITY_EVIDENCE_MISSING", "QUALITY_INTRO_ELIGIBLE", "QUALITY_PROGRESSION_CANDIDATE", "SAME_OR_ADJACENT_HARD_DAY", "MATCH_RECOVERY_UNCONFIRMED",
  "LONG_RUN_CAP", "DISTANCE_SPIKE_REVIEW", "WEEK_BUDGET_REVIEW", "LONG_SHARE_REVIEW", "NO_CATCHUP", "TAPER_PROTECT", "STALE_PREVIEW",
  "CONFIRMATION_REQUIRED", "POLICY_NOT_APPROVED", "BASELINE_REQUIRED", "NO_QUALITY_PHASE", "PACE_REFERENCE_MISSING", "RACE_PREPARATION_GAP",
  "CONGESTED_CALENDAR", "RECOVERY_PHASE", "DELOAD_WEEK", "PROVISIONAL", "INTERRUPTION_REVIEW", "LONG_RUN_STEP_CANDIDATE", "BASIS_OBSERVED",
  "BASIS_SELF_REPORTED", "FATIGUE_CAUTION", "EVENT_PASSED", "CONFIGURATION_UNAPPROVED",
  // B-4: a progression whose tolerated units were already the basis of an earlier progression (info only).
  "EVIDENCE_CONSUMED",
  // B-3: an open quality session within 7 days of an actually completed quality session (existing qualitySessionsPer7Days).
  "QUALITY_SPACING",
  // Package 2B (approval-locked): build-up plan without race-specific quality (W18–W21); stored long-term basis above the
  // currently evidenced load (the plan follows the evidenced load).
  "BUILD_UP_NO_RACE_SPECIFIC", "CURRENT_LOAD_LIMIT",
  // The open units of the current week are higher than the load actually run in the last four weeks (return after weak weeks).
  "RECENT_LOAD_LIMIT",
] as const;
export type ReasonCode = typeof REASON_CODES[number];
