import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { registerSW } from "virtual:pwa-register";
import { isNativeApp, PlatformOverlay, startPlatform } from "#platform";
import App, { preloadRouteChunk } from "./App";
import "./style.css";
import "./styles/cp.css";
import { loadCatalog, readSavedLocale, setActiveLocale } from "./i18n/i18n";
import { LanguageProvider } from "./i18n/i18nProvider";
import { supabase } from "./services/supabase";

function registerServiceWorker() {
  const updateServiceWorker = registerSW({
    immediate: true,
    onNeedRefresh() { window.dispatchEvent(new Event("mylvl:pwa-update-ready")); },
    onRegisteredSW(_url, registration) {
      const refreshCheck = () => {
        if (document.visibilityState === "visible" && navigator.onLine) {
          void registration?.update().catch((error: unknown) => console.warn("Could not check for a MYLVL update.", error));
        }
      };
      window.addEventListener("focus", refreshCheck);
      window.addEventListener("online", refreshCheck);
      document.addEventListener("visibilitychange", refreshCheck);
    },
    onRegisterError(error) { console.warn("MYLVL offline support could not be registered.", error); },
  });

  window.addEventListener("mylvl:pwa-update-apply", () => {
    window.dispatchEvent(new Event("mylvl:pwa-update-applied"));
    void updateServiceWorker(true);
  });
}

/**
 * The service worker precaches every chunk (all pages and both languages, for offline use). Phase 7.2c:
 * it is registered once the first screen is up (after the load event, when the browser is idle), so that
 * download does not compete with the first paint. An already installed worker controls the page from
 * the start regardless; registration only checks for updates.
 */
function registerServiceWorkerWhenIdle() {
  const schedule = () => {
    // Safari has no requestIdleCallback.
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(registerServiceWorker, { timeout: 3000 });
    else setTimeout(registerServiceWorker, 1000);
  };
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
}

async function start() {
  // Only the saved language is downloaded (index.html preloads its chunk next to this bundle). Should it
  // fail (flaky connection without a cached copy), one retry; after that the app still starts and shows
  // the English source texts rather than nothing.
  preloadRouteChunk(window.location.pathname);
  const locale = readSavedLocale();
  await loadCatalog(locale).catch(() => loadCatalog(locale)).catch(() => undefined);
  setActiveLocale(locale);
  // Errors caught by an error boundary (PageErrorBoundary) are not echoed to the console: page data can
  // contain personal details, and the boundary already writes a generic line.
  ReactDOM.createRoot(document.getElementById("root")!, { onCaughtError: () => {} }).render(
    <React.StrictMode>
      <BrowserRouter>
        <LanguageProvider><App />{PlatformOverlay && <PlatformOverlay />}</LanguageProvider>
      </BrowserRouter>
    </React.StrictMode>,
  );
  // The native apps ship their files in the app package; a service worker would only add a second, stale copy.
  if (!isNativeApp) registerServiceWorkerWhenIdle();
  startPlatform(supabase);
}

void start();
