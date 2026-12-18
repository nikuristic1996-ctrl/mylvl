import type { ExperienceLevel, RaceDistance } from "./pekiEngine.ts";
import type { TrainingPaceId } from "./pekiPace.ts";

/**
 * PEKI workout library (engine 1.2.0). Session formats are common coaching practice (category C in the PEKI
 * knowledge base); repetition counts, distances and step sizes are versioned product heuristics. None of them
 * is a validated individual prescription. Effort (RPE) is the primary guide; pace bands are optional context.
 *
 * Every structured session is described by segments in kilometres, so the session distance always equals
 * the sum of its segments. Short strides and fartlek surges are given in seconds inside an easy section and
 * add no separate distance.
 */
export type PekiSessionType =
  | "easy" | "recovery" | "long" | "strides" | "threshold" | "tempo_run" | "intervals"
  | "fartlek" | "progression" | "race_pace" | "long_with_tempo";
export type PekiIntensity = "easy" | "moderate" | "hard";
export type PekiSegmentZone = TrainingPaceId | "strides" | "fartlek";
export type PekiWorkoutSegment = {
  part: "warmup" | "main" | "work" | "recovery" | "cooldown";
  /** Distance of ONE repetition (0 for surges/strides inside the preceding easy section). */
  distanceKm: number;
  repetitions?: number;
  /** Duration of one surge or stride (only with distanceKm 0). */
  durationSeconds?: number;
  zone: PekiSegmentZone;
  rpe: string;
};
type CoarseKind = "easy" | "quality" | "long";

export const SESSION_TYPES: readonly PekiSessionType[] = ["easy", "recovery", "long", "strides", "threshold", "tempo_run", "intervals", "fartlek", "progression", "race_pace", "long_with_tempo"];

type SessionMeta = { kind: CoarseKind; intensity: PekiIntensity; title: string; effort: string; purpose: string };
export const SESSION_META: Record<PekiSessionType, SessionMeta> = {
  easy: { kind: "easy", intensity: "easy", title: "Easy run", effort: "Easy, conversational effort, RPE 3–4",
    purpose: "Build repeatable easy training and leave room to recover." },
  recovery: { kind: "easy", intensity: "easy", title: "Recovery run", effort: "Very easy, RPE 2–3; shorten or rest if tired",
    purpose: "Gentle movement after a demanding day; it is optional when recovery is poor." },
  long: { kind: "long", intensity: "moderate", title: "Long easy run", effort: "Easy, conversational effort, RPE 3–4",
    purpose: "Build endurance while keeping the effort relaxed; shorten it if recovery is poor." },
  strides: { kind: "easy", intensity: "easy", title: "Easy run with strides", effort: "Easy run RPE 3–4; strides quick but relaxed, RPE 6–7, never sprints",
    purpose: "Keep running form and leg speed with very little fatigue." },
  threshold: { kind: "quality", intensity: "hard", title: "Threshold intervals", effort: "Comfortably hard, RPE 6–7; controlled breathing",
    purpose: "Raise the effort you can sustain for a long time; each repeat should feel repeatable." },
  tempo_run: { kind: "quality", intensity: "hard", title: "Tempo run", effort: "Steady and comfortably hard, RPE 6; even effort",
    purpose: "Practise a continuous, controlled faster effort without racing it." },
  intervals: { kind: "quality", intensity: "hard", title: "Intervals", effort: "Hard but controlled, RPE 7–8; equal effort for every repeat",
    purpose: "A short, higher-intensity stimulus; stop the set early if form or effort slips." },
  fartlek: { kind: "quality", intensity: "moderate", title: "Fartlek", effort: "Playful, RPE 5–7 on the surges; easy in between",
    purpose: "Unstructured speed play by feel; a gentle introduction to faster running." },
  progression: { kind: "quality", intensity: "moderate", title: "Progression run", effort: "Start easy RPE 3–4, finish steady RPE 5–6",
    purpose: "Finish a run at a steady effort while staying in control." },
  race_pace: { kind: "quality", intensity: "hard", title: "Race-pace session", effort: "Event effort, RPE 6–8 depending on distance; stay controlled",
    purpose: "Rehearse the effort of your event in manageable portions." },
  long_with_tempo: { kind: "long", intensity: "hard", title: "Long run with race-pace block", effort: "Easy RPE 3–4, race-pace block RPE 6–7",
    purpose: "Practise event effort late in a long run; skip the block if the long run already feels hard." },
};

