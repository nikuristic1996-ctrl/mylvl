import { ArrowRight, Pencil, Plus, Zap } from "lucide-react";
import { Link } from "react-router-dom";
import { levelForXp } from "../../shared/domain/exp/level.ts";
import { ActivityList, formatShortDuration } from "../components/ActivityList";
import { avatarCharacter, CharacterFigure } from "../components/cp/Character";
import { CoachPeki } from "../components/cp/CoachPeki";
import { CpCard, CpConceptBadge, CpProgress, CpSectionTitle, CpWeekDots, type WeekDot } from "../components/cp/ui";
import { activitiesInWeek, weekStart } from "../features/activities/activityWeek";
import { useHomePlanSummary } from "../hooks/useHomePlanSummary";
import { formatLocaleDate, formatLocaleNumber, formatMeasure, getActiveLocale, t, tFormat, tSafe } from "../i18n/i18n";
import type { AppData } from "../state/appData.ts";
import type { SessionScope } from "../state/sessionScope.ts";

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const weekdayShort = (date: Date) => new Intl.DateTimeFormat(getActiveLocale() === "de-CH" ? "de-CH" : "en-GB", { weekday: "short" }).format(date).replace(/\.$/, "");

/**
 * Home (Phase 8.4a): the start page of a fitness RPG. The avatar and Coach Peki stand side by side as the
 * main visual; name, level, total EXP, the level bar and the EXP still missing sit right next to them. Below:
 * a compact week strip (real values only), the next planned CP workout and the latest three activities.
 * Concepts that do not exist yet (daily challenge) are labelled as such and show no numbers.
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
  const name = data.avatar.name || t("Your avatar");
  return (
    <div className="cp-home">
      <CpCard className="cp-hero" aria-labelledby="home-avatar-name">
        <div className="cp-hero-stage">
          <CharacterFigure kind={avatarCharacter(data.avatar)} height={300} className="cp-hero-figure" alt={name} eager />
          <CoachPeki size={236} label={t("Coach Peki")} eager
            bubble={next ? tFormat("Ready for {load}?", { load: next.load || tSafe(next.title) }) : t("Let's move today!")} />
          <Link to="/avatar" className="cp-icon-button cp-hero-edit" aria-label={t("Edit avatar")}><Pencil size={17} /></Link>
        </div>
        <div className="cp-hero-info">
          <div className="cp-hero-name">
            <h1 id="home-avatar-name">{name}</h1>
            <span className="cp-pill">{tFormat("Lvl {level}", { level: formatLocaleNumber(level.level) })}</span>
          </div>
          <p className="cp-hero-total"><Zap size={16} aria-hidden="true" /> <b>{formatLocaleNumber(totalXp)}</b> {t("total EXP")}</p>
          <CpProgress value={level.current} max={level.needed} label={tFormat("{current} of {needed} EXP to level {level}", { current: formatLocaleNumber(level.current), needed: formatLocaleNumber(level.needed), level: formatLocaleNumber(nextLevel) })} />
          <div className="cp-progress-row">
            <span>{formatLocaleNumber(level.current)} / {formatLocaleNumber(level.needed)} EXP</span>
            <b className="cp-hero-remaining">{tFormat("{exp} EXP to level {level}", { exp: formatLocaleNumber(remaining), level: formatLocaleNumber(nextLevel) })}</b>
          </div>
          <div className="cp-hero-actions">
            <button type="button" className="cp-cta is-mint" onClick={onAdd}><Plus size={18} /> {t("Log activity")}</button>
            <Link to="/progress" className="text-link">{t("View progress")} <ArrowRight size={13} /></Link>
          </div>
        </div>
      </CpCard>

      <CpCard className="cp-week-strip" aria-labelledby="home-week-title">
        <div className="cp-week-strip-head">
          <h2 id="home-week-title">{t("This week")}</h2>
          <span className="cp-muted">{week.length === 1 ? t("1 activity this week") : tFormat("{count} activities this week", { count: formatLocaleNumber(week.length) })}</span>
        </div>
        <CpWeekDots days={dots} label={t("Active days this week")} />
        <dl className="cp-week-figures">
          <div><dt>{t("Distance")}</dt><dd>{`${formatMeasure(Math.round(weekKm * 10) / 10)} km`}</dd></div>
          <div><dt>{t("EXP this week")}</dt><dd className="is-mint">{`+${formatLocaleNumber(weekXp)}`}</dd></div>
          <div><dt>{t("Weekly goal")}</dt><dd>{tFormat("{active}/5 active days", { active: formatLocaleNumber(Math.min(activeDays, 7)) })}</dd></div>
        </dl>
        <CpProgress value={Math.min(activeDays, 5)} max={5} label={t("Weekly goal")} />
        <p className="cp-week-today">
          {t("Today")}: <b>{`+${formatLocaleNumber(todayXp)} EXP`}</b> · {formatShortDuration(todayItems.reduce((sum, item) => sum + item.duration, 0))} · {todayItems.length === 1 ? t("1 activity logged") : tFormat("{count} activities logged", { count: formatLocaleNumber(todayItems.length) })}
        </p>
        <div className="cp-progress-row cp-week-strip-foot">
          <small className="cp-muted">{activeDays >= 5 ? t("Goal complete") : tFormat("{count} days to your goal", { count: formatLocaleNumber(5 - Math.min(activeDays, 5)) })}</small>
          <span className="cp-week-concept">{t("Daily challenge")} <CpConceptBadge /></span>
        </div>
      </CpCard>

      <CpCard aria-labelledby="home-next-title" data-testid="home-next-workout" className="cp-next-card">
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

      <section className="cp-home-recent" aria-labelledby="home-recent-title">
        <CpSectionTitle id="home-recent-title" title={t("Recent activity")} action={<Link to="/activities" className="text-link">{t("See all")} <ArrowRight size={13} /></Link>} />
        <ActivityList activities={data.activities.slice(0, 3)} compact />
      </section>
    </div>
  );
}
