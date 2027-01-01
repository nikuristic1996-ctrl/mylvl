import { FlaskConical, HeartPulse, WifiOff, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { possibleDuplicates } from "../../shared/domain/sync/crossSource.ts";
import { activityIdentity } from "../../shared/domain/sync/externalActivity.ts";
import { CpButton } from "../components/cp/ui";
import { formatLocaleDate, formatMeasure, formatShortDuration, t } from "../i18n/i18n";
import { useLanguage } from "../i18n/i18nProvider";
import type { AccountDeletion } from "./accountDeletion.ts";
import { AccountDeletionCard } from "./AccountDeletionCard";
import type { AccountAccess } from "../platform/types.ts";
import { nativeText, type NativeCopyKey } from "./copy.ts";
import type { AuthLinkResult } from "./deepLinks.ts";
import { createHealthSession, type HealthView } from "./health/healthSession.ts";
import type { HealthAvailability, MylvlHealthPlugin } from "./health/plugin.ts";
import type { AuthStorage } from "./secureStorage.ts";
import "./native.css";

export const NETWORK_EVENT = "mylvl:native-network";
export const AUTH_LINK_EVENT = "mylvl:native-auth-link";
export const ACCOUNT_DELETED_EVENT = "mylvl:native-account-deleted";

/** Offline notice and the outcome of a sign-in link; rendered next to the app. */
const problemOf = (result: AuthLinkResult | null): NativeCopyKey | null => (result === null || result === "signed-in" || result === "ignored" ? null : result);
export function NativeOverlay({ initialOnline, initialLink, deletedText }: { initialOnline: () => boolean; initialLink: () => AuthLinkResult | null; deletedText: NativeCopyKey }) {
  useLanguage();
  const [online, setOnline] = useState(initialOnline);
  const [problem, setProblem] = useState(() => problemOf(initialLink()));
  const [deleted, setDeleted] = useState(false);
  useEffect(() => {
    // A link that started the app can be answered before this effect runs.
    setOnline(initialOnline());
    setProblem(problemOf(initialLink()));
    const network = (event: Event) => setOnline((event as CustomEvent<boolean>).detail);
    const link = (event: Event) => setProblem(problemOf((event as CustomEvent<AuthLinkResult>).detail));
    const removed = () => setDeleted(true);
    window.addEventListener(NETWORK_EVENT, network);
    window.addEventListener(ACCOUNT_DELETED_EVENT, removed);
    window.addEventListener(AUTH_LINK_EVENT, link);
    return () => { window.removeEventListener(ACCOUNT_DELETED_EVENT, removed); window.removeEventListener(NETWORK_EVENT, network); window.removeEventListener(AUTH_LINK_EVENT, link); };
  }, [initialOnline, initialLink]);
  if (online && !problem && !deleted) return null;
  return (
    <div className="native-notices">
      {!online && <div className="native-notice" role="status" data-testid="native-offline"><WifiOff size={16} aria-hidden="true" /><span>{nativeText("offline")}</span></div>}
      {deleted && (
        <div className="native-notice" role="status" data-testid="native-account-deleted">
          <span>{nativeText(deletedText)}</span>
          <button type="button" aria-label={nativeText("dismiss")} onClick={() => setDeleted(false)}><X size={16} /></button>
        </div>
      )}
      {problem && (
        <div className="native-notice is-error" role="alert" data-testid="native-auth-problem">
          <span>{nativeText(problem)}</span>
          <button type="button" aria-label={nativeText("dismiss")} onClick={() => setProblem(null)}><X size={16} /></button>
        </div>
      )}
    </div>
  );
}

export function DemoSignIn({ demo, onUseDemo }: { demo: { email: string; password: string } | null; onUseDemo: (email: string, password: string) => void }) {
  useLanguage();
  return (
    <div className="native-hint" data-testid="native-test-build">
      <b><FlaskConical size={16} aria-hidden="true" /> {nativeText(demo ? "demoTitle" : "readonlyTitle")}</b>
      <p>{nativeText(demo ? "demoText" : "readonlyText")}</p>
      {demo && <CpButton block size="lg" onClick={() => onUseDemo(demo.email, demo.password)}>{nativeText("demoStart")}</CpButton>}
    </div>
  );
}

export type HealthSetup = { plugin: MylvlHealthPlugin; source: "apple_health" | "health_connect"; storage: AuthStorage };

export function NativeSettings({ access, health, deletion, profile, userId }: { access: AccountAccess; health: HealthSetup | null; deletion: AccountDeletion | null; profile: string; userId: string | null }) {
  useLanguage();
  return (
    <>
      {health && userId && <HealthCard key={userId} setup={health} userId={userId} />}
      {deletion && userId && <AccountDeletionCard key={`delete-${userId}`} access={access} deletion={deletion} onDeleted={() => window.dispatchEvent(new Event(ACCOUNT_DELETED_EVENT))} />}
      <section className="cp-card settings-group" aria-label={nativeText("appTitle")} data-testid="native-app-info">
        <p className="settings-note">{nativeText("version")}: {__MYLVL_BUILD_COMMIT__} · {profile}</p>
      </section>
    </>
  );
}

function HealthCard({ setup, userId }: { setup: HealthSetup; userId: string }) {
  const [availability, setAvailability] = useState<HealthAvailability | null>(null);
  const [view, setView] = useState<HealthView | null>(null);
  const [denied, setDenied] = useState(false);
  const session = useRef<ReturnType<typeof createHealthSession> | null>(null);
  useEffect(() => {
    let live = true;
    const created = createHealthSession({ ...setup, userId, onChange: (next) => { if (live) setView(next); } });
    session.current = created;
    const check = () => setup.plugin.getAvailability().then(({ status }) => status, () => "unsupported" as const).then((status) => {
      if (live) setAvailability(status);
      return status;
    });
    void check().then((status) => { if (live && status === "available") return created.start(); });
    // Back from the system settings: access may have been revoked or Health Connect installed meanwhile.
    const visible = () => { if (document.visibilityState === "visible") void check().then((status) => { if (live && status === "available") return created.sync("app_start"); }); };
    document.addEventListener("visibilitychange", visible);
    return () => { live = false; created.close(); document.removeEventListener("visibilitychange", visible); };
  }, [setup, userId]);
  if (!availability) return null;
  const store = setup.source === "apple_health" ? "Apple Health" : "Health Connect";
  const duplicates = possibleDuplicates(view?.activities ?? []);
  const settings = () => void setup.plugin.openSettings().catch(() => undefined);
  return (
    <section className="cp-card settings-group" aria-labelledby="native-health-title" data-testid="native-health">
      <div className="settings-card-head">
        <span className="settings-icon is-coral" aria-hidden="true"><HeartPulse size={18} /></span>
        <h3 id="native-health-title">{nativeText("healthTitle")}</h3>
      </div>
      {availability !== "available" ? (
        <>
          <p className="settings-note">{nativeText(availability === "not_installed" ? "healthInstall" : availability === "update_required" ? "healthUpdate" : "healthUnsupported")}</p>
          {availability !== "unsupported" && <CpButton variant="secondary" size="sm" onClick={settings}>{nativeText("healthStore")}</CpButton>}
        </>
      ) : !view?.consented ? (
        <>
          <p className="settings-note">{nativeText("healthIntro", { store })}</p>
          {denied && <p className="garmin-error" role="alert">{nativeText("healthDenied")}</p>}
          <CpButton size="sm" onClick={() => {
            setDenied(false);
            void session.current?.consent().then((status) => setDenied(status === "denied"), () => setDenied(true));
          }}>{nativeText("healthAgree")}</CpButton>
        </>
      ) : (
        <>
          {view.result?.error && <p className="garmin-error" role="alert">{nativeText(`err_${view.result.error}`)}</p>}
          {view.access === "partial" && <p className="settings-note" data-testid="native-health-partial">{nativeText("healthPartial")}</p>}
          {view.lastSuccessAt && <p className="settings-note">{nativeText("healthLast", { time: formatLocaleDate(view.lastSuccessAt, { dateStyle: "short", timeStyle: "short" }) })}</p>}
          {view.result?.status === "completed" && view.activities.length === 0 && <p className="settings-note">{nativeText("healthNone")}</p>}
          <ul className="native-health-list">
            {view.activities.slice(0, 20).map((activity) => (
              <li key={activityIdentity(activity)}>
                <b>{t(activity.type)}</b>
                <span>{[formatLocaleDate(activity.startedAt, { dateStyle: "short", timeStyle: "short" }), formatShortDuration(activity.durationSeconds / 60),
                  activity.distanceMeters === null ? "" : `${formatMeasure(activity.distanceMeters / 1000)} km`,
                  activity.averageHeartRateBpm === null ? "" : `${Math.round(activity.averageHeartRateBpm)} bpm`,
                  duplicates.has(activityIdentity(activity)) ? nativeText("healthDuplicate") : ""].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
          <div className="native-health-actions">
            <CpButton size="sm" loading={view.syncing} disabled={view.syncing} onClick={() => void session.current?.sync("manual")}>{nativeText(view.syncing ? "healthSyncing" : "healthSync")}</CpButton>
            <CpButton variant="secondary" size="sm" onClick={settings}>{nativeText("healthSettings")}</CpButton>
            <CpButton variant="secondary" size="sm" onClick={() => void session.current?.withdraw()}>{nativeText("healthOff")}</CpButton>
          </div>
        </>
      )}
    </section>
  );
}
