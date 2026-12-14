import { Activity as ActivityIcon, ChevronDown, ChevronLeft, ChevronRight, Clock3, PlusCircle, ScanLine } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import type { Activity, ActivityType } from "../../shared/domain/activity/activity.ts";
import { ActivityList, formatShortDuration } from "../components/ActivityList";
import { CpChips, CpPageTitle } from "../components/cp/ui";
import { formatLocaleDate, formatLocaleNumber, formatMeasure, t, tFormat, type TranslationKey } from "../i18n/i18n";
import { activitiesInZurichWeek, activityOrigins, addCalendarDays, isoWeekOfDay, zurichNoon, zurichWeekMonday } from "../features/activities/activityWeek";

/** Every activity type of the shared model (manual, screenshot, Garmin and camera). */
export const allActivityTypes: ActivityType[] = ["Running", "Walking", "Cycling", "Swimming", "Strength", "Bodyweight", "Yoga", "Pilates", "Push-ups", "Squats", "Sit-ups", "Plank", "Pull-ups", "Other"];
type Range = "week" | "7d" | "30d" | "all";
const DAY = 86_400_000;

/**
 * Activities (Phase 8.2, Stitch "Aktivitäten-Übersicht"): compact calendar week with week navigation and
 * weekly totals, plus the full history with the existing type, source and period filters. Since Phase 8.4a
 * the list opens on the current calendar week; the period filter reaches 7/30 days and the full history.
 * Capture opens the existing activity dialog; screenshot import keeps its own page (/import).
 */
export function ActivitiesPage({
  activities,
  cloudState,
  onAdd,
}: {
  activities: Activity[];
  cloudState: "local" | "loading" | "ready" | "error";
  onAdd: () => void;
}) {
  const [filter, setFilter] = useState<"all" | ActivityType>("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [range, setRange] = useState<Range>("week");
  const [weekOffset, setWeekOffset] = useState(0);
  // Calendar weeks follow Europe/Zurich (Mon–Sun) whatever the device time zone is (Phase 9.1a).
  const currentMonday = zurichWeekMonday(Date.now()) ?? "";
  const shownMonday = addCalendarDays(currentMonday, weekOffset * 7);
  const shownSunday = addCalendarDays(shownMonday, 6);
  const weekItems = activitiesInZurichWeek(activities, shownMonday);
  const inRange = range === "week" ? weekItems : activities.filter((item) => range === "all" || Date.now() - new Date(item.date).getTime() <= (range === "7d" ? 7 : 30) * DAY);
  const filtered = inRange.filter((item) => (filter === "all" || item.type === filter) && (sourceFilter === "all" || activityOrigins(item).includes(sourceFilter)));
  const weekKm = weekItems.reduce((sum, item) => sum + (item.distance ?? 0), 0);
  const weekMinutes = weekItems.reduce((sum, item) => sum + item.duration, 0);
  const weekXp = weekItems.reduce((sum, item) => sum + item.xp, 0);
  const presentTypes = allActivityTypes.filter((type) => activities.some((item) => item.type === type));
  const typeOptions: Array<{ value: "all" | ActivityType; label: string }> = [{ value: "all", label: t("All") }, ...allActivityTypes.filter((type) => presentTypes.includes(type) || type === filter).map((type) => ({ value: type, label: t(type as TranslationKey) }))];
  const weekLabel = `${tFormat("CW {week}", { week: isoWeekOfDay(shownMonday).week })} · ${formatLocaleDate(zurichNoon(shownMonday), { day: "numeric", month: "numeric" })}–${formatLocaleDate(zurichNoon(shownSunday), { day: "numeric", month: "numeric" })}`;
  return (
    <>
      <CpPageTitle
        title={t("Activities")}
        action={
          <div className="cp-week-nav" role="group" aria-label={t("Calendar week")}>
            <button type="button" aria-label={t("Previous week")} onClick={() => { setRange("week"); setWeekOffset(weekOffset - 1); }}><ChevronLeft size={17} /></button>
            <span aria-live="polite">{weekLabel}</span>
            <button type="button" aria-label={t("Next week")} disabled={weekOffset >= 0} onClick={() => { setRange("week"); setWeekOffset(Math.min(0, weekOffset + 1)); }}><ChevronRight size={17} /></button>
          </div>
        }
      />
      <dl className="cp-week-figures is-card" role="group" aria-label={t("Week totals")}>
        <div><dt>{t("Distance")}</dt><dd>{`${formatMeasure(Math.round(weekKm * 10) / 10)} km`}</dd></div>
        <div><dt>{t("Time")}</dt><dd>{formatShortDuration(weekMinutes)}</dd></div>
        <div><dt>{t("EXP week")}</dt><dd className="is-mint">{`+${formatLocaleNumber(weekXp)}`}</dd></div>
      </dl>
      <div className="cp-action-row">
        <button type="button" className="cp-cta is-mint" onClick={onAdd} aria-label={t("Log activity")}><PlusCircle size={19} /> {t("Capture")}</button>
        <Link to="/import" className="cp-ghost"><ScanLine size={18} /> {t("Screenshot import")}</Link>
      </div>
      <div className="cp-filter-bar">
        <CpChips value={filter} options={typeOptions} onChange={setFilter} label={t("Filter by type")} />
        <div className="cp-filter-selects filter-row">
          <label className="select-wrap">
            <ActivityIcon size={15} />
            <select aria-label={t("Source")} value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)}>
              <option value="all">{t("All sources")}</option>
              <option value="Garmin">{t("Garmin")}</option><option value="Screenshot">{t("Screenshot")}</option><option value="Camera">{t("Camera")}</option><option value="Manual">{t("Manual")}</option>
            </select>
            <ChevronDown size={14} />
          </label>
          <label className="select-wrap">
            <Clock3 size={15} />
            <select aria-label={t("Period")} value={range} onChange={(e) => { setRange(e.target.value as Range); if (e.target.value === "week") setWeekOffset(0); }}>
              <option value="week">{t("Calendar week")}</option>
              <option value="7d">{t("7 days")}</option>
              <option value="30d">{t("30 days")}</option>
              <option value="all">{t("Any time")}</option>
            </select>
            <ChevronDown size={14} />
          </label>
          <span className="result-count">
            {tFormat("{count} {label}", { count: formatLocaleNumber(filtered.length), label: filtered.length === 1 ? t("activity") : t("activities") })}
          </span>
        </div>
      </div>
      {cloudState === "loading" && <div className="empty-state" role="status">{t("Loading your activities…")}</div>}
      {cloudState === "error" && <div className="empty-state" role="alert">{t("Could not load cloud activities. Refresh to try again.")}</div>}
      {cloudState !== "loading" && cloudState !== "error" && (
        <>
          <ActivityList activities={filtered} detail />
          {range === "week" && filtered.length === 0 && activities.length > 0 && (
            <button type="button" className="cp-ghost" style={{ marginTop: 12, width: "100%" }} onClick={() => setRange("all")}>{t("Show all activities")}</button>
          )}
        </>
      )}
    </>
  );
}
