import { Info, Link2, TriangleAlert, X, Zap } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Activity } from "../../shared/domain/activity/activity.ts";
import { activityExpState, activityLinkState } from "../features/activities/activityDays";
import { formatActivityPace, formatActivitySeconds, userNotes, validationText } from "../features/activities/activityFormat";
import { ActivityTypeIcon } from "../features/activities/activityIcons";
import { activityOrigins } from "../features/activities/activityWeek";
import { formatDurationClock, formatLocaleDate, formatLocaleNumber, formatMeasure, t, tFormat, tSafe, type TranslationKey } from "../i18n/i18n";
import { loadRunDetails } from "../services/runDetails.ts";
import { currentSessionScope, requestForScope } from "../state/sessionScope.ts";
import type { RunCharts as Charts, RunDetails } from "../../shared/domain/activity/runDetails.ts";
import { hasRunCharts, RunCharts } from "./RunCharts";
import { useModalFocus } from "../hooks/useModalFocus";
import { GarminStatusChips } from "../features/activities/GarminStatusChip";
import { garminBookingStatus } from "../features/activities/activityDays";

const positive = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

/** Readable label of a stored Garmin EXP status (Phase 9.4b); the raw value is never shown. */
const AWARD_STATUS: Record<string, TranslationKey> = {
  history_only: "Garmin history: no EXP booked",
  awaiting_data: "Waiting for complete Garmin data",
  pre_registration: "Before registration: no EXP",
  unsupported: "Activity type without Garmin EXP",
  duplicate_suppressed: "Matched to an existing activity: EXP only once",
  duplicate_review: "Possible duplicate: held for review",
  pending: "EXP booking pending",
  awarded: "EXP booked on the linked activity",
  ineligible: "Not eligible for EXP",
  requires_review: "Values need a review: no EXP yet",
};
const BOOKING_EXPLANATION: Record<NonNullable<ReturnType<typeof garminBookingStatus>>["key"], TranslationKey> = {
  auto_booked: "Booked automatically by the server during a Garmin sync after the activation time.",
  confirmed_booked: "Booked by the server after your confirmation.",
  screenshot_paid: "EXP were booked once for the screenshot activity; Garmin only adds details.",
  pending: "The server started this booking; it is completed on the next retry.",
  awaiting_data: "Garmin data is incomplete; it is checked again on the next sync.",
  review: "Values or a possible duplicate need a review; no automatic EXP.",
  no_exp: "No EXP were booked for this Garmin activity.",
};
const CHANGE_FIELD: Record<string, TranslationKey> = {
  activity_type: "activity type", started_at: "start time", duration_seconds: "duration", distance_meters: "distance",
};
export const awardStatusLabel = (status: string | null | undefined) => (status && AWARD_STATUS[status] ? t(AWARD_STATUS[status]) : null);

