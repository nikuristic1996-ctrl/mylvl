import type { Activity } from "../../activity/activity.ts";
import type { PekiPlan, PekiProfile, PekiReadiness, PlannedWorkout } from "../pekiEngine.ts";
import { deriveObservedTraining } from "../pekiObservedTraining.ts";
import { pekiAddDays, pekiLocalDay } from "../pekiRunEligibility.ts";
import { decodePekiState, type SavedPekiState } from "../pekiState.ts";
import { adaptScientificPlan, previewRevisionUndo } from "./adapt.ts";
import { H, SCIENTIFIC_CONFIG_VERSION, SCIENTIFIC_ENGINE_VERSION, SCIENTIFIC_RULES_MARKER, SCIENTIFIC_SCOPE_MARKER, type ReasonCode, type ScientificContext } from "./config.ts";
import { isCalendarDate, validateScientificDocument } from "./planDocument.ts";
import { generateScientificPlan } from "./planner.ts";
import { previewScientificUpgrade, REVISION_PREFIX, validatePlanInvariants, validateScientificRevision, workoutsOf, type RevisionPreview } from "./revision.ts";
import { b2Context, type B2Context } from "./protection.ts";
import { evaluateSafety, withReadiness, type SafetyResult } from "./safety.ts";
import { isSimulationScenario, simulateTraining, type SimulationScenario } from "./simulation.ts";
import { guardedReadiness, healthClosedOn, healthGuard, isHealthKind, painReportedAfterRun, reportedKinds, withoutGuard, type HealthKind, type HealthStatus } from "./health.ts";
import { STAGE3_DOCUMENTED_APPROVALS, breakNote, breakReasonHealthy, isBreakReason, stage3Rules, type BreakReason, type Stage3Context, type Stage3Rules } from "./stage3.ts";
import { PACKAGE3_DOCUMENTED_APPROVALS, progressionUnlocked, previewProgression, previewProgressionReject, progressionOverview, type Package3Context } from "./package3.ts";
import { PACKAGE3_ENTRY } from "./package3Core.ts";
import { PACKAGE4_DOCUMENTED_APPROVALS, paceGrowthPending, paceOverview, paceReview, previewPaceReject, previewPaceUpdate, type Package4Context } from "./package4.ts";
import { PACKAGE4_ENTRY } from "./package4Core.ts";
import type { Package4Performance } from "./types.ts";
import { developmentOpen, missingStageA, personalPlanOpen, returnApproved, S4_ALL_APPROVALS, STAGE4_DOCUMENTED_APPROVALS, type DevelopmentContext } from "./development.ts";
import { dataCheck, planReassessment, recentBreak } from "./personalPlan.ts";
import { DEVELOPMENT_ENTRY, developmentHistorySince, previewDevelopment, realLimits, stateFeedback } from "./developmentReview.ts";
import { performanceReview, runFacts, TREND_DOCUMENTED_APPROVALS, trendOpen, type TrendContext } from "./performanceTrend.ts";
import type { StoredRunDetails } from "../../activity/runDetails.ts";
import { previousCourse } from "./developmentReview.ts";
import { PACKAGE2_DOCUMENTED_APPROVALS, PACKAGE2_ENTRY, currentMode, package2Overview, previewBasisChange, previewBeginnerStep, previewBuildUpChange, reviewBasis, type Package2Context, type P2Preview } from "./package2.ts";

/**
 * Phase 9.5d.5 (Codex review P1/P2): the server-authoritative core of the scientific engine 2.x.
 *
 * Runtime-neutral (Deno Edge Function `peki-scientific`, Node tests, E2E double): every host access is injected.
 * - The client never sends a plan document. It sends an action, a request id, its engine version and – for a new
 *   plan – a whitelisted profile; for check-ins a whitelisted readiness object. Everything else is read by the
 *   server itself: the saved state (caller's JWT, RLS), the activity basis and its fingerprint in one snapshot
 *   (`peki_read_activity_basis`, JWT), the link table (JWT) and the access state (`peki_scientific_status`).
 * - The server computes the complete next state with the same deterministic domain modules the browser uses,
 *   validates it strictly (planDocument.ts + revision invariants) and stores it as a preview (service role, SECURITY
 *   DEFINER, no table grant for users). Confirmation only names the request id: the database commits exactly the
 *   stored next state after re-checking expiry, local day, engine version, access (kill switch), compare-and-swap on
 *   the saved state, the data-basis fingerprint and the link table – atomically, idempotently per request id.
 * - Access: global mode `pilot` AND an explicit per-account grant AND the user's own opt-in. Default: off.
 *   Browser flags or localStorage are never read here.
 * - Preview-only access (`previewOnly`): an explicitly marked account may only look at a new plan calculated from its own
 *   runs. Nothing is stored (no preview row, so there is no ticket to confirm), nothing is recorded and every confirmation
 *   is refused. It is not a pilot access: without a grant the database refuses every scientific write of the account too.
 */
export const SCIENTIFIC_SERVER_PROTOCOL = 1;
export const SERVER_PILOT_CONTEXT: ScientificContext = Object.freeze({ mode: "server_pilot", reason: "per-account pilot (server access check)" });

export type ScientificAccess = {
  mode: "off" | "pilot"; granted: boolean; optedIn: boolean;
  /** Account marked by the service role for looking only. It wins over every pilot access. */
  previewOnly?: boolean;
  /** Stage A: this account may store a personal development plan (own grant of the service role, never part of the pilot grant). */
  personalPlan?: boolean;
};
export const scientificAccessActive = (a: ScientificAccess | null | undefined) => Boolean(a && a.previewOnly !== true && a.mode === "pilot" && a.granted === true && a.optedIn === true);

export type PreviewKind = "create" | "upgrade" | "revision" | "undo";
/**
 * Package 2B protocol kinds (approval-locked). The client only names the kind; the server reads activities and plan,
 * computes the review / step / mode change itself and stores the result as a DB preview of kind "revision" (no migration:
 * the existing commit path – CAS on the saved state, fingerprint, link table, expiry, engine version, idempotency per
 * request id, guard trigger – applies unchanged).
 */
export type Package2PreviewKind = "basis_review" | "beginner_step" | "plan_mode";
export const PACKAGE2_PREVIEW_KINDS: readonly Package2PreviewKind[] = Object.freeze(["basis_review", "beginner_step", "plan_mode"]);
/**
 * Package 3 protocol kinds (approval-locked, same storage as Package 2): "progression" previews Coach Peki's recommended
 * step, "progression_reject" records its rejection (append-only entry, nothing else changes).
 */
