import type { Activity } from "../../../shared/domain/activity/activity.ts";
import { t, type TranslationKey } from "../../i18n/i18n";
import { garminBookingStatus, type GarminBookingStatus } from "./activityDays";

const LABEL: Record<GarminBookingStatus["key"], TranslationKey> = {
  auto_booked: "Automatically booked",
  confirmed_booked: "Confirmed and booked",
  screenshot_paid: "Paid via screenshot",
  pending: "Booking pending",
  awaiting_data: "Waiting for data",
  review: "Review needed",
  no_exp: "No EXP booked",
};

/** Compact Garmin booking status (Phase 9.4c.2). Estimates are never shown here, only stored bookings. */
export function GarminStatusChips({ item }: { item: Activity }) {
  const status = garminBookingStatus(item);
  if (!status) return null;
  return (
    <>
      <small className={`garmin-status-chip is-${status.key}`} data-testid="garmin-status-chip" data-status={status.key}>{t(LABEL[status.key])}</small>
      {status.changed && <small className="garmin-status-chip is-changed" data-testid="garmin-changed-chip">{t("Changed in Garmin")}</small>}
    </>
  );
}
