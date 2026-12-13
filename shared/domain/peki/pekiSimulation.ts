import type { Activity } from "../activity/activity.ts";
import { analyzePekiTraining } from "./pekiAnalysis.ts";
import { PEKI_ADAPTATION_RULE_VERSION, preparePekiAppliedState, previewPekiAdaptations, type AdaptationAction, type AdaptiveSnapshot } from "./pekiAdaptation.ts";
import { recommendPekiPaces } from "./pekiPace.ts";
import type { SavedPekiState } from "./pekiState.ts";
import type { PekiRunExclusion } from "./pekiRunEligibility.ts";

/**
 * Read-only simulation of the automatic adaptation (Phase 6.14).
 *
 * Runs the same analysis → paces → previewPekiAdaptations → preparePekiAppliedState
 * chain as the real `evaluate` path, entirely in memory. It works while the server
 * release or the personal setting is off: the switch is turned on only in a local
 * copy, so proposals match what an enabled evaluation would compute.
 * It returns plain data and never persists, creates events or calls RPCs. The guard check
 * below is only the local, in-memory `preparePekiAppliedState`; the real evaluate path
 * additionally needs the live flag, the personal setting, a fresh re-read and the database
 * transaction (plan snapshot CAS), none of which runs here.
 */
export type PekiSimulationBlocker =
  | "server_release_off" | "personal_setting_off" | "no_plan"
  | "unresolved_duplicates" | "unconfirmed_or_partial_runs" | "invalid_runs" | "repeated_entries"
  | "too_few_runs" | "weekly_load_not_reliable";
export const PEKI_SIMULATION_SAFETY_LIMITS = [
  "completed_sessions_unchanged",
  "past_and_today_unchanged",
  "no_change_in_taper_or_race_week",
  "reduction_at_most_15_percent",
  "pain_hold_at_most_20_percent",
  "progression_at_most_3_percent_or_half_km",
  "missed_volume_not_made_up",
  "no_progression_within_28_days_of_race",
  "one_change_per_evaluation",
  "plan_snapshot_check_before_write",
  "idempotent_change_key",
  "undo_available",
] as const;
export type PekiSimulationProposal = {
  action: AdaptationAction;
  targetWorkoutId: string;
  workoutTitle: string;
  before: AdaptiveSnapshot;
  after: AdaptiveSnapshot;
  reasonKey: string;
  confidence: "limited" | "moderate";
  dataBasisKeys: string[];
  heuristicKeys: string[];
  /** Local in-memory apply guard (preparePekiAppliedState) only; not the live flag, re-read or DB transaction. */
  localGuardCheck: "passed" | "rejected";
  /** The real evaluate path considers only the first proposal per evaluation. */
  firstInOrder: boolean;
};
export type PekiSimulationResult = {
  status: "simulated";
  readOnly: true;
  /** Always false: the simulation never writes to the database. */
  applied: false;
  ruleVersion: string;
  generatedAt: string;
  enabled: boolean;
  userEnabled: boolean;
  outcome: "proposals" | "no_change" | "insufficient_data" | "no_plan";
  reasonKey: string;
  proposals: PekiSimulationProposal[];
  dataBasis: {
    windowStart: string;
    windowEnd: string;
    trustedRunCount: number;
    contextOnlyRunCount: number;
    unusableRunCount: number;
    duplicateInputCount: number;
    activeWeekCount: number;
    exclusionCounts: Partial<Record<PekiRunExclusion, number>>;
    latestRunDate: string | null;
    weeklyLoad: "trusted" | "context_only" | "unusable";
    paceStatus: "estimated" | "effort_fallback";
  } | null;
  blockers: PekiSimulationBlocker[];
  safetyLimits: readonly string[];
};

export function simulatePekiAdaptation(
  state: SavedPekiState | null,
  activities: Activity[],
  now: string,
  options: { enabled: boolean },
): PekiSimulationResult {
  const generatedAt = new Date(now).toISOString();
  const userEnabled = state?.plan.profile.automaticAdaptationEnabled === true;
  const blockers: PekiSimulationBlocker[] = [];
  if (!options.enabled) blockers.push("server_release_off");
  if (state && !userEnabled) blockers.push("personal_setting_off");
  const base = {
    status: "simulated" as const, readOnly: true as const, applied: false as const, ruleVersion: PEKI_ADAPTATION_RULE_VERSION, generatedAt,
    enabled: options.enabled, userEnabled, safetyLimits: PEKI_SIMULATION_SAFETY_LIMITS,
  };
  if (!state) {
    return { ...base, outcome: "no_plan", reasonKey: "No saved training plan is available.", proposals: [], dataBasis: null, blockers: [...blockers, "no_plan"] };
  }
  // Deep copy; the switch is turned on only in this local copy.
  const copy = JSON.parse(JSON.stringify(state)) as SavedPekiState;
  copy.plan.profile.automaticAdaptationEnabled = true;
  const analysis = analyzePekiTraining(activities, copy.plan, generatedAt);
  const paces = recommendPekiPaces(copy.plan.profile, activities, copy.plan, generatedAt);
  const preview = previewPekiAdaptations(activities, analysis, paces, copy.plan, generatedAt);
  const counts = analysis.exclusionCounts;
  if (counts.unresolved_duplicate || counts.possible_same_run) blockers.push("unresolved_duplicates");
  if (analysis.contextOnlyRunCount > 0) blockers.push("unconfirmed_or_partial_runs");
  if ((counts.invalid_data ?? 0) + (counts.implausible_pace ?? 0) + (counts.rejected_or_demo ?? 0) > 0) blockers.push("invalid_runs");
  if (analysis.duplicateInputCount > 0) blockers.push("repeated_entries");
  if (analysis.trustedRunCount < 4) blockers.push("too_few_runs");
  if (analysis.dataQuality.weeklyLoad !== "trusted") blockers.push("weekly_load_not_reliable");
  const proposals = preview.proposals.map((item, index): PekiSimulationProposal => ({
    action: item.action, targetWorkoutId: item.targetWorkoutId, workoutTitle: item.workoutTitle,
    before: item.before, after: item.after, reasonKey: item.reasonKey, confidence: item.confidence,
    dataBasisKeys: item.dataBasisKeys, heuristicKeys: item.heuristicKeys,
    localGuardCheck: preparePekiAppliedState(copy, item, generatedAt) ? "passed" : "rejected",
    firstInOrder: index === 0,
  }));
  return {
    ...base,
    outcome: preview.status,
    reasonKey: preview.reasonKey,
    proposals,
    dataBasis: {
      windowStart: analysis.windowStart, windowEnd: analysis.windowEnd,
      trustedRunCount: analysis.trustedRunCount, contextOnlyRunCount: analysis.contextOnlyRunCount,
      unusableRunCount: analysis.unusableRunCount, duplicateInputCount: analysis.duplicateInputCount,
      activeWeekCount: analysis.activeWeekCount, exclusionCounts: analysis.exclusionCounts,
      latestRunDate: analysis.dataQuality.latestRunDate, weeklyLoad: analysis.dataQuality.weeklyLoad,
      paceStatus: paces.status,
    },
    blockers,
  };
}
