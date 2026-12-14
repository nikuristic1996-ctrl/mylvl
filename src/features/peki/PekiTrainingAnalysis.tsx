import type { SavedPekiState } from "../../../shared/domain/peki/pekiState.ts";
import type { Activity } from "../../../shared/domain/activity/activity.ts";
import type { PekiPlan } from "../../../shared/domain/peki/pekiEngine.ts";
import type { PekiTrainingAnalysis as Analysis, PekiRunLogEntry, TrendDirection } from "../../../shared/domain/peki/pekiAnalysis.ts";
import type { PekiRunExclusion } from "../../../shared/domain/peki/pekiRunEligibility.ts";
import type { ObservedPaceResult } from "../../../shared/domain/peki/pekiObservedPace.ts";
import type { PekiPaceRecommendations } from "../../../shared/domain/peki/pekiPace.ts";
import { formatLocaleDate, formatLocaleNumber, t, tFormat, tSafe } from "../../i18n/i18n";
import { PekiTrainingPaces } from "./PekiTrainingPaces";
import { PekiRaceForecastPanel } from "./PekiRaceForecastPanel";
import { PekiAdaptivePreview } from "./PekiAdaptivePreview";
import { PekiBenchmarkForm } from "./PekiBenchmarkForm";
import type { SessionScope } from "../../state/sessionScope.ts";

type Props = {
  activities: Activity[]; plan?: PekiPlan | null;
  analysis: Analysis; paces: PekiPaceRecommendations; observed: ObservedPaceResult; today: string;
  scope: SessionScope; state?: SavedPekiState | null;
  onPersist?: (next: SavedPekiState) => Promise<void>;
  onStateUpdated?: (next: SavedPekiState) => void;
  /** Phase 8.2: the CP page renders the adaptive coach in its main view; the analysis then omits it. */
  includeAdaptive?: boolean;
};
export const exclusionLabels: Record<PekiRunExclusion, string> = {
  rejected_or_demo: "Rejected or demo entry",
  invalid_data: "Incomplete or implausible data",
  implausible_pace: "Pace outside the supported range",
  unresolved_duplicate: "Possible duplicate, not yet confirmed",
  possible_same_run: "Resembles another run on the same day (counted once, not confirmed)",
  repeated_entry: "Same record listed twice",
  partial_record: "Garmin record incomplete",
  unconfirmed: "Origin not confirmed",
};
const originLabels: Record<PekiRunLogEntry["origin"], string> = { garmin: "Garmin", screenshot: "Screenshot", manual: "Manual", other: "Other" };
const number = (value: number, digits = 1) => formatLocaleNumber(value, { maximumFractionDigits: digits });
const date = (value: string) => formatLocaleDate(value + "T12:00:00.000Z", { day: "numeric", month: "short" });
function trendWord(direction: TrendDirection, pace: boolean) {
  if (direction === "insufficient") return t("not enough data");
  if (direction === "stable") return t("unchanged");
  return pace ? t(direction === "up" ? "slower" : "faster") : t(direction === "up" ? "higher" : "lower");
}

