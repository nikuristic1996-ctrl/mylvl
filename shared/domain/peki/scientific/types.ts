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
  /** Development units only: the distance is the target, `seconds` the estimated time at the runner's own pace. */
  meters?: number;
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
  /**
   * Package 3 (approval-locked; written only by confirmed Package 3 revisions "peki-revision:p3-", carried over by
   * Package 2 re-plans). The confirmed regular dose the planner uses for loading weeks; never a reference for growth by
   * itself: the corridor is computed from the effective basis above.
   */
  package3?: Package3PlanState;
  /**
   * Package 4 (approval-locked; written only by confirmed Package 4 revisions "peki-revision:p4-", carried over by
   * Package 2/3 re-plans). Confirmed training paces and the switch for race-specific quality; never a dose.
   */
  package4?: Package4PlanState;
  /** Development plan (development.ts, approval-locked): ability, paces, week path and the last weekly decision. */
  development?: import("./development.ts").DevelopmentState;
};

export type PaceBand = { min: number; max: number };
/**
 * documented_*: the user's entry matches a recorded run (same day, distance and time); self_reported_race: own entry
 * only. "Documented" never means officially verified. Tests without a recording and ordinary runs are no reference.
 */
export type Package4ReferenceClass = "documented_race" | "documented_test" | "self_reported_race";
export type Package4Reference = { distanceKm: number; timeMinutes: number; date: string; class: Package4ReferenceClass };
export type Package4Performance = { distanceKm: number; timeMinutes: number; date: string; kind: "race_best" | "training_test"; source: "self_reported" };
export type Package4Zones = Record<"recovery" | "easy" | "long" | "steady" | "tempo" | "threshold" | "interval", PaceBand>;
export type Package4Pacing = {
  /** Pace (s/km) for about 60 minutes of racing; every zone derives from it (package4Core.ts). */
  index: number; reference: Package4Reference; validUntil: string; zones: Package4Zones;
  race?: { band: PaceBand; support: Package4Reference; conversion: "same_distance" | "one_step" };
};
export type Package4PlanState = {
  /** Performances entered after the plan was created (the plan profile is immutable). */
  performances: Package4Performance[];
  /** null: no suitable performance, training by effort. */
  pacing: Package4Pacing | null;
  raceSpecific: boolean;
  step: { decision: "start" | "record" | "refresh" | "faster" | "slower" | "suspend" | "race_specific"; confirmedOn: string; effectiveFrom: string };
  /** First day of the last faster paces (minimum distance between two faster steps). */
  lastFasterFrom?: string;
};

export type Package3Dose = {
  /** Level the dose belongs to (a level change re-derives the dose). */
  level: "I" | "E" | "X";
  /** Easy minutes per session (level I: W04 20/25/30; E/X: informative, the planner fills `weeklyMinutes`). */
  easy: number[];
  long: number | null;
  /** Regular weekly minutes and number of runs of a loading week. */
  weeklyMinutes: number;
  runs: number;
};
export type Package3PlanState = {
  dose: Package3Dose;
  /** Rule set the dose was confirmed under: week ceiling (B-5 or practical +5 min, MED-P3-1) and long-run cap. */
  rules: { week: "b5" | "practical" | "stable"; long: "distance_protected" | "no_km_cap" | "own_pace" };
  /** Whole-minute W07 units (P2 library version) for steps below the distance limit. */
  fineLong: boolean;
  /** Last confirmed step (start dose, growth, frequency or reduction). `adopted` once the basis review covers it. */
  step: { decision: "start" | "develop_long" | "develop_volume" | "change_frequency" | "reduce"; axis?: "frequency" | "long" | "volume"; confirmedOn: string; effectiveFrom: string };
  /** Dose before the last step (a reduction returns to it). */
  previousDose?: Package3Dose;
  lastAxis?: "frequency" | "long" | "volume";
  /** Day of the last rejected proposal: no new proposal in the same calendar week. */
  rejectedOn?: string;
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
