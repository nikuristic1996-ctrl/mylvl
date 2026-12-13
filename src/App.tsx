import { useEffect, useReducer, useRef, useState, type FormEvent } from "react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import {
  Activity as ActivityIcon,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Bike,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  Copy,
  Download,
  Dumbbell,
  Flame,
  Footprints,
  Heart,
  Home,
  ImagePlus,
  Leaf,
  ListFilter,
  Menu,
  Plus,
  Settings,
  Shield,
  Sparkles,
  Target,
  TrendingUp,
  Upload,
  Waves,
  X,
  Zap,
} from "lucide-react";
import type { Activity, ActivityType } from "../shared/domain/activity/activity.ts";
import { levelForXp } from "../shared/domain/exp/level.ts";
import { loadData, saveData, type AppData, type Avatar } from "./state/appData.ts";
import { calculateActivityXp, type ActivityType as EngineActivityType } from "../shared/domain/exp/gameEngine.ts";
import { supabase } from "./services/supabase";
import { t, tSafe, tFormat, formatLocaleDate, formatLocaleNumber, formatMeasure, formatDurationClock, getActiveLocale, localizeOcrMessage, type TranslationKey } from "./i18n/i18n";
import { useLanguage } from "./i18n/i18nProvider";
import { OcrCancelledError, fingerprintScreenshot, findPossibleScreenshotDuplicate, parseLocalizedNumber, recognizeScreenshot, screenshotFileError, type ScreenshotDraft, type ScreenshotParseReport, type ScreenshotOcrDiagnostics } from "./features/import/screenshotOcr";
import { estimateRunningSteps } from "../shared/domain/activity/stepEstimation.ts";
import { canSaveReviewedImport, importReviewReducer, initialImportReviewState, isReviewConfirmed, reviewFieldsNeedingConfirmation, type ReviewedValues } from "./features/import/importReview";
import { ExerciseCamera } from "./features/camera/ExerciseCamera";
import { NoseCounter } from "./features/camera/NoseCounter";
import { PekiPage } from "./features/peki/PekiPage";
import { monotonicPercent, ocrProgressDisplay } from "./features/import/ocrProgress";
import { GarminSettingsCard } from "./features/garmin/GarminSettingsCard";
import { EMPTY_PROGRESSION_STATS, highestHistoricalSeasonRank, normalizeProgressionStats, seasonCountdown, seasonRankProgress, type ProgressionStats } from "../shared/domain/exp/progressionStats.ts";
import {
  loadCloudData,
  recordCloudActivity,
  saveCloudAvatar,
  type ArchivedSeasonSnapshot,
  type CosmeticRewardSnapshot,
  type RecentExperienceTransaction,
  type ScheduledSeasonSnapshot,
  type SeasonSnapshot,
} from "./services/supabaseData";

// Labels are typed translation keys, so a label missing from the catalogs fails the type check.
const nav: Array<{ to: string; label: TranslationKey; icon: typeof Home }> = [
  { to: "/", label: "Overview", icon: Home },
  { to: "/avatar", label: "Avatar", icon: Sparkles },
  { to: "/activities", label: "Activities", icon: ActivityIcon },
  { to: "/peki", label: "PEKI", icon: Heart },
  { to: "/progress", label: "Progress", icon: TrendingUp },
  { to: "/import", label: "Import", icon: Upload },
  { to: "/settings", label: "Settings", icon: Settings },
];
const mobileNav: Array<{ to: string; label: TranslationKey; icon: typeof Home }> = [
  { to: "/", label: "Home", icon: Home },
  { to: "/avatar", label: "Avatar", icon: Sparkles },
  { to: "/activities", label: "Activity", icon: ActivityIcon },
  { to: "/peki", label: "PEKI", icon: Heart },
  { to: "/import", label: "Import", icon: Upload },
  { to: "/settings", label: "Profile", icon: Menu },
];
const activityTypes: ActivityType[] = [
  "Walking",
  "Running",
  "Strength",
  "Bodyweight",
  "Yoga",
  "Pilates",
  "Cycling",
  "Swimming",
  "Other",
];
const engineActivityType: Partial<Record<ActivityType, EngineActivityType>> = {
  Walking: "walking",
  Running: "running",
  Cycling: "cycling",
  Swimming: "swimming",
  Strength: "strength",
  Yoga: "yoga",
  Pilates: "pilates",
  "Push-ups": "pushups",
  Squats: "squats",
  "Sit-ups": "situps",
  Plank: "plank",
  "Pull-ups": "pullups",
};
function activityXpPreview({
  type,
  duration,
  distance,
  steps,
  repetitions,
  holdSeconds,
  activeCalories,
  source,
  confirmed,
  demo,
}: {
  type: ActivityType;
  duration: number;
  distance?: number;
  steps?: number;
  repetitions?: number;
  holdSeconds?: number;
  activeCalories?: number;
  source: "manual" | "screenshot";
  confirmed?: boolean;
  demo?: boolean;
}) {
  const ruleType = engineActivityType[type];
  if (!ruleType) return 0;
  return calculateActivityXp({
    type: ruleType,
    source,
    demo,
    screenshotConfirmed: confirmed,
    recordedSession: source === "manual" ? false : undefined,
    dailyStepsReconciled: false,
    metrics: {
      durationMinutes: duration,
      distanceKm: distance,
      steps,
      repetitions,
      holdSeconds,
      activeCalories,
    },
  }).xp;
}
const weekdayInitials = () => Array.from({ length: 7 }, (_, index) => new Intl.DateTimeFormat(getActiveLocale() === "de-CH" ? "de-CH" : "en-GB", { weekday: "narrow", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, index + 1))));
const chartBars = [38, 64, 45, 80, 56, 93, 68];

type AppInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export default function App() {
  useLanguage();
  const [data, setData] = useState<AppData>(loadData);
  const [timelineActivities, setTimelineActivities] = useState<Activity[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [cloudTotalXp, setCloudTotalXp] = useState<number | null>(null);
  const [cloudSeason, setCloudSeason] = useState<SeasonSnapshot | null>(null);
  const [seasonHistory, setSeasonHistory] = useState<ArchivedSeasonSnapshot[]>([]);
  const [recentTransactions, setRecentTransactions] = useState<RecentExperienceTransaction[]>([]);
  const [scheduledSeason, setScheduledSeason] = useState<ScheduledSeasonSnapshot | null>(null);
  const [progressionStats, setProgressionStats] = useState<ProgressionStats>(EMPTY_PROGRESSION_STATS);
  const [cosmeticRewards, setCosmeticRewards] = useState<CosmeticRewardSnapshot[]>([]);
  const [cloudState, setCloudState] = useState<
    "local" | "loading" | "ready" | "error"
  >(supabase ? "loading" : "local");
  const [showAdd, setShowAdd] = useState(false);
  const [toast, setToast] = useState("");
  const [installPrompt, setInstallPrompt] =
    useState<AppInstallPromptEvent | null>(null);
  const [appInstalled, setAppInstalled] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const location = useLocation();
  const userId = session?.user.id ?? null;
  const userEmail = session?.user.email ?? null;
  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setAppInstalled(standalone);

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as AppInstallPromptEvent);
    };
    const handleInstalled = () => {
      setAppInstalled(true);
      setInstallPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);
  useEffect(() => {
    const showUpdate = () => setUpdateAvailable(true);
    const hideUpdate = () => setUpdateAvailable(false);
    window.addEventListener("mylvl:pwa-update-ready", showUpdate);
    window.addEventListener("mylvl:pwa-update-applied", hideUpdate);
    return () => {
      window.removeEventListener("mylvl:pwa-update-ready", showUpdate);
      window.removeEventListener("mylvl:pwa-update-applied", hideUpdate);
    };
  }, []);
  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getSession().then(({ data: authData }) => {
      if (active) setSession(authData.session);
    });
    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        setSession(nextSession);
      },
    );
    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);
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
        setToast(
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
        setData(snapshot.data);
        setTimelineActivities(snapshot.timelineActivities);
        setCloudTotalXp(snapshot.totalXp);
        setCloudSeason(snapshot.season);
        setSeasonHistory(snapshot.seasonHistory);
        setRecentTransactions(snapshot.recentTransactions);
        setScheduledSeason(snapshot.scheduledSeason);
        setProgressionStats(snapshot.progressionStats);
        setCosmeticRewards(snapshot.cosmeticRewards);
        setCloudState("ready");
      }).catch(() => {
        if (active) setToast(t("Cloud activity refresh failed. Reload the page to try again."));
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
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 3200);
    return () => clearTimeout(timer);
  }, [toast]);
  const totalXp = session
    ? cloudTotalXp ?? 0
    : data.activities.reduce((sum, item) => sum + item.xp, 0) + 1240;
  const level = levelForXp(totalXp);
  const addActivity = async (activity: Activity) => {
    if (session && cloudState !== "ready") {
      setToast(t("Wait until your cloud profile finishes loading."));
      return false;
    }
    if (
      activity.sourceKey &&
      data.activities.some((item) => item.sourceKey === activity.sourceKey)
    ) {
      setToast(t("This activity was already imported."));
      return false;
    }
    let savedActivity = activity;
    if (session && supabase) {
      try {
        const result = await recordCloudActivity(activity);
        if (result.duplicate && !(activity.source === "camera" && result.status === "awarded")) {
          setToast(t("This activity was already imported."));
          return false;
        }
        const refreshed = await loadCloudData(session.user.id);
        setData(refreshed.data);
        setTimelineActivities(refreshed.timelineActivities);
        setCloudTotalXp(refreshed.totalXp);
        setCloudSeason(refreshed.season);
        setSeasonHistory(refreshed.seasonHistory);
        setRecentTransactions(refreshed.recentTransactions);
        setScheduledSeason(refreshed.scheduledSeason);
        setProgressionStats(refreshed.progressionStats);
        setCosmeticRewards(refreshed.cosmeticRewards);
        setToast(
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
        setToast(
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
    setToast(
      savedActivity.xp > 0
        ? tFormat("+{xp} demo EXP · local to this device", { xp: formatLocaleNumber(savedActivity.xp) })
        : t("Activity saved locally without EXP."),
    );
    return true;
  };
  const updateAvatar = async (avatar: Avatar) => {
    if (session && cloudState !== "ready") {
      setToast(t("Wait until your cloud profile finishes loading."));
      return;
    }
    if (session) {
      try {
        await saveCloudAvatar(session.user.id, avatar);
      } catch (error) {
        setToast(
          error instanceof Error
            ? tFormat("Could not save avatar: {message}", { message: tSafe(error.message) })
            : t("Could not save avatar."),
        );
        return;
      }
    }
    setData((current) => ({ ...current, avatar }));
    setToast(
      session
        ? t("Avatar saved to your account.")
        : t("Avatar saved on this device."),
    );
  };
  const pageTitle =
    nav.find((item) => item.to === location.pathname)?.label ?? "Overview";
  return (
    <div className="app-shell">
      {updateAvailable && (
        <div className="pwa-update-banner" role="status" aria-live="polite">
          <span>{t("A new MYLVL version is available.")}</span>
          <button type="button" onClick={() => window.dispatchEvent(new Event("mylvl:pwa-update-apply"))}>{t("Update")}</button>
          <button type="button" className="pwa-update-dismiss" aria-label={t("Dismiss update notice")} onClick={() => setUpdateAvailable(false)}><X size={16} /></button>
        </div>
      )}
      <aside className="sidebar">
        <Link to="/" className="brand">
          <span className="brand-mark">
            <span />
          </span>
          <span>
            mylvl<span className="brand-period">.</span>
          </span>
        </Link>
        <div className="workspace-label">{t("YOUR SPACE")}</div>
        <nav className="side-nav">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                `nav-link${isActive ? " active" : ""}`
              }
            >
              <item.icon size={18} strokeWidth={1.8} />
              <span>{t(item.label)}</span>
              {item.to === "/progress" && <i className="nav-dot" />}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="season-card">
            <div className="season-icon">
              <Zap size={16} fill="currentColor" />
            </div>
            <div>
              <b>{cloudSeason?.name ? tSafe(cloudSeason.name) : t("No season scheduled")}</b>
              <span>
                {cloudSeason
                  ? tFormat("Level {level} · {rank}", { level: cloudSeason.progress.level, rank: tSafe(cloudSeason.progress.rank) })
                  : session && cloudState === "loading"
                    ? t("Loading season progress")
                    : t("Waiting for a season schedule")}
              </span>
            </div>
            <ChevronRight size={16} />
          </div>
          <button
            className="profile-mini"
            onClick={() => window.location.assign("/settings")}
          >
            <AvatarFace avatar={data.avatar} small />
            <span>
              <b>{data.avatar.name}</b>
              <small>{tFormat("Level {level} adventurer", { level: level.level })}</small>
            </span>
            <ChevronDown size={15} />
          </button>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div className="mobile-brand">
            <span className="brand-mark">
              <span />
            </span>
            mylvl<span className="brand-period">.</span>
          </div>
          <div className="breadcrumb">
            <span>{t("My space")}</span>
            <ChevronRight size={14} />
            {pageTitle}
          </div>
          <div className="top-actions">
            <div className="streak-chip">
              <Flame size={15} fill="currentColor" /> <b>4</b>
              <span>{t("day streak")}</span>
            </div>
            <button aria-label={t("Notifications")} className="icon-button">
              <Bell size={18} />
              <i />
            </button>
            <button aria-label={t("Help")} className="icon-button help-button">
              <CircleHelp size={18} />
            </button>
            <AvatarFace avatar={data.avatar} small />
          </div>
        </header>
        <div className="content-wrap">
          <Routes>
            <Route
              path="/"
              element={
                <Dashboard
                  data={data}
                  totalXp={totalXp}
                  level={level}
                  onAdd={() => setShowAdd(true)}
                />
              }
            />
            <Route
              path="/avatar"
              element={
                <AvatarPage
                  avatar={data.avatar}
                  totalXp={totalXp}
                  level={level}
                  update={updateAvatar}
                />
              }
            />
            <Route
              path="/activities"
              element={
                <ActivitiesPage
                  activities={session ? timelineActivities : data.activities}
                  cloudState={cloudState}
                  onAdd={() => setShowAdd(true)}
                />
              }
            />
            <Route
              path="/progress"
              element={
                <ProgressPage
                  activities={data.activities}
                  totalXp={totalXp}
                  level={level}
                  season={cloudSeason}
                  seasonHistory={seasonHistory}
                  scheduledSeason={scheduledSeason}
                  recentTransactions={recentTransactions}
                  progressionStats={progressionStats}
                  cosmeticRewards={cosmeticRewards}
                  cloudState={cloudState}
                />
              }
            />
            <Route
              path="/import"
              element={<ImportPage addActivity={addActivity} userId={userId} activities={data.activities} heightCm={data.avatar.heightCm} />}
            />
            <Route path="/peki" element={<PekiPage session={session} activities={timelineActivities} />} />
            <Route
              path="/settings"
              element={
                <SettingsPage
                  session={session}
                  cloudState={cloudState}
                  installPrompt={installPrompt}
                  appInstalled={appInstalled}
                  onInstallPromptConsumed={() => setInstallPrompt(null)}
                />
              }
            />
            <Route
              path="*"
              element={
                <Dashboard
                  data={data}
                  totalXp={totalXp}
                  level={level}
                  onAdd={() => setShowAdd(true)}
                />
              }
            />
          </Routes>
        </div>
      </main>
      <nav className="mobile-nav">
        {mobileNav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            className={({ isActive }) =>
              `mobile-nav-link${isActive ? " active" : ""}`
            }
          >
            <item.icon size={19} />
            <span>{t(item.label)}</span>
          </NavLink>
        ))}
      </nav>
      {showAdd && (
        <ActivityModal
          onClose={() => setShowAdd(false)}
          cameraAvailable={Boolean(session && supabase)}
          onSave={(activity) => addActivity(activity).then((saved) => {
            if (saved) setShowAdd(false);
            return saved;
          })}
        />
      )}
      {toast && (
        <div className="toast">
          <span className="toast-check">
            <Check size={15} />
          </span>
          {tSafe(toast)}
          <button onClick={() => setToast("")} aria-label={t("Dismiss")}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

function AvatarFace({
  avatar,
  small = false,
}: {
  avatar: Avatar;
  small?: boolean;
}) {
  return (
    <div
      className={`avatar-face${small ? " avatar-small" : ""}`}
      style={
        {
          "--hair": avatar.hair,
          "--skin": avatar.skin,
          "--outfit": avatar.outfit,
        } as React.CSSProperties
      }
    >
      <div className="avatar-hair" />
      <div className="avatar-ear ear-left" />
      <div className="avatar-ear ear-right" />
      <div className="avatar-head">
        <i className="eye left-eye" />
        <i className="eye right-eye" />
        <i className="smile" />
      </div>
      <div className="avatar-neck" />
      <div className="avatar-body" />
    </div>
  );
}
function PageHeading({
  eyebrow,
  title,
  detail,
  action,
}: {
  eyebrow: string;
  title: React.ReactNode;
  detail: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{detail}</p>
      </div>
      {action}
    </div>
  );
}
function LevelCard({
  totalXp,
  level,
}: {
  totalXp: number;
  level: ReturnType<typeof levelForXp>;
}) {
  const progress = (level.current / level.needed) * 100;
  return (
    <section className="panel level-card">
      <div className="level-top">
        <div>
          <div className="eyebrow">{t("YOUR JOURNEY")}</div>
          <h2>
            {t("Level")} <strong>{level.level}</strong>
          </h2>
          <p>{t("Every move adds up. Keep going.")}</p>
        </div>
        <div className="level-badge">
          <span>{t("LVL")}</span>
          <b>{level.level}</b>
        </div>
      </div>
      <div className="xp-labels">
        <span>
          <b>{formatLocaleNumber(level.current)}</b> XP
        </span>
        <span>
          {formatLocaleNumber(level.needed)} {t("XP to level {level}").replace("{level}", String(level.level + 1))}
        </span>
      </div>
      <div className="xp-track">
        <span style={{ width: `${Math.max(4, progress)}%` }} />
      </div>
      <div className="xp-foot">
        <span>
          <Zap size={14} fill="currentColor" /> {formatLocaleNumber(totalXp)} {t("total XP")}
          EXP
        </span>
        <span>{tFormat("Progress {percent}% complete", { percent: formatLocaleNumber(Math.round(progress)) })}</span>
      </div>
    </section>
  );
}
function Dashboard({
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
function ActivityList({ activities }: { activities: Activity[] }) {
  if (!activities.length)
    return (
      <div className="empty-state">
        <div className="empty-icon">
          <ActivityIcon size={20} />
        </div>
        <b>{t("Your next chapter starts here.")}</b>
        <p>{t("Log an activity and watch your progress grow.")}</p>
      </div>
    );
  return (
    <div className="panel activity-list">
      {activities.map((item) => (
        <div className="activity-row" key={item.id}>
          <div className={`activity-icon ${item.type.toLowerCase()}`}>
            {activityIcon(item.type)}
          </div>
          <div className="activity-info">
            <b>{tSafe(item.type)}</b>
            <span>
              {formatLocaleDate(item.date, { day: "numeric", month: "short", year: "numeric" })}
              {item.notes ? ` · ${item.notes}` : ""}
              {item.validationStatus ? ` · ${tSafe(activityValidationLabel(item.validationStatus))}` : ""}
            </span>
            <span className="activity-origin-badges">{(item.sourceOrigins ?? [item.source === "provider" ? "Garmin" : item.source === "screenshot" ? "Screenshot" : item.source === "camera" || item.source === "nose_counter" ? "Camera" : "Manual"]).map((origin) => <small className={`activity-origin-badge origin-${origin.toLowerCase()}`} key={origin}>{tSafe(origin)}</small>)}</span>
            {item.providerDetails && <details className="activity-details">
              <summary>{t("Training details · Garmin")}</summary>
              <div className="activity-details-grid">
                <span>{t("Timer")} <b>{formatActivitySeconds(item.providerDetails.timerDurationSeconds)}</b></span>
                <span>{t("Elapsed")} <b>{formatActivitySeconds(item.providerDetails.elapsedDurationSeconds)}</b></span>
                <span>{t("Moving")} <b>{formatActivitySeconds(item.providerDetails.movingDurationSeconds)}</b></span>
                <span>{t("Average pace")} <b>{formatActivityPace(item.providerDetails.paceSecondsPerKm)}</b></span>
                <span>{t("Average HR")} <b>{formatMeasure(item.providerDetails.averageHeartRateBpm)} bpm</b></span>
                <span>{t("Maximum HR")} <b>{formatMeasure(item.providerDetails.maximumHeartRateBpm)} bpm</b></span>
                <span>{t("Calories")} <b>{formatMeasure(item.providerDetails.caloriesKcal)} kcal</b></span>
                <span>{t("Elevation")} <b>{formatMeasure(item.providerDetails.elevationGainMeters)} m</b></span>
                <span>{t("Cadence")} <b>{formatMeasure(item.providerDetails.averageCadenceStepsPerMinute)} steps/min</b></span>
                <span>{t("Data")} <b>{tSafe(item.providerDetails.dataQuality)}</b></span>
                <span>{t("EXP")} <b>{tSafe(item.providerDetails.awardStatus)}</b></span>
                {item.providerDetails.awardReason && <span>{tSafe(item.providerDetails.awardReason)}</span>}{item.providerDetails.possibleDuplicateCount > 0 && <span>{t("Possible duplicate match · held for review")}</span>}
              </div>
            </details>}
          </div>
          <div className="activity-metric">
            <b>
              {formatDurationClock(item.duration)}
            </b>
            <span>
              {item.distance
                ? `${formatMeasure(item.distance)} km`
                : `${formatMeasure(item.calories)} kcal`}
            </span>
          </div>
          <div className="activity-xp">
            {item.source === "provider" && item.xp === 0 ? <small>{t("History · no EXP")}</small> : <>+{formatLocaleNumber(item.xp)} <small>EXP</small></>}
          </div>
          <ChevronRight className="activity-chevron" size={16} />
        </div>
      ))}
    </div>
  );
}
function formatActivitySeconds(value: number | null) {
  if (value === null || !Number.isFinite(value) || value <= 0) return "—";
  const total = Math.round(value);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}` : `${minutes}:${String(seconds).padStart(2, "0")}`;
}
function formatActivityPace(value: number | null) {
  if (value === null || !Number.isFinite(value) || value <= 0) return "—";
  return `${Math.floor(value / 60)}:${String(Math.round(value % 60)).padStart(2, "0")} /km`;
}
function activityValidationLabel(status: NonNullable<Activity["validationStatus"]>) {
  const labels: Record<NonNullable<Activity["validationStatus"]>, string> = {
    unverified: "Unverified",
    user_confirmed: t("User confirmed"),
    provider_verified: t("Provider verified"),
    pose_validated: t("Camera checked"),
    pending_review: t("Pending review"),
    rejected: t("Not eligible for EXP"),
    demo: t("Demo only"),
    legacy_unreviewed: t("Legacy record"),
  };
  return tSafe(labels[status]);
}
function activityIcon(type: ActivityType) {
  const common = { size: 17, strokeWidth: 1.8 };
  if (type === "Running") return <TrendingUp {...common} />;
  if (type === "Cycling") return <Bike {...common} />;
  if (type === "Strength" || type === "Bodyweight")
    return <Dumbbell {...common} />;
  if (type === "Swimming") return <Waves {...common} />;
  if (type === "Yoga" || type === "Pilates") return <Leaf {...common} />;
  return <Footprints {...common} />;
}

function AvatarPage({
  avatar,
  totalXp,
  level,
  update,
}: {
  avatar: Avatar;
  totalXp: number;
  level: ReturnType<typeof levelForXp>;
  update: (avatar: Avatar) => void;
}) {
  const [draft, setDraft] = useState(avatar);
  useEffect(() => setDraft(avatar), [avatar]);
  const save = (event: FormEvent) => {
    event.preventDefault();
    update(draft);
  };
  return (
    <>
      <PageHeading
        eyebrow={t("CHARACTER PROFILE")}
        title={t("Meet your avatar.")}
        detail={t("A reflection of the work you put in.")}
      />
      <div className="avatar-layout">
        <section className="panel character-card">
          <div className="character-glow" />
          <div className="character-art">
            <div className="avatar-orbit orbit-one" />
            <div className="avatar-orbit orbit-two" />
            <AvatarFace avatar={draft} />
            <span className="character-spark">✦</span>
          </div>
          <span className="class-tag">
            <Sparkles size={13} /> {t("EVERYDAY HERO")}
          </span>
          <h2>{draft.name || t("Your avatar")}</h2>
          <p>{tFormat("Level {level} · {rank}", { level: formatLocaleNumber(level.level), rank: tSafe("Trailblazer") })}</p>
          <div className="character-stats">
            <span>
              <b>{formatLocaleNumber(totalXp)}</b>
              <small>{t("TOTAL EXP")}</small>
            </span>
            <span>
              <b>{level.level}</b>
              <small>{t("LEVEL")}</small>
            </span>
            <span>
              <b>{t("4 days")}</b>
              <small>{t("STREAK")}</small>
            </span>
          </div>
        </section>
        <form className="panel customize-card" onSubmit={save}>
          <div className="eyebrow">{t("MAKE IT YOURS")}</div>
          <h2>{t("Character details")}</h2>
          <p>{t("Change a few details to make your adventurer feel like you.")}</p>
          <label className="field-label">
            {t("Avatar name")}
            <input
              value={draft.name}
              maxLength={20}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder={t("Choose a name")}
            />
          </label>
          <label className="field-label">
            {t("Height for step estimates (cm, optional)")}
            <input type="number" min="120" max="220" value={draft.heightCm ?? ""} onChange={(e) => setDraft({ ...draft, heightCm: e.target.value ? Number(e.target.value) : undefined })} />
          </label>
          <label className="field-label">
            {t("Weight (kg, optional)")}
            <input type="number" min="30" max="300" step="0.1" value={draft.weightKg ?? ""} onChange={(e) => setDraft({ ...draft, weightKg: e.target.value ? Number(e.target.value) : undefined })} />
          </label>
          <label className="field-label">
            {t("Date of birth (optional)")}
            <input type="date" max={new Date().toISOString().slice(0, 10)} value={draft.birthDate ?? ""} onChange={(e) => setDraft({ ...draft, birthDate: e.target.value || undefined })} />
          </label>
          <p className="field-hint">{t("Profile body details are optional context only; they do not predict performance or injury risk.")}</p>
          <label className="field-label">
            {t("Hair color")}
            <div className="swatch-row">
              {[
                "#b7f56a",
                "#a893ff",
                "#ec8caa",
                "#f5ba69",
                "#e8e9eb",
                "#6cbbed",
              ].map((color) => (
                <button
                  type="button"
                  aria-label={`Hair color ${color}`}
                  className={`swatch${draft.hair === color ? " selected" : ""}`}
                  style={{ backgroundColor: color }}
                  onClick={() => setDraft({ ...draft, hair: color })}
                  key={color}
                />
              ))}
            </div>
          </label>
          <label className="field-label">
            {t("Skin tone")}
            <div className="swatch-row">
              {["#f0c8a8", "#d89b73", "#a96f51", "#80543f", "#603e37"].map(
                (color) => (
                  <button
                    type="button"
                    aria-label={`Skin tone ${color}`}
                    className={`swatch${draft.skin === color ? " selected" : ""}`}
                    style={{ backgroundColor: color }}
                    onClick={() => setDraft({ ...draft, skin: color })}
                    key={color}
                  />
                ),
              )}
            </div>
          </label>
          <label className="field-label">
            {t("Outfit color")}
            <div className="swatch-row">
              {["#a893ff", "#b7f56a", "#6cbbed", "#ec8caa", "#f5ba69"].map(
                (color) => (
                  <button
                    type="button"
                    aria-label={`Outfit ${color}`}
                    className={`swatch${draft.outfit === color ? " selected" : ""}`}
                    style={{ backgroundColor: color }}
                    onClick={() => setDraft({ ...draft, outfit: color })}
                    key={color}
                  />
                ),
              )}
            </div>
          </label>
          <button className="primary-button save-avatar" type="submit">
            <Check size={16} /> {t("Save changes")}
          </button>
        </form>
      </div>
    </>
  );
}

function ActivitiesPage({
  activities,
  cloudState,
  onAdd,
}: {
  activities: Activity[];
  cloudState: "local" | "loading" | "ready" | "error";
  onAdd: () => void;
}) {
  const [filter, setFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [range, setRange] = useState("all");
  const filtered = activities.filter((item) => {
    const origins = item.sourceOrigins ?? [item.source === "provider" ? "Garmin" : item.source === "screenshot" ? "Screenshot" : item.source === "camera" || item.source === "nose_counter" ? "Camera" : "Manual"];
    return (filter === "all" || item.type === filter)
      && (sourceFilter === "all" || origins.includes(sourceFilter))
      && (range === "all" || Date.now() - new Date(item.date).getTime() <= (range === "7d" ? 7 : 30) * 86400000);
  });
  return (
    <>
      <PageHeading
        eyebrow={t("THE JOURNEY SO FAR")}
        title={t("Every move counts.")}
        detail={t("Your activity, effort, and earned XP.")}
        action={
          <button className="primary-button" onClick={onAdd}>
            <Plus size={17} /> {t("Log activity")}
          </button>
        }
      />
      <div className="filter-row">
        <label className="select-wrap">
          <ListFilter size={15} />
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">{t("All activities")}</option>
            {activityTypes.map((type) => (
              <option key={type} value={type}>{t(type as TranslationKey)}</option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
        <label className="select-wrap">
          <ActivityIcon size={15} />
          <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)}>
            <option value="all">{t("All sources")}</option>
            <option value="Garmin">{t("Garmin")}</option><option value="Screenshot">{t("Screenshot")}</option><option value="Camera">{t("Camera")}</option><option value="Manual">{t("Manual")}</option>
          </select>
          <ChevronDown size={14} />
        </label>
        <label className="select-wrap">
          <Clock3 size={15} />
          <select value={range} onChange={(e) => setRange(e.target.value)}>
            <option value="all">{t("Any time")}</option>
            <option value="7d">{t("7 days")}</option>
            <option value="30d">{t("30 days")}</option>
          </select>
          <ChevronDown size={14} />
        </label>
        <span className="result-count">
          {tFormat("{count} {label}", { count: formatLocaleNumber(filtered.length), label: filtered.length === 1 ? t("activity") : t("activities") })}
        </span>
      </div>
      {cloudState === "loading" && <div className="empty-state" role="status">{t("Loading your activities…")}</div>}
      {cloudState === "error" && <div className="empty-state" role="alert">{t("Could not load cloud activities. Refresh to try again.")}</div>}
      {cloudState !== "loading" && cloudState !== "error" && <ActivityList activities={filtered} />}
    </>
  );
}
function ProgressPage({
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
      <PageHeading
        eyebrow={t("YOUR PROGRESS")}
        title={t("Look how far you’ve come.")}
        detail={t("Consistency is the real superpower.")}
      />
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
                    <div className="activity-exp-row" key={type}><span>{t(type as TranslationKey)}</span><b>{formatLocaleNumber(xp)} XP</b></div>
                  ))
                ) : <p>{t("No activity EXP transactions yet.")}</p>}
              </section>
              <section className="panel recent-progress-activities">
                <h3>{t("Recent activities")}</h3>
                {activities.slice(0, 5).map((activity) => (
                  <div className="activity-exp-row" key={activity.id}>
                    <span><b>{tSafe(activity.type)}</b><small>{formatLocaleDate(activity.date)}{activity.distance !== undefined ? ` · ${formatMeasure(activity.distance)} km` : ""}</small></span>
                    <b>{formatDurationClock(activity.duration)}</b>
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
              <strong>+{formatLocaleNumber(transaction.amount)} XP</strong>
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
              <strong>{formatLocaleNumber(item.progress.totalXp)} XP · Lv {item.progress.level}</strong>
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
            <div className="progress-trend-point" key={point.period} title={`${point.activities} activities · ${point.xp} XP`}>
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

type ImportDraft = ScreenshotDraft;
type OcrWorkflowStatus = "idle" | "loading" | "recognizing" | "success" | "partial" | "failed" | "manual";
const fieldLabels: Record<string, string> = {
  type: "activity type", date: "activity date", time: "start time", duration: "duration", distance: "distance", sourceApp: "source app",
  pace: "average pace", heartRate: "average heart rate",
};
const MYLVL_APP_VERSION = "0.1.0";
function dateTimeTimeIsFuture(value: Date) { return value.getTime() > Date.now(); }
function uuidFromHex(hex: string) {
  const raw = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  return raw;
}
function validateAndPick(file: File | undefined, pick: (file?: File) => void, setStatus: (value: string) => void) {
  if (!file) return;
  const validationError = screenshotFileError(file);
  if (validationError) {
    setStatus(localizeOcrMessage(validationError));
    return;
  }
  pick(file);
}
export function ImportPage({
  addActivity,
  userId,
  activities,
  heightCm,
}: {
  addActivity: (activity: Activity) => Promise<boolean>;
  userId: string | null;
  activities: Activity[];
  heightCm?: number;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [draft, setDraft] = useState<ImportDraft | null>(null);
  // OCR flagged an EXP-relevant field as uncertain: the user must confirm the
  // reviewed values. The confirmation is bound to those exact values and to the
  // OCR session (see importReview.ts), so any later edit or new image/run voids it.
  const [review, dispatchReview] = useReducer(importReviewReducer, initialImportReviewState);
  // Cancels a running OCR (new image, image removed, cancel button or page left).
  const ocrAbort = useRef<AbortController | null>(null);
  const cancelOcr = () => { ocrAbort.current?.abort(); ocrAbort.current = null; };
  useEffect(() => () => ocrAbort.current?.abort(), []);
  const [ocrState, setOcrState] = useState<OcrWorkflowStatus>("idle");
  const [ocrError, setOcrError] = useState("");
  const [ocrPhase, setOcrPhase] = useState("");
  const [status, setStatus] = useState("");
  const [ocrPercent, setOcrPercent] = useState<number | null>(null);
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null);
  const [ocrRawText, setOcrRawText] = useState("");
  const [ocrLanguages, setOcrLanguages] = useState("");
  const [ocrReport, setOcrReport] = useState<ScreenshotParseReport | null>(null);
  const [ocrImageDiagnostics, setOcrImageDiagnostics] = useState<ScreenshotOcrDiagnostics | null>(null);
  const [ocrCopyStatus, setOcrCopyStatus] = useState("");
  const [possibleDuplicate, setPossibleDuplicate] = useState<Activity | null>(null);
  const [stepSource, setStepSource] = useState<"measured" | "estimated" | "manual" | null>(null);
  const stepEstimate = draft ? estimateRunningSteps({
    type: draft.type, distanceKm: parseLocalizedNumber(draft.distance), pace: draft.pace, heightCm,
    measuredSteps: stepSource === "measured" ? parseLocalizedNumber(draft.steps) : undefined,
    cadence: parseLocalizedNumber(draft.cadence ?? ""), cadenceUnit: draft.cadenceUnit,
    movingDurationMinutes: parseLocalizedNumber(draft.movingDurationMinutes ?? ""), activities,
  }) : null;
  const displayedSteps = draft ? stepSource === "measured" || stepSource === "manual" ? draft.steps : String(stepEstimate?.steps ?? draft.steps ?? "") : "";
  const effectiveStepSource = stepSource ?? (stepEstimate?.steps !== null && stepEstimate?.steps !== undefined ? "estimated" : null);
  const pickFile = (picked?: File) => {
    if (!picked) return;
    cancelOcr();
    dispatchReview({ type: "new-session" });
    setFile(picked);
    setDraft(null);
    setStepSource(null);
    setOcrState("idle");
    setOcrError("");
    setOcrPhase("");
    setOcrConfidence(null);
    setOcrRawText("");
    setOcrLanguages("");
    setOcrReport(null);
    setOcrImageDiagnostics(null);
    setOcrCopyStatus("");
    setPossibleDuplicate(null);
    setStatus("");
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(picked));
  };
  const analyze = async () => {
    if (!file) return;
    setAnalyzing(true);
    setDraft(null);
    setStepSource(null);
    setOcrReport(null);
    setOcrRawText("");
    setOcrConfidence(null);
    setOcrError("");
    setOcrState("loading");
    setOcrPhase(t("Loading OCR engine"));
    setOcrPercent(null);
    setStatus("");
    cancelOcr();
    dispatchReview({ type: "new-session" });
    const controller = new AbortController();
    ocrAbort.current = controller;
    try {
      const result = await recognizeScreenshot(file, (phase, progress, diagnostics) => {
        if (controller.signal.aborted) return;
        setOcrPhase(phase);
        setOcrState(/recogniz|layout|reading/i.test(phase) ? "recognizing" : "loading");
        if (diagnostics) setOcrImageDiagnostics(diagnostics);
        setStatus(phase + " · " + Math.round(progress * 100) + "%");
        setOcrPercent((previous) => monotonicPercent(previous, ocrProgressDisplay(phase, progress)));
      }, { signal: controller.signal });
      const parsedSteps = parseLocalizedNumber(result.draft.steps);
      const initialEstimate = estimateRunningSteps({
        type: result.draft.type, distanceKm: parseLocalizedNumber(result.draft.distance), pace: result.draft.pace,
        heightCm, measuredSteps: parsedSteps, cadence: parseLocalizedNumber(result.draft.cadence ?? ""),
        cadenceUnit: result.draft.cadenceUnit, movingDurationMinutes: parseLocalizedNumber(result.draft.movingDurationMinutes ?? ""), activities,
      });
      setStepSource(parsedSteps !== undefined ? "measured" : initialEstimate.steps !== null ? "estimated" : null);
      setDraft(result.draft);
      dispatchReview({ type: "new-session" });
      setOcrConfidence(result.confidence);
      setOcrRawText(result.rawText);
      setOcrLanguages(result.languages);
      setOcrReport(result.report);
      setOcrImageDiagnostics(result.diagnostics);
      const hasRequiredFields = Boolean(result.draft.date && result.draft.time && result.draft.duration
        && (!["Running", "Cycling", "Swimming"].includes(result.draft.type) || result.draft.distance));
      const complete = hasRequiredFields && result.draft.uncertain.length === 0
        && result.confidence >= 60 && result.rawText.trim().length > 0;
      setOcrState(complete ? "success" : "partial");
      setStatus("");
    } catch (error) {
      if (error instanceof OcrCancelledError || controller.signal.aborted) {
        if (ocrAbort.current === null || ocrAbort.current === controller) { setOcrState("idle"); setStatus(t("OCR was cancelled.")); }
        return;
      }
      setOcrError(localizeOcrMessage(error instanceof Error ? error.message : t("The OCR engine could not read this image.")));
      setOcrState("failed");
      setStatus("");
      setOcrRawText("");
      setOcrLanguages("");
      setOcrReport(null);
    } finally {
      if (ocrAbort.current === controller) ocrAbort.current = null;
      setAnalyzing(false);
    }
  };
  // Manual entry is typed by the user; only OCR-filled uncertain values need the extra confirmation.
  const expReviewFields = draft ? reviewFieldsNeedingConfirmation(draft.uncertain, ocrState === "manual") : [];
  const needsExpReview = expReviewFields.length > 0;
  const reviewedValues: ReviewedValues | null = draft ? {
    type: draft.type, date: draft.date, time: draft.time, duration: draft.duration, distance: draft.distance,
    calories: draft.calories, steps: displayedSteps, stepSource: effectiveStepSource ?? "",
  } : null;
  const reviewConfirmed = reviewedValues !== null && isReviewConfirmed(review, reviewedValues);
  const reviewSatisfied = reviewedValues !== null && canSaveReviewedImport(review, reviewedValues, expReviewFields);
  const saveImport = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft || !file) return;
    if (!reviewSatisfied) {
      setStatus(t("Confirm that you checked the highlighted values before saving."));
      return;
    }
    if (!userId) {
      setStatus(t("Sign in first to save a screenshot activity to your account."));
      return;
    }
    const dateTimeLocal = `${draft.date}T${draft.time}`;
    const dateTime = new Date(dateTimeLocal);
    if (Number.isNaN(dateTime.getTime()) || dateTimeTimeIsFuture(dateTime)) {
      setStatus(t("Please enter a valid activity date and time in the past."));
      return;
    }
    const durationValue = parseLocalizedNumber(draft.duration);
    const distanceValue = parseLocalizedNumber(draft.distance);
    const calorieValue = parseLocalizedNumber(draft.calories);
    const stepsValue = effectiveStepSource === "measured" || effectiveStepSource === "manual"
      ? parseLocalizedNumber(draft.steps) : stepEstimate?.steps ?? parseLocalizedNumber(draft.steps);
    if (durationValue === undefined || durationValue <= 0 || ((draft.type === "Running" || draft.type === "Cycling" || draft.type === "Swimming") && (distanceValue === undefined || distanceValue <= 0))) {
      setStatus(t("Enter a valid duration and, for distance activities, a valid distance."));
      return;
    }
    const duplicate = possibleDuplicate ?? findPossibleScreenshotDuplicate(activities, draft, dateTime);
    if (duplicate) {
      setPossibleDuplicate(duplicate);
      setStatus(t("This looks very similar to an activity already saved. Check your Activities page before importing it again."));
      return;
    }
    const canonical = [draft.type.toLowerCase(), dateTime.toISOString(), durationValue, distanceValue?.toFixed(3) ?? ""].join("|");
    const key = await fingerprintScreenshot(file, userId, canonical);
    const sourceKey = `screenshot:${key}`;
    const activity: Activity = {
      id: uuidFromHex(key.slice(0, 32)),
      type: draft.type,
      date: dateTime.toISOString(),
      duration: durationValue,
      distance: distanceValue,
      calories: calorieValue,
      steps: stepsValue,
      xp: 0,
      source: "screenshot",
      sourceKey,
      validationStatus: "user_confirmed",
      notes: [draft.sourceApp !== "Unknown" ? "Screenshot source: " + draft.sourceApp : t("Screenshot import"), draft.pace ? "Pace " + draft.pace : "", draft.heartRate ? "Average heart rate " + draft.heartRate + " bpm" : "",
        stepsValue !== undefined ? effectiveStepSource === "measured" ? t("Steps source: measured") : effectiveStepSource === "estimated" ? "Steps source: estimated (" + (stepEstimate?.method ?? "pace") + (stepEstimate?.stepLengthMeters ? ", step length " + stepEstimate.stepLengthMeters + " m" : "") + ")" : t("Steps source: manually entered") : "",
        draft.notes].filter(Boolean).join(" · ").slice(0, 500),
    };
    if (await addActivity(activity)) {
      setStatus(t("Activity confirmed and sent securely. MYLVL has refreshed your progression."));
      setOcrState("idle");
      setFile(null);
      setDraft(null);
      setStepSource(null);
      URL.revokeObjectURL(preview);
      setPreview("");
    }
  };
  const update = (key: keyof Omit<ImportDraft, "uncertain">, value: string) =>
    setDraft((current) => (current ? { ...current, [key]: value } : current));
  const copyOcrDiagnostics = async () => {
    const userAgent = navigator.userAgent || "Unknown";
    const extendedNavigator = navigator as Navigator & { userAgentData?: { platform?: string; mobile?: boolean } };
    const platform = extendedNavigator.userAgentData?.platform
      ? `${extendedNavigator.userAgentData.platform}${extendedNavigator.userAgentData.mobile ? t(" (mobile)") : ""}`
      : navigator.platform || "Unknown";
    const estimatedStepText = effectiveStepSource === "estimated" && displayedSteps
      ? `${displayedSteps} (estimated; ${stepEstimate?.method ?? "distance/pace"})` : t("Not available");
    const report = [
      `MYLVL ${MYLVL_APP_VERSION} · commit ${__MYLVL_BUILD_COMMIT__}`,
      `Platform: ${platform}`,
      `User agent: ${userAgent}`,
      `Installed PWA: ${window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone))}`,
      `OCR initialization/execution: ${ocrState === "failed" ? `failed at ${ocrPhase || "unknown phase"}` : ocrState === "success" ? "complete" : ocrState === "partial" ? "complete; review required" : ocrState === "manual" ? "failed; manual entry selected" : ocrPhase || "not started"}`,
      `OCR languages: ${ocrLanguages || "not loaded"}`,
      `Image dimensions: source ${ocrImageDiagnostics ? `${ocrImageDiagnostics.sourceDimensions.width}x${ocrImageDiagnostics.sourceDimensions.height}` : "unavailable"}; processed ${ocrImageDiagnostics ? `${ocrImageDiagnostics.processedDimensions.width}x${ocrImageDiagnostics.processedDimensions.height}` : "unavailable"}`,
      `Preprocessing: ${ocrImageDiagnostics?.preprocessing || "not completed"}`,
      `High-resolution OCR tile dimensions: ${ocrImageDiagnostics?.ocrTileDimensions.length ? ocrImageDiagnostics.ocrTileDimensions.map(({ width, height }) => `${width}x${height}`).join(", ") : "not used"}`,
      `Extracted date: ${draft?.date || "missing / manual review required"}`,
      `Extracted distance: ${draft?.distance ? `${draft.distance} km` : "missing / manual review required"}`,
      `Measured steps: ${draft?.steps || "not detected"}`,
      `Estimated steps: ${estimatedStepText}`,
      `Warnings: ${ocrReport?.warnings.join(" | ") || "none"}`,
      `Error: ${ocrError || "none"}`,
      "Raw OCR text:", ocrRawText || "(no text returned)",
    ].join("\n");
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(report);
      else {
        const textarea = document.createElement("textarea");
        textarea.value = report;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        const copied = document.execCommand("copy");
        textarea.remove();
        if (!copied) throw new Error(t("Clipboard access was unavailable."));
      }
      setOcrCopyStatus(t("Diagnostics copied. The report contains no authentication tokens."));
    } catch {
      setOcrCopyStatus(t("Could not copy automatically. You can select and copy the diagnostics text below."));
    }
  };
  return (
    <>
      <PageHeading
        eyebrow={t("BRING IT ALL TOGETHER")}
        title={t("Your effort, imported.")}
        detail={t("Connect a fitness app or bring in a screenshot.")}
      />
      <div className="import-layout">
        <div className="import-main">
          <section className="panel import-panel">
            <div className="import-panel-heading">
              <div>
                <div className="eyebrow">{t("SCREENSHOT IMPORT")}</div>
                <h2>{t("From screenshot to XP.")}</h2>
                <p>{t("We’ll help read the details. You’re always in control.")}</p>
              </div>
              <div className="upload-ornament">
                <ImagePlus size={22} />
              </div>
            </div>
            {!file ? (
              <label
                className="upload-zone"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  validateAndPick(event.dataTransfer.files[0], pickFile, setStatus);
                }}
              >
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(event) => validateAndPick(event.target.files?.[0], pickFile, setStatus)}
                />
                <div className="upload-circle">
                  <Upload size={19} />
                </div>
                <b>{t("Drop a screenshot here")}</b>
                <span>
                  {t("or")} <i>{t("choose a file")}</i> {t("from your device")}
                </span>
                <small>{t("PNG, JPG, JPEG or WEBP · max. 15 MB")}</small>
              </label>
            ) : (
              <div className="selected-file">
                <div className="preview-image">
                  {preview && (
                    <img src={preview} alt={t("Uploaded activity screenshot")} />
                  )}
                </div>
                <div className="file-info">
                  <b>{file.name}</b>
                  <span>
                    {formatLocaleNumber(file.size / 1024 / 1024, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MB · {t("Ready to review")}
                  </span>
                  {draft && (
                    <div className="analyzed-note">
                      <Check size={13} /> {ocrState === "manual"
                        ? t("Manual entry mode — enter the activity details below.")
                        : ocrState === "success"
                          ? t("Extraction successful — review every field before confirming.")
                          : t("Partial extraction — review highlighted fields or enter missing values.")}
                    </div>
                  )}
                </div>
                <button
                  className="icon-button"
                  aria-label={t("Remove image")}
                  onClick={() => {
                    cancelOcr();
                    setFile(null);
                    setDraft(null);
                    setOcrState("idle");
                    setOcrError("");
                    setOcrPhase("");
                    setOcrConfidence(null);
                    setOcrRawText("");
                    setOcrLanguages("");
                    setOcrReport(null);
                    setOcrImageDiagnostics(null);
                    setOcrCopyStatus("");
                    URL.revokeObjectURL(preview);
                    setPreview("");
                  }}
                >
                  <X size={16} />
                </button>
              </div>
            )}
            {file && !draft && (
              <button
                className="primary-button analyze-button"
                onClick={analyze}
                disabled={analyzing}
              >
                {analyzing ? (
                  <>
                    <span className="spinner" /> {ocrPhase || t("Loading OCR engine")}…{ocrPercent !== null ? ` ${ocrPercent}%` : ""}
                  </>
                ) : (
                  <>
                    <Sparkles size={16} /> {ocrState === "failed" ? t("Retry OCR") : t("Analyze screenshot")}
                  </>
                )}
              </button>
            )}
            {analyzing && (
              <div
                className={ocrPercent === null ? "ocr-progress indeterminate" : "ocr-progress"}
                role="progressbar"
                aria-label={t("OCR progress")}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={ocrPercent ?? undefined}
                aria-valuetext={ocrPercent === null ? tSafe(ocrPhase || t("Loading OCR engine")) : `${ocrPercent}%`}
              >
                <span style={ocrPercent === null ? undefined : { width: `${ocrPercent}%` }} />
              </div>
            )}
            {analyzing && (
              <button className="secondary-button cancel-ocr" type="button" onClick={cancelOcr}>
                <X size={16} /> {t("Cancel OCR")}
              </button>
            )}
            {ocrState === "failed" && (
              <div className="ocr-failure" role="alert">
                <b>{t("OCR failed.")}</b> {tSafe(ocrError || t("The screenshot could not be analyzed."))}
                {file && !draft && (
                  <button className="secondary-button" type="button" onClick={() => {
                    setDraft({ type: "Other", date: "", time: "", duration: "", distance: "", pace: "", heartRate: "", calories: "", elevation: "", steps: "", sourceApp: "Unknown", notes: "", uncertain: ["type", "date", "time", "duration", "distance", "sourceApp"] });
                    setStepSource(null);
                    dispatchReview({ type: "new-session" });
                    setOcrState("manual");
                    setOcrError("");
                  }}>
                    {t("Enter details manually")}
                  </button>
                )}
              </div>
            )}
            {ocrState === "loading" && <p className="ocr-phase" role="status">{t("Loading OCR engine…")}</p>}
            {ocrState === "recognizing" && <p className="ocr-phase" role="status">{t("Recognizing screenshot…")}</p>}
            {ocrState === "partial" && <p className="ocr-partial" role="status">{t("Partial extraction — review the fields below. Missing values have not been filled in.")}</p>}
            {ocrState === "success" && <p className="ocr-success" role="status">{t("Extraction successful. Review every field before confirming.")}</p>}
            {file && (
              <details className="ocr-diagnostics">
                <summary>{tFormat("Mobile OCR diagnostics · {status}", { status: tSafe(ocrState === "failed" ? "failed" : ocrReport?.languageEstimate ?? t("not analyzed")) })}</summary>
                <div className="ocr-diagnostics-content">
                  <p><b>{t("App version / commit:")}</b> {MYLVL_APP_VERSION} / {__MYLVL_BUILD_COMMIT__}</p>
                  <p><b>{t("Browser / platform:")}</b> {(navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || t("Unknown")}</p>
                  <p><b>{t("User agent:")}</b> {navigator.userAgent || "Unavailable"}</p>
                  <p><b>{t("Installed PWA:")}</b> {window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone)) ? t("Yes") : t("No")}</p>
                  <p><b>{t("OCR initialization / status:")}</b> {ocrState === "failed" ? tFormat("failed · {phase}", { phase: tSafe(ocrPhase || t("unknown phase")) }) : ocrLanguages ? t("worker ready") : tSafe(ocrPhase || t("not started"))}</p>
                  <p><b>{t("OCR languages:")}</b> {ocrLanguages || t("English (eng) + German (deu), not loaded yet")}</p>
                  <p><b>{t("Image dimensions:")}</b> {t("source")} {ocrImageDiagnostics ? `${ocrImageDiagnostics.sourceDimensions.width} × ${ocrImageDiagnostics.sourceDimensions.height}` : t("not decoded")}; {t("processed")} {ocrImageDiagnostics ? `${ocrImageDiagnostics.processedDimensions.width} × ${ocrImageDiagnostics.processedDimensions.height}` : t("not prepared")}</p>
                  <p><b>{t("Preprocessing:")}</b> {ocrImageDiagnostics?.preprocessing || t("not completed")}</p>
                  <p><b>{t("High-resolution OCR regions:")}</b> {ocrImageDiagnostics?.ocrTileDimensions.length ? ocrImageDiagnostics.ocrTileDimensions.map(({ width, height }) => `${width} × ${height}`).join(", ") : t("not used")}</p>
                  <ul className="ocr-confidence-list">
                    {([
                      [t("Date"), draft?.date || t("Missing; manual review required")],
                      [t("Distance"), draft?.distance ? `${formatMeasure(Number(draft.distance), draft.distance)} km` : t("Missing; manual review required")],
                      [effectiveStepSource === "measured" ? t("Measured steps") : effectiveStepSource === "estimated" ? t("Estimated steps") : t("Steps"), displayedSteps || t("Unavailable")],
                    ] as const).map(([label, value]) => <li key={label}><span>{label}</span><span>{value}</span></li>)}
                  </ul>
                  {ocrReport?.warnings.length ? <><b>{t("Warnings")}</b><ul>{ocrReport.warnings.map((warning) => <li key={warning}>{localizeOcrMessage(warning)}</li>)}</ul></> : null}
                  {effectiveStepSource === "estimated" && ocrReport?.draft.uncertain.includes("distance") && <p className="ocr-warning">{t("Estimated steps use an uncertain distance; review the distance and estimate.")}</p>}
                  {ocrError && <p role="alert"><b>{t("OCR error:")}</b> {tSafe(ocrError)}</p>}
                  <b>{t("Raw recognized text")}</b>
                  <pre>{ocrRawText || t("No text recognized yet.")}</pre>
                  <button className="secondary-button diagnostics-copy" type="button" onClick={() => void copyOcrDiagnostics()}><Copy size={15} /> {t("Copy diagnostics")}</button>
                  {ocrCopyStatus && <p role="status">{tSafe(ocrCopyStatus)}</p>}
                </div>
              </details>
            )}
            {status && (
              <p
                className={`inline-status${status.startsWith(tSafe("Activity confirmed and sent securely. MYLVL has refreshed your progression.")) ? " success" : ""}`}
              >
                {tSafe(status)}
              </p>
            )}
            {draft && (
              <form className="import-form" onSubmit={saveImport}>
                <div className="form-heading">
                  <div>
                    <b>{t("Review the details")}</b>
                    <span>{t("Make any edits before confirming.")}</span>
                  </div>
                  <span className="xp-preview">{t("Server calculates XP")}</span>
                </div>
                {draft.uncertain.length > 0 && <p className="ocr-warning">{tFormat("Review warnings: {warnings}", { warnings: draft.uncertain.map((field) => tSafe(fieldLabels[field] ?? field)).join(", ") })}</p>}
                {ocrConfidence !== null && <p className="ocr-confidence">{tFormat("Local OCR confidence: {percent}% · Screenshot stays on this device.", { percent: Math.round(ocrConfidence) })}</p>}
                {possibleDuplicate && <p className="ocr-warning">{tFormat("Similar saved activity: {type}, {distance} km, {date}. Duplicate import is blocked.", { type: tSafe(possibleDuplicate.type), distance: possibleDuplicate.distance === undefined ? "?" : formatMeasure(possibleDuplicate.distance), date: formatLocaleDate(possibleDuplicate.date) })}</p>}
                <div className="form-grid">
                  <label className="field-label">
                    {t("Activity")}
                    <select
                      value={draft.type}
                      onChange={(e) => update("type", e.target.value as ActivityType)}
                    >
                      {activityTypes.map((type) => (
                        <option key={type} value={type}>{t(type as TranslationKey)}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field-label">
                    {t("Date")}
                    <input
                      type="date"
                      required
                      value={draft.date}
                      onChange={(e) => update("date", e.target.value)}
                    />
                  </label>
                  <label className="field-label">
                    {t("Start time")}
                    <input type="time" required value={draft.time} onChange={(e) => update("time", e.target.value)} />
                  </label>
                  <label className="field-label">
                    {t("Duration (min)")}
                    <input
                      type="number"
                      min="1"
                      required
                      value={draft.duration}
                      onChange={(e) => update("duration", e.target.value)}
                    />
                  </label>
                  <label className="field-label">
                    {t("Distance (km)")}
                    <input
                      type="text"
                      inputMode="decimal"
                      required={draft.type === "Running" || draft.type === "Cycling" || draft.type === "Swimming"}
                      value={draft.distance}
                      onChange={(e) => update("distance", e.target.value)}
                    />
                  </label>
                  <label className="field-label">
                    {t("Calories")}
                    <input
                      type="text"
                      inputMode="decimal"
                      min="0"
                      value={draft.calories}
                      onChange={(e) => update("calories", e.target.value)}
                    />
                  </label>
                  <label className="field-label">
                    {effectiveStepSource === "measured" ? t("Measured steps") : effectiveStepSource === "estimated" ? t("Estimated steps") : "Steps"}
                    <input
                      type="number"
                      min="0"
                      value={displayedSteps}
                      onChange={(e) => {
                        update("steps", e.target.value);
                        if (effectiveStepSource === "estimated") setStepSource("manual");
                      }}
                    />
                    {effectiveStepSource === "estimated" && <small>{tFormat("Estimated steps are informational only and add no EXP. Method: {method}{length}", { method: tSafe(stepEstimate?.method === "cadence" ? t("cadence × moving time") : stepEstimate?.method === "personalized" ? t("your verified runs") : t("distance ÷ estimated step length")), length: stepEstimate?.stepLengthMeters ? ` · ${formatLocaleNumber(stepEstimate.stepLengthMeters, { maximumFractionDigits: 2 })} m per step` : "" })}</small>}
                    {effectiveStepSource === "manual" && <small>{t("Entered or adjusted manually; running steps add no walking EXP.")}</small>}
                  </label>
                  <label className="field-label">
                    {t("Average pace")}
                    <input value={draft.pace} onChange={(e) => update("pace", e.target.value)} placeholder={t("6:30 min/km")} />
                  </label>
                  <label className="field-label">
                    {t("Average heart rate (bpm)")}
                    <input type="number" min="30" max="240" value={draft.heartRate} onChange={(e) => update("heartRate", e.target.value)} />
                  </label>
                  <label className="field-label">
                    {t("Screenshot app")}
                    <select value={draft.sourceApp} onChange={(e) => update("sourceApp", e.target.value)}>
                      {["Unknown", "Garmin", "Strava", "Runna", t("Apple Fitness / Health"), "Other"].map((source) => <option key={source}>{source}</option>)}
                    </select>
                  </label>
                  <label className="field-label full-field">
                    {t("Notes")}
                    <input
                      value={draft.notes}
                      onChange={(e) => update("notes", e.target.value)}
                      placeholder={t("Anything you’d like to remember")}
                    />
                  </label>
                </div>
                {needsExpReview && (
                  <label className="review-confirmation">
                    <input type="checkbox" name="review-confirmation" checked={reviewConfirmed}
                      onChange={(e) => dispatchReview(e.target.checked && reviewedValues ? { type: "confirm", values: reviewedValues } : { type: "revoke" })} />
                    {tFormat("I checked these uncertain values against the screenshot: {fields}", { fields: expReviewFields.map((field) => tSafe(fieldLabels[field] ?? field)).join(", ") })}
                  </label>
                )}
                <button className="primary-button confirm-import" type="submit" disabled={!userId || !reviewSatisfied}>
                  <Check size={16} /> {userId ? t("Confirm activity") : t("Sign in to confirm activity")}
                </button>
              </form>
            )}
          </section>
          <div className="privacy-note">
            <Shield size={16} />
            <span>
              <b>{t("Your data stays yours.")}</b> {t("Screenshots are only used to identify your activity details.")}
            </span>
          </div>
        </div>
        <aside className="import-side">
          <section className="panel providers-card">
            <div className="eyebrow">{t("CONNECTED APPS")}</div>
            <h3>{t("Your fitness toolkit")}</h3>
            <p>
              {t("Direct connections are on the roadmap. They’re not active yet.")}
            </p>
            {[
              {
                name: t("Apple Health"),
                mark: "♥",
                sub: t("iOS native bridge · planned"),
              },
              { name: "Strava", mark: "⌁", sub: "Activity sync · planned" },
              {
                name: t("Garmin Connect"),
                mark: "◌",
                sub: t("Health API · planned"),
              },
            ].map((provider) => (
              <div className="provider-row" key={provider.name}>
                <span className="provider-mark">{provider.mark}</span>
                <span>
                  <b>{provider.name}</b>
                  <small>{provider.sub}</small>
                </span>
                <span className="soon-pill">{t("COMING SOON")}</span>
              </div>
            ))}
          </section>
          <section className="import-tip">
            <Sparkles size={16} />
            <p>
              <b>{t("Good to know")}</b>
              <br />
              {t("Browser apps can’t read HealthKit or Health Connect directly. A native companion can bridge that gap later.")}
            </p>
          </section>
        </aside>
      </div>
    </>
  );
}

function SettingsPage({
  session,
  cloudState,
  installPrompt,
  appInstalled,
  onInstallPromptConsumed,
}: {
  session: Session | null;
  cloudState: "local" | "loading" | "ready" | "error";
  installPrompt: AppInstallPromptEvent | null;
  appInstalled: boolean;
  onInstallPromptConsumed: () => void;
}) {
  const { locale, setLocale } = useLanguage();
  const configured = Boolean(supabase);
  const [email, setEmail] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const installApp = async () => {
    if (appInstalled) return;
    if (!installPrompt) {
      setShowInstallGuide(true);
      return;
    }
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
      onInstallPromptConsumed();
    } catch {
      setShowInstallGuide(true);
    }
  };
  const requestSignIn = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setAuthBusy(true);
    setAuthMessage("");
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: window.location.origin,
          shouldCreateUser: true,
        },
      });
      setAuthMessage(
        error
          ? error.message
          : t("Check your email for a secure link to create your account or sign in."),
      );
    } catch (error) {
      setAuthMessage(
        error instanceof Error ? error.message : t("Could not send sign-in link."),
      );
    } finally {
      setAuthBusy(false);
    }
  };
  const signInWithGoogle = async () => {
    if (!supabase) return;
    setAuthBusy(true);
    setAuthMessage("");
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin },
      });
      if (error) setAuthMessage(error.message);
    } catch (error) {
      setAuthMessage(
        error instanceof Error ? error.message : t("Could not start Google sign-in."),
      );
      setAuthBusy(false);
    }
  };
  const signOut = async () => {
    const { error } = (await supabase?.auth.signOut()) ?? {};
    setAuthMessage(error ? error.message : t("You have signed out."));
  };
  const signedIn = Boolean(session);
  return (
    <>
      <PageHeading
        eyebrow={t("YOUR SPACE")}
        title={t("The little details.")}
        detail={t("A few things that make mylvl yours.")}
        action={
          <button
            className="primary-button install-app-button"
            onClick={() => void installApp()}
            disabled={appInstalled}
          >
            {appInstalled ? <Check size={17} /> : <Download size={17} />}
            {appInstalled ? t("App installed") : t("Install app")}
          </button>
        }
      />
      <section className="panel settings-card language-settings" aria-labelledby="language-setting-title">
        <h3 id="language-setting-title">{t("App language")}</h3>
        <p>{t("Saved on this device")}</p>
        <label className="field-label" htmlFor="mylvl-language">{t("Language")}
          <select id="mylvl-language" value={locale} onChange={(event) => setLocale(event.target.value as "de-CH" | "en")}>
            <option value="de-CH">{t("Deutsch (Schweiz)")}</option>
            <option value="en">{t("English")}</option>
          </select>
        </label>
      </section>
      <GarminSettingsCard session={session} onDataChanged={() => window.dispatchEvent(new Event("mylvl:refresh-cloud-data"))} />
      <div className="settings-grid">
        <section className="panel settings-card account-settings">
          <div className="settings-card-icon">
            <Shield size={18} />
          </div>
          <h3>{t("Your account")}</h3>
          <p>
            {configured
              ? signedIn
                ? `Cloud profile for ${session?.user.email ?? t("your account")}.`
                : t("Sign in securely to sync your profile and activity history.")
              : t("Your progress is saved in this browser for now.")}
          </p>
          <div className="setting-status">
            <span className={cloudState === "ready" ? "status-online" : ""} />
            {configured
              ? signedIn
                ? cloudState === "loading"
                  ? t("Loading cloud data")
                  : cloudState === "error"
                    ? t("Cloud sync error")
                    : t("Cloud sync active")
                : t("Supabase ready")
              : t("Local demo mode")}
          </div>
          {configured ? (
            signedIn ? (
              <button
                className="secondary-button"
                onClick={() => void signOut()}
              >
                {t("Sign out")} <ArrowRight size={15} />
              </button>
            ) : (
              <div className="settings-auth-options">
                <button
                  className="secondary-button social-auth-button"
                  type="button"
                  disabled={authBusy}
                  onClick={() => void signInWithGoogle()}
                >
                  <span className="social-provider-mark google-mark" aria-hidden="true">G</span>
                  {t("Continue with Google / Gmail")}
                  <ArrowRight size={15} />
                </button>
                <div className="auth-divider"><span>{t("or use email")}</span></div>
                <form className="settings-auth-form" onSubmit={requestSignIn}>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder={t("you@example.com")}
                    aria-label={t("Email address")}
                  />
                  <button className="secondary-button" type="submit" disabled={authBusy}>
                    {authBusy ? "Sending…" : t("Email me a sign-in link")}
                    <ArrowRight size={15} />
                  </button>
                  <small className="auth-helper">{t("New accounts are created when you use your email link.")}</small>
                  {authMessage && <small role="status">{authMessage}</small>}
                </form>
              </div>
            )
          ) : (
            <div className="setup-hint">
              {t("Add")} <code>VITE_SUPABASE_URL</code> {t("and")}{" "}
              <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> {t("to enable sign-in.")}
            </div>
          )}
        </section>
        <section className="panel settings-card">
          <div className="settings-card-icon purple-icon">
            <Zap size={18} />
          </div>
          <h3>{t("Experience system")}</h3>
          <p>
            {t("Every completed activity is rewarded using the same clear set of rules.")}
          </p>
          <div className="setting-status">
            <span className="status-online" /> {t("XP rules are active")}
          </div>
          <button
            className="secondary-button"
            onClick={() => window.location.assign("/progress")}
          >
            {t("View your progression")} <ArrowRight size={15} />
          </button>
        </section>
        <section className="panel settings-card">
          <div className="settings-card-icon blue-icon">
            <Shield size={18} />
          </div>
          <h3>{t("Your data")}</h3>
          <p>
            {signedIn && cloudState === "ready"
              ? t("Your activities and avatar are saved to your account.")
              : signedIn
                ? t("Your cloud account is signed in, but sync needs attention.")
                : t("Activity data is saved in this browser on this device.")}
          </p>
          <div className="setting-status">
            <span
              className={
                signedIn && cloudState === "ready" ? "status-online" : ""
              }
            />
            {signedIn
              ? cloudState === "loading"
                ? t("Syncing with Supabase")
                : cloudState === "error"
                  ? t("Cloud sync needs attention")
                  : t("Backed up to your account")
              : t("Stored on this device")}
          </div>
          {!signedIn && (
            <button
              className="secondary-button"
              onClick={() => {
                localStorage.removeItem("mylvl-v1");
                window.location.reload();
              }}
            >
              {t("Reset demo data")} <ArrowDownRight size={15} />
            </button>
          )}
        </section>
      </div>
      <div className="settings-footnote">
        {t("mylvl is an early access prototype. Integrations are clearly marked until a secure provider connection is available.")}
      </div>
      {showInstallGuide && (
        <div
          className="modal-scrim"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowInstallGuide(false);
            }
          }}
        >
          <section
            className="install-help-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-help-title"
          >
            <div className="modal-head">
              <div>
                <div className="eyebrow">{t("TAKE MYLVL WITH YOU")}</div>
                <h2 id="install-help-title">{t("Install mylvl")}</h2>
              </div>
              <button
                className="icon-button"
                onClick={() => setShowInstallGuide(false)}
                aria-label={t("Close install instructions")}
              >
                <X size={18} />
              </button>
            </div>
            {isIosDevice() ? (
              <ol className="install-steps">
                <li>{t("Open this page in Safari.")}</li>
                <li>{t("Tap Share (the square with the arrow).")}</li>
                <li>{t("Choose “Add to Home Screen”, then tap “Add”.")}</li>
              </ol>
            ) : isAndroidDevice() ? (
              <ol className="install-steps">
                <li>{t("Open this page in Chrome.")}</li>
                <li>{t("Tap ⋮, then “Install app” or “Add to Home screen”.")}</li>
                <li>{t("Confirm by tapping “Install”.")}</li>
              </ol>
            ) : (
              <p className="install-help-copy">
                {t("On Android, open mylvl in Chrome and choose “Install app” from the ⋮ menu. On iPhone or iPad, open it in Safari, tap Share, then “Add to Home Screen”.")}
              </p>
            )}
            <button
              className="primary-button install-help-done"
              onClick={() => setShowInstallGuide(false)}
            >
              {t("Got it")}
            </button>
          </section>
        </div>
      )}
    </>
  );
}

function isIosDevice() {
  return (
    /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function isAndroidDevice() {
  return /Android/i.test(navigator.userAgent);
}

function ActivityModal({
  onClose,
  onSave,
  cameraAvailable,
}: {
  onClose: () => void;
  onSave: (activity: Activity) => Promise<boolean> | boolean;
  cameraAvailable: boolean;
}) {
  const [cameraMode, setCameraMode] = useState(false);
  const [noseCounterMode, setNoseCounterMode] = useState(false);
  const [type, setType] = useState<ActivityType>("Running");
  const [duration, setDuration] = useState("30");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [distance, setDistance] = useState("");
  const [calories, setCalories] = useState("");
  const [notes, setNotes] = useState("");
  if (cameraMode) return <ExerciseCamera onClose={() => setCameraMode(false)} onSave={onSave} />;
  if (noseCounterMode) return <NoseCounter onClose={() => setNoseCounterMode(false)} onSave={onSave} />;
  const save = (event: FormEvent) => {
    event.preventDefault();
    void onSave({
      id: crypto.randomUUID(),
      type,
      date: new Date(`${date}T12:00:00`).toISOString(),
      duration: Number(duration),
      distance: Number(distance) || undefined,
      calories: Number(calories) || undefined,
      notes,
      xp: activityXpPreview({
        type,
        duration: Number(duration) || 0,
        distance: Number(distance) || undefined,
        source: "manual",
      }),
      source: "manual",
      validationStatus: "unverified",
    });
  };
  return (
    <div
      className="modal-scrim"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form className="activity-modal" onSubmit={save}>
        <div className="modal-head">
          <div>
            <div className="eyebrow">{t("A WIN WORTH LOGGING")}</div>
            <h2>{t("Log an activity")}</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label={t("Close")}
          >
            <X size={18} />
          </button>
        </div>
        <p>{t("Capture the effort. We’ll take care of the XP.")}</p>
        <div className="exercise-entry-options">
          {cameraAvailable && <button type="button" className="secondary-button camera-entry-button" onClick={() => setCameraMode(true)}><Camera size={16}/> {t("Record push-ups, squats, sit-ups or plank with camera")}</button>}
          <button type="button" className="secondary-button camera-entry-button nose-counter-entry-button" onClick={() => setNoseCounterMode(true)}>{t("Push-ups · Nose counter (no camera)")}</button>
        </div>
        <label className="field-label">
          {t("Activity type")}
          <select
            value={type}
            onChange={(e) => setType(e.target.value as ActivityType)}
          >
            {activityTypes.map((item) => (
              <option key={item} value={item}>{t(item as TranslationKey)}</option>
            ))}
          </select>
        </label>
        <div className="form-grid">
          <label className="field-label">
            {t("Date")}
            <input
              required
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label className="field-label">
            {t("Duration (min)")}
            <input
              required
              type="number"
              min="1"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            />
          </label>
          <label className="field-label">
            {t("Distance (km)")}
            <input
              type="number"
              min="0"
              step="0.01"
              value={distance}
              onChange={(e) => setDistance(e.target.value)}
            />
          </label>
          <label className="field-label">
            {t("Calories")}
            <input
              type="number"
              min="0"
              value={calories}
              onChange={(e) => setCalories(e.target.value)}
            />
          </label>
        </div>
        <label className="field-label">
          {t("Notes")} <span className="optional">{t("OPTIONAL")}</span>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t("How did it feel?")}
          />
        </label>
        <div className="modal-reward">
          <div className="reward-icon">
            <Zap size={17} fill="currentColor" />
          </div>
          <span>
            <b>{t("Your reward")}</b>
            <small>{t("Manual logs are saved without EXP.")}</small>
          </span>
          <strong>
            +{activityXpPreview({
              type,
              duration: Number(duration) || 0,
              distance: Number(distance) || undefined,
              source: "manual",
            })} XP
          </strong>
        </div>
        <button className="primary-button modal-submit" type="submit">
          <Check size={16} /> {t("Save activity")}
        </button>
      </form>
    </div>
  );
}


