import { useEffect, useRef, useState } from "react";
import type { PekiSimulationResult } from "../../../shared/domain/peki/pekiSimulation.ts";
import { formatLocaleDate, formatLocaleNumber, t, tFormat, tSafe } from "../../i18n/i18n";
import { supabase } from "../../services/supabase";
import { invokeForScope, isCurrentSessionScope, type SessionScope } from "../../state/sessionScope.ts";
import { displayPlannedKm, formatKm } from "./pekiDisplay";
import { exclusionLabels } from "./PekiTrainingAnalysis";
import type { PekiRunExclusion } from "../../../shared/domain/peki/pekiRunEligibility.ts";

const blockerLabels: Record<PekiSimulationResult["blockers"][number], string> = {
  server_release_off: "Server release is off (simulation only)",
  personal_setting_off: "Your setting is off (simulation only)",
  no_plan: "No saved training plan",
  unresolved_duplicates: "Unconfirmed possible duplicates",
  unconfirmed_or_partial_runs: "Unconfirmed or incomplete runs",
  invalid_runs: "Runs with invalid data",
  repeated_entries: "Records listed twice",
  too_few_runs: "Fewer than 4 usable runs",
  weekly_load_not_reliable: "Weekly load not reliable yet",
};
const limitLabels: Record<string, string> = {
  completed_sessions_unchanged: "Completed sessions are never changed",
  past_and_today_unchanged: "Past sessions and today stay unchanged",
  no_change_in_taper_or_race_week: "No changes in taper or race week",
  reduction_at_most_15_percent: "Reductions of at most 15 %",
  pain_hold_at_most_20_percent: "Pain-related reduction of at most 20 %",
  progression_at_most_3_percent_or_half_km: "Long-run increase of at most 3 % or 0.5 km",
  missed_volume_not_made_up: "Missed distance is never made up",
  no_progression_within_28_days_of_race: "No progression in the last 28 days before the race",
  one_change_per_evaluation: "At most one change per review",
  plan_snapshot_check_before_write: "The plan is re-checked right before any change",
  idempotent_change_key: "Each change can only be applied once",
  undo_available: "Every automatic change can be undone",
};
const snapshot = (value: { date: string; distanceKm: number; durationMinutes?: number }) =>
  formatLocaleDate(value.date + "T12:00:00.000Z", { day: "numeric", month: "short" }) + " · " +
  (value.distanceKm > 0 ? formatKm(displayPlannedKm(value.distanceKm)) : value.durationMinutes ? formatLocaleNumber(value.durationMinutes, { maximumFractionDigits: 0 }) + " " + t("min") : t("Rest"));

/**
 * Calls the read-only `preview` action of peki-adaptive. Nothing is saved or changed. The call is sent with the
 * token of the sign-in that started it; a result of an older sign-in is dropped.
 */
export function PekiServerSimulation({ scope }: { scope: SessionScope }) {
  const [view, setView] = useState<{ generation: number; result: PekiSimulationResult | null; state: "idle" | "loading" | "error" }>(
    () => ({ generation: scope.generation, result: null, state: "idle" }));
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  // Only the current sign-in's simulation is shown, already on the first render after a switch.
  const { result, state } = view.generation === scope.generation ? view : { result: null, state: "idle" as const };
  async function run() {
    if (!supabase || state === "loading") return;
    const owner = scope;
    const show = (next: Omit<typeof view, "generation">) => {
      if (mounted.current && isCurrentSessionScope(owner)) setView({ generation: owner.generation, ...next });
    };
    show({ result, state: "loading" });
    try {
      const response = await invokeForScope(owner, "peki-adaptive", { action: "preview" });
      if (response.error || response.data?.status !== "simulated" || response.data?.readOnly !== true || response.data?.applied !== false) { show({ result, state: "error" }); return; }
      show({ result: response.data as PekiSimulationResult, state: "idle" });
    } catch {
      // SessionChangedError: `show` ignores the old sign-in; any other failure shows the error state.
      show({ result, state: "error" });
    }
  }
  return <details className="peki-server-simulation" data-testid="peki-server-simulation">
    <summary>{t("Simulation of the automatic review")}</summary>
    <p className="peki-muted">{t("Calculates in memory what the automatic review would propose with your current data. Nothing is saved or changed.")}</p>
    <button type="button" className="secondary-button" onClick={() => void run()} disabled={state === "loading"}>{t(state === "loading" ? "Simulating…" : "Run simulation")}</button>
    {state === "error" ? <p role="status">{t("The simulation is unavailable right now.")}</p> : null}
    {result ? <div className="peki-simulation-result" role="status">
      <p><b>{tSafe(result.reasonKey)}</b></p>
      <ul className="peki-simulation-status" data-testid="peki-simulation-status">
        <li>{t("In-memory simulation: nothing was saved")}</li>
        <li>{t("Server release (live switch)")}: {t(result.enabled ? "On" : "Off")} · {t("Your setting")}: {t(result.userEnabled ? "On" : "Off")}</li>
        <li>{t("Database: no change applied")}</li>
      </ul>
      {result.dataBasis ? <small className="peki-muted">{tFormat("Data basis: {runs} usable runs · {weeks}/8 active weeks", { runs: result.dataBasis.trustedRunCount, weeks: result.dataBasis.activeWeekCount })}
        {Object.entries(result.dataBasis.exclusionCounts).map(([reason, count]) => ` · ${tSafe(exclusionLabels[reason as PekiRunExclusion])}: ${count}`).join("")}</small> : null}
      {result.proposals.length ? <ul className="peki-simulation-proposals">{result.proposals.map((item) => <li key={item.targetWorkoutId + item.action}>
        <strong>{snapshot(item.before)} → {snapshot(item.after)}</strong>
        <span>{tSafe(item.reasonKey)}</span>
        <small>{t(item.localGuardCheck === "passed" ? "Local safety check passed" : "Local safety check rejected")} ({t("live switch, re-check and database step not run")}){item.firstInOrder ? "" : " · " + t("Only the first proposal is considered per review")}</small>
      </li>)}</ul> : null}
      {result.blockers.length ? <p><small>{t("Prerequisites")}: {result.blockers.map((key) => tSafe(blockerLabels[key])).join(" · ")}</small></p> : null}
      <details><summary>{t("Safety limits")}</summary><ul>{result.safetyLimits.map((key) => <li key={key}>{tSafe(limitLabels[key])}</li>)}</ul></details>
    </div> : null}
  </details>;
}
