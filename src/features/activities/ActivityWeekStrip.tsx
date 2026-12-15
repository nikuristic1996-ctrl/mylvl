import { useRef, type KeyboardEvent } from "react";
import { formatLocaleDate, t, tFormat } from "../../i18n/i18n";
import { weekDays, dayCounts } from "./activityDays";
import { zurichNoon } from "./activityWeek";
import type { Activity } from "../../../shared/domain/activity/activity.ts";

/**
 * Week strip (Phase 9.4b): Monday to Sunday of a Zurich calendar week as seven buttons with weekday and date.
 * Days with (filtered) activities carry a marker; the selected day is highlighted and announced with
 * aria-pressed. Arrow keys, Home and End move between the days.
 */
export function ActivityWeekStrip({ monday, today, selected, activities, onSelect }: { monday: string; today: string; selected: string | null; activities: readonly Activity[]; onSelect: (day: string) => void }) {
  const days = weekDays(monday);
  const counts = dayCounts(activities, monday);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const move = (event: KeyboardEvent, index: number) => {
    const next = event.key === "ArrowRight" ? index + 1 : event.key === "ArrowLeft" ? index - 1 : event.key === "Home" ? 0 : event.key === "End" ? 6 : null;
    if (next === null || next < 0 || next > 6) return;
    event.preventDefault();
    onSelect(days[next]);
    buttons.current[next]?.focus();
  };
  return (
    <div className="cp-day-strip" role="group" aria-label={t("Days of the week")}>
      {days.map((day, index) => {
        const count = counts[index];
        const at = zurichNoon(day);
        const isSelected = day === selected;
        const label = `${formatLocaleDate(at, { weekday: "long", day: "numeric", month: "long" })} · ${count === 0 ? t("no activity") : tFormat(count === 1 ? "{count} activity" : "{count} activities", { count })}${day === today ? ` · ${t("Today")}` : ""}`;
        return (
          <button
            type="button"
            key={day}
            ref={(element) => { buttons.current[index] = element; }}
            className={`cp-day${isSelected ? " is-selected" : ""}${count ? " has-activity" : ""}${day === today ? " is-today" : ""}`}
            aria-pressed={isSelected}
            aria-label={label}
            data-day={day}
            onClick={() => onSelect(day)}
            onKeyDown={(event) => move(event, index)}
          >
            <span className="cp-day-name" aria-hidden="true">{formatLocaleDate(at, { weekday: "short" }).replace(/\.$/, "")}</span>
            <span className="cp-day-date" aria-hidden="true">{formatLocaleDate(at, { day: "numeric" }).replace(/\.$/, "")}</span>
            <span className="cp-day-mark" aria-hidden="true">{count > 1 ? count : ""}</span>
          </button>
        );
      })}
    </div>
  );
}