export type Package3PreviewKind = "progression" | "progression_reject";
export const PACKAGE3_PREVIEW_KINDS: readonly Package3PreviewKind[] = Object.freeze(["progression", "progression_reject"]);
/**
 * Package 4 protocol kinds (approval-locked, same storage): "pace_update" previews Coach Peki's pace recommendation and may
 * carry one new performance of the user (whitelisted like the plan profile, always "self_reported"); "pace_reject"
 * records "not now".
 */
export type Package4PreviewKind = "pace_update" | "pace_reject";
export const PACKAGE4_PREVIEW_KINDS: readonly Package4PreviewKind[] = Object.freeze(["pace_update", "pace_reject"]);
/** Stage 4 (approval-locked, same storage): the weekly review of a development plan; may carry one new performance. */
export type DevelopmentPreviewKind = "development";
export type PreviewRow = {
  /** Stored DB kind; Package 2 previews are stored as "revision". */
  requestId: string; kind: PreviewKind; expectedState: unknown; nextState: SavedPekiState;
  basisSince: string; basisFingerprint: string; engineVersion: string; previewDay: string; expiresAt: string;
};
export type CommitResult =
  | { ok: true; state: SavedPekiState; replayed: boolean }
  | { ok: false; code: "not_found" | "expired" | "stale_state" | "stale_basis" | "stale_links" | "not_enabled" | "engine_version" | "medical_stop" | "rejected" | "failed" };
export type HealthConfirmResult = { ok: true; health: HealthStatus } | { ok: false; code: "not_found" | "stale_health" | "failed" };
export type StoreResult = "stored" | "duplicate";

export type ScientificServerDeps = {
  now: () => string;
  newPlanId: () => string;
  readAccess: () => Promise<ScientificAccess>;
  /** Raw jsonb of the caller's saved state (or null). The raw value is the compare-and-swap reference. */
  readState: () => Promise<unknown | null>;
  readBasis: (since: string) => Promise<{ fingerprint: string; activities: Activity[] }>;
  readLinkedWorkoutIds: () => Promise<string[]>;
  /**
   * E10–E12: open and closed health interruptions of the caller. Required (no default): a host that cannot read them
   * must throw, so no preview is ever computed without knowing about a stop.
   */
  readHealth: () => Promise<HealthStatus>;
  /** Opens the reported kinds (idempotent). There is no way to close one through a check-in. */
  recordHealth: (kinds: HealthKind[], reportId?: string) => Promise<HealthStatus>;
  /** The user's explicit confirmation for exactly the entry they saw (`reportedAt`). */
  confirmHealth: (kind: HealthKind, reportedAt: string) => Promise<HealthConfirmResult>;
  storePreview: (row: PreviewRow) => Promise<StoreResult>;
  commit: (requestId: string, engineVersion: string) => Promise<CommitResult>;
  /**
   * Package 2B: approval context of the draft. Only tests and the E2E double set it (synthetic `test_only` context with
   * synthetic foundations/approvals). The Edge Function never sets it: production evaluates with SERVER_PILOT_CONTEXT
   * and the documented (empty) approvals, so every Package 2 block stays locked until it is approved and activated.
   */
  package2Context?: () => Package2Context;
  /** Package 3: same rule as package2Context (tests/E2E double only; production → locked, documented approvals empty). */
  package3Context?: () => Package3Context;
  /** Package 4: same rule (tests/E2E double only; production → locked, documented approvals empty). */
  package4Context?: () => Package4Context;
  /** Load model stage 3: same rule (tests/E2E double only; production → no rule open, documented approvals empty). */
  stage3Context?: () => Stage3Context;
  /** Development plan, stage 4: same rule (tests/simulation only; production → closed, documented approvals empty). */
  developmentContext?: () => DevelopmentContext;
  /** Performance trend (order 83623): same rule (tests only; production → closed, documented approvals empty). */
  trendContext?: () => TrendContext;
  /** Extended run values by activity id. Read only while the trend is open; without it only the Garmin summaries are known. */
  readRunDetails?: (since: string) => Promise<ReadonlyMap<string, readonly StoredRunDetails[]>>;
  /**
   * The former plan update in place (kind "upgrade") keeps old and new weeks in one plan and is not meant for the change to a
   * scientific plan any more: it is locked. Only the tests of the unchanged engine code still open it.
   */
  upgradeInPlace?: boolean;
};
const serverStage4Context = (deps: Pick<ScientificServerDeps, "developmentContext">): DevelopmentContext =>
  deps.developmentContext ? deps.developmentContext() : { scientific: SERVER_PILOT_CONTEXT, approvals: STAGE4_DOCUMENTED_APPROVALS };
const serverTrendContext = (deps: Pick<ScientificServerDeps, "trendContext">): TrendContext => deps.trendContext ? deps.trendContext() : { scientific: SERVER_PILOT_CONTEXT, approvals: TREND_DOCUMENTED_APPROVALS };
/** Stage B, the weekly development of a plan. Production: always false (draft, no documented approval). */
export const serverDevelopmentOpen = (deps: Pick<ScientificServerDeps, "developmentContext">) => developmentOpen(serverStage4Context(deps));
/** Stage A: whether THIS account may create a development plan. Needs its own grant; only synthetic tests of stage B go without. */
export const serverPersonalPlanOpen = (deps: Pick<ScientificServerDeps, "developmentContext">, access: ScientificAccess): boolean => {
  const ctx = serverStage4Context(deps);
  return access.personalPlan === true && personalPlanOpen(ctx) || ctx.scientific.mode === "test_only" && developmentOpen(ctx);
};
/** What is open and what is missing, stage by stage (display only; every action is checked again). */
const stagesOf = (deps: ScientificServerDeps, access: ScientificAccess) => {
  const ctx = serverStage4Context(deps), missing = missingStageA(ctx);
  return {
    personal: { open: scientificAccessActive(access) && serverPersonalPlanOpen(deps, access), approved: personalPlanOpen(ctx), granted: access.personalPlan === true, missing },
    weekly: { open: developmentOpen(ctx), missing: S4_ALL_APPROVALS.filter((id) => !(ctx.approvals ?? STAGE4_DOCUMENTED_APPROVALS).has(id)) },
    // Stage C, detecting the sections of a Garmin run, is a function of its own with its own release; nothing here opens it.
    sections: { open: false },
  };
};
/** Stage-3 rules of the server: none open unless a (test) context is injected (stage3.ts). */
export const serverStage3Rules = (deps: Pick<ScientificServerDeps, "stage3Context">, healthyBreak?: boolean): Stage3Rules | undefined =>
  stage3Rules(deps.stage3Context ? deps.stage3Context() : { scientific: SERVER_PILOT_CONTEXT, approvals: STAGE3_DOCUMENTED_APPROVALS }, healthyBreak);
