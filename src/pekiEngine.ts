export const PEKI_ENGINE_VERSION = "1.0.0";

export type RaceDistance = 5 | 10 | 21.0975 | 42.195;
export type TrainingPhase = "base" | "build" | "specific" | "taper";
export type WorkoutKind = "easy" | "quality" | "long";
export type RecoveryStatus = "fresh" | "normal" | "tired" | "very_tired";
export type PainStatus = "none" | "mild" | "affects_workout";
export type RunRecord = {
  id: string;
  date: string;
  distanceKm?: number;
  durationMinutes: number;
  type: string;
};

export type PekiProfile = {
  eventName: string;
  eventDate: string;
  distanceKm: RaceDistance;
  goalTimeMinutes?: number;
  currentWeeklyKm: number;
  recentLongestKm: number;
  experience: "new" | "returning" | "experienced";
  trainingDays: number[];
  footballDays: number[];
};

export type PlannedWorkout = {
  id: string;
  date: string;
  week: number;
  kind: WorkoutKind;
  title: string;
  distanceKm: number;
  structure: string;
  effort: string;
  purpose: string;
  status: "planned" | "completed" | "missed";
  linkedActivityId?: string;
  feedback?: {
    rpe: number;
    recovery: RecoveryStatus;
    pain: PainStatus;
    note?: string;
    savedAt: string;
  };
};
export type TrainingWeek = {
  number: number;
  startsOn: string;
  endsOn: string;
  phase: TrainingPhase;
  plannedKm: number;
  objective: string;
  workouts: PlannedWorkout[];
};
export type PekiPlan = {
  engineVersion: string;
  createdAt: string;
  profile: PekiProfile;
  racePaceSecondsPerKm?: number;
  weeks: TrainingWeek[];
  warnings: string[];
  adjustments: Array<{ id: string; createdAt: string; reason: string; change: string }>;
};
export type PlanInput = PekiProfile & { today?: string };

