import { ArrowRight, Footprints, Pencil, Plus, Zap } from "lucide-react";
import { Link } from "react-router-dom";
import { levelForXp } from "../../shared/domain/exp/level.ts";
import { ActivityList } from "../components/ActivityList";
import { AvatarFace } from "../components/AvatarFace";
import { CoachPeki } from "../components/cp/CoachPeki";
import { CpCard, CpConceptBadge, CpProgress, CpSectionTitle, CpStat, CpWeekDots, type WeekDot } from "../components/cp/ui";
import { activitiesInWeek, weekStart } from "../features/activities/activityWeek";
import { useHomePlanSummary } from "../hooks/useHomePlanSummary";
import { formatDurationClock, formatLocaleDate, formatLocaleNumber, formatMeasure, getActiveLocale, t, tFormat, tSafe } from "../i18n/i18n";
import type { AppData } from "../state/appData.ts";
import type { SessionScope } from "../state/sessionScope.ts";

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const weekdayShort = (date: Date) => new Intl.DateTimeFormat(getActiveLocale() === "de-CH" ? "de-CH" : "en-GB", { weekday: "short" }).format(date).replace(/\.$/, "");

/**
 * Home (Phase 8.2, Stitch "Home – Avatar & Coach Peki"): avatar with Coach Peki, level progress, real weekly
 * statistics from the saved activities, the next planned CP workout and the latest activities. Concepts that
 * do not exist yet (daily challenge, streaks, friends ranking, step goal) are labelled as such and show no
 * numbers.
 */
