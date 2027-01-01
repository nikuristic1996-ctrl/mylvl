import { parseLocalizedNumber, type ScreenshotDraft } from "./screenshotOcr.ts";

/** The confirmation form uses kilometres for distance and keeps calorie bases separate. */
export function confirmedImportMetrics(draft: ScreenshotDraft) {
  const distance = parseLocalizedNumber(draft.distance);
  return {
    duration: draft.durationSeconds ? Math.round(draft.durationSeconds / 60 * 100) / 100 : parseLocalizedNumber(draft.duration),
    restingCalories: parseLocalizedNumber(draft.restingCalories ?? ""),
    distance,
    distanceMeters: draft.type === "Swimming" && distance !== undefined ? distance * 1000 : undefined,
    calories: parseLocalizedNumber(draft.totalCalories ?? (draft.caloriesBasis === "total" ? draft.calories : "")),
    activeCalories: parseLocalizedNumber(draft.activeCalories ?? (draft.caloriesBasis === "active" ? draft.calories : "")),
  };
}
