import type { PlannedWorkout } from "../pekiEngine.ts";

/** The one rule for a badly rated unit (protection.ts and every review). Own module without imports, so nothing depends on load order. */
export const negativeFeedback = (w: PlannedWorkout) => Boolean(w.feedback && (w.feedback.pain !== "none" || w.feedback.recovery === "tired" || w.feedback.recovery === "very_tired" ||
  (w.kind === "easy" && w.feedback.rpe >= 7) || w.feedback.rpe >= 9));
