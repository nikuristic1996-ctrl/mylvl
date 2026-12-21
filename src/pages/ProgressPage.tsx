import { BarChart3, Check, Clock3, Flame, Heart, Trophy, Zap } from "lucide-react";
import type { Activity } from "../../shared/domain/activity/activity.ts";
import { levelForXp } from "../../shared/domain/exp/level.ts";
import { highestHistoricalSeasonRank, type ProgressionStats, seasonCountdown, seasonRankProgress } from "../../shared/domain/exp/progressionStats.ts";
import { LevelCard } from "../components/LevelCard";
import { CpProgress, CpSubHeader } from "../components/cp/ui";
import "../features/progress/progress.css";
import { formatLocaleDate, formatLocaleNumber, formatMeasure, t, tFormat, type TranslationKey, tSafe, formatShortDuration } from "../i18n/i18n";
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
  const statsReady = cloudState === "ready";
  return (
    <div className="progress-page">
      <CpSubHeader title={t("Progress & seasons")} back="/menu" backLabel={t("Back to menu")} />
      <LevelCard totalXp={totalXp} level={level} weekXp={statsReady ? xpThisWeek : null} />

      <section className="cp-card progress-section-card progress-season" aria-labelledby="progress-season-title">
        <div className="progress-card-head">
          <span className="progress-icon is-blue"><Trophy size={18} aria-hidden="true" /></span>
          <h3 id="progress-season-title">{t("Current season")}</h3>
          {season && <span className="progress-chip">{t("Seasonal EXP")}</span>}
        </div>
        {cloudState === "loading" && !season ? (
          <p className="progress-empty">{t("Loading season progress…")}</p>
        ) : cloudState === "error" ? (
          <p className="progress-empty">{t("Season progress could not be loaded. Try again after cloud sync recovers.")}</p>
        ) : season ? (
          <>
            <p className="progress-season-name">{tSafe(season.name)}</p>
            <p className="progress-muted">{tFormat("Level {level} · {rank} · {exp} seasonal EXP", { level: season.progress.level, rank: tSafe(season.progress.rank), exp: formatLocaleNumber(season.progress.totalXp) })}</p>
            <CpProgress value={season.progress.capped ? 1 : season.progress.currentXp} max={season.progress.capped ? 1 : season.progress.neededXp} striped={false} tone="mint" label={tFormat("{current} of {needed} EXP in current season level", { current: formatLocaleNumber(season.progress.currentXp), needed: formatLocaleNumber(season.progress.neededXp) })} />
            <p className="progress-small">{season.progress.capped ? t("Season level cap reached") : tFormat("{current} / {needed} EXP to next season level", { current: formatLocaleNumber(season.progress.currentXp), needed: formatLocaleNumber(season.progress.neededXp) })}</p>
            {rankProgress && (
              /* Phase 9.5h: rank progress bar restored (values from seasonRankProgress, unchanged). Solid, thinner track with
                 its own label so it reads apart from the striped permanent level bar. */
              <div className="progress-rank" data-testid="season-rank-progress">
                <div className="progress-rank-head">
                  <b>{tFormat("{rank} rank", { rank: tSafe(season.progress.rank) })}</b>
                  <span>{rankProgress.nextRank ? tFormat("{exp} EXP to {rank}", { exp: formatLocaleNumber(rankProgress.xpRemaining), rank: tSafe(rankProgress.nextRank) }) : t("Highest seasonal rank")}</span>
                </div>
                <CpProgress value={rankProgress.progressPercent} max={100} striped={false} tone="mint" label={tFormat("{percent}% progress to next rank", { percent: formatLocaleNumber(Math.round(rankProgress.progressPercent)) })} />
                <p className="progress-small">{rankProgress.nextRank
                  ? tFormat("{current} / {needed} seasonal EXP", { current: formatLocaleNumber(season.progress.totalXp), needed: formatLocaleNumber(rankProgress.nextRankXp) })
                  : tFormat("{exp} seasonal EXP", { exp: formatLocaleNumber(season.progress.totalXp) })}</p>
              </div>
            )}
            <dl className="progress-facts">
              <div><dt><Clock3 size={13} aria-hidden="true" /> {t("Season time")}</dt><dd>{countdown?.expired ? t("Season ended · history is preserved") : tFormat("{days}d {hours}h remaining", { days: countdown?.days ?? 0, hours: countdown?.hours ?? 0 })}</dd></div>
              <div><dt>{t("Highest rank in previous seasons:")}</dt><dd>{tSafe(highestRank ?? t("None yet"))}</dd></div>
            </dl>
            <p className="progress-note">{t("Seasonal EXP count for this season only; your permanent EXP is never reset.")}</p>
          </>
        ) : scheduledSeason ? (
          <>
            <p className="progress-season-name">{tSafe(scheduledSeason.name)}</p>
            <p className="progress-muted">{tFormat("Starts {date} · 12 weeks", { date: formatLocaleDate(scheduledSeason.startsAt) })}</p>
            <p className="progress-small"><Clock3 size={13} aria-hidden="true" /> {tFormat("Starts in {days}d {hours}h", { days: countdown?.days ?? 0, hours: countdown?.hours ?? 0 })}</p>
          </>
        ) : (
          <p className="progress-empty">{t("No season is active. Your permanent EXP keep counting.")}</p>
        )}
      </section>

      <section className="cp-card progress-section-card" aria-labelledby="progress-stats-title">
        <div className="progress-card-head">
          <span className="progress-icon is-mint"><BarChart3 size={18} aria-hidden="true" /></span>
          <h3 id="progress-stats-title">{t("Activity statistics")}</h3>
        </div>
        {cloudState === "loading" ? (
          <p className="progress-empty">{t("Loading your activity statistics…")}</p>
        ) : cloudState === "error" ? (
          <p className="progress-empty">{t("Activity statistics could not be loaded.")}</p>
        ) : cloudState === "local" ? (
          <p className="progress-empty">{t("Sign in to view statistics from your saved account.")}</p>
        ) : progressionStats.totalActivities === 0 ? (
          <p className="progress-empty">{t("No activities yet. Confirm an activity import or log a real activity to start your statistics.")}</p>
        ) : (
          <>
            <dl className="progress-stat-grid">
              <ProgressStat label={t("Total activities")} value={formatLocaleNumber(progressionStats.totalActivities)} />
              <ProgressStat label={t("Running distance")} value={`${formatLocaleNumber(progressionStats.runningDistanceKm, { maximumFractionDigits: 1 })} km`} />
              <ProgressStat label={t("Measured running steps")} value={formatLocaleNumber(progressionStats.measuredRunningSteps)} />
              <ProgressStat label={t("Estimated running steps")} value={formatLocaleNumber(progressionStats.estimatedRunningSteps)} detail={t("Informational only · no walking EXP")} />
            </dl>
            <div className="progress-trend-grid">
              <TrendChart title={t("Weekly activity trend")} subtitle={t("Last 7 days")} points={progressionStats.weeklyTrend} />
              <TrendChart title={t("Monthly activity trend")} subtitle={t("Last 6 months")} points={progressionStats.monthlyTrend} />
            </div>
          </>
        )}
      </section>

      {statsReady && progressionStats.totalActivities > 0 && (
        <div className="progress-two-col">
          <section className="cp-card progress-section-card" aria-labelledby="progress-type-title">
            <h3 id="progress-type-title">{t("EXP by activity type")}</h3>
            {Object.entries(progressionStats.xpByActivityType).length ? (
              <ul className="progress-list">
                {Object.entries(progressionStats.xpByActivityType).sort((a, b) => b[1] - a[1]).map(([type, xp]) => (
                  <li key={type}><span>{t(type as TranslationKey)}</span><b className="progress-exp">{formatLocaleNumber(xp)} EXP</b></li>
                ))}
              </ul>
            ) : <p className="progress-empty">{t("No activity EXP transactions yet.")}</p>}
          </section>
          <section className="cp-card progress-section-card" aria-labelledby="progress-recent-title">
            <h3 id="progress-recent-title">{t("Recent activities")}</h3>
            <ul className="progress-list">
              {activities.slice(0, 5).map((activity) => (
                <li key={activity.id}>
                  <span><b>{tSafe(activity.type)}</b><small>{formatLocaleDate(activity.date)}{activity.distance !== undefined ? ` · ${formatMeasure(activity.distance)} km` : ""}</small></span>
                  <b>{formatShortDuration(activity.duration)}</b>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      <section className="cp-card progress-section-card" aria-labelledby="progress-ledger-title">
        <div className="progress-card-head">
          <span className="progress-icon is-mint"><Zap size={18} aria-hidden="true" /></span>
          <h3 id="progress-ledger-title">{t("Recent EXP transactions")}</h3>
        </div>
        {cloudState === "loading" ? (
          <p className="progress-empty">{t("Loading your EXP ledger…")}</p>
        ) : cloudState === "error" ? (
          <p className="progress-empty">{t("The EXP ledger could not be loaded. Check your connection and try again.")}</p>
        ) : recentTransactions.length ? (
          <ul className="progress-list">
            {recentTransactions.map((transaction) => (
              <li key={transaction.id}>
                <span><b>{transaction.type === "step_settlement" ? t("Daily steps") : t("Activity reward")}</b><small>{formatLocaleDate(transaction.createdAt, { day: "numeric", month: "short", year: "numeric" })}</small></span>
                <b className="progress-exp">+{formatLocaleNumber(transaction.amount)} EXP</b>
              </li>
            ))}
          </ul>
        ) : (
          <p className="progress-empty">{t("No EXP transactions yet. Eligible, confirmed activities will appear here.")}</p>
        )}
      </section>

      <section className="cp-card progress-section-card" aria-labelledby="progress-milestones-title">
        <div className="progress-card-head">
          <span className="progress-icon is-coral"><Flame size={18} aria-hidden="true" /></span>
          <h3 id="progress-milestones-title">{t("Your milestones")}</h3>
        </div>
        <ul className="progress-milestones">
          <Milestone icon={<Flame size={16} />} name={t("Finding a rhythm")} detail={t("Log activities on 5 different days")} progress={Math.min(statsReady ? progressionStats.totalActivities : 0, 5)} max={5} />
          <Milestone icon={<Zap size={16} />} name={t("First 1,000 XP")} detail={t("Earn your first thousand experience")} progress={Math.min(totalXp, 1000)} max={1000} />
          <Milestone icon={<Heart size={16} />} name={t("Showing up")} detail={t("Complete 10 real-life activities")} progress={Math.min(statsReady ? progressionStats.totalActivities : 0, 10)} max={10} />
        </ul>
      </section>

      <section className="cp-card progress-section-card" aria-labelledby="progress-rewards-title">
        <h3 id="progress-rewards-title">{t("Cosmetic inventory")}</h3>
        {cloudState === "loading" ? (
          <p className="progress-empty">{t("Loading your inventory…")}</p>
        ) : cloudState === "error" ? (
          <p className="progress-empty">{t("Your cosmetic inventory could not be loaded.")}</p>
        ) : cloudState === "local" ? (
          <p className="progress-empty">{t("Sign in to view your permanently owned rewards.")}</p>
        ) : cosmeticRewards.length ? (
          <>
            <p className="progress-note">{t("Season rewards you unlock remain in your account permanently.")}</p>
            <div className="cosmetic-inventory-grid">
              {cosmeticRewards.map((reward) => {
                const progress = season ? Math.min(100, (season.progress.totalXp / Math.max(1, reward.milestoneXp)) * 100) : 0;
                return (
                  <article className={`cosmetic-reward-card${reward.owned ? " owned" : ""}`} key={reward.key}>
                    <span className="cosmetic-reward-type">{reward.type.replace("_", " ")}</span>
                    <h4>{tSafe(reward.name)}</h4>
                    <p>{tSafe(reward.description)}</p>
                    <div className="cosmetic-reward-status">{reward.owned ? t("Permanently owned") : tFormat("Unlock at {xp} seasonal EXP", { xp: formatLocaleNumber(reward.milestoneXp) })}</div>
                    {!reward.owned && <CpProgress value={progress} max={100} striped={false} label={tFormat("Unlock at {xp} seasonal EXP", { xp: formatLocaleNumber(reward.milestoneXp) })} />}
                    {reward.owned && reward.unlockedAt && <small>{tFormat("Unlocked {date}", { date: formatLocaleDate(reward.unlockedAt) })}</small>}
                  </article>
                );
              })}
            </div>
          </>
        ) : (
          <p className="progress-empty">{t("No cosmetic rewards are configured yet.")}</p>
        )}
      </section>

      <section className="cp-card progress-section-card" aria-labelledby="progress-history-title">
        <h3 id="progress-history-title">{t("Season history")}</h3>
        {seasonHistory.length ? (
          <ul className="progress-list">
            {seasonHistory.map((item) => (
              <li key={item.key}>
                <span><b>{tSafe(item.name)} · {tSafe(item.progress.rank)}</b><small>{formatLocaleDate(item.startsAt)} – {formatLocaleDate(item.endsAt)}</small></span>
                <b className="progress-exp">{`${formatLocaleNumber(item.progress.totalXp)} EXP · ${tFormat("Lvl {level}", { level: formatLocaleNumber(item.progress.level) })}`}</b>
              </li>
            ))}
          </ul>
        ) : (
          <p className="progress-empty">{t("No completed seasons to show yet.")}</p>
        )}
      </section>
    </div>
  );
}
function ProgressStat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="progress-stat">
      <dt>{label}</dt>
      <dd>{value}</dd>
      {detail && <small>{detail}</small>}
    </div>
  );
}

function TrendChart({ title, subtitle, points }: { title: string; subtitle: string; points: ProgressionStats["weeklyTrend"] }) {
  const maximum = Math.max(1, ...points.map((point) => point.activities));
  return (
    <figure className="progress-trend">
      <figcaption><b>{title}</b><small>{subtitle}</small></figcaption>
      {points.length ? (
        <div className="progress-trend-bars">
          {points.map((point) => (
            <div className="progress-trend-point" key={point.period} title={`${formatLocaleNumber(point.activities)} · ${formatLocaleNumber(point.xp)} EXP`}>
              <span className="progress-trend-value">{point.activities ? formatLocaleNumber(point.activities) : ""}</span>
              <div className="progress-trend-track"><i style={{ height: `${point.activities ? Math.max(6, (point.activities / maximum) * 100) : 3}%` }} /></div>
              <small>{point.period.slice(5)}</small>
            </div>
          ))}
        </div>
      ) : <p className="progress-empty">{t("No trend data yet.")}</p>}
    </figure>
  );
}

function Milestone({ icon, name, detail, progress, max }: { icon: React.ReactNode; name: string; detail: string; progress: number; max: number }) {
  const done = progress >= max;
  return (
    <li className={`progress-milestone${done ? " is-done" : ""}`}>
      <span className="progress-milestone-icon" aria-hidden="true">{done ? <Check size={16} /> : icon}</span>
      <span className="progress-milestone-copy">
        <b>{name}</b>
        <small>{detail}</small>
        <CpProgress value={progress} max={max} striped={false} tone={done ? "mint" : "coral"} label={`${name}: ${formatLocaleNumber(progress)} / ${formatLocaleNumber(max)}`} />
      </span>
      <span className="progress-milestone-count">{formatLocaleNumber(progress)} / {formatLocaleNumber(max)}</span>
    </li>
  );
}
