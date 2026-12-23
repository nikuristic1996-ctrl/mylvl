import type { BaseLevel, GoalKey, ReasonCode } from "./config.ts";

/** Canonical units (S4 §3.1): seconds, metres/kilometres, seconds per km. Unknown stays undefined, never 0. */
export type Axis = "unknown" | "limited" | "supported";
/** S3 TR-01 / S5 AD-08 order: the strictest state wins. */
export type SafetyState = "stopEmergency" | "stopMedical" | "hold" | "reduced" | "unknown" | "normal";
export type LoadClass = "none" | "low" | "moderate" | "demanding" | "high" | "unknown";
export type SciPhase = "base" | "build" | "specific" | "taper" | "race";
export type Coverage = "observed" | "unknown" | "confirmedBreak";

export type WeekBlock = {
  /** 0 = the last complete calendar week (Monday–Sunday) before the current week, 1 = the week before, … (C01, B-3). */
  index: number; from: string; to: string; runs: number; minutes: number; km: number;
  /** km are only summed for runs with a distance; runs without distance make km partial. */
  kmComplete: boolean; coverage: Coverage;
};

export type BasisSummary = {
  level: BaseLevel;
  source: "observed" | "self_reported" | "combined" | "none";
  axes: { volume: Axis; pace: Axis; recovery: Axis };
  blocks: WeekBlock[];
  consistencyHint: boolean;
  /** Median minutes of covered W28 blocks (S4 §5.3 weekly envelope reference); undefined when unknown. */
  weeklyMinutes?: number;
  weeklyMinutesSource?: "observed" | "self_reported";
  /** L30 (km) and D30 (minutes) – longest plausible run in [today−29, today] (C01). */
  l30Km?: number; d30Minutes?: number;
  referenceSource?: "observed" | "self_reported";
  /** Median pace of comparable observed runs in W28 (descriptive band only, S4 §3.3). */
  easyPaceSecondsPerKm?: number;
  lastRunDay?: string;
  daysSinceLastRun?: number;
  duplicatesExcluded: number;
  unusableRuns: number;
  reasons: ReasonCode[];
};

export type PaceReference = { distanceKm: number; timeMinutes: number; date: string; ageDays: number };
export type PaceBasis = {
  /** Same-distance reference ≤ 56 days old: only then a race-pace band (C06). */
  raceReference?: PaceReference;
  racePaceBand?: { min: number; max: number };
  /** Any recent reference (≤ 56 days) for threshold/interval context; otherwise RPE only. */
  recentReference?: PaceReference;
  easyBand?: { min: number; max: number };
  reasons: ReasonCode[];
};

export type ToleratedQuality = { date: string; family: string; templateId: string; workSeconds: number };

export type SciSegment = {
  part: "warmup" | "work" | "recover" | "cooldown" | "walk" | "easy" | "rest" | "event";
  seconds: number;
  /** CP-RPE target range (cp-0-10-v1). */
  rpe: [number, number];
  zone: "walk" | "easy" | "moderate" | "threshold" | "fastAerobic" | "racePace" | "strides" | "none" | "race";
  /** Repetition index (1-based) for work blocks; purely descriptive. */
  rep?: number;
};

export type WorkoutDecision = {
  date: string; templateId: string; variant: string; reasons: ReasonCode[];
};

export type PlanScience = {
  engineVersion: string; configVersion: string; templatesVersion: string; rpeScale: string;
  policy: "test_only" | "approved" | "pilot";
  generatedAt: string; today: string;
  /** today + 6: concrete review horizon; later workouts are provisional (C09). */
  reviewHorizonEnd: string;
  goal: GoalKey; basis: BasisSummary; pace: PaceBasis; safety: SafetyState;
  phases: Array<{ phase: SciPhase; from: string; to: string }>;
  preparationGap: boolean;
  reasonCodes: ReasonCode[];
  approval: { releaseApproval: boolean; clinicalSafetyCopy: string; newPolicyAutoApply: false };
  /** Revision counter of the scientific content (upgrade = 1, every confirmed revision +1). */
  revision: number;
  /**
   * Package 2B (approval-locked; written only by confirmed Package 2 revisions, absent in every other plan).
   * `basis` above is the EFFECTIVE plan basis: weekly minutes and long-run reference never above the currently
   * evidenced load. `longTerm` keeps the slower long-term basis (history, floor, hysteresis); it is never a plan dose.
   */
  package2?: Package2PlanState;
};

export type Package2PlanState = {
  longTerm: { level: BaseLevel; weeklyMinutes?: number; d30Minutes?: number; l30Km?: number; source: string };
  /** Currently evidenced plannable load (set after a decline; cleared once it reaches the long-term basis again). */
  current?: { weeklyMinutes?: number; d30Minutes?: number };
  mode: "race_plan" | "build_up";
  beginnerDose?: { easy: string[]; longMinutes?: number; axis: "easy" | "frequency" | "long"; fine: boolean; exception: boolean };
};

export type ScientificResult =
  | { status: "planCandidate"; plan: import("../pekiEngine.ts").PekiPlan; reasons: ReasonCode[] }
  | { status: "needsInput"; reasons: ReasonCode[]; missing: string[] }
  | { status: "blocked"; reasons: ReasonCode[]; safety: SafetyState }
  | { status: "policyUnapproved"; reasons: ["POLICY_NOT_APPROVED"] };
