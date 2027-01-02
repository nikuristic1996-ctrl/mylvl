import type { Activity } from "../../shared/domain/activity/activity.ts";

export function activityAwardBody(activity: Activity) {
  return {
    requestKey: activity.id,
    activity: {
      type: activity.type, date: activity.date, duration: activity.duration,
      distance: activity.distance, distanceMeters: activity.distanceMeters,
      steps: activity.steps, calories: activity.calories, activeCalories: activity.activeCalories,
      reps: activity.reps, holdSeconds: activity.holdSeconds, notes: activity.notes,
      source: activity.source, sourceKey: activity.sourceKey, exerciseSession: activity.exerciseSession,
      ...(activity.source === "screenshot" ? {
        proofDigest: activity.proofDigest, proofDigests: activity.proofDigests, proofDetails: activity.proofDetails, targetId: activity.targetId, reviewOrigin: activity.reviewOrigin,
        durationSeconds: activity.durationSeconds, restingCalories: activity.restingCalories,
      } : {}),
      screenshotConfirmed: activity.validationStatus === "user_confirmed",
      noseCounterConfirmed: activity.source === "nose_counter" && activity.validationStatus === "user_confirmed",
      demo: activity.demo === true,
    },
  };
}
