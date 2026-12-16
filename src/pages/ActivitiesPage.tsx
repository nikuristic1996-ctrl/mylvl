import { Activity as ActivityIcon, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock3, ListFilter, PlusCircle, RotateCcw, ScanLine } from "lucide-react";
import { useId, useState } from "react";
import { Link } from "react-router-dom";
import type { Activity, ActivityType } from "../../shared/domain/activity/activity.ts";
import { ActivityList } from "../components/ActivityList";
import { CpPageTitle } from "../components/cp/ui";
import { formatLocaleDate, formatLocaleNumber, formatMeasure, t, tFormat, formatShortDuration, type TranslationKey } from "../i18n/i18n";
import { activitiesOnZurichDay, ALL_SOURCES, defaultSelectedDay, filterActivities, weekDays } from "../features/activities/activityDays";
import { ActivityTypeFilter } from "../features/activities/ActivityTypeFilter";
import { ActivityWeekStrip } from "../features/activities/ActivityWeekStrip";
import { activitiesInZurichWeek, addCalendarDays, isoWeekOfDay, zurichDay, zurichNoon, zurichWeekMonday } from "../features/activities/activityWeek";

/** Every activity type of the shared model (manual, screenshot, Garmin and camera). */
export const allActivityTypes: ActivityType[] = ["Running", "Walking", "Cycling", "Swimming", "Strength", "Bodyweight", "Yoga", "Pilates", "Push-ups", "Squats", "Sit-ups", "Plank", "Pull-ups", "Other"];
type Range = "week" | "7d" | "30d" | "all";
const DAY = 86_400_000;
const RANGE_LABEL: Record<Exclude<Range, "week">, "Last 7 days" | "Last 30 days" | "All activities"> = { "7d": "Last 7 days", "30d": "Last 30 days", all: "All activities" };
const RANGE_OPTION: Record<Range, "Calendar week" | "7 days" | "30 days" | "Any time"> = { week: "Calendar week", "7d": "7 days", "30d": "30 days", all: "Any time" };
const SOURCE_OPTIONS = [["Garmin", "Garmin"], ["Screenshot", "Screenshot"], ["Camera", "Camera"], ["Manual", "Manual"]] as const;

/**
 * Activities (Phase 8.2; redesigned in 9.4b). Capture and screenshot import on top, the combined filters
 * (several activity types, source, period), then the Zurich calendar week: navigation, week totals and a
 * strip of seven days. In the calendar-week period only the selected day is listed; the other periods keep
 * a plain list of the whole range, so the full history stays reachable. Activity data is only read.
 * Phase 9.5d: the week comes first; the three filters fold into one «Filters» row that names the active filters
 * and their count, and opens the unchanged fields (multiple types, source, period).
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
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterPanelId = useId();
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
  const sourceLabel = SOURCE_OPTIONS.find(([value]) => value === sourceFilter)?.[1];
  const activeFilters = [
    ...(types.length === 1 ? [t(types[0] as TranslationKey)] : types.length > 1 ? [tFormat("{count} activity types", { count: types.length })] : []),
    ...(sourceFilter !== ALL_SOURCES && sourceLabel ? [t(sourceLabel)] : []),
    ...(range !== "week" ? [t(RANGE_OPTION[range])] : []),
  ];
  const filterSummary = activeFilters.join(" · ");
  return (
    <div className="cp-activities">
      <CpPageTitle title={t("Activities")} />
      <div className="cp-capture-actions">
        <button type="button" className="cp-cta is-mint" onClick={onAdd}><PlusCircle size={19} aria-hidden="true" /> {t("Log activity")}</button>
        <Link to="/import" className="cp-ghost"><ScanLine size={18} aria-hidden="true" /> {t("Screenshot import")}</Link>
      </div>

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

      <div className={`cp-filter-bar${filtersOpen ? " is-open" : ""}`}>
        <button
          type="button"
          className="cp-filter-toggle"
          aria-expanded={filtersOpen}
          aria-controls={filterPanelId}
          data-testid="activity-filter-toggle"
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          <ListFilter size={16} aria-hidden="true" />
          <b>{t("Filters")}</b>
          {activeFilters.length > 0 && <span className="cp-filter-toggle-count"><span aria-hidden="true">{formatLocaleNumber(activeFilters.length)}</span><span className="sr-only">{tFormat("{count} active", { count: formatLocaleNumber(activeFilters.length) })}</span></span>}
          <span className="cp-filter-toggle-summary" data-testid="activity-filter-summary">{filterSummary}</span>
          <ChevronDown size={16} aria-hidden="true" className="cp-filter-toggle-chevron" />
        </button>
        {filtersOpen && (
        <section id={filterPanelId} className="cp-card cp-activity-filters" aria-label={t("Filters")} data-testid="activity-filters">
          <ActivityTypeFilter value={types} options={typeOptions} onChange={setTypes} />
          <label className="select-wrap cp-filter-field">
            <ActivityIcon size={15} aria-hidden="true" />
            <select aria-label={t("Source")} value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)}>
              <option value="all">{t("All sources")}</option>
              {SOURCE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
            </select>
            <ChevronDown size={14} aria-hidden="true" />
          </label>
          <label className="select-wrap cp-filter-field">
            <Clock3 size={15} aria-hidden="true" />
            <select aria-label={t("Period")} value={range} onChange={(e) => { const next = e.target.value as Range; setRange(next); if (next === "week") { setWeekOffset(0); setPickedDay(null); } }}>
              {(Object.keys(RANGE_OPTION) as Range[]).map((value) => <option key={value} value={value}>{t(RANGE_OPTION[value])}</option>)}
            </select>
            <ChevronDown size={14} aria-hidden="true" />
          </label>
        </section>
        )}
      </div>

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
