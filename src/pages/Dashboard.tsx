import { ArrowRight, Pencil, Zap } from "lucide-react";
import { Link } from "react-router-dom";
import type { Activity } from "../../shared/domain/activity/activity.ts";
import { levelForXp } from "../../shared/domain/exp/level.ts";
import { formatShortDuration } from "../components/ActivityList";
import { avatarCharacter, CharacterFigure } from "../components/cp/Character";
import { CoachPeki } from "../components/cp/CoachPeki";
import { CpCard, CpConceptBadge, CpProgress, CpSectionTitle, CpWeekDots, type WeekDot } from "../components/cp/ui";
import { formatActivityPace } from "../features/activities/activityFormat";
import { ACTIVITY_WEEK_TIME_ZONE, zurichNoon } from "../features/activities/activityWeek";
import { homeWeek, latestRun, runPaceSecondsPerKm, WEEKLY_GOAL_DAYS } from "../features/activities/homeSummary";
import { useHomePlanSummary } from "../hooks/useHomePlanSummary";
import { formatLocaleDate, formatLocaleNumber, formatMeasure, getActiveLocale, t, tFormat, tSafe } from "../i18n/i18n";
import type { AppData } from "../state/appData.ts";
import type { SessionScope } from "../state/sessionScope.ts";

const weekdayShort = (day: string) =>
  new Intl.DateTimeFormat(getActiveLocale() === "de-CH" ? "de-CH" : "en-GB", { weekday: "short", timeZone: ACTIVITY_WEEK_TIME_ZONE }).format(zurichNoon(day)).replace(/\.$/, "");

/**
 * Home (Phase 9.4a). Order: the avatar section (EXP and level bar above the figures, name and level below, embedded
 * in the page instead of a card), the latest real run (only when there is one), the next CP workout and this week.
 * Logging an activity lives on the activities page. The week strip follows the Zurich calendar week like the
 * activities page (homeSummary.ts); the weekly goal keeps its rule (active days out of five).
 */
