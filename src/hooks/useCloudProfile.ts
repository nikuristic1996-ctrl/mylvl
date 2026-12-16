import { useEffect, useMemo, useRef, useState } from "react";
import type { Activity } from "../../shared/domain/activity/activity.ts";
import { EMPTY_PROGRESSION_STATS, normalizeProgressionStats, type ProgressionStats } from "../../shared/domain/exp/progressionStats.ts";
import { t, tFormat, tSafe } from "../i18n/i18n";
import { supabase } from "../services/supabase";
import { type ArchivedSeasonSnapshot, type CosmeticRewardSnapshot, loadCloudData, type RecentExperienceTransaction, type ScheduledSeasonSnapshot, type SeasonSnapshot } from "../services/supabaseData";
import { nextSeasonArchiveState, seasonArchiveDue, type SeasonArchiveState } from "../services/seasonArchive.ts";
import type { GarminSyncSnapshot } from "../features/garmin/garminMenuStatus.ts";
import { type AppData, loadData, saveData } from "../state/appData.ts";
import { isCurrentSessionScope, isSessionChange, requestForScope, type SessionScope } from "../state/sessionScope.ts";

export type CloudState = "local" | "loading" | "ready" | "error";
export type CloudSnapshot = Awaited<ReturnType<typeof loadCloudData>>;

/** Everything the app shows about the signed-in user (or the local demo data), owned by one session scope. */
type CloudView = {
  /** Session scope generation this view belongs to. A view of another generation is never shown. */
  generation: number;
  cloudState: CloudState;
  data: AppData;
  timelineActivities: Activity[];
  cloudTotalXp: number | null;
  cloudSeason: SeasonSnapshot | null;
  seasonHistory: ArchivedSeasonSnapshot[];
  recentTransactions: RecentExperienceTransaction[];
  scheduledSeason: ScheduledSeasonSnapshot | null;
  progressionStats: ProgressionStats;
  cosmeticRewards: CosmeticRewardSnapshot[];
  garminSync: GarminSyncSnapshot | null | undefined;
  garminImportCount: number;
};

const fallbackAvatar = (email: string | null) => ({ name: email?.split("@")[0] ?? "Adventurer", hair: "#b7f56a", skin: "#d89b73", outfit: "#a893ff" });

function emptyView(generation: number, cloudState: CloudState, data: AppData): CloudView {
  return {
    generation, cloudState, data, timelineActivities: [], cloudTotalXp: null, cloudSeason: null, seasonHistory: [],
    recentTransactions: [], scheduledSeason: null, progressionStats: EMPTY_PROGRESSION_STATS, cosmeticRewards: [],
    garminSync: undefined, garminImportCount: 0,
  };
}

/**
 * Neutral starting view of a scope: signed out → the local demo data; signed in → no personal data until
 * this user's cloud profile has loaded. Nothing of a previous account is carried over.
 */
function initialView(scope: SessionScope, email: string | null): CloudView {
  if (!scope.userId) return emptyView(scope.generation, supabase && scope.generation === 0 ? "loading" : "local", loadData());
  return emptyView(scope.generation, "loading", { activities: [], avatar: fallbackAvatar(email) });
}

function snapshotView(generation: number, snapshot: CloudSnapshot, normalizeStats: boolean): CloudView {
  return {
    generation, cloudState: "ready", data: snapshot.data, timelineActivities: snapshot.timelineActivities,
    cloudTotalXp: snapshot.totalXp, cloudSeason: snapshot.season, seasonHistory: snapshot.seasonHistory,
    recentTransactions: snapshot.recentTransactions, scheduledSeason: snapshot.scheduledSeason,
    progressionStats: normalizeStats ? normalizeProgressionStats(snapshot.progressionStats) : snapshot.progressionStats,
    cosmeticRewards: snapshot.cosmeticRewards,
    garminSync: snapshot.garminSync, garminImportCount: snapshot.garminImportCount,
  };
}

/**
 * Profile, activities, EXP, seasons and statistics of the signed-in user (cloud), or the local demo data
 * when signed out. Loads on sign-in, reloads on the mylvl:refresh-cloud-data event and keeps the local demo
 * data in localStorage. Errors are reported through `notify` without technical details beyond the message.
 *
 * Session safety (Phase 7.2b review): the whole view belongs to one session scope. A scope change shows a
 * neutral view in the same render; responses, errors and notices of an earlier scope are dropped; of
 * several loads for the same scope only a newer one may replace the view.
 */
