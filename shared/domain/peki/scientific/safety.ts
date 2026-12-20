import type { Activity } from "../../activity/activity.ts";
import type { PekiProfile } from "../pekiEngine.ts";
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
export type SafetyResult = { state: SafetyState; reasons: ReasonCode[]; fatigueCaution: boolean; fresh: boolean };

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
  if (r?.medicalStop) states.push("stopMedical");
  if (r?.complaints === "affects_running") states.push("hold");
  if (typeof profile.limitationNote === "string" && profile.limitationNote.trim()) states.push("hold");
  if (r?.complaints === "mild" || r?.recovery === "very_tired" || profile.recoveryBaseline === "very_tired") states.push("reduced");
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
  return { state, reasons, fatigueCaution, fresh };
}

/** Whether CP may show a training prompt / CTA at all (AD-08: stop and hold suppress it, incl. deep links). */
export const allowsTrainingPrompt = (state: SafetyState) => state === "normal" || state === "unknown" || state === "reduced";
/** Whether a new demanding/high session may be recommended now. Only `normal`. */
export const allowsDemanding = (state: SafetyState) => state === "normal";