/** Package 2 context of the server: locked unless a (test) context is injected. */
export const serverPackage2Context = (deps: Pick<ScientificServerDeps, "package2Context" | "stage3Context">, healthyBreak?: boolean): Package2Context => {
  const stage3 = serverStage3Rules(deps, healthyBreak), more = { planContext: SERVER_PILOT_CONTEXT, ...(stage3 ? { stage3 } : {}), ...(healthyBreak === undefined ? {} : { healthyBreak }) };
  return deps.package2Context ? { ...deps.package2Context(), ...more } : { scientific: SERVER_PILOT_CONTEXT, approvals: PACKAGE2_DOCUMENTED_APPROVALS, ...more };
};

/** Package 3 context of the server: locked unless a (test) context is injected; always coordinated with Package 2. */
export const serverPackage3Context = (deps: Pick<ScientificServerDeps, "package2Context" | "package3Context" | "stage3Context">): Package3Context => ({
  ...(deps.package3Context ? deps.package3Context() : { scientific: SERVER_PILOT_CONTEXT, approvals: PACKAGE3_DOCUMENTED_APPROVALS }),
  package2: serverPackage2Context(deps),
  ...(serverStage3Rules(deps) ? { stage3: serverStage3Rules(deps)! } : {}),
});

/** Package 4 context of the server: locked unless a (test) context is injected; always coordinated with Package 2. */
export const serverPackage4Context = (deps: Pick<ScientificServerDeps, "package2Context" | "package4Context" | "stage3Context">): Package4Context => ({
  ...(deps.package4Context ? deps.package4Context() : { scientific: SERVER_PILOT_CONTEXT, approvals: PACKAGE4_DOCUMENTED_APPROVALS }),
  package2: serverPackage2Context(deps),
});

export type ServerResponse = { status: number; body: Record<string, unknown> };
const reply = (status: number, body: Record<string, unknown>): ServerResponse => ({ status, body });
const fail = (status: number, error: string, extra: Record<string, unknown> = {}) => reply(status, { error, ...extra });

export class ScientificReadError extends Error {
  readonly code: "access_read_failed" | "plan_read_failed" | "activity_read_failed" | "link_read_failed" | "preview_store_failed" | "health_read_failed" | "run_details_read_failed" | "health_write_failed" | "medical_stop" | "not_enabled";
  constructor(code: ScientificReadError["code"]) { super(code); this.code = code; }
}

/** Activity window: assessBasis uses 60 Europe/Zurich days; two extra days absorb time-zone offsets. */
export const scientificBasisSince = (today: string) => pekiAddDays(today, -62) + "T00:00:00.000Z";
const REPORT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const REQUEST_ID = /^[A-Za-z0-9_-]{8,80}$/;
const ADJUSTMENT_ID = /^peki-revision:[A-Za-z0-9_-]{8,80}$/;

// ---------------------------------------------------------------------------------------------------------------
// Input whitelists. Unknown keys, wrong types, non-finite numbers and out-of-range values are rejected, never fixed.
// ---------------------------------------------------------------------------------------------------------------
const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const int = (v: unknown, min: number, max: number) => num(v, min, max) && Number.isInteger(v);
const str = (v: unknown, max: number) => typeof v === "string" && v.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v);
const days = (v: unknown) => Array.isArray(v) && v.length <= 7 && v.every((d) => int(d, 0, 6)) && new Set(v).size === v.length;
const DISTANCES = [5, 10, 21.0975, 42.195];
const EXPERIENCE = ["beginner", "experienced", "pro", "new", "returning"];
const RECOVERY = ["fresh", "normal", "tired", "very_tired"];

const PROFILE_RULES: Record<string, (v: unknown, today: string) => boolean> = {
  eventName: (v) => str(v, 120),
  eventDate: (v, today) => isCalendarDate(v) && v > today && v <= pekiAddDays(today, 7 * 80),
  distanceKm: (v) => DISTANCES.includes(v as number),
  goalTimeMinutes: (v) => num(v, 10, 1440),
  currentWeeklyKm: (v) => num(v, 0, 300),
  recentLongestKm: (v) => num(v, 0, 100),
  experience: (v) => EXPERIENCE.includes(v as string),
  trainingDays: days,
  recentConsistencyWeeks: (v) => int(v, 0, 52),
  performanceDistanceKm: (v) => DISTANCES.includes(v as number),
  performanceTimeMinutes: (v) => num(v, 10, 1440),
  performanceDate: (v, today) => isCalendarDate(v) && v <= today,
  performanceResults: (v, today) => Array.isArray(v) && v.length <= 8 && v.every((r) => isRecord(r) &&
    Object.keys(r).every((k) => ["distanceKm", "timeMinutes", "date", "kind", "source"].includes(k)) &&
    DISTANCES.includes(r.distanceKm as number) && num(r.timeMinutes, 10, 1440) && isCalendarDate(r.date) && (r.date as string) <= today &&
    (r.kind === "race_best" || r.kind === "training_test") && r.source === "self_reported"),
  easyPaceSecondsPerKm: (v) => int(v, 120, 1200),
  trainingYears: (v) => num(v, 0, 60),
  raceExperience: (v) => ["none", "short", "hm", "marathon"].includes(v as string),
  easyPaceDate: (v, today) => isCalendarDate(v) && v <= today,
  longRunDay: (v) => int(v, 0, 6),
  recoveryBaseline: (v) => RECOVERY.includes(v as string),
  limitationNote: (v) => str(v, 500),
  automaticAdaptationEnabled: (v) => typeof v === "boolean",
};

/**
 * Running Only (E-K1, cp-ro-1): profile fields of the former multisport input. Older clients may still send them; they
 * never cause an error and never reach planning: a sent list is stored empty (RO-S1), the label is dropped, a missing
 * list stays missing. Stored profiles of existing plans are not touched (the profile is immutable in revisions) and
 * stay readable.
 */
export const RETIRED_PROFILE_KEYS: readonly string[] = ["footballDays", "footballMatchDays", "otherSportDays", "otherSportLabel"];

/** Whitelisted profile for a new plan. `observedTraining` is never trusted: the server derives it from its own data. */
export function sanitizeProfile(value: unknown, today: string): PekiProfile | null {
  if (!isRecord(value)) return null;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined || item === null) continue;
    if (key === "observedTraining") continue;
    if (RETIRED_PROFILE_KEYS.includes(key)) {
      // RO-S1: a historical list sent by an older client is stored empty (never a planning input); the label is dropped.
      if (key !== "otherSportLabel") out[key] = [];
      continue;
    }
    const rule = PROFILE_RULES[key];
    if (!rule || !rule(item, today)) return null;
    out[key] = item;
  }
  for (const required of ["eventName", "eventDate", "distanceKm", "currentWeeklyKm", "recentLongestKm", "experience", "trainingDays"]) {
    if (!(required in out)) return null;
  }
  if (!(out.trainingDays as number[]).length) return null;
  return out as PekiProfile;
}

