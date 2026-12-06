import test from "node:test";
import assert from "node:assert/strict";
import {
  GARMIN_STATUS_MAX_AGE_MS,
  getGarminSyncBlockReason,
  isGarminExpSafetyStatus,
  isGarminStatusFresh,
} from "../src/garminStatus.ts";

const safe = Object.freeze({
  expAwardsEnabled: false,
  automaticExpAwardsEnabled: false,
  automaticExpAwardsActivationPending: false,
  automaticExpAwardsActivatedAt: null,
});

test("complete fresh safe status passes the sync safety gate", () => {
  assert.equal(isGarminExpSafetyStatus(safe), true);
  assert.equal(isGarminStatusFresh(95_000, 100_000), true);
  assert.equal(getGarminSyncBlockReason({ status: safe, checkedAt: 95_000, refreshing: false, now: 100_000 }), null);
});

test("missing or malformed status is blocked", () => {
  assert.equal(isGarminExpSafetyStatus(null), false);
  assert.equal(isGarminExpSafetyStatus({ ...safe, automaticExpAwardsEnabled: undefined }), false);
  assert.match(getGarminSyncBlockReason({ status: null, checkedAt: null, refreshing: false, now: 100_000 }) ?? "", /unavailable/);
});

test("status refresh and stale data block sync", () => {
  assert.match(getGarminSyncBlockReason({ status: safe, checkedAt: 99_000, refreshing: true, now: 100_000 }) ?? "", /being checked/);
  assert.equal(isGarminStatusFresh(100_000 - GARMIN_STATUS_MAX_AGE_MS, 100_000), true);
  assert.equal(isGarminStatusFresh(100_000 - GARMIN_STATUS_MAX_AGE_MS - 1, 100_000), false);
  assert.match(getGarminSyncBlockReason({ status: safe, checkedAt: 1, refreshing: false, now: 100_000 }) ?? "", /stale/);
});

test("manual EXP enabled blocks sync", () => {
  assert.match(getGarminSyncBlockReason({ status: { ...safe, expAwardsEnabled: true }, checkedAt: 99_000, refreshing: false, now: 100_000 }) ?? "", /EXP mode/);
});

test("automatic EXP active, pending, or previously activated blocks sync", () => {
  for (const status of [
    { ...safe, automaticExpAwardsEnabled: true },
    { ...safe, automaticExpAwardsActivationPending: true },
    { ...safe, automaticExpAwardsActivatedAt: "2026-12-05T00:00:00Z" },
  ]) {
    assert.match(getGarminSyncBlockReason({ status, checkedAt: 99_000, refreshing: false, now: 100_000 }) ?? "", /EXP mode/);
  }
});

test("invalid activation timestamps are rejected", () => {
  assert.equal(isGarminExpSafetyStatus({ ...safe, automaticExpAwardsActivatedAt: "not-a-date" }), false);
});
