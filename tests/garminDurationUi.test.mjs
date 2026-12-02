import test from "node:test";
import assert from "node:assert/strict";
import {
  canShowDurationDiagnostic,
  copyableDurationDiagnostic,
  durationDiagnosticAttemptKey,
  markDurationDiagnosticAttempted,
  sanitizeDurationDiagnostic,
  wasDurationDiagnosticAttempted,
} from "../src/garminDurationDiagnostic.ts";

const result = {
  success: true,
  providerActivityId: "PRIVATE_GARMIN_ID",
  raw: "PRIVATE_RAW_RESPONSE",
  durationFields: [
    { path: "root.duration", present: true, valueType: "number", numericShape: "positive_fraction", unit: "not_inferred" },
    { path: "nested_depth_2.movingDurationInSeconds", present: false, valueType: "missing", unit: "not_inferred" },
  ],
};

test("diagnostic is visible only with an explicit supported server capability", () => {
  assert.equal(canShowDurationDiagnostic({ durationDiagnosticsVersion: 1, durationDiagnosticsEnabled: true }), true);
  assert.equal(canShowDurationDiagnostic({ durationDiagnosticsVersion: 1, durationDiagnosticsEnabled: false }), false);
  assert.equal(canShowDurationDiagnostic({ durationDiagnosticsVersion: 2, durationDiagnosticsEnabled: true }), false);
  assert.equal(canShowDurationDiagnostic({}), false, "older production Edge version 6 has no capability marker and must fail closed");
  assert.equal(canShowDurationDiagnostic(null), false);
});

test("sanitizer preserves only allowlisted duration structure and hides all other response data", () => {
  const fields = sanitizeDurationDiagnostic(result);
  assert.deepEqual(fields, [
    { fieldName: "duration", nesting: "root", nestingDepth: 0, present: true, dataType: "number", numericForm: "positive_fraction", unit: "not_inferred" },
    { fieldName: "movingDurationInSeconds", nesting: "nested", nestingDepth: 2, present: false, dataType: "missing", unit: "not_inferred" },
  ]);
  const copied = copyableDurationDiagnostic(fields);
  assert.deepEqual(JSON.parse(copied), { durationFields: fields });
  for (const privateValue of ["PRIVATE_GARMIN_ID", "PRIVATE_RAW_RESPONSE"]) {
    assert.equal(copied.includes(privateValue), false);
  }
});

test("rejects unexpected fields, paths, values and malformed result shapes", () => {
  assert.equal(sanitizeDurationDiagnostic({ ...result, durationFields: [{ ...result.durationFields[0], value: 3725 }] }), null);
  assert.equal(sanitizeDurationDiagnostic({ ...result, durationFields: [{ ...result.durationFields[0], path: "root.activityName" }] }), null);
  assert.equal(sanitizeDurationDiagnostic({ ...result, durationFields: [{ ...result.durationFields[0], path: "arbitrary.duration" }] }), null);
  assert.equal(sanitizeDurationDiagnostic({ ...result, durationFields: [{ ...result.durationFields[0], present: false }] }), null);
  assert.equal(sanitizeDurationDiagnostic({ ...result, durationFields: Array(25).fill(result.durationFields[0]) }), null);
  assert.equal(sanitizeDurationDiagnostic({ success: false, durationFields: [] }), null);
  assert.equal(sanitizeDurationDiagnostic([]), null);
});

test("tab attempt marker is scoped by authenticated user and survives component remounts in the tab", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  assert.equal(wasDurationDiagnosticAttempted(storage, "owner-a"), false);
  markDurationDiagnosticAttempted(storage, "owner-a");
  assert.equal(wasDurationDiagnosticAttempted(storage, "owner-a"), true);
  assert.equal(wasDurationDiagnosticAttempted(storage, "owner-b"), false);
  assert.equal(durationDiagnosticAttemptKey("owner-a") === durationDiagnosticAttemptKey("owner-b"), false);
});

test("storage denial does not throw and leaves in-memory lock as caller fallback", () => {
  const storage = {
    getItem() { throw new Error("storage denied"); },
    setItem() { throw new Error("storage denied"); },
  };
  assert.equal(wasDurationDiagnosticAttempted(storage, "owner"), false);
  assert.doesNotThrow(() => markDurationDiagnosticAttempted(storage, "owner"));
});