/** Primary pace zone of a session (used for the workout's pace line). Fartlek is effort-only by design. */
export function sessionPaceZone(session: PekiSessionType): TrainingPaceId | null {
  switch (session) {
    case "easy": case "strides": case "progression": return "easy";
    case "recovery": return "recovery";
    case "long": case "long_with_tempo": return "long";
    case "threshold": case "tempo_run": return "tempo";
    case "intervals": return "interval";
    case "race_pace": return "race";
    case "fartlek": return null;
  }
}
/** Pace zone used when PEKI refreshes the pace of a structured quality session. */
export function sessionWorkZone(session: PekiSessionType): TrainingPaceId | null {
  switch (session) {
    case "threshold": case "tempo_run": return "tempo";
    case "intervals": return "interval";
    case "race_pace": return "race";
    default: return null;
  }
}

export const segmentsDistanceKm = (segments: PekiWorkoutSegment[]) =>
  Math.round(segments.reduce((sum, segment) => sum + segment.distanceKm * (segment.repetitions ?? 1), 0) * 10) / 10;

const r1 = (value: number) => Math.round(value * 10) / 10;
const ZONE_TEXT: Record<PekiSegmentZone, string> = {
  recovery: "very easy", easy: "easy", long: "easy", steady: "steady", tempo: "threshold effort",
  interval: "interval effort", race: "race effort", strides: "strides", fartlek: "speed play",
};
/** English fallback text of the structure; the app renders the segments itself in the user's language. */
export function describeSegments(segments: PekiWorkoutSegment[]): string {
  return segments.map((segment) => {
    if (segment.distanceKm === 0 && segment.durationSeconds) {
      return `${segment.repetitions ?? 1} × ${segment.durationSeconds} s ${ZONE_TEXT[segment.zone]} within the easy part`;
    }
    const reps = segment.repetitions && segment.repetitions > 1 ? `${segment.repetitions} × ` : "";
    const label = segment.part === "warmup" ? "warm-up" : segment.part === "cooldown" ? "cool-down" : segment.part === "recovery" ? "easy jog between repeats" : ZONE_TEXT[segment.zone];
    return `${reps}${r1(segment.distanceKm)} km ${label} (${segment.rpe})`;
  }).join(" · ");
}

export type SessionContext = {
  race: RaceDistance;
  experience: ExperienceLevel;
  /** Progression step of this session type (0 = entry level). */
  step: number;
  /** Largest distance this session may take this week (km). */
  maxKm: number;
  /** Planned total distance for easy/recovery/strides/progression and long sessions. */
  distanceKm?: number;
};
export type BuiltSession = {
  session: PekiSessionType; kind: CoarseKind; intensity: PekiIntensity;
  title: string; effort: string; purpose: string; structure: string;
  distanceKm: number; segments?: PekiWorkoutSegment[];
};

const easySegment = (km: number, part: PekiWorkoutSegment["part"] = "main"): PekiWorkoutSegment => ({ part, distanceKm: r1(km), zone: "easy", rpe: "RPE 3–4" });
function warmCool(experience: ExperienceLevel) {
  return experience === "beginner" ? { warm: 1.5, cool: 1 } : experience === "pro" ? { warm: 3, cool: 2 } : { warm: 2, cool: 1.5 };
}
function repeats(work: { reps: number; km: number }, zone: PekiSegmentZone, rpe: string, recoveryKm: number, experience: ExperienceLevel): PekiWorkoutSegment[] {
  const { warm, cool } = warmCool(experience);
  const segments: PekiWorkoutSegment[] = [
    { ...easySegment(warm, "warmup") },
    { part: "work", distanceKm: work.km, repetitions: work.reps, zone, rpe },
  ];
  if (work.reps > 1 && recoveryKm > 0) segments.push({ part: "recovery", distanceKm: recoveryKm, repetitions: work.reps - 1, zone: "recovery", rpe: "RPE 2–3" });
  segments.push({ ...easySegment(cool, "cooldown") });
  return segments;
}

