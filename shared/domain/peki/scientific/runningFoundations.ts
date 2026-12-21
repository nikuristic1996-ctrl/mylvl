/**
 * Phase 9.5d.8b.1 (Running First): prepared building blocks of the running core for Scientific Engine 2.1.0.
 *
 * This module only defines the contracts (inputs, results, parameter slots and the approvals they wait for).
 * It contains NO scientific thresholds and is NOT imported by the planner, the adaptation or the server:
 * plan output of 2.0.0 stays byte-identical. Every parameter slot is `null` until the named expert approval
 * (SW-…, MED-…) and the product-owner decision are documented; until then each block reports `not_approved`
 * and callers must keep the current 2.0.0 behaviour.
 *
 * Roadmap mapping (CP_SCIENTIFIC_9_5D8_CONCEPT.md): R1–R7 and A1–A3. R8 (explanations, D15) and A4 (additional
 * loads as layer B, D19 C) are implemented in explain.ts and additionalLoad.ts.
 */
import type { GoalKey } from "./config.ts";

export type FoundationKey =
  | "long_run_progression"   // A1/P1: easy-volume and long-run growth axis in the plan check
  | "weekly_volume_progression" // A1/P2: weekly envelope growth after confirmed tolerance
  | "goal_capacity_check"    // R1: race readiness traffic light (sufficient / tight / insufficient)
  | "build_up_plan"          // R2: build-up plan without race claim (D2 C)
  | "goal_time_check"        // R1 + D20 A: goal time only for the check and display, never for the dose
  | "pace_from_reference"    // R4: race pace from a result over another distance
  | "beginner_plan"          // R6: keep frequency for beginners, shorten duration first
  | "short_history"          // R7: fewer than four observed weeks
  | "progression_corridor"   // R3 + D16 A: visible corridor "grows only after confirmation, up to about X"
  | "basis_rebasing"         // A2: recalculation of the weekly training basis in the plan check
  | "frequency_adjustment";  // A3: additional available day with existing volume

/** Approvals a block waits for. PO decisions D15–D17, D19 C, D20 A are already documented (21.12.2026). */
export type ApprovalId = "SW-05" | "SW-08" | "SW-29" | "SW-30" | "SW-31" | "SW-32" | "SW-33" | "SW-34" | "MED-19";

/** Parameter slot: `null` means "not approved yet". The unit documents what the expert has to decide. */
export type ParameterSlot = { value: number | null; unit: string; approval: ApprovalId; perGoal?: boolean };

export type FoundationSpec = {
  key: FoundationKey;
  roadmap: string;
  /** Approvals that must all be documented before the block may influence a plan. */
  approvals: readonly ApprovalId[];
  /** Product-owner decisions the block follows (already decided). */
  decisions: readonly string[];
  /** Named parameter slots; all `null` in 8b.1. */
  parameters: Readonly<Record<string, ParameterSlot>>;
  /** What the block may never do, regardless of the parameters. */
  invariants: readonly string[];
};

const slot = (unit: string, approval: ApprovalId, perGoal = false): ParameterSlot => Object.freeze({ value: null, unit, approval, ...(perGoal ? { perGoal } : {}) });

