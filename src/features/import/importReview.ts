/**
 * Review confirmation for OCR-filled import values.
 *
 * A confirmation is bound to a fingerprint of the exact values the user
 * checked, plus the OCR session they came from. Any change to a value that
 * affects EXP, the daily limit or the duplicate check makes the fingerprint
 * differ, so the confirmation lapses automatically; restoring the confirmed
 * values restores it (nothing new to review). A new image or a new OCR run
 * starts a new session, which invalidates every earlier confirmation.
 */

/** OCR-uncertain fields that require the confirmation before saving. */
export const EXP_RELEVANT_REVIEW_FIELDS = ["type", "date", "time", "duration", "distance", "steps", "calories", "activeCalories"];

/** The values that are actually saved and can change EXP or validity. */
export type ReviewedValues = {
  type: string; date: string; time: string; duration: string; distance: string;
  calories: string; activeCalories?: string; totalCalories?: string; restingCalories?: string; target?: string; durationSeconds?: number; steps: string; stepSource: string;
};

export type ImportReviewState = { session: number; confirmed: string | null };
export type ImportReviewAction =
  | { type: "new-session" }
  | { type: "confirm"; values: ReviewedValues }
  | { type: "revoke" };

export const initialImportReviewState: ImportReviewState = { session: 0, confirmed: null };

const normalize = (value: string | undefined) => String(value ?? "").trim().replace(",", ".");

export function reviewFingerprint(session: number, values: ReviewedValues): string {
  return JSON.stringify([session, values.type, values.date, values.time, normalize(values.duration), normalize(values.distance),
    normalize(values.calories), normalize(values.activeCalories), normalize(values.totalCalories), normalize(values.steps), values.stepSource, normalize(values.restingCalories), values.durationSeconds, values.target]);
}

export function importReviewReducer(state: ImportReviewState, action: ImportReviewAction): ImportReviewState {
  switch (action.type) {
    case "new-session": return { session: state.session + 1, confirmed: null };
    case "confirm": return { ...state, confirmed: reviewFingerprint(state.session, action.values) };
    case "revoke": return { ...state, confirmed: null };
  }
}

export function reviewFieldsNeedingConfirmation(uncertain: string[], manualEntry: boolean): string[] {
  return manualEntry ? [] : uncertain.filter((field) => EXP_RELEVANT_REVIEW_FIELDS.includes(field));
}

export function isReviewConfirmed(state: ImportReviewState, values: ReviewedValues): boolean {
  return state.confirmed !== null && state.confirmed === reviewFingerprint(state.session, values);
}

/** Saving is allowed when nothing needs review, or the current values are the confirmed ones. */
export function canSaveReviewedImport(state: ImportReviewState, values: ReviewedValues, fieldsNeedingReview: string[]): boolean {
  return fieldsNeedingReview.length === 0 || isReviewConfirmed(state, values);
}
