/**
 * Phase 9.5d.8b.1/8b.2a (Running First): prepared building blocks of the running core for Scientific Engine 2.1.0.
 *
 * This module only defines contracts: what each block changes, what is implemented today, which parameters an expert
 * has to set, which approvals and acceptance tests belong to it and how it is versioned. It contains NO scientific
 * thresholds and is NOT imported by the planner, the adaptation, the revision or the server, so plan output stays
 * unchanged (tests/pekiRunningCoreMatrix.test.mjs).
 *
 * Activation, one block at a time, needs all of:
 *   1. every listed approval documented (`documented`),
 *   2. every parameter slot filled with the approved value (`values`),
 *   3. the block listed in `ENABLED_FOUNDATIONS` together with its implementation version.
 * In 8b.2a every parameter is `null`, nothing is documented and nothing is enabled, so `foundationStatus` is
 * `not_approved` for every block and the 2.0.0 behaviour stays in force.
 *
 * Roadmap mapping (approvals/CP_SCIENTIFIC_9_5D8_CONCEPT.md): R1–R7, A1–A3 and RC-09. R8 (explanations, D15) is
 * implemented in explain.ts; RC-08 data quality in dataQuality.ts. A4 (additional loads as layer B, D19 C) is withdrawn
 * by the Running Only scope decision (E-K1, cp-ro-1): other sports are no planning factor (backlog).
 */
import type { GoalKey } from "./config.ts";

export type FoundationKey =
  | "goal_capacity_check"        // R1: race readiness traffic light (sufficient / tight / insufficient)
  | "build_up_plan"              // R2: build-up plan without race claim (D2 C)
  | "goal_time_check"            // R1 + D20 A: goal time only for the check and display, never for the dose
  | "long_run_progression"       // A1/P1: long-run and easy-volume growth axis in the plan check
  | "weekly_volume_progression"  // A1/P2: weekly envelope after confirmed tolerance
  | "race_specific_quality"      // R5: goal-specific session types (threshold/marathon pace for HM/M, intervals/race pace for 5/10 km)
  | "pace_from_reference"        // R4: race pace from a result over another distance
  | "beginner_plan"              // R6: keep frequency for beginners, shorten duration first
  | "short_history"              // R7: fewer than four observed weeks
  | "deload_and_taper"           // RC-09: confirmation or change of the existing deload and taper values
  | "progression_corridor"       // R3 + D16 A: visible corridor "grows only after confirmation, up to about X"
  | "basis_rebasing"             // A2: recalculation of the weekly training basis in the plan check
  | "frequency_adjustment";      // A3: additional available day with existing volume

/** Approvals a block waits for (catalogues in approvals/, PR #74). PO decisions D15–D17, D19 C, D20 A are decided. */
export type ApprovalId = "SW-05" | "SW-08" | "SW-10" | "SW-12" | "SW-29" | "SW-30" | "SW-31" | "SW-32" | "SW-33" | "SW-34" | "MED-19";
export type AcceptanceTestId = `AT8-${string}`;

/** Parameter slot: `null` means "not approved yet". The unit documents what the expert has to decide. */
export type ParameterSlot = { value: number | null; unit: string; approval: ApprovalId; perGoal?: boolean };

export type FoundationSpec = {
  key: FoundationKey;
  roadmap: string;
  /** Training rule the block touches and where it lives today. */
  rule: string;
  /** What 2.0.0 does today (unchanged until activation). */
  current: string;
  /** What the block would change once approved. */
  proposal: string;
  /** Scientific basis already documented in the framework (S1–S6) or the approval catalogues. */
  basis: readonly string[];
  /** Approvals that must all be documented before the block may influence a plan. */
  approvals: readonly ApprovalId[];
  /** Product-owner decisions the block follows (already decided). */
  decisions: readonly string[];
  /** Named parameter slots; all `null` until approved. */
  parameters: Readonly<Record<string, ParameterSlot>>;
  /** What the block may never do, regardless of the parameters. */
  invariants: readonly string[];
  /** Acceptance tests of the 9.5d.8 concept that must pass before the block is enabled. */
  acceptanceTests: readonly AcceptanceTestId[];
  /** Implementation version of the block once enabled (null = not implemented); bumps the engine minor version. */
  version: string | null;
};

const slot = (unit: string, approval: ApprovalId, perGoal = false): ParameterSlot => Object.freeze({ value: null, unit, approval, ...(perGoal ? { perGoal } : {}) });
const spec = (s: FoundationSpec): FoundationSpec => Object.freeze({ ...s, parameters: Object.freeze({ ...s.parameters }) });