export function PekiTrainingAnalysis({ activities, plan, analysis, paces, observed, today, scope, state, onPersist, onStateUpdated, includeAdaptive = true }: Props) {
  const maxKm = Math.max(1, analysis.currentWeek.distanceKm ?? 0, ...analysis.weeks.map((week) => week.distanceKm ?? 0));
  const usedCount = analysis.runLog.filter((entry) => entry.used).length;
  const excludedCount = analysis.runLog.length - usedCount;
  const trend = (label: string, value: { direction: TrendDirection; changePercent: number | null }, pace = false) =>
    <span>{label}: <b>{trendWord(value.direction, pace)}{value.changePercent !== null && value.direction !== "insufficient" ? ` (${number(value.changePercent)} %)` : ""}</b></span>;
  return <section className="panel peki-box peki-analysis" aria-labelledby="peki-analysis-title" data-testid="peki-training-analysis">
    <div className="peki-builder-head">
      <div><div className="eyebrow">{t("TRAINING ANALYSIS")}</div><h2 id="peki-analysis-title">{t("Paces, forecast and recorded training")}</h2></div>
    </div>
    <PekiTrainingPaces result={paces} observed={observed} />
    <PekiRaceForecastPanel profile={plan?.profile ?? null} analysis={analysis} scope={scope}>
      {state && onPersist ? <PekiBenchmarkForm state={state} onPersist={onPersist} today={today} /> : null}
    </PekiRaceForecastPanel>
    {includeAdaptive ? <PekiAdaptivePreview activities={activities} analysis={analysis} plan={plan} scope={scope} state={state} onPersist={onPersist} onStateUpdated={onStateUpdated} /> : null}
    <div className="peki-analysis-compact">
      <h3>{t("Recorded running · last 8 weeks")}</h3>
      <div className="peki-kpis" aria-label={t("Data quality summary")} data-testid="peki-history-kpis">
        <div><strong>{analysis.trustedRunCount}</strong><span>{t("Usable runs")}</span></div>
        <div><strong>{excludedCount}</strong><span>{t("Excluded")}</span></div>
        <div><strong>{analysis.activeWeekCount}/8</strong><span>{t("Active weeks")}</span></div>
        <div><strong>{analysis.longestRecordedRun ? `${number(analysis.longestRecordedRun.distanceKm)} km` : "–"}</strong><span>{t("Longest trusted run · last 6 weeks")}</span></div>
      </div>
      <ul className="peki-week-bars" aria-label={t("Calculated weekly running distance")}>{analysis.weeks.map((week) => <li key={week.startsOn}>
        <span>{date(week.startsOn)}</span>
        <div className="peki-week-bar"><span style={{ width: `${Math.round(((week.distanceKm ?? 0) / maxKm) * 100)}%` }} /></div>
        <strong>{week.distanceKm === null ? "–" : `${number(week.distanceKm)} km`}<small> · {week.runCount}×</small></strong>
      </li>)}
        <li className="peki-week-current" data-testid="peki-current-week">
          <span>{t("This week")}</span>
          <div className="peki-week-bar"><span style={{ width: `${Math.round(((analysis.currentWeek.distanceKm ?? 0) / maxKm) * 100)}%` }} /></div>
          <strong>{analysis.currentWeek.distanceKm === null ? "–" : `${number(analysis.currentWeek.distanceKm)} km`}<small> · {analysis.currentWeek.runCount}×</small></strong>
        </li>
      </ul>
      <small className="peki-muted">{t("The current week is shown separately and not counted in the eight completed weeks.")}</small>
      {analysis.runLog.length > 0 ? <details className="peki-run-log" data-testid="peki-run-log">
        <summary>{excludedCount > 0 ? tFormat("Runs used and excluded ({used} / {excluded})", { used: usedCount, excluded: excludedCount }) : tFormat("Runs used ({used})", { used: usedCount })}</summary>
        {excludedCount > 0 ? <ul className="peki-exclusion-counts">{Object.entries(analysis.exclusionCounts).map(([reason, count]) =>
          <li key={reason}>{tSafe(exclusionLabels[reason as PekiRunExclusion])}: <b>{count}</b></li>)}</ul> : null}
        <ul className="peki-run-log-list">{analysis.runLog.map((entry, index) => <li key={entry.id + ":" + index} className={entry.used ? "is-used" : "is-excluded"}>
          <span>{entry.date ? date(entry.date) : "–"}</span>
          <span>{entry.distanceKm === null ? "–" : `${number(entry.distanceKm, 2)} km`}</span>
          <span>{tSafe(originLabels[entry.origin])}</span>
          <span>{entry.used ? t("Used") : tSafe(exclusionLabels[entry.reason ?? "unconfirmed"])}{entry.matchedWith ? ` · ${t("counted as")} ${tSafe(originLabels[entry.matchedWith.origin])}${entry.matchedWith.distanceKm === null ? "" : ` ${number(entry.matchedWith.distanceKm, 2)} km`}` : ""}</span>
        </li>)}</ul>
      </details> : null}
      <p className="peki-trend-row">
        {trend(t("Calculated weekly distance"), analysis.weeklyVolumeTrend)}
        {trend(t("Calculated pace from distance and duration"), analysis.calculatedPaceTrend, true)}
        {trend(t("Long-run distance"), analysis.longRunTrend)}
      </p>
      <div className="peki-kpis peki-kpis-small">
        {analysis.planCheckIn ? <>
          <div><strong>{analysis.planCheckIn.completed}</strong><span>{t("Completed")}</span></div>
          <div><strong>{analysis.planCheckIn.missed}</strong><span>{t("Marked missed")}</span></div>
        </> : null}
        <div><strong>{analysis.feedback.medianRpe === null ? "–" : `${number(analysis.feedback.medianRpe)}/10`}</strong><span>{t("Median reported RPE")}</span></div>
        <div className={analysis.feedback.painReports > 0 ? "is-alert" : undefined}><strong>{analysis.feedback.painReports}</strong><span>{t("Pain reports")}</span></div>
        <div className={analysis.feedback.veryTiredReports > 0 ? "is-alert" : undefined}><strong>{analysis.feedback.veryTiredReports}</strong><span>{t("Very tired reports")}</span></div>
      </div>
      {analysis.goal ? <small className="peki-muted">{tFormat("{distance} km · {days} days remaining", { distance: number(analysis.goal.distanceKm), days: analysis.goal.daysRemaining })}</small> : null}
    </div>
  </section>;
}
