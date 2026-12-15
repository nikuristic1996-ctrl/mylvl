// Phase 9.4c.2: booking status of Garmin activities in the timeline and no PEKI double counting.
// Synthetic data only.
import test from "node:test";
import assert from "node:assert/strict";
import { buildActivityTimeline, GARMIN_BOOKING_STATUS_COLUMNS, GARMIN_TIMELINE_COLUMNS } from "../shared/domain/activity/activityTimeline.ts";
import { activityFromDatabaseRow } from "../shared/domain/activity/activityRow.ts";
import { selectPekiRuns } from "../shared/domain/peki/pekiRunEligibility.ts";
import { garminBookingStatus } from "../src/features/activities/activityDays.ts";

function dbRun(id, day, km, minutes, extra = {}) {
  return { id, activity_type: "running", activity_date: day + "T06:30:00.000Z", duration_minutes: minutes, distance_km: km,
    source: "screenshot", source_key: "shot:" + id, validation_status: "user_confirmed", metadata: {}, xp: 0, ...extra };
}
function garmin(pid, day, km, seconds, extra = {}) {
  return {
    provider_activity_id: pid, activity_type: "running", started_at: day + "T06:30:00.000Z",
    duration_seconds: seconds, elapsed_duration_seconds: seconds + 30, moving_duration_seconds: seconds - 20,
    distance_meters: km * 1000, average_heart_rate_bpm: 145, maximum_heart_rate_bpm: 170, calories_kcal: 400,
    elevation_gain_meters: 20, average_cadence_steps_per_minute: 165, data_quality: "complete", linked_activity_id: null,
    exp_award_status: "history_only", exp_award_reason: null, possible_duplicate_count: 0, ...extra,
  };
}
const timeline = (rows, imports) => buildActivityTimeline(rows.map(({ xp = 0, ...row }) => activityFromDatabaseRow(row, xp)), imports);

test("booking status: automatic, confirmed, legacy award, screenshot, pending, waiting, review, no EXP", () => {
  const rows = [
    dbRun("auto", "2026-11-02", 10, 55, { source: "garmin", source_key: "garmin:g-auto", xp: 1000 }),
    dbRun("conf", "2026-11-03", 8, 44, { source: "garmin", source_key: "garmin:g-conf", xp: 800 }),
    dbRun("legacy", "2026-11-04", 5, 28, { source: "garmin", source_key: "garmin:g-legacy", xp: 500 }),
    dbRun("shot", "2026-11-05", 6, 33, { xp: 600 }),
  ];
  const items = timeline(rows, [
    garmin("g-auto", "2026-11-02", 10, 3300, { linked_activity_id: "auto", exp_award_status: "awarded", exp_award_mode: "automatic" }),
    garmin("g-conf", "2026-11-03", 8, 2640, { linked_activity_id: "conf", exp_award_status: "awarded", exp_award_mode: "confirmed" }),
    garmin("g-legacy", "2026-11-04", 5, 1680, { linked_activity_id: "legacy", exp_award_status: "awarded" }),
    garmin("g-shot", "2026-11-05", 6, 1980, { linked_activity_id: "shot", exp_award_status: "duplicate_suppressed" }),
    garmin("g-pending", "2026-11-06", 7, 2300, { exp_award_status: "pending" }),
    garmin("g-wait", "2026-11-07", 7, 2300, { exp_award_status: "awaiting_data", data_quality: "partial" }),
    garmin("g-review", "2026-11-08", 7, 2300, { exp_award_status: "requires_review" }),
    garmin("g-dup", "2026-11-09", 7, 2300, { exp_award_status: "duplicate_review", possible_duplicate_count: 1 }),
    garmin("g-walk", "2026-11-10", 3, 2300, { activity_type: "walking", exp_award_status: "unsupported" }),
    garmin("g-mode-forged", "2026-11-11", 7, 2300, { exp_award_mode: "everything" }),
  ]);
  const byKey = Object.fromEntries(items.map((item) => [item.id, garminBookingStatus(item)?.key]));
  assert.deepEqual(byKey, {
    auto: "auto_booked", conf: "confirmed_booked", legacy: "confirmed_booked", shot: "screenshot_paid",
    "garmin-import:g-pending": "pending", "garmin-import:g-wait": "awaiting_data", "garmin-import:g-review": "review",
    "garmin-import:g-dup": "review", "garmin-import:g-walk": "no_exp", "garmin-import:g-mode-forged": "no_exp",
  });
  assert.equal(items.find((item) => item.id === "garmin-import:g-mode-forged").providerDetails.awardMode, undefined, "unknown modes are ignored");
  // Non-booked Garmin rows never carry EXP, so no estimate can be displayed as booked.
  for (const item of items.filter((entry) => entry.id.startsWith("garmin-import:"))) assert.equal(item.xp, 0);
  // Activities without any Garmin data have no Garmin status.
  assert.equal(garminBookingStatus(timeline([dbRun("manual", "2026-11-12", 4, 25, { source: "manual" })], [])[0]), null);
});

test("change markers keep the booked EXP and only report the changed fields", () => {
  const [item] = timeline([dbRun("auto", "2026-11-02", 10, 55, { source: "garmin", xp: 1000 })], [
    garmin("g-auto", "2026-11-02", 10.4, 3300, { linked_activity_id: "auto", exp_award_status: "awarded", exp_award_mode: "automatic",
      provider_changed_at: "2026-11-20T08:00:00.000Z", provider_change_fields: ["distance_meters", 7, null] }),
  ]);
  assert.deepEqual(garminBookingStatus(item), { key: "auto_booked", changed: true });
  assert.deepEqual(item.providerDetails.providerChangeFields, ["distance_meters"]);
  assert.equal(item.xp, 1000, "EXP stay as booked");
  assert.equal(item.distance, 10, "the MYLVL activity keeps the booking basis");
});

test("no PEKI double counting: a Garmin-booked activity and its import are one run", () => {
  const rows = [dbRun("auto", "2026-11-03", 10, 55, { source: "garmin", source_key: "garmin:g-auto", xp: 1000, validation_status: "provider_verified" })];
  for (const mode of ["automatic", "confirmed", undefined]) {
    const items = timeline(rows, [garmin("g-auto", "2026-11-03", 10, 3300, { linked_activity_id: "auto", exp_award_status: "awarded", exp_award_mode: mode })]);
    assert.equal(items.length, 1, "the booked import never materializes a second row");
    const selection = selectPekiRuns(items, { from: "2026-11-01", to: "2026-11-07" });
    assert.equal(selection.used.length, 1, String(mode));
  }
  // A screenshot run paid before the Garmin import: still one run.
  const shot = timeline([dbRun("shot", "2026-11-03", 10, 55, { xp: 1000 })],
    [garmin("g-shot", "2026-11-03", 10, 3300, { linked_activity_id: "shot", exp_award_status: "duplicate_suppressed" })]);
  assert.equal(selectPekiRuns(shot, { from: "2026-11-01", to: "2026-11-07" }).used.length, 1);
});

test("booking status columns are a separate, additive read (PEKI columns unchanged)", () => {
  assert.equal(GARMIN_BOOKING_STATUS_COLUMNS, "provider_activity_id,exp_award_mode,provider_changed_at,provider_change_fields");
  for (const column of ["exp_award_mode", "provider_changed_at", "provider_change_fields"]) assert.equal(GARMIN_TIMELINE_COLUMNS.split(",").includes(column), false);
});