export function useCloudProfile(scope: SessionScope, email: string | null, notify: (message: string) => void) {
  const [stored, setStored] = useState<CloudView>(() => initialView(scope, email));
  // In the render right after a scope change the stored view still belongs to the previous identity:
  // show the neutral view of the new scope instead (the effect below then stores it).
  const neutral = useMemo(() => initialView(scope, email), [scope.generation]); // eslint-disable-line react-hooks/exhaustive-deps
  const view = stored.generation === scope.generation ? stored : neutral;
  /** Sequence of cloud loads; the view remembers the newest applied one per generation. */
  const loadSeq = useRef(0);
  const applied = useRef({ generation: -1, seq: 0 });
  const notifyRef = useRef(notify);
  notifyRef.current = notify;
  /** When the next load has to archive ended seasons (Phase 7.2d, see ../services/seasonArchive.ts). */
  const seasonArchive = useRef<SeasonArchiveState | null>(null);
  /** Loads `owner`'s cloud profile with its pinned token; archives ended seasons only when due. */
  const load = (owner: SessionScope, userId: string) => requestForScope(owner, (_client, authorization) =>
    loadCloudData(userId, authorization, () => isCurrentSessionScope(owner),
      { archiveEndedSeasons: seasonArchiveDue(seasonArchive.current, owner.generation) }));

  /** True while `scope` is active and no newer load (`seq`) of it has been applied. */
  const mayApply = (owner: SessionScope, seq: number) =>
    isCurrentSessionScope(owner) && !(applied.current.generation === owner.generation && applied.current.seq > seq);
  const commit = (owner: SessionScope, seq: number, next: (previous: CloudView) => CloudView, snapshot?: CloudSnapshot) => {
    if (!mayApply(owner, seq)) return false;
    applied.current = { generation: owner.generation, seq };
    if (snapshot) seasonArchive.current = nextSeasonArchiveState(seasonArchive.current, owner.generation, snapshot);
    setStored((previous) => (previous.generation === owner.generation ? next(previous) : previous));
    return true;
  };

  /**
   * Loads the cloud profile for `owner` and shows it if `owner` is still the active scope and no newer
   * load has been shown meanwhile. Resolves to false when the result was discarded; rejects on load errors.
   */
  const reloadCloud = async (owner: SessionScope, normalizeStats = false) => {
    if (!owner.userId) return false;
    const seq = ++loadSeq.current;
    const userId = owner.userId;
    let snapshot: CloudSnapshot;
    try {
      snapshot = await load(owner, userId);
    } catch (error) {
      if (isSessionChange(error)) return false;
      throw error;
    }
    return commit(owner, seq, () => snapshotView(owner.generation, snapshot, normalizeStats), snapshot);
  };

  useEffect(() => {
    const owner = scope;
    setStored((previous) => (previous.generation === owner.generation ? previous : neutral));
    if (!owner.userId) return;
    const seq = ++loadSeq.current;
    const userId = owner.userId;
    void load(owner, userId)
      .then((snapshot) => {
        commit(owner, seq, () => snapshotView(owner.generation, snapshot, true), snapshot);
      })
      .catch((error: unknown) => {
        const shown = commit(owner, seq, () => ({ ...emptyView(owner.generation, "error", { activities: [], avatar: fallbackAvatar(email) }), cloudTotalXp: 0 }));
        if (!shown) return;
        notifyRef.current(
          error instanceof Error
            ? tFormat("Cloud sync failed: {message}", { message: tSafe(error.message) })
            : t("Cloud sync failed."),
        );
      });
  }, [scope.generation]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const owner = scope;
    if (!owner.userId) return;
    const refreshCloudView = () => {
      reloadCloud(owner).catch(() => {
        if (isCurrentSessionScope(owner)) notifyRef.current(t("Cloud activity refresh failed. Reload the page to try again."));
      });
    };
    window.addEventListener("mylvl:refresh-cloud-data", refreshCloudView);
    return () => window.removeEventListener("mylvl:refresh-cloud-data", refreshCloudView);
  }, [scope.generation]); // eslint-disable-line react-hooks/exhaustive-deps

  // Only the local demo view of the active, signed-out scope is written to localStorage.
  useEffect(() => {
    if (!scope.userId && stored.generation === scope.generation) saveData(stored.data);
  }, [stored, scope.generation, scope.userId]);

  /** Changes the local demo data (signed out only); ignored once the scope has changed. */
  const updateLocalData = (owner: SessionScope, update: (current: AppData) => AppData) => {
    if (owner.userId || !isCurrentSessionScope(owner)) return false;
    setStored((previous) => (previous.generation === owner.generation ? { ...previous, data: update(previous.data) } : previous));
    return true;
  };
  /** Shows a just-saved avatar of the signed-in user; ignored once the scope has changed. */
  const showSavedAvatar = (owner: SessionScope, avatar: AppData["avatar"]) => {
    if (!isCurrentSessionScope(owner)) return false;
    setStored((previous) => (previous.generation === owner.generation ? { ...previous, data: { ...previous.data, avatar } } : previous));
    return true;
  };

  return {
    data: view.data, timelineActivities: view.timelineActivities, cloudTotalXp: view.cloudTotalXp,
    cloudSeason: view.cloudSeason, seasonHistory: view.seasonHistory, recentTransactions: view.recentTransactions,
    scheduledSeason: view.scheduledSeason, progressionStats: view.progressionStats, cosmeticRewards: view.cosmeticRewards,
    garminSync: view.garminSync, garminImportCount: view.garminImportCount,
    cloudState: view.cloudState, reloadCloud, updateLocalData, showSavedAvatar,
  };
}
export type CloudProfile = ReturnType<typeof useCloudProfile>;
