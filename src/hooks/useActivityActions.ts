import type { Activity } from "../../shared/domain/activity/activity.ts";
import { getActiveLocale, formatLocaleNumber, t, tFormat, tSafe } from "../i18n/i18n";
import { supabase } from "../services/supabase";
import { recordCloudActivity, saveCloudAvatar } from "../services/supabaseData";
import { saveRunDetails } from "../services/runDetails.ts";
import type { Avatar } from "../state/appData.ts";
import { isCurrentSessionScope, pinnedAuthorization, type SessionScope } from "../state/sessionScope.ts";
import type { CloudProfile } from "./useCloudProfile";

/**
 * Saving activities and the avatar. Signed in: through the server (award-activity decides EXP, daily limits
 * and duplicates), then the cloud view is reloaded. Signed out: local demo data only.
 *
 * Session safety (Phase 7.2b review): each action belongs to the sign-in (`scope`) it was started in. Its
 * request carries that account's token; if the account changes before the request is sent, nothing is
 * sent. Results, reloads and notices of an action whose sign-in is no longer active are dropped, so they
 * never appear in another account's view.
 */
export function useActivityActions(scope: SessionScope, cloud: CloudProfile, showNotice: (message: string) => void) {
  const { data, cloudState, reloadCloud, updateLocalData, showSavedAvatar } = cloud;
  const signedIn = Boolean(scope.userId);
  const addActivity = async (activity: Activity) => {
    const owner = scope;
    let hint = "";
    const notify = (message: string) => showNotice(message + hint);
    if (!isCurrentSessionScope(owner)) return false;
    if (signedIn && cloudState !== "ready") {
      notify(t("Wait until your cloud profile finishes loading."));
      return false;
    }
    if (
      activity.source !== "screenshot" && activity.sourceKey &&
      data.activities.some((item) => item.sourceKey === activity.sourceKey)
    ) {
      notify(t("This activity was already imported."));
      return false;
    }
    let savedActivity = activity;
    if (signedIn && supabase) {
      try {
        const authorization = await pinnedAuthorization(owner);
        if (!authorization) return false;
        let result = await recordCloudActivity(activity, authorization);
        if (!isCurrentSessionScope(owner)) return false;
        const de = getActiveLocale().startsWith("de");
        if (result.status === "possible_duplicate" && result.match) {
          const when = result.date ? new Date(result.date).toLocaleString() : "";
          const same = window.confirm(de
            ? "Ähnliche Trainingsdaten am " + when + ". Dasselbe Training? OK ordnet den Nachweis ohne weitere EXP zu. Abbrechen zeigt die Alternative."
            : "Similar workout on " + when + ". Same session? OK links the proof without extra EXP. Cancel shows the alternative.");
          if (!same && !window.confirm(de ? "Separates Training vorerst ohne EXP speichern?" : "Save a separate session without EXP for now?")) return false;
          if (!isCurrentSessionScope(owner)) return false;
          result = await recordCloudActivity({...activity,proofDetails:{...activity.proofDetails,
            selection:same ? "same" : "hold", match:result.match}}, authorization);
          if (!isCurrentSessionScope(owner)) return false;
        }
        if (result.status === "choose_manual" || result.status === "possible_duplicate") {
          await reloadCloud(owner);
          if (isCurrentSessionScope(owner)) notify(de ? "Training auswählen und erneut bestätigen." : "Choose the session and confirm again.");
          return false;
        }
        // Extra values of the same confirmed import. They never decide whether the activity itself was saved.
        // A repeated import adds only what is still missing, so it also repairs a failed save; it never books anything.
        const details = activity.runDetails ? await saveRunDetails(supabase, owner.userId!, result.id, activity.runDetails, authorization) : "nothing";
        if (!isCurrentSessionScope(owner)) return false;
        // Typed values have no other place (the import keeps its values in the notes), so losing them is always said.
        const typedLost = details === "unavailable" && activity.runDetails!.some((row) => row.origin === "entered" && (row.details.rpe !== undefined || activity.source === "manual"));
        if (details === "failed" || typedLost) hint = " " + (activity.source === "screenshot" && !typedLost ? t("Heart rate, zones and splits could not be saved. Import the same screenshots again to add them.") : t("Heart rate and effort could not be saved."));
        if (result.status === "linked" || (activity.source === "screenshot" && result.status === "requires_review")) {
          await reloadCloud(owner);
          if (isCurrentSessionScope(owner)) notify(result.status === "linked"
            ? (de ? "Nachweis zugeordnet. Keine weiteren EXP." : "Evidence linked. No additional EXP.")
            : (de ? "Separates Training gespeichert. Wegen ähnlicher Daten vorerst keine EXP." : "Separate workout saved without EXP due to similar data."));
          return true;
        }
        if (result.duplicate && activity.source === "screenshot") {
          await reloadCloud(owner);
          if (isCurrentSessionScope(owner)) notify(t("This activity was already imported."));
          return false;
        }
        if (result.duplicate && !(activity.source === "camera" && result.status === "awarded")) {
          notify(t("This activity was already imported."));
          return false;
        }
        if (!(await reloadCloud(owner)) && !isCurrentSessionScope(owner)) return false;
        notify(
          result.duplicate
            ? t("Camera workout already saved · progress synced.")
            : result.xp > 0
            ? tFormat("+{xp} EXP awarded · nice work", { xp: formatLocaleNumber(result.xp) })
            : activity.demo
              ? t("Demo activity saved. It earned no EXP.")
              : result.status === "requires_review" || result.status === "requires-review"
                ? t("Activity saved for review; no EXP was awarded.")
                : t("Activity saved. This source is not eligible for EXP."),
        );
        return true;
      } catch (error) {
        if (!isCurrentSessionScope(owner)) return false;
        notify(
          error instanceof Error
            ? tFormat("Could not save activity: {message}", { message: tSafe(error.message) })
            : t("Could not save activity."),
        );
        return false;
      }
    }
    if (!updateLocalData(owner, (current) => ({ ...current, activities: [savedActivity, ...current.activities] }))) return false;
    notify(
      savedActivity.xp > 0
        ? tFormat("+{xp} demo EXP · local to this device", { xp: formatLocaleNumber(savedActivity.xp) })
        : t("Activity saved locally without EXP."),
    );
    return true;
  };
  const updateAvatar = async (avatar: Avatar) => {
    const notify = showNotice;
    const owner = scope;
    if (!isCurrentSessionScope(owner)) return;
    if (signedIn && cloudState !== "ready") {
      notify(t("Wait until your cloud profile finishes loading."));
      return;
    }
    if (signedIn && owner.userId) {
      try {
        const authorization = await pinnedAuthorization(owner);
        if (!authorization) return;
        await saveCloudAvatar(owner.userId, avatar, authorization);
      } catch (error) {
        if (!isCurrentSessionScope(owner)) return;
        notify(
          error instanceof Error
            ? tFormat("Could not save avatar: {message}", { message: tSafe(error.message) })
            : t("Could not save avatar."),
        );
        return;
      }
      if (!showSavedAvatar(owner, avatar)) return;
    } else if (!updateLocalData(owner, (current) => ({ ...current, avatar }))) return;
    notify(
      signedIn
        ? t("Avatar saved to your account.")
        : t("Avatar saved on this device."),
    );
  };
  return { addActivity, updateAvatar };
}