export const RUNNING_FOUNDATIONS: Readonly<Record<FoundationKey, FoundationSpec>> = Object.freeze({
  goal_capacity_check: spec({
    key: "goal_capacity_check", roadmap: "R1 / Z1", rule: "Race readiness (planner.ts, scientificDisplay.ts)",
    current: "Only a time-shortage hint (RACE_PREPARATION_GAP); no capacity check against the goal distance.",
    proposal: "Traffic light sufficient / tight / insufficient from the long run and weekly minutes reachable before the taper with the existing step rules.",
    basis: ["S4 §6.1", "S6 C02", "Audit RC-05"], approvals: ["SW-30"], decisions: ["D2 C"],
    parameters: { minLongRunMinutes: slot("min reachable before taper", "SW-30", true), minWeeklyMinutes: slot("min per week reachable before taper", "SW-30", true),
      tightMarginShare: slot("share of the minimum corridor", "SW-30") },
    invariants: ["uses the existing step rules without compression", "result is a traffic light, never a forecast or a dose"],
    acceptanceTests: ["AT8-01", "AT8-02"], version: null,
  }),
  build_up_plan: spec({
    key: "build_up_plan", roadmap: "R2 / Z2", rule: "Quality choice and race-day text (planner.ts chooseQuality, UI)",
    current: "A plan with insufficient preparation keeps the normal race plan.",
    proposal: "With 'insufficient': build-up plan without race-pace sessions, race day as target event with an honest note and alternatives.",
    basis: ["PO D2 C", "S6 C02"], approvals: ["SW-30", "MED-19"], decisions: ["D2 C"],
    parameters: {},
    invariants: ["no race-pace sessions (W18–W21) when capacity is insufficient", "race day stays visible with an honest note", "alternatives (date, distance) only via a new preview"],
    acceptanceTests: ["AT8-01"], version: null,
  }),
  goal_time_check: spec({
    key: "goal_time_check", roadmap: "R1 / D20", rule: "Goal assessment (display only)",
    current: "goalTimeMinutes is validated and shown as the user's wish; the scientific engine does not use it; the assessment is locked (dataQuality.ts).",
    proposal: "Plausibility of the goal time against a current reference (plausible / ambitious / not assessable), display only.",
    basis: ["PO D20 A", "Audit RC-02", "S4 §3.3"], approvals: ["SW-30", "SW-31"], decisions: ["D20 A"],
    parameters: { plausibilityBand: slot("relative deviation from the reference-derived time", "SW-31") },
    invariants: ["goal time never changes durations, paces or quality (D20 A)", "without a reference the check says 'not assessable'"],
    acceptanceTests: ["AT8-03", "AT8-04"], version: null,
  }),
  long_run_progression: spec({
    key: "long_run_progression", roadmap: "A1 / P1", rule: "Growth axes of the plan check (adapt.ts)",
    current: "Long run +5 min (longRunStepMinutes) or quality +1 step after confirmation; no easy-volume axis; plans are flat until confirmed.",
    proposal: "Additional easy-volume axis (+n min in one easy run) after tolerated weeks; one axis per plan check.",
    basis: ["S4 §5.4", "S5 AD-15", "Audit RC-01"], approvals: ["SW-29"], decisions: ["D12 B"],
    parameters: { easyStepMinutes: slot("min per confirmed step", "SW-29"), toleratedWeeksBeforeStep: slot("weeks", "SW-29") },
    invariants: ["one growth axis per plan check", "growth only after an explicit preview and confirmation", "no step while a load signal is open"],
    acceptanceTests: ["AT8-12", "AT8-14"], version: null,
  }),
  weekly_volume_progression: spec({
    key: "weekly_volume_progression", roadmap: "A1 / P2", rule: "Weekly envelope (planner.ts, weeklyEnvelopeReviewRatio 1.05)",
    current: "Envelope 1.05 × weekly basis of plan creation; the basis is never recalculated.",
    proposal: "Envelope relative to the recalculated basis after confirmed tolerance.",
    basis: ["S4 §5.3", "S3 §10", "C04"], approvals: ["SW-29"], decisions: ["D12 B"],
    parameters: { envelopeFactor: slot("factor of the new basis", "SW-29") },
    invariants: ["downward adjustment immediately, upward only without a load signal", "existing week envelope is never loosened"],
    acceptanceTests: ["AT8-13", "AT8-14", "AT8-19"], version: null,
  }),
  race_specific_quality: spec({
    key: "race_specific_quality", roadmap: "R5", rule: "Quality distribution (planner.ts chooseQuality, library.ts)",
    current: "5/10 km: intervals and threshold; HM/M mostly W22 progression and strides; race pace only with a same-distance reference.",
    proposal: "Goal-specific quality in the specific phase (HM/M threshold and marathon pace, 5/10 km intervals and race pace) within the unchanged dose limits.",
    basis: ["S4 §5.3", "S4 W18–W22", "Audit RC-04"], approvals: ["SW-05", "SW-32"], decisions: [],
    parameters: { specificQualityPerLoadingWeek: slot("sessions per loading week in the specific phase", "SW-32", true) },
    invariants: ["dose limits (qualityTimeCaps, qualitySessionsPer7Days) unchanged", "no new templates without a separate approval and migration check"],
    acceptanceTests: ["AT8-07"], version: null,
  }),
  pace_from_reference: spec({
    key: "pace_from_reference", roadmap: "R4", rule: "Race-pace band (observation.ts assessPace)",
    current: "Race pace only from a same-distance reference ≤ 56 days old (±2.5 %); otherwise PACE_REFERENCE_MISSING and RPE.",
    proposal: "Race pace from a result over another distance with a safety discount and an age limit.",
    basis: ["S4 §3.3", "C06", "Audit RC-03"], approvals: ["SW-31"], decisions: [],
    parameters: { safetyDiscount: slot("relative slowdown applied to the converted pace", "SW-31"), maxReferenceAgeDays: slot("days", "SW-31") },
    invariants: ["without an approved conversion the plan stays RPE-based (PACE_REFERENCE_MISSING)", "the goal time is never a reference"],
    acceptanceTests: ["AT8-06"], version: null,
  }),
  beginner_plan: spec({
    key: "beginner_plan", roadmap: "R6", rule: "Intro logic and envelope (planner.ts, observation.ts)",
    current: "The 25-min intro session fits only once into the envelope of very light bases (1 × 25 min per week); self-declared beginners with level E can get intervals.",
    proposal: "Keep 2–3 short sessions and shorten duration first; intervals for self-declared beginners only after an introduction.",
    basis: ["S2", "S4 W01–W06", "Audit RC-06"], approvals: ["SW-08", "SW-33"], decisions: [],
    parameters: { minSessionsPerWeek: slot("sessions", "SW-33"), introWeeksBeforeIntervals: slot("weeks", "SW-33") },
    invariants: ["shorten duration before removing a session", "no intervals for self-declared beginners before the introduction", "weekly envelope kept"],
    acceptanceTests: ["AT8-08", "AT8-09"], version: null,
  }),
  short_history: spec({
    key: "short_history", roadmap: "R7 / Z5", rule: "History coverage (observation.ts, planner.ts)",
    current: "HISTORY_PARTIAL only; since 8b.2a the history is shown per week (dataQuality.ts) and a missing consistency self-report no longer counts as 12 weeks.",
    proposal: "Hint 'short history' and no race pace until confirmation when fewer observed weeks exist than approved.",
    basis: ["S2", "S6 C02", "Audit RC-08"], approvals: ["SW-34"], decisions: [],
    parameters: { minObservedWeeks: slot("weeks", "SW-34") },
    invariants: ["no race pace before confirmation", "a hint is shown, the plan is never more demanding because of it"],
    acceptanceTests: ["AT8-10"], version: null,
  }),
  deload_and_taper: spec({
    key: "deload_and_taper", roadmap: "RC-09", rule: "Deload weeks and taper (config.ts deloadEveryLoadingWeeks, deloadReduction, taper)",
    current: "Every 4th loading week −20 % (S4 §6.2 range 15–25 %); taper 5/10 km 7 days, HM 10 days, M 17 days.",
    proposal: "Confirm the existing values or set approved ones; no change without approval.",
    basis: ["S4 §6.2", "S4 §6.3"], approvals: ["SW-10", "SW-12"], decisions: [],
    parameters: { deloadEveryLoadingWeeks: slot("loading weeks", "SW-10"), deloadReduction: slot("share of running time", "SW-10"), taperDays: slot("days", "SW-12", true) },
    invariants: ["a deload or taper never adds quality", "taper protects the race week (TAPER_PROTECT)"],
    acceptanceTests: ["AT8-19"], version: null,
  }),
  progression_corridor: spec({
    key: "progression_corridor", roadmap: "R3 / P4", rule: "Corridor display (planner.ts PlanScience, UI)",
    current: "Later weeks are marked provisional; no corridor is shown.",
    proposal: "Display 'grows only after confirmation, up to about X min long run by week Y' depending on the preparation time.",
    basis: ["S4 §5.4", "PO D16 A"], approvals: ["SW-29"], decisions: ["D16 A"],
    parameters: { corridorHorizonWeeks: slot("weeks", "SW-29") },
    invariants: ["display only: never planned load", "phrased as an upper bound ('up to about'), not as a target"],
    acceptanceTests: ["AT8-05"], version: null,
  }),
  basis_rebasing: spec({
    key: "basis_rebasing", roadmap: "A2 / P2", rule: "Plan check (adapt.ts, revision.ts, observation.ts)",
    current: "The weekly basis of plan creation stays fixed for the whole plan.",
    proposal: "Recalculate the basis from the current 28-day median in the plan check; future open weeks via preview.",
    basis: ["S3 §10", "C04", "Audit RC-01"], approvals: ["SW-29"], decisions: ["D12 B"],
    parameters: { medianWindowDays: slot("days", "SW-29") },
    invariants: ["follows only what was actually run", "future open weeks change only via a preview", "downwards immediately, upwards only without a load signal"],
    acceptanceTests: ["AT8-13", "AT8-14"], version: null,
  }),
  frequency_adjustment: spec({
    key: "frequency_adjustment", roadmap: "A3 / P3", rule: "Growth axis frequency (adapt.ts)",
    current: "More available days only distribute the same budget (RC-07); no frequency axis.",
    proposal: "Move existing volume to an additional available day after confirmed tolerance.",
    basis: ["S4 §5.4", "Audit RC-07"], approvals: ["SW-29"], decisions: [],
    parameters: { toleratedWeeksBeforeExtraDay: slot("weeks", "SW-29") },
    invariants: ["only on an available run day", "moves existing volume, adds none", "one growth axis per plan check"],
    acceptanceTests: ["AT8-12"], version: null,
  }),
} satisfies Record<FoundationKey, FoundationSpec>);

