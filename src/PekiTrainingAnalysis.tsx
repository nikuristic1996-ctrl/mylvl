import { useMemo } from "react";
import type { Session } from "@supabase/supabase-js";
import type { SavedPekiState } from "./pekiState";
import type { Activity } from "./domain";
import type { PekiPlan } from "./pekiEngine";
import { analyzePekiTraining, type TrendDirection } from "./pekiAnalysis";
import { formatLocaleDate, formatLocaleNumber, t, tFormat, tSafe } from "./i18n";
import { PekiTrainingPaces } from "./PekiTrainingPaces";
import { PekiRaceForecastPanel } from "./PekiRaceForecastPanel";
import { PekiAdaptivePreview } from "./PekiAdaptivePreview";

type Props = {
  activities: Activity[]; plan?: PekiPlan | null; profile?: PekiPlan["profile"] | null;
  session?: Session | null; state?: SavedPekiState | null;
  onPersist?: (next: SavedPekiState) => Promise<void>;
  onStateUpdated?: (next: SavedPekiState) => void;
};
const number = (value: number, digits = 1) => formatLocaleNumber(value, { maximumFractionDigits: digits });
const date = (value: string) => formatLocaleDate(value + "T12:00:00.000Z", { day: "numeric", month: "short" });

function trendLabel(direction: TrendDirection, kind: "volume" | "pace" | "long") {
  if (direction === "insufficient") return t("Not enough comparable history");
  if (kind === "volume") return t(direction === "up" ? "Calculated weekly distance higher" : direction === "down" ? "Calculated weekly distance lower" : "Calculated weekly distance broadly unchanged");
  if (kind === "pace") return t(direction === "up" ? "Calculated pace slower" : direction === "down" ? "Calculated pace faster" : "Calculated pace broadly unchanged");
  return t(direction === "up" ? "Recorded long-run distance higher" : direction === "down" ? "Recorded long-run distance lower" : "Recorded long-run distance broadly unchanged");
}

