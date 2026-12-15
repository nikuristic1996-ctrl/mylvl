import { Activity as ActivityIcon, ChevronRight, Link2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { Activity } from "../../shared/domain/activity/activity.ts";
import { activityExpState, activityLinkState } from "../features/activities/activityDays";
import { activityIcon, formatActivitySeconds, userNotes, validationText } from "../features/activities/activityFormat";
import { activityOrigins } from "../features/activities/activityWeek";
import { formatLocaleDate, formatLocaleNumber, formatMeasure, t, tFormat, tSafe } from "../i18n/i18n";
import { ActivityDetailSheet } from "./ActivityDetailSheet";
import { GarminStatusChips } from "../features/activities/GarminStatusChip";

/** EXP shown in a row: only what was booked; Garmin activities without a booking say so (Phase 9.4b). */
export function rowExpLabel(item: Activity): { text: string; booked: boolean } {
  const exp = activityExpState(item);
  if (exp.kind === "booked") return { text: `+${formatLocaleNumber(exp.xp)} EXP`, booked: true };
  if (exp.garmin && item.source === "provider") return { text: exp.status === "history_only" || exp.status === "pre_registration" || exp.status === null ? t("History · no EXP") : t("Garmin · no EXP"), booked: false };
  return { text: t("No EXP"), booked: false };
}

/** Compact duration for list rows: "34 min" or "1 h 05 min" (the detail sheet keeps the clock format). */
export function formatShortDuration(minutes: number) {
  const total = Math.round(minutes);
  if (total < 60) return `${formatLocaleNumber(total)} min`;
  return `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, "0")} min`;
}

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

export function ActivityList({ activities, detail = false, compact = false, timeOnly = false, empty }: { activities: Activity[]; detail?: boolean; compact?: boolean; timeOnly?: boolean; empty?: ReactNode }) {
  const [open, setOpen] = useState<Activity | null>(null);
  if (!activities.length)
    return empty ?? (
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
          const expLabel = rowExpLabel(item);
          return (
            <div className="activity-row" key={item.id}>
              <div className={`activity-icon ${item.type.toLowerCase()}`}>
                {activityIcon(item.type, 22)}
              </div>
              <div className="activity-info">
                <b>{tSafe(item.type)}</b>
                <span className="activity-sub">
                  {formatLocaleDate(item.date, timeOnly ? { hour: "2-digit", minute: "2-digit" } : compact || new Date(item.date).getFullYear() === new Date().getFullYear() ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" })}
                  {metrics.secondary.length ? ` · ${metrics.secondary.join(" · ")}` : ""}
                </span>
                {!compact && (userNotes(item) || validationText(item)) && (
                  <span className="activity-note">
                    {[userNotes(item), validationText(item)].filter(Boolean).join(" · ")}
                  </span>
                )}
                {!compact && (
                  <span className="activity-origin-badges">
                    {origins.map((origin) => <small className={`activity-origin-badge origin-${origin.toLowerCase()}`} key={origin}>{tSafe(origin)}</small>)}
                    {activityLinkState(item) === "linked" && <small className="activity-origin-badge is-link" title={t("Garmin link confirmed: counted once")}><Link2 size={11} aria-hidden="true" /> {t("Linked")}</small>}
                    <GarminStatusChips item={item} />
                  </span>
                )}
              </div>
              <div className="activity-metric">
                <b>{metrics.primary}</b>
                {compact && origins[0] ? <span className="activity-source">{tSafe(origins[0])}</span> : null}
              </div>
              <div className={`activity-xp${expLabel.booked ? "" : " is-none"}`}>
                {expLabel.booked ? <>+{formatLocaleNumber(item.xp)} <small>EXP</small></> : <small>{expLabel.text}</small>}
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