/** Progression steps per session type (product heuristics; common coaching formats). */
const THRESHOLD_STEPS = [{ reps: 3, km: 1.5 }, { reps: 4, km: 1.5 }, { reps: 3, km: 2 }, { reps: 4, km: 2 }, { reps: 3, km: 3 }, { reps: 4, km: 3 }];
const TEMPO_STEPS = [3, 4, 5, 6, 7, 8, 10];
const INTERVAL_STEPS = [{ reps: 5, km: 0.8 }, { reps: 6, km: 0.8 }, { reps: 5, km: 1 }, { reps: 6, km: 1 }, { reps: 5, km: 1.2 }];
const FARTLEK_STEPS = [{ km: 3, surges: 5 }, { km: 4, surges: 6 }, { km: 5, surges: 8 }, { km: 6, surges: 10 }, { km: 7, surges: 12 }];
const PROGRESSION_FINISH = [2, 3, 4, 5];
const RACE_PACE_STEPS: Record<RaceDistance, Array<{ reps: number; km: number; recovery: number }>> = {
  5: [{ reps: 4, km: 1, recovery: 0.4 }, { reps: 5, km: 1, recovery: 0.4 }, { reps: 6, km: 1, recovery: 0.4 }, { reps: 4, km: 1.5, recovery: 0.4 }],
  10: [{ reps: 4, km: 1.5, recovery: 0.4 }, { reps: 3, km: 2, recovery: 0.4 }, { reps: 4, km: 2, recovery: 0.4 }, { reps: 3, km: 3, recovery: 0.5 }],
  21.0975: [{ reps: 3, km: 2, recovery: 0.5 }, { reps: 3, km: 3, recovery: 0.5 }, { reps: 2, km: 5, recovery: 0.8 }, { reps: 3, km: 4, recovery: 0.8 }],
  42.195: [{ reps: 2, km: 4, recovery: 1 }, { reps: 2, km: 5, recovery: 1 }, { reps: 1, km: 10, recovery: 0 }, { reps: 2, km: 7, recovery: 1 }, { reps: 1, km: 12, recovery: 0 }],
};
const LONG_RACE_BLOCK: Partial<Record<RaceDistance, number[]>> = { 21.0975: [3, 4, 5, 6], 42.195: [4, 6, 8, 10, 12] };
export const RACE_PACE_RPE: Record<RaceDistance, string> = { 5: "RPE 8", 10: "RPE 7–8", 21.0975: "RPE 7", 42.195: "RPE 6" };

function finish(session: PekiSessionType, segments: PekiWorkoutSegment[] | undefined, distanceKm: number): BuiltSession {
  const meta = SESSION_META[session];
  const structure = segments ? describeSegments(segments) : session === "long"
    ? "Continuous relaxed running. Fuel and hydrate appropriately for your duration; slow down or shorten if effort rises unusually."
    : session === "recovery" ? "Short, very relaxed running. Walk breaks are fine; skip it if you feel unusually tired."
    : "Continuous relaxed running. Use the talk test; pace targets are omitted unless current fitness data supports them.";
  return { session, kind: meta.kind, intensity: meta.intensity, title: meta.title, effort: meta.effort, purpose: meta.purpose, structure, distanceKm: r1(distanceKm), segments };
}

/** Largest step of `steps` (at most `step`) whose total distance fits `maxKm`; null when even the first does not fit. */
function fitStep<T>(steps: T[], step: number, total: (value: T) => number, maxKm: number): T | null {
  for (let index = Math.min(Math.max(0, step), steps.length - 1); index >= 0; index--) {
    if (total(steps[index]) <= maxKm + 1e-9) return steps[index];
  }
  return null;
}
/** Like fitStep for repeat sets; when even the entry step is too long, fewer repeats of it are used (at least `minReps`). */
function fitRepeats<T extends { reps: number; km: number }>(steps: T[], step: number, total: (value: T) => number, maxKm: number, minReps = 2): T | null {
  const fitted = fitStep(steps, step, total, maxKm);
  if (fitted) return fitted;
  for (let reps = steps[0].reps - 1; reps >= minReps; reps--) {
    const shorter = { ...steps[0], reps };
    if (total(shorter) <= maxKm + 1e-9) return shorter;
  }
  return null;
}

