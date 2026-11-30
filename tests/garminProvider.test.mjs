import test from "node:test";
import assert from "node:assert/strict";
import { buildGarminActivitySearchUrl, findPotentialDuplicateCandidates, GarminPersonalProvider, normalizeGarminActivity, normalizeGarminTokenResponse, unwrapGarminActivityList } from "../supabase/functions/_shared/garmin.ts";
import { mapGarminActivityForPeki } from "../src/garminPekiData.ts";

test("normalizes documented Garmin summary fields without inventing absent metrics", () => {
  const item = normalizeGarminActivity({
    activityId: 90210,
    activityTypeDTO: { typeKey: "running" },
    startTimeGMT: "2026-11-29T08:30:00Z",
    duration: 3600,
    distance: 10000,
    averageHR: 144,
    calories: 620,
  });
  assert.equal(item?.providerActivityId, "90210");
  assert.equal(item?.activityType, "running");
  assert.equal(item?.distanceMeters, 10000);
  assert.equal(item?.averageHeartRateBpm, 144);
  assert.equal(item?.maximumHeartRateBpm, null);
  assert.equal(item?.averageCadenceStepsPerMinute, null);
  assert.equal(item?.dataQuality, "complete");
});

test("rejects unknown or malformed activity identities and preserves missing values", () => {
  assert.equal(normalizeGarminActivity({ activityId: 1, activityType: "unknown", startTimeGMT: "2026-01-01T00:00:00Z" }), null);
  assert.equal(normalizeGarminActivity({ activityId: 1, activityType: "running", startTimeGMT: "not-a-date" }), null);
  const partial = normalizeGarminActivity({ activityId: "2", activityType: "running", startTimeGMT: "2026-01-01T00:00:00Z" });
  assert.equal(partial?.distanceMeters, null);
  assert.equal(partial?.durationSeconds, null);
  assert.equal(partial?.dataQuality, "partial");
});

test("normalizes list wrappers and rejects unknown response shapes", () => {
  assert.equal(unwrapGarminActivityList([{ activityId: 1 }]).length, 1);
  assert.equal(unwrapGarminActivityList({ activities: [1, 2] }).length, 2);
  assert.throws(() => unwrapGarminActivityList({ unexpected: [] }), /garmin_response_shape/);
});

test("provider capabilities keep Personal API owner-pull-only", () => {
  const provider = new GarminPersonalProvider();
  assert.equal(provider.capabilities.pullSync, true);
  assert.equal(provider.capabilities.oauthPerUser, false);
  assert.equal(provider.capabilities.pushDelivery, false);
  assert.equal(provider.capabilities.healthSummaries, false);
});

test("possible screenshot duplicate requires same date, type, and close distance", () => {
  const imported = normalizeGarminActivity({ activityId: 9, activityType: "running", startTimeGMT: "2026-11-29T08:30:00Z", distance: 10000 });
  assert.ok(imported);
  const exact = [{ id: "a", activity_type: "running", activity_date: "2026-11-29T09:00:00Z", distance_km: 10, distance: null }];
  assert.deepEqual(findPotentialDuplicateCandidates(imported, exact), ["a"]);
  assert.deepEqual(findPotentialDuplicateCandidates(imported, [{ ...exact[0], activity_date: "2026-11-30T09:00:00Z" }]), []);
  assert.deepEqual(findPotentialDuplicateCandidates(imported, [{ ...exact[0], distance_km: 8 }]), []);
  assert.deepEqual(findPotentialDuplicateCandidates(imported, [exact[0], { ...exact[0], id: "b" }]), ["a", "b"]);
});

test("PEKI adapter preserves Garmin metrics and keeps absent fields unknown", () => {
  const mapped = mapGarminActivityForPeki({
    provider_activity_id: "p-1",
    activity_type: "running",
    started_at: "2026-11-29T08:30:00Z",
    duration_seconds: 1800,
    distance_meters: 5000,
    average_heart_rate_bpm: null,
    maximum_heart_rate_bpm: null,
    calories_kcal: null,
    average_cadence_steps_per_minute: null,
    data_quality: "partial",
    linked_activity_id: null,
  });
  assert.equal(mapped.distanceMeters, 5000);
  assert.equal(mapped.averageHeartRateBpm, null);
  assert.equal(mapped.linkedActivityId, null);
  assert.equal("xp" in mapped, false);
});

test("uses the documented paginated Personal API activity search contract", () => {
  assert.equal(
    buildGarminActivitySearchUrl(100, 100, "2026-08-20", "2026-11-30"),
    "https://connectapi.garmin.com/activitylist-service/activities/search/activities?start=100&limit=100&startDate=2026-08-20&endDate=2026-11-30",
  );
  assert.throws(() => buildGarminActivitySearchUrl(-1, 100, "2026-01-01", "2026-01-02"), /invalid_garmin_search/);
  assert.throws(() => buildGarminActivitySearchUrl(0, 101, "2026-01-01", "2026-01-02"), /invalid_garmin_search/);
});

test("accepts Garmin's plain-text bearer token response and rejects empty data", () => {
  const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjE3NjQ1MDAwMDB9.signature";
  assert.equal(normalizeGarminTokenResponse("  " + jwt + "  "), jwt);
  assert.equal(normalizeGarminTokenResponse({ access_token: jwt }), null);
  assert.equal(normalizeGarminTokenResponse(""), null);
});

test("rejects out-of-range values instead of persisting invalid measurements", () => {
  const item = normalizeGarminActivity({
    activityId: 99, activityTypeDTO: { typeKey: "running" },
    startTimeGMT: "2026-11-29T08:30:00Z", duration: 0, distance: 10_000,
    averageHR: 0, maxHR: 260, calories: 500, averageRunningCadenceInStepsPerMinute: 400,
  });
  assert.equal(item?.durationSeconds, null);
  assert.equal(item?.averageHeartRateBpm, null);
  assert.equal(item?.maximumHeartRateBpm, 260);
  assert.equal(item?.averageCadenceStepsPerMinute, null);
});

test("does not reinterpret an unzoned local activity time as UTC", () => {
  assert.equal(
    normalizeGarminActivity({ activityId: 100, activityType: "running", startTimeLocal: "2026-11-29T08:30:00" }),
    null,
  );
});
