import { Accessibility, ArrowUpFromLine, BicepsFlexed, Bike, ChevronsDown, Dumbbell, Flower2, Footprints, Hourglass, MoreHorizontal, StretchHorizontal, TrendingUp, Waves } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Activity, ActivityType } from "../../../shared/domain/activity/activity.ts";
import { t, tSafe } from "../../i18n/i18n";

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
/** One distinct icon per activity type (Phase 8.4a), shared by the activity list and the capture dialog. */
const ACTIVITY_ICONS: Record<ActivityType, LucideIcon> = {
  Running: TrendingUp, Walking: Footprints, Cycling: Bike, Swimming: Waves,
  Strength: Dumbbell, Bodyweight: Accessibility, Yoga: Flower2, Pilates: StretchHorizontal, Other: MoreHorizontal,
  "Push-ups": BicepsFlexed, Squats: ChevronsDown, "Sit-ups": ArrowUpFromLine, Plank: Hourglass, "Pull-ups": ArrowUpFromLine,
};
export function activityIcon(type: ActivityType, size = 17) {
  const Icon = ACTIVITY_ICONS[type] ?? Footprints;
  return <Icon size={size} strokeWidth={1.8} aria-hidden="true" />;
}
