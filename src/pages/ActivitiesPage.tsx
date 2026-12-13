import { Activity as ActivityIcon, ChevronDown, Clock3, ListFilter, Plus } from "lucide-react";
import { useState } from "react";
import type { Activity } from "../../shared/domain/activity/activity.ts";
import { ActivityList } from "../components/ActivityList";
import { PageHeading } from "../components/PageHeading";
import { activityTypes } from "../features/activities/activityXp";
import { formatLocaleNumber, t, tFormat, type TranslationKey } from "../i18n/i18n";

export function ActivitiesPage({
  activities,
  cloudState,
  onAdd,
}: {
  activities: Activity[];
  cloudState: "local" | "loading" | "ready" | "error";
  onAdd: () => void;
}) {
  const [filter, setFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [range, setRange] = useState("all");
  const filtered = activities.filter((item) => {
    const origins = item.sourceOrigins ?? [item.source === "provider" ? "Garmin" : item.source === "screenshot" ? "Screenshot" : item.source === "camera" || item.source === "nose_counter" ? "Camera" : "Manual"];
    return (filter === "all" || item.type === filter)
      && (sourceFilter === "all" || origins.includes(sourceFilter))
      && (range === "all" || Date.now() - new Date(item.date).getTime() <= (range === "7d" ? 7 : 30) * 86400000);
  });
  return (
    <>
      <PageHeading
        eyebrow={t("THE JOURNEY SO FAR")}
        title={t("Every move counts.")}
        detail={t("Your activity, effort, and earned XP.")}
        action={
          <button className="primary-button" onClick={onAdd}>
            <Plus size={17} /> {t("Log activity")}
          </button>
        }
      />
      <div className="filter-row">
        <label className="select-wrap">
          <ListFilter size={15} />
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">{t("All activities")}</option>
            {activityTypes.map((type) => (
              <option key={type} value={type}>{t(type as TranslationKey)}</option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
        <label className="select-wrap">
          <ActivityIcon size={15} />
          <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)}>
            <option value="all">{t("All sources")}</option>
            <option value="Garmin">{t("Garmin")}</option><option value="Screenshot">{t("Screenshot")}</option><option value="Camera">{t("Camera")}</option><option value="Manual">{t("Manual")}</option>
          </select>
          <ChevronDown size={14} />
        </label>
        <label className="select-wrap">
          <Clock3 size={15} />
          <select value={range} onChange={(e) => setRange(e.target.value)}>
            <option value="all">{t("Any time")}</option>
            <option value="7d">{t("7 days")}</option>
            <option value="30d">{t("30 days")}</option>
          </select>
          <ChevronDown size={14} />
        </label>
        <span className="result-count">
          {tFormat("{count} {label}", { count: formatLocaleNumber(filtered.length), label: filtered.length === 1 ? t("activity") : t("activities") })}
        </span>
      </div>
      {cloudState === "loading" && <div className="empty-state" role="status">{t("Loading your activities…")}</div>}
      {cloudState === "error" && <div className="empty-state" role="alert">{t("Could not load cloud activities. Refresh to try again.")}</div>}
      {cloudState !== "loading" && cloudState !== "error" && <ActivityList activities={filtered} />}
    </>
  );
}
