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
          {validationText(item) && <small className="cp-muted">{validationText(item)}</small>}
        </div>
        <div className="cp-detail-grid">
          {item.distance !== undefined && <CpStat label={t("Distance")} value={`${formatMeasure(item.distance)} km`} />}
          {item.reps !== undefined && item.reps > 0 && <CpStat label={t("Repetitions")} value={formatLocaleNumber(item.reps)} tone="mint" />}
          {item.holdSeconds !== undefined && item.holdSeconds > 0 && <CpStat label={t("Hold time")} value={formatActivitySeconds(item.holdSeconds)} tone="mint" />}
          {item.duration > 0 && <CpStat label={t("Duration")} value={formatDurationClock(item.duration)} />}
          {details?.paceSecondsPerKm ? <CpStat label={t("Average pace")} value={formatActivityPace(details.paceSecondsPerKm)} tone="mint" /> : null}
          {details?.averageHeartRateBpm ? <CpStat label={t("Average HR")} value={`${formatMeasure(details.averageHeartRateBpm)} bpm`} tone="coral" /> : null}
          {item.calories !== undefined && item.calories > 0 && <CpStat label={t("Calories")} value={`${formatMeasure(item.calories)} kcal`} />}
          {item.steps !== undefined && item.steps > 0 && <CpStat label={t("Steps")} value={formatLocaleNumber(item.steps)} />}
        </div>
        {item.notes && <p className="cp-note is-mint"><span>{item.notes}</span></p>}
        <GarminDetails item={item} />
        <p className="cp-muted" style={{ fontSize: 12 }}>{t("Only recorded values are shown. Heart-rate zones, splits and routes are not available for activities.")}</p>
      </section>
    </div>
  );
}

/** Compact duration for list rows: "34 min" or "1 h 05 min" (the detail sheet keeps the clock format). */
export function formatShortDuration(minutes: number) {
  const total = Math.round(minutes);
  if (total < 60) return `${formatLocaleNumber(total)} min`;
  return `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, "0")} min`;
}

/** Only known validation states get a label; unknown values (e.g. older import states) show nothing. */
const validationText = (item: Activity) => {
  if (!item.validationStatus) return null;
  const label = activityValidationLabel(item.validationStatus);
  return label && label !== "—" ? label : null;
};

/** The values a row shows first: what the activity type is measured in (never an empty kcal field). */
export function activityMetrics(item: Activity): { primary: string; secondary: string[] } {
  const duration = item.duration > 0 ? formatShortDuration(item.duration) : null;
  const steps = item.steps !== undefined && item.steps > 0 ? tFormat("{count} steps", { count: formatLocaleNumber(item.steps) }) : null;
  const primary =
    item.distance !== undefined && item.distance > 0 ? `${formatMeasure(item.distance)} km`
    : item.reps !== undefined && item.reps > 0 ? tFormat("{count} reps", { count: formatLocaleNumber(item.reps) })
    : item.holdSeconds !== undefined && item.holdSeconds > 0 ? tFormat("{time} hold", { time: formatActivitySeconds(item.holdSeconds) })
    : steps;
  const secondary = [
    primary ? duration : null,
    primary !== steps ? steps : null,
    item.calories !== undefined && item.calories > 0 ? `${formatMeasure(item.calories)} kcal` : null,
  ].filter((value): value is string => Boolean(value));
  return { primary: primary ?? duration ?? "—", secondary };
}

export function ActivityList({ activities, detail = false, compact = false }: { activities: Activity[]; detail?: boolean; compact?: boolean }) {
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
      <div className={`panel activity-list${compact ? " is-compact" : ""}`}>
        {activities.map((item) => {
          const metrics = activityMetrics(item);
          const origins = activityOrigins(item);
          return (
            <div className="activity-row" key={item.id}>
              <div className={`activity-icon ${item.type.toLowerCase()}`}>
                {activityIcon(item.type)}
              </div>
              <div className="activity-info">
                <b>{tSafe(item.type)}</b>
                <span className="activity-sub">
                  {formatLocaleDate(item.date, compact || new Date(item.date).getFullYear() === new Date().getFullYear() ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" })}
                  {metrics.secondary.length ? ` · ${metrics.secondary.join(" · ")}` : ""}
                </span>
                {!compact && (item.notes || validationText(item)) && (
                  <span className="activity-note">
                    {[item.notes, validationText(item)].filter(Boolean).join(" · ")}
                  </span>
                )}
                {!compact && <span className="activity-origin-badges">{origins.map((origin) => <small className={`activity-origin-badge origin-${origin.toLowerCase()}`} key={origin}>{tSafe(origin)}</small>)}</span>}
                {!compact && <GarminDetails item={item} />}
              </div>
              <div className="activity-metric">
                <b>{metrics.primary}</b>
                {compact && origins[0] ? <span className="activity-source">{tSafe(origins[0])}</span> : null}
              </div>
              <div className="activity-xp">
                {item.source === "provider" && item.xp === 0 ? <small>{t("History · no EXP")}</small> : <>+{formatLocaleNumber(item.xp)} <small>EXP</small></>}
              </div>
              {detail ? (
                <button type="button" className="activity-detail-button" aria-label={tFormat("Details: {type}", { type: tSafe(item.type) })} onClick={() => setOpen(item)}><ChevronRight size={18} /></button>
              ) : null}
            </div>
          );
        })}
      </div>
      {open && <ActivityDetailSheet item={open} onClose={() => setOpen(null)} />}
    </>
  );
}
