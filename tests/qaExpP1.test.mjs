import test from "node:test";
import assert from "node:assert/strict";
import { prepareAward } from "../shared/domain/exp/awardService.ts";
import { activityPlausibility } from "../shared/domain/exp/activityPlausibility.ts";
import { parseActivityScreenshot } from "../src/features/import/screenshotOcr.ts";
import { confirmedImportMetrics } from "../src/features/import/confirmedImportMetrics.ts";
import { activityAwardBody } from "../src/services/activityAwardBody.ts";
import { importReviewReducer, initialImportReviewState, isReviewConfirmed } from "../src/features/import/importReview.ts";

function award(row) {
  return prepareAward({ duplicate: false, activity_id: "test", status: "pending",
    activity: { source: "screenshot", validation_status: "user_confirmed", ...row } }, "request");
}
test("unrealistic running must not earn EXP", () => {
  assert.equal(award({ activity_type: "running", distance_km: 100, duration_minutes: 1 }).xp, 0);
});
test("activity-specific speed boundaries and invalid inputs", () => {
  for (const [type, km, minutes] of [["running", 1, 1.5], ["cycling", 1, 1/6], ["swimming", .1, 1/6]]) {
    assert.equal(activityPlausibility(type, { distance_km: km, duration_minutes: minutes }).ok, true);
    assert.equal(activityPlausibility(type, { distance_km: km, duration_minutes: minutes / 2 }).ok, false);
  }
  assert.equal(activityPlausibility("running", { distance_km: 1, duration_minutes: 120 }).ok, true);
  for (const row of [
    { duration_minutes: 30 }, { distance_km: 5, duration_minutes: null },
    { distance_km: 5, distance_meters: 5, duration_minutes: 30 },
    { distance_km: 1e100, duration_minutes: 30 }, { distance_km: NaN, duration_minutes: 30 },
  ]) assert.equal(activityPlausibility("running", row).ok, false);
});
function confirmedBody(draft) {
  const metrics = confirmedImportMetrics(draft);
  return activityAwardBody({ id: "test", type: draft.type, date: "2026-01-01T12:00:00Z",
    ...metrics, duration: metrics.duration ?? 0, xp: 0, source: "screenshot", validationStatus: "user_confirmed" });
}
function reserved(body) {
  const a = body.activity;
  return { activity_type: a.type, duration_minutes: a.duration, distance_km: a.distance,
    distance_meters: a.distanceMeters, calories: a.calories, active_calories: a.activeCalories };
}
test("OCR swimming, confirmation, API payload and award use meters once", () => {
  const draft = parseActivityScreenshot("Swimming\nDistance 500 m\nDuration 15 min");
  assert.equal(confirmedImportMetrics(draft).distanceMeters, 500);
  assert.equal(award(reserved(confirmedBody(draft))).xp, 250);
  for (const distance of ["0,5", "0.5"]) {
    assert.equal(award(reserved(confirmedBody({ ...draft, distance }))).xp, 250);
  }
  assert.equal(award(reserved(confirmedBody({ ...draft, distance: "0,6" }))).xp, 300);
});
test("confirmed strength active and total calories remain separate", () => {
  const draft = parseActivityScreenshot("Strength training\nDuration 60 min\nActive calories 360 kcal\nTotal calories 420 kcal");
  const body = confirmedBody({ ...draft, type: "Strength", duration: "60" });
  assert.equal(body.activity.activeCalories, 360);
  assert.equal(body.activity.calories, 420);
  assert.equal(award(reserved(body)).xp, 216);
  assert.equal(award({ ...reserved(body), active_calories: undefined }).xp, 180);
  assert.equal(award({ ...reserved(body), active_calories: 500 }).xp, 0);
  const values = { type: "Strength", date: "", time: "", duration: "60", distance: "",
    calories: "", activeCalories: "360", totalCalories: "420", steps: "", stepSource: "" };
  const state = importReviewReducer(initialImportReviewState, { type: "confirm", values });
  assert.equal(isReviewConfirmed(state, { ...values, activeCalories: "361" }), false);
});
