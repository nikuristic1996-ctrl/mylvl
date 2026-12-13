import { Check, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { levelForXp } from "../shared/domain/exp/level.ts";
import { AppShell } from "./app/AppShell";
import { ActivityModal } from "./components/ActivityModal";
import { PageErrorBoundary } from "./components/PageErrorBoundary";
import { PekiPage } from "./features/peki/PekiPage";
import { useActivityActions } from "./hooks/useActivityActions";
import { useAuthSession } from "./hooks/useAuthSession";
import { useCloudProfile } from "./hooks/useCloudProfile";
import { usePwaInstall, usePwaUpdate } from "./hooks/usePwa";
import { useToast } from "./hooks/useToast";
import { t, tSafe } from "./i18n/i18n";
import { useLanguage } from "./i18n/i18nProvider";
import { ActivitiesPage } from "./pages/ActivitiesPage";
import { AvatarPage } from "./pages/AvatarPage";
import { Dashboard } from "./pages/Dashboard";
import { ImportPage } from "./pages/ImportPage";
import { ProgressPage } from "./pages/ProgressPage";
import { SettingsPage } from "./pages/SettingsPage";
import { supabase } from "./services/supabase";

/**
 * Composition root: wires session, cloud profile, activity actions and PWA state to the app shell and the
 * routed pages. State lives in the hooks under ./hooks; pages under ./pages; the frame under ./app.
 */
export default function App() {
  useLanguage();
  const { session, scope } = useAuthSession();
  const [toast, setToast] = useToast();
  const cloud = useCloudProfile(scope, session?.user.email ?? null, setToast);
  const { data, timelineActivities, cloudTotalXp, cloudSeason, seasonHistory, recentTransactions, scheduledSeason, progressionStats, cosmeticRewards, cloudState } = cloud;
  const { addActivity, updateAvatar } = useActivityActions(scope, cloud, setToast);
  const { installPrompt, appInstalled, consumeInstallPrompt } = usePwaInstall();
  const { updateAvailable, applyUpdate, dismissUpdate } = usePwaUpdate();
  const [showAdd, setShowAdd] = useState(false);
  const [signOutNotice, setSignOutNotice] = useState("");
  const { pathname } = useLocation();
  const userId = scope.userId;
  // A new sign-in (or sign-out) closes the activity dialog and the notice of the previous account.
  useEffect(() => {
    setShowAdd(false);
    setToast("");
    if (scope.userId) setSignOutNotice("");
  }, [scope.generation]); // eslint-disable-line react-hooks/exhaustive-deps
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
              signOutNotice={signOutNotice}
              onSignOutNotice={setSignOutNotice}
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
      </PageErrorBoundary>
    </AppShell>
  );
}
