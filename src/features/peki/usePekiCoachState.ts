import { useEffect, useRef, useState } from "react";
import type { PainStatus, RecoveryStatus } from "../../../shared/domain/peki/pekiEngine.ts";
import { checkStatusTransitions } from "../../../shared/domain/peki/pekiPlanActions.ts";
import { decodePekiState, type SavedPekiState } from "../../../shared/domain/peki/pekiState.ts";
import { pekiLocalDay } from "../../../shared/domain/peki/pekiRunEligibility.ts";
import { REVISION_PREFIX, UPGRADE_PREFIX, validateScientificRevision, type RevisionPreview } from "../../../shared/domain/peki/scientific/revision.ts";
import { t, tSafe } from "../../i18n/i18n";
import { supabase } from "../../services/supabase";
import { isCurrentSessionScope, isSessionChange, pinnedAuthorization, requestForScope, SessionChangedError, type SessionScope } from "../../state/sessionScope.ts";

export const planActionMessages: Record<string, string> = {
  not_found: "This workout is no longer in the plan.",
  not_planned: "Only a planned workout can be marked as missed.",
  not_missed: "This workout is not marked as missed.",
  future_workout: "A future workout cannot be marked as missed.",
  linked_or_reviewed: "Completed or linked workouts cannot be changed this way.",
  invalid_time: "The date could not be determined.",
  plan_identity_changed: "This change would turn the plan into a different plan. Create a new plan instead.",
  upgrade_invalid: "The plan update would change completed, linked or past workouts. Reload the plan and review the update again.",
  upgrade_save_path: "A plan update can only be confirmed through the plan update. Reload the plan and review the update again.",
};

type Options = {
  /** Session scope of the signed-in user; the plan, saves and links belong to exactly this sign-in. */
  scope: SessionScope;
  /** Message thrown when saving without a signed-in user. */
  loginMessage: string;
  /** Called once with the stored plan after it was loaded and validated. */
  onLoaded: (state: SavedPekiState) => void;
  /** Called after the server accepted a save. */
  onSaved: () => void;
};

/**
 * The signed-in user's PEKI plan document: load (validated), save through peki_save_coach_state with the
 * previous version as optimistic check and the Phase 6.17 status-transition guard, and the locked
 * peki_complete_linked_workout RPC. Plan logic itself lives in shared/domain/peki.
 *
 * Session safety (Phase 7.2b review): writes are sent with the access token of `scope` (never with the token
 * of an account that signed in meanwhile) and their results, errors and busy flags are applied only while
 * `scope` is still the active sign-in and the hook is mounted. An abandoned write rejects with
 * SessionChangedError and changes nothing on the page.
 */
