import type { PekiPaceRecommendations } from "./pekiPace";
import { formatLocaleDate, formatLocaleNumber, t, tFormat, tSafe } from "./i18n";
import { formatPaceSeconds, paceRequirements, type PaceRequirement } from "./pekiDisplay";

type Props = { result: PekiPaceRecommendations };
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
const requirementLabels: Record<PaceRequirement["key"], string> = {
  benchmark: "Most recent dated race or test result: 1.5 km to half marathon, at most 60 days old",
  history: "At least 4 confirmed runs across 3 weeks, one of them in the last 21 days",
  load: "Recorded and reported weekly running volume broadly match",
  recovery: "No recent pain or very high fatigue in workout feedback",
};
/** Only warnings that change how a runner uses the numbers stay visible; model caveats live in the methodology. */
const visibleWarnings = new Set(["goal-is-faster-than-current-same-distance-performance", "goal-distance-not-matched-to-performance-anchor", "other-sport-load-is-not-converted-to-running-load"]);

export function PekiTrainingPaces({ result }: Props) {
  const estimated = result.status === "estimated";
  const zones = result.zones.filter((zone) => zone.pace);
  return <section className="peki-pace-panel" data-testid="peki-training-paces" aria-labelledby="peki-paces-title">
    <div className="peki-builder-head">
      <div><div className="eyebrow">{t("TRAINING PACE ZONES")}</div><h3 id="peki-paces-title">{t("Individual training paces")}</h3></div>
      <span className="peki-step-chip">{t(estimated ? "Pace quality estimated" : "Effort-based guidance")}</span>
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
      <p>{tSafe(reasonLabels[result.reason] ?? "Recent running history is insufficient")} · {t("Until then, every run uses RPE and the talk test.")}</p>
      <ul className="peki-checklist" aria-label={t("What PEKI needs for pace ranges")}>
        {paceRequirements(result).map((item) => <li key={item.key} className={item.met === true ? "is-met" : item.met === false ? "is-missing" : "is-pending"}>
          <span aria-hidden="true">{item.met === true ? "✓" : item.met === false ? "✗" : "…"}</span>
          <span>{tSafe(requirementLabels[item.key])}</span>
          <small>{t(item.met === true ? "Met" : item.met === false ? "Missing" : "Checked once a result is saved")}</small>
        </li>)}
      </ul>
      {result.recentRunCount > 0 && <small className="peki-muted">{tFormat("Recent running history: {count} confirmed runs across {weeks} weeks", { count: result.recentRunCount, weeks: result.recentRunWeeks })}</small>}
    </>}
    {result.warnings.filter((warning) => visibleWarnings.has(warning)).map((warning) => <small className="peki-muted" key={warning}>{tSafe(paceWarningLabels[warning])}</small>)}
  </section>;
}
