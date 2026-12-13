import assert from "node:assert/strict";
import test from "node:test";
import {
  canSaveReviewedImport, importReviewReducer, initialImportReviewState, isReviewConfirmed, reviewFieldsNeedingConfirmation,
} from "../src/features/import/importReview.ts";

// State machine behind the import form's review confirmation (src/pages/ImportPage.tsx uses it
// via useReducer). The browser test tests/importReviewUi.test.mjs drives the real form.
const values = { type: "Running", date: "2026-10-05", time: "07:05", duration: "42", distance: "8.4", calories: "", steps: "", stepSource: "estimated" };
const fields = reviewFieldsNeedingConfirmation(["date", "distance"], false);
const start = importReviewReducer(initialImportReviewState, { type: "new-session" });

test("uncertain value → confirm → save allowed", () => {
  assert.equal(canSaveReviewedImport(start, values, fields), false);
  const confirmed = importReviewReducer(start, { type: "confirm", values });
  assert.equal(canSaveReviewedImport(confirmed, values, fields), true);
});

test("each EXP-relevant edit after confirming blocks saving again; re-confirming allows it", () => {
  const confirmed = importReviewReducer(start, { type: "confirm", values });
  for (const [key, changed] of Object.entries({ type: "Cycling", date: "2026-10-06", time: "07:06", duration: "43", distance: "8.5", calories: "500", steps: "9000", stepSource: "manual" })) {
    const edited = { ...values, [key]: changed };
    assert.equal(canSaveReviewedImport(confirmed, edited, fields), false, key);
    assert.equal(canSaveReviewedImport(importReviewReducer(confirmed, { type: "confirm", values: edited }), edited, fields), true, key);
  }
});

test("formatting-only differences and restored values keep the confirmation", () => {
  const confirmed = importReviewReducer(start, { type: "confirm", values });
  assert.equal(isReviewConfirmed(confirmed, { ...values, distance: "8,4" }), true);
  assert.equal(isReviewConfirmed(confirmed, { ...values, distance: " 8.4 " }), true);
});

test("a new image or OCR run (new session) voids an earlier confirmation, even for identical values", () => {
  const confirmed = importReviewReducer(start, { type: "confirm", values });
  const next = importReviewReducer(confirmed, { type: "new-session" });
  assert.equal(canSaveReviewedImport(next, values, fields), false);
});

test("unticking revokes", () => {
  const confirmed = importReviewReducer(start, { type: "confirm", values });
  assert.equal(canSaveReviewedImport(importReviewReducer(confirmed, { type: "revoke" }), values, fields), false);
});

test("manual entry and OCR results without uncertain EXP fields need no confirmation", () => {
  assert.deepEqual(reviewFieldsNeedingConfirmation(["type", "date", "time", "duration", "distance"], true), []);
  assert.deepEqual(reviewFieldsNeedingConfirmation(["pace", "elevation", "sourceApp"], false), []);
  assert.equal(canSaveReviewedImport(start, values, []), true);
});