export function PekiTrainingAnalysis({ activities, plan, profile, session, state, onPersist, onStateUpdated }: Props) {
  const analysis = useMemo(() => analyzePekiTraining(activities, plan), [activities, plan]);
  const quality = (value: string) => t(value === "trusted" ? "Trusted" : value === "context_only" ? "Context only" : "Unavailable");
  return <section className="panel peki-box peki-analysis" aria-labelledby="peki-analysis-title" data-testid="peki-training-analysis">
    <div className="peki-builder-head">
      <div><div className="eyebrow">{t("TRAINING ANALYSIS")}</div><h2 id="peki-analysis-title">{t("Recorded training overview")}</h2></div>
      <span className="peki-step-chip">{t("Read only")}</span>
    </div>
    <p className="peki-analysis-intro">{t("This descriptive snapshot uses recorded MYLVL activities and saved workout feedback. It does not change your plan.")}</p>
    <PekiTrainingPaces activities={activities} profile={profile ?? plan?.profile} plan={plan} />
    <PekiRaceForecastPanel profile={plan?.profile ?? null} analysis={analysis} session={session} />
    <PekiAdaptivePreview activities={activities} analysis={analysis} plan={plan} session={session} state={state} onPersist={onPersist} onStateUpdated={onStateUpdated} />
    <div className="peki-analysis-quality" aria-label={t("Data quality summary")}>
      <span><strong>{analysis.trustedRunCount}</strong> {t("Trusted runs")}</span>
      <span><strong>{analysis.contextOnlyRunCount}</strong> {t("Context-only runs")}</span>
      <span><strong>{analysis.unusableRunCount}</strong> {t("Excluded records")}</span>
    </div>
    <div className="peki-analysis-grid">
      <article>
        <h3>{t("Calculated weekly running distance")}</h3>
        <small>{t("Eight completed Europe/Zurich weeks · empty means no run is present in this data view.")}</small>
        <ul className="peki-analysis-weeks">{analysis.weeks.map((week) => <li key={week.startsOn}>
          <span>{date(week.startsOn)}–{date(week.endsOn)}</span>
          <strong>{week.distanceKm === null ? t("No recorded run") : `${number(week.distanceKm)} km · ${tFormat("{count} runs", { count: week.runCount })}`}</strong>
        </li>)}</ul>
      </article>
      <article>
        <h3>{t("Observed trends")}</h3>
        <dl>
          <div><dt>{t("Calculated weekly distance")}</dt><dd>{trendLabel(analysis.weeklyVolumeTrend.direction, "volume")}{analysis.weeklyVolumeTrend.changePercent !== null ? ` · ${number(analysis.weeklyVolumeTrend.changePercent)} %` : ""}</dd></div>
          <div><dt>{t("Calculated pace from distance and duration")}</dt><dd>{trendLabel(analysis.calculatedPaceTrend.direction, "pace")}{analysis.calculatedPaceTrend.changePercent !== null ? ` · ${number(analysis.calculatedPaceTrend.changePercent)} %` : ""}</dd></div>
          <div><dt>{t("Long-run distance")}</dt><dd>{trendLabel(analysis.longRunTrend.direction, "long")}{analysis.longRunTrend.changePercent !== null ? ` · ${number(analysis.longRunTrend.changePercent)} %` : ""}</dd></div>
          <div><dt>{t("Runs per completed week")}</dt><dd>{analysis.observedRunsPerActiveWeek === null ? t("Not enough recent run history") : number(analysis.observedRunsPerActiveWeek)}</dd></div>
          <div><dt>{t("Longest trusted run · last 6 weeks")}</dt><dd>{analysis.longestRecordedRun ? `${number(analysis.longestRecordedRun.distanceKm)} km · ${date(analysis.longestRecordedRun.date)}` : t("Unavailable")}</dd></div>
          <div><dt>{t("Median measured average heart rate")}</dt><dd>{analysis.medianRecordedAverageHeartRateBpm === null ? t("Unavailable") : `${number(analysis.medianRecordedAverageHeartRateBpm, 0)} bpm · ${tFormat("{count} runs", { count: analysis.heartRateSampleCount })}`}</dd></div>
        </dl>
      </article>
      <article>
        <h3>{t("Plan and feedback check-in")}</h3>
        {analysis.planCheckIn ? <dl>
          <div><dt>{t("Completed")}</dt><dd>{analysis.planCheckIn.completed}</dd></div>
          <div><dt>{t("Marked missed")}</dt><dd>{analysis.planCheckIn.missed}</dd></div>
          <div><dt>{t("Still planned or unresolved")}</dt><dd>{analysis.planCheckIn.stillPlanned}</dd></div>
        </dl> : <p>{t("No saved plan is available for this analysis.")}</p>}
        <dl>
          <div><dt>{t("Median reported RPE")}</dt><dd>{analysis.feedback.medianRpe === null ? t("Unavailable") : `${number(analysis.feedback.medianRpe)} / 10 · ${tFormat("{count} feedback entries", { count: analysis.feedback.sampleCount })}`}</dd></div>
          <div><dt>{t("Pain reports")}</dt><dd>{analysis.feedback.painReports}</dd></div>
          <div><dt>{t("Very tired reports")}</dt><dd>{analysis.feedback.veryTiredReports}</dd></div>
          <div><dt>{t("Scheduled football / other sport days")}</dt><dd>{analysis.scheduledAdditionalSportDaysPerWeek === null ? t("Unavailable") : formatLocaleNumber(analysis.scheduledAdditionalSportDaysPerWeek) + " / 7"}</dd></div>
          <div><dt>{t("Recorded non-running activities · last 8 weeks")}</dt><dd>{analysis.additionalSportSessionCount}</dd></div>
          <div><dt>{t("Race goal")}</dt><dd>{analysis.goal ? tFormat("{distance} km · {days} days remaining", { distance: number(analysis.goal.distanceKm), days: analysis.goal.daysRemaining }) : t("No upcoming race goal in the saved plan.")}</dd></div>
        </dl>
      </article>
    </div>
    <details className="peki-analysis-evidence">
      <summary>{t("Method, uncertainty and linked evidence")}</summary>
      <p>{tFormat("Weekly load data quality: {quality}", { quality: quality(analysis.dataQuality.weeklyLoad) })}</p>
      <p>{t("Computed summaries use only valid, non-duplicate run records with confirmed provenance for trend calculations. Context-only and unusable entries are not used as reliable measurements.")}</p>
      <p>{t("Weekly distance totals are calculated sums. Pace trends are calculated from saved duration and distance; heart-rate summaries use only complete Garmin measurements.")}</p>
      <ul>
        <li>{tFormat("Weekly volume trend data quality: {quality}", { quality: quality(analysis.weeklyVolumeTrend.quality) })}</li>
        <li>{tFormat("Comparable pace trend data quality: {quality}", { quality: quality(analysis.calculatedPaceTrend.quality) })}</li>
        <li>{tFormat("Long-run trend data quality: {quality}", { quality: quality(analysis.longRunTrend.quality) })}</li>
      </ul>
      <ul>{analysis.evidence.map((item) => <li key={item.claimId}>
        <strong>{tSafe(item.topic)} · {tFormat("Evidence grade {grade}", { grade: item.grade })}</strong>
        <span>{tSafe(item.statement)}</span>
        <small>{tFormat("Boundary: {boundary}", { boundary: tSafe(item.boundary) })}</small>
        <div>{item.sources.map((source) => <a key={source.id} href={source.url} target="_blank" rel="noreferrer">{source.title} ({source.year}) ↗</a>)}</div>
      </li>)}</ul>
      <ul>{analysis.limitations.map((limitation, index) => <li key={index}>{tSafe(limitation)}</li>)}</ul>
      <p><strong>{t("Descriptive analysis does not diagnose fatigue or injury or estimate VO₂max. The race forecast uses dated results and is not a guarantee.")}</strong></p>
    </details>
  </section>;
}