const DAY_MS = 86_400_000;
const DISTANCES: RaceDistance[] = [5, 10, 21.0975, 42.195];
const round1 = (n: number) => Math.round(n * 10) / 10;
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const utcDate = (day: string) => new Date(`${day}T00:00:00.000Z`);
function assertFiniteRange(name: string, value: number, min: number, max: number) {
  if (!Number.isFinite(value) || value < min || value > max) throw new Error(`${name} must be between ${min} and ${max}.`);
}
export function goalPaceSecondsPerKm(distanceKm: number, goalTimeMinutes?: number) {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0 || !Number.isFinite(goalTimeMinutes) || (goalTimeMinutes ?? 0) <= 0) return undefined;
  return Math.round((goalTimeMinutes! * 60) / distanceKm);
}
export function formatPace(seconds?: number) {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return undefined;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} min/km`;
}
function phaseFor(index: number, count: number): TrainingPhase {
  if (index >= count - Math.min(3, Math.max(1, Math.ceil(count * 0.15)))) return "taper";
  const share = index / count;
  if (share < 0.3) return "base";
  if (share < 0.7) return "build";
  return "specific";
}
function localDateAfter(start: Date, days: number) {
  return new Date(start.getTime() + days * DAY_MS);
}

/** Deterministic training plan. All unvalidated cutoffs are product heuristics, never injury guarantees. */
export function generatePekiPlan(input: PlanInput): PekiPlan {
  if (!DISTANCES.includes(input.distanceKm)) throw new Error("Choose a supported race distance.");
  const today = input.today ?? isoDay(new Date());
  const todayDate = utcDate(today);
  const eventDate = utcDate(input.eventDate);
  if (!Number.isFinite(todayDate.getTime()) || !Number.isFinite(eventDate.getTime())) throw new Error("Enter valid calendar dates.");
  const daysToEvent = Math.floor((eventDate.getTime() - todayDate.getTime()) / DAY_MS);
  if (daysToEvent < 14) throw new Error("At least two weeks are needed to make a useful plan.");
  if (daysToEvent > 366) throw new Error("Plans are limited to one year.");
  assertFiniteRange("Current weekly distance", input.currentWeeklyKm, 0, 200);
  assertFiniteRange("Recent longest run", input.recentLongestKm, 0, 100);
  if (input.goalTimeMinutes !== undefined) assertFiniteRange("Goal time", input.goalTimeMinutes, 20, 1000);
  if (!input.eventName.trim() || input.eventName.length > 100) throw new Error("Enter an event name (up to 100 characters).");
  if (!["new", "returning", "experienced"].includes(input.experience)) throw new Error("Choose a running experience level.");
  const validDays = (values: number[]) => Array.isArray(values) && values.every((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (!validDays(input.trainingDays) || new Set(input.trainingDays).size !== input.trainingDays.length || input.trainingDays.length < 2 || input.trainingDays.length > 6) {
    throw new Error("Choose between two and six different training days.");
  }
  if (!validDays(input.footballDays)) throw new Error("Choose valid additional-sport days.");
  const trainingDays = [...input.trainingDays].sort((a, b) => a - b);
  const footballDays = [...new Set(input.footballDays)];
  const activeDays = trainingDays.filter((day) => !footballDays.includes(day));
  if (activeDays.length < 2) throw new Error("Keep at least two training days clear of football or other hard sport.");
  const count = Math.ceil(daysToEvent / 7);
  const baseKm = input.currentWeeklyKm > 0 ? input.currentWeeklyKm : Math.max(6, input.recentLongestKm || 6);
  const warnings: string[] = [];
  if (input.currentWeeklyKm < 3 || input.recentLongestKm < 3) warnings.push("Training history is limited. The opening weeks are intentionally conservative; review the plan before following it.");
  if (input.recentLongestKm > 0 && input.currentWeeklyKm > 0 && input.recentLongestKm > input.currentWeeklyKm * 0.75) {
    warnings.push("Your reported longest recent run is high relative to weekly volume. The plan caps early long runs and builds gradually; confirm these inputs are accurate.");
  }
  if (input.distanceKm >= 21 && count < 12) warnings.push("Preparation time is short for this event distance. PEKI cannot make up for missing preparation; consider a more conservative goal or a later event.");
  if (input.distanceKm === 42.195 && input.currentWeeklyKm < 25) warnings.push("Current weekly volume is below a typical marathon-specific preparation range. This is a planning caution, not a prediction or medical assessment.");
  if (input.goalTimeMinutes) warnings.push("Goal pace is arithmetic only and is not used as current fitness or training pace. No finish-time outcome is guaranteed.");
  if (footballDays.length) warnings.push("Football is treated as additional workload, not converted into running distance. Hard running is kept away from listed football days where possible.");

  const weeks: TrainingWeek[] = [];
  const firstWeekStart = todayDate;
  const peak = Math.max(baseKm, input.distanceKm === 42.195 ? 28 : input.distanceKm * 0.75);
  const taperWeeks = Math.min(3, Math.max(1, Math.ceil(count * 0.15)));
  const peakTarget = Math.min(Math.max(baseKm, peak), baseKm * 1.35);
  for (let i = 0; i < count; i++) {
    const starts = localDateAfter(firstWeekStart, i * 7);
    const ends = localDateAfter(starts, 6);
    const phase = phaseFor(i, count);
    const recoveryWeek = i > 0 && (i + 1) % 4 === 0 && phase !== "taper";
    const weeksLeft = count - i;
    let targetKm = Math.min(peakTarget, baseKm * (1 + Math.floor(i / 3) * 0.04));
    if (recoveryWeek) targetKm *= 0.82;
    if (phase === "taper") {
      const taperPosition = taperWeeks - weeksLeft;
      const taperFactors = taperWeeks === 3 ? [0.8, 0.6, 0.45] : taperWeeks === 2 ? [0.68, 0.45] : [0.45];
      targetKm = peakTarget * taperFactors[Math.max(0, Math.min(taperFactors.length - 1, taperPosition))];
    }
    targetKm = Math.max(Math.min(baseKm, 6), targetKm);
    const daysWanted = Math.min(activeDays.length, input.currentWeeklyKm >= 12 ? 4 : 3);
    const chosenDays = activeDays.slice(0, daysWanted);
    if (chosenDays.length < 2) continue;
    const canQuality = chosenDays.length >= 3 && input.experience !== "new" && input.currentWeeklyKm >= 15 && count >= 8 && phase !== "taper" && !recoveryWeek;
    const longShare = chosenDays.length === 2 ? 0.48 : 0.4;
    const longCap = input.recentLongestKm > 0
      ? Math.min(input.recentLongestKm + Math.floor(i / 2) * 1, targetKm * 0.72)
      : targetKm * 0.45;
    const longKm = round1(Math.max(2, Math.min(targetKm * longShare, longCap)));
    const qualityKm = canQuality ? round1(targetKm * 0.2) : 0;
    const easySlots = chosenDays.length - 1 - (canQuality ? 1 : 0);
    const easyKm = round1(Math.max(2, (targetKm - longKm - qualityKm) / Math.max(1, easySlots)));
    const dayCandidates = chosenDays.filter((day) => !footballDays.includes(day));
    const assignedDays = dayCandidates.slice(0, Math.min(chosenDays.length, dayCandidates.length));
    const workoutKinds: WorkoutKind[] = assignedDays.map((_, n) =>
      n === assignedDays.length - 1 ? "long" : canQuality && n === 1 ? "quality" : "easy",
    );
    const workouts: PlannedWorkout[] = [];
    for (let n = 0; n < assignedDays.length; n++) {
      const offset = (assignedDays[n] - starts.getUTCDay() + 7) % 7;
      const date = localDateAfter(starts, offset);
      if (date.getTime() < todayDate.getTime() || date.getTime() > eventDate.getTime()) continue;
      const kind = workoutKinds[n];
      const id = `w${i + 1}-${isoDay(date)}-${kind}`;
      const distance = kind === "long" ? longKm : kind === "quality" ? qualityKm : easyKm;
      const title = kind === "long" ? "Long easy run" : kind === "quality" ? "Controlled quality session" : "Easy run";
      const effort = kind === "quality" ? "Comfortably hard, RPE 6–7; finish with control" : "Easy, conversational effort, RPE 3–4";
      const purpose = kind === "long" ? "Build endurance while keeping the effort relaxed." : kind === "quality" ? "Practice sustained controlled effort; this is not an all-out test." : "Develop consistency and aerobic running with room to recover.";
      const structure = kind === "quality" ? "10–15 min easy warm-up · 3 × 5 min controlled effort with 3 min easy recovery · 10 min cool-down. Keep the whole session comfortable." : kind === "long" ? "Continuous relaxed running. Slow down or shorten the session if effort rises unusually." : "Continuous relaxed running. Use the talk test; pace targets are omitted unless current fitness data supports them.";
      workouts.push({ id, date: isoDay(date), week: i + 1, kind, title, distanceKm: distance, structure, effort, purpose, status: "planned" });
    }
    const actualPlanKm = round1(workouts.reduce((sum, workout) => sum + workout.distanceKm, 0));
    weeks.push({
      number: i + 1,
      startsOn: isoDay(starts),
      endsOn: isoDay(ends),
      phase,
      plannedKm: actualPlanKm,
      objective: recoveryWeek ? "Absorb recent training and arrive fresher; do not add missed sessions." : phase === "taper" ? "Reduce workload and keep familiar movement; no last-minute fitness cramming." : phase === "base" ? "Establish repeatable easy training and protect recovery." : phase === "specific" ? "Practice sustainable event preparation without increasing every session." : "Build gradually from your established routine.",
      workouts,
    });
  }
  const workoutCount = weeks.reduce((sum, week) => sum + week.workouts.length, 0);
  if (workoutCount < 2) throw new Error("The selected schedule leaves too few future workouts. Choose different training days or a later event.");
  const profile: PekiProfile = {
    eventName: input.eventName, eventDate: input.eventDate, distanceKm: input.distanceKm,
    goalTimeMinutes: input.goalTimeMinutes, currentWeeklyKm: input.currentWeeklyKm,
    recentLongestKm: input.recentLongestKm, experience: input.experience,
    trainingDays, footballDays,
  };
  return {
    engineVersion: PEKI_ENGINE_VERSION,
    createdAt: new Date().toISOString(),
    profile,
    racePaceSecondsPerKm: goalPaceSecondsPerKm(input.distanceKm, input.goalTimeMinutes),
    weeks,
    warnings,
    adjustments: [],
  };
}

export function coachAfterWorkout(args: {
  planned: PlannedWorkout;
  activity?: RunRecord;
  missed?: boolean;
  rpe?: number;
  recovery?: RecoveryStatus;
  pain?: PainStatus;
}): { message: string; action: "keep_plan" | "reduce_upcoming" | "stop_and_review"; reductionPercent?: number } {
  if (args.pain === "affects_workout") {
    return { message: "Du hast Schmerzen angegeben, die das Training beeinflussen. Pausiere die automatische Steigerung und lasse anhaltende oder zunehmende Beschwerden fachlich beurteilen. PEKI stellt keine Diagnose.", action: "stop_and_review" };
  }
  if (args.recovery === "very_tired" || (args.rpe !== undefined && args.rpe >= 9)) {
    return { message: "Die Einheit war außergewöhnlich belastend. Nimm dir Erholung; die nächste intensive Einheit sollte vorerst durch einen lockeren Lauf oder Ruhetag ersetzt werden.", action: "reduce_upcoming", reductionPercent: 20 };
  }
  if (args.missed) {
    return { message: "Ein verpasster Lauf wird nicht nachgeholt oder auf den nächsten Tag gestapelt. Der übrige Plan bleibt vorerst unverändert.", action: "keep_plan" };
  }
  if (args.activity && args.planned.distanceKm > 0 && args.activity.distanceKm && args.activity.distanceKm > args.planned.distanceKm * 1.25) {
    return { message: "Der Lauf war deutlich länger als geplant. Halte den nächsten Lauf locker und erhöhe den Umfang nicht auf Basis dieser einzelnen Einheit.", action: "reduce_upcoming", reductionPercent: 15 };
  }
  if (args.planned.kind === "easy" && args.activity && args.rpe !== undefined && args.rpe <= 5) {
    return { message: "Gut erledigt. Auch wenn der Lauf schneller war, bleibt der lockere Zweck wichtig; PEKI ändert Trainingsbereiche nicht nach einer einzelnen Einheit.", action: "keep_plan" };
  }
  return { message: "Einheit erfasst. PEKI hält den Plan stabil, bis mehrere aussagekräftige Einheiten und Erholungsrückmeldungen eine Anpassung rechtfertigen.", action: "keep_plan" };
}

export function weeklySummary(week: TrainingWeek, allWorkouts: PlannedWorkout[]) {
  const workouts = allWorkouts.filter((item) => item.week === week.number);
  const plannedKm = round1(workouts.reduce((sum, item) => sum + item.distanceKm, 0));
  const completedKm = round1(workouts.filter((item) => item.status === "completed").reduce((sum, item) => sum + item.distanceKm, 0));
  return { plannedSessions: workouts.length, completedSessions: workouts.filter((item) => item.status === "completed").length, plannedKm, completedKm, recoveryMessage: completedKm < plannedKm ? "Kein Nachholen nötig — Erholung ist Teil des Plans." : "Plan wie vorgesehen fortsetzen." };
}

export function raceReadiness(plan: PekiPlan, recentRuns: RunRecord[], today = new Date()) {
  const since = today.getTime() - 42 * DAY_MS;
  const usable = recentRuns.filter((run) => run.type.toLowerCase() === "running" && Number.isFinite(run.durationMinutes) && new Date(run.date).getTime() >= since);
  if (usable.length < 3) return { category: "Noch nicht genug Daten", detail: "PEKI braucht mehrere aktuelle Läufe, bevor es deine Vorbereitung einordnet." };
  const currentWeek = plan.weeks.find((week) => week.startsOn <= isoDay(today) && week.endsOn >= isoDay(today));
  if (currentWeek?.phase === "taper") return { category: "Taper", detail: "Die Vorbereitung geht in die Entlastung. Keine ausgefallenen Einheiten nachholen." };
  if (currentWeek?.phase === "specific") return { category: "Event-spezifische Vorbereitung", detail: "Die geplanten längeren und kontrollierten Einheiten bereiten dich schrittweise auf das Event vor." };
  return { category: "Grundlage aufbauen", detail: "Konstanz und Erholung haben Vorrang. Eine Zielzeit lässt sich aus den vorliegenden Daten nicht sicher vorhersagen." };
}