/** Whitelisted readiness check-in. `reportedAt` is always set by the server clock. */
export function sanitizeReadiness(value: unknown, now: string, today: string): PekiReadiness | null | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) return null;
  const out: PekiReadiness = { reportedAt: now };
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined || item === null) continue;
    if (key === "recovery" && RECOVERY.includes(item as string)) out.recovery = item as PekiReadiness["recovery"];
    else if ((key === "warningSigns" || key === "medicalStop") && typeof item === "boolean") out[key] = item;
    else if (key === "complaints" && ["none", "mild", "affects_running"].includes(item as string)) out.complaints = item as PekiReadiness["complaints"];
    else if (key === "illness" && ["none", "mild", "systemic"].includes(item as string)) out.illness = item as PekiReadiness["illness"];
    else if (key === "confirmedBreakSince" && isCalendarDate(item) && item <= today && item >= pekiAddDays(today, -120)) out.confirmedBreakSince = item;
    else return null;
  }
  return out.recovery || out.warningSigns || out.medicalStop || (out.complaints && out.complaints !== "none") || (out.illness && out.illness !== "none") || out.confirmedBreakSince ? out : undefined;
}

/** One new performance: same rule as `performanceResults`, plus a running pace between 2:30 and 15:00 min/km. */
export function sanitizePerformance(value: unknown, today: string): Package4Performance | null | undefined {
  if (value === undefined || value === null) return undefined;
  if (!PROFILE_RULES.performanceResults([value], today)) return null;
  const p = value as Package4Performance;
  const pace = p.timeMinutes * 60 / p.distanceKm;
  return pace >= 150 && pace <= 900 ? { distanceKm: p.distanceKm, timeMinutes: p.timeMinutes, date: p.date, kind: p.kind, source: "self_reported" } : null;
}

const summary = (p: Extract<RevisionPreview, { ok: true }>) => ({
  fromVersion: p.fromVersion, toVersion: p.toVersion, kept: p.kept, replaced: p.replaced, added: p.added, weeks: p.weeks,
  reasons: p.reasons, undoBecomesUnavailable: p.undoBecomesUnavailable,
});

/** Strict validation of a next state the server itself built (defence in depth before it is stored). */
export function serverValidateNext(kind: PreviewKind | Package2PreviewKind | Package3PreviewKind | Package4PreviewKind, previous: SavedPekiState | null, next: SavedPekiState, today: string, linkedIds: string[], ctx?: B2Context): string | null {
  if (kind === "create") {
    const structural = validateScientificDocument(next, today);
    if (structural) return structural;
    if (next.plan.adjustments.length) return "adjustments_changed";
    if (workoutsOf(next.plan).some((w) => w.status !== "planned" || w.feedback !== undefined || w.linkedActivityId !== undefined)) return "new_workout_not_open";
    const expectedHistory = previous ? [...(previous.history ?? []), previous.plan] : [];
    if (JSON.stringify(next.history ?? []) !== JSON.stringify(expectedHistory)) return "history_changed";
    return validatePlanInvariants(next.plan, today);
  }
  if (!previous) return "no_plan";
  // B-2: revisions and undos are checked with the server-side context (K2 authoritative safety replacements); without it
  // K2 is unavailable (fail-closed, V-5).
  return validateScientificRevision(previous, next, today, linkedIds, kind === "upgrade" ? undefined : ctx);
}

/**
 * Single entry point for the Edge Function and the E2E double. `body` is the parsed JSON request body.
 */
export async function handleScientificAction(body: unknown, deps: ScientificServerDeps): Promise<ServerResponse> {
  if (!isRecord(body)) return fail(400, "invalid_request");
  const allowed: Record<string, string[]> = {
    status: ["action"],
    preview: ["action", "kind", "requestId", "clientEngine", "profile", "readiness", "adjustmentId", "performance", "breakReason", "simulation", "personal"],
    confirm: ["action", "requestId", "clientEngine"],
    // Package 2B: read-only overview (basis, evidenced load, checkpoint, possible steps, block reasons, history).
    package2: ["action", "clientEngine", "readiness"],
    // E10–E12: saves a check-in at once (a warning sign must not get lost when the page is closed) / the user's explicit
    // confirmation for one open health entry. The confirmation computes no plan and works without pilot access, so a
    // stop never outlives the pilot without a way to document the assessment.
    checkin: ["action", "clientEngine", "readiness", "reportId"],
    health_confirm: ["action", "clientEngine", "kind", "reportedAt", "confirmed"],
  };
  const action = typeof body.action === "string" ? body.action : "";
  if (!allowed[action] || Object.keys(body).some((key) => !allowed[action].includes(key))) return fail(400, "invalid_request");
  try {
    const access = await deps.readAccess();
    const active = scientificAccessActive(access);
    const versions = { engineVersion: SCIENTIFIC_ENGINE_VERSION, configVersion: SCIENTIFIC_CONFIG_VERSION, protocol: SCIENTIFIC_SERVER_PROTOCOL };
    if (action === "status") return reply(200, { ...versions, scope: SCIENTIFIC_SCOPE_MARKER, rules: SCIENTIFIC_RULES_MARKER, access: { mode: access.mode, granted: access.granted, optedIn: access.optedIn }, active, ...(access.previewOnly === true ? { previewOnly: true } : {}),
      // Accounts without any access learn nothing new.
      ...(active || access.previewOnly === true ? { stages: stagesOf(deps, access), upgradeInPlace: deps.upgradeInPlace === true } : {}) });
    // Version contract between browser, Edge Function and database (the commit checks the engine version again).
    if (body.clientEngine !== SCIENTIFIC_ENGINE_VERSION) return fail(409, "engine_version_mismatch", versions);
    if (action === "health_confirm") {
      if (!isHealthKind(body.kind) || body.confirmed !== true || typeof body.reportedAt !== "string" || body.reportedAt.length > 40 || !Number.isFinite(Date.parse(body.reportedAt))) return fail(400, "invalid_request");
      const result = await deps.confirmHealth(body.kind, body.reportedAt);
      return result.ok ? reply(200, { status: "confirmed", health: result.health }) : fail(result.code === "not_found" ? 404 : result.code === "stale_health" ? 409 : 500, result.code === "not_found" ? "health_not_found" : result.code);
    }
    if (action === "checkin") {
      // Also after leaving the pilot while a scientific plan is still followed or the grant remains (a pending stop is not lost).
      if (!active && !access.granted && !decodePekiState(await deps.readState())?.plan.scientific) return fail(403, "not_enabled", { access: { mode: access.mode, granted: access.granted, optedIn: access.optedIn } });
      const now = deps.now(), today = pekiLocalDay(now);
      const readiness = today ? sanitizeReadiness(body.readiness, now, today) : null;
      if (!readiness || body.reportId !== undefined && (typeof body.reportId !== "string" || !REPORT_ID.test(body.reportId))) return fail(400, "invalid_readiness");
      const kinds = reportedKinds(readiness);
      return reply(200, { status: "checkin", health: kinds.length ? await deps.recordHealth(kinds, body.reportId as string | undefined) : await deps.readHealth() });
    }
    // Checked with every request, before any ticket is read: earlier previews of the account are worthless too.
    if (access.previewOnly === true) return action === "preview" ? await readOnlyPreview(body, deps) : fail(403, "preview_only");
    if (action === "package2") {
      if (!active) return fail(403, "not_enabled", { access: { mode: access.mode, granted: access.granted, optedIn: access.optedIn } });
      return await overview(body, deps);
    }
    if (typeof body.requestId !== "string" || !REQUEST_ID.test(body.requestId)) return fail(400, "invalid_request_id");
    if (!active) return fail(403, "not_enabled", { access: { mode: access.mode, granted: access.granted, optedIn: access.optedIn } });
    if (action === "confirm") {
      const result = await deps.commit(body.requestId, SCIENTIFIC_ENGINE_VERSION);
      if (result.ok) return reply(200, { state: result.state, replayed: result.replayed, engineVersion: SCIENTIFIC_ENGINE_VERSION });
      const status = result.code === "not_found" ? 404 : result.code === "expired" ? 410 : result.code === "not_enabled" ? 403 : result.code === "failed" ? 500 : result.code === "rejected" ? 422 : 409;
      return fail(status, result.code);
    }
    return await preview(body, deps, access);
  } catch (error) {
    if (error instanceof ScientificReadError) return fail(error.code === "medical_stop" ? 409 : error.code === "not_enabled" ? 403 : 503, error.code);
    return fail(500, "scientific_failed");
  }
}

