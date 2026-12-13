import type { Session } from "@supabase/supabase-js";
import type { Activity } from "../../shared/domain/activity/activity.ts";
import { formatLocaleNumber, t, tFormat, tSafe } from "../i18n/i18n";
import { supabase } from "../services/supabase";
import { loadCloudData, recordCloudActivity, saveCloudAvatar } from "../services/supabaseData";
import type { Avatar } from "../state/appData.ts";
import type { CloudProfile } from "./useCloudProfile";

/**
 * Saving activities and the avatar. Signed in: through the server (award-activity decides EXP, daily limits
 * and duplicates), then the cloud view is reloaded. Signed out: local demo data only.
 */
export function useActivityActions(session: Session | null, cloud: CloudProfile, notify: (message: string) => void) {
  const { data, setData, cloudState, applySnapshot } = cloud;
  const addActivity = async (activity: Activity) => {
    if (session && cloudState !== "ready") {
      notify(t("Wait until your cloud profile finishes loading."));
      return false;
    }
    if (
      activity.sourceKey &&
      data.activities.some((item) => item.sourceKey === activity.sourceKey)
    ) {
      notify(t("This activity was already imported."));
      return false;
    }
    let savedActivity = activity;
    if (session && supabase) {
      try {
        const result = await recordCloudActivity(activity);
        if (result.duplicate && !(activity.source === "camera" && result.status === "awarded")) {
          notify(t("This activity was already imported."));
          return false;
        }
        const refreshed = await loadCloudData(session.user.id);
        applySnapshot(refreshed);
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
        notify(
          error instanceof Error
            ? tFormat("Could not save activity: {message}", { message: tSafe(error.message) })
            : t("Could not save activity."),
        );
        return false;
      }
    }
    setData((current) => ({
      ...current,
      activities: [savedActivity, ...current.activities],
    }));
    notify(
      savedActivity.xp > 0
        ? tFormat("+{xp} demo EXP · local to this device", { xp: formatLocaleNumber(savedActivity.xp) })
        : t("Activity saved locally without EXP."),
    );
    return true;
  };
  const updateAvatar = async (avatar: Avatar) => {
    if (session && cloudState !== "ready") {
      notify(t("Wait until your cloud profile finishes loading."));
      return;
    }
    if (session) {
      try {
        await saveCloudAvatar(session.user.id, avatar);
      } catch (error) {
        notify(
          error instanceof Error
            ? tFormat("Could not save avatar: {message}", { message: tSafe(error.message) })
            : t("Could not save avatar."),
        );
        return;
      }
    }
    setData((current) => ({ ...current, avatar }));
    notify(
      session
        ? t("Avatar saved to your account.")
        : t("Avatar saved on this device."),
    );
  };
  return { addActivity, updateAvatar };
}
