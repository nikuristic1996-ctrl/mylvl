import type { Activity } from "../../shared/domain/activity/activity.ts";
import type { AppData, Avatar } from "../state/appData.ts";
import { seasonProgressForXp, type SeasonProgress } from "../../shared/domain/exp/gameEngine.ts";
import { normalizeProgressionStats, type ProgressionStats } from "../../shared/domain/exp/progressionStats.ts";
import { supabase } from "./supabase";
import { ACTIVITY_VIEW_COLUMNS, activityFromViewRow, type ActivityViewRow, TRANSACTION_VIEW_COLUMNS } from "./cloudColumns.ts";
import { SessionChangedError } from "../state/sessionScope.ts";
import type { GarminSyncSnapshot } from "../features/garmin/garminMenuStatus.ts";
import { buildActivityTimeline, GARMIN_BOOKING_STATUS_COLUMNS, GARMIN_TIMELINE_COLUMNS, type GarminTimelineImport } from "../../shared/domain/activity/activityTimeline.ts";

type DatabaseTransaction = {
  id: string;
  activity_id: string | null;
  exp_amount: number;
  transaction_type: string;
  created_at: string;
};
type DatabaseAvatar = Partial<Avatar>;
export type RecentExperienceTransaction = {
  id: string;
  activityId: string | null;
  amount: number;
  type: string;
  createdAt: string;
};
export type SeasonSnapshot = {
  id: string;
  key: string;
  name: string;
  startsAt: string;
  endsAt: string;
  progress: SeasonProgress;
};
export type ArchivedSeasonSnapshot = {
  key: string;
  name: string;
  startsAt: string;
  endsAt: string;
  progress: SeasonProgress;
};
export type ScheduledSeasonSnapshot = { name: string; startsAt: string; endsAt: string };
export type CosmeticRewardSnapshot = {
  key: string; name: string; description: string;
  type: "outfit" | "profile_frame" | "title" | "badge" | "visual_effect";
  milestoneXp: number; owned: boolean; unlockedAt?: string;
};

function requireSupabase() {
  if (!supabase) throw new Error("Supabase is not configured.");
  return supabase;
}

/**
 * Loads the signed-in user's cloud profile. Every request carries `authorization` (the pinned token of the
 * sign-in the load belongs to, see ../state/sessionScope.ts); `stillCurrent` is checked before each further
 * stage, so a load of a sign-in that is no longer active sends nothing more (`SessionChangedError`).
 */
