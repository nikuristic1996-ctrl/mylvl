import type { Activity } from "../../activity/activity.ts";
import type { PekiProfile, PekiReadiness } from "../pekiEngine.ts";
import type { ReasonCode } from "./config.ts";
import { isReadinessFresh } from "./observation.ts";
import type { SafetyState } from "./types.ts";

/**
 * S3 TR-01 / S5 AD-06–08: one authoritative safety gate for generation, candidates, preview, confirm, CTA and undo.
 * Only structured answers are evaluated; free text is never diagnosed (a non-empty limitation note is treated as an
 * unclear finding → hold). Wearable values are not an input and can never override a stop. Negative answers do not
 * expire after 24 h; only a positive answer needs to be fresh. The strictest state always wins.
 */
export const SAFETY_ORDER: readonly SafetyState[] = ["stopEmergency", "stopMedical", "hold", "reduced", "unknown", "normal"];
export const strictest = (...states: SafetyState[]): SafetyState =>
  states.reduce((worst, state) => SAFETY_ORDER.indexOf(state) < SAFETY_ORDER.indexOf(worst) ? state : worst, "normal" as SafetyState);
/** Why a stop, hold or reduction applies, only where the text differs from the default of the state. */
export type SafetyCause = "warning_signs" | "illness" | "return";
export type SafetyResult = { state: SafetyState; reasons: ReasonCode[]; fatigueCaution: boolean; fresh: boolean; cause?: SafetyCause };

const answered = (r: PekiReadiness) => Object.keys(r).some((key) => key !== "guard" && key !== "reportedAt");
/**
 * E12: the profile with the current check-in. A check-in replaces the saved answers but never lifts a saved stop, and the
 * server-side guard alone (no answers) keeps the saved answers.
 */
export function withReadiness(profile: PekiProfile, readiness?: PekiReadiness): PekiProfile {
  if (!readiness) return profile;
  const saved = profile.readiness;
  if (!answered(readiness)) return { ...profile, readiness: { ...(saved ?? readiness), ...(readiness.guard ? { guard: readiness.guard } : {}) } };
  return { ...profile, readiness: { ...readiness, ...(saved?.warningSigns ? { warningSigns: true } : {}), ...(saved?.medicalStop ? { medicalStop: true } : {}) } };
}
/** The time of a real check-in for the audit entry; null when only the server-side guard was present. */
export const checkInRecord = (r?: PekiReadiness) => r && answered(r) ? { reportedAt: r.reportedAt } : null;

/** Last relevant activity (any sport, recorded and not in the future): a newer activity invalidates a check-in (AD-07). */
export function lastRelevantActivityAt(activities: Activity[], now: string): string | undefined {
  const limit = Date.parse(now);
  let latest: string | undefined;
  for (const activity of activities) {
    if (activity.demo || activity.validationStatus === "rejected") continue;
    const at = Date.parse(activity.date);
    if (!Number.isFinite(at) || at > limit) continue;
    if (!latest || at > Date.parse(latest)) latest = activity.date;
  }
  return latest;
}

export function evaluateSafety(profile: PekiProfile, activities: Activity[], today: string, now: string): SafetyResult {
  const r = profile.readiness;
  const reasons: ReasonCode[] = [];
  const states: SafetyState[] = [];
  if (r?.warningSigns) states.push("stopEmergency");
  if (r?.medicalStop || r?.guard?.stop) states.push("stopMedical");
  if (r?.complaints === "affects_running" || r?.illness === "systemic" || r?.guard?.hold) states.push("hold");
  if (typeof profile.limitationNote === "string" && profile.limitationNote.trim()) states.push("hold");
  if (r?.complaints === "mild" || r?.illness === "mild" || r?.guard?.returnPhase || r?.recovery === "very_tired" || profile.recoveryBaseline === "very_tired") states.push("reduced");
  const fresh = Boolean(r && isReadinessFresh(r.reportedAt, today, now, lastRelevantActivityAt(activities, now)));
  const positive = fresh && (r!.recovery === "fresh" || r!.recovery === "normal" || r!.recovery === "tired") && (r!.complaints ?? "none") === "none";
  if (!positive) states.push("unknown");
  const state = strictest(...states);
  const fatigueCaution = state === "normal" && (r?.recovery === "tired" || profile.recoveryBaseline === "tired");
  if (state === "stopEmergency" || state === "stopMedical") reasons.push("SAFETY_STOP");
  else if (state === "hold") reasons.push("RECOVERY_HOLD");
  else if (state === "reduced") reasons.push("RECOVERY_REDUCE");
  else if (state === "unknown") reasons.push("READINESS_UNKNOWN");
  if (fatigueCaution) reasons.push("FATIGUE_CAUTION");
  const cause: SafetyCause | undefined = state === "stopMedical" && r?.guard?.stop === "warning_signs" ? "warning_signs"
    : state === "hold" && (r?.illness === "systemic" || r?.guard?.hold === "illness") ? "illness"
    : state === "reduced" && r?.guard?.returnPhase ? "return" : undefined;
  return { state, reasons, fatigueCaution, fresh, ...(cause ? { cause } : {}) };
}

/** Whether CP may show a training prompt / CTA at all (AD-08: stop and hold suppress it, incl. deep links). */
export const allowsTrainingPrompt = (state: SafetyState) => state === "normal" || state === "unknown" || state === "reduced";
/** Whether a new demanding/high session may be recommended now. Only `normal`. */
export const allowsDemanding = (state: SafetyState) => state === "normal";
