// Shared activity model (Phase 7.2b): runtime-neutral types used by the browser app and the Edge Functions.
// Browser persistence of the local demo mode lives in src/state/appData.ts.
import type { StoredRunDetails } from "./runDetails.ts";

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
  activeCalories?: number;
  restingCalories?: number;
  durationSeconds?: number;
  proofDigest?: string;
  proofDigests?: string[];
  proofDetails?: Record<string,string | undefined>;
  targetId?: string;
  reviewOrigin?: Record<string,string>;
  /** Extended values of a run to be stored next to the activity (runDetails.ts). Never sent with the EXP request. */
  runDetails?: StoredRunDetails[];
  distanceMeters?: number;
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
  pekiObjective?: boolean;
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
    /** Phase 9.4c.2: how a Garmin booking was made and whether Garmin later changed the booked values. */
    awardMode?: "automatic" | "confirmed" | null;
    providerChangedAt?: string | null;
    providerChangeFields?: string[];
  };
};
