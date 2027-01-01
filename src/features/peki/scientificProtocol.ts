import { SCIENTIFIC_ENGINE_VERSION } from "../../../shared/domain/peki/scientific/config.ts";
import type { SafetyState } from "../../../shared/domain/peki/scientific/types.ts";

/**
 * Phase 9.5d.5: pure helpers of the client protocol for the Edge Function `peki-scientific` (no React, no Supabase
 * client; unit-tested in tests/pekiScientificClient.test.mjs). Nothing here grants access: the server decides and
 * re-checks everything.
 */

export type ScientificAccessView = { mode: "off" | "pilot"; granted: boolean; optedIn: boolean };
export type ScientificStatus = { active: boolean; /** Looking only: the server stores and confirms nothing for this account. */ previewOnly: boolean; access: ScientificAccessView; engineVersion: string;
  /** What is open and missing, stage by stage (only for accounts with access; display only). */
  stages?: ScientificStages; upgradeInPlace: boolean };
export type ScientificStages = { personal: { open: boolean; granted: boolean; missing: string[] }; weekly: { open: boolean } };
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
  const previewOnly = versionMatches && reply.body.previewOnly === true;
  const s = versionMatches && isRecord(reply.body.stages) ? reply.body.stages : null, p = s && isRecord(s.personal) ? s.personal : null, w = s && isRecord(s.weekly) ? s.weekly : null;
  const stages: ScientificStages | null = p ? { personal: { open: p.open === true, granted: p.granted === true, missing: strs(p.missing) }, weekly: { open: w?.open === true } } : null;
  return { ...(stages ? { stages } : {}), upgradeInPlace: versionMatches && reply.body.upgradeInPlace === true, access: view, previewOnly, engineVersion: String(reply.body.engineVersion ?? ""), active: versionMatches && !previewOnly && reply.body.active === true && view.mode === "pilot" && view.granted && view.optedIn };
}

