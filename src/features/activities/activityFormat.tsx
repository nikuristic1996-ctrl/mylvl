import type { Activity, ActivityType } from "../../../shared/domain/activity/activity.ts";
import { t, tSafe } from "../../i18n/i18n";
import { ActivityTypeIcon } from "./activityIcons";

export function formatActivitySeconds(value: number | null) {
  if (value === null || !Number.isFinite(value) || value <= 0) return "—";
  const total = Math.round(value);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}` : `${minutes}:${String(seconds).padStart(2, "0")}`;
}
export function formatActivityPace(value: number | null) {
  if (value === null || !Number.isFinite(value) || value <= 0) return "—";
  return `${Math.floor(value / 60)}:${String(Math.round(value % 60)).padStart(2, "0")} /km`;
}
export function activityValidationLabel(status: NonNullable<Activity["validationStatus"]>) {
  const labels: Record<NonNullable<Activity["validationStatus"]>, string> = {
    unverified: "Unverified",
    user_confirmed: t("User confirmed"),
    provider_verified: t("Provider verified"),
    pose_validated: t("Camera checked"),
    pending_review: t("Pending review"),
    rejected: t("Not eligible for EXP"),
    demo: t("Demo only"),
    legacy_unreviewed: t("Legacy record"),
  };
  return tSafe(labels[status]);
}
/** One distinct icon per activity type (Phase 8.4a; figures since 9.4b), shared by the activity list and the capture dialog. */
export function activityIcon(type: ActivityType, size = 17) {
  return <ActivityTypeIcon type={type} size={size} />;
}

/** Only known validation states get a label; unknown values (e.g. older import states) show nothing. */
export const validationText = (item: Activity) => {
  if (!item.validationStatus) return null;
  // Garmin import rows carry the timeline's placeholder status; their EXP state is shown separately (Phase 9.4b).
  if (item.id.startsWith("garmin-import:") && item.validationStatus === "unverified") return null;
  const label = activityValidationLabel(item.validationStatus);
  return label && label !== "—" ? label : null;
};

/** Notes of an activity; the timeline's placeholder notes on Garmin import rows are replaced by the EXP label (Phase 9.4b). */
export const userNotes = (item: Activity) => (item.id.startsWith("garmin-import:") ? null : item.notes || null);