export async function loadCloudData(userId: string, authorization: string, stillCurrent: () => boolean,
  { archiveEndedSeasons = true }: { archiveEndedSeasons?: boolean } = {}): Promise<{
  data: AppData;
  totalXp: number;
  season: SeasonSnapshot | null;
  seasonHistory: ArchivedSeasonSnapshot[];
  scheduledSeason: ScheduledSeasonSnapshot | null;
  recentTransactions: RecentExperienceTransaction[];
  progressionStats: ProgressionStats;
  cosmeticRewards: CosmeticRewardSnapshot[];
  timelineActivities: Activity[];
  /** Garmin sync state for the menu (Phase 9.5c): `null` = no sync yet, `undefined` = the optional read failed. */
  garminSync: GarminSyncSnapshot | null | undefined;
  garminImportCount: number;
  /** `archive_my_ended_seasons` was called (and succeeded) by this load. */
  archived: boolean;
}> {
  const client = requireSupabase();
  /** Sends `query` with the pinned token instead of whatever session supabase-js holds by then. */
  const pinned = <Q extends { setHeader(name: string, value: string): unknown }>(query: Q): Q => {
    query.setHeader("Authorization", authorization);
    return query;
  };
  const nextStage = () => { if (!stillCurrent()) throw new SessionChangedError(); };
  nextStage();
  // Phase 7.2d: only when due (first load of a sign-in or after a season boundary, see ./seasonArchive.ts).
  if (archiveEndedSeasons) {
    const { error: archiveError } = await pinned(client.rpc("archive_my_ended_seasons"));
    if (archiveError) throw archiveError;
    nextStage();
  }
  const now = new Date().toISOString();
  const [profile, activities, transactions, progress, seasonRow, seasonHistoryRows, nextSeasonRow, rewardCatalog, ownedRewards, statsQuery, garminImports, garminBookingStatus, garminSyncState] = await Promise.all([
    pinned(client.from("profiles").select("username, avatar_configuration").eq("id", userId).maybeSingle()),
    pinned(client.from("activities").select(ACTIVITY_VIEW_COLUMNS).eq("user_id", userId).order("activity_date", { ascending: false }).limit(100)),
    pinned(client.from("experience_transactions")
      .select(TRANSACTION_VIEW_COLUMNS)
      .eq("user_id", userId).order("created_at", { ascending: false }).limit(1000)),
    pinned(client.from("user_progress").select("total_exp").eq("user_id", userId).maybeSingle()),
    pinned(client.from("seasons").select("id, season_key, name, starts_at, ends_at")
      .lte("starts_at", now).gt("ends_at", now).order("starts_at", { ascending: false }).limit(1).maybeSingle()),
    pinned(client.from("season_history").select("season_key, season_name, starts_at, ends_at, season_exp, season_level, season_rank")
      .eq("user_id", userId).order("ends_at", { ascending: false }).limit(8)),
    pinned(client.from("seasons").select("name, starts_at, ends_at")
      .gt("starts_at", now).order("starts_at", { ascending: true }).limit(1).maybeSingle()),
    pinned(client.from("season_reward_catalog").select("reward_key, name, description, reward_type, milestone_exp")
      .eq("active", true).order("milestone_exp", { ascending: true })),
    pinned(client.from("user_cosmetic_rewards").select("reward_key, unlocked_at").eq("user_id", userId)),
    pinned(client.rpc("get_my_progression_stats")),
    pinned(client.from("garmin_activity_imports").select(GARMIN_TIMELINE_COLUMNS).eq("user_id", userId).order("started_at", { ascending: false }).limit(1000)),
    // Phase 9.4c.2 booking status (mode, change markers). Optional: before the migration these columns do not
    // exist, this request fails and the timeline simply shows no mode or change marker (no error for the user).
    pinned(client.from("garmin_activity_imports").select(GARMIN_BOOKING_STATUS_COLUMNS)
      .eq("user_id", userId).order("started_at", { ascending: false }).limit(1000)),
    // Phase 9.5c: the menu's Garmin line (connection, last successful sync). Own row only (RLS); optional, a
    // failure only hides the line's status and never blocks the profile.
    pinned(client.from("garmin_sync_state").select("last_successful_sync_at,last_error_code").eq("user_id", userId).maybeSingle()),
  ]);
  const error = profile.error ?? activities.error ?? transactions.error ?? progress.error ?? seasonRow.error
    ?? seasonHistoryRows.error ?? nextSeasonRow.error ?? rewardCatalog.error ?? ownedRewards.error ?? statsQuery.error ?? garminImports.error;
  if (error) throw error;

  const currentSeason = seasonRow.data;
  nextStage();
  const seasonProgressQuery = currentSeason
    ? await pinned(client.from("season_progress").select("season_exp")
        .eq("user_id", userId).eq("season_id", currentSeason.id).maybeSingle())
    : null;
  if (seasonProgressQuery?.error) throw seasonProgressQuery.error;

  // The select list is a runtime constant (JSON path alias), so supabase-js cannot infer the row type.
  const activityRows = (activities.data ?? []) as unknown as ActivityViewRow[];
  const transactionRows = (transactions.data ?? []) as DatabaseTransaction[];
  const xpByActivity = new Map<string, number>();
  for (const transaction of transactionRows) {
    if (transaction.activity_id) xpByActivity.set(transaction.activity_id, transaction.exp_amount);
  }
  const avatarConfig = (profile.data?.avatar_configuration ?? {}) as DatabaseAvatar;
  const avatar: Avatar = {
    name: profile.data?.username ?? "Adventurer",
    hair: avatarConfig.hair ?? "#b7f56a",
    skin: avatarConfig.skin ?? "#d89b73",
    outfit: avatarConfig.outfit ?? "#a893ff",
    heightCm: avatarConfig.heightCm,
    weightKg: avatarConfig.weightKg,
    birthDate: avatarConfig.birthDate,
    character: avatarConfig.character === "female" || avatarConfig.character === "male" ? avatarConfig.character : undefined,
  };
  const data: AppData = {
    avatar,
    activities: activityRows.map((item) => activityFromViewRow(item, xpByActivity.get(item.id) ?? 0)),
  };
  const bookingById = new Map(((garminBookingStatus.error ? [] : garminBookingStatus.data ?? []) as Array<Partial<GarminTimelineImport> & { provider_activity_id: string }>)
    .map((row) => [row.provider_activity_id, row]));
  const garminRows = ((garminImports.data ?? []) as GarminTimelineImport[]).map((row) => {
    const booking = bookingById.get(row.provider_activity_id);
    return booking ? { ...row, exp_award_mode: booking.exp_award_mode ?? null, provider_changed_at: booking.provider_changed_at ?? null,
      provider_change_fields: booking.provider_change_fields ?? null } : row;
  });
  const timelineActivities = buildActivityTimeline(data.activities, garminRows);
  const season: SeasonSnapshot | null = currentSeason
    ? {
        id: currentSeason.id,
        key: currentSeason.season_key,
        name: currentSeason.name,
        startsAt: currentSeason.starts_at,
        endsAt: currentSeason.ends_at,
        progress: seasonProgressForXp(Number(seasonProgressQuery?.data?.season_exp ?? 0)),
      }
    : null;
  const seasonHistory: ArchivedSeasonSnapshot[] = (seasonHistoryRows.data ?? []).map((item) => ({
    key: item.season_key,
    name: item.season_name,
    startsAt: item.starts_at,
    endsAt: item.ends_at,
    progress: seasonProgressForXp(Number(item.season_exp)),
  }));
  const ownership = new Map((ownedRewards.data ?? []).map((item) => [item.reward_key, item.unlocked_at]));
  const cosmeticRewards: CosmeticRewardSnapshot[] = (rewardCatalog.data ?? []).map((item) => ({
    key: item.reward_key,
    name: item.name,
    description: item.description,
    type: item.reward_type,
    milestoneXp: Number(item.milestone_exp),
    owned: ownership.has(item.reward_key),
    unlockedAt: ownership.get(item.reward_key),
  }));
  return {
    data,
    totalXp: Number(progress.data?.total_exp ?? 0),
    season,
    seasonHistory,
    scheduledSeason: nextSeasonRow.data ? {
      name: nextSeasonRow.data.name,
      startsAt: nextSeasonRow.data.starts_at,
      endsAt: nextSeasonRow.data.ends_at,
    } : null,
    recentTransactions: transactionRows.slice(0, 8).map((item) => ({
      id: item.id,
      activityId: item.activity_id,
      amount: item.exp_amount,
      type: item.transaction_type,
      createdAt: item.created_at,
    })),
    progressionStats: normalizeProgressionStats(statsQuery.data),
    cosmeticRewards,
    timelineActivities,
    garminSync: garminSyncState.error ? undefined : garminSyncState.data
      ? { lastSuccessfulSyncAt: garminSyncState.data.last_successful_sync_at ?? null, lastErrorCode: garminSyncState.data.last_error_code ?? null }
      : null,
    garminImportCount: garminRows.length,
    archived: archiveEndedSeasons,
  };
}

