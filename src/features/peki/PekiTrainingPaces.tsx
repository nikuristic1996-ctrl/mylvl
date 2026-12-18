import type { PekiPaceRecommendations } from "../../../shared/domain/peki/pekiPace.ts";
import type { ObservedPaceResult } from "../../../shared/domain/peki/pekiObservedPace.ts";
import { CpInfo } from "../../components/cp/ui";
import { formatLocaleDate, formatLocaleNumber, t, tFormat, tSafe } from "../../i18n/i18n";
import { formatPaceSeconds, paceRequirements, type PaceRequirement } from "./pekiDisplay";

type Props = { result: PekiPaceRecommendations; observed?: ObservedPaceResult | null };
const observedReasonLabels: Record<ObservedPaceResult["reason"], string> = {
  ready: "Observed in your easy runs",
  too_few_runs: "Too few suitable easy runs for an observed range",
  too_few_weeks: "Easy runs must cover at least 3 weeks",
  no_recent_run: "No suitable run in the last 21 days",
  recovery_signal: "Recent pain or high fatigue was reported",
};
export const zoneLabels: Record<string, string> = {
  recovery: "Training zone recovery", easy: "Training zone easy", long: "Training zone long", steady: "Training zone steady",
  tempo: "Training zone tempo", interval: "Training zone intervals", race: "Training zone race",
};
const reasonLabels: Record<string, string> = {
  missing_performance: "Race or test result missing",
  missing_performance_date: "Performance date required",
  old_performance: "Performance result is too old",
  invalid_performance: "Performance result is invalid or implausible",
  insufficient_recent_history: "Recent running history is insufficient",
  conflicting_load: "Recorded and reported training volume conflict",
  recent_recovery_signal: "Recent pain or high fatigue was reported",
  ready: "Estimated pace guidance",
};
export const paceWarningLabels: Record<string, string> = {
  "vdot-is-a-model-score-not-measured-vo2max": "Estimated VDOT model score; not measured VO₂max.",
  "pace-bands-are-estimates-use-effort-and-conditions": "Pace bands are estimates; effort and conditions still matter.",
  "other-sport-load-is-not-converted-to-running-load": "Other sport load is not converted to running load.",
  "goal-is-faster-than-current-same-distance-performance": "Goal is faster than current performance.",
  "goal-distance-not-matched-to-performance-anchor": "Goal distance does not match the performance result.",
  "goal-is-faster-than-model-equivalent": "Goal is faster than the model equivalent of your current result.",
  "performance-references-conflict": "Your results point to different fitness levels; the more conservative one is used.",
  "race-pace-equivalent-assumes-distance-specific-endurance": "Race pace for a longer event assumes matching endurance; treat it as a range and go by effort.",
  "race-or-test-result-missing": "Race or test result missing",
  "performance-date-required": "Performance date required",
  "performance-result-is-stale": "Performance result is too old",
  "performance-date-is-in-future": "Performance result is invalid or implausible",
  "performance-distance-time-outside-supported-range": "Performance result is invalid or implausible",
  "need-four-confirmed-runs-across-three-weeks-and-a-recent-run": "Recent running history is insufficient",
  "profile-and-recent-running-volume-conflict": "Recorded and reported training volume conflict",
  "recent-pain-or-high-fatigue-feedback": "Recent pain or high fatigue was reported",
  "performance-model-outside-supported-range": "Performance result is invalid or implausible",
};
/** Phase 8.4d: short checklist labels; every threshold of the requirement stays in the label. */
const requirementLabels: Record<PaceRequirement["key"], string> = {
  benchmark: "Race or test result, 1.5 km–half marathon, max. 60 days",
  history: "4 confirmed runs in 3 weeks, 1 in the last 21 days",
  load: "Recorded ≈ reported weekly volume",
  recovery: "No recent pain or very high fatigue",
};
/** Only warnings that change how a runner uses the numbers stay visible; model caveats live in the methodology. */
const visibleWarnings = new Set(["goal-is-faster-than-current-same-distance-performance", "goal-distance-not-matched-to-performance-anchor", "other-sport-load-is-not-converted-to-running-load",
  "goal-is-faster-than-model-equivalent", "performance-references-conflict", "race-pace-equivalent-assumes-distance-specific-endurance"]);

