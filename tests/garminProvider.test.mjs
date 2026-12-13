import test from "node:test";
import assert from "node:assert/strict";
import { buildGarminActivitySearchRequest, buildGarminActivitySearchUrl, calculateAveragePaceSecondsPerKm, findPotentialDuplicateCandidates, GarminPersonalProvider, normalizeGarminActivity, normalizeGarminDurationSeconds, normalizeGarminTokenResponse, unwrapGarminActivityList } from "../supabase/functions/_shared/garmin.ts";
import { mapGarminActivityForPeki } from "../src/features/peki/garminPekiData.ts";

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
  assert.equal(item?.durationSeconds, 3600);
  assert.equal(item?.elapsedDurationSeconds, null);
  assert.equal(item?.movingDurationSeconds, null);
  assert.equal(item?.dataQuality, "complete");
});

test("preserves unknown sports as history-only and rejects malformed identities", () => {
  const unknown = normalizeGarminActivity({ activityId: 1, activityType: "unknown", startTimeGMT: "2026-01-01T00:00:00Z" });
  assert.equal(unknown?.activityType, "other", "Unknown sports remain available for history review and are not award-eligible.");
  const missingType = normalizeGarminActivity({ activityId: 3, startTimeGMT: "2026-01-01T00:00:00Z" });
  assert.equal(missingType?.activityType, "other", "A missing sport label must not silently discard an otherwise identifiable activity.");
  assert.equal(normalizeGarminActivity({ activityId: 1, activityType: "running", startTimeGMT: "not-a-date" }), null);
  const partial = normalizeGarminActivity({ activityId: "2", activityType: "running", startTimeGMT: "2026-01-01T00:00:00Z" });
  assert.equal(partial?.distanceMeters, null);
  assert.equal(partial?.durationSeconds, null);
  assert.equal(partial?.dataQuality, "partial");
});

test("normalizes the three Garmin root duration metrics independently and derives timer pace", () => {
  const item = normalizeGarminActivity({
    activityId: "duration-run", activityType: "running", startTimeGMT: "2026-12-02T08:00:00Z",
    duration: 3725.6, elapsedDuration: 3810.2, movingDuration: 3699.5,
    summaryDTO: { duration: 999, elapsedDuration: 888, movingDuration: 777 },
    distance: 12_010,
  });
  assert.equal(item?.durationSeconds, 3726);
  assert.equal(item?.elapsedDurationSeconds, 3810);
  assert.equal(item?.movingDurationSeconds, 3700);
  assert.equal(item?.dataQuality, "complete");
  assert.equal(calculateAveragePaceSecondsPerKm(item?.durationSeconds ?? null, item?.distanceMeters ?? null), 310);
});

test("rounds positive fractional seconds and rejects missing, invalid, zero, negative, and implausible values", () => {
  assert.equal(normalizeGarminDurationSeconds(3600), 3600);
  assert.equal(normalizeGarminDurationSeconds(3600.49), 3600);
  assert.equal(normalizeGarminDurationSeconds(3600.5), 3601);
  assert.equal(normalizeGarminDurationSeconds("3600.7"), 3601);
  for (const invalid of [null, undefined, "", "bad", 0, -0.1, 0.4, Infinity, NaN, 172_800.1, "172801"]) {
    assert.equal(normalizeGarminDurationSeconds(invalid), null, `Expected ${String(invalid)} to be rejected`);
  }
  assert.equal(calculateAveragePaceSecondsPerKm(null, 5000), null);
  assert.equal(calculateAveragePaceSecondsPerKm(1800, null), null);
  assert.equal(calculateAveragePaceSecondsPerKm(1800, 0), null);
});

