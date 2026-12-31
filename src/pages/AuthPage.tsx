import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, KeyRound, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { authRedirectUrl, isNativeApp, openAuthPage, PlatformSignInHint } from "#platform";
import { CpLogo } from "../components/cp/CpLogo";
import { CpButton } from "../components/cp/ui";
import { t } from "../i18n/i18n";
import { supabase } from "../services/supabase";
import "../features/auth/auth.css";

type Mode = "signin" | "signup" | "forgot" | "reset";

function safeReturnPath(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  return typeof from === "string" && from.startsWith("/") && !from.startsWith("//") && !from.startsWith("/auth") ? from : "/";
}

function friendlyAuthError(error: unknown, mode: Mode): string {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  if (message.includes("invalid login credentials") || message.includes("invalid_credentials")) return t("Email or password is incorrect.");
  if (message.includes("email not confirmed")) return t("Confirm your email using the link we sent before signing in.");
  if (message.includes("password should be at least") || message.includes("password is too short")) return t("Choose a longer password and try again.");
  if (message.includes("rate limit") || message.includes("too many requests")) return t("Too many attempts. Wait a moment and try again.");
  return mode === "reset" ? t("The password could not be updated. Request a new reset link and try again.") : t("Authentication could not be completed. Check your connection and try again.");
}