export function PekiTrainingPaces({ result, observed }: Props) {
  const estimated = result.status === "estimated";
  const tier = estimated ? 3 : observed?.status === "observed" ? 2 : 1;
  const zones = result.zones.filter((zone) => zone.pace);
  return <section className="peki-pace-panel" data-testid="peki-training-paces" aria-labelledby="peki-paces-title">
    <div className="peki-area-head">
      <h3 id="peki-paces-title">{t("Individual training paces")}</h3>
      <span className="peki-step-chip" data-testid="peki-pace-tier">{t(tier === 3 ? "Pace quality estimated" : tier === 2 ? "Observed paces" : "Effort-based guidance")}</span>
    </div>
    {estimated ? <>
      <table className="peki-compact-table">
        <thead><tr><th scope="col">{t("Zone")}</th><th scope="col">{t("min/km")}</th><th scope="col">{t("Effort")}</th></tr></thead>
        <tbody>{zones.map((zone) => <tr key={zone.id}>
          <th scope="row">{tSafe(zoneLabels[zone.id] ?? "Training pace zones")}</th>
          <td><strong>{formatPaceSeconds(zone.pace!.minSecondsPerKm)}–{formatPaceSeconds(zone.pace!.maxSecondsPerKm)}</strong></td>
          <td>{tSafe(zone.effortKey)}</td>
        </tr>)}</tbody>
      </table>
      {result.performance && <small className="peki-muted">{t("Based on")}: {formatLocaleNumber(result.performance.distanceKm, { maximumFractionDigits: 2 })} km · {formatLocaleNumber(result.performance.timeMinutes, { maximumFractionDigits: 1 })} {tSafe("min")} · {formatLocaleDate(result.performance.date + "T12:00:00Z", { day: "numeric", month: "short", year: "numeric" })} · {t("Self-reported")}</small>}
      <small className="peki-muted">{t("Pace bands are estimates; effort and conditions still matter.")}</small>
    </> : <>
      {tier === 2 && observed ? <div data-testid="peki-observed-paces">
        <table className="peki-compact-table">
          <thead><tr><th scope="col">{t("Zone")}</th><th scope="col">{t("min/km")}</th><th scope="col">{t("Basis")}</th></tr></thead>
          <tbody>
            {([["easy", observed.easy, "Needs runs linked to planned easy workouts"], ["long", observed.long, "Too few long runs"]] as const).map(([id, range, missing]) => <tr key={id}>
              <th scope="row">{tSafe(zoneLabels[id])}</th>
              <td>{range ? <strong>{formatPaceSeconds(range.band.minSecondsPerKm)}–{formatPaceSeconds(range.band.maxSecondsPerKm)}</strong> : <span className="peki-muted">{t("RPE")}</span>}</td>
              <td>{range ? tFormat("{count} runs observed", { count: range.runCount }) : t(missing)}</td>
            </tr>)}
            {observed.general ? <tr data-testid="peki-observed-general">
              <th scope="row">{t("General running pace")}</th>
              <td><span>{formatPaceSeconds(observed.general.band.minSecondsPerKm)}–{formatPaceSeconds(observed.general.band.maxSecondsPerKm)}</span></td>
              <td>{tFormat("{count} runs observed", { count: observed.general.runCount })} · {t("not a target")}</td>
            </tr> : null}
            <tr><th scope="row">{t("Tempo and intervals")}</th><td><span className="peki-muted">{t("RPE")}</span></td><td>{t("Needs a race or test result")}</td></tr>
          </tbody>
        </table>
        <div className="peki-pace-note"><small className="peki-muted">{t("Observed, not a target. Effort and the talk test stay in charge.")}</small>
          <CpInfo label={t("How observed paces work")}><p>{t("Easy range only from runs linked to planned easy workouts; other runs are shown as general running pace without an intensity. Observed, not a target. Effort and the talk test stay in charge.")}</p></CpInfo></div>
      </div> : <p className="peki-pace-fallback">{tSafe(reasonLabels[result.reason] ?? "Recent running history is insufficient")} · {t("Until then, every run uses RPE and the talk test.")}</p>}
      {tier === 1 && observed && observed.reason !== "ready" && observed.suitableRunCount > 0 ? <small className="peki-muted">{tSafe(observedReasonLabels[observed.reason])}</small> : null}
      <details className="peki-pace-requirements" open={tier === 1}><summary>{t("What PEKI needs for calculated target paces")} <span className="cp-pill">{paceRequirements(result).filter((item) => item.met === true).length}/{paceRequirements(result).length}</span></summary>
      <ul className="peki-checklist" aria-label={t("What PEKI needs for pace ranges")}>
        {paceRequirements(result).map((item) => <li key={item.key} className={item.met === true ? "is-met" : item.met === false ? "is-missing" : "is-pending"}>
          <span aria-hidden="true">{item.met === true ? "✓" : item.met === false ? "✗" : "…"}</span>
          <span>{tSafe(requirementLabels[item.key])}</span>
          <small className={item.met === null ? undefined : "sr-only"}>{t(item.met === true ? "Met" : item.met === false ? "Missing" : "Checked once a result is saved")}</small>
        </li>)}
      </ul></details>
      {result.recentRunCount > 0 && <small className="peki-muted">{tFormat("Recent running history: {count} confirmed runs across {weeks} weeks", { count: result.recentRunCount, weeks: result.recentRunWeeks })}</small>}
    </>}
    {result.warnings.filter((warning) => visibleWarnings.has(warning)).map((warning) => <small className="peki-muted" key={warning}>{tSafe(paceWarningLabels[warning])}</small>)}
  </section>;
}
