import { formatShortDuration } from "../components/ActivityList";
import { ArrowUpRight, Check, Clock3, Flame, Heart, Zap } from "lucide-react";
import type { Activity } from "../../shared/domain/activity/activity.ts";
import { levelForXp } from "../../shared/domain/exp/level.ts";
import { highestHistoricalSeasonRank, type ProgressionStats, seasonCountdown, seasonRankProgress } from "../../shared/domain/exp/progressionStats.ts";
import { LevelCard } from "../components/LevelCard";
import { CpSubHeader } from "../components/cp/ui";
import { formatLocaleDate, formatLocaleNumber, formatMeasure, t, tFormat, type TranslationKey, tSafe } from "../i18n/i18n";
import type { ArchivedSeasonSnapshot, CosmeticRewardSnapshot, RecentExperienceTransaction, ScheduledSeasonSnapshot, SeasonSnapshot } from "../services/supabaseData";

export function ProgressPage({
  activities,
  totalXp,
  level,
  season,
  seasonHistory,
  scheduledSeason,
  recentTransactions,
  progressionStats,
  cosmeticRewards,
  cloudState,
}: {
  activities: Activity[];
  totalXp: number;
  level: ReturnType<typeof levelForXp>;
  season: SeasonSnapshot | null;
  seasonHistory: ArchivedSeasonSnapshot[];
  scheduledSeason: ScheduledSeasonSnapshot | null;
  recentTransactions: RecentExperienceTransaction[];
  progressionStats: ProgressionStats;
  cosmeticRewards: CosmeticRewardSnapshot[];
  cloudState: "local" | "loading" | "ready" | "error";
}) {
  const xpThisWeek = progressionStats.weeklyTrend.reduce((sum, point) => sum + point.xp, 0);
  const rankProgress = season ? seasonRankProgress(season.progress.totalXp) : null;
  const countdown = season ? seasonCountdown(season.endsAt) : scheduledSeason ? seasonCountdown(scheduledSeason.startsAt) : null;
  const highestRank = highestHistoricalSeasonRank(seasonHistory.map((item) => item.progress.rank));
  return (
    <>
      <CpSubHeader title={t("Progress & seasons")} eyebrow={t("YOUR PROGRESS")} detail={<><b>{t("Look how far you’ve come.")}</b> <span>{t("Consistency is the real superpower.")}</span></>} back="/menu" backLabel={t("Back to menu")} />
      <div className="progress-overview">
        <LevelCard totalXp={totalXp} level={level} />
        <div className="panel progress-total">
          <div className="eyebrow">{t("THIS WEEK")}</div>
          <div className="total-figure">
            +{xpThisWeek}
            <span> EXP</span>
          </div>
          <div className="trend-note">
            <ArrowUpRight size={15} /> {t("You're building a habit")}
          </div>
          <small>{t("Based on server-recorded activity rewards from the last 7 UTC days.")}</small>
        </div>
      </div>
      <section className="panel season-progression-card">
        <div>
          <div className="eyebrow">{t("CURRENT SEASON")}</div>
          {cloudState === "loading" && !season ? (
            <p>{t("Loading season progress…")}</p>
          ) : cloudState === "error" ? (
            <p>{t("Season progress could not be loaded. Try again after cloud sync recovers.")}</p>
          ) : season ? (
            <>
              <h2>{tSafe(season.name)}</h2>
              <p>{tFormat("Level {level} · {rank} · {exp} seasonal EXP", { level: season.progress.level, rank: tSafe(season.progress.rank), exp: formatLocaleNumber(season.progress.totalXp) })}</p>
              <div className="season-progress-track" aria-label={tFormat("{current} of {needed} EXP in current season level", { current: formatLocaleNumber(season.progress.currentXp), needed: formatLocaleNumber(season.progress.neededXp) })}>
                <i style={{ width: `${Math.min(100, (season.progress.currentXp / season.progress.neededXp) * 100)}%` }} />
              </div>
              <small>{season.progress.capped ? t("Season level cap reached") : tFormat("{current} / {needed} EXP to next season level", { current: formatLocaleNumber(season.progress.currentXp), needed: formatLocaleNumber(season.progress.neededXp) })}</small>
              {rankProgress && (
                <div className="season-rank-progress">
                  <div className="season-rank-copy">
                    <b>{tFormat("{rank} rank", { rank: tSafe(season.progress.rank) })}</b>
                    <span>{rankProgress.nextRank ? tFormat("{exp} EXP to {rank}", { exp: formatLocaleNumber(rankProgress.xpRemaining), rank: tSafe(rankProgress.nextRank) }) : t("Highest seasonal rank")}</span>
                  </div>
                  <div className="season-progress-track" aria-label={tFormat("{percent}% progress to next rank", { percent: formatLocaleNumber(rankProgress.progressPercent) })}>
                    <i style={{ width: `${rankProgress.progressPercent}%` }} />
                  </div>
                  <small>{rankProgress.nextRank ? `${formatLocaleNumber(season.progress.totalXp)} / ${formatLocaleNumber(rankProgress.nextRankXp)} EXP` : tFormat("{exp} seasonal EXP", { exp: formatLocaleNumber(season.progress.totalXp) })}</small>
                </div>
              )}
              <div className="season-countdown"><Clock3 size={14} />{countdown?.expired ? t("Season ended · history is preserved") : tFormat("{days}d {hours}h remaining", { days: countdown?.days ?? 0, hours: countdown?.hours ?? 0 })}</div>
              <p className="season-highest-rank">{t("Highest rank in previous seasons:")} <b>{tSafe(highestRank ?? t("None yet"))}</b></p>
            </>
          ) : scheduledSeason ? (
            <>
              <h2>{tSafe(scheduledSeason.name)}</h2>
              <p>{tFormat("Starts {date} · 12 weeks · UTC", { date: formatLocaleDate(scheduledSeason.startsAt) })}</p>
              <div className="season-countdown"><Clock3 size={14} />{tFormat("Starts in {days}d {hours}h", { days: countdown?.days ?? 0, hours: countdown?.hours ?? 0 })}</div>
            </>
          ) : (
            <p>{t("Season 01 – Find Your Rhythm is prepared but not activated. It will start after a start date is approved.")}</p>
          )}
        </div>
      </section>
      <div className="section-heading progress-section">
        <div><h2>{t("Activity statistics")}</h2><p>{t("Aggregated from your saved Supabase activity and EXP records.")}</p></div>
      </div>
      {cloudState === "loading" ? (
        <div className="panel progress-empty-state">{t("Loading your activity statistics…")}</div>
      ) : cloudState === "error" ? (
        <div className="panel progress-empty-state">{t("Activity statistics could not be loaded.")}</div>
      ) : cloudState === "local" ? (
        <div className="panel progress-empty-state">{t("Sign in to view statistics from your saved account.")}</div>
      ) : (
        <>
          <div className="progress-stat-grid">
            <ProgressStatCard label={t("Total activities")} value={formatLocaleNumber(progressionStats.totalActivities)} />
            <ProgressStatCard label={t("Running distance")} value={`${formatLocaleNumber(progressionStats.runningDistanceKm, { maximumFractionDigits: 1 })} km`} />
            <ProgressStatCard label={t("Measured running steps")} value={formatLocaleNumber(progressionStats.measuredRunningSteps)} />
            <ProgressStatCard label={t("Estimated running steps")} value={formatLocaleNumber(progressionStats.estimatedRunningSteps)} detail={t("Informational only · no walking EXP")} />
          </div>
          {progressionStats.totalActivities === 0 ? (
            <div className="panel progress-empty-state">{t("No activities yet. Confirm an activity import or log a real activity to start your statistics.")}</div>
          ) : (
            <>
              <div className="progress-trend-grid">
                <TrendCard title={t("Weekly activity trend")} subtitle={t("Last 7 days · UTC")} points={progressionStats.weeklyTrend} />
                <TrendCard title={t("Monthly activity trend")} subtitle={t("Last 6 months · UTC")} points={progressionStats.monthlyTrend} />
              </div>
              <section className="panel activity-exp-breakdown">
                <h3>{t("EXP by activity type")}</h3>
                {Object.entries(progressionStats.xpByActivityType).length ? (
                  Object.entries(progressionStats.xpByActivityType).sort((a, b) => b[1] - a[1]).map(([type, xp]) => (
                    <div className="activity-exp-row" key={type}><span>{t(type as TranslationKey)}</span><b>{formatLocaleNumber(xp)} EXP</b></div>
                  ))
                ) : <p>{t("No activity EXP transactions yet.")}</p>}
              </section>
              <section className="panel recent-progress-activities">
                <h3>{t("Recent activities")}</h3>
                {activities.slice(0, 5).map((activity) => (
                  <div className="activity-exp-row" key={activity.id}>
                    <span><b>{tSafe(activity.type)}</b><small>{formatLocaleDate(activity.date)}{activity.distance !== undefined ? ` · ${formatMeasure(activity.distance)} km` : ""}</small></span>
                    <b>{formatShortDuration(activity.duration)}</b>
                  </div>
                ))}
              </section>
            </>
          )}
        </>
      )}
      <div className="section-heading progress-section">
        <div><h2>{t("Cosmetic inventory")}</h2><p>{t("Season rewards you unlock remain in your account permanently.")}</p></div>
      </div>
      {cloudState === "loading" ? (
        <div className="panel progress-empty-state">{t("Loading your inventory…")}</div>
      ) : cloudState === "error" ? (
        <div className="panel progress-empty-state">{t("Your cosmetic inventory could not be loaded.")}</div>
      ) : cloudState === "local" ? (
        <div className="panel progress-empty-state">{t("Sign in to view your permanently owned rewards.")}</div>
      ) : cosmeticRewards.length ? (
        <div className="cosmetic-inventory-grid">
          {cosmeticRewards.map((reward) => {
            const progress = season ? Math.min(100, (season.progress.totalXp / Math.max(1, reward.milestoneXp)) * 100) : 0;
            return (
              <article className={`panel cosmetic-reward-card${reward.owned ? " owned" : ""}`} key={reward.key}>
                <span className="cosmetic-reward-type">{reward.type.replace("_", " ")}</span>
                <h3>{tSafe(reward.name)}</h3>
                <p>{tSafe(reward.description)}</p>
                <div className="cosmetic-reward-status">{reward.owned ? t("Permanently owned") : tFormat("Unlock at {xp} seasonal EXP", { xp: formatLocaleNumber(reward.milestoneXp) })}</div>
                {!reward.owned && <div className="season-progress-track"><i style={{ width: `${progress}%` }} /></div>}
                {reward.owned && reward.unlockedAt && <small>{tFormat("Unlocked {date}", { date: formatLocaleDate(reward.unlockedAt) })}</small>}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="panel progress-empty-state">{t("No cosmetic rewards are configured yet.")}</div>
      )}
      <div className="section-heading progress-section">
        <div>
          <h2>{t("Your milestones")}</h2>
          <p>{t("Progress isn't always loud. It's always yours.")}</p>
        </div>
      </div>
      <div className="milestones-grid">
        <Milestone
          icon={<Flame size={19} />}
          name={t("Finding a rhythm")}
          detail={t("Log activities on 5 different days")}
          progress={Math.min(cloudState === "ready" ? progressionStats.totalActivities : 0, 5)}
          max={5}
        />
        <Milestone
          icon={<Zap size={19} />}
          name={t("First 1,000 XP")}
          detail={t("Earn your first thousand experience")}
          progress={Math.min(totalXp, 1000)}
          max={1000}
        />
        <Milestone
          icon={<Heart size={19} />}
          name={t("Showing up")}
          detail={t("Complete 10 real-life activities")}
          progress={Math.min(cloudState === "ready" ? progressionStats.totalActivities : 0, 10)}
          max={10}
        />
      </div>
      <div className="section-heading progress-section">
        <div>
          <h2>{t("Recent EXP transactions")}</h2>
          <p>{t("Server-recorded rewards from your account.")}</p>
        </div>
      </div>
      {cloudState === "loading" ? (
        <div className="panel progress-empty-state">{t("Loading your EXP ledger…")}</div>
      ) : cloudState === "error" ? (
        <div className="panel progress-empty-state">{t("The EXP ledger could not be loaded. Check your connection and try again.")}</div>
      ) : recentTransactions.length ? (
        <div className="panel xp-transaction-list">
          {recentTransactions.map((transaction) => (
            <div className="xp-transaction-row" key={transaction.id}>
              <span className="xp-transaction-icon"><Zap size={16} /></span>
              <span className="xp-transaction-copy">
                <b>{transaction.type === "step_settlement" ? t("Daily steps") : t("Activity reward")}</b>
                <small>{formatLocaleDate(transaction.createdAt, { day: "numeric", month: "short", year: "numeric" })}</small>
              </span>
              <strong>+{formatLocaleNumber(transaction.amount)} EXP</strong>
            </div>
          ))}
        </div>
      ) : (
        <div className="panel progress-empty-state">{t("No EXP transactions yet. Eligible, confirmed activities will appear here.")}</div>
      )}
      <div className="section-heading progress-section">
        <div>
          <h2>{t("Season history")}</h2>
          <p>{t("Completed seasons are archived and never reset permanent EXP.")}</p>
        </div>
      </div>
      {seasonHistory.length ? (
        <div className="panel xp-transaction-list">
          {seasonHistory.map((item) => (
            <div className="xp-transaction-row" key={item.key}>
              <span className="xp-transaction-icon season-history-icon"><Flame size={16} /></span>
              <span className="xp-transaction-copy">
                <b>{item.name} · {item.progress.rank}</b>
                <small>{formatLocaleDate(item.startsAt)} – {formatLocaleDate(item.endsAt)}</small>
              </span>
              <strong>{`${formatLocaleNumber(item.progress.totalXp)} EXP · ${tFormat("Lvl {level}", { level: formatLocaleNumber(item.progress.level) })}`}</strong>
            </div>
          ))}
        </div>
      ) : (
        <div className="panel progress-empty-state">{t("No completed seasons to show yet.")}</div>
      )}
    </>
  );
}
function ProgressStatCard({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="panel progress-stat-card">
      <span>{label}</span>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </div>
  );
}

function TrendCard({ title, subtitle, points }: { title: string; subtitle: string; points: ProgressionStats["weeklyTrend"] }) {
  const maximum = Math.max(1, ...points.map((point) => point.activities));
  return (
    <section className="panel progress-trend-card">
      <div><h3>{title}</h3><small>{subtitle}</small></div>
      {points.length ? (
        <div className="progress-trend-bars">
          {points.map((point) => (
            <div className="progress-trend-point" key={point.period} title={`${point.activities} activities · ${point.xp} EXP`}>
              <span className="progress-trend-value">{point.activities || ""}</span>
              <div className="progress-trend-track"><i style={{ height: `${point.activities ? Math.max(6, (point.activities / maximum) * 100) : 3}%` }} /></div>
              <small>{point.period.length > 7 ? point.period.slice(5) : point.period.slice(5)}</small>
            </div>
          ))}
        </div>
      ) : <p>{t("No trend data yet.")}</p>}
    </section>
  );
}

function Milestone({
  icon,
  name,
  detail,
  progress,
  max,
}: {
  icon: React.ReactNode;
  name: string;
  detail: string;
  progress: number;
  max: number;
}) {
  return (
    <div className="panel milestone-card">
      <div className="milestone-icon">{icon}</div>
      <div className="milestone-copy">
        <b>{name}</b>
        <span>{detail}</span>
        <div className="milestone-track">
          <i style={{ width: `${(progress / max) * 100}%` }} />
        </div>
        <small>
          {formatLocaleNumber(progress)} / {formatLocaleNumber(max)}
        </small>
      </div>
      {progress >= max && (
        <div className="earned-check">
          <Check size={14} />
        </div>
      )}
    </div>
  );
}
