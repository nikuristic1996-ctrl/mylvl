// Phase 9.5d.1/9.5d.2: reproducible PEKI plan scenarios with synthetic profiles.
// Prints, per scenario, the distribution of workout kinds and session types, phases, weekly kilometres, long-run
// range, hard-day spacing and the share of intensive kilometres produced by the current engine, next to the
// engine 1.1.0 numbers recorded in the 9.5d.1 audit. No production data; nothing is written.
// Usage: node --experimental-strip-types --no-warnings tests/tools/peki-plan-audit.mjs [--json]
import { estimatePeakWeeklyKm, generatePekiPlan, isHardWorkout, PEKI_ENGINE_VERSION } from "../../shared/domain/peki/pekiEngine.ts";

export const AUDIT_TODAY = "2026-12-15";
const observed = (weeklyKm, longestKm, runCount, distinctWeeks) => ({ weeklyKm, longestKm, runCount, distinctWeeks, asOf: AUDIT_TODAY, quality: "trusted" });
const result = (distanceKm, timeMinutes, date) => ({ distanceKm, timeMinutes, date, kind: "race_best", source: "self_reported" });
const base = { footballDays: [], otherSportDays: [], performanceResults: [], today: AUDIT_TODAY };

/** Synthetic scenarios (9.5d.1 brief, section 4). The PO profile uses the reported inputs, not production rows. */
export const AUDIT_SCENARIOS = [
  { id: "beginner-10k", label: "Laufanfänger ohne Leistungsreferenz (10 km)", input: { ...base, eventName: "Audit 10K", eventDate: "2027-04-11", distanceKm: 10,
    currentWeeklyKm: 10, recentLongestKm: 6, experience: "beginner", trainingDays: [1, 3, 6] } },
  { id: "experienced-hm", label: "Erfahren mit Leistungsreferenz, Konsistenz 12 Wochen (Halbmarathon)", input: { ...base, eventName: "Audit HM", eventDate: "2027-04-11", distanceKm: 21.0975,
    currentWeeklyKm: 32, recentLongestKm: 16, experience: "experienced", trainingDays: [1, 3, 5, 6], recentConsistencyWeeks: 12, recoveryBaseline: "normal",
    performanceResults: [result(10, 52, "2026-11-22")] } },
  { id: "po-marathon", label: "PO-Profil (Marathon 18.04.2027, Konsistenzfeld leer)", input: { ...base, eventName: "Audit Marathon", eventDate: "2027-04-18", distanceKm: 42.195, goalTimeMinutes: 255,
    currentWeeklyKm: 30, recentLongestKm: 23, experience: "experienced", trainingDays: [2, 4, 6, 0], recoveryBaseline: "fresh",
    observedTraining: observed(24.9, 23.003, 18, 6),
    performanceResults: [result(5, 28, "2026-11-08"), result(10, 59, "2026-10-12"), result(21.0975, 138, "2026-09-20")] } },
  { id: "po-marathon-consistency-6", label: "PO-Profil, aber 6 regelmässige Wochen eingetragen", input: null },
  { id: "advanced-marathon", label: "Fortgeschrittener Marathonläufer (pro, 60 km/Woche)", input: { ...base, eventName: "Audit Marathon Pro", eventDate: "2027-04-18", distanceKm: 42.195, goalTimeMinutes: 190,
    currentWeeklyKm: 60, recentLongestKm: 30, experience: "pro", trainingDays: [1, 2, 3, 4, 6, 0], recentConsistencyWeeks: 20, recoveryBaseline: "normal",
    performanceResults: [result(21.0975, 88, "2026-11-29")] } },
  { id: "football-hm", label: "Mit Fussball (Di/Do), erfahren, Halbmarathon", input: { ...base, eventName: "Audit HM Fussball", eventDate: "2027-04-11", distanceKm: 21.0975,
    currentWeeklyKm: 28, recentLongestKm: 14, experience: "experienced", trainingDays: [1, 3, 5, 6, 0], footballDays: [2, 4], recentConsistencyWeeks: 10 } },
  { id: "tired-pain", label: "Schlechte Erholung und Beschwerden (erfahren, Marathon)", input: { ...base, eventName: "Audit Marathon müde", eventDate: "2027-04-18", distanceKm: 42.195,
    currentWeeklyKm: 35, recentLongestKm: 20, experience: "experienced", trainingDays: [1, 3, 5, 6], recentConsistencyWeeks: 12, recoveryBaseline: "very_tired", limitationNote: "Achillessehne gereizt" } },
];
AUDIT_SCENARIOS[3].input = { ...AUDIT_SCENARIOS[2].input, recentConsistencyWeeks: 6 };
// Phase 9.5d.2: further distances, levels and missing data.
AUDIT_SCENARIOS.push(
  { id: "experienced-5k", label: "Erfahren, 5 km, Konsistenz 8 Wochen", input: { ...base, eventName: "Audit 5K", eventDate: "2027-03-14", distanceKm: 5,
    currentWeeklyKm: 30, recentLongestKm: 12, experience: "experienced", trainingDays: [1, 3, 5, 0], recentConsistencyWeeks: 8, performanceResults: [result(5, 24, "2026-12-01")] } },
  { id: "experienced-10k", label: "Erfahren, 10 km, nur beobachtete Historie", input: { ...base, eventName: "Audit 10K exp", eventDate: "2027-04-11", distanceKm: 10,
    currentWeeklyKm: 35, recentLongestKm: 14, experience: "experienced", trainingDays: [2, 4, 6, 0], observedTraining: observed(33, 14, 20, 6) } },
  { id: "beginner-hm", label: "Anfänger, Halbmarathon, 3 Tage", input: { ...base, eventName: "Audit HM beginner", eventDate: "2027-05-09", distanceKm: 21.0975,
    currentWeeklyKm: 15, recentLongestKm: 8, experience: "beginner", trainingDays: [2, 4, 0], recentConsistencyWeeks: 6 } },
  { id: "beginner-marathon", label: "Anfänger, Marathon, 4 Tage", input: { ...base, eventName: "Audit M beginner", eventDate: "2027-06-06", distanceKm: 42.195,
    currentWeeklyKm: 25, recentLongestKm: 12, experience: "beginner", trainingDays: [1, 3, 5, 6], recentConsistencyWeeks: 8 } },
  { id: "missing-data", label: "Fehlende Daten (kein Umfang, kein Long Run)", input: { ...base, eventName: "Audit cold", eventDate: "2027-04-11", distanceKm: 10,
    currentWeeklyKm: 0, recentLongestKm: 0, experience: "beginner", trainingDays: [1, 3, 6] } },
);

