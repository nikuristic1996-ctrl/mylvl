import { useEffect, useState } from "react";

export type AppInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

/** Install prompt (Android/desktop) and whether the app already runs installed (standalone). */
export function usePwaInstall() {
  const [installPrompt, setInstallPrompt] =
    useState<AppInstallPromptEvent | null>(null);
  const [appInstalled, setAppInstalled] = useState(false);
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
  return { installPrompt, appInstalled, consumeInstallPrompt: () => setInstallPrompt(null) };
}

/**
 * "A new version is available" state. main.tsx dispatches mylvl:pwa-update-ready when the service worker
 * has a waiting update and mylvl:pwa-update-applied once it is active; the banner dispatches
 * mylvl:pwa-update-apply.
 */
export function usePwaUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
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
  return {
    updateAvailable,
    applyUpdate: () => window.dispatchEvent(new Event("mylvl:pwa-update-apply")),
    dismissUpdate: () => setUpdateAvailable(false),
  };
}
