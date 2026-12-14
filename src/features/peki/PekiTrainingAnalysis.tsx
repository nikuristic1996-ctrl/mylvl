import type { PekiTrainingAnalysis as Analysis, PekiRunLogEntry, TrendDirection } from "../../../shared/domain/peki/pekiAnalysis.ts";
import type { PekiRunExclusion } from "../../../shared/domain/peki/pekiRunEligibility.ts";
import type { ObservedPaceResult } from "../../../shared/domain/peki/pekiObservedPace.ts";
import type { PekiPaceRecommendations } from "../../../shared/domain/peki/pekiPace.ts";
import { CpInfo } from "../../components/cp/ui";
import { formatLocaleDate, formatLocaleNumber, t, tFormat, tSafe } from "../../i18n/i18n";
import { PekiTrainingPaces } from "./PekiTrainingPaces";

/** Phase 8.4b: the training analysis area. Race forecasts and the adaptive coach are separate CP areas. */
type Props = { analysis: Analysis; paces: PekiPaceRecommendations; observed: ObservedPaceResult };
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
const trendArrow: Record<TrendDirection, string> = { up: "↑", down: "↓", stable: "→", insufficient: "–" };

/**
 * Phase 8.4d: figures and bars first. How runs are counted and what the trends mean sit behind an info icon;
 * the run log keeps every used and excluded run with its reason.
 */
export function PekiTrainingAnalysis({ analysis, paces, observed }: Props) {
  const maxKm = Math.max(1, analysis.currentWeek.distanceKm ?? 0, ...analysis.weeks.map((week) => week.distanceKm ?? 0));
  const usedCount = analysis.runLog.filter((entry) => entry.used).length;
  const excludedCount = analysis.runLog.length - usedCount;
  const trend = (label: string, value: { direction: TrendDirection; changePercent: number | null }, pace = false) =>
    <li className={"is-" + value.direction}><small>{label}</small><b><span aria-hidden="true">{trendArrow[value.direction]} </span>{trendWord(value.direction, pace)}{value.changePercent !== null && value.direction !== "insufficient" ? ` · ${number(value.changePercent)} %` : ""}</b></li>;
  return <section className="panel peki-box peki-analysis" aria-labelledby="peki-analysis-title" data-testid="peki-training-analysis">
    <div className="peki-area-head">
      <h2 id="peki-analysis-title">{t("Recorded running · last 8 weeks")}</h2>
      <CpInfo label={t("How runs are counted")}>
        <p>{t("Only confirmed runs count. Unconfirmed, incomplete or possibly duplicated records are excluded; the run log lists each one with its reason.")}</p>
        <p>{t("The current week is shown separately and not counted in the eight completed weeks.")}</p>
        <p>{t("Trends compare the calculated weekly distance, the pace calculated from distance and duration, and the long-run distance.")}</p>
      </CpInfo>
    </div>
    <div className="peki-analysis-compact">
      <div className="peki-kpis is-four" aria-label={t("Data quality summary")} data-testid="peki-history-kpis">
        <div><strong>{analysis.trustedRunCount}</strong><span>{t("Usable runs")}</span></div>
        <div className={excludedCount > 0 ? "is-muted" : undefined}><strong>{excludedCount}</strong><span>{t("Excluded")}</span></div>
        <div><strong>{analysis.activeWeekCount}/8</strong><span>{t("Active weeks")}</span></div>
        <div><strong>{analysis.longestRecordedRun ? `${number(analysis.longestRecordedRun.distanceKm)} km` : "–"}</strong><span>{t("Longest run · 6 weeks")}</span></div>
      </div>
      <ul className="peki-week-bars" aria-label={t("Calculated weekly running distance")}>{analysis.weeks.map((week) => <li key={week.startsOn} className={week.distanceKm === null ? "is-empty" : undefined}>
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
      <ul className="peki-trend-row" aria-label={t("Trends")}>
        {trend(t("Weekly distance"), analysis.weeklyVolumeTrend)}
        {trend(t("Calculated pace"), analysis.calculatedPaceTrend, true)}
        {trend(t("Long runs"), analysis.longRunTrend)}
      </ul>
      <div className="peki-kpis peki-kpis-small" aria-label={t("Plan and feedback")}>
        {analysis.planCheckIn ? <>
          <div><strong>{analysis.planCheckIn.completed}</strong><span>{t("Completed")}</span></div>
          <div><strong>{analysis.planCheckIn.missed}</strong><span>{t("Marked missed")}</span></div>
        </> : null}
        <div><strong>{analysis.feedback.medianRpe === null ? "–" : `${number(analysis.feedback.medianRpe)}/10`}</strong><span>{t("Median RPE")}</span></div>
        <div className={analysis.feedback.painReports > 0 ? "is-alert" : undefined}><strong>{analysis.feedback.painReports}</strong><span>{t("Pain reports")}</span></div>
        <div className={analysis.feedback.veryTiredReports > 0 ? "is-alert" : undefined}><strong>{analysis.feedback.veryTiredReports}</strong><span>{t("Very tired")}</span></div>
      </div>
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
    </div>
    <PekiTrainingPaces result={paces} observed={observed} />
  </section>;
}