/**
 * The health gate of every preview and overview. A reported stop, illness or pain is saved BEFORE anything is computed
 * (also when the plan cannot be read afterwards); pain that affected the last run (workout feedback) becomes an entry too.
 */
async function loadHealth(readiness: PekiReadiness | undefined, deps: ScientificServerDeps, record: boolean): Promise<HealthStatus> {
  const kinds = record ? reportedKinds(readiness) : [];
  return kinds.length ? deps.recordHealth(kinds) : deps.readHealth();
}
const isStop = (s: SafetyResult["state"]) => s === "stopEmergency" || s === "stopMedical";

async function overview(body: Record<string, unknown>, deps: ScientificServerDeps): Promise<ServerResponse> {
  const now = deps.now();
  const today = pekiLocalDay(now);
  if (!today) return fail(500, "clock_invalid");
  const answers = sanitizeReadiness(body.readiness, now, today);
  if (answers === null) return fail(400, "invalid_readiness");
  const health = await loadHealth(answers, deps, false);
  const raw = await deps.readState();
  const state = raw === null ? null : decodePekiState(raw);
  if (raw !== null && !state) return fail(409, "state_unreadable");
  // Legacy plans and missing plans: nothing new is shown.
  if (!state || !state.plan.scientific) return reply(200, { status: "not_applicable" });
  const basis = await deps.readBasis(scientificBasisSince(today));
  const readiness = guardedReadiness(answers, healthGuard(health, state), now);
  const input = { state, activities: basis.activities, now, ...(readiness ? { readiness } : {}) };
  const view = package2Overview(input, serverPackage2Context(deps));
  if (!view) return reply(200, { status: "not_applicable" });
  // Beginner steps and the plan mode do not read the check-in themselves: nothing is offered that the preview refuses.
  const safety = evaluateSafety(withReadiness(state.plan.profile, readiness), basis.activities, today, now);
  if (view.beginner?.possible && (isStop(safety.state) || safety.state === "hold" || safety.cause === "return")) view.beginner = { ...view.beginner, possible: false, reasons: ["SAFETY_FIRST"] };
  // Package 3: Coach Peki's progression recommendation (locked → only the lock reasons, nothing else).
  const p4ctx = serverPackage4Context(deps);
  const progression = progressionOverview(input, { ...serverPackage3Context(deps), paceGrowthPending: paceGrowthPending(paceReview(input, p4ctx)) });
  // Package 4: Coach Peki's pace recommendation (locked → only the lock reasons, nothing else).
  const pacing = paceOverview(input, p4ctx);
  return reply(200, { status: "overview", today, engineVersion: SCIENTIFIC_ENGINE_VERSION, ...view, mode: currentMode(state.plan), ...(progression ? { progression } : {}), ...(pacing ? { pacing } : {}) });
}

/** Package 2B: the server builds the preview from its own data; client values are never read. */
function package2Preview(kind: Package2PreviewKind, state: SavedPekiState, activities: Activity[], now: string, requestId: string, readiness: PekiReadiness | undefined, ctx: Package2Context, p3Unlocked = false): P2Preview | { ok: false; reason: string; detail: string[] } {
  if (!state.plan.scientific) return { ok: false, reason: "not_scientific", detail: [] };
  if (kind === "basis_review") {
    const review = reviewBasis({ state, activities, now, ...(readiness ? { readiness } : {}) }, ctx);
    if (!review) return { ok: false, reason: "not_scientific", detail: [] };
    if (review.status === "locked") return { ok: false, reason: "locked", detail: review.missing };
    if (!review.changed) return { ok: false, reason: "no_change", detail: [review.decision, ...review.reasons] };
    return previewBasisChange({ state, activities, now, requestId, review }, ctx);
  }
  if (kind === "beginner_step") {
    // One dose engine: once Package 3 is unlocked (or a Package 3 dose exists) the beginner path runs through it.
    if (p3Unlocked) return { ok: false, reason: "not_allowed", detail: ["PACKAGE3_ACTIVE"] };
    return previewBeginnerStep({ state, activities, now, requestId }, ctx);
  }
  return previewBuildUpChange({ state, activities, now, requestId, to: currentMode(state.plan) === "race_plan" ? "build_up" : "race_plan" }, ctx);
}

/** Cause of a refused creation, for the text only. */
const blockedCause = (r: PekiReadiness | undefined) => r?.guard?.stop === "warning_signs" && !r.warningSigns ? { cause: "warning_signs" }
  : r?.illness === "systemic" || r?.guard?.hold === "illness" ? { cause: "illness" } : {};
/** Packages 2–4 under a stop: nothing at all. Basis-independent Package 2 steps also not under a hold or in the return phase. */
function packageBlocked(p2Kind: Package2PreviewKind | null, state: SavedPekiState, activities: Activity[], today: string, now: string, readiness: PekiReadiness | undefined): boolean {
  const s = evaluateSafety(withReadiness(state.plan.profile, readiness), activities, today, now);
  return isStop(s.state) || ((p2Kind === "beginner_step" || p2Kind === "plan_mode") && s.state === "hold") || (p2Kind === "beginner_step" && s.cause === "return");
}

