import { permanentProgressForXp } from "./gameEngine";

export type ActivityType =
  | "Walking"
  | "Running"
  | "Strength"
  | "Bodyweight"
  | "Yoga"
  | "Pilates"
  | "Cycling"
  | "Swimming"
  | "Other"
  | "Push-ups"
  | "Squats"
  | "Sit-ups"
  | "Plank"
  | "Pull-ups";
export type ActivityValidationStatus =
  | "unverified"
  | "user_confirmed"
  | "provider_verified"
  | "pose_validated"
  | "pending_review"
  | "rejected"
  | "demo"
  | "legacy_unreviewed";
export type Activity = {
  id: string;
  type: ActivityType;
  date: string;
  duration: number;
  distance?: number;
  steps?: number;
  calories?: number;
  reps?: number;
  holdSeconds?: number;
  notes?: string;
  xp: number;
  source: "manual" | "screenshot" | "provider" | "camera" | "nose_counter";
  exerciseSession?: {
    sessionId: string; exerciseType: "pushups" | "squats" | "situps" | "plank"; metricType: "repetitions" | "hold_seconds";
    reportedReps?: number; detectedReps?: number; reportedHoldSeconds?: number; detectedHoldSeconds?: number;
    confidence: number; validationMethod: string; recordingDurationSeconds: number; modelVersion: string;
    validationVersion: string; cameraPerspective?: "side" | "front" | "diagonal-front" | "diagonal" | "mixed";
    /** mylvl-pose-v3: automatically detected dominant camera view and pose engine delegate. */
    detectedPerspective?: "front" | "diagonal" | "side" | "mixed" | "unknown"; poseDelegate?: "GPU" | "CPU"; usableFrames: number; usableRatio: number; deviationPercent: number | null;
    /** mylvl-pose-v2 tracking quality (frame counts, sample spacing, inference time). */
    totalFrames?: number; missingPoseFrames?: number; frozenFrames?: number; medianFrameIntervalMs?: number; p95InferenceMs?: number;
  };
  sourceKey?: string;
  validationStatus?: ActivityValidationStatus;
  demo?: boolean;
  sourceOrigins?: string[];
  providerDetails?: {
    timerDurationSeconds: number | null; elapsedDurationSeconds: number | null; movingDurationSeconds: number | null;
    paceSecondsPerKm: number | null; averageHeartRateBpm: number | null; maximumHeartRateBpm: number | null;
    caloriesKcal: number | null; elevationGainMeters: number | null; averageCadenceStepsPerMinute: number | null;
    dataQuality: "complete" | "partial"; awardStatus: string; awardReason: string | null; possibleDuplicateCount: number;
    /** Set by the timeline when the user confirmed the MYLVL ↔ Garmin link (resolved duplicate). */
    linkConfirmed?: boolean;
  };
};
export type Avatar = {
  name: string;
  hair: string;
  skin: string;
  outfit: string;
  heightCm?: number;
  weightKg?: number;
  birthDate?: string;
};
export type AppData = { activities: Activity[]; avatar: Avatar };

export function levelForXp(xp: number) {
  const progress = permanentProgressForXp(xp);
  return { ...progress, total: progress.totalXp };
}
export const starterActivities: Activity[] = [
  {
    id: "seed-1",
    type: "Running",
    date: new Date().toISOString(),
    duration: 32,
    distance: 5.2,
    calories: 412,
    xp: 92,
    source: "manual",
    notes: "Easy morning miles",
  },
  {
    id: "seed-2",
    type: "Strength",
    date: new Date(Date.now() - 86400000).toISOString(),
    duration: 45,
    calories: 280,
    xp: 99,
    source: "manual",
    notes: "Upper body",
  },
  {
    id: "seed-3",
    type: "Walking",
    date: new Date(Date.now() - 2 * 86400000).toISOString(),
    duration: 28,
    distance: 2.1,
    steps: 3280,
    xp: 43,
    source: "manual",
  },
  {
    id: "seed-4",
    type: "Yoga",
    date: new Date(Date.now() - 3 * 86400000).toISOString(),
    duration: 25,
    xp: 44,
    source: "manual",
    notes: "Evening reset",
  },
];
const KEY = "mylvl-v1";
export function loadData(): AppData {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return JSON.parse(saved) as AppData;
  } catch {
    /* Use local starter state if storage is unavailable. */
  }
  return {
    activities: starterActivities,
    avatar: {
      name: "Alex",
      hair: "#b7f56a",
      skin: "#d89b73",
      outfit: "#a893ff",
    },
  };
}
export function saveData(data: AppData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* App remains usable for this session. */
  }
}
export function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