export function Dashboard({
  data,
  timeline,
  totalXp,
  level,
  scope,
}: {
  data: AppData;
  /** The deduplicated activity timeline of the activities page (MYLVL plus unlinked Garmin entries). */
  timeline: Activity[];
  totalXp: number;
  level: ReturnType<typeof levelForXp>;
  scope: SessionScope;
}) {
  const week = homeWeek(data.activities);
  const weekKm = week.activities.reduce((sum, item) => sum + (item.distance ?? 0), 0);
  const weekXp = week.activities.reduce((sum, item) => sum + item.xp, 0);
  const todayXp = week.todayActivities.reduce((sum, item) => sum + item.xp, 0);
  const activeDays = Math.min(week.activeDays, 7);
  const dots: WeekDot[] = week.days.map(({ day, done, isToday }) => ({
    key: day,
    label: weekdayShort(day),
    state: done ? "done" : isToday ? "today" : "empty",
    title: `${formatLocaleDate(zurichNoon(day), { weekday: "long", day: "numeric", month: "long" })}: ${done ? t("activity logged") : isToday ? t("today") : t("no activity")}`,
  }));
  const nextLevel = level.level + 1;
  const remaining = Math.max(0, level.needed - level.current);
  const plan = useHomePlanSummary(scope);
  const next = plan.summary?.next ?? null;
  const name = data.avatar.name || t("Your avatar");
  const run = latestRun(timeline);
  return (
    <div className="cp-home">
      <section className="cp-home-avatar" data-home-section="avatar" aria-labelledby="home-avatar-name">
        <div className="cp-home-exp">
          <div className="cp-home-exp-head">
            <p className="cp-hero-total"><Zap size={16} aria-hidden="true" /> <b>{formatLocaleNumber(totalXp)}</b> {t("total EXP")}</p>
            <Link to="/progress" className="text-link">{t("View progress")} <ArrowRight size={13} /></Link>
          </div>
          <CpProgress value={level.current} max={level.needed} label={tFormat("{current} of {needed} EXP to level {level}", { current: formatLocaleNumber(level.current), needed: formatLocaleNumber(level.needed), level: formatLocaleNumber(nextLevel) })} />
          <div className="cp-progress-row">
            <span>{formatLocaleNumber(level.current)} / {formatLocaleNumber(level.needed)} EXP</span>
            <b className="cp-hero-remaining">{tFormat("{exp} EXP to level {level}", { exp: formatLocaleNumber(remaining), level: formatLocaleNumber(nextLevel) })}</b>
          </div>
        </div>
        <div className="cp-hero-stage">
          <CharacterFigure kind={avatarCharacter(data.avatar)} height={400} className="cp-hero-figure" alt={name} eager />
          <CoachPeki size={240} label={t("Coach Peki")} eager
            bubble={next ? tFormat("Ready for {load}?", { load: next.load || tSafe(next.title) }) : t("Let's move today!")} />
          <Link to="/avatar" className="cp-icon-button cp-hero-edit" aria-label={t("Edit avatar")}><Pencil size={17} /></Link>
        </div>
        <div className="cp-hero-name">
          <h1 id="home-avatar-name">{name}</h1>
          <span className="cp-pill">{tFormat("Lvl {level}", { level: formatLocaleNumber(level.level) })}</span>
        </div>
      </section>

      {run && <LastRun run={run} />}

      <CpCard aria-labelledby="home-next-title" data-testid="home-next-workout" data-home-section="next-training" className="cp-next-card">
        <CpSectionTitle id="home-next-title" title={t("Next training")} action={<Link to="/peki" className="text-link">{t("Open CP")} <ArrowRight size={13} /></Link>} />
        {plan.status === "signed-out" ? (
          <p className="cp-muted">{t("Sign in to see your CP training plan.")}</p>
        ) : plan.status === "loading" ? (
          <p className="cp-muted" role="status">{t("Loading your training plan…")}</p>
        ) : plan.status === "error" ? (
          <p className="cp-muted" role="alert">{t("Your training plan could not be loaded.")}</p>
        ) : !plan.summary ? (
          <p className="cp-muted">{t("No training plan yet. Coach Peki builds one with you in three steps.")}</p>
        ) : !next ? (
          <p className="cp-muted">{tFormat("No further workout planned for {event}.", { event: tSafe(plan.summary.eventName) })}</p>
        ) : (
          <div className="cp-next-row">
            <div className="cp-list-main">
              <b>{formatLocaleDate(next.date + "T12:00:00Z", { weekday: "short" })} · {next.title}</b>
              <small>{tSafe(plan.summary.eventName)} · {tFormat("Week {week} of {weeks}", { week: next.weekNumber, weeks: next.weekCount })}{next.phase ? ` · ${next.phase}` : ""}</small>
            </div>
            <Link to="/peki" className="cp-cta cp-next-cta">{tFormat("Let's go · {load}", { load: next.load || next.title })}</Link>
          </div>
        )}
      </CpCard>

      <CpCard className="cp-week-strip" aria-labelledby="home-week-title" data-testid="home-week" data-home-section="week">
        <div className="cp-week-strip-head">
          <h2 id="home-week-title">{t("This week")}</h2>
          <span className="cp-muted">{week.activities.length === 1 ? t("1 activity this week") : tFormat("{count} activities this week", { count: formatLocaleNumber(week.activities.length) })}</span>
        </div>
        <CpWeekDots days={dots} label={t("Active days this week")} />
        <dl className="cp-week-figures">
          <div><dt>{t("Distance")}</dt><dd>{`${formatMeasure(Math.round(weekKm * 10) / 10)} km`}</dd></div>
          <div><dt>{t("EXP this week")}</dt><dd className="is-mint">{`+${formatLocaleNumber(weekXp)}`}</dd></div>
          <div>
            <dt>{t("Weekly goal")}</dt>
            <dd data-testid="home-weekly-goal">
              <span aria-hidden="true">{`${formatLocaleNumber(activeDays)}/${formatLocaleNumber(WEEKLY_GOAL_DAYS)}`}</span>
              <span className="sr-only">{tFormat("{active} of {goal} active days", { active: formatLocaleNumber(activeDays), goal: formatLocaleNumber(WEEKLY_GOAL_DAYS) })}</span>
            </dd>
          </div>
        </dl>
        <CpProgress value={Math.min(activeDays, WEEKLY_GOAL_DAYS)} max={WEEKLY_GOAL_DAYS} label={t("Weekly goal")} />
        <p className="cp-week-today">
          {t("Today")}: <b>{`+${formatLocaleNumber(todayXp)} EXP`}</b> · {formatShortDuration(week.todayActivities.reduce((sum, item) => sum + item.duration, 0))} · {week.todayActivities.length === 1 ? t("1 activity logged") : tFormat("{count} activities logged", { count: formatLocaleNumber(week.todayActivities.length) })}
        </p>
        <div className="cp-progress-row cp-week-strip-foot">
          <small className="cp-muted">{activeDays >= WEEKLY_GOAL_DAYS ? t("Goal complete") : tFormat("{count} days to your goal", { count: formatLocaleNumber(WEEKLY_GOAL_DAYS - Math.min(activeDays, WEEKLY_GOAL_DAYS)) })}</small>
          <span className="cp-week-concept">{t("Daily challenge")} <CpConceptBadge /></span>
        </div>
      </CpCard>
    </div>
  );
}

/** The latest real run as one compact card: when, distance, time, pace and EXP. */
function LastRun({ run }: { run: Activity }) {
  const pace = runPaceSecondsPerKm(run);
  return (
    <CpCard className="cp-last-run" aria-labelledby="home-last-run-title" data-testid="home-last-run" data-home-section="last-run">
      <div className="cp-last-run-head">
        <h2 id="home-last-run-title">{t("Last run")}</h2>
        <span className="cp-muted">{formatLocaleDate(run.date, { weekday: "short", day: "numeric", month: "short" })}</span>
        <Link to="/activities" className="text-link">{t("See all")} <ArrowRight size={13} /></Link>
      </div>
      <dl className="cp-week-figures cp-last-run-figures">
        <div><dt>{t("Distance")}</dt><dd>{`${formatMeasure(Math.round((run.distance ?? 0) * 100) / 100)} km`}</dd></div>
        <div><dt>{t("Duration")}</dt><dd>{formatShortDuration(run.duration)}</dd></div>
        <div><dt>{t("Pace")}</dt><dd>{formatActivityPace(pace)}</dd></div>
        <div><dt>EXP</dt><dd className="is-mint">{`+${formatLocaleNumber(run.xp)}`}</dd></div>
      </dl>
    </CpCard>
  );
}