/** Engine 1.1.0 results recorded in docs/PEKI_TRAINING_AUDIT_9_5D1.md (for the before/after comparison). */
export const BEFORE_1_1_0 = {
  "beginner-10k": { peak: 11.9, longMax: null, easy: 31, long: 16, quality: 0 },
  "experienced-hm": { peak: 53.9, longMax: 19.5, quality: 15 },
  "po-marathon": { peak: 41.2, longMax: 21.4, easy: 51, long: 17, quality: 0, confidence: "limited" },
  "po-marathon-consistency-6": { peak: 44.3, easy: 34, long: 17, quality: 17, confidence: "moderate", qualityAfterLong: 17 },
  "advanced-marathon": { peak: 117, longMax: 49.1 },
  "football-hm": { quality: 16 },
  "tired-pain": { peak: 62, quality: 16 },
};

const round1 = (n) => Math.round(n * 10) / 10;
const dayNumber = (iso) => Math.round(Date.parse(iso + "T00:00:00Z") / 86_400_000);
export function summarizePlan(plan) {
  const workouts = plan.weeks.flatMap((week) => week.workouts);
  const kinds = { easy: 0, long: 0, quality: 0, race: 0 };
  for (const workout of workouts) kinds[workout.kind] += 1;
  const sessions = {};
  for (const workout of workouts) { const key = workout.session ?? workout.kind; sessions[key] = (sessions[key] ?? 0) + 1; }
  const phases = {};
  for (const week of plan.weeks) phases[week.phase] = (phases[week.phase] ?? 0) + 1;
  const training = workouts.filter((workout) => workout.kind !== "race");
  const totalKm = training.reduce((sum, workout) => sum + workout.distanceKm, 0);
  const qualityKm = training.filter((workout) => workout.kind === "quality").reduce((sum, workout) => sum + workout.distanceKm, 0);
  const longs = training.filter((workout) => workout.kind === "long").map((workout) => workout.distanceKm);
  const hardDays = workouts.filter(isHardWorkout).map((workout) => dayNumber(workout.date)).sort((a, b) => a - b);
  const sorted = [...workouts].sort((a, b) => a.date.localeCompare(b.date));
  return {
    engineVersion: plan.engineVersion, weeks: plan.weeks.length, kinds, sessions, phases,
    weeklyKm: plan.weeks.map((week) => week.plannedKm),
    peakWeekKm: Math.max(...plan.weeks.slice(0, -1).map((week) => week.plannedKm)),
    longRunKm: longs.length ? { first: longs[0], max: Math.max(...longs) } : null,
    qualityShareOfKm: totalKm ? round1((qualityKm / totalKm) * 100) : 0,
    efforts: [...new Set(training.map((workout) => workout.effort))],
    confidence: plan.loadAssessment?.confidence, calculatedPeakKm: plan.loadAssessment?.calculatedPeakKm,
    confidenceSource: plan.loadAssessment?.confidenceBasis?.source ?? null, intensityLevel: plan.loadAssessment?.intensityLevel ?? null,
    hardOnConsecutiveDays: hardDays.filter((day, index) => index > 0 && day - hardDays[index - 1] <= 1).length,
    qualityAfterLong: sorted.filter((workout, index) => index > 0 && workout.kind === "quality" && sorted[index - 1].kind === "long" &&
      dayNumber(workout.date) - dayNumber(sorted[index - 1].date) === 1).length,
    racePaceSecondsPerKm: plan.racePaceSecondsPerKm ?? null,
  };
}