const PROFILE_KEYS = new Set(["eventName", "eventDate", "distanceKm", "goalTimeMinutes", "currentWeeklyKm", "recentLongestKm", "experience",
  "trainingDays", "recentConsistencyWeeks", "trainingYears", "raceExperience", "performanceDistanceKm", "performanceTimeMinutes",
  "performanceDate", "performanceResults", "easyPaceSecondsPerKm", "easyPaceDate", "longRunDay", "recoveryBaseline",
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
  // Running Only (E-K1, cp-ro-1): historical multisport fields of an older profile (footballDays, footballMatchDays,
  // otherSportDays, otherSportLabel) are never sent. Only an empty football list is kept because the deployed
  // peki-scientific v1 (9.5d.7a) requires the key until it is redeployed; empty means "no additional load" there.
  out.footballDays = [];
  return out;
}

/** Check-in without a client timestamp (the server sets reportedAt). */
export function readinessPayload(readiness: { recovery?: string; complaints?: string; illness?: string; warningSigns?: boolean; medicalStop?: boolean } | undefined) {
  if (!readiness) return undefined;
  const out: Record<string, unknown> = {};
  if (readiness.recovery) out.recovery = readiness.recovery;
  if (readiness.complaints) out.complaints = readiness.complaints;
  if (readiness.illness && readiness.illness !== "none") out.illness = readiness.illness;
  if (readiness.warningSigns) out.warningSigns = true;
  if (readiness.medicalStop) out.medicalStop = true;
  return out.recovery || out.warningSigns || out.medicalStop || (out.complaints && out.complaints !== "none") || out.illness ? out : undefined;
}

/** Error codes of preview/confirm answers → user text keys (see i18n catalogs). */
export const scientificErrorText: Record<string, string> = {
  stale_state: "The plan changed in the meantime. Open the preview again to see the current suggestion.",
  stale_basis: "New activities arrived since the preview. Open the preview again to see the current suggestion.",
  stale_links: "A run was linked since the preview. Open the preview again to see the current suggestion.",
  medical_stop: "Your health information changed. Open the preview again.",
  stale_health: "Your health information changed. Open the preview again.",
  health_read_failed: "Your saved health status could not be loaded, so no plan was calculated. Please try again.",
  health_write_failed: "Your saved health status could not be loaded, so no plan was calculated. Please try again.",
  expired: "The preview is out of date. Open it again to see the current suggestion.",
  not_found: "The preview is out of date. Open it again to see the current suggestion.",
  preview_only: "Read-only preview refused",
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

// ---------------------------------------------------------------------------------------------------------------
// Package 2B: overview of the Package 2 blocks (basis review, beginner development, build-up plan). The browser only
// displays what the server computed; nothing here is ever sent back. Unknown or malformed answers count as hidden.
// ---------------------------------------------------------------------------------------------------------------
export type Package2Basis = { level: string; weeklyMinutes?: number; d30Minutes?: number; currentWeeklyMinutes?: number; currentD30Minutes?: number; source: string };
export type Package2View = {
  today: string; mode: "race_plan" | "build_up"; locked: string[];
  basis: Package2Basis; effective: { weeklyMinutes?: number; d30Minutes?: number };
  checkpoint: { due: boolean; reason: string; checkpointDate: string | null; nextCheckpoint: string | null } | null;
  review: { decision: string; changed: boolean; reasons: string[]; next: Package2Basis; window: { complete: boolean; documentedMedian?: number; plannedMedian?: number } } | null;
  beginner: { possible: boolean; reasons: string[]; toleratedWeeks: number } | null;
  buildUp: { mode: string; transition: string; capacity: string; remainingWeeks: number; requiredWeeks: number; reasons: string[] } | null;
  history: { id: string; createdAt: string; kind: string; before?: Package2Basis; after?: Package2Basis; modeAfter?: string }[];
};
/** All three Package 2 blocks; while each one is locked (production: no approvals) nothing new is shown. */
export const PACKAGE2_BLOCKS = Object.freeze(["basis_rebasing", "beginner_plan", "build_up_plan"]);
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : undefined;
const strs = (v: unknown) => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 60) : [];
function basisOf(v: unknown): Package2Basis | null {
  if (!isRecord(v) || typeof v.level !== "string") return null;
  return { level: v.level, source: String(v.source ?? ""), weeklyMinutes: num(v.weeklyMinutes), d30Minutes: num(v.d30Minutes), currentWeeklyMinutes: num(v.currentWeeklyMinutes), currentD30Minutes: num(v.currentD30Minutes) };
}
export function parsePackage2Overview(reply: ScientificReply): Package2View | null {
  const b = reply.body;
  if (reply.status !== 200 || b.status !== "overview" || b.engineVersion !== SCIENTIFIC_ENGINE_VERSION) return null;
  const basis = basisOf(b.basis);
  if (!basis || typeof b.today !== "string") return null;
  const locked = strs(b.locked);
  const review = isRecord(b.review) && typeof b.review.decision === "string" ? {
    decision: b.review.decision, changed: b.review.changed === true, reasons: strs(b.review.reasons), next: basisOf(b.review.next) ?? basis,
    window: isRecord(b.review.window) ? { complete: b.review.window.complete === true, documentedMedian: num(b.review.window.documentedMedian), plannedMedian: num(b.review.window.plannedMedian) } : { complete: false },
  } : null;
  const cp = isRecord(b.checkpoint) ? { due: b.checkpoint.due === true, reason: String(b.checkpoint.reason ?? ""), checkpointDate: typeof b.checkpoint.checkpointDate === "string" ? b.checkpoint.checkpointDate : null, nextCheckpoint: typeof b.checkpoint.nextCheckpoint === "string" ? b.checkpoint.nextCheckpoint : null } : null;
  const beginner = isRecord(b.beginner) ? { possible: b.beginner.possible === true, reasons: strs(b.beginner.reasons), toleratedWeeks: num(b.beginner.toleratedWeeks) ?? 0 } : null;
  const buildUp = isRecord(b.buildUp) ? { mode: String(b.buildUp.mode ?? ""), transition: String(b.buildUp.transition ?? ""), capacity: String(b.buildUp.capacity ?? ""),
    remainingWeeks: num(b.buildUp.remainingWeeks) ?? 0, requiredWeeks: num(b.buildUp.requiredWeeks) ?? 0, reasons: strs(b.buildUp.reasons) } : null;
  const history = (Array.isArray(b.history) ? b.history : []).filter(isRecord).slice(-20).map((h) => ({ id: String(h.id ?? ""), createdAt: String(h.createdAt ?? ""), kind: String(h.kind ?? ""),
    ...(basisOf(h.before) ? { before: basisOf(h.before)! } : {}), ...(basisOf(h.after) ? { after: basisOf(h.after)! } : {}), ...(typeof h.modeAfter === "string" ? { modeAfter: h.modeAfter } : {}) }));
  const effective = isRecord(b.effective) ? { weeklyMinutes: num(b.effective.weeklyMinutes), d30Minutes: num(b.effective.d30Minutes) } : {};
  return { today: b.today, mode: b.mode === "build_up" ? "build_up" : "race_plan", locked, basis, effective, checkpoint: cp, review, beginner, buildUp, history };
}
/** Visible only when at least one Package 2 block is unlocked by the server (never in production without approvals). */
export const package2Visible = (view: Package2View | null): view is Package2View => Boolean(view) && PACKAGE2_BLOCKS.some((block) => !view!.locked.includes(block));
// ---------------------------------------------------------------------------------------------------------------
// Package 3: Coach Peki's progression recommendation (part of the same server overview). Display only; the browser never
// sends a dose back – a preview names only its kind, the confirmation only the request id.
// ---------------------------------------------------------------------------------------------------------------
export type Package3Dose = { level: string; easy: number[]; long: number | null; weeklyMinutes: number; runs: number };
export type Package3View = {
  recommendation: "extend_long" | "raise_volume" | "change_frequency" | "maintain" | "reduce";
  axis?: string; effectiveFrom: string; previewable: boolean; reasons: string[]; blockers: string[];
  doseBefore: Package3Dose; doseAfter: Package3Dose; adoption: "none" | "pending" | "adopted"; toleratedWeeks: number;
  rules: { week: string; long: string }; corridor: { ceiling: number; longCap: number; longCapBy: string } | null;
  history: { id: string; createdAt: string; kind: string; decision?: string; doseBefore?: Package3Dose; doseAfter?: Package3Dose }[];
};
const RECOMMENDATIONS = ["extend_long", "raise_volume", "change_frequency", "maintain", "reduce"] as const;
function doseOf(v: unknown): Package3Dose | null {
  if (!isRecord(v) || typeof v.level !== "string" || num(v.weeklyMinutes) === undefined || num(v.runs) === undefined) return null;
  return { level: v.level, easy: Array.isArray(v.easy) ? v.easy.filter((x): x is number => typeof x === "number").slice(0, 8) : [], long: num(v.long) ?? null, weeklyMinutes: num(v.weeklyMinutes)!, runs: num(v.runs)! };
}
/** Visible only when the server unlocked Package 3 for this user and plan (never in production without approvals). */
export function parsePackage3Overview(reply: ScientificReply): Package3View | null {
  const b = reply.body;
  if (reply.status !== 200 || b.status !== "overview" || b.engineVersion !== SCIENTIFIC_ENGINE_VERSION || !isRecord(b.progression)) return null;
  const p = b.progression;
  if (strs(p.locked).length || !isRecord(p.review)) return null;
  const r = p.review;
  const rec = RECOMMENDATIONS.find((x) => x === r.recommendation);
  const before = doseOf(r.doseBefore), after = doseOf(r.doseAfter);
  if (!rec || !before || !after || typeof r.effectiveFrom !== "string") return null;
  const corridor = isRecord(r.corridor) && num(r.corridor.ceiling) !== undefined && num(r.corridor.longCap) !== undefined
    ? { ceiling: num(r.corridor.ceiling)!, longCap: num(r.corridor.longCap)!, longCapBy: String(r.corridor.longCapBy ?? "") } : null;
  const history = (Array.isArray(p.history) ? p.history : []).filter(isRecord).slice(-20).map((h) => ({ id: String(h.id ?? ""), createdAt: String(h.createdAt ?? ""), kind: String(h.kind ?? ""),
    ...(typeof h.decision === "string" ? { decision: h.decision } : {}), ...(doseOf(h.doseBefore) ? { doseBefore: doseOf(h.doseBefore)! } : {}), ...(doseOf(h.doseAfter) ? { doseAfter: doseOf(h.doseAfter)! } : {}) }));
  return {
    recommendation: rec, ...(typeof r.axis === "string" ? { axis: r.axis } : {}), effectiveFrom: r.effectiveFrom, previewable: r.previewable === true,
    reasons: strs(r.reasons), blockers: strs(r.blockers), doseBefore: before, doseAfter: after,
    adoption: r.adoption === "pending" ? "pending" : r.adoption === "adopted" ? "adopted" : "none", toleratedWeeks: num(r.toleratedWeeks) ?? 0,
    rules: isRecord(r.rules) ? { week: String(r.rules.week ?? ""), long: String(r.rules.long ?? "") } : { week: "", long: "" }, corridor, history,
  };
}

/** Package 4 (locked): pace recommendation of the server for display. Unknown or incomplete content is never shown. */
export type P4Band = { min: number; max: number };
export type Package4Paces = { zones: Partial<Record<"recovery" | "easy" | "long" | "steady" | "tempo" | "threshold" | "interval", P4Band>>; race?: P4Band; validUntil: string;
  reference: { distanceKm: number; timeMinutes: number; date: string; class: "documented_race" | "documented_test" | "self_reported_race" } };
export const P4_VIEW_DECISIONS = ["start", "record", "refresh", "faster", "slower", "suspend", "race_specific", "maintain"] as const;
export type Package4View = {
  decision: (typeof P4_VIEW_DECISIONS)[number]; previewable: boolean; effectiveFrom: string; reasons: string[]; raceSpecific: boolean;
  current: Package4Paces | null; proposed: Package4Paces | null;
  goal: { category: string; goalTimeMinutes?: number; estimateMinutes?: number } | null;
  intensity: { runs: number; totalMinutes: number; demandingMinutes: number; share?: number } | null;
  history: { id: string; createdAt: string; kind: string; decision?: string }[];
};
const bandOf = (v: unknown): P4Band | undefined => isRecord(v) && num(v.min) !== undefined && num(v.max) !== undefined && num(v.min)! >= 60 && num(v.max)! >= num(v.min)! ? { min: num(v.min)!, max: num(v.max)! } : undefined;
export function parsePackage4Paces(v: unknown): Package4Paces | null {
  if (!isRecord(v) || !isRecord(v.zones) || !isRecord(v.reference) || typeof v.validUntil !== "string") return null;
  const r = v.reference, cls = (["documented_race", "documented_test", "self_reported_race"] as const).find((c) => c === r.class);
  if (!cls || num(r.distanceKm) === undefined || num(r.timeMinutes) === undefined || typeof r.date !== "string") return null;
  const zones: Package4Paces["zones"] = {};
  for (const k of ["recovery", "easy", "long", "steady", "tempo", "threshold", "interval"] as const) { const b = bandOf(v.zones[k]); if (b) zones[k] = b; }
  const race = isRecord(v.race) ? bandOf(v.race.band) : undefined;
  return { zones, ...(race ? { race } : {}), validUntil: v.validUntil, reference: { distanceKm: num(r.distanceKm)!, timeMinutes: num(r.timeMinutes)!, date: r.date, class: cls } };
}
/** Visible only when the server unlocked Package 4 for this user and plan (never in production without approvals). */
export function parsePackage4Overview(reply: ScientificReply): Package4View | null {
  const b = reply.body;
  if (reply.status !== 200 || b.status !== "overview" || b.engineVersion !== SCIENTIFIC_ENGINE_VERSION || !isRecord(b.pacing)) return null;
  const p = b.pacing;
  if (strs(p.locked).length || !isRecord(p.review)) return null;
  const r = p.review, decision = P4_VIEW_DECISIONS.find((x) => x === r.decision);
  if (!decision || typeof r.effectiveFrom !== "string") return null;
  const g = isRecord(p.goal) ? p.goal : null, i = isRecord(p.intensity) ? p.intensity : null;
  return {
    decision, previewable: r.previewable === true, effectiveFrom: r.effectiveFrom, reasons: strs(r.reasons), raceSpecific: r.raceSpecific === true,
    current: parsePackage4Paces(r.current), proposed: parsePackage4Paces(r.proposed),
    goal: g ? { category: String(g.category ?? ""), ...(num(g.goalTimeMinutes) !== undefined ? { goalTimeMinutes: num(g.goalTimeMinutes)! } : {}), ...(num(g.estimateMinutes) !== undefined ? { estimateMinutes: num(g.estimateMinutes)! } : {}) } : null,
    intensity: i && num(i.totalMinutes) !== undefined && num(i.demandingMinutes) !== undefined ? { runs: num(i.runs) ?? 0, totalMinutes: num(i.totalMinutes)!, demandingMinutes: num(i.demandingMinutes)!, ...(num(i.share) !== undefined ? { share: num(i.share)! } : {}) } : null,
    history: (Array.isArray(p.history) ? p.history : []).filter(isRecord).slice(-20).map((h) => ({ id: String(h.id ?? ""), createdAt: String(h.createdAt ?? ""), kind: String(h.kind ?? ""), ...(typeof h.decision === "string" ? { decision: h.decision } : {}) })),
  };
}
