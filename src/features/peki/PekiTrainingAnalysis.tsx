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
 * Phase 9.5f: figures first, then the weekly distance as a chart with the number of runs per week, the trends and the
 * plan feedback in one line. Without usable runs one empty state replaces the figures (no empty bars, no zero tiles);
 * a week without runs shows "–", never 0 km. How runs are counted sits behind an info icon; the run log keeps every
 * used and excluded run with its reason. All values come unchanged from the existing training analysis.
 */
export function PekiTrainingAnalysis({ analysis, paces, observed }: Props) {
  const usedCount = analysis.runLog.filter((entry) => entry.used).length;
  const excludedCount = analysis.runLog.length - usedCount;
  const hasRuns = analysis.trustedRunCount > 0;
  const chartWeeks = [...analysis.weeks.map((week) => ({ week, current: false })), { week: analysis.currentWeek, current: true }];
  const maxKm = Math.max(1, ...chartWeeks.map(({ week }) => week.distanceKm ?? 0));
  const lastIndex = chartWeeks.length - 1;
  const trend = (label: string, value: { direction: TrendDirection; changePercent: number | null }, pace = false) =>
    <li className={"is-" + value.direction}><span>{label}</span><b><span aria-hidden="true">{trendArrow[value.direction]} </span>{trendWord(value.direction, pace)}{value.changePercent !== null && value.direction !== "insufficient" ? ` · ${number(value.changePercent)} %` : ""}</b></li>;
  const checkIn = analysis.planCheckIn;
  const feedback = analysis.feedback;
  const feedbackItems = [
    ...(checkIn && checkIn.completed + checkIn.missed > 0 ? [<span key="done"><b>{checkIn.completed}</b> {t("Completed")}</span>, <span key="missed"><b>{checkIn.missed}</b> {t("Marked missed")}</span>] : []),
    ...(feedback.medianRpe !== null ? [<span key="rpe">{t("Median RPE")} <b>{number(feedback.medianRpe)}/10</b></span>] : []),
    ...(feedback.sampleCount > 0 ? feedback.painReports + feedback.veryTiredReports === 0 ? [<span key="signals" className="is-ok">{t("No pain or very-tired reports")}</span>] : [
      ...(feedback.painReports > 0 ? [<span key="pain" className="is-alert"><b>{feedback.painReports}</b> {t("Pain reports")}</span>] : []),
      ...(feedback.veryTiredReports > 0 ? [<span key="tired" className="is-alert"><b>{feedback.veryTiredReports}</b> {t("Very tired")}</span>] : []),
    ] : []),
  ];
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
      {hasRuns ? <>
        <dl className="peki-analysis-kpis" aria-label={t("Data quality summary")} data-testid="peki-history-kpis">
          <div><dt>{t("Usable runs")}</dt><dd>{analysis.trustedRunCount}</dd></div>
          <div><dt>{t("Active weeks")}</dt><dd>{analysis.activeWeekCount}/8</dd></div>
          {analysis.observedRunsPerActiveWeek !== null ? <div><dt>{t("Runs per active week")}</dt><dd>{number(analysis.observedRunsPerActiveWeek)}</dd></div> : null}
          <div><dt>{t("Longest run · 6 weeks")}</dt><dd>{analysis.longestRecordedRun ? `${number(analysis.longestRecordedRun.distanceKm)} km` : "–"}</dd></div>
        </dl>
        <div className="peki-week-chart" data-testid="peki-week-chart">
          <small className="peki-week-chart-head">{t("Weekly distance and runs")}</small>
          <ol aria-label={t("Calculated weekly running distance")}>{chartWeeks.map(({ week, current }, index) => <li key={week.startsOn} className={(current ? "is-current" : "") + (week.distanceKm === null ? " is-empty" : "")}
            aria-label={(current ? t("This week") : tFormat("Week of {date}", { date: date(week.startsOn) })) + ": " + (week.distanceKm === null ? t("no runs") : `${number(week.distanceKm)} km · ${week.runCount}×`)}
            data-testid={current ? "peki-current-week" : undefined}>
            <span className="peki-week-chart-value" aria-hidden="true">{week.distanceKm === null ? "" : number(week.distanceKm)}</span>
            <span className="peki-week-chart-track" aria-hidden="true">{week.distanceKm !== null ? <span style={{ height: `${Math.max(4, Math.round(week.distanceKm / maxKm * 100))}%` }} /> : null}</span>
            <small className="peki-week-chart-count" aria-hidden="true">{week.distanceKm === null ? "–" : `${week.runCount}×`}</small>
            <small className="peki-week-chart-date" aria-hidden="true">{current ? t("Now") : index === 0 || index === lastIndex - 1 ? date(week.startsOn) : ""}</small>
          </li>)}</ol>
        </div>
        <ul className="peki-trend-row peki-trend-list" aria-label={t("Trends")}>
          {trend(t("Weekly distance"), analysis.weeklyVolumeTrend)}
          {trend(t("Calculated pace"), analysis.calculatedPaceTrend, true)}
          {trend(t("Long runs"), analysis.longRunTrend)}
        </ul>
      </> : <div className="peki-analysis-empty" role="status" data-testid="peki-analysis-empty">
        <b>{t("No usable runs in the last 8 weeks yet.")}</b>
        <p className="cp-muted">{t("Weekly distance, frequency and trends appear once confirmed runs are recorded.")}</p>
      </div>}
      {feedbackItems.length > 0 ? <p className="peki-analysis-feedback" aria-label={t("Plan and feedback")} data-testid="peki-analysis-feedback">{feedbackItems}</p> : null}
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