/**
 * Preview-only access: a new plan from the caller's own runs, calculated and validated like every new plan, returned for
 * display and forgotten. It reads only: no preview row, no health entry, no request id, nothing that could be confirmed.
 * A check-in is not accepted here (it would have to be recorded); saved stops and reported pain still block.
 */
async function readOnlyPreview(body: Record<string, unknown>, deps: ScientificServerDeps): Promise<ServerResponse> {
  if (body.kind !== "create" || Object.keys(body).some((key) => !["action", "kind", "requestId", "clientEngine", "profile", "simulation"].includes(key))) return fail(403, "preview_only");
  if (body.simulation !== undefined && !isSimulationScenario(body.simulation)) return fail(400, "invalid_simulation");
  const now = deps.now();
  const today = pekiLocalDay(now);
  if (!today) return fail(500, "clock_invalid");
  const health = await deps.readHealth();
  const raw = await deps.readState();
  const state = raw === null ? null : decodePekiState(raw);
  if (raw !== null && !state) return fail(409, "state_unreadable");
  const profile = sanitizeProfile(body.profile, today);
  if (!profile) return fail(400, "invalid_profile");
  const { activities } = await deps.readBasis(scientificBasisSince(today));
  const readiness = guardedReadiness(undefined, healthGuard(health, state), now);
  const observedTraining = deriveObservedTraining(activities, today);
  const result = generateScientificPlan({
    profile: { ...profile, ...(observedTraining ? { observedTraining } : {}), ...(readiness ? { readiness } : {}) },
    activities, now, context: SERVER_PILOT_CONTEXT, planId: deps.newPlanId(),
  });
  if (result.status === "blocked") return reply(200, { status: "blocked", readOnly: true, reasons: result.reasons, safety: result.safety, ...blockedCause(readiness) });
  if (result.status === "needsInput") return reply(200, { status: "needsInput", readOnly: true, reasons: result.reasons, missing: result.missing });
  if (result.status !== "planCandidate") return fail(403, "not_enabled");
  const plan = { ...result.plan, profile: withoutGuard(result.plan.profile) };
  const violation = serverValidateNext("create", null, { schemaVersion: 1, plan, history: [] }, today, []);
  if (violation) return fail(422, "plan_rejected", { violation });
  if (body.simulation !== undefined) {
    // Only values go in: the simulation has no access to `deps`, so it can neither store nor confirm anything real.
    const simulated = await simulateTraining({ profile, activities: (await deps.readBasis(developmentHistorySince(today))).activities, health, now, scenario: body.simulation as SimulationScenario }, handleScientificAction);
    if (!simulated.ok) { const { ok: _no, error, ...limit } = simulated; return fail(422, error, limit); }
    const { ok: _ok, plan: course, ...simulation } = simulated;
    return reply(200, { status: "preview", readOnly: true, simulated: true, engineVersion: SCIENTIFIC_ENGINE_VERSION, today, plan: course, simulation });
  }
  return reply(200, { status: "preview", readOnly: true, engineVersion: SCIENTIFIC_ENGINE_VERSION, today, plan, reasons: result.reasons });
}