function Tile({ label, value, tone, testId }: { label: string; value: ReactNode; tone?: "mint" | "coral"; testId?: string }) {
  return (
    <div className={`cp-detail-tile${tone ? ` is-${tone}` : ""}`} data-testid={testId}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

/** Horizontal bars for values of the same unit that really exist side by side (never a time series). */
function Bars({ title, rows, format }: { title: string; rows: Array<{ label: string; value: number; tone?: "mint" | "coral" | "muted" }>; format: (value: number) => string }) {
  const max = Math.max(...rows.map((row) => row.value));
  return (
    <figure className="cp-detail-bars" aria-label={title}>
      <figcaption>{title}</figcaption>
      {rows.map((row) => (
        <div className="cp-detail-bar" key={row.label}>
          <span>{row.label}</span>
          <span className="cp-detail-bar-track" aria-hidden="true"><i className={`is-${row.tone ?? "mint"}`} style={{ width: `${Math.max(4, Math.round((row.value / max) * 100))}%` }} /></span>
          <b>{format(row.value)}</b>
        </div>
      ))}
    </figure>
  );
}

/**
 * Activity detail (Phase 8.2, visual since 9.4b): tiles, bars and the provenance of the values. Only values
 * the activity really has are shown; averages stay single values. Splits, zones and lines appear only for
 * stored values (RunCharts, order 83623); nothing is derived. EXP is shown exactly as booked (read-only).
 */
export function ActivityDetailSheet({ item, onClose }: { item: Activity; onClose: () => void }) {
  const details = item.providerDetails;
  const closeButton = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLElement>(null);
  // Focus starts on "Close", stays inside the dialog (Tab/Shift+Tab), Escape closes, focus returns to the opener,
  // and the page behind is inert while the dialog is open.
  useModalFocus(dialog, onClose, closeButton);
  const [loaded, setLoaded] = useState<{ charts: Charts; rows: Array<{ details: RunDetails }> } | null>(null), charts = loaded?.charts ?? null;
  useEffect(() => {
    if (item.type !== "Running") return;
    let open = true;
    requestForScope(currentSessionScope(), (client, authorization) => loadRunDetails(client, item, authorization)).then((answer) => { if (open) setLoaded(answer); }, () => undefined);
    return () => { open = false; };
  }, [item]);
  /** Value of the watch, otherwise the confirmed or typed one. */
  const valueOf = (watch: number | null | undefined, key: "averageHeartRateBpm" | "maximumHeartRateBpm" | "elevationGainMeters" | "rpe") => watch ?? loaded?.rows.map((r) => r.details[key]).find((v) => v !== undefined);
  const averageHr = valueOf(details?.averageHeartRateBpm, "averageHeartRateBpm"), maximumHr = valueOf(details?.maximumHeartRateBpm, "maximumHeartRateBpm"), climb = valueOf(details?.elevationGainMeters, "elevationGainMeters"), effort = valueOf(null, "rpe");
  const extended = charts !== null && hasRunCharts(charts);
  const exp = activityExpState(item);
  const link = activityLinkState(item);
  const origins = activityOrigins(item);
  const validation = validationText(item);
  const notes = userNotes(item);
  const pace = details?.paceSecondsPerKm ?? (positive(item.distance) && item.duration > 0 && (item.type === "Running" || item.type === "Walking") ? Math.round((item.duration * 60) / item.distance) : null);
  const calories = positive(item.calories) ? item.calories : positive(details?.caloriesKcal) ? details.caloriesKcal : null;
  const durations = [
    { label: t("Timer"), value: details?.timerDurationSeconds },
    { label: t("Moving"), value: details?.movingDurationSeconds },
    { label: t("Elapsed"), value: details?.elapsedDurationSeconds },
  ].filter((row): row is { label: string; value: number } => positive(row.value));
  const session = item.exerciseSession;
  const sessionCounts = session && session.metricType === "repetitions"
    ? [{ label: t("Reported"), value: session.reportedReps }, { label: t("Camera counted"), value: session.detectedReps }].filter((row): row is { label: string; value: number } => typeof row.value === "number" && row.value >= 0)
    : [];
  const statusLabel = exp.kind === "none" ? awardStatusLabel(exp.status) : null;
  const booking = garminBookingStatus(item);
  const bookingExplanation = !booking ? "" : t(BOOKING_EXPLANATION[booking.key]);
  const changedFields = (details?.providerChangeFields ?? []).map((field) => t(CHANGE_FIELD[field] ?? "values")).join(", ") || t("values");
  return (
    <div className="modal-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={dialog} tabIndex={-1} className="cp-detail-sheet" role="dialog" aria-modal="true" aria-labelledby="activity-detail-title">
        <div className="cp-subheader">
          <span className={`cp-detail-type-icon activity-icon ${item.type.toLowerCase()}`} aria-hidden="true"><ActivityTypeIcon type={item.type} size={22} /></span>
          <div className="cp-subheader-title">
            <small>{formatLocaleDate(item.date, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</small>
            <h2 id="activity-detail-title">{tSafe(item.type)}</h2>
          </div>
          <button ref={closeButton} type="button" className="cp-icon-button" onClick={onClose} aria-label={t("Close")}><X size={18} /></button>
        </div>

        <div className={`cp-detail-exp is-${exp.kind}`} data-testid="activity-detail-exp">
          <Zap size={18} aria-hidden="true" />
          <div>
            <b>{exp.kind === "booked" ? `+${formatLocaleNumber(exp.xp)} EXP` : t("No EXP booked")}</b>
            <small>
              {exp.kind === "booked"
                ? (exp.viaLink ? t("Booked once on this activity; the linked Garmin data adds details only.") : t("EXP booked for this activity."))
                : (statusLabel ?? (exp.garmin ? t("Garmin activity without an EXP booking.") : t("This activity has no EXP booking.")))}
            </small>
          </div>
        </div>
        {booking && (
          <div className="cp-detail-booking" data-testid="activity-detail-booking">
            <span className="activity-origin-badges"><GarminStatusChips item={item} /></span>
            <details className="cp-detail-more">
              <summary>{t("About this booking")}</summary>
              <p>{bookingExplanation}</p>
              {booking.changed && <p>{tFormat("Garmin changed {fields} after the booking. The EXP stay as booked; the original values remain the booking basis.", { fields: changedFields })}</p>}
            </details>
          </div>
        )}

        <div className="cp-detail-source" data-testid="activity-detail-source">
          <span className="cp-detail-source-label">{t("Source")}</span>
          <span className="activity-origin-badges">{origins.map((origin) => <small className={`activity-origin-badge origin-${origin.toLowerCase()}`} key={origin}>{tSafe(origin)}</small>)}</span>
          {validation && <small className="cp-muted">{validation}</small>}
          {link === "linked" && <small className="cp-detail-link"><Link2 size={13} aria-hidden="true" /> {t("Garmin link confirmed: counted once")}</small>}
          {link === "possible_duplicate" && <small className="cp-detail-link is-warning"><TriangleAlert size={13} aria-hidden="true" /> {t("Possible duplicate match · held for review")}</small>}
          {details && <small className="cp-muted">{details.dataQuality === "complete" ? t("Garmin data complete") : t("Garmin data partial")}</small>}
        </div>

        <div className="cp-detail-tiles" data-testid="activity-detail-tiles">
          {positive(item.distance) && <Tile label={t("Distance")} value={`${formatMeasure(item.distance)} km`} testId="tile-distance" />}
          {positive(item.reps) && <Tile label={t("Repetitions")} value={formatLocaleNumber(item.reps)} tone="mint" testId="tile-reps" />}
          {positive(item.holdSeconds) && <Tile label={t("Hold time")} value={formatActivitySeconds(item.holdSeconds)} tone="mint" testId="tile-hold" />}
          {item.duration > 0 && <Tile label={t("Duration")} value={item.durationSeconds ? formatActivitySeconds(item.durationSeconds) : formatDurationClock(item.duration)} testId="tile-duration" />}
          {positive(pace) && <Tile label={t("Average pace")} value={formatActivityPace(pace)} tone="mint" testId="tile-pace" />}
          {positive(averageHr) && <Tile label={t("Average HR")} value={`${formatMeasure(averageHr)} bpm`} tone="coral" testId="tile-avg-hr" />}
          {positive(maximumHr) && <Tile label={t("Maximum HR")} value={`${formatMeasure(maximumHr)} bpm`} tone="coral" testId="tile-max-hr" />}
          {item.activeCalories !== undefined && <Tile label={t("Active calories (kcal)")} value={formatMeasure(item.activeCalories)} testId="tile-active" />}
          {item.restingCalories !== undefined && <Tile label="Ruhekalorien (kcal)" value={formatMeasure(item.restingCalories)} testId="tile-resting" />}
          {positive(calories) && <Tile label={item.source === "screenshot" ? t("Total calories (kcal)") : t("Calories")} value={`${formatMeasure(calories)} kcal`} testId="tile-calories" />}
          {positive(climb) && <Tile label={t("Elevation")} value={`${formatMeasure(climb)} m`} testId="tile-elevation" />}
          {positive(effort) && <Tile label={t("Effort (RPE)")} value={`${effort}/10`} testId="tile-rpe" />}
          {positive(details?.averageCadenceStepsPerMinute) && <Tile label={t("Cadence")} value={`${formatMeasure(details.averageCadenceStepsPerMinute)} ${t("steps/min")}`} testId="tile-cadence" />}
          {positive(item.steps) && <Tile label={t("Steps")} value={formatLocaleNumber(item.steps)} testId="tile-steps" />}
        </div>

        {extended && <RunCharts charts={charts} />}
        {durations.length >= 2 && <Bars title={t("Recorded times")} rows={durations} format={(value) => formatActivitySeconds(value)} />}
        {charts?.heartRate.kind !== "series" && positive(details?.averageHeartRateBpm) && positive(details?.maximumHeartRateBpm) && (
          <Bars
            title={t("Heart rate (average and maximum, no time series)")}
            rows={[{ label: t("Average"), value: details.averageHeartRateBpm, tone: "coral" }, { label: t("Maximum"), value: details.maximumHeartRateBpm, tone: "coral" }]}
            format={(value) => `${formatMeasure(value)} bpm`}
          />
        )}
        {sessionCounts.length >= 2 && <Bars title={t("Camera check")} rows={sessionCounts} format={(value) => formatLocaleNumber(value)} />}
        {session && positive(session.usableRatio) && (
          <figure className="cp-detail-bars" aria-label={t("Tracking quality")}>
            <figcaption>{t("Tracking quality")}</figcaption>
            <div className="cp-detail-bar">
              <span>{t("Usable frames")}</span>
              <span className="cp-detail-bar-track" aria-hidden="true"><i className="is-mint" style={{ width: `${Math.min(100, Math.round(session.usableRatio * 100))}%` }} /></span>
              <b>{formatLocaleNumber(Math.min(1, session.usableRatio), { style: "percent" })}</b>
            </div>
          </figure>
        )}

        {notes && <p className="cp-note is-mint"><span>{notes}</span></p>}
        {details?.awardReason && details.awardReason !== details.awardStatus && awardStatusLabel(details.awardReason) && (
          <p className="cp-muted cp-detail-reason">{tFormat("Garmin EXP note: {reason}", { reason: awardStatusLabel(details.awardReason) ?? "" })}</p>
        )}
        {/* Phase 9.5d: the same note for every activity, folded behind an info element. */}
        <details className="cp-detail-more cp-detail-footnote" data-testid="activity-detail-info">
          <summary><Info size={14} aria-hidden="true" /> {t("About the values shown")}</summary>
          <p>{extended ? t("Only recorded or confirmed values are shown. Gaps stay gaps.") : t("Only recorded values are shown. Heart-rate zones, splits and routes are not available for activities.")}</p>
        </details>
      </section>
    </div>
  );
}
