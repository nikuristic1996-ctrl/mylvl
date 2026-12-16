import type { Session } from "@supabase/supabase-js";
import { ArrowDownRight, ArrowRight, Check, Download, Shield, X, Zap } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import type { AppInstallPromptEvent } from "../hooks/usePwa";
import { CpSubHeader } from "../components/cp/ui";
import { GarminSettingsCard } from "../features/garmin/GarminSettingsCard";
import { t, tFormat } from "../i18n/i18n";
import { useLanguage } from "../i18n/i18nProvider";
import { supabase } from "../services/supabase";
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
  return (
    <>
      <CpSubHeader
        title={t("Settings")}
        eyebrow={t("YOUR SPACE")}
        detail={<><b>{t("The little details.")}</b> <span>{t("A few things that make mylvl yours.")}</span></>}
        back="/menu"
        backLabel={t("Back to menu")}
        action={
          <button
            id="install"
            className="primary-button install-app-button"
            onClick={() => void installApp()}
            disabled={appInstalled}
          >
            {appInstalled ? <Check size={17} /> : <Download size={17} />}
            {appInstalled ? t("App installed") : t("Install app")}
          </button>
        }
      />
      <section id="language" className="panel settings-card language-settings" aria-labelledby="language-setting-title">
        <h3 id="language-setting-title">{t("App language")}</h3>
        <p>{t("Saved on this device")}</p>
        <label className="field-label" htmlFor="mylvl-language">{t("Language")}
          <select id="mylvl-language" value={locale} aria-busy={switching} onChange={(event) => void setLocale(event.target.value as "de-CH" | "en")}>
            <option value="de-CH">{t("Deutsch (Schweiz)")}</option>
            <option value="en">{t("English")}</option>
          </select>
        </label>
        {switchFailed && <p className="garmin-error" role="alert">{t("The language could not be loaded. Check your connection and try again.")}</p>}
      </section>
      <div id="garmin" />
      <GarminSettingsCard scope={scope} onDataChanged={() => window.dispatchEvent(new Event("mylvl:refresh-cloud-data"))} />
      <div className="settings-grid">
        <section id="account" className="panel settings-card account-settings">
          <div className="settings-card-icon">
            <Shield size={18} />
          </div>
          <h3>{t("Your account")}</h3>
          <p>
            {configured
              ? signedIn
                ? tFormat("Cloud profile for {account}.", { account: session?.user.email ?? t("your account") })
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
        <section id="experience" className="panel settings-card">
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
