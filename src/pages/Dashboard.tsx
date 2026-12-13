import { ArrowRight, Footprints, Plus, Target, Zap } from "lucide-react";
import { Link } from "react-router-dom";
import { levelForXp } from "../../shared/domain/exp/level.ts";
import { ActivityList } from "../components/ActivityList";
import { AvatarFace } from "../components/AvatarFace";
import { LevelCard } from "../components/LevelCard";
import { PageHeading } from "../components/PageHeading";
import { formatDurationClock, formatLocaleDate, formatLocaleNumber, getActiveLocale, t } from "../i18n/i18n";
import type { AppData } from "../state/appData.ts";

const weekdayInitials = () => Array.from({ length: 7 }, (_, index) => new Intl.DateTimeFormat(getActiveLocale() === "de-CH" ? "de-CH" : "en-GB", { weekday: "narrow", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, index + 1))));
const chartBars = [38, 64, 45, 80, 56, 93, 68];
export function Dashboard({
  data,
  totalXp,
  level,
  onAdd,
}: {
  data: AppData;
  totalXp: number;
  level: ReturnType<typeof levelForXp>;
  onAdd: () => void;
}) {
  const today = new Date().toDateString();
  const todayLabel = formatLocaleDate(new Date(), { weekday: "long", month: "long", day: "numeric" }).toUpperCase();
  const todayItems = data.activities.filter(
    (item) => new Date(item.date).toDateString() === today,
  );
  const todayXp = todayItems.reduce((sum, item) => sum + item.xp, 0);
  const activeDays = new Set(
    data.activities
      .filter(
        (item) => Date.now() - new Date(item.date).getTime() < 7 * 86400000,
      )
      .map((item) => new Date(item.date).getDay()),
  ).size;
  return (
    <>
      <PageHeading
        eyebrow={todayLabel}
        title={
          <>
            {t("A little better,")}
            <br className="mobile-break" /> {t("every day")}
            <span className="heading-period">.</span>
          </>
        }
        detail={t("Your real life is your greatest adventure.")}
        action={
          <button className="primary-button" onClick={onAdd}>
            <Plus size={17} /> {t("Log activity")}
          </button>
        }
      />
      <div className="dashboard-grid">
        <div className="dashboard-main">
          <section className="welcome-card">
            <div className="welcome-copy">
              <div className="online-label">
                <span /> {t("YOUR ADVENTURE IS IN PROGRESS")}
              </div>
              <h2>
                {t("Hey,")} {data.avatar.name}
                <span className="wave">✳</span>
              </h2>
              <p>{t("Show up for yourself today. The rest follows.")}</p>
              <Link className="text-link" to="/avatar">
                {t("View your avatar")} <ArrowRight size={15} />
              </Link>
            </div>
            <div className="welcome-avatar">
              <div className="avatar-orbit orbit-one" />
              <div className="avatar-orbit orbit-two" />
              <AvatarFace avatar={data.avatar} />
              <div className="level-float">
                <span>{t("LEVEL")}</span>
                <b>{level.level}</b>
              </div>
              <div className="sparkle-float">✦</div>
            </div>
            <div className="welcome-glow" />
          </section>
          <div className="section-heading">
            <div>
              <h2>{t("Today at a glance")}</h2>
              <p>{t("Small wins, big momentum.")}</p>
            </div>
            <span className="muted-date">{t("TODAY")}</span>
          </div>
          <div className="stats-grid">
            <StatCard
              icon={<Zap size={16} />}
              label={t("XP earned")}
              value={`+${todayXp}`}
              suffix="XP"
              note={todayXp > 0 ? t("Keep that momentum") : t("Start with one move")}
              accent="lime"
            />
            <StatCard
              icon={<Footprints size={16} />}
              label={t("Active minutes")}
              value={formatDurationClock(todayItems.reduce((s, a) => s + a.duration, 0), "00:00:00")}
              suffix=""
              note={t("{count} activities logged").replace("{count}", String(todayItems.length))}
              accent="purple"
            />
            <StatCard
              icon={<Target size={16} />}
              label={t("Weekly goal")}
              value={`${activeDays}/5`}
              suffix={t("days")}
              note={
                activeDays >= 5
                  ? t("Goal complete")
                  : t("{count} days to your goal").replace("{count}", formatLocaleNumber(5 - Math.min(activeDays, 5)))
              }
              accent="blue"
            />
          </div>
          <div className="section-heading activity-section-title">
            <div>
              <h2>{t("Recent activity")}</h2>
              <p>{t("Your effort, all in one place.")}</p>
            </div>
            <Link to="/activities" className="subtle-link">
              {t("See all")} <ArrowRight size={14} />
            </Link>
          </div>
          <ActivityList activities={data.activities.slice(0, 3)} />
        </div>
        <aside className="dashboard-side">
          <LevelCard totalXp={totalXp} level={level} />
          <section className="panel week-card">
            <div className="card-heading">
              <div>
                <div className="eyebrow">{t("YOUR CONSISTENCY")}</div>
                <h3>{t("This week")}</h3>
              </div>
              <button className="dots-button" aria-label={t("More options")}>
                ···
              </button>
            </div>
            <div className="week-chart">
              {chartBars.map((height, i) => (
                <div className="week-day" key={i}>
                  <div className="week-bar-track">
                    <span
                      className={i === 3 ? "today-bar" : ""}
                      style={{ height: `${height}%` }}
                    />
                  </div>
                  <small>{weekdayInitials()[i]}</small>
                </div>
              ))}
            </div>
            <div className="week-legend">
              <span>
                <i /> {t("Active")}
              </span>
              <b>{activeDays} {t("active days")}</b>
            </div>
          </section>
          <section className="quote-card">
            <span className="quote-mark">“</span>
            <p>
              {t("We are what we repeatedly do. Excellence, then, is not an act, but a habit.")}
            </p>
            <span className="quote-credit">
              {t("ARISTOTLE")} <i />
            </span>
          </section>
        </aside>
      </div>
    </>
  );
}
function StatCard({
  icon,
  label,
  value,
  suffix,
  note,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  suffix: string;
  note: string;
  accent: string;
}) {
  return (
    <div className="panel stat-card">
      <div className={`stat-icon ${accent}`}>{icon}</div>
      <span className="stat-label">{label}</span>
      <div className="stat-value">
        {value}
        <span>{suffix}</span>
      </div>
      <small>{note}</small>
    </div>
  );
}
