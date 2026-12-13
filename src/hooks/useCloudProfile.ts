import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import type { Activity } from "../../shared/domain/activity/activity.ts";
import { EMPTY_PROGRESSION_STATS, normalizeProgressionStats, type ProgressionStats } from "../../shared/domain/exp/progressionStats.ts";
import { t, tFormat, tSafe } from "../i18n/i18n";
import { supabase } from "../services/supabase";
import { type ArchivedSeasonSnapshot, type CosmeticRewardSnapshot, loadCloudData, type RecentExperienceTransaction, type ScheduledSeasonSnapshot, type SeasonSnapshot } from "../services/supabaseData";
import { type AppData, loadData, saveData } from "../state/appData.ts";

export type CloudState = "local" | "loading" | "ready" | "error";
export type CloudSnapshot = Awaited<ReturnType<typeof loadCloudData>>;

/**
 * Profile, activities, EXP, seasons and statistics of the signed-in user (cloud), or the local demo data
 * when signed out. Loads on sign-in, reloads on the mylvl:refresh-cloud-data event and keeps the local demo
 * data in localStorage. Errors are reported through `notify` without technical details beyond the message.
 */
export function useCloudProfile(session: Session | null, notify: (message: string) => void) {
  const [data, setData] = useState<AppData>(loadData);
  const [timelineActivities, setTimelineActivities] = useState<Activity[]>([]);
  const [cloudTotalXp, setCloudTotalXp] = useState<number | null>(null);
  const [cloudSeason, setCloudSeason] = useState<SeasonSnapshot | null>(null);
  const [seasonHistory, setSeasonHistory] = useState<ArchivedSeasonSnapshot[]>([]);
  const [recentTransactions, setRecentTransactions] = useState<RecentExperienceTransaction[]>([]);
  const [scheduledSeason, setScheduledSeason] = useState<ScheduledSeasonSnapshot | null>(null);
  const [progressionStats, setProgressionStats] = useState<ProgressionStats>(EMPTY_PROGRESSION_STATS);
  const [cosmeticRewards, setCosmeticRewards] = useState<CosmeticRewardSnapshot[]>([]);
  const [cloudState, setCloudState] = useState<CloudState>(supabase ? "loading" : "local");
  const userId = session?.user.id ?? null;
  const userEmail = session?.user.email ?? null;

  /** Shows a freshly loaded cloud snapshot (after a refresh event or a saved activity). */
  const applySnapshot = (snapshot: CloudSnapshot) => {
    setData(snapshot.data);
    setTimelineActivities(snapshot.timelineActivities);
    setCloudTotalXp(snapshot.totalXp);
    setCloudSeason(snapshot.season);
    setSeasonHistory(snapshot.seasonHistory);
    setRecentTransactions(snapshot.recentTransactions);
    setScheduledSeason(snapshot.scheduledSeason);
    setProgressionStats(snapshot.progressionStats);
    setCosmeticRewards(snapshot.cosmeticRewards);
  };

  useEffect(() => {
    if (!userId) {
      setData(loadData());
      setCloudTotalXp(null);
      setCloudSeason(null);
      setSeasonHistory([]);
      setRecentTransactions([]);
      setScheduledSeason(null);
      setProgressionStats(EMPTY_PROGRESSION_STATS);
      setCosmeticRewards([]);
      setCloudState("local");
      return;
    }
    let active = true;
    setCloudState("loading");
    setTimelineActivities([]);
    void loadCloudData(userId)
      .then(({ data: cloudData, totalXp: xp, season, seasonHistory: history, recentTransactions: transactions, scheduledSeason: upcoming, progressionStats: stats, cosmeticRewards: rewards, timelineActivities: timeline }) => {
        if (!active) return;
        setData(cloudData);
        setTimelineActivities(timeline);
        setCloudTotalXp(xp);
        setCloudSeason(season);
        setSeasonHistory(history);
        setRecentTransactions(transactions);
        setScheduledSeason(upcoming);
        setProgressionStats(normalizeProgressionStats(stats));
        setCosmeticRewards(rewards);
        setCloudState("ready");
      })
      .catch((error: unknown) => {
        if (!active) return;
        setTimelineActivities([]);
        setData({
          activities: [],
          avatar: {
            name: userEmail?.split("@")[0] ?? "Adventurer",
            hair: "#b7f56a",
            skin: "#d89b73",
            outfit: "#a893ff",
          },
        });
        setCloudTotalXp(0);
        setCloudSeason(null);
        setSeasonHistory([]);
        setRecentTransactions([]);
        setScheduledSeason(null);
        setProgressionStats(EMPTY_PROGRESSION_STATS);
        setCosmeticRewards([]);
        setCloudState("error");
        notify(
          error instanceof Error
            ? tFormat("Cloud sync failed: {message}", { message: tSafe(error.message) })
            : t("Cloud sync failed."),
        );
      });
    return () => {
      active = false;
    };
  }, [userId, userEmail]);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    const refreshCloudView = () => {
      void loadCloudData(userId).then((snapshot) => {
        if (!active) return;
        applySnapshot(snapshot);
        setCloudState("ready");
      }).catch(() => {
        if (active) notify(t("Cloud activity refresh failed. Reload the page to try again."));
      });
    };
    window.addEventListener("mylvl:refresh-cloud-data", refreshCloudView);
    return () => {
      active = false;
      window.removeEventListener("mylvl:refresh-cloud-data", refreshCloudView);
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) saveData(data);
  }, [data, userId]);

  return {
    data, setData, timelineActivities, cloudTotalXp, cloudSeason, seasonHistory, recentTransactions,
    scheduledSeason, progressionStats, cosmeticRewards, cloudState, applySnapshot,
  };
}
export type CloudProfile = ReturnType<typeof useCloudProfile>;
