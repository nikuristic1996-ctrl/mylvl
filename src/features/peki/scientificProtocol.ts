import { SCIENTIFIC_ENGINE_VERSION } from "../../../shared/domain/peki/scientific/config.ts";
import type { SafetyState } from "../../../shared/domain/peki/scientific/types.ts";

/**
 * Phase 9.5d.5: pure helpers of the client protocol for the Edge Function `peki-scientific` (no React, no Supabase
 * client; unit-tested in tests/pekiScientificClient.test.mjs). Nothing here grants access: the server decides and
 * re-checks everything.
 */

export type ScientificAccessView = { mode: "off" | "pilot"; granted: boolean; optedIn: boolean };
export type ScientificStatus = { active: boolean; access: ScientificAccessView; engineVersion: string };
export type ScientificReply = { status: number; body: Record<string, unknown> };

export const newScientificRequestId = () =>
  (globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + Math.random().toString(16).slice(2)).replace(/[^A-Za-z0-9_-]/g, "");

export const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Parses the status answer strictly; anything unexpected counts as inactive. */
export function parseScientificStatus(reply: ScientificReply): ScientificStatus | null {
  const access = reply.body.access;
  if (reply.status !== 200 || !isRecord(access) || (access.mode !== "off" && access.mode !== "pilot")) return null;
  const view: ScientificAccessView = { mode: access.mode, granted: access.granted === true, optedIn: access.optedIn === true };
  const versionMatches = reply.body.engineVersion === SCIENTIFIC_ENGINE_VERSION;
  return { access: view, engineVersion: String(reply.body.engineVersion ?? ""), active: versionMatches && reply.body.active === true && view.mode === "pilot" && view.granted && view.optedIn };
}

const PROFILE_KEYS = new Set(["eventName", "eventDate", "distanceKm", "goalTimeMinutes", "currentWeeklyKm", "recentLongestKm", "experience",
  "trainingDays", "footballDays", "otherSportDays", "footballMatchDays", "recentConsistencyWeeks", "performanceDistanceKm", "performanceTimeMinutes",
  "performanceDate", "performanceResults", "easyPaceSecondsPerKm", "easyPaceDate", "otherSportLabel", "longRunDay", "recoveryBaseline",
  "limitationNote", "automaticAdaptationEnabled"]);

/**
 * Profile form → request payload for a server-side plan. Only the documented keys; empty optional values are left out.
 * `observedTraining` and `readiness` are never part of it: the server derives the training basis from its own data
 * and the check-in is sent separately (its time is set by the server clock).
 */
export function scientificProfilePayload(form: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(form)) {
    if (!PROFILE_KEYS.has(key) || value === undefined || value === null || value === "") continue;
    if ((key === "goalTimeMinutes" || key === "performanceTimeMinutes" || key === "easyPaceSecondsPerKm") && !value) continue;
    out[key] = value;
  }
  // Running First (9.5d.8b.1): football days are optional; a missing list means the same as an empty one. The empty
  // list is still sent because the deployed peki-scientific v1 (9.5d.7a) requires the key until it is redeployed.
  if (!Array.isArray(out.footballDays)) out.footballDays = [];
  return out;
}

/** Check-in without a client timestamp (the server sets reportedAt). */
export function readinessPayload(readiness: { recovery?: string; complaints?: string; warningSigns?: boolean; medicalStop?: boolean } | undefined) {
  if (!readiness) return undefined;
  const out: Record<string, unknown> = {};
  if (readiness.recovery) out.recovery = readiness.recovery;
  if (readiness.complaints) out.complaints = readiness.complaints;
  if (readiness.warningSigns) out.warningSigns = true;
  if (readiness.medicalStop) out.medicalStop = true;
  return out.recovery || out.warningSigns || out.medicalStop || (out.complaints && out.complaints !== "none") ? out : undefined;
}

/** Error codes of preview/confirm answers → user text keys (see i18n catalogs). */
export const scientificErrorText: Record<string, string> = {
  stale_state: "The plan changed in the meantime. Open the preview again to see the current suggestion.",
  stale_basis: "New activities arrived since the preview. Open the preview again to see the current suggestion.",
  stale_links: "A run was linked since the preview. Open the preview again to see the current suggestion.",
  expired: "The preview is out of date. Open it again to see the current suggestion.",
  not_found: "The preview is out of date. Open it again to see the current suggestion.",
  not_enabled: "The scientific pilot is not active for your account.",
  engine_version_mismatch: "This app version does not match the server. Reload the page.",
  engine_version: "This app version does not match the server. Reload the page.",
  plan_rejected: "The server rejected the calculated plan. Your saved plan was not changed.",
  rejected: "The server rejected the calculated plan. Your saved plan was not changed.",
  invalid_profile: "Coach Peki needs a goal distance (5 km, 10 km, half marathon or marathon), a future event date and at least one running day.",
};

const BLOCKING_SAFETY: readonly SafetyState[] = ["stopEmergency", "stopMedical", "hold"];
/** Safety state of a `blocked` create reply. The server sends the state as a string; an unknown value falls back to
 *  `hold`, so a stop is never shown as a plain pause unless the server said nothing usable. */
export function blockedSafetyState(value: unknown): SafetyState {
  const state = typeof value === "string" ? value : isRecord(value) ? value.state : undefined;
  return BLOCKING_SAFETY.includes(state as SafetyState) ? state as SafetyState : "hold";
}

const SAFETY_STATES: readonly SafetyState[] = ["stopEmergency", "stopMedical", "hold", "reduced", "unknown", "normal"];
/** Safety state of a plan-check reply (`{ state }` or a plain string); null when the server sent nothing usable. */
export function checkInSafetyState(value: unknown): SafetyState | null {
  const state = typeof value === "string" ? value : isRecord(value) ? value.state : undefined;
  return SAFETY_STATES.includes(state as SafetyState) ? state as SafetyState : null;
}
/** The stricter of the saved-profile safety and today's plan check-in (S5 §3: the strictest state wins). */
export function effectiveSafetyState(profileState: SafetyState, checkIn: SafetyState | null): SafetyState {
  if (!checkIn) return profileState;
  return SAFETY_STATES.indexOf(checkIn) < SAFETY_STATES.indexOf(profileState) ? checkIn : profileState;
}
/** Training calls to action are offered only in normal, unknown or reduced states (A-T14). */
export const safetyBlocksTraining = (state: SafetyState) => state === "stopEmergency" || state === "stopMedical" || state === "hold";
