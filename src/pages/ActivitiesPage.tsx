import { Activity as ActivityIcon, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock3, PlusCircle, RotateCcw, ScanLine } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import type { Activity, ActivityType } from "../../shared/domain/activity/activity.ts";
import { ActivityList, formatShortDuration } from "../components/ActivityList";
import { CpPageTitle } from "../components/cp/ui";
import { formatLocaleDate, formatLocaleNumber, formatMeasure, t, tFormat } from "../i18n/i18n";
import { activitiesOnZurichDay, ALL_SOURCES, defaultSelectedDay, filterActivities, weekDays } from "../features/activities/activityDays";
import { ActivityTypeFilter } from "../features/activities/ActivityTypeFilter";
import { ActivityWeekStrip } from "../features/activities/ActivityWeekStrip";
import { activitiesInZurichWeek, addCalendarDays, isoWeekOfDay, zurichDay, zurichNoon, zurichWeekMonday } from "../features/activities/activityWeek";

/** Every activity type of the shared model (manual, screenshot, Garmin and camera). */
export const allActivityTypes: ActivityType[] = ["Running", "Walking", "Cycling", "Swimming", "Strength", "Bodyweight", "Yoga", "Pilates", "Push-ups", "Squats", "Sit-ups", "Plank", "Pull-ups", "Other"];
type Range = "week" | "7d" | "30d" | "all";
const DAY = 86_400_000;
const RANGE_LABEL: Record<Exclude<Range, "week">, "Last 7 days" | "Last 30 days" | "All activities"> = { "7d": "Last 7 days", "30d": "Last 30 days", all: "All activities" };

