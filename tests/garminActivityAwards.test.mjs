import test from "node:test";
import assert from "node:assert/strict";
import { buildActivityTimeline } from "../shared/domain/activity/activityTimeline.ts";
import { automaticAwardActivationEpoch, prepareAward, selectAutomaticGarminAwardCandidates } from "../shared/domain/exp/awardService.ts";

const screenshot = {
  id: "activity-screenshot-1", type: "Running", date: "2026-12-02T15:55:00.000Z",
  duration: 81.2, distance: 12.01, calories: 887, xp: 1201, source: "screenshot",
  validationStatus: "user_confirmed",
};
const imported = (overrides = {}) => ({
  provider_activity_id: "garmin-123", activity_type: "running", started_at: "2026-12-02T15:55:00.000Z",
  duration_seconds: 4872, elapsed_duration_seconds: 4872, moving_duration_seconds: 4868,
  distance_meters: 12010, average_heart_rate_bpm: 162, maximum_heart_rate_bpm: 179,
  calories_kcal: 887, elevation_gain_meters: 42, average_cadence_steps_per_minute: 170,
  data_quality: "complete", linked_activity_id: null, exp_award_status: "history_only",
  exp_award_reason: null, possible_duplicate_count: 0, ...overrides,
});

test("linked Garmin and screenshot activity renders once with both origins and full Garmin metrics", () => {
  const timeline = buildActivityTimeline([screenshot], [imported({ linked_activity_id: screenshot.id })]);
  assert.equal(timeline.length, 1);
  assert.deepEqual(timeline[0].sourceOrigins.sort(), ["Garmin", "Screenshot"]);
  assert.equal(timeline[0].id, screenshot.id);
  assert.equal(timeline[0].xp, screenshot.xp);
  assert.equal(timeline[0].providerDetails.timerDurationSeconds, 4872);
  assert.equal(timeline[0].providerDetails.paceSecondsPerKm, 406);
  assert.equal(timeline[0].providerDetails.averageHeartRateBpm, 162);
});

test("unlinked Garmin history is chronologically merged, visibly marked, and excluded from EXP", () => {
  const later = imported({ provider_activity_id: "garmin-later", started_at: "2026-12-03T12:00:00Z", linked_activity_id: null });
  const timeline = buildActivityTimeline([screenshot], [later]);
  assert.equal(timeline.length, 2);
  assert.equal(timeline[0].source, "provider");
  assert.equal(timeline[0].xp, 0);
  assert.deepEqual(timeline[0].sourceOrigins, ["Garmin"]);
  assert.equal(timeline[1].id, screenshot.id);
});

test("unsupported and unavailable metrics are not invented", () => {
  const timeline = buildActivityTimeline([], [
    imported({ activity_type: "unknown", provider_activity_id: "unknown" }),
    imported({ duration_seconds: null, elapsed_duration_seconds: null, moving_duration_seconds: null, distance_meters: null }),
  ]);
  assert.equal(timeline.length, 2);
  assert.equal(timeline[0].type, "Other", "Unsupported imported sports remain visible as history only.");
  assert.equal(timeline[0].xp, 0);
  assert.equal(timeline[0].distance, 12.01, "Known Garmin distance remains visible.");
  assert.equal(timeline[1].duration, 0);
  assert.equal(timeline[1].distance, undefined, "Missing distance remains unavailable.");
  assert.equal(timeline[1].providerDetails.paceSecondsPerKm, null);
});

test("server award service uses the shared game engine for Garmin provider records", () => {
  const reservation = {
    duplicate: false, activity_id: "synthetic-activity", status: "pending", daily_metric_before: 0,
    activity: {
      activity_type: "Running", source: "garmin", source_key: "garmin:synthetic", validation_status: "provider_verified",
      duration_minutes: 63, distance_km: 6.3, distance_meters: 6300, active_calories: 500, metadata: {},
    },
  };
  const award = prepareAward(reservation, "00000000-0000-4000-8000-000000000001");
  assert.equal(award.status, "eligible");
  assert.equal(award.xp, 630);
  assert.equal(award.validationStatus, "provider_verified");
  assert.equal(award.ruleVersion, "1.0.0");
});

test("daily cap is calculated by the shared engine using prior activity-day awards", () => {
  const reservation = {
    duplicate: false, activity_id: "synthetic-activity", status: "pending", daily_metric_before: 29,
    activity: {
      activity_type: "running", source: "garmin", validation_status: "provider_verified",
      duration_minutes: 63, distance_km: 6.3, distance_meters: 6300, metadata: {},
    },
  };
  const award = prepareAward(reservation, "00000000-0000-4000-8000-000000000002");
  assert.ok(award.xp > 0 && award.xp < 630, "only the remaining daily-cap portion receives full EXP");
});