/** Approvals documented so far for the running-core blocks (none in 8b.2a). */
export const DOCUMENTED_APPROVALS: ReadonlySet<ApprovalId> = new Set<ApprovalId>();
/** Blocks enabled for planning, with their implementation version (none in 8b.2a). */
export const ENABLED_FOUNDATIONS: ReadonlyMap<FoundationKey, string> = new Map<FoundationKey, string>();

export type FoundationStatus =
  | { key: FoundationKey; status: "not_approved"; missingApprovals: ApprovalId[]; missingParameters: string[] }
  | { key: FoundationKey; status: "approved_not_enabled" }
  | { key: FoundationKey; status: "enabled"; version: string };

export type FoundationContext = {
  documented?: ReadonlySet<ApprovalId>;
  /** Approved parameter values per block (only for tests and the later implementation). */
  values?: Partial<Record<FoundationKey, Readonly<Record<string, number>>>>;
  enabled?: ReadonlyMap<FoundationKey, string>;
};

/** Whether a block may influence plans. Each block is evaluated on its own; one approval never enables another block. */
export function foundationStatus(key: FoundationKey, ctx: FoundationContext = {}): FoundationStatus {
  const s = RUNNING_FOUNDATIONS[key];
  const documented = ctx.documented ?? DOCUMENTED_APPROVALS;
  const values = ctx.values?.[key] ?? {};
  const missingApprovals = s.approvals.filter((a) => !documented.has(a));
  const missingParameters = Object.entries(s.parameters)
    .filter(([name, p]) => p.value === null && !(typeof values[name] === "number" && Number.isFinite(values[name])))
    .map(([name]) => name);
  if (missingApprovals.length || missingParameters.length) return { key, status: "not_approved", missingApprovals: [...missingApprovals], missingParameters };
  const version = (ctx.enabled ?? ENABLED_FOUNDATIONS).get(key);
  return version ? { key, status: "enabled", version } : { key, status: "approved_not_enabled" };
}

