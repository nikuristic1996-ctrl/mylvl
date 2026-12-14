import { Activity as ActivityIcon, ChevronRight, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Activity } from "../../shared/domain/activity/activity.ts";
import { activityIcon, activityValidationLabel, formatActivityPace, formatActivitySeconds } from "../features/activities/activityFormat";
import { activityOrigins } from "../features/activities/activityWeek";
import { formatDurationClock, formatLocaleDate, formatLocaleNumber, formatMeasure, t, tFormat, tSafe } from "../i18n/i18n";
import { CpStat } from "./cp/ui";

function GarminDetails({ item }: { item: Activity }) {
  if (!item.providerDetails) return null;
  return (
    <details className="activity-details">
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
    </details>
  );
}

const expLabel = (item: Activity) => item.source === "provider" && item.xp === 0 ? t("History · no EXP") : `+${formatLocaleNumber(item.xp)} EXP`;

/**
 * Activity detail (Phase 8.2, Stitch "Aktivitätsdetail"): only the values this activity really has —
 * no heart-rate zones, splits or routes are derived or invented.
 */
function ActivityDetailSheet({ item, onClose }: { item: Activity; onClose: () => void }) {
  const details = item.providerDetails;
  const closeButton = useRef<HTMLButtonElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    // Keyboard: focus starts on "Close"; Escape closes the dialog and returns focus to the opener.
    const opener = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") closeRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); opener?.focus?.(); };
  }, []);
  return (
    <div className="modal-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="cp-detail-sheet" role="dialog" aria-modal="true" aria-labelledby="activity-detail-title">
        <div className="cp-subheader">
          <div className="cp-subheader-title">
            <small>{formatLocaleDate(item.date, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</small>
            <h2 id="activity-detail-title">{tSafe(item.type)}</h2>
          </div>
          <span className="cp-pill">{expLabel(item)}</span>
          <button ref={closeButton} type="button" className="cp-icon-button" onClick={onClose} aria-label={t("Close")}><X size={18} /></button>
        </div>
        <div className="cp-detail-source">
          <span className="activity-origin-badges">{activityOrigins(item).map((origin) => <small className={`activity-origin-badge origin-${origin.toLowerCase()}`} key={origin}>{tSafe(origin)}</small>)}</span>
          {item.validationStatus && <small className="cp-muted">{tSafe(activityValidationLabel(item.validationStatus))}</small>}
        </div>
        <div className="cp-detail-grid">
          {item.distance !== undefined && <CpStat label={t("Distance")} value={`${formatMeasure(item.distance)} km`} />}
          <CpStat label={t("Duration")} value={formatDurationClock(item.duration)} />
          {details?.paceSecondsPerKm ? <CpStat label={t("Average pace")} value={formatActivityPace(details.paceSecondsPerKm)} tone="mint" /> : null}
          {details?.averageHeartRateBpm ? <CpStat label={t("Average HR")} value={`${formatMeasure(details.averageHeartRateBpm)} bpm`} tone="coral" /> : null}
          {item.calories !== undefined && <CpStat label={t("Calories")} value={`${formatMeasure(item.calories)} kcal`} />}
          {item.steps !== undefined && <CpStat label={t("Steps")} value={formatLocaleNumber(item.steps)} />}
        </div>
        {item.notes && <p className="cp-note is-mint"><span>{item.notes}</span></p>}
        <GarminDetails item={item} />
        <p className="cp-muted" style={{ fontSize: 12 }}>{t("Only recorded values are shown. Heart-rate zones, splits and routes are not available for activities.")}</p>
      </section>
    </div>
  );
}

export function ActivityList({ activities, detail = false }: { activities: Activity[]; detail?: boolean }) {
  const [open, setOpen] = useState<Activity | null>(null);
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
    <>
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
              <span className="activity-origin-badges">{activityOrigins(item).map((origin) => <small className={`activity-origin-badge origin-${origin.toLowerCase()}`} key={origin}>{tSafe(origin)}</small>)}</span>
              <GarminDetails item={item} />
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
            {detail ? (
              <button type="button" className="activity-detail-button" aria-label={tFormat("Details: {type}", { type: tSafe(item.type) })} onClick={() => setOpen(item)}><ChevronRight size={18} /></button>
            ) : (
              <ChevronRight className="activity-chevron" size={16} />
            )}
          </div>
        ))}
      </div>
      {open && <ActivityDetailSheet item={open} onClose={() => setOpen(null)} />}
    </>
  );
}