test("incomplete, unsupported, or unvalidated values cannot mint Garmin EXP", () => {
  const reservation = {
    duplicate: false, activity_id: "synthetic-activity", status: "pending", daily_metric_before: 0,
    activity: { activity_type: "walking", source: "garmin", validation_status: "provider_verified", duration_minutes: 20, distance_km: 2, metadata: {} },
  };
  const award = prepareAward(reservation, "00000000-0000-4000-8000-000000000003");
  assert.equal(award.xp, 0);
  assert.equal(award.status, "ineligible");
});


test("a linked Garmin import outside the loaded Activities page is not projected as a duplicate row", () => {
  const timeline = buildActivityTimeline([], [imported({ linked_activity_id: "existing-row-on-next-page" })]);
  assert.equal(timeline.length, 0);
});

test("PEKI timeline input can include read-only Garmin history without making it linkable as a database activity", () => {
  const timeline = buildActivityTimeline([], [imported({ exp_award_status: "pre_registration" })]);
  assert.equal(timeline.length, 1);
  assert.equal(timeline[0].source, "provider");
  assert.equal(timeline[0].id.startsWith("garmin-import:"), true);
  assert.equal(timeline[0].xp, 0);
});


test("ambiguous Garmin duplicate candidates remain history-only with an explicit count", () => {
  const timeline = buildActivityTimeline([], [imported({
    possible_duplicate_count: 2, exp_award_status: "duplicate_review", exp_award_reason: "ambiguous_activity_match",
  })]);
  assert.equal(timeline[0].xp, 0);
  assert.equal(timeline[0].providerDetails.possibleDuplicateCount, 2);
  assert.equal(timeline[0].providerDetails.awardStatus, "duplicate_review");
});

test("automatic Garmin awards fail closed unless the server flag and immutable activation timestamp are both valid", () => {
  assert.equal(automaticAwardActivationEpoch(undefined, "2026-12-04T12:00:00Z"), null);
  assert.equal(automaticAwardActivationEpoch("false", "2026-12-04T12:00:00Z"), null);
  assert.equal(automaticAwardActivationEpoch("true", undefined), null);
  assert.equal(automaticAwardActivationEpoch("true", "2026-12-04"), null);
  assert.equal(automaticAwardActivationEpoch("true", "not-a-date"), null);
  assert.equal(automaticAwardActivationEpoch("true", "2026-12-04T12:00:00Z"), Date.parse("2026-12-04T12:00:00Z"));
  // Phase 9.4f: PostgREST serializes timestamptz with microseconds; this value made every sync fail before.
  assert.equal(automaticAwardActivationEpoch("true", "2026-12-15T21:41:23.157947+00:00"), Date.parse("2026-12-15T21:41:23.157+00:00"));
  assert.equal(automaticAwardActivationEpoch("true", "2026-12-15T21:41:23.1579471+00:00"), null);
});

test("automatic Garmin awards select eligible or unfinished activities after activation; incomplete only when re-synced", () => {
  const activation = Date.parse("2026-12-04T12:00:00Z");
  const syncIds = new Set(["new-after-activation", "new-before-activation", "current-incomplete"]);
  const rows = [
    { provider_activity_id: "new-after-activation", started_at: "2026-12-04T12:00:00Z", reason: "eligible" },
    { provider_activity_id: "new-before-activation", started_at: "2026-12-04T11:59:59Z", reason: "eligible" },
    // Imported by an earlier sync whose award step failed (Phase 9.4c.2 retry): still after activation.
    { provider_activity_id: "earlier-sync-after-activation", started_at: "2026-12-04T12:30:00Z", reason: "eligible" },
    { provider_activity_id: "unfinished-reservation", started_at: "2026-12-04T12:40:00Z", reason: "pending" },
    { provider_activity_id: "old-incomplete", started_at: "2026-12-04T12:45:00Z", reason: "awaiting_data" },
    { provider_activity_id: "current-duplicate", started_at: "2026-12-04T12:30:00Z", reason: "duplicate_suppressed" },
    { provider_activity_id: "current-review", started_at: "2026-12-04T12:31:00Z", reason: "duplicate_review" },
    { provider_activity_id: "current-implausible", started_at: "2026-12-04T12:32:00Z", reason: "requires_review" },
    { provider_activity_id: "current-incomplete", started_at: "2026-12-04T12:30:00Z", reason: "awaiting_data" },
    { provider_activity_id: "current-future", started_at: "2026-12-05T12:00:00Z", reason: "eligible" },
  ];
  const selected = selectAutomaticGarminAwardCandidates(rows, syncIds, activation, Date.parse("2026-12-04T13:00:00Z"));
  // awaiting_data from this exact sync is re-reserved so the database re-checks fresh measurements.
  assert.deepEqual(selected.map((row) => row.provider_activity_id),
    ["new-after-activation", "earlier-sync-after-activation", "unfinished-reservation", "current-incomplete"]);
  assert.deepEqual(selectAutomaticGarminAwardCandidates(rows, syncIds, null), []);
});