/**
 * Activities (Phase 8.2; redesigned in 9.4b). Capture and screenshot import on top, the combined filters
 * (several activity types, source, period), then the Zurich calendar week: navigation, week totals and a
 * strip of seven days. In the calendar-week period only the selected day is listed; the other periods keep
 * a plain list of the whole range, so the full history stays reachable. Activity data is only read.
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
  const [types, setTypes] = useState<ActivityType[]>([]);
  const [sourceFilter, setSourceFilter] = useState(ALL_SOURCES);
  const [range, setRange] = useState<Range>("week");
  const [weekOffset, setWeekOffset] = useState(0);
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  // Calendar weeks and days follow Europe/Zurich (Mon–Sun) whatever the device time zone is (Phase 9.1a).
  const now = Date.now();
  const today = zurichDay(now) ?? "";
  const currentMonday = zurichWeekMonday(now) ?? "";
  const shownMonday = addCalendarDays(currentMonday, weekOffset * 7);
  const shownSunday = addCalendarDays(shownMonday, 6);
  const filter = { types, source: sourceFilter };
  const weekItems = activitiesInZurichWeek(activities, shownMonday);
  const weekFiltered = filterActivities(weekItems, filter);
  const selectedDay = pickedDay && weekDays(shownMonday).includes(pickedDay) ? pickedDay : defaultSelectedDay(shownMonday, today, weekFiltered, weekItems);
  const inRange = range === "week" ? [] : activities.filter((item) => range === "all" || now - new Date(item.date).getTime() <= (range === "7d" ? 7 : 30) * DAY);
  const shown = range === "week" ? activitiesOnZurichDay(weekFiltered, selectedDay) : filterActivities(inRange, filter);
  const weekKm = weekItems.reduce((sum, item) => sum + (item.distance ?? 0), 0);
  const weekMinutes = weekItems.reduce((sum, item) => sum + item.duration, 0);
  const weekXp = weekItems.reduce((sum, item) => sum + item.xp, 0);
  const typeOptions = allActivityTypes.filter((type) => types.includes(type) || activities.some((item) => item.type === type));
  const filtersActive = types.length > 0 || sourceFilter !== ALL_SOURCES;
  const weekLabel = `${tFormat("CW {week}", { week: isoWeekOfDay(shownMonday).week })} · ${formatLocaleDate(zurichNoon(shownMonday), { day: "numeric", month: "numeric" })}–${formatLocaleDate(zurichNoon(shownSunday), { day: "numeric", month: "numeric" })}`;
  const goToWeek = (offset: number) => { setRange("week"); setWeekOffset(offset); setPickedDay(null); };
  const countLabel = tFormat("{count} {label}", { count: formatLocaleNumber(shown.length), label: shown.length === 1 ? t("activity") : t("activities") });
  const resultTitle = range === "week" ? formatLocaleDate(zurichNoon(selectedDay), { weekday: "long", day: "numeric", month: "long" }) : t(RANGE_LABEL[range]);
  const resetFilters = () => { setTypes([]); setSourceFilter(ALL_SOURCES); };
  return (
    <div className="cp-activities">
      <CpPageTitle title={t("Activities")} />
      <div className="cp-capture-actions">
        <button type="button" className="cp-cta is-mint" onClick={onAdd}><PlusCircle size={19} aria-hidden="true" /> {t("Log activity")}</button>
        <Link to="/import" className="cp-ghost"><ScanLine size={18} aria-hidden="true" /> {t("Screenshot import")}</Link>
      </div>

      <section className="cp-card cp-activity-filters" aria-label={t("Filters")} data-testid="activity-filters">
        <ActivityTypeFilter value={types} options={typeOptions} onChange={setTypes} />
        <label className="select-wrap cp-filter-field">
          <ActivityIcon size={15} aria-hidden="true" />
          <select aria-label={t("Source")} value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)}>
            <option value="all">{t("All sources")}</option>
            <option value="Garmin">{t("Garmin")}</option><option value="Screenshot">{t("Screenshot")}</option><option value="Camera">{t("Camera")}</option><option value="Manual">{t("Manual")}</option>
          </select>
          <ChevronDown size={14} aria-hidden="true" />
        </label>
        <label className="select-wrap cp-filter-field">
          <Clock3 size={15} aria-hidden="true" />
          <select aria-label={t("Period")} value={range} onChange={(e) => { const next = e.target.value as Range; setRange(next); if (next === "week") { setWeekOffset(0); setPickedDay(null); } }}>
            <option value="week">{t("Calendar week")}</option>
            <option value="7d">{t("7 days")}</option>
            <option value="30d">{t("30 days")}</option>
            <option value="all">{t("Any time")}</option>
          </select>
          <ChevronDown size={14} aria-hidden="true" />
        </label>
      </section>

      <section className="cp-card cp-activity-week" aria-label={t("Calendar week")} data-testid="activity-week">
        <div className="cp-week-nav" role="group" aria-label={t("Calendar week")}>
          <button type="button" aria-label={t("Previous week")} onClick={() => goToWeek(weekOffset - 1)}><ChevronLeft size={18} /></button>
          <span aria-live="polite"><CalendarDays size={15} aria-hidden="true" />{weekLabel}</span>
          <button type="button" aria-label={t("Next week")} disabled={weekOffset >= 0} onClick={() => goToWeek(Math.min(0, weekOffset + 1))}><ChevronRight size={18} /></button>
        </div>
        <dl className="cp-week-figures" role="group" aria-label={t("Week totals")}>
          <div><dt>{t("Distance")}</dt><dd>{`${formatMeasure(Math.round(weekKm * 10) / 10)} km`}</dd></div>
          <div><dt>{t("Time")}</dt><dd>{formatShortDuration(weekMinutes)}</dd></div>
          <div><dt>{t("EXP week")}</dt><dd className="is-mint">{`+${formatLocaleNumber(weekXp)}`}</dd></div>
        </dl>
        <ActivityWeekStrip
          monday={shownMonday}
          today={today}
          selected={range === "week" ? selectedDay : null}
          activities={weekFiltered}
          onSelect={(day) => { setRange("week"); setPickedDay(day); }}
        />
      </section>

      <section className="cp-activity-results" aria-labelledby="activity-results-title" data-testid="activity-results" data-view={range === "week" ? "day" : "list"}>
        <div className="cp-activity-results-head">
          <h2 id="activity-results-title">{resultTitle}</h2>
          <span className="result-count" aria-live="polite">{countLabel}</span>
          {filtersActive && <button type="button" className="cp-link-button" onClick={resetFilters}><RotateCcw size={13} aria-hidden="true" /> {t("Reset filters")}</button>}
        </div>
        {cloudState === "loading" && <div className="empty-state" role="status">{t("Loading your activities…")}</div>}
        {cloudState === "error" && <div className="empty-state" role="alert">{t("Could not load cloud activities. Refresh to try again.")}</div>}
        {cloudState !== "loading" && cloudState !== "error" && (
          <ActivityList
            activities={shown}
            detail
            timeOnly={range === "week"}
            empty={activities.length === 0 ? undefined : (
              <div className="empty-state cp-day-empty" data-testid="activities-empty">
                <b>{range === "week" ? (filtersActive ? t("No matching activity on this day.") : t("No activity on this day.")) : t("No matching activities in this period.")}</b>
                <div className="cp-day-empty-actions">
                  {filtersActive && <button type="button" className="cp-ghost" onClick={resetFilters}>{t("Reset filters")}</button>}
                  {range !== "all" && <button type="button" className="cp-ghost" onClick={() => setRange("all")}>{t("Show all activities")}</button>}
                </div>
              </div>
            )}
          />
        )}
      </section>
    </div>
  );
}