/** Approved parameter values of an enabled block; `null` while the block is not enabled (callers keep 2.0.0 behaviour). */
export function foundationParameters(key: FoundationKey, ctx: FoundationContext = {}): Readonly<Record<string, number>> | null {
  if (foundationStatus(key, ctx).status !== "enabled") return null;
  const s = RUNNING_FOUNDATIONS[key];
  return Object.freeze(Object.fromEntries(Object.entries(s.parameters).map(([name, p]) => [name, (p.value ?? ctx.values?.[key]?.[name]) as number])));
}

/** Compact approval matrix: which approvals block which building blocks. */
export function approvalMatrix(): { approval: ApprovalId; blocks: FoundationKey[] }[] {
  const byApproval = new Map<ApprovalId, FoundationKey[]>();
  for (const s of Object.values(RUNNING_FOUNDATIONS)) for (const a of s.approvals) byApproval.set(a, [...(byApproval.get(a) ?? []), s.key]);
  return [...byApproval.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([approval, blocks]) => ({ approval, blocks }));
}

/** Input contract of the goal check (R1, D20 A). The goal time is optional and only feeds the plausibility check. */
export type GoalCheckInput = { goal: GoalKey; weeksToRace: number; reachableLongRunMinutes: number; reachableWeeklyMinutes: number; goalTimeMinutes?: number };
export type GoalCheckResult = { capacity: "sufficient" | "tight" | "insufficient" | "not_assessable"; goalTime: "plausible" | "ambitious" | "not_assessable" | "not_given" };
