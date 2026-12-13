import { Activity as ActivityIcon, ChevronRight } from "lucide-react";
import type { Activity } from "../../shared/domain/activity/activity.ts";
import { activityIcon, activityValidationLabel, formatActivityPace, formatActivitySeconds } from "../features/activities/activityFormat";
import { formatDurationClock, formatLocaleDate, formatLocaleNumber, formatMeasure, t, tSafe } from "../i18n/i18n";

export function ActivityList({ activities }: { activities: Activity[] }) {
  if (!activities.length)
    return (
      <div className="empty-state">
        <div className="empty-icon">
          <ActivityIcon size={20} />
        </div>
        <b>{t("Your next chapter starts here.")}</b>
        <p>{t("Log an activity and watch your progress grow.")}</p>
      </div>
    );
  return (
    <div className="panel activity-list">
      {activities.map((item) => (
        <div className="activity-row" key={item.id}>
          <div className={`activity-icon ${item.type.toLowerCase()}`}>
            {activityIcon(item.type)}
          </div>
          <div className="activity-info">
            <b>{tSafe(item.type)}</b>
            <span>
              {formatLocaleDate(item.date, { day: "numeric", month: "short", year: "numeric" })}
              {item.notes ? ` · ${item.notes}` : ""}
              {item.validationStatus ? ` · ${tSafe(activityValidationLabel(item.validationStatus))}` : ""}
            </span>
            <span className="activity-origin-badges">{(item.sourceOrigins ?? [item.source === "provider" ? "Garmin" : item.source === "screenshot" ? "Screenshot" : item.source === "camera" || item.source === "nose_counter" ? "Camera" : "Manual"]).map((origin) => <small className={`activity-origin-badge origin-${origin.toLowerCase()}`} key={origin}>{tSafe(origin)}</small>)}</span>
            {item.providerDetails && <details className="activity-details">
              <summary>{t("Training details · Garmin")}</summary>
              <div className="activity-details-grid">
                <span>{t("Timer")} <b>{formatActivitySeconds(item.providerDetails.timerDurationSeconds)}</b></span>
                <span>{t("Elapsed")} <b>{formatActivitySeconds(item.providerDetails.elapsedDurationSeconds)}</b></span>
                <span>{t("Moving")} <b>{formatActivitySeconds(item.providerDetails.movingDurationSeconds)}</b></span>
                <span>{t("Average pace")} <b>{formatActivityPace(item.providerDetails.paceSecondsPerKm)}</b></span>
                <span>{t("Average HR")} <b>{formatMeasure(item.providerDetails.averageHeartRateBpm)} bpm</b></span>
                <span>{t("Maximum HR")} <b>{formatMeasure(item.providerDetails.maximumHeartRateBpm)} bpm</b></span>
                <span>{t("Calories")} <b>{formatMeasure(item.providerDetails.caloriesKcal)} kcal</b></span>
                <span>{t("Elevation")} <b>{formatMeasure(item.providerDetails.elevationGainMeters)} m</b></span>
                <span>{t("Cadence")} <b>{formatMeasure(item.providerDetails.averageCadenceStepsPerMinute)} steps/min</b></span>
                <span>{t("Data")} <b>{tSafe(item.providerDetails.dataQuality)}</b></span>
                <span>{t("EXP")} <b>{tSafe(item.providerDetails.awardStatus)}</b></span>
                {item.providerDetails.awardReason && <span>{tSafe(item.providerDetails.awardReason)}</span>}{item.providerDetails.possibleDuplicateCount > 0 && <span>{t("Possible duplicate match · held for review")}</span>}
              </div>
            </details>}
          </div>
          <div className="activity-metric">
            <b>
              {formatDurationClock(item.duration)}
            </b>
            <span>
              {item.distance
                ? `${formatMeasure(item.distance)} km`
                : `${formatMeasure(item.calories)} kcal`}
            </span>
          </div>
          <div className="activity-xp">
            {item.source === "provider" && item.xp === 0 ? <small>{t("History · no EXP")}</small> : <>+{formatLocaleNumber(item.xp)} <small>EXP</small></>}
          </div>
          <ChevronRight className="activity-chevron" size={16} />
        </div>
      ))}
    </div>
  );
}
