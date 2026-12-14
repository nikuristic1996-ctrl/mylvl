import { Bell, ChevronRight, Flame, Menu, X, Zap } from "lucide-react";
import type { ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { CharacterThumb } from "../components/cp/Character";
import { CpLogo, PawIcon } from "../components/cp/CpLogo";
import { formatLocaleDate, t, tFormat, tSafe } from "../i18n/i18n";
import type { SeasonSnapshot } from "../services/supabaseData";
import type { Avatar } from "../state/appData.ts";
import { isNavActive, menuNav, mobileNav, nav, pageTitleKey, secondaryNav } from "./navigation";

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
 * Global frame of CP – Coach Peki (Phase 8.2, navigation 8.4c): PWA update notice, compact header (brand, date,
 * status symbols, menu button right of the bell), desktop sidebar, page area and the five-entry bottom navigation
 * with the raised CP entry in the exact centre.
 * Streaks and notifications are not implemented yet: their header symbols are marked as concepts and never
 * show numbers.
 */
export function AppShell({ avatar, level, season, seasonLoading, updateAvailable, onApplyUpdate, onDismissUpdate, children, overlays }: AppShellProps) {
  const location = useLocation();
  const pageTitle = t(pageTitleKey(location.pathname));
  const today = formatLocaleDate(new Date(), { weekday: "short", day: "numeric", month: "short" });
  const menuActive = isNavActive(menuNav, location.pathname);
  return (
    <div className="app-shell cp-shell">
      {updateAvailable && (
        <div className="pwa-update-banner" role="status" aria-live="polite">
          <span>{t("A new version of CP – Coach Peki is available.")}</span>
          <button type="button" onClick={onApplyUpdate}>{t("Update")}</button>
          <button type="button" className="pwa-update-dismiss" aria-label={t("Dismiss update notice")} onClick={onDismissUpdate}><X size={16} /></button>
        </div>
      )}
      <aside className="sidebar cp-sidebar">
        <Link to="/" className="brand cp-brand" aria-label={t("CP – Coach Peki home")}>
          <CpLogo size={34} />
          <span><b>CP</b><small>{t("Coach Peki")}</small></span>
        </Link>
        <nav className="side-nav cp-side-nav" aria-label={t("Main navigation")}>
          {nav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === "/"} className={({ isActive }) => `nav-link${isActive ? " active" : ""}${item.center ? " is-cp" : ""}`}>
              {item.center ? <PawIcon size={18} /> : <item.icon size={18} strokeWidth={1.8} />}
              <span>{t(item.label)}</span>
            </NavLink>
          ))}
          <div className="cp-side-group">{t("More")}</div>
          {secondaryNav.map((item) => (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
              <item.icon size={17} strokeWidth={1.8} />
              <span>{t(item.label)}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <Link to="/progress" className="season-card">
            <div className="season-icon"><Zap size={16} fill="currentColor" /></div>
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
          </Link>
          <Link to="/menu" className="profile-mini">
            <CharacterThumb avatar={avatar} size={36} />
            <span>
              <b>{avatar.name}</b>
              <small>{tFormat("Level {level}", { level: level.level })}</small>
            </span>
            <ChevronRight size={15} />
          </Link>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar cp-header">
          <Link to="/" className="mobile-brand cp-header-brand" aria-label={t("CP – Coach Peki home")}>
            <CpLogo size={32} />
            <b>CP</b>
          </Link>
          <span className="cp-header-date">{today}</span>
          <div className="breadcrumb cp-header-title">{pageTitle}</div>
          <div className="top-actions cp-header-actions">
            <span className="cp-status-chip is-concept" title={t("Streaks are a concept and not available yet.")}>
              <Flame size={15} />
              <span className="sr-only">{t("Streaks are a concept and not available yet.")}</span>
              <span aria-hidden="true">–</span>
            </span>
            <button type="button" className="cp-icon-button is-concept" disabled aria-label={t("Notifications (not available yet)")} title={t("Notifications (not available yet)")}>
              <Bell size={18} />
            </button>
            <Link to={menuNav.to} className={`cp-icon-button cp-menu-button${menuActive ? " active" : ""}`} aria-label={t("Menu")} title={t("Menu")} aria-current={menuActive ? "page" : undefined}>
              <Menu size={20} strokeWidth={2} />
            </Link>
          </div>
        </header>
        <div className="content-wrap">
          {children}
        </div>
      </main>
      <nav className="mobile-nav cp-bottom-nav" aria-label={t("Main navigation")}>
        {mobileNav.map((item) => {
          const active = isNavActive(item, location.pathname);
          return (
            <Link key={item.to} to={item.to} aria-current={active ? "page" : undefined} className={`mobile-nav-link${active ? " active" : ""}${item.center ? " is-cp" : ""}`}>
              <span className="cp-nav-icon">{item.center ? <PawIcon size={24} /> : <item.icon size={21} strokeWidth={1.9} />}</span>
              <span className="cp-nav-label">{t(item.label)}</span>
            </Link>
          );
        })}
      </nav>
      {overlays}
    </div>
  );
}