async function preview(body: Record<string, unknown>, deps: ScientificServerDeps, access: ScientificAccess): Promise<ServerResponse> {
  // The hypothetical course exists only for preview-only access (readOnlyPreview), never next to a plan that can be confirmed.
  if (body.simulation !== undefined) return fail(400, "invalid_request");
  const requested = body.kind as PreviewKind | Package2PreviewKind | Package3PreviewKind | Package4PreviewKind;
  const devKind = body.kind === "development";
  const p2Kind = PACKAGE2_PREVIEW_KINDS.includes(requested as Package2PreviewKind) ? requested as Package2PreviewKind : null;
  const p3Kind = PACKAGE3_PREVIEW_KINDS.includes(requested as Package3PreviewKind) ? requested as Package3PreviewKind : null;
  const p4Kind = PACKAGE4_PREVIEW_KINDS.includes(requested as Package4PreviewKind) ? requested as Package4PreviewKind : null;
  if (!p2Kind && !p3Kind && !p4Kind && !devKind && !["create", "upgrade", "revision", "undo"].includes(requested)) return fail(400, "invalid_kind");
  const kind: PreviewKind = p2Kind || p3Kind || p4Kind || devKind ? "revision" : requested as PreviewKind;
  if (kind !== "create" && body.profile !== undefined) return fail(400, "invalid_request");
  // `personal`: the caller expects the development plan of stage A and must never get another plan instead.
  if (body.personal !== undefined && (body.personal !== true || kind !== "create")) return fail(400, "invalid_request");
  if (kind === "upgrade" && deps.upgradeInPlace !== true) return reply(200, { status: "not_allowed", kind: "upgrade", reasons: ["PLAN_SWITCH_ONLY"] });
  if (kind !== "undo" && body.adjustmentId !== undefined) return fail(400, "invalid_request");
  if (p4Kind !== "pace_update" && !devKind && body.performance !== undefined) return fail(400, "invalid_request");
  // The reason of a training break belongs to the plan check and the basis review only.
  if (body.breakReason !== undefined && (!isBreakReason(body.breakReason) || (requested !== "revision" && requested !== "basis_review" && !devKind))) return fail(400, "invalid_request");
  const requestId = body.requestId as string;
  const now = deps.now();
  const today = pekiLocalDay(now);
  if (!today) return fail(500, "clock_invalid");
  const answers = sanitizeReadiness(body.readiness, now, today);
  if (answers === null) return fail(400, "invalid_readiness");
  const performance = sanitizePerformance(body.performance, today);
  if (performance === null) return fail(400, "invalid_performance");

  let health = await loadHealth(answers, deps, true);
  const raw = await deps.readState();
  const state = raw === null ? null : decodePekiState(raw);
  if (raw !== null && !state) return fail(409, "state_unreadable");
  if (painReportedAfterRun(state, health)) health = await deps.recordHealth(["pain"]);
  const readiness = guardedReadiness(answers, healthGuard(health, state), now);
  const since = scientificBasisSince(today);
  const basis = await deps.readBasis(since);
  const linkedIds = await deps.readLinkedWorkoutIds();
  const context = SERVER_PILOT_CONTEXT;
  // Data minimisation: a confirmed change notes only whether the break was a healthy one; the reason itself is not stored.
  const healthyBreak = state ? breakNote(state.plan, basis.activities, today, body.breakReason as BreakReason | undefined, readiness) : undefined;
  const stage3 = serverStage3Rules(deps, healthyBreak);
  const devOpen = serverDevelopmentOpen(deps), devCreate = serverPersonalPlanOpen(deps, access), devPlan = Boolean(state?.plan.scientific?.development);
  if (devKind && !devOpen) return reply(200, { status: "locked", kind: "development", reasons: ["STAGE4_LOCKED"] });
  // Stage A stays closed: no other kind of plan takes the place of the expected one, or of the development plan followed now.
  if (kind === "create" && !devCreate && (body.personal === true || devPlan)) return reply(200, { status: "locked", kind: "create", reasons: ["STAGE_A_LOCKED"], missing: missingStageA(serverStage4Context(deps)), granted: access.personalPlan === true });
  // The long history is read only for a development plan; without the approval nothing more than before is read.
  const devUse = devOpen || devCreate, history = devUse && (kind === "create" || devPlan) ? (await deps.readBasis(developmentHistorySince(today))).activities : [];
  // Locked on its own (four approvals): heart rate and RPE over several runs as an input of the weekly review.
  const trendSince = developmentHistorySince(today), trend = devUse && devPlan && state && trendOpen(serverTrendContext(deps))
    ? performanceReview(runFacts({ plans: [state.plan, ...(state.history ?? [])], activities: history, details: await deps.readRunDetails?.(trendSince), from: trendSince.slice(0, 10), today }), today) : undefined;
  const trendInput = trend ? { performanceReview: trend } : {};
  const closedOn = healthClosedOn(health), healthInput = closedOn ? { healthClosedOn: closedOn } : {};
  let next: SavedPekiState;
  let details: Record<string, unknown> = {};

  if (kind === "create") {
    const profile = sanitizeProfile(body.profile, today);
    if (!profile) return fail(400, "invalid_profile");
    // Nothing is planned for somebody whose runs are not known: own statements never replace them, whatever is approved.
    // The way back after a real break is a rule of its own: MED-S4-2 decides about that and about nothing else.
    // Outside `test_only` every development plan needs the personal grant (serverPersonalPlanOpen), so nothing passes by here;
    // only the synthetic simulations of the stage 4 rules, without grant and without `personal`, still calculate from statements.
    const gap = devCreate ? recentBreak(history, today) : null, stageA = access.personalPlan === true || body.personal === true;
    if (gap && (gap.kind === "no_runs" && stageA || !returnApproved(serverStage4Context(deps)))) return reply(200, { status: "not_allowed", kind: "create", reasons: [gap.kind === "break" ? "RETURN_NOT_APPROVED" : "NO_RUNS_RECORDED"], ...(gap.kind === "break" ? { break: { days: gap.days, lastRun: gap.lastRun, ...(gap.back ? { back: gap.back } : {}) } } : {}), data: dataCheck(profile, history, today) });
    // A way back decided by the running plan (after complaints, or after weeks with hardly any running) is the same medical decision.
    const course = devCreate && state ? previousCourse(state, { activities: basis.activities, history, now, ...trendInput, ...healthInput, ...(readiness ? { readiness } : {}) }, profile) : {};
    const { wayBack, ...previous } = course as ReturnType<typeof previousCourse>;
    if (wayBack && !returnApproved(serverStage4Context(deps))) return reply(200, { status: "not_allowed", kind: "create", reasons: ["RETURN_NOT_APPROVED"], data: dataCheck(profile, history, today) });
    const observedTraining = deriveObservedTraining(basis.activities, today);
    const result = generateScientificPlan({
      profile: { ...profile, ...(observedTraining ? { observedTraining } : {}), ...(readiness ? { readiness } : {}) },
      activities: basis.activities, now, context, planId: deps.newPlanId(),
      // Sessions are named after day and template: calculating again needs names of its own, or a run linked to the replaced plan
      // would block the session of the same name.
      ...(devCreate && state?.plan.scientific ? { idPrefix: "scp" + (state.history ?? []).length } : {}), ...(devCreate ? { development: { history, ...(state ? { feedback: stateFeedback(state), ...previous } : {}) } } : {}),
    });
    if (result.status === "blocked") return reply(200, { status: "blocked", reasons: result.reasons, safety: result.safety, ...blockedCause(readiness) });
    if (result.status === "needsInput") return reply(200, { status: "needsInput", reasons: result.reasons, missing: result.missing });
    if (result.status !== "planCandidate") return fail(403, "not_enabled");
    next = { schemaVersion: 1, plan: { ...result.plan, profile: withoutGuard(result.plan.profile) }, history: state ? [...(state.history ?? []), state.plan] : [] };
    const dev = next.plan.scientific?.development;
    details = { reasons: result.reasons, ...(dev ? { data: dataCheck(profile, history, today, dev.pacing.source !== "effort"), weekly: devOpen } : {}) };
  } else if (!state) {
    return fail(409, "no_plan");
  } else if (devPlan && (p2Kind || p3Kind || p4Kind)) {
    // One plan logic at a time: the development review covers basis, dose and paces.
    return reply(200, { status: "not_allowed", kind: p4Kind ?? p3Kind ?? p2Kind, reasons: ["DEVELOPMENT_PLAN"] });
  } else if (devKind) {
    if (packageBlocked(null, state, basis.activities, today, now, readiness)) return reply(200, { status: "blocked", kind: "development", reasons: ["SAFETY_FIRST"] });
    // Weeks with hardly any running have no 14-day gap to note, but the reason named in this request counts as well.
    const healthy = body.breakReason === undefined ? healthyBreak : healthyBreak === true || breakReasonHealthy(body.breakReason as BreakReason, readiness ?? undefined);
    const result = previewDevelopment({ state, activities: basis.activities, history, now, requestId, context, ...healthInput, ...(readiness ? { readiness } : {}), ...(healthy === undefined ? {} : { healthyBreak: healthy }), ...(performance ? { performance } : {}), ...trendInput });
    if (!result.ok) return reply(200, { status: result.reason, kind: "development", reasons: result.detail, ...(trend ? { performance: trend } : {}) });
    next = result.next;
    details = { development: { decision: result.decision, effectiveFrom: result.effectiveFrom, changedUnits: result.changedUnits, weeks: result.weeks, ...(trend ? { performance: trend } : {}) } };
  } else if ((p2Kind || p3Kind || p4Kind) && packageBlocked(p2Kind, state, basis.activities, today, now, readiness)) {
    return reply(200, { status: "blocked", kind: p4Kind ?? p3Kind ?? p2Kind, reasons: ["SAFETY_FIRST"] });
  } else if (kind === "upgrade") {
    // Phase 9.5d.6a: a legacy plan saved before planId existed gets its first, server-generated planId here (never
    // replacing an existing one); the id is part of the stored preview, so confirmation and replays commit the same id.
    const result = previewScientificUpgrade({ state, activities: basis.activities, now, context, requestId, ...(readiness ? { readiness } : {}),
      ...(state.plan.planId === undefined ? { assignPlanId: deps.newPlanId() } : {}) });
    if (!result.ok) return reply(200, { status: result.reason, reasons: result.reasons });
    next = result.next;
    details = summary(result);
  } else if (p4Kind) {
    const input = { state, activities: basis.activities, now, requestId, ...(readiness ? { readiness } : {}), ...(performance ? { performance } : {}) };
    const result = p4Kind === "pace_reject" ? previewPaceReject(input, serverPackage4Context(deps)) : previewPaceUpdate(input, serverPackage4Context(deps));
    if (!result.ok) return reply(200, { status: result.reason, kind: p4Kind, reasons: result.detail });
    next = result.next;
    details = { package4: { kind: p4Kind, decision: result.decision, effectiveFrom: result.effectiveFrom, before: result.before, after: result.after, reasons: result.reasons, changedUnits: result.changedUnits, weeks: result.weeks } };
  } else if (p3Kind) {
    const input = { state, activities: basis.activities, now, requestId, ...(readiness ? { readiness } : {}) };
    const p3ctx = { ...serverPackage3Context(deps), paceGrowthPending: paceGrowthPending(paceReview(input, serverPackage4Context(deps))) };
    if (p3Kind === "progression_reject") {
      const result = previewProgressionReject(input, p3ctx);
      if (!result.ok) return reply(200, { status: result.reason, kind: p3Kind, reasons: result.detail });
      next = result.next;
      details = { package3: { kind: p3Kind, recommendation: result.recommendation, effectiveFrom: result.effectiveFrom } };
    } else {
      const result = previewProgression(input, p3ctx);
      if (!result.ok) return reply(200, { status: result.reason, kind: p3Kind, reasons: result.detail });
      next = result.next;
      details = { package3: { kind: p3Kind, effectiveFrom: result.effectiveFrom, before: result.before, after: result.after, changedWeeks: result.changedWeeks, weeks: result.weeks, details: result.details } };
    }
  } else if (p2Kind) {
    const p3Unlocked = Boolean(state.plan.scientific?.package3) || progressionUnlocked(serverPackage3Context(deps));
    const result = package2Preview(p2Kind, state, basis.activities, now, requestId, readiness ?? undefined, serverPackage2Context(deps, healthyBreak), p3Unlocked);
    if (!result.ok) return reply(200, { status: result.reason, kind: p2Kind, reasons: result.detail });
    next = result.next;
    details = { package2: { kind: p2Kind, effectiveFrom: result.effectiveFrom, before: result.before, after: result.after, changedWeeks: result.changedWeeks, weeks: result.weeks, details: result.details } };
  } else if (kind === "revision") {
    const result = adaptScientificPlan({ state, activities: basis.activities, now, context, requestId, ...(readiness ? { readiness } : {}),
      ...(stage3 ? { stage3 } : {}), ...(healthyBreak === undefined ? {} : { healthyBreak }),
      progressionOwned: devPlan || Boolean(state.plan.scientific?.package3) || progressionUnlocked(serverPackage3Context(deps)) });
    // Without stage B nothing adjusts the coming weeks: the plan check says whether they may still be used (personalPlan.ts).
    const reassessment = devPlan ? planReassessment({ state, activities: history.length ? history : basis.activities, now, ...healthInput, ...(readiness ? { readiness } : {}) }) : undefined;
    const base = { safety: result.safety, todayBlocked: result.todayBlocked, proposals: result.proposals, ...(reassessment ? { reassessment } : {}) };
    if (!result.preview) return reply(200, { status: result.status, ...base });
    next = result.preview.next;
    details = { ...summary(result.preview), ...base, adaptStatus: result.status };
  } else {
    if (typeof body.adjustmentId !== "string" || !ADJUSTMENT_ID.test(body.adjustmentId)) return fail(400, "invalid_adjustment");
    const result = previewRevisionUndo({ state, adjustmentId: body.adjustmentId, activities: basis.activities, now, context, requestId, ...(readiness ? { readiness } : {}), ...(stage3 ? { stage3 } : {}) });
    if (!result.ok) return reply(200, { status: result.reason });
    next = result.next;
    details = { undo: body.adjustmentId };
  }

  const ctx = state && (kind === "revision" || kind === "undo") ? { ...b2Context(state, basis.activities, now, readiness, stage3), ...(devUse && devPlan ? { development: realLimits(state.plan, history, today) } : {}) } : undefined;
  const violation = serverValidateNext(p4Kind ?? p3Kind ?? p2Kind ?? kind, state, next, today, linkedIds, ctx);
  if (violation) return fail(422, "plan_rejected", { violation });
  // The preview is a result of the current engine: a plan saved by an older 2.x version takes the current version with the
  // confirmed change (the database requires the version of the document and of the preview to be equal).
  if (next.plan.scientific && next.plan.engineVersion !== SCIENTIFIC_ENGINE_VERSION)
    next = { ...next, plan: { ...next.plan, engineVersion: SCIENTIFIC_ENGINE_VERSION, scientific: { ...next.plan.scientific, engineVersion: SCIENTIFIC_ENGINE_VERSION } } };
  const expiresAt = new Date(Date.parse(now) + H.previewTtlMinutes.value * 60_000).toISOString();
  const stored = await deps.storePreview({
    requestId, kind, expectedState: raw, nextState: next, basisSince: since, basisFingerprint: basis.fingerprint,
    engineVersion: SCIENTIFIC_ENGINE_VERSION, previewDay: today, expiresAt,
  });
  if (stored === "duplicate") return fail(409, "request_id_used");
  // A report that arrived while this preview was computed: the preview is not offered (the commit re-checks as well).
  if (JSON.stringify(await deps.readHealth()) !== JSON.stringify(health)) return fail(409, "stale_health");
  return reply(200, {
    status: "preview", kind: devKind ? "development" : p4Kind ?? p3Kind ?? p2Kind ?? kind, requestId, expiresAt, engineVersion: SCIENTIFIC_ENGINE_VERSION, today, ...details,
    // For display only. The browser never sends it back; confirmation commits the stored server copy.
    plan: next.plan,
  });
}

/** Revision adjustments the user may undo (newest first), for the UI. */
export const undoableRevisions = (plan: PekiPlan | null | undefined) =>
  (plan?.adjustments ?? []).filter((a) => a.id.startsWith(REVISION_PREFIX) && !a.id.startsWith(PACKAGE2_ENTRY) && !a.id.startsWith(PACKAGE3_ENTRY) && !a.id.startsWith(PACKAGE4_ENTRY) && !a.id.startsWith(DEVELOPMENT_ENTRY) && !/"undo"/.test(a.change)).map((a) => a.id).reverse();

export type { ReasonCode, PlannedWorkout };