test("missing root duration fields remain null and nested duration lookalikes are not used", () => {
  const nested = normalizeGarminActivity({
    activityId: "nested-only", activityType: "running", startTimeGMT: "2026-12-02T08:00:00Z",
    summaryDTO: { duration: 1800, elapsedDuration: 1810, movingDuration: 1790 }, distance: 5000,
  });
  assert.equal(nested?.durationSeconds, null);
  assert.equal(nested?.elapsedDurationSeconds, null);
  assert.equal(nested?.movingDurationSeconds, null);
  assert.equal(nested?.dataQuality, "partial");
  const invalid = normalizeGarminActivity({
    activityId: "invalid-root", activityType: "running", startTimeGMT: "2026-12-02T08:00:00Z",
    duration: "n/a", elapsedDuration: -2, movingDuration: 200_000, distance: 5000,
  });
  assert.equal(invalid?.durationSeconds, null);
  assert.equal(invalid?.elapsedDurationSeconds, null);
  assert.equal(invalid?.movingDurationSeconds, null);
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

test("cross-source duplicate matching is time-aware and uses the configured local timezone", () => {
  const imported = normalizeGarminActivity({ activityId: 9, activityType: "running", startTimeGMT: "2026-11-29T08:30:00Z", distance: 10000 });
  assert.ok(imported);
  const exact = [{ id: "a", activity_type: "Running", activity_date: "2026-11-29T08:35:00Z", distance_km: 10, distance: null }];
  assert.deepEqual(findPotentialDuplicateCandidates(imported, exact), ["a"]);
  assert.deepEqual(findPotentialDuplicateCandidates(imported, [{ ...exact[0], activity_date: "2026-11-29T09:00:00Z" }]), []);
  assert.deepEqual(findPotentialDuplicateCandidates(imported, [{ ...exact[0], distance_km: 8 }]), []);
  assert.deepEqual(findPotentialDuplicateCandidates(imported, [exact[0], { ...exact[0], id: "b" }]), ["a", "b"]);

  const nearSwissMidnight = normalizeGarminActivity({
    activityId: 10, activityType: "running", startTimeGMT: "2026-11-29T23:30:00Z", distance: 10000,
  });
  assert.ok(nearSwissMidnight);
  const swissLocalEquivalent = [{
    id: "local", activity_type: "Running", activity_date: "2026-11-30T00:30:00+01:00", distance_km: 10, distance: null,
  }];
  assert.deepEqual(findPotentialDuplicateCandidates(nearSwissMidnight, swissLocalEquivalent, "Europe/Zurich"), ["local"]);

  // A screenshot date stored at UTC midnight has no reliable time. Its Swiss local date
  // still matches Garmin's timestamp even though their UTC date strings differ.
  const dateOnly = [{
    id: "date-only", activity_type: "Running", activity_date: "2026-11-30T00:00:00Z", distance_km: 10, distance: null,
  }];
  assert.deepEqual(findPotentialDuplicateCandidates(nearSwissMidnight, dateOnly, "Europe/Zurich"), ["date-only"]);

  // A near-time activity on the previous local day remains a separate suggestion.
  const differentLocalDay = [{
    id: "yesterday", activity_type: "Running", activity_date: "2026-11-29T21:30:00Z", distance_km: 10, distance: null,
  }];
  assert.deepEqual(findPotentialDuplicateCandidates(nearSwissMidnight, differentLocalDay, "Europe/Zurich"), []);
});

test("PEKI adapter preserves Garmin metrics and keeps absent fields unknown", () => {
  const mapped = mapGarminActivityForPeki({
    provider_activity_id: "p-1",
    activity_type: "running",
    started_at: "2026-11-29T08:30:00Z",
    duration_seconds: 1800,
    elapsed_duration_seconds: 1830,
    moving_duration_seconds: 1770,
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
    "https://personal.connectapi.garmin.com/activitylist-service/activities/search/activities?start=100&limit=100&startDate=2026-08-20&endDate=2026-11-30",
  );
  assert.equal(
    buildGarminActivitySearchUrl(1000, 1, "2026-08-20", "2026-11-30"),
    "https://personal.connectapi.garmin.com/activitylist-service/activities/search/activities?start=1000&limit=1&startDate=2026-08-20&endDate=2026-11-30",
  );
  assert.throws(() => buildGarminActivitySearchUrl(-1, 100, "2026-01-01", "2026-01-02"), /invalid_garmin_search/);
  assert.throws(() => buildGarminActivitySearchUrl(0, 101, "2026-01-01", "2026-01-02"), /invalid_garmin_search/);
  const request = buildGarminActivitySearchRequest(0, 20, "2026-11-02", "2026-12-01", "test-token");
  assert.equal(request.method, "GET");
  assert.equal(request.url, "https://personal.connectapi.garmin.com/activitylist-service/activities/search/activities?start=0&limit=20&startDate=2026-11-02&endDate=2026-12-01");
  assert.deepEqual(request.headers, { Authorization: "Bearer test-token", Accept: "application/json" });
  assert.throws(() => buildGarminActivitySearchRequest(0, 20, "2026-11-02", "2026-12-01", " "), /invalid_garmin_search/);
});

test("accepts Garmin's plain-text bearer token response and rejects empty data", () => {
  const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjE3NjQ1MDAwMDB9.signature";
  assert.equal(normalizeGarminTokenResponse("  " + jwt + "  "), jwt);
  assert.equal(normalizeGarminTokenResponse({ access_token: jwt }), null);
  assert.equal(normalizeGarminTokenResponse("long-but-not-a-jwt-token-value"), null);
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

test("classifies Garmin failures by stage without leaking request data", async () => {
  const { classifyGarminFailure, safeGarminDiagnostic, isGarminDiagnosticCode } = await import("../supabase/functions/_shared/garminDiagnostics.ts");
  assert.equal(classifyGarminFailure("token_request", 503), "garmin_token_unavailable");
  assert.equal(classifyGarminFailure("activity_search", 503), "garmin_activity_unavailable");
  assert.equal(classifyGarminFailure("activity_search", 401), "garmin_auth_failed");
  assert.equal(classifyGarminFailure("token_request", 429), "garmin_rate_limited");
  assert.equal(classifyGarminFailure("activity_search", null, "AbortError"), "garmin_timeout");
  assert.equal(classifyGarminFailure("activity_search", null, "TypeError"), "garmin_network_error");
  assert.equal(classifyGarminFailure("database", null), "garmin_storage_error");
  assert.equal(classifyGarminFailure("normalization", null), "garmin_processing_error");
  assert.equal(isGarminDiagnosticCode("garmin_storage_error"), true);
  assert.equal(isGarminDiagnosticCode("Authorization: Bearer secret"), false);
  const serialized = JSON.stringify(safeGarminDiagnostic("garmin_activity_unavailable", "activity_search", 503));
  assert.equal(serialized.includes("secret"), false);
  assert.equal(serialized.includes("token"), false);
  assert.deepEqual(JSON.parse(serialized), {
    event: "garmin_sync_failed", code: "garmin_activity_unavailable", stage: "activity_search", httpStatus: 503,
  });
});