/** `authorization` pins the request to the account it is meant for (see src/state/sessionScope.ts). */
export async function saveCloudAvatar(userId: string, avatar: Avatar, authorization: string) {
  const { error } = await requireSupabase().from("profiles").update({
    username: avatar.name || "Adventurer",
    avatar_configuration: { hair: avatar.hair, skin: avatar.skin, outfit: avatar.outfit, heightCm: avatar.heightCm, weightKg: avatar.weightKg, birthDate: avatar.birthDate, character: avatar.character },
  }).eq("id", userId).setHeader("Authorization", authorization);
  if (error) throw error;
}

/** `authorization` pins the request to the account it is meant for (see src/state/sessionScope.ts). */
export async function recordCloudActivity(activity: Activity, authorization: string) {
  const { data, error } = await requireSupabase().functions.invoke("award-activity", {
    headers: { Authorization: authorization },
    body: {
      requestKey: activity.id,
      activity: {
        type: activity.type,
        date: activity.date,
        duration: activity.duration,
        distance: activity.distance,
        distanceMeters: (activity as Activity & { distanceMeters?: number }).distanceMeters,
        steps: activity.steps,
        calories: activity.calories,
        activeCalories: (activity as Activity & { activeCalories?: number }).activeCalories,
        reps: activity.reps,
        holdSeconds: (activity as Activity & { holdSeconds?: number }).holdSeconds,
        notes: activity.notes,
        source: activity.source,
        sourceKey: activity.sourceKey,
        exerciseSession: activity.exerciseSession,
        screenshotConfirmed: activity.validationStatus === "user_confirmed",
        noseCounterConfirmed: activity.source === "nose_counter" && activity.validationStatus === "user_confirmed",
        demo: activity.demo === true,
      },
    },
  });
  if (error) throw error;
  const result = data as {
    activity_id?: string;
    duplicate?: boolean;
    xp?: number;
    status?: string;
  } | null;
  if (!result?.activity_id) throw new Error("Supabase did not return the saved activity.");
  return {
    id: result.activity_id,
    xp: Number(result.xp ?? 0),
    duplicate: Boolean(result.duplicate),
    status: result.status ?? "pending",
  };
}

