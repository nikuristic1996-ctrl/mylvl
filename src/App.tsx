import { Check, X } from "lucide-react";
import { Suspense, useEffect, useRef, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { levelForXp } from "../shared/domain/exp/level.ts";
import { AppShell } from "./app/AppShell";
import { importChunk } from "./app/importChunk";
import { lazyRoute } from "./app/lazyRoute";
import { ActivityModal } from "./components/ActivityModal";
import { PageErrorBoundary } from "./components/PageErrorBoundary";
import { PageLoading } from "./components/PageLoading";
import { useActivityActions } from "./hooks/useActivityActions";
import { useAuthSession } from "./hooks/useAuthSession";
import { useCloudProfile } from "./hooks/useCloudProfile";
import { usePwaInstall, usePwaUpdate } from "./hooks/usePwa";
import { useToast } from "./hooks/useToast";
import { t, tSafe } from "./i18n/i18n";
import { useLanguage } from "./i18n/i18nProvider";
import { Dashboard } from "./pages/Dashboard";
import { supabase } from "./services/supabase";

// Code splitting (Phase 7.2c): the shell and the overview are in the start bundle; every other page is
// its own chunk, downloaded on first visit (or served by the service worker's precache). Navigation is a
// React transition, so the current page stays visible until the next one is ready; a deep link shows
// <PageLoading /> meanwhile. A chunk that cannot be loaded reaches PageErrorBoundary as ChunkLoadError.
const ActivitiesPage = lazyRoute(() => importChunk("ActivitiesPage", () => import("./pages/ActivitiesPage")).then((module) => module.ActivitiesPage));
const AvatarPage = lazyRoute(() => importChunk("AvatarPage", () => import("./pages/AvatarPage")).then((module) => module.AvatarPage));
const ImportPage = lazyRoute(() => importChunk("ImportPage", () => import("./pages/ImportPage")).then((module) => module.ImportPage));
const PekiPage = lazyRoute(() => importChunk("PekiPage", () => import("./features/peki/PekiPage")).then((module) => module.PekiPage));
const ProgressPage = lazyRoute(() => importChunk("ProgressPage", () => import("./pages/ProgressPage")).then((module) => module.ProgressPage));
const SettingsPage = lazyRoute(() => importChunk("SettingsPage", () => import("./pages/SettingsPage")).then((module) => module.SettingsPage));
const AuthPage = lazyRoute(() => importChunk("AuthPage", () => import("./pages/AuthPage")).then((module) => module.AuthPage));
// Phase 8.2 (CP – Coach Peki): menu, knowledge and the two concept pages are separate chunks as well.
const MenuPage = lazyRoute(() => importChunk("MenuPage", () => import("./pages/MenuPage")).then((module) => module.MenuPage));
const FaqPage = lazyRoute(() => importChunk("FaqPage", () => import("./pages/FaqPage")).then((module) => module.FaqPage));
const FeedPage = lazyRoute(() => importChunk("ConceptPages", () => import("./pages/ConceptPages")).then((module) => module.FeedPage));
const RankingPage = lazyRoute(() => importChunk("ConceptPages", () => import("./pages/ConceptPages")).then((module) => module.RankingPage));

const routeChunks: Record<string, { preload(): Promise<void> }> = {
  "/activities": ActivitiesPage, "/avatar": AvatarPage, "/import": ImportPage, "/peki": PekiPage, "/progress": ProgressPage, "/settings": SettingsPage,
  "/menu": MenuPage, "/faq": FaqPage, "/feed": FeedPage, "/ranking": RankingPage, "/auth": AuthPage,
};
/**
 * Starts the download of the page a deep link opens, so it runs in parallel with the language catalog
 * instead of after the first render (called by main.tsx). Other paths load nothing extra.
 */
export function preloadRouteChunk(pathname: string): void {
  void routeChunks[pathname.replace(/\/+$/, "") || "/"]?.preload();
}

/**
 * Composition root: wires session, cloud profile, activity actions and PWA state to the app shell and the
 * routed pages. State lives in the hooks under ./hooks; pages under ./pages; the frame under ./app.
 */
export default function App() {
  useLanguage();
  const { session, scope, ready: authReady, event: authEvent } = useAuthSession();
  const location = useLocation();
  const [toast, setToast] = useToast();
  const cloud = useCloudProfile(scope, session?.user.email ?? null, setToast);
  const { data, timelineActivities, cloudTotalXp, cloudSeason, seasonHistory, recentTransactions, scheduledSeason, progressionStats, cosmeticRewards, cloudState, garminSync, garminImportCount } = cloud;
  const { addActivity, updateAvatar } = useActivityActions(scope, cloud, setToast);
  const { installPrompt, appInstalled, consumeInstallPrompt } = usePwaInstall();
  const { updateAvailable, applyUpdate, dismissUpdate } = usePwaUpdate();
  const [showAdd, setShowAdd] = useState(false);
  const [signOutNotice, setSignOutNotice] = useState("");
  const { pathname, search, hash, state } = location;
  const userId = scope.userId;
  const previousUserId = useRef<string | null>(null);
  // A new sign-in (or sign-out) closes the activity dialog and the notice of the previous account.
  useEffect(() => {
    setShowAdd(false);
    setToast("");
    if (scope.userId) setSignOutNotice("");
  }, [scope.generation]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (scope.userId) {
      previousUserId.current = scope.userId;
      return;
    }
    if (!previousUserId.current) return;
    previousUserId.current = null;
    // The old browser-only demo cache is not an account store. Remove it on sign-out so another
    // person using this device cannot reopen data entered in the previous session.
    try { localStorage.removeItem("mylvl-v1"); } catch { /* storage may be disabled */ }
  }, [scope.generation, scope.userId]);

  if (!authReady) return <Suspense fallback={<PageLoading />}><AuthPage ready={false} /></Suspense>;
  if (authEvent === "PASSWORD_RECOVERY" && pathname !== "/auth") {
    return <Navigate to="/auth?mode=recovery" replace />;
  }
  if (!session) {
    if (pathname === "/auth") return <Suspense fallback={<PageLoading />}><AuthPage ready recoveryEvent={authEvent === "PASSWORD_RECOVERY"} initialNotice={signOutNotice} /></Suspense>;
    return <Navigate to="/auth" replace state={{ from: `${pathname}${search}${hash}` }} />;
  }
  const passwordResetRoute = pathname === "/auth" && new URLSearchParams(search).get("mode") === "recovery";
  if (passwordResetRoute || (pathname === "/auth" && authEvent === "PASSWORD_RECOVERY")) {
    return <Suspense fallback={<PageLoading />}><AuthPage ready recoveryEvent={authEvent === "PASSWORD_RECOVERY"} /></Suspense>;
  }
  if (pathname === "/auth" && authEvent !== "PASSWORD_RECOVERY" && !passwordResetRoute) {
    const from = (state as { from?: unknown } | null)?.from;
    const destination = typeof from === "string" && from.startsWith("/") && !from.startsWith("//") && !from.startsWith("/auth") ? from : "/";
    return <Navigate to={destination} replace />;
  }
  const totalXp = userId
    ? cloudTotalXp ?? 0
    : data.activities.reduce((sum, item) => sum + item.xp, 0) + 1240;
  const level = levelForXp(totalXp);
  return (
    <AppShell
      avatar={data.avatar}
      level={level}
      season={cloudSeason}
      seasonLoading={Boolean(userId && cloudState === "loading")}
      updateAvailable={updateAvailable}
      onApplyUpdate={applyUpdate}
      onDismissUpdate={dismissUpdate}
      overlays={<>
        {showAdd && (
          <ActivityModal
            onClose={() => setShowAdd(false)}
            cameraAvailable={Boolean(userId && supabase)}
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
      </>}
    >
      {/* Keyed by the session scope: pages and their local state start fresh for every sign-in. */}
      <PageErrorBoundary key={scope.generation} resetKey={pathname}>
      <Suspense fallback={<PageLoading />}>
      <Routes>
        <Route
          path="/"
          element={
            <Dashboard
              data={data}
              timeline={userId ? timelineActivities : data.activities}
              totalXp={totalXp}
              level={level}
              scope={scope}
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
              cosmeticRewards={cosmeticRewards}
              cloudState={cloudState}
            />
          }
        />
        <Route
          path="/activities"
          element={
            <ActivitiesPage
              activities={userId ? timelineActivities : data.activities}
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
        <Route path="/peki" element={<PekiPage scope={scope} activities={timelineActivities} />} />
        <Route
          path="/settings"
          element={
            <SettingsPage
              session={session}
              scope={scope}
              cloudState={cloudState}
              installPrompt={installPrompt}
              appInstalled={appInstalled}
              onInstallPromptConsumed={consumeInstallPrompt}
              onSignOutNotice={setSignOutNotice}
            />
          }
        />
        <Route
          path="/menu"
          element={
            <MenuPage
              avatar={data.avatar}
              totalXp={totalXp}
              level={level}
              season={cloudSeason}
              session={session}
              cloudState={cloudState}
              garminSync={garminSync}
              garminImportCount={garminImportCount}
              onSignOutNotice={setSignOutNotice}
            />
          }
        />
        <Route path="/faq" element={<FaqPage />} />
        <Route path="/feed" element={<FeedPage />} />
        <Route path="/ranking" element={<RankingPage avatar={data.avatar} totalXp={totalXp} level={level} />} />
        <Route
          path="*"
          element={
            <Dashboard
              data={data}
              timeline={userId ? timelineActivities : data.activities}
              totalXp={totalXp}
              level={level}
              scope={scope}
            />
          }
        />
      </Routes>
      </Suspense>
      </PageErrorBoundary>
    </AppShell>
  );
}