export function runAudit() {
  return AUDIT_SCENARIOS.map(({ id, label, input }) => {
    const plan = generatePekiPlan(input);
    const effectiveWeekly = input.observedTraining?.weeklyKm ?? input.currentWeeklyKm;
    const load = estimatePeakWeeklyKm({ ...input, currentWeeklyKm: effectiveWeekly, recentLongestKm: input.observedTraining?.longestKm ?? input.recentLongestKm });
    return { id, label, summary: summarizePlan(plan), load };
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const rows = runAudit();
  if (process.argv.includes("--json")) { console.log(JSON.stringify({ engine: PEKI_ENGINE_VERSION, today: AUDIT_TODAY, rows }, null, 2)); }
  else {
    console.log(`PEKI engine ${PEKI_ENGINE_VERSION} · reference day ${AUDIT_TODAY}`);
    for (const { id, label, summary: s } of rows) {
      console.log(`\n## ${label}`);
      console.log(`weeks ${s.weeks} · confidence ${s.confidence} (${s.confidenceSource}) · intensity ${s.intensityLevel} · calculated peak ${s.calculatedPeakKm} km`);
      console.log(`kinds easy ${s.kinds.easy} · long ${s.kinds.long} · quality ${s.kinds.quality} · race ${s.kinds.race} · quality km share ${s.qualityShareOfKm} %`);
      console.log(`sessions ${Object.entries(s.sessions).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
      console.log(`hard sessions on consecutive days ${s.hardOnConsecutiveDays} · quality the day after the long run ${s.qualityAfterLong}`);
      if (BEFORE_1_1_0[id]) console.log(`engine 1.1.0 (9.5d.1 audit) ${JSON.stringify(BEFORE_1_1_0[id])}`);
      console.log(`phases ${Object.entries(s.phases).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
      console.log(`weekly km ${s.weeklyKm.join(" / ")}`);
      console.log(`long run first ${s.longRunKm?.first} km · max ${s.longRunKm?.max} km`);
      console.log(`efforts ${s.efforts.join(" | ")}`);
    }
  }
}