export function AuthPage({ ready, recoveryEvent = false, initialNotice = "" }: { ready: boolean; recoveryEvent?: boolean; initialNotice?: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const queryMode = new URLSearchParams(location.search).get("mode");
  const [mode, setMode] = useState<Mode>(queryMode === "signup" ? "signup" : queryMode === "recovery" || recoveryEvent ? "reset" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(initialNotice);
  const configured = Boolean(supabase);
  const returnPath = safeReturnPath(location.state);

  useEffect(() => {
    if (recoveryEvent || queryMode === "recovery") setMode("reset");
    else if (queryMode === "signup") setMode("signup");
  }, [queryMode, recoveryEvent]);

  const changeMode = (next: Mode) => {
    setMode(next);
    setError("");
    setNotice("");
    setPassword("");
    setConfirmPassword("");
    const search = next === "signup" ? "?mode=signup" : next === "reset" ? "?mode=recovery" : "";
    navigate({ pathname: "/auth", search }, { replace: true, state: location.state });
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || busy) return;
    setError("");
    setNotice("");
    if (mode === "signup" && password !== confirmPassword) {
      setError(t("Passwords do not match."));
      return;
    }
    setBusy(true);
    try {
      if (mode === "signin") {
        const { data, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) throw authError;
        if (data.session) navigate(returnPath, { replace: true });
      } else if (mode === "signup") {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: authRedirectUrl() },
        });
        if (authError) throw authError;
        if (data.session) navigate(returnPath, { replace: true });
        else setNotice(t("Check your inbox to verify your email. You can sign in after confirming it."));
      } else if (mode === "forgot") {
        // Reuse the existing site-origin redirect allowlist. App routes to the recovery form from the
        // PASSWORD_RECOVERY auth event after Supabase returns to this already-configured origin.
        const { error: authError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: authRedirectUrl() });
        if (authError) throw authError;
        // Same confirmation for known and unknown addresses to avoid account enumeration.
        setNotice(t("If an account matches that address, a password reset link is on its way."));
      } else {
        const { error: authError } = await supabase.auth.updateUser({ password });
        if (authError) throw authError;
        setNotice(t("Your password has been updated. You are signed in."));
        window.setTimeout(() => navigate("/", { replace: true }), 500);
      }
    } catch (authError) {
      setError(friendlyAuthError(authError, mode));
    } finally {
      setBusy(false);
    }
  };

  const googleSignIn = async (provider: "google" | "apple" = "google") => {
    if (!supabase || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data, error: authError } = await supabase.auth.signInWithOAuth({
        provider,
        // Keep the same site-origin callback already used by MYLVL. The Supabase provider callback remains
        // configured in Supabase; this URL is the app redirect allowlist entry, not a new OAuth client.
        // Native apps show the provider page in the system browser sheet and return through a deep link.
        options: { redirectTo: authRedirectUrl(), ...(isNativeApp ? { skipBrowserRedirect: true } : {}) },
      });
      if (authError) throw authError;
      if (isNativeApp && data.url) {
        await openAuthPage(data.url);
        setBusy(false);
      }
    } catch (authError) {
      setError(friendlyAuthError(authError, mode));
      setBusy(false);
    }
  };

  /** Demo button of the native test build (PlatformSignInHint); the normal password sign-in with given values. */
  const signInWith = async (demoEmail: string, demoPassword: string) => {
    if (!supabase || busy) return;
    setBusy(true);
    setError("");
    const { error: authError } = await supabase.auth.signInWithPassword({ email: demoEmail, password: demoPassword });
    if (authError) setError(friendlyAuthError(authError, "signin"));
    setBusy(false);
  };

  const sendEmailLink = async () => {
    if (!supabase || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error: authError } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: authRedirectUrl(), shouldCreateUser: true },
      });
      if (authError) throw authError;
      setNotice(t("If the address matches an account, a secure sign-in link is on its way."));
    } catch (authError) {
      setError(friendlyAuthError(authError, mode));
    } finally {
      setBusy(false);
    }
  };

  const title = mode === "signup" ? t("Create your MYLVL account")
    : mode === "forgot" ? t("Reset your password")
      : mode === "reset" ? t("Choose a new password") : t("Welcome back");
  const showEmail = mode !== "reset";
  const showPasswordInput = mode !== "forgot";
  return (
    <main className="auth-page" data-testid="auth-page">
      <div className="auth-glow auth-glow-one" aria-hidden="true" />
      <div className="auth-glow auth-glow-two" aria-hidden="true" />
      <header className="auth-brand" aria-label="MYLVL">
        <CpLogo size={42} />
        <span><b>MYLVL</b><small>{t("Your training, your progress")}</small></span>
      </header>
      <section className="auth-card cp-card" aria-labelledby="auth-title">
        <div className="auth-card-kicker"><ShieldCheck size={16} aria-hidden="true" /> {t("YOUR SPACE, SAFELY")}</div>
        <h1 id="auth-title">{title}</h1>
        <p className="auth-intro">{mode === "signup" ? t("Create a private account to keep your profile and training history together.")
          : mode === "reset" ? t("Set a new password for your account.")
            : mode === "forgot" ? t("Enter your email and we will send a secure reset link if an account matches.")
              : t("Sign in to open your personal profile and training history.")}</p>

        {!ready && <div className="auth-loading" role="status"><span className="auth-spinner" />{t("Checking your session…")}</div>}
        {!configured && <div className="auth-alert" role="alert">{t("Account sign-in is temporarily unavailable. Please try again later.")}</div>}
        {ready && configured && PlatformSignInHint && <PlatformSignInHint onUseDemo={(demoEmail, demoPassword) => void signInWith(demoEmail, demoPassword)} onApple={() => void googleSignIn("apple")} />}
        {ready && configured && mode === "signin" && <>
          <CpButton variant="secondary" block size="lg" className="auth-google" disabled={busy} onClick={() => void googleSignIn()} icon={<span className="auth-google-mark" aria-hidden="true">G</span>}>
            {t("Sign in with Google")}
          </CpButton>
          <div className="auth-divider"><span>{t("or continue with email")}</span></div>
        </>}

        {ready && configured && <form className="auth-form" onSubmit={(event) => void submit(event)} noValidate={false}>
          {showEmail && <label className="auth-field">
            <span>{t("Email address")}</span>
            <span className="auth-input-wrap"><Mail size={17} aria-hidden="true" /><input autoComplete="email" type="email" inputMode="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder={t("you@example.com")} /></span>
          </label>}
          {showPasswordInput && <label className="auth-field">
            <span>{mode === "reset" ? t("New password") : t("Password")}</span>
            <span className="auth-input-wrap"><LockKeyhole size={17} aria-hidden="true" /><input autoComplete={mode === "signup" ? "new-password" : mode === "reset" ? "new-password" : "current-password"} type={showPassword ? "text" : "password"} required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} />
              <button className="auth-show-password" type="button" aria-label={showPassword ? t("Hide password") : t("Show password")} aria-pressed={showPassword} onClick={() => setShowPassword((shown) => !shown)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
            </span>
          </label>}
          {mode === "signup" && <label className="auth-field">
            <span>{t("Confirm password")}</span>
            <span className="auth-input-wrap"><KeyRound size={17} aria-hidden="true" /><input autoComplete="new-password" type={showPassword ? "text" : "password"} required minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></span>
          </label>}
          {mode === "signin" && <button className="auth-text-action auth-forgot" type="button" onClick={() => changeMode("forgot")}>{t("Forgot password?")}</button>}
          {error && <p className="auth-message is-error" role="alert">{error}</p>}
          {notice && <p className="auth-message is-success" role="status">{notice}</p>}
          <CpButton variant="primary" size="lg" block type="submit" loading={busy} disabled={!configured || busy}>
            {mode === "signup" ? t("Create an account") : mode === "forgot" ? t("Send reset link") : mode === "reset" ? t("Update password") : t("Sign in")}
          </CpButton>
          {mode === "signin" && <button className="auth-text-action auth-link-signin" type="button" disabled={busy} onClick={() => void sendEmailLink()}>{t("Email me a secure sign-in link")}</button>}
        </form>}

        {ready && configured && mode === "signin" && <p className="auth-switch">{t("New to MYLVL?")} <button type="button" className="auth-text-action" onClick={() => changeMode("signup")}>{t("Create an account")}</button></p>}
        {ready && configured && mode === "signup" && <p className="auth-switch">{t("Already have an account?")} <button type="button" className="auth-text-action" onClick={() => changeMode("signin")}>{t("Sign in")}</button></p>}
        {ready && configured && mode === "forgot" && <p className="auth-switch"><button type="button" className="auth-text-action" onClick={() => changeMode("signin")}>{t("Back to sign in")}</button></p>}
        {ready && configured && mode === "reset" && notice && <p className="auth-switch"><button type="button" className="auth-text-action" onClick={() => navigate("/", { replace: true })}>{t("Continue")}</button></p>}
      </section>
      <footer className="auth-footer"><LockKeyhole size={14} aria-hidden="true" />{t("Your account data stays private to you.")}</footer>
    </main>
  );
}
