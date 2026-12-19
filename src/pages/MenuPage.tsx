import type { Session } from "@supabase/supabase-js";
import { Bell, BookOpen, ChevronRight, Cloud, Download, Globe, LogIn, LogOut, Settings, Shield, Sparkles, TrendingUp, Upload, Watch, Zap } from "lucide-react";
import { Link } from "react-router-dom";
import { levelForXp } from "../../shared/domain/exp/level.ts";
import { CharacterThumb } from "../components/cp/Character";
import { CpCard, CpConceptBadge, CpPageTitle } from "../components/cp/ui";
import { GARMIN_MENU_STATE_LABELS, garminMenuState, type GarminSyncSnapshot } from "../features/garmin/garminMenuStatus";
import { formatLocaleDate, formatLocaleNumber, t, tFormat, tSafe } from "../i18n/i18n";
import { useLanguage } from "../i18n/i18nProvider";
import { supabase } from "../services/supabase";
import type { SeasonSnapshot } from "../services/supabaseData";
import type { Avatar } from "../state/appData.ts";

/**
 * Menu (Phase 8.2, Stitch "Menü & Einstellungen"): profile, sync, knowledge and every settings entry. The
 * detailed controls (language, Garmin, account, PWA installation, demo data) stay on /settings, unchanged;
 * this page links to them. Sign-out uses the same call and notice as the settings page.
 * Phase 9.5c: the Garmin row shows the connection state and the last successful sync from the data loaded with the
 * cloud profile (no extra request, no sync button); every entry has its own icon.
 */
export function MenuPage({
  avatar,
  totalXp,
  level,
  season,
  session,
  cloudState,
  garminSync,
  garminImportCount,
  onSignOutNotice,
}: {
  avatar: Avatar;
  totalXp: number;
  level: ReturnType<typeof levelForXp>;
  season: SeasonSnapshot | null;
  session: Session | null;
  cloudState: "local" | "loading" | "ready" | "error";
  garminSync: GarminSyncSnapshot | null | undefined;
  garminImportCount: number;
  onSignOutNotice: (message: string) => void;
}) {
  const { locale } = useLanguage();
  const signedIn = Boolean(session);
  const signOut = async () => {
    const { error } = (await supabase?.auth.signOut()) ?? {};
    onSignOutNotice(error ? error.message : t("You have signed out."));
  };
  const syncLabel = !supabase ? t("Local demo mode") : !signedIn ? t("Not signed in") : cloudState === "loading" ? t("Loading cloud data") : cloudState === "error" ? t("Cloud sync error") : t("Cloud sync active");
  const garminState = garminMenuState({ signedIn: Boolean(supabase) && signedIn, cloudState, sync: garminSync, importedCount: garminImportCount });
  const garminSyncedAt = garminState === "connected" || garminState === "sync_failed" ? garminSync?.lastSuccessfulSyncAt ?? null : null;
  const garminDetail = garminState === "connected" || garminState === "sync_failed"
    ? (garminSyncedAt
        ? tFormat("Last sync: {date}", { date: formatLocaleDate(garminSyncedAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) })
        : t("Last sync: never"))
    : null;
  return (
    <>
      <CpPageTitle title={t("Menu")} />
      <CpCard className="cp-menu-profile" aria-label={t("Profile")}>
        <CharacterThumb avatar={avatar} size={48} />
        <div>
          <b>{tFormat("{name} · Level {level}", { name: avatar.name || t("Your avatar"), level: formatLocaleNumber(level.level) })}</b>
          <small>{season ? `${tSafe(season.name)} · ` : ""}{tFormat("{exp} total EXP", { exp: formatLocaleNumber(totalXp) })}</small>
        </div>
        <Link to="/avatar" className="cp-pill">{t("Avatar")}</Link>
      </CpCard>

      <CpCard aria-labelledby="menu-sync-title">
        <div className="cp-section-title" style={{ marginTop: 0 }}>
          <h2 id="menu-sync-title">{t("App sync")}</h2>
          <span className={`cp-pill${signedIn && cloudState === "ready" ? "" : " is-coral"}`}><Cloud size={12} /> {syncLabel}</span>
        </div>
        <Link to="/settings#garmin" className="cp-list-row">
          <span className="cp-icon-tile"><Watch size={20} /></span>
          <span className="cp-list-main" data-testid="menu-garmin-status">
            <b>{t("Garmin Connect")}</b>
            <small><span className={`cp-menu-garmin-state is-${garminState}`}>{t(GARMIN_MENU_STATE_LABELS[garminState])}</span>{garminDetail ? <> · {garminDetail}</> : null}</small>
          </span>
          <ChevronRight size={18} />
        </Link>
      </CpCard>

      <Link to="/faq" className="cp-menu-feature" style={{ marginTop: 12 }}>
        <span className="cp-icon-tile is-coral"><BookOpen size={20} /></span>
        <span style={{ flex: 1 }}><b>{t("FAQ & knowledge library")}</b><small>{t("Coach Peki, training science, EXP, camera")}</small></span>
        <ChevronRight size={18} color="var(--cp-secondary)" />
      </Link>

      <CpCard className="cp-menu-list" aria-label={t("Settings")} as="div">
        <nav className="cp-list" aria-label={t("Menu")} style={{ marginTop: 0 }}>
          <Link to="/progress" className="cp-list-row"><TrendingUp size={20} /><span className="cp-list-main"><b>{t("Progress & seasons")}</b></span><ChevronRight size={18} /></Link>
          <Link to="/avatar" className="cp-list-row"><Sparkles size={20} /><span className="cp-list-main"><b>{t("Profile & avatar")}</b></span><ChevronRight size={18} /></Link>
          <Link to="/import" className="cp-list-row"><Upload size={20} /><span className="cp-list-main"><b>{t("Screenshot import")}</b></span><ChevronRight size={18} /></Link>
          <Link to="/settings#language" className="cp-list-row"><Globe size={20} /><span className="cp-list-main"><b>{t("Language")}</b></span><small className="cp-muted">{locale === "de-CH" ? t("Deutsch (Schweiz)") : t("English")}</small><ChevronRight size={18} /></Link>
          <Link to="/settings#experience" className="cp-list-row"><Zap size={20} /><span className="cp-list-main"><b>{t("Experience system")}</b></span><ChevronRight size={18} /></Link>
          <Link to="/settings#install" className="cp-list-row"><Download size={20} /><span className="cp-list-main"><b>{t("Install app")}</b></span><ChevronRight size={18} /></Link>
          <Link to="/settings#account" className="cp-list-row"><Shield size={20} /><span className="cp-list-main"><b>{t("Account, data & privacy")}</b></span><ChevronRight size={18} /></Link>
          <span className="cp-list-row" aria-disabled="true"><Bell size={20} /><span className="cp-list-main"><b>{t("Notifications")}</b></span><CpConceptBadge /></span>
          <Link to="/settings" className="cp-list-row"><Settings size={20} /><span className="cp-list-main"><b>{t("All settings")}</b></span><ChevronRight size={18} /></Link>
          {supabase && signedIn && (
            <button type="button" className="cp-list-row is-danger" onClick={() => void signOut()}><LogOut size={20} /><span className="cp-list-main"><b>{t("Sign out")}</b></span></button>
          )}
          {supabase && !signedIn && (
            <Link to="/settings#account" className="cp-list-row"><LogIn size={20} /><span className="cp-list-main"><b>{t("Sign in")}</b></span><ChevronRight size={18} /></Link>
          )}
        </nav>
      </CpCard>
    </>
  );
}