export function Dashboard({
  data,
  totalXp,
  level,
  onAdd,
  scope,
}: {
  data: AppData;
  totalXp: number;
  level: ReturnType<typeof levelForXp>;
  onAdd: () => void;
  scope: SessionScope;
}) {
  const now = new Date();
  const start = weekStart(now);
  const week = activitiesInWeek(data.activities, start);
  const weekKm = week.reduce((sum, item) => sum + (item.distance ?? 0), 0);
  const weekXp = week.reduce((sum, item) => sum + item.xp, 0);
  const todayItems = data.activities.filter((item) => sameDay(new Date(item.date), now));
  const todayXp = todayItems.reduce((sum, item) => sum + item.xp, 0);
  const activeDays = new Set(week.map((item) => new Date(item.date).toDateString())).size;
  const dots: WeekDot[] = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
    const done = week.some((item) => sameDay(new Date(item.date), day));
    const isToday = sameDay(day, now);
    return {
      key: day.toDateString(),
      label: weekdayShort(day),
      state: done ? "done" : isToday ? "today" : "empty",
      title: `${formatLocaleDate(day, { weekday: "long", day: "numeric", month: "long" })}: ${done ? t("activity logged") : isToday ? t("today") : t("no activity")}`,
    };
  });
  const nextLevel = level.level + 1;
  const remaining = Math.max(0, level.needed - level.current);
  const plan = useHomePlanSummary(scope);
  const next = plan.summary?.next ?? null;
  return (
    <div className="cp-home">
      <CpCard className="cp-hero" aria-labelledby="home-avatar-name">
        <div className="cp-hero-top">
          <div>
            <div className="cp-hero-name">
              <h1 id="home-avatar-name">{data.avatar.name || t("Your avatar")}</h1>
              <span className="cp-pill">{tFormat("Lvl {level}", { level: formatLocaleNumber(level.level) })}</span>
            </div>
            <div className="cp-hero-meta">
              <span><Zap size={14} /> {tFormat("{exp} total EXP", { exp: formatLocaleNumber(totalXp) })}</span>
              <span><Footprints size={14} /> {week.length === 1 ? t("1 activity this week") : tFormat("{count} activities this week", { count: formatLocaleNumber(week.length) })}</span>
            </div>
          </div>
          <Link to="/avatar" className="cp-icon-button" aria-label={t("Edit avatar")}><Pencil size={17} /></Link>
        </div>
        <div className="cp-hero-stage">
          <div className="cp-hero-avatar cp-avatar-idle"><AvatarFace avatar={data.avatar} /></div>
          <CoachPeki size={118} label={t("Coach Peki")} bubble={next ? tFormat("Ready for {load}?", { load: next.load || tSafe(next.title) }) : t("Let's move today!")} />
        </div>
        <div className="cp-progress-row">
          <span>{tFormat("Level {level} progress", { level: formatLocaleNumber(nextLevel) })}</span>
          <b>{formatLocaleNumber(level.current)} / {formatLocaleNumber(level.needed)} EXP</b>
        </div>
        <CpProgress value={level.current} max={level.needed} label={tFormat("{current} of {needed} EXP to level {level}", { current: formatLocaleNumber(level.current), needed: formatLocaleNumber(level.needed), level: formatLocaleNumber(nextLevel) })} />
        <div className="cp-progress-row">
          <small className="cp-muted">{tFormat("{exp} EXP to level {level}", { exp: formatLocaleNumber(remaining), level: formatLocaleNumber(nextLevel) })}</small>
          <Link to="/progress" className="text-link">{t("View progress")} <ArrowRight size={13} /></Link>
        </div>
      </CpCard>

      <div className="cp-stats" aria-label={t("This week")}>
        <CpStat label={t("Week")} value={`${formatMeasure(Math.round(weekKm * 10) / 10)} km`} tone="mint" />
        <CpStat label={t("Sessions")} value={formatLocaleNumber(week.length)} />
        <CpStat label={t("EXP this week")} value={`+${formatLocaleNumber(weekXp)}`} tone="mint" />
      </div>

      <div className="cp-home-columns">
        <CpCard aria-labelledby="home-week-title">
          <h2 id="home-week-title" className="sr-only">{t("This week")}</h2>
          <CpWeekDots days={dots} label={t("Active days this week")} />
          <div className="cp-progress-row">
            <span>{t("Weekly goal")}</span>
            <b>{tFormat("{active}/5 active days", { active: formatLocaleNumber(Math.min(activeDays, 7)) })}</b>
          </div>
          <CpProgress value={Math.min(activeDays, 5)} max={5} label={t("Weekly goal")} />
          <p className="cp-muted" style={{ margin: "6px 0 0", fontSize: 12 }}>{activeDays >= 5 ? t("Goal complete") : tFormat("{count} days to your goal", { count: formatLocaleNumber(5 - Math.min(activeDays, 5)) })}</p>
          <p className="cp-muted" style={{ margin: "10px 0 0", fontSize: 13 }}>
            {t("Today")}: {`+${formatLocaleNumber(todayXp)} EXP`} · {formatDurationClock(todayItems.reduce((sum, item) => sum + item.duration, 0), "00:00:00")} · {todayItems.length === 1 ? t("1 activity logged") : tFormat("{count} activities logged", { count: formatLocaleNumber(todayItems.length) })}
          </p>
          <div className="cp-progress-row" style={{ alignItems: "center" }}>
            <span>{t("Daily challenge")}</span>
            <CpConceptBadge />
          </div>
        </CpCard>

        <CpCard aria-labelledby="home-next-title" data-testid="home-next-workout">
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
            <>
              <div className="cp-list-row">
                <span className="cp-ring is-next" aria-hidden="true" />
                <div className="cp-list-main">
                  <b>{formatLocaleDate(next.date + "T12:00:00Z", { weekday: "short" })} · {next.title}</b>
                  <small>{tSafe(plan.summary.eventName)} · {tFormat("Week {week} of {weeks}", { week: next.weekNumber, weeks: next.weekCount })}{next.phase ? ` · ${next.phase}` : ""}</small>
                </div>
                <span className="cp-list-value" style={{ color: "var(--cp-secondary)" }}>{next.load}</span>
              </div>
              <Link to="/peki" className="cp-cta" style={{ marginTop: 12 }}>{tFormat("Let's go · {load}", { load: next.load || next.title })}</Link>
            </>
          )}
        </CpCard>
      </div>

      <CpSectionTitle title={t("Recent activity")} action={<Link to="/activities" className="text-link">{t("See all")} <ArrowRight size={13} /></Link>} />
      <ActivityList activities={data.activities.slice(0, 3)} />
      <button type="button" className="cp-cta is-mint" onClick={onAdd}><Plus size={18} /> {t("Log activity")}</button>
      <div className="cp-progress-row cp-muted" style={{ fontSize: 12 }}>
        <span>{t("Friends ranking, streaks and step goals")}</span>
        <CpConceptBadge />
      </div>
    </div>
  );
}
