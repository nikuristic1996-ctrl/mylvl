import test from "node:test";
import assert from "node:assert/strict";
import {
  GARMIN_STATUS_MAX_AGE_MS,
  getGarminSyncBlockReason,
  getGarminSyncExpMode,
  isGarminExpSafetyStatus,
  isGarminStatusFresh,
} from "../src/features/garmin/garminStatus.ts";

const safe = Object.freeze({
  expAwardsEnabled: false,
  automaticExpAwardsEnabled: false,
  automaticExpAwardsActivationPending: false,
  automaticExpAwardsActivatedAt: null,
});
const checkSync = (status, overrides = {}) => getGarminSyncBlockReason({
  status, checkedAt: 99_000, refreshing: false, now: 100_000, ...overrides,
});

test("complete fresh history-only status passes the sync gate", () => {
  assert.equal(isGarminExpSafetyStatus(safe), true);
  assert.equal(isGarminStatusFresh(95_000, 100_000), true);
  assert.equal(checkSync(safe), null);
  assert.equal(getGarminSyncExpMode(safe), "history_only");
});

test("missing or malformed status is blocked and has no sync mode", () => {
  assert.equal(isGarminExpSafetyStatus(null), false);
  assert.equal(isGarminExpSafetyStatus({ ...safe, automaticExpAwardsEnabled: undefined }), false);
  assert.match(checkSync(null, { checkedAt: null }) ?? "", /unavailable/);
  assert.equal(getGarminSyncExpMode(null), null);
});

test("refreshing, stale and future status timestamps block sync", () => {
  assert.match(checkSync(safe, { refreshing: true }) ?? "", /being checked/);
  assert.equal(isGarminStatusFresh(100_000 - GARMIN_STATUS_MAX_AGE_MS, 100_000), true);
  assert.equal(isGarminStatusFresh(100_000 - GARMIN_STATUS_MAX_AGE_MS - 1, 100_000), false);
  assert.match(checkSync(safe, { checkedAt: 1 }) ?? "", /stale/);
  assert.equal(isGarminStatusFresh(100_001, 100_000), false);
});

test("manual historical awards are clearly distinguished and do not block history sync", () => {
  const status = { ...safe, expAwardsEnabled: true };
  assert.equal(isGarminExpSafetyStatus(status), true);
  assert.equal(getGarminSyncExpMode(status), "manual_historical_awards");
  assert.equal(checkSync(status), null);
});

test("automatic activation pending is valid, distinct, and does not block the manual sync that sets its boundary", () => {
  const status = { ...safe, automaticExpAwardsActivationPending: true };
  assert.equal(isGarminExpSafetyStatus(status), true);
  assert.equal(getGarminSyncExpMode(status), "automatic_activation_pending");
  assert.equal(checkSync(status), null);
});

test("active automatic awards require a boundary and allow guarded manual sync", () => {
  const status = {
    ...safe,
    automaticExpAwardsEnabled: true,
    automaticExpAwardsActivatedAt: "2026-12-05T00:00:00Z",
  };
  assert.equal(isGarminExpSafetyStatus(status), true);
  assert.equal(getGarminSyncExpMode(status), "automatic_awards_active");
  assert.equal(checkSync(status), null);
});

test("a retained activation boundary is valid after automatic awards are switched off", () => {
  const status = { ...safe, automaticExpAwardsActivatedAt: "2026-12-05T00:00:00Z" };
  assert.equal(isGarminExpSafetyStatus(status), true);
  assert.equal(getGarminSyncExpMode(status), "history_only");
  assert.equal(checkSync(status), null);
});

test("inconsistent activation state combinations are rejected", () => {
  assert.equal(isGarminExpSafetyStatus({
    ...safe, automaticExpAwardsEnabled: true, automaticExpAwardsActivatedAt: null,
  }), false);
  assert.equal(isGarminExpSafetyStatus({
    ...safe, automaticExpAwardsEnabled: true, automaticExpAwardsActivationPending: true,
    automaticExpAwardsActivatedAt: "2026-12-05T00:00:00Z",
  }), false);
  assert.equal(isGarminExpSafetyStatus({
    ...safe, automaticExpAwardsActivationPending: true,
    automaticExpAwardsActivatedAt: "2026-12-05T00:00:00Z",
  }), false);
  assert.equal(isGarminExpSafetyStatus({ ...safe, automaticExpAwardsActivatedAt: "not-a-date" }), false);
  assert.equal(isGarminExpSafetyStatus({ ...safe, automaticExpAwardsActivatedAt: 1 }), false);
});
