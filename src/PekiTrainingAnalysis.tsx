import type { Session } from "@supabase/supabase-js";
import type { SavedPekiState } from "./pekiState";
import type { Activity } from "./domain";
import type { PekiPlan } from "./pekiEngine";
import type { PekiTrainingAnalysis as Analysis, TrendDirection } from "./pekiAnalysis";
import type { PekiPaceRecommendations } from "./pekiPace";
import { formatLocaleDate, formatLocaleNumber, t, tFormat } from "./i18n";
import { PekiTrainingPaces } from "./PekiTrainingPaces";
import { PekiRaceForecastPanel } from "./PekiRaceForecastPanel";
import { PekiAdaptivePreview } from "./PekiAdaptivePreview";
import { PekiBenchmarkForm } from "./PekiBenchmarkForm";

type Props = {
  activities: Activity[]; plan?: PekiPlan | null;
  analysis: Analysis; paces: PekiPaceRecommendations; today: string;
  session?: Session | null; state?: SavedPekiState | null;
  onPersist?: (next: SavedPekiState) => Promise<void>;
  onStateUpdated?: (next: SavedPekiState) => void;
};
const number = (value: number, digits = 1) => formatLocaleNumber(value, { maximumFractionDigits: digits });
const date = (value: string) => formatLocaleDate(value + "T12:00:00.000Z", { day: "numeric", month: "short" });
function trendWord(direction: TrendDirection, pace: boolean) {
  if (direction === "insufficient") return t("not enough data");
  if (direction === "stable") return t("unchanged");
  return pace ? t(direction === "up" ? "slower" : "faster") : t(direction === "up" ? "higher" : "lower");
}

export function PekiTrainingAnalysis({ activities, plan, analysis, paces, today, session, state, onPersist, onStateUpdated }: Props) {
  const maxKm = Math.max(1, ...analysis.weeks.map((week) => week.distanceKm ?? 0));
  const trend = (label: string, value: { direction: TrendDirection; changePercent: number | null }, pace = false) =>
    <span>{label}: <b>{trendWord(value.direction, pace)}{value.changePercent !== null && value.direction !== "insufficient" ? ` (${number(value.changePercent)} %)` : ""}</b></span>;
  return <section className="panel peki-box peki-analysis" aria-labelledby="peki-analysis-title" data-testid="peki-training-analysis">
    <div className="peki-builder-head">
      <div><div className="eyebrow">{t("TRAINING ANALYSIS")}</div><h2 id="peki-analysis-title">{t("Paces, forecast and recorded training")}</h2></div>
    </div>
    <PekiTrainingPaces result={paces} />
    <PekiRaceForecastPanel profile={plan?.profile ?? null} analysis={analysis} session={session}>
      {state && onPersist ? <PekiBenchmarkForm state={state} onPersist={onPersist} today={today} /> : null}
    </PekiRaceForecastPanel>
    <PekiAdaptivePreview activities={activities} analysis={analysis} plan={plan} session={session} state={state} onPersist={onPersist} onStateUpdated={onStateUpdated} />
    <div className="peki-analysis-compact">
      <h3>{t("Recorded running · last 8 weeks")}</h3>
      <div className="peki-kpis" aria-label={t("Data quality summary")}>
        <div><strong>{analysis.trustedRunCount}</strong><span>{t("Trusted runs")}</span></div>
        <div><strong>{analysis.observedRunsPerActiveWeek === null ? "–" : number(analysis.observedRunsPerActiveWeek)}</strong><span>{t("Runs per completed week")}</span></div>
        <div><strong>{analysis.longestRecordedRun ? `${number(analysis.longestRecordedRun.distanceKm)} km` : "–"}</strong><span>{t("Longest trusted run · last 6 weeks")}</span></div>
        <div><strong>{analysis.feedback.medianRpe === null ? "–" : `${number(analysis.feedback.medianRpe)}/10`}</strong><span>{t("Median reported RPE")}</span></div>
      </div>
      <ul className="peki-week-bars" aria-label={t("Calculated weekly running distance")}>{analysis.weeks.map((week) => <li key={week.startsOn}>
        <span>{date(week.startsOn)}</span>
        <div className="peki-week-bar"><span style={{ width: `${Math.round(((week.distanceKm ?? 0) / maxKm) * 100)}%` }} /></div>
        <strong>{week.distanceKm === null ? "–" : `${number(week.distanceKm)} km`}</strong>
      </li>)}</ul>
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
        <div className={analysis.feedback.painReports > 0 ? "is-alert" : undefined}><strong>{analysis.feedback.painReports}</strong><span>{t("Pain reports")}</span></div>
        <div className={analysis.feedback.veryTiredReports > 0 ? "is-alert" : undefined}><strong>{analysis.feedback.veryTiredReports}</strong><span>{t("Very tired reports")}</span></div>
      </div>
      {analysis.goal ? <small className="peki-muted">{tFormat("{distance} km · {days} days remaining", { distance: number(analysis.goal.distanceKm), days: analysis.goal.daysRemaining })}</small> : null}
    </div>
  </section>;
}
