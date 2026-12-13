import { useEffect, useState } from "react";
import type { PainStatus, RecoveryStatus } from "../../../shared/domain/peki/pekiEngine.ts";
import { checkStatusTransitions } from "../../../shared/domain/peki/pekiPlanActions.ts";
import { decodePekiState, type SavedPekiState } from "../../../shared/domain/peki/pekiState.ts";
import { t, tSafe } from "../../i18n/i18n";
import { supabase } from "../../services/supabase";

export const planActionMessages: Record<string, string> = {
  not_found: "This workout is no longer in the plan.",
  not_planned: "Only a planned workout can be marked as missed.",
  not_missed: "This workout is not marked as missed.",
  future_workout: "A future workout cannot be marked as missed.",
  linked_or_reviewed: "Completed or linked workouts cannot be changed this way.",
  invalid_time: "The date could not be determined.",
  plan_identity_changed: "This change would turn the plan into a different plan. Create a new plan instead.",
};

type Options = {
  uid: string | undefined;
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
 */
export function usePekiCoachState({ uid, loginMessage, onLoaded, onSaved }: Options) {
  const [saved, setSaved] = useState<SavedPekiState | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(uid));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!uid || !supabase) { setLoading(false); setLoadedFor(null); setSaved(null); return; }
    let live = true;
    setLoading(true); setLoadedFor(null); setSaved(null); setError("");
    void (async () => {
      try {
        const { data, error: readError } = await supabase.from("peki_coach_state").select("state").eq("user_id", uid).maybeSingle();
        if (!live) return;
        if (readError) throw readError;
        const row = decodePekiState(data?.state);
        if (row) {
          setSaved(row);
          onLoaded(row);
        }
        setLoadedFor(uid); setLoading(false);
      } catch (readError) {
        if (!live) return;
        setError(readError instanceof Error ? readError.message : t("PEKI could not be loaded."));
        setLoadedFor(uid); setLoading(false);
      }
    })();
    return () => { live = false; };
  }, [uid]);
  async function persist(next: SavedPekiState) {
    if (!uid || !supabase) throw Error(loginMessage);
    // Save-path guard (Phase 6.17): no new future "missed", no damage to completed workouts.
    const blocked = checkStatusTransitions(saved, next, new Date().toISOString());
    if (blocked) { const message = tSafe(planActionMessages[blocked]); setError(message); throw Error(message); }
    setSaving(true); setError("");
    try {
      const { data, error: writeError } = await supabase.rpc("peki_save_coach_state", {
        p_state: next,
        p_expected_state: saved,
      });
      if (writeError) throw writeError;
      const returned = decodePekiState(data?.state);
      if (!returned) throw Error(t("The server returned an invalid PEKI state document."));
      setSaved(returned); onSaved();
    } catch (writeError) {
      setError(writeError instanceof Error ? writeError.message : t("Could not save the plan."));
      throw writeError;
    } finally { setSaving(false); }
  }
  /** Links a saved MYLVL run to a workout through the locked server RPC (unique per activity and workout, never EXP). */
  async function completeLinkedWorkout(activityId: string, workoutId: string, feedback: { rpe: number; recovery: RecoveryStatus; pain: PainStatus }) {
    if (!supabase) return false;
    setSaving(true);
    try {
      const { data, error: rpcError } = await supabase.rpc("peki_complete_linked_workout", { p_activity_id: activityId, p_workout_id: workoutId, p_feedback: feedback });
      if (rpcError) throw rpcError;
      const updatedState = decodePekiState(data);
      if (!updatedState) throw Error(t("The server returned an invalid PEKI state document."));
      setSaved(updatedState);
      return true;
    } catch (rpcError) { setError(rpcError instanceof Error ? rpcError.message : t("Could not securely link the run.")); return false; }
    finally { setSaving(false); }
  }
  return { saved, setSaved, loading, loadedFor, saving, error, setError, persist, completeLinkedWorkout };
}
