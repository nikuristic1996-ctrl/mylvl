import type { ActivityType } from "../../../shared/domain/activity/activity.ts";
import { type ActivityType as EngineActivityType, calculateActivityXp } from "../../../shared/domain/exp/gameEngine.ts";

export const activityTypes: ActivityType[] = [
  "Walking",
  "Running",
  "Strength",
  "Bodyweight",
  "Yoga",
  "Pilates",
  "Cycling",
  "Swimming",
  "Other",
];
const engineActivityType: Partial<Record<ActivityType, EngineActivityType>> = {
  Walking: "walking",
  Running: "running",
  Cycling: "cycling",
  Swimming: "swimming",
  Strength: "strength",
  Yoga: "yoga",
  Pilates: "pilates",
  "Push-ups": "pushups",
  Squats: "squats",
  "Sit-ups": "situps",
  Plank: "plank",
  "Pull-ups": "pullups",
};
export function activityXpPreview({
  type,
  duration,
  distance,
  steps,
  repetitions,
  holdSeconds,
  activeCalories,
  source,
  confirmed,
  demo,
}: {
  type: ActivityType;
  duration: number;
  distance?: number;
  steps?: number;
  repetitions?: number;
  holdSeconds?: number;
  activeCalories?: number;
  source: "manual" | "screenshot";
  confirmed?: boolean;
  demo?: boolean;
}) {
  const ruleType = engineActivityType[type];
  if (!ruleType) return 0;
  return calculateActivityXp({
    type: ruleType,
    source,
    demo,
    screenshotConfirmed: confirmed,
    recordedSession: source === "manual" ? false : undefined,
    dailyStepsReconciled: false,
    metrics: {
      durationMinutes: duration,
      distanceKm: distance,
      steps,
      repetitions,
      holdSeconds,
      activeCalories,
    },
  }).xp;
}
