import type { Activity } from "./domain";
import type { PekiPlan, PekiProfile } from "./pekiEngine";
import { recommendPekiPaces } from "./pekiPace";
import { formatLocaleDate, formatLocaleNumber, t, tFormat, tSafe } from "./i18n";

type Props = { activities: Activity[]; profile?: PekiProfile | null; plan?: PekiPlan | null };
const zoneLabels: Record<string, string> = {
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
const warningLabels: Record<string, string> = {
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
function pace(value: number) {
  const whole = Math.round(value);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

export function PekiTrainingPaces({ activities, profile, plan }: Props) {
  const result = recommendPekiPaces(profile, activities, plan);
  return <section className="peki-pace-panel" data-testid="peki-training-paces" aria-labelledby="peki-paces-title">
    <div className="peki-builder-head">
      <div><div className="eyebrow">{t("TRAINING PACE ZONES")}</div><h3 id="peki-paces-title">{t("Individual training paces")}</h3></div>
      <span className="peki-step-chip">{t(result.status === "estimated" ? "Pace quality estimated" : "Effort-based guidance")}</span>
    </div>
    <p>{tSafe(reasonLabels[result.reason] ?? "Recent running history is insufficient")}</p>
    {result.performance && <p>{t("Performance result is self-reported; review its accuracy.")} · {formatLocaleNumber(result.performance.distanceKm, { maximumFractionDigits: 2 })} km · {formatLocaleNumber(result.performance.timeMinutes, { maximumFractionDigits: 1 })} {tSafe("min")} · {formatLocaleDate(result.performance.date + "T12:00:00Z", { day: "numeric", month: "short", year: "numeric" })}</p>}
    <dl className="peki-analysis-paces">{result.zones.map((zone) => <div key={zone.id}>
      <dt>{tSafe(zoneLabels[zone.id] ?? "Training pace zones")}</dt>
      <dd><strong>{zone.pace ? `${pace(zone.pace.minSecondsPerKm)}–${pace(zone.pace.maxSecondsPerKm)} ${t("min/km")}` : t("No pace target available.")}</strong>
        <span>{tSafe(zone.effortKey)}</span>
        <small>{tSafe(zone.basisKey)} · {t(zone.quality === "estimated" ? "Pace quality estimated" : "Pace quality context only")}</small>
      </dd>
    </div>)}</dl>
    {(result.recentRunCount > 0 || result.otherSportSessions14d > 0) && <p>{tFormat("Recent running history: {count} confirmed runs across {weeks} weeks", { count: result.recentRunCount, weeks: result.recentRunWeeks })}{result.recentWeeklyKm !== null ? ` · ${t("Recent weekly running distance")}: ${formatLocaleNumber(result.recentWeeklyKm, { maximumFractionDigits: 1 })} km` : ""}{result.otherSportSessions14d ? ` · ${tFormat("Other sport sessions in the last 14 days: {count}", { count: result.otherSportSessions14d })}` : ""}</p>}
    <details>
      <summary>{t("Method, uncertainty and linked evidence")}</summary>
      <p>{t("Sample-based model; use as a guide, not a guarantee.")} {t(result.status === "estimated" ? "Estimated pace guidance" : "Effort-based guidance")}.</p>
      <p>{t(result.method.name === "Daniels/Gilbert VDOT pace model (estimated)" ? "VDOT training-pace evaluation (2018)" : "Sample-based model; use as a guide, not a guarantee.")} · {tFormat("Evidence grade {grade}", { grade: result.method.evidenceGrade })}</p>
      <a href={result.method.sourceUrl} target="_blank" rel="noreferrer">{result.method.sourceTitle} ↗</a>
      {result.warnings.length > 0 && <ul>{result.warnings.map((warning) => <li key={warning}>{tSafe(warningLabels[warning] ?? "Sample-based model; use as a guide, not a guarantee.")}</li>)}</ul>}
      <p>{t("No individual lactate threshold or heart-rate zone is inferred. Missing sleep, HRV, resting heart rate or wearable VO₂max is not treated as a negative finding.")}</p>
    </details>
  </section>;
}
