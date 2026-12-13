import { Bike, Dumbbell, Footprints, Leaf, TrendingUp, Waves } from "lucide-react";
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
export function activityIcon(type: ActivityType) {
  const common = { size: 17, strokeWidth: 1.8 };
  if (type === "Running") return <TrendingUp {...common} />;
  if (type === "Cycling") return <Bike {...common} />;
  if (type === "Strength" || type === "Bodyweight")
    return <Dumbbell {...common} />;
  if (type === "Swimming") return <Waves {...common} />;
  if (type === "Yoga" || type === "Pilates") return <Leaf {...common} />;
  return <Footprints {...common} />;
}
