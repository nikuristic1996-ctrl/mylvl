// Phase 9.5d.5: in-memory mirror of supabase/proposals/peki_scientific_server_9_5d5.sql for Node tests and the E2E
// Supabase double. It reproduces the database contract the server core relies on: access state (global mode, grant,
// opt-in), previews without user access, the atomic commit (replay, engine version, expiry, Europe/Zurich day, kill
// switch, compare-and-swap, basis fingerprint, link table, structural validation) and the coach-state guard trigger
// for every other write path. The real SQL is tested on PostgreSQL 17 in CI with the same cases.
import { digestOf, workoutsOf } from "../../shared/domain/peki/scientific/revision.ts";
import { savePathAdjustmentViolation, validateScientificDocument } from "../../shared/domain/peki/scientific/planDocument.ts";
import { ScientificReadError } from "../../shared/domain/peki/scientific/server.ts";
import { returnToPreviousPlan } from "../../shared/domain/peki/scientific/personalPlan.ts";
import { pekiLocalDay } from "../../shared/domain/peki/pekiRunEligibility.ts";

/** Mirror of supabase/migrations/20261228161929_peki_health_events.sql (kinds, stop kinds). */
const STOP_KINDS = ["warning_signs", "medical_advice"];
const canonical = (value) => JSON.stringify(value, (_k, item) => item && typeof item === "object" && !Array.isArray(item)
  ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
const clone = (value) => value === null || value === undefined ? value : structuredClone(value);
export const isScientificPlan = (plan) => Boolean(plan && (plan.scientific || /^2\./.test(String(plan.engineVersion ?? ""))));

export class GuardError extends Error { constructor(code) { super(code); this.code = code; } }

const zurichDay = (value) => pekiLocalDay(value);
/**
 * Mirror of the Garmin history branch of peki_guard_scientific_state (Phase 9.5d.6a). `imports` and `activities` are
 * database rows (garmin_activity_imports, activities) of the writing user.
 */
export function eligibleGarminImportRow(linkId, { imports = [], activities = [] } = {}, today) {
  const row = imports.find((i) => "garmin-import:" + i.provider_activity_id === linkId);
  if (!row) return false;
  const minutes = (row.duration_seconds ?? row.moving_duration_seconds ?? row.elapsed_duration_seconds ?? NaN) / 60;
  const km = (row.distance_meters ?? NaN) / 1000;
  const day = zurichDay(row.started_at);
  if (String(row.activity_type).toLowerCase() !== "running" || row.data_quality !== "complete" || row.linked_activity_id
      || (row.possible_duplicate_count ?? 0) !== 0 || ["duplicate_review", "duplicate_suppressed"].includes(row.exp_award_status ?? "")
      || !day || day > today || !(km >= 0.2 && km <= 100) || !(minutes > 0 && minutes <= 600) || !(minutes / km >= 2.5 && minutes / km <= 20)) return false;
  return !activities.some((a) => String(a.activity_type).toLowerCase() === "running" && !["rejected", "demo"].includes(a.validation_status)
    && zurichDay(a.activity_date) === day && !imports.some((x) => x.linked_activity_id === a.id) && a.distance_km != null
    && Math.abs(a.distance_km - km) <= Math.max(0.15, 0.03 * Math.max(a.distance_km, km))
    && Math.abs(a.duration_minutes - minutes) <= Math.max(2, 0.05 * Math.max(a.duration_minutes, minutes)));
}

/**
 * Mirror of peki_guard_plan_identity (20261210120000) with the Phase 9.5d.6a case: planId and createdAt change only in
 * an explicit replacement (previous plan archived, fresh new plan with its own identity), or – during a confirmed
 * upgrade commit – a legacy plan without planId receives its first UUID with createdAt and history unchanged.
 */
export function identityChangeAllowed(oldState, newState, { commitKind = null } = {}) {
  const a = oldState?.plan, b = newState?.plan;
  if (!a) return true;
  if (!b) return false;
  if (a.planId === b.planId && a.createdAt === b.createdAt) return true;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  if (commitKind === "upgrade" && a.planId === undefined && typeof b.planId === "string" && uuid.test(b.planId) && a.createdAt === b.createdAt &&
      canonical(oldState.history ?? null) === canonical(newState.history ?? null) && !isScientificPlan(a) && isScientificPlan(b)) return true;
  const identity = (plan) => plan.planId ? "id:" + plan.planId : "createdAt:" + plan.createdAt;
  return canonical(newState.history ?? []) === canonical([...(oldState.history ?? []), a]) && identity(a) !== identity(b) &&
    (b.planId === undefined || (typeof b.planId === "string" && uuid.test(b.planId))) && Array.isArray(b.adjustments) && b.adjustments.length === 0 &&
    workoutsOf(b).every((w) => w.status === "planned" && w.feedback === undefined && w.linkedActivityId === undefined);
}

/**
 * Mirror of peki_guard_plan_return (20270101205005_peki_personal_plan.sql): from a scientific plan only the open sessions of the
 * newest archived plan of the previous engine follow, as long as there are any. The database has its own implementation of the
 * rule; tests/fixtures/peki-personal-plan-db.mjs compares the two on PostgreSQL.
 */
export function guardPlanReturn(oldState, newState, activities, now) {
  if (!isScientificPlan(oldState?.plan) || isScientificPlan(newState?.plan)) return;
  const back = returnToPreviousPlan(oldState, activities, now, newState.plan.planId);
  if (!back.ok) return;
  const { createdAt, ...plan } = newState.plan, { createdAt: _c, ...expected } = back.next.plan, day = pekiLocalDay(createdAt ?? "");
  if (canonical({ ...newState, plan }) !== canonical({ ...back.next, plan: expected }) || typeof plan.planId !== "string" || day !== pekiLocalDay(now)
      || newState.history.some((p) => p.planId === plan.planId)) throw new GuardError("return_mismatch");
}

/** Mirror of peki_guard_scientific_state: every write of peki_coach_state outside the commit path. */
export function guardStateWrite(oldState, newState, links, today, garmin = {}) {
  const oldPlan = oldState?.plan, newPlan = newState?.plan;
  if (!identityChangeAllowed(oldState, newState)) throw new GuardError("plan_identity_changed");
  if (!isScientificPlan(newPlan)) {
    if (isScientificPlan(oldPlan) && oldPlan.planId === newPlan?.planId) throw new GuardError("scientific_downgrade");
    return;
  }
  if (!isScientificPlan(oldPlan) || oldPlan.planId !== newPlan.planId) throw new GuardError("scientific_write_requires_server");
  const mask = (state) => ({ ...state, plan: { ...state.plan, adjustments: null, weeks: state.plan.weeks.map((w) => ({ ...w, workouts: w.workouts.map(({ status: _s, linkedActivityId: _l, feedback: _f, ...rest }) => rest) })) } });
  if (canonical(mask(oldState)) !== canonical(mask(newState))) throw new GuardError("scientific_plan_changed");
  const oldStatus = new Map(workoutsOf(oldPlan).map((w) => [w.id, w.status]));
  const statusChanged = workoutsOf(newPlan).some((w) => oldStatus.get(w.id) !== w.status);
  if (savePathAdjustmentViolation(oldPlan.adjustments, newPlan.adjustments, statusChanged)) throw new GuardError("scientific_adjustments_changed");
  const before = new Map(workoutsOf(oldPlan).map((w) => [w.id, w]));
  for (const w of workoutsOf(newPlan)) {
    const old = before.get(w.id);
    if (old.linkedActivityId !== undefined && w.linkedActivityId !== old.linkedActivityId) throw new GuardError("scientific_link_changed");
    if (old.linkedActivityId === undefined && w.linkedActivityId !== undefined) {
      const ok = w.linkedActivityId.startsWith("garmin-import:") ? eligibleGarminImportRow(w.linkedActivityId, garmin, today)
        : links.some((l) => l.workout_id === w.id && l.activity_id === w.linkedActivityId);
      if (!ok) throw new GuardError("scientific_link_missing");
    }
    if (old.linkedActivityId !== undefined && w.status !== "completed") throw new GuardError("scientific_link_changed");
  }
  const linkedIds = workoutsOf(newPlan).map((w) => w.linkedActivityId).filter((id) => id !== undefined);
  const merged = (garmin.imports ?? []).filter((i) => i.linked_activity_id && linkedIds.includes(i.linked_activity_id) && linkedIds.includes("garmin-import:" + i.provider_activity_id));
  if (new Set(linkedIds).size !== linkedIds.length || merged.length > 0) throw new GuardError("scientific_link_duplicate");
  const violation = validateScientificDocument(newState, today);
  if (violation) throw new GuardError("scientific_document_invalid:" + violation);
}

/**
 * One user's database rows. `fingerprintOf(activities)` mirrors peki_read_activity_basis (any stable digest works:
 * the server core treats it as opaque and the commit recomputes it the same way).
 */
export function createScientificDb({ userId = "00000000-0000-4000-8000-000000000001", now = () => new Date().toISOString(), state = null, activities = [] } = {}) {
  const db = {
    userId, now, state: clone(state), activities: clone(activities), links: [],
    settings: { mode: "off" }, access: new Map(), accessLog: [], previews: new Map(), writes: 0, health: [], seq: 0,
  };
  const fingerprint = () => "v2:" + digestOf(db.activities.map((a) => [a.id, a.date, a.duration, a.distance ?? null, a.type]));
  const accessOf = (uid = db.userId) => {
    const row = db.access.get(uid);
    return { mode: db.settings.mode, granted: Boolean(row?.granted && !row?.revokedAt), optedIn: Boolean(row?.granted && !row?.revokedAt && row?.optedInAt), ...(row?.granted && !row?.revokedAt && row?.personalPlanAt && row.personalPlanAt >= row.grantedAt ? { personalPlan: true } : {}) };
  };
  const active = (uid) => { const a = accessOf(uid); return a.mode === "pilot" && a.granted && a.optedIn; };
  const log = (event, actor) => db.accessLog.push({ event, actor, at: db.now() });

  return Object.assign(db, {
    fingerprint, accessOf,
    // service_role administration (pilot preparation / kill switch)
    setMode(mode, actor = "service") { if (!["off", "pilot"].includes(mode)) throw new Error("invalid mode"); db.settings.mode = mode; log("mode:" + mode, actor); },
    setGrant(uid, granted, actor = "service") {
      const row = db.access.get(uid) ?? {};
      db.access.set(uid, granted ? { granted: true, grantedAt: db.now(), optedInAt: row.optedInAt ?? null, personalPlanAt: row.personalPlanAt ?? null, revokedAt: null } : { ...row, granted: false, optedInAt: null, revokedAt: db.now() });
      log(granted ? "grant" : "revoke", actor);
    },
    /** peki_scientific_set_personal_plan (service_role): stage A for one account, on top of the pilot grant. */
    setPersonalPlan(uid, granted, actor = "service") {
      const row = db.access.get(uid);
      if (!row || granted && (!row.granted || row.revokedAt)) throw new GuardError("not_granted");
      row.personalPlanAt = granted ? db.now() : null; log(granted ? "personal_plan_grant" : "personal_plan_revoke", actor);
      return accessOf(uid);
    },
    // authenticated (own row only; only after a grant)
    setOptIn(optIn) {
      const row = db.access.get(db.userId);
      if (!row?.granted || row.revokedAt) throw new GuardError("not_granted");
      row.optedInAt = optIn ? db.now() : null; log(optIn ? "opt_in" : "opt_out", "user");
      return accessOf();
    },
    /** Direct table write by the user (save path / PostgREST UPDATE): always through the guard. */
    userWrite(next) {
      guardStateWrite(db.state, next, db.links, pekiLocalDay(db.now()));
      guardPlanReturn(db.state, next, db.activities, db.now());
      db.state = clone(next); db.writes += 1;
    },
    /** peki_complete_linked_workout (SECURITY DEFINER): link row first, then the state update through the guard. */
    completeLinked(activityId, workoutId, feedback) {
      if (db.links.some((l) => l.activity_id === activityId || l.workout_id === workoutId)) throw new GuardError("already_linked");
      const next = clone(db.state);
      const w = workoutsOf(next.plan).find((x) => x.id === workoutId);
      if (!w) throw new GuardError("workout_not_found");
      Object.assign(w, { status: "completed", linkedActivityId: activityId, feedback });
      db.links.push({ activity_id: activityId, workout_id: workoutId });
      try { guardStateWrite(db.state, next, db.links, pekiLocalDay(db.now())); } catch (error) { db.links.pop(); throw error; }
      db.state = next; db.writes += 1;
    },
    /** peki_health_status: open entries and the latest closing per kind. */
    healthStatus() {
      const open = db.health.filter((e) => !e.closedAt).sort((a, b) => a.kind.localeCompare(b.kind)).map((e) => ({ kind: e.kind, reportedAt: e.reportedAt }));
      return { open, closed: Object.fromEntries(db.health.filter((e) => e.closedAt).map((e) => [e.kind, e.closedAt])) };
    },
    /** peki_health_record (service_role). `seq` replaces the strictly increasing database clock under a fixed test clock. */
    recordHealth(kinds, reportId) {
      if (reportId && db.health.some((e) => e.reportId === reportId)) return db.healthStatus();
      for (const kind of new Set(kinds)) {
        const at = db.now(), seq = ++db.seq, open = db.health.find((e) => e.kind === kind && !e.closedAt);
        if (!open) db.health.push({ kind, reportedAt: at, closedAt: null, seq, reportId });
        else if (STOP_KINDS.includes(kind)) Object.assign(open, { reportedAt: at, seq, reportId: reportId ?? open.reportId });
      }
      return db.healthStatus();
    },
    /** peki_health_confirm (service_role). */
    confirmHealth(kind, reportedAt) {
      const open = db.health.find((e) => e.kind === kind && !e.closedAt);
      if (!open) return { ok: false, code: "not_found" };
      if (Date.parse(open.reportedAt) !== Date.parse(reportedAt)) return { ok: false, code: "stale_health" };
      db.health = db.health.filter((e) => e.kind !== kind || !e.closedAt);
      Object.assign(open, { closedAt: db.now(), seq: ++db.seq });
      return { ok: true, health: db.healthStatus() };
    },
    /** Trigger peki_health_guard_legacy: under an open entry no write changes the training of a legacy plan. */
    guardLegacyHealth(before, next) {
      if (next?.plan?.scientific || String(next?.plan?.engineVersion ?? "").startsWith("2.") || !db.health.some((e) => !e.closedAt)) return;
      const training = (s) => JSON.stringify([s?.plan?.planId, s?.plan?.createdAt, (s?.plan?.weeks ?? []).map((w) => ({ ...w, workouts: w.workouts.map(({ status: _s, linkedActivityId: _l, feedback: _f, ...rest }) => rest) }))]);
      if (!before || training(before) !== training(next)) throw new GuardError("medical_stop");
    },
    /** Synthetic tests of stage B (all eight approvals injected) run without the grant of stage A: `personalGuard` is off there. */
    personalGuard: false,
    personalPlanOk: (next) => !db.personalGuard || !next?.plan?.scientific?.development || accessOf().personalPlan === true,
    stopOpen: () => db.health.some((e) => !e.closedAt && STOP_KINDS.includes(e.kind)),
    storePreview(row) {
      if (db.stopOpen()) throw new GuardError("medical_stop");
      if (row.nextState.plan.engineVersion !== row.engineVersion) throw new Error("invalid preview"); // SQL: 22023
      if (db.previews.has(row.requestId)) return "duplicate";
      if (!db.personalPlanOk(row.nextState)) throw new GuardError("not_enabled");
      db.previews.set(row.requestId, { ...clone(row), consumedAt: null, userId: db.userId, seq: ++db.seq });
      return "stored";
    },
    commit(requestId, engineVersion) {
      const p = db.previews.get(requestId);
      if (!p || p.userId !== db.userId) return { ok: false, code: "not_found" };
      if (p.consumedAt) return { ok: true, state: clone(db.state), replayed: true };
      if (p.engineVersion !== engineVersion) return { ok: false, code: "engine_version" };
      const nowIso = db.now();
      if (Date.parse(nowIso) > Date.parse(p.expiresAt) || pekiLocalDay(nowIso) !== p.previewDay) return { ok: false, code: "expired" };
      if (!active(db.userId)) return { ok: false, code: "not_enabled" };
      if (canonical(db.state ?? null) !== canonical(p.expectedState ?? null)) return { ok: false, code: "stale_state" };
      if (fingerprint() !== p.basisFingerprint) return { ok: false, code: "stale_basis" };
      const expectedById = new Map(p.expectedState ? workoutsOf(p.expectedState.plan).map((w) => [w.id, w]) : []);
      const nextById = new Map(workoutsOf(p.nextState.plan).map((w) => [w.id, w]));
      // Mirror of the SQL commit (Phase 9.5d.6a): the first planId assigned by an upgrade counts as the same plan.
      const assigned = p.kind === "upgrade" && p.expectedState?.plan && p.expectedState.plan.planId === undefined &&
        p.expectedState.plan.createdAt === p.nextState.plan.createdAt;
      const samePlan = p.expectedState?.plan?.planId === p.nextState.plan.planId || assigned;
      if (!identityChangeAllowed(db.state, p.nextState, { commitKind: p.kind, expectedMatches: true })) return { ok: false, code: "rejected" };
      for (const l of db.links) if (samePlan && expectedById.has(l.workout_id) && canonical(expectedById.get(l.workout_id)) !== canonical(nextById.get(l.workout_id))) return { ok: false, code: "stale_links" };
      if (validateScientificDocument(p.nextState, pekiLocalDay(nowIso))) return { ok: false, code: "rejected" };
      // Trigger peki_guard_personal_plan: checked again when the preview is confirmed.
      if (!db.personalPlanOk(p.nextState)) return { ok: false, code: "not_enabled" };
      // Trigger peki_health_guard_preview: an open stop, or any report or confirmation after the preview was stored.
      if (db.stopOpen() || db.health.some((e) => e.seq > p.seq)) return { ok: false, code: "medical_stop" };
      db.state = clone(p.nextState); db.writes += 1; p.consumedAt = nowIso;
      return { ok: true, state: clone(db.state), replayed: false };
    },
    /** Dependencies for handleScientificAction, scoped to this user like the Edge Function. */
    deps({ newPlanId = () => globalThis.crypto.randomUUID(), clock = db.now } = {}) {
      return {
        now: clock, newPlanId, upgradeInPlace: true,
        readAccess: async () => accessOf(),
        readState: async () => clone(db.state),
        readBasis: async () => ({ fingerprint: fingerprint(), activities: clone(db.activities) }),
        readLinkedWorkoutIds: async () => db.links.map((l) => l.workout_id),
        readHealth: async () => db.healthStatus(),
        recordHealth: async (kinds, reportId) => db.recordHealth(kinds, reportId),
        confirmHealth: async (kind, reportedAt) => db.confirmHealth(kind, reportedAt),
        storePreview: async (row) => {
          try { return db.storePreview(row); }
          catch (error) { if (error instanceof GuardError) throw new ScientificReadError(error.code); throw error; }
        },
        commit: async (requestId, engineVersion) => db.commit(requestId, engineVersion),
      };
    },
  });
}