export const RUNNING_FOUNDATIONS: Readonly<Record<FoundationKey, FoundationSpec>> = Object.freeze({
  long_run_progression: {
    key: "long_run_progression", roadmap: "A1 / P1", approvals: ["SW-29"], decisions: ["D12 B"],
    parameters: { easyStepMinutes: slot("min per confirmed step", "SW-29"), toleratedWeeksBeforeStep: slot("weeks", "SW-29") },
    invariants: ["one growth axis per plan check", "growth only after an explicit preview and confirmation", "no step while a load signal is open"],
  },
  weekly_volume_progression: {
    key: "weekly_volume_progression", roadmap: "A1 / P2", approvals: ["SW-29"], decisions: ["D12 B"],
    parameters: { envelopeFactor: slot("factor of the new basis", "SW-29") },
    invariants: ["downward adjustment immediately, upward only without a load signal", "existing week envelope is never loosened"],
  },
  goal_capacity_check: {
    key: "goal_capacity_check", roadmap: "R1", approvals: ["SW-30"], decisions: ["D2 C"],
    parameters: { minLongRunMinutes: slot("min reachable before taper", "SW-30", true), minWeeklyMinutes: slot("min per week reachable before taper", "SW-30", true),
      tightMarginShare: slot("share of the minimum corridor", "SW-30") },
    invariants: ["uses the existing step rules without compression", "result is a traffic light, never a forecast or a dose"],
  },
  build_up_plan: {
    key: "build_up_plan", roadmap: "R2", approvals: ["SW-30", "MED-19"], decisions: ["D2 C"],
    parameters: {},
    invariants: ["no race-pace sessions (W18–W21) when capacity is insufficient", "race day stays visible with an honest note", "alternatives (date, distance) only via a new preview"],
  },
  goal_time_check: {
    key: "goal_time_check", roadmap: "R1 / D20", approvals: ["SW-30", "SW-31"], decisions: ["D20 A"],
    parameters: { plausibilityBand: slot("relative deviation from the reference-derived time", "SW-31") },
    invariants: ["goal time never changes durations, paces or quality (D20 A)", "without a reference the check says 'not assessable'"],
  },
  pace_from_reference: {
    key: "pace_from_reference", roadmap: "R4", approvals: ["SW-31"], decisions: [],
    parameters: { safetyDiscount: slot("relative slowdown applied to the converted pace", "SW-31"), maxReferenceAgeDays: slot("days", "SW-31") },
    invariants: ["without an approved conversion the plan stays RPE-based (PACE_REFERENCE_MISSING)"],
  },
  beginner_plan: {
    key: "beginner_plan", roadmap: "R6", approvals: ["SW-08", "SW-33"], decisions: [],
    parameters: { minSessionsPerWeek: slot("sessions", "SW-33"), introWeeksBeforeIntervals: slot("weeks", "SW-33") },
    invariants: ["shorten duration before removing a session", "no intervals for self-declared beginners before the introduction"],
  },
  short_history: {
    key: "short_history", roadmap: "R7", approvals: ["SW-34"], decisions: [],
    parameters: { minObservedWeeks: slot("weeks", "SW-34") },
    invariants: ["no race pace before confirmation", "a hint is shown, the plan is never more demanding because of it"],
  },
  progression_corridor: {
    key: "progression_corridor", roadmap: "R3 / P4", approvals: ["SW-29"], decisions: ["D16 A"],
    parameters: { corridorHorizonWeeks: slot("weeks", "SW-29") },
    invariants: ["display only: never planned load", "phrased as an upper bound ('up to about'), not as a target"],
  },
  basis_rebasing: {
    key: "basis_rebasing", roadmap: "A2 / P2", approvals: ["SW-29"], decisions: ["D12 B"],
    parameters: { medianWindowDays: slot("days", "SW-29") },
    invariants: ["follows only what was actually run", "future open weeks change only via a preview"],
  },
  frequency_adjustment: {
    key: "frequency_adjustment", roadmap: "A3 / P3", approvals: ["SW-29"], decisions: [],
    parameters: {},
    invariants: ["only on an available run day without additional load", "moves existing volume, adds none"],
  },
} satisfies Record<FoundationKey, FoundationSpec>);

export type FoundationStatus =
  | { key: FoundationKey; status: "not_approved"; missing: ApprovalId[]; missingParameters: string[] }
  | { key: FoundationKey; status: "ready" };

/** Approvals documented so far for the running-core blocks (none in 8b.1). */
export const DOCUMENTED_APPROVALS: ReadonlySet<ApprovalId> = new Set<ApprovalId>();

/** Whether a block may influence plans. In 8b.1 every block is `not_approved`, so 2.0.0 behaviour stays in force. */
export function foundationStatus(key: FoundationKey, documented: ReadonlySet<ApprovalId> = DOCUMENTED_APPROVALS): FoundationStatus {
  const spec = RUNNING_FOUNDATIONS[key];
  const missing = spec.approvals.filter((a) => !documented.has(a));
  const missingParameters = Object.entries(spec.parameters).filter(([, p]) => p.value === null).map(([name]) => name);
  return missing.length || missingParameters.length ? { key, status: "not_approved", missing: [...missing], missingParameters } : { key, status: "ready" };
}

/** Compact approval matrix: which approvals block which building blocks. */
export function approvalMatrix(): { approval: ApprovalId; blocks: FoundationKey[] }[] {
  const byApproval = new Map<ApprovalId, FoundationKey[]>();
  for (const spec of Object.values(RUNNING_FOUNDATIONS)) for (const a of spec.approvals) byApproval.set(a, [...(byApproval.get(a) ?? []), spec.key]);
  return [...byApproval.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([approval, blocks]) => ({ approval, blocks }));
}

/** Input contract of the goal check (R1, D20 A). The goal time is optional and only feeds the plausibility check. */
export type GoalCheckInput = { goal: GoalKey; weeksToRace: number; reachableLongRunMinutes: number; reachableWeeklyMinutes: number; goalTimeMinutes?: number };
export type GoalCheckResult = { capacity: "sufficient" | "tight" | "insufficient" | "not_assessable"; goalTime: "plausible" | "ambitious" | "not_assessable" | "not_given" };