export function usePekiCoachState({ scope, loginMessage, onLoaded, onSaved }: Options) {
  const uid = scope.userId ?? undefined;
  const [saved, setSavedState] = useState<SavedPekiState | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  /** The page still shows this sign-in: results of `owner` may be applied. */
  const owns = (owner: SessionScope) => mounted.current && isCurrentSessionScope(owner);
  /** Adopts a server document for the current sign-in (ignored after a sign-in change). */
  const setSaved = (next: SavedPekiState | null) => { if (owns(scope)) setSavedState(next); };
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(uid));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!uid || !supabase) { setLoading(false); setLoadedFor(null); setSavedState(null); return; }
    const owner = scope;
    let live = true;
    const current = () => live && isCurrentSessionScope(owner);
    setLoading(true); setLoadedFor(null); setSavedState(null); setError("");
    void (async () => {
      try {
        const { data, error: readError } = await requestForScope(owner, (client, authorization) =>
          client.from("peki_coach_state").select("state").eq("user_id", uid).maybeSingle().setHeader("Authorization", authorization));
        if (!current()) return;
        if (readError) throw readError;
        const row = decodePekiState(data?.state);
        if (row) {
          setSavedState(row);
          onLoaded(row);
        }
        setLoadedFor(uid); setLoading(false);
      } catch (readError) {
        if (!current() || isSessionChange(readError)) return;
        setError(readError instanceof Error ? readError.message : t("PEKI could not be loaded."));
        setLoadedFor(uid); setLoading(false);
      }
    })();
    return () => { live = false; };
  }, [scope.generation]); // eslint-disable-line react-hooks/exhaustive-deps
  async function persist(next: SavedPekiState) {
    const owner = scope;
    if (!uid || !supabase) throw Error(loginMessage);
    // Save-path guard (Phase 6.17): no new future "missed", no damage to completed workouts.
    const blocked = checkStatusTransitions(saved, next, new Date().toISOString());
    if (blocked) { const message = tSafe(planActionMessages[blocked]); setError(message); throw Error(message); }
    // Phase 9.5d.2: engine updates and scientific revisions never use the save path (S6 §6.1); they go through
    // applyRevision → peki_upgrade_plan. The server guard trigger proposed in supabase/proposals enforces the same.
    if (isRevisionViaSavePath(saved, next)) { const message = tSafe(planActionMessages.upgrade_save_path); setError(message); throw Error(message); }
    setSaving(true); setError("");
    try {
      const authorization = await pinnedAuthorization(owner);
      if (!authorization) throw new SessionChangedError();
      const { data, error: writeError } = await supabase.rpc("peki_save_coach_state", {
        p_state: next,
        p_expected_state: saved,
      }).setHeader("Authorization", authorization);
      if (!owns(owner)) throw new SessionChangedError();
      if (writeError) throw writeError;
      const returned = decodePekiState(data?.state);
      if (!returned) throw Error(t("The server returned an invalid PEKI state document."));
      setSavedState(returned); onSaved();
    } catch (writeError) {
      if (owns(owner) && !(writeError instanceof SessionChangedError)) setError(writeError instanceof Error ? writeError.message : t("Could not save the plan."));
      throw writeError;
    } finally { if (owns(owner)) setSaving(false); }
  }
  /** Links a saved MYLVL run to a workout through the locked server RPC (unique per activity and workout, never EXP). */
  async function completeLinkedWorkout(activityId: string, workoutId: string, feedback: { rpe: number; recovery: RecoveryStatus; pain: PainStatus }) {
    const owner = scope;
    if (!supabase) return false;
    setSaving(true);
    try {
      const authorization = await pinnedAuthorization(owner);
      if (!authorization) throw new SessionChangedError();
      const { data, error: rpcError } = await supabase.rpc("peki_complete_linked_workout", { p_activity_id: activityId, p_workout_id: workoutId, p_feedback: feedback })
        .setHeader("Authorization", authorization);
      if (!owns(owner)) throw new SessionChangedError();
      if (rpcError) throw rpcError;
      const updatedState = decodePekiState(data);
      if (!updatedState) throw Error(t("The server returned an invalid PEKI state document."));
      setSavedState(updatedState);
      return true;
    } catch (rpcError) {
      if (owns(owner) && !(rpcError instanceof SessionChangedError)) setError(rpcError instanceof Error ? rpcError.message : t("Could not securely link the run."));
      return false;
    }
    finally { if (owns(owner)) setSaving(false); }
  }
  /**
   * Phase 9.5d.2: applies a confirmed scientific preview (engine update or plan revision) through the RPC
   * peki_upgrade_plan (compare-and-swap, MP409 on a concurrent change, idempotent per request id). Only reachable in
   * the authorised test context until the RPC proposal is approved and applied (supabase/proposals/peki_plan_upgrade_9_5d2.sql).
   */
  async function applyRevision(preview: Extract<RevisionPreview, { ok: true }>) {
    const owner = scope;
    if (!uid || !supabase || !saved) throw Error(loginMessage);
    const today = pekiLocalDay(new Date().toISOString()) ?? preview.today;
    const violation = validateScientificRevision(saved, preview.next, today, linkedWorkoutIds(saved));
    if (violation) { const message = tSafe(planActionMessages.upgrade_invalid); setError(message); throw Error(message); }
    setSaving(true); setError("");
    try {
      const authorization = await pinnedAuthorization(owner);
      if (!authorization) throw new SessionChangedError();
      const { data, error: rpcError } = await supabase.rpc("peki_upgrade_plan", { p_state: preview.next, p_expected_state: saved, p_request_id: preview.requestId })
        .setHeader("Authorization", authorization);
      if (!owns(owner)) throw new SessionChangedError();
      if (rpcError) throw rpcError;
      const returned = decodePekiState(data?.state ?? data);
      if (!returned) throw Error(t("The server returned an invalid PEKI state document."));
      setSavedState(returned); onSaved();
    } catch (rpcError) {
      if (owns(owner) && !(rpcError instanceof SessionChangedError)) {
        const code = (rpcError as { code?: string } | null)?.code;
        setError(code === "MP409" ? t("The plan changed in the meantime. Reload it and review the update again.") : rpcError instanceof Error ? rpcError.message : t("Could not save the plan."));
      }
      throw rpcError;
    } finally { if (owns(owner)) setSaving(false); }
  }
  return { saved, setSaved, loading, loadedFor, saving, error, setError, persist, completeLinkedWorkout, applyRevision };
}

/** Workout ids with a linked run (the client view of the server link table). */
const linkedWorkoutIds = (state: SavedPekiState) => state.plan.weeks.flatMap((week) => week.workouts).filter((w) => w.linkedActivityId).map((w) => w.id);

/**
 * Save-path guard (Phase 9.5d.2): the same plan (same planId) may not change its engine version or receive a
 * 'peki-upgrade:' / 'peki-revision:' adjustment through peki_save_coach_state, and a scientific plan never receives a
 * legacy 'peki-adapt:' adjustment. A new plan (new planId, old plan moved to the history) is not affected.
 */
export function isRevisionViaSavePath(saved: SavedPekiState | null | undefined, next: SavedPekiState): boolean {
  if (!saved || (saved.plan.planId ?? null) !== (next.plan.planId ?? null)) return false;
  if (saved.plan.engineVersion !== next.plan.engineVersion) return true;
  const before = new Set((saved.plan.adjustments ?? []).map((a) => a.id));
  const added = (next.plan.adjustments ?? []).filter((a) => !before.has(a.id)).map((a) => String(a.id));
  if (added.some((id) => id.startsWith(UPGRADE_PREFIX) || id.startsWith(REVISION_PREFIX))) return true;
  return Boolean(next.plan.scientific) && added.some((id) => id.startsWith("peki-adapt:"));
}
