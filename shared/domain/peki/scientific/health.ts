import type { PekiPlan, PekiProfile, PekiReadiness, PlannedWorkout } from "../pekiEngine.ts";
import { pekiLocalDay } from "../pekiRunEligibility.ts";
import { H } from "./config.ts";
import { isDemanding, negativeFeedback } from "./protection.ts";

/**
 * Safety corrections E10–E12: health interruptions that outlive a single check-in. The database keeps only the kind and
 * three timestamps (no symptoms, no diagnosis, no free text). Rules:
 * - An open entry is NEVER closed by a check-in, by time, by a workout or by device data – only by the user's explicit
 *   confirmation for exactly this entry (`health_confirm`). For warning signs and a doctor's advice that confirmation
 *   documents that the medical assessment took place; it is no medical clearance by the app.
 * - warning_signs / medical_advice → stop (no training at all); illness / pain → hold (no run is suggested).
 * - After any of them closes, Coach Peki stays on easy running (`returnPhase`) until as many runs with good feedback as
 *   the existing progression rule asks for (H.progressAfterToleratedOccurrences). Product rule, no waiting period and
 *   no medical statement. An ordinary break has no entry here and keeps the existing level-R rules.
 */
export const HEALTH_KINDS = ["warning_signs", "medical_advice", "illness", "pain"] as const;
export type HealthKind = typeof HEALTH_KINDS[number];
export type HealthStatus = { open: Array<{ kind: HealthKind; reportedAt: string }>; closed: Partial<Record<HealthKind, string>> };
/** Set by the server (and by the display from the same status), never accepted from a request. */
export type HealthGuard = { stop?: "warning_signs" | "medical_advice"; hold?: "illness" | "pain"; returnPhase?: true };
export const NO_HEALTH: HealthStatus = { open: [], closed: {} };

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const isTime = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v));
export const isHealthKind = (v: unknown): v is HealthKind => HEALTH_KINDS.includes(v as HealthKind);

/** Strict: anything unexpected is null, and callers treat null as "not readable" (fail-closed), never as "no stop". */
export function parseHealthStatus(value: unknown): HealthStatus | null {
  if (!isRecord(value) || !Array.isArray(value.open) || !isRecord(value.closed)) return null;
  if (!value.open.every((e) => isRecord(e) && isHealthKind(e.kind) && isTime(e.reportedAt))) return null;
  if (!Object.entries(value.closed).every(([kind, at]) => isHealthKind(kind) && isTime(at))) return null;
  return { open: value.open.map((e) => ({ kind: e.kind, reportedAt: e.reportedAt })), closed: { ...value.closed } } as HealthStatus;
}

/** Kinds a check-in opens. */
export function reportedKinds(r: PekiReadiness | undefined): HealthKind[] {
  const out: HealthKind[] = [];
  if (r?.warningSigns) out.push("warning_signs");
  if (r?.medicalStop) out.push("medical_advice");
  if (r?.illness === "systemic") out.push("illness");
  if (r?.complaints === "affects_running") out.push("pain");
  return out;
}

type Plans = { plan: PekiPlan; history?: PekiPlan[] } | null | undefined;
/** Feedback of the current and the archived plans, so replacing a plan neither hides pain nor restarts the return phase. */
const feedbackOf = (state: Plans) => {
  const byId = new Map<string, PlannedWorkout>();
  for (const plan of [...(state?.history ?? []), ...(state ? [state.plan] : [])]) for (const week of plan.weeks ?? []) for (const w of week.workouts ?? []) {
    if (w.feedback && Number.isFinite(Date.parse(w.feedback.savedAt))) byId.set(w.id, w);
  }
  return [...byId.values()];
};
/** The newest workout feedback says that pain affected the run and the user has not confirmed since that it is gone. */
export function painReportedAfterRun(state: Plans, health: HealthStatus): boolean {
  const last = feedbackOf(state).sort((a, b) => Date.parse(a.feedback!.savedAt) - Date.parse(b.feedback!.savedAt)).pop();
  return last?.feedback?.pain === "affects_workout" && Date.parse(last.feedback.savedAt) > Date.parse(health.closed.pain ?? "1970-01-01T00:00:00Z");
}

export function healthGuard(health: HealthStatus, state: Plans): HealthGuard | undefined {
  const open = (kind: HealthKind) => health.open.some((e) => e.kind === kind);
  const guard: HealthGuard = {};
  if (open("warning_signs")) guard.stop = "warning_signs";
  else if (open("medical_advice")) guard.stop = "medical_advice";
  if (open("illness")) guard.hold = "illness";
  else if (open("pain") || painReportedAfterRun(state, health)) guard.hold = "pain";
  const since = Math.max(0, ...Object.values(health.closed).map((at) => Date.parse(at)));
  if (since > 0) {
    const day = pekiLocalDay(new Date(since).toISOString())!;
    const good = feedbackOf(state).filter((w) => w.status === "completed" && w.date >= day && Date.parse(w.feedback!.savedAt) > since && !negativeFeedback(w));
    if (good.length < H.progressAfterToleratedOccurrences.value) guard.returnPhase = true;
  }
  return Object.keys(guard).length ? guard : undefined;
}

/** Day of the latest confirmation that a health interruption is over. */
export function healthClosedOn(health: HealthStatus): string | undefined {
  const at = Object.values(health.closed).sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1);
  return at ? pekiLocalDay(at) ?? undefined : undefined;
}

/** The check-in the planning functions see: the request's answers plus the server-side guard. */
export const guardedReadiness = (r: PekiReadiness | undefined, guard: HealthGuard | undefined, now: string): PekiReadiness | undefined =>
  guard ? { ...(r ?? { reportedAt: now }), guard } : r;
/** A profile that is stored never carries the guard (it is server state, not an answer). */
export function withoutGuard(profile: PekiProfile): PekiProfile {
  if (!profile.readiness?.guard) return profile;
  const { guard: _guard, ...answers } = profile.readiness;
  const { readiness: _readiness, ...rest } = profile;
  return Object.keys(answers).some((key) => key !== "reportedAt") ? { ...rest, readiness: answers } : rest;
}
/** Demanding by the scientific load, or a legacy quality/long session. */
export const isDemandingUnit = (w: Parameters<typeof isDemanding>[0]) => w.scientific ? isDemanding(w) : w.kind === "quality" || w.kind === "long";