/** Builds one session. Returns null when the session cannot be made to fit the allowed distance. */
export function buildSession(session: PekiSessionType, context: SessionContext): BuiltSession | null {
  const { warm, cool } = warmCool(context.experience);
  const stepCap = context.experience === "beginner" ? 1 : Number.POSITIVE_INFINITY;
  const step = Math.min(context.step + (context.experience === "pro" ? 1 : 0), stepCap);
  switch (session) {
    case "easy": case "recovery": case "long":
      return finish(session, undefined, context.distanceKm ?? 0);
    case "strides": {
      const km = context.distanceKm ?? 0;
      const segments: PekiWorkoutSegment[] = [easySegment(km), { part: "work", distanceKm: 0, repetitions: context.experience === "beginner" ? 4 : 6, durationSeconds: 20, zone: "strides", rpe: "RPE 6–7" }];
      return finish(session, segments, km);
    }
    case "threshold": {
      const pick = fitRepeats(THRESHOLD_STEPS, step, (s) => warm + cool + s.reps * s.km + (s.reps - 1) * 0.4, context.maxKm);
      if (!pick) return null;
      const segments = repeats(pick, "tempo", "RPE 6–7", 0.4, context.experience);
      return finish(session, segments, segmentsDistanceKm(segments));
    }
    case "tempo_run": {
      const pick = fitStep(TEMPO_STEPS, step, (km) => warm + cool + km, context.maxKm);
      if (pick === null) return null;
      const segments = repeats({ reps: 1, km: pick }, "tempo", "RPE 6", 0, context.experience);
      return finish(session, segments, segmentsDistanceKm(segments));
    }
    case "intervals": {
      const pick = fitRepeats(INTERVAL_STEPS, step, (s) => warm + cool + s.reps * s.km + (s.reps - 1) * 0.4, context.maxKm, 3);
      if (!pick) return null;
      const segments = repeats(pick, "interval", "RPE 7–8", 0.4, context.experience);
      return finish(session, segments, segmentsDistanceKm(segments));
    }
    case "fartlek": {
      const pick = fitStep(FARTLEK_STEPS, step, (s) => warm + cool + s.km, context.maxKm);
      if (!pick) return null;
      const segments: PekiWorkoutSegment[] = [easySegment(warm, "warmup"),
        { part: "main", distanceKm: pick.km, zone: "fartlek", rpe: "RPE 3–7" },
        { part: "work", distanceKm: 0, repetitions: pick.surges, durationSeconds: 60, zone: "fartlek", rpe: "RPE 5–7" },
        easySegment(cool, "cooldown")];
      return finish(session, segments, segmentsDistanceKm(segments));
    }
    case "progression": {
      const total = Math.min(context.distanceKm ?? context.maxKm, context.maxKm);
      const finishKm = fitStep(PROGRESSION_FINISH, step, (km) => km / 0.4, total);
      if (finishKm === null || total < 5) return null;
      const segments: PekiWorkoutSegment[] = [easySegment(total - finishKm), { part: "work", distanceKm: finishKm, zone: "steady", rpe: "RPE 5–6" }];
      return finish(session, segments, segmentsDistanceKm(segments));
    }
    case "race_pace": {
      const steps = RACE_PACE_STEPS[context.race];
      const pick = fitRepeats(steps, step, (s) => warm + cool + s.reps * s.km + (s.reps - 1) * s.recovery, context.maxKm, context.race === 42.195 ? 1 : 2);
      if (!pick) return null;
      const segments = repeats(pick, "race", RACE_PACE_RPE[context.race], pick.recovery, context.experience);
      return finish(session, segments, segmentsDistanceKm(segments));
    }
    case "long_with_tempo": {
      const longKm = context.distanceKm ?? 0;
      const blocks = LONG_RACE_BLOCK[context.race];
      if (!blocks) return null;
      const block = fitStep(blocks, step, (km) => km / 0.4, longKm);
      if (block === null || longKm < 12) return null;
      const segments: PekiWorkoutSegment[] = [easySegment(longKm - block - 1), { part: "work", distanceKm: block, zone: "race", rpe: RACE_PACE_RPE[context.race] }, easySegment(1, "cooldown")];
      return finish(session, segments, segmentsDistanceKm(segments));
    }
  }
}

/** Effort texts written by PEKI adaptations when a demanding session is turned into easy running. */
const ADAPTED_EASY_EFFORTS = ["Easy conversational effort", "Rest and reassess"];

/**
 * Segments that still describe the saved workout. An adaptation may shorten a session (pain, high effort)
 * or turn it into easy running (football nearby); it changes only distance and effort, never segments.
 * In that case the original structure no longer applies and the workout is shown as easy running.
 */
export function activeSegments(workout: { distanceKm: number; effort: string; segments?: PekiWorkoutSegment[] }): PekiWorkoutSegment[] | null {
  if (!workout.segments?.length) return null;
  if (ADAPTED_EASY_EFFORTS.some((prefix) => workout.effort.startsWith(prefix))) return null;
  if (Math.abs(segmentsDistanceKm(workout.segments) - workout.distanceKm) > 0.05) return null;
  return workout.segments;
}

/** True when an adaptation reduced a structured or demanding session to easy running. */
export const adaptedToEasy = (workout: { effort: string }) => ADAPTED_EASY_EFFORTS.some((prefix) => workout.effort.startsWith(prefix));

/** Pace zone of a planned workout: its session's zone, easy after an adaptation, or the 1.1.0 rule by kind. */
export function workoutPaceZone(workout: { kind: string; session?: PekiSessionType; effort?: string }): TrainingPaceId | null {
  if (workout.kind === "race") return null;
  if (workout.effort && adaptedToEasy({ effort: workout.effort })) return "easy";
  if (workout.session) return sessionPaceZone(workout.session);
  return workout.kind === "easy" ? "easy" : workout.kind === "long" ? "long" : workout.kind === "quality" ? "tempo" : null;
}
