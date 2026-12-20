import type { Session } from "@supabase/supabase-js";
import { ArrowRight, Check, ChevronRight, Database, Download, Globe, LogOut, RotateCcw, UserRound, X, Zap } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import type { AppInstallPromptEvent } from "../hooks/usePwa";
import { Link } from "react-router-dom";
import { CpButton, CpSubHeader } from "../components/cp/ui";
import { GarminSettingsCard } from "../features/garmin/GarminSettingsCard";
import { t, tFormat } from "../i18n/i18n";
import { useLanguage } from "../i18n/i18nProvider";
import { supabase } from "../services/supabase";
import "../features/settings/settings.css";
import type { SessionScope } from "../state/sessionScope.ts";

export function SettingsPage({
  session,
  scope,
  cloudState,
  installPrompt,
  appInstalled,
  onInstallPromptConsumed,
  signOutNotice,
  onSignOutNotice,
}: {
  session: Session | null;
  /** Sign-in the Garmin card acts for (see ../state/sessionScope.ts). */
  scope: SessionScope;
  cloudState: "local" | "loading" | "ready" | "error";
  installPrompt: AppInstallPromptEvent | null;
  appInstalled: boolean;
  onInstallPromptConsumed: () => void;
  /** Result of the last sign-out. Kept by the app because the page starts fresh after every sign-in change. */
  signOutNotice: string;
  onSignOutNotice: (message: string) => void;
}) {
  const { locale, setLocale, switching, switchFailed } = useLanguage();
  const configured = Boolean(supabase);
  const [email, setEmail] = useState("");
  const [ownAuthMessage, setOwnAuthMessage] = useState("");
  const authMessage = ownAuthMessage || signOutNotice;
  const setAuthMessage = (message: string) => { setOwnAuthMessage(message); onSignOutNotice(""); };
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
    onSignOutNotice(error ? error.message : t("You have signed out."));
  };
  const signedIn = Boolean(session);
  // Menu entries link to a section of this page (/settings#garmin …): scroll it into view once.
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return;
    document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start" });
  }, [hash]);
  const cloudText = configured
    ? signedIn
      ? cloudState === "loading" ? t("Loading cloud data") : cloudState === "error" ? t("Cloud sync error") : t("Cloud sync active")
      : t("Supabase ready")
    : t("Local demo mode");
  const dataText = signedIn
    ? cloudState === "loading" ? t("Syncing with Supabase") : cloudState === "error" ? t("Cloud sync needs attention") : t("Backed up to your account")
    : t("Stored on this device");
  // Phase 9.5g: compact settings in the CP design. Normal settings first (account, app, Garmin, EXP system), data and
  // administration at the end. Every action, confirmation and request is unchanged; no new settings.
  return (
    <div className="settings-page">
      <CpSubHeader title={t("Settings")} back="/menu" backLabel={t("Back to menu")} />
      <section id="account" className="cp-card settings-group" aria-labelledby="account-title">
        <div className="settings-card-head">
          <span className="settings-icon is-mint" aria-hidden="true"><UserRound size={18} /></span>
          <h3 id="account-title">{t("Your account")}</h3>
          <span className={`settings-chip ${signedIn && cloudState === "ready" ? "is-on" : cloudState === "error" && signedIn ? "is-alert" : "is-muted"}`}>{cloudText}</span>
        </div>
        <p className="settings-note">
          {configured
            ? signedIn
              ? tFormat("Cloud profile for {account}.", { account: session?.user.email ?? t("your account") })
              : t("Sign in securely to sync your profile and activity history.")
            : t("Your progress is saved in this browser for now.")}
        </p>
        {configured ? (
          signedIn ? (
            <CpButton variant="secondary" size="sm" icon={<LogOut size={15} />} onClick={() => void signOut()}>{t("Sign out")}</CpButton>
          ) : (
            <div className="settings-auth-options">
              <CpButton variant="secondary" block className="social-auth-button" disabled={authBusy} onClick={() => void signInWithGoogle()}
                icon={<span className="social-provider-mark google-mark">G</span>}>
                {t("Continue with Google / Gmail")}
              </CpButton>
              <div className="auth-divider"><span>{t("or use email")}</span></div>
              <form className="settings-auth-form" onSubmit={requestSignIn}>
                <input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder={t("you@example.com")} aria-label={t("Email address")} />
                <CpButton variant="primary" block type="submit" loading={authBusy} icon={<ArrowRight size={16} />}>{t("Email me a sign-in link")}</CpButton>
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
      <section className="cp-card settings-group settings-list-card" aria-label={t("App")}>
        <div id="language" className="settings-row">
          <span className="settings-icon is-blue" aria-hidden="true"><Globe size={18} /></span>
          <span className="settings-row-main"><h3 id="language-setting-title">{t("App language")}</h3><small>{t("Saved on this device")}</small></span>
          <select id="mylvl-language" value={locale} aria-busy={switching} aria-labelledby="language-setting-title" onChange={(event) => void setLocale(event.target.value as "de-CH" | "en")}>
            <option value="de-CH">{t("Deutsch (Schweiz)")}</option>
            <option value="en">{t("English")}</option>
          </select>
        </div>
        {switchFailed && <p className="garmin-error" role="alert">{t("The language could not be loaded. Check your connection and try again.")}</p>}
        <div className="settings-row">
          <span className="settings-icon is-coral" aria-hidden="true"><Download size={18} /></span>
          <span className="settings-row-main"><h3>{t("Install app")}</h3><small>{appInstalled ? t("App installed") : t("Add mylvl to your home screen")}</small></span>
          <CpButton id="install" variant="secondary" size="sm" className="install-app-button" onClick={() => void installApp()} disabled={appInstalled} icon={appInstalled ? <Check size={15} /> : <Download size={15} />}>
            {appInstalled ? t("App installed") : t("Install app")}
          </CpButton>
        </div>
        <Link id="experience" to="/progress" className="settings-row is-link">
          <span className="settings-icon is-mint" aria-hidden="true"><Zap size={18} /></span>
          <span className="settings-row-main"><h3>{t("Experience system")}</h3><small>{t("XP rules are active")} · {t("View your progression")}</small></span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      </section>
      <div id="garmin" />
      <GarminSettingsCard scope={scope} onDataChanged={() => window.dispatchEvent(new Event("mylvl:refresh-cloud-data"))} />
      <section className="cp-card settings-group settings-list-card" aria-labelledby="data-title">
        <div className="settings-row">
          <span className="settings-icon is-blue" aria-hidden="true"><Database size={18} /></span>
          <span className="settings-row-main">
            <h3 id="data-title">{t("Your data")}</h3>
            <small>{signedIn && cloudState === "ready"
              ? t("Your activities and avatar are saved to your account.")
              : signedIn ? t("Your cloud account is signed in, but sync needs attention.") : t("Activity data is saved in this browser on this device.")}</small>
          </span>
          <span className={`settings-chip ${signedIn && cloudState === "ready" ? "is-on" : "is-muted"}`}>{dataText}</span>
        </div>
        {!signedIn && (
          <div className="settings-admin">
            <CpButton variant="danger" size="sm" icon={<RotateCcw size={15} />} onClick={() => {
              localStorage.removeItem("mylvl-v1");
              window.location.reload();
            }}>{t("Reset demo data")}</CpButton>
          </div>
        )}
      </section>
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
    </div>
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
