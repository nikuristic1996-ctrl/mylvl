import { Bell, ChevronDown, ChevronRight, CircleHelp, Flame, X, Zap } from "lucide-react";
import type { ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { AvatarFace } from "../components/AvatarFace";
import { t, tFormat, tSafe } from "../i18n/i18n";
import type { SeasonSnapshot } from "../services/supabaseData";
import type { Avatar } from "../state/appData.ts";
import { mobileNav, nav } from "./navigation";

type AppShellProps = {
  avatar: Avatar;
  level: { level: number };
  season: SeasonSnapshot | null;
  /** Signed in and the cloud profile is still loading. */
  seasonLoading: boolean;
  updateAvailable: boolean;
  onApplyUpdate: () => void;
  onDismissUpdate: () => void;
  /** The routed page. */
  children: ReactNode;
  /** Dialogs and notices rendered above the shell (activity modal, toast). */
  overlays?: ReactNode;
};

/**
 * Global frame of the app: PWA update notice, desktop sidebar, top bar, page area and the mobile bottom
 * navigation. Navigation entries come from ./navigation; pages render as children.
 */
export function AppShell({ avatar, level, season, seasonLoading, updateAvailable, onApplyUpdate, onDismissUpdate, children, overlays }: AppShellProps) {
  const location = useLocation();
  const pageTitle =
    nav.find((item) => item.to === location.pathname)?.label ?? "Overview";
  return (
    <div className="app-shell">
      {updateAvailable && (
        <div className="pwa-update-banner" role="status" aria-live="polite">
          <span>{t("A new MYLVL version is available.")}</span>
          <button type="button" onClick={onApplyUpdate}>{t("Update")}</button>
          <button type="button" className="pwa-update-dismiss" aria-label={t("Dismiss update notice")} onClick={onDismissUpdate}><X size={16} /></button>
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
              <b>{season?.name ? tSafe(season.name) : t("No season scheduled")}</b>
              <span>
                {season
                  ? tFormat("Level {level} · {rank}", { level: season.progress.level, rank: tSafe(season.progress.rank) })
                  : seasonLoading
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
            <AvatarFace avatar={avatar} small />
            <span>
              <b>{avatar.name}</b>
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
            <AvatarFace avatar={avatar} small />
          </div>
        </header>
        <div className="content-wrap">
          {children}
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
      {overlays}
    </div>
  );
}
