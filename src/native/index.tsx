import { KeychainAccess, SecureStorage } from "@aparajita/capacitor-secure-storage";
import { App as CapacitorApp } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Capacitor, CapacitorHttp, registerPlugin } from "@capacitor/core";
import { Network } from "@capacitor/network";
import { SplashScreen } from "@capacitor/splash-screen";
import { createClient } from "@supabase/supabase-js";
import { CpButton } from "../components/cp/ui";
import type { PlatformAuthClient, PlatformModule } from "../platform/types.ts";
import { type AccountDeletion, createAccountDeletion } from "./accountDeletion.ts";
import { authCallbackUrl, nativeConfig } from "./config.ts";
import { nativeText } from "./copy.ts";
import { createAuthLinkHandler, type AuthLinkResult } from "./deepLinks.ts";
import type { MylvlHealthPlugin } from "./health/plugin.ts";
import { AUTH_LINK_EVENT, DemoSignIn, type HealthSetup, NativeOverlay, NativeSettings, NETWORK_EVENT } from "./NativeUi";
import { createNativeFetch } from "./networkFetch.ts";
import { createPreviewFetch } from "./previewLock.ts";
import { createAuthStorage } from "./secureStorage.ts";
import { backAction, handleLinkClick, listenForAuthLinks, type ShellPlugins } from "./shell.ts";
import { createDemoBackend, DEMO_EMAIL, DEMO_PASSWORD, DEMO_URL } from "#demo-backend";

/** iOS/Android implementation of the platform seam (see ../platform/types.ts). */
const config = nativeConfig(import.meta.env as unknown as Record<string, string | undefined>);
const demo = config.profile === "demo";
const plugins: ShellPlugins = { app: CapacitorApp, browser: Browser };
const operatingSystem = Capacitor.getPlatform(); // "ios" | "android"; "web" when the bundle is opened in a browser for tests

const storage = createAuthStorage({
  getItem: (key) => SecureStorage.getItem(key),
  // Readable after the first unlock (background refresh), never copied to another device or to iCloud.
  setItem: (key, value) => SecureStorage.set(key, value, false, false, KeychainAccess.afterFirstUnlockThisDeviceOnly),
  removeItem: (key) => SecureStorage.removeItem(key),
  clear: () => SecureStorage.clear(),
}, window.localStorage);
// `set` stores JSON; `getItem` returns the raw text of it.
const sessionStorageAdapter = {
  getItem: async (key: string) => {
    const text = await storage.getItem(key);
    if (text === null) return null;
    try { const value: unknown = JSON.parse(text); return typeof value === "string" ? value : null; } catch { return null; }
  },
  setItem: storage.setItem,
  removeItem: storage.removeItem,
};

const callback = authCallbackUrl(config.profile);
const platformFetch = ((): typeof fetch => {
  if (demo) return createDemoBackend();
  const direct = createNativeFetch(CapacitorHttp as unknown as Parameters<typeof createNativeFetch>[0], (input, init) => window.fetch(input, init));
  return config.profile === "readonly" ? createPreviewFetch(direct, config.url ?? "", config.key ?? "") : direct;
})();

export const isNativeApp: PlatformModule["isNativeApp"] = true;
export const supabaseSettings: PlatformModule["supabaseSettings"] = () => ({
  url: config.url ?? DEMO_URL,
  key: config.key ?? "demo",
  options: {
    global: { fetch: platformFetch },
    // PKCE: a sign-in link carries only a one-time code. Links reach the app through the operating system, not the URL.
    auth: { flowType: "pkce", detectSessionInUrl: false, persistSession: true, autoRefreshToken: true, storage: sessionStorageAdapter, storageKey: "mylvl.auth" },
  },
});
export const authRedirectUrl: PlatformModule["authRedirectUrl"] = () => callback;
export const openAuthPage: PlatformModule["openAuthPage"] = (url) => Browser.open({ url });
export const cameraDeniedMessage: PlatformModule["cameraDeniedMessage"] = () => nativeText("camera");

let online = navigator.onLine;
let lastLink: AuthLinkResult | null = null;
const isOnline = () => online, linkResult = () => lastLink;
export const PlatformOverlay: PlatformModule["PlatformOverlay"] = () => <NativeOverlay initialOnline={isOnline} initialLink={linkResult} deletedText={demo ? "deletedDemo" : "deleted"} />;
export const PlatformSignInHint: PlatformModule["PlatformSignInHint"] = config.profile === "live" && !config.appleSignIn ? null
  : ({ onUseDemo, onApple }) => (
    <>
      {config.profile !== "live" && <DemoSignIn demo={demo ? { email: DEMO_EMAIL, password: DEMO_PASSWORD } : null} onUseDemo={onUseDemo} />}
      {/* Prepared: hidden until Sign in with Apple is set up in Apple's and Supabase's settings (docs/MOBILE_NATIVE.md). */}
      {config.appleSignIn && <CpButton variant="secondary" block size="lg" onClick={onApple}>{nativeText("apple")}</CpButton>}
    </>
  );

let deletion: AccountDeletion | null = null;
// Off unless the build was made for the health preview AND contains the native plugin.
const health: HealthSetup | null = config.healthPreview && Capacitor.isPluginAvailable("MylvlHealth")
  ? { plugin: registerPlugin<MylvlHealthPlugin>("MylvlHealth"), source: operatingSystem === "ios" ? "apple_health" : "health_connect", storage: sessionStorageAdapter } : null;
export const PlatformSettings: PlatformModule["PlatformSettings"] = ({ userId, access }) => <NativeSettings access={access} health={health} deletion={deletion} profile={config.profile} userId={userId} />;

function closeTopDialog(): boolean {
  const dialogs = document.querySelectorAll<HTMLElement>('[aria-modal="true"]');
  const dialog = dialogs[dialogs.length - 1];
  if (!dialog) return false;
  const close = dialog.querySelector<HTMLButtonElement>('header button, .modal-head button, button[aria-label]');
  const handled = !document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  if (!handled) close?.click();
  return true;
}

export const startPlatform: PlatformModule["startPlatform"] = (client) => {
  document.documentElement.dataset.platform = operatingSystem;
  document.addEventListener("click", (event) => handleLinkClick(event, window.location.origin, (url) => void Browser.open({ url }).catch(() => undefined)));
  const quiet = (work: Promise<unknown>) => void work.catch(() => undefined);
  quiet(SplashScreen.hide());
  quiet(CapacitorApp.addListener("backButton", ({ canGoBack }) => {
    const action = backAction({ dialogOpen: document.querySelector('[aria-modal="true"]') !== null, path: window.location.pathname, canGoBack });
    if (action === "close-dialog") closeTopDialog();
    else if (action === "back") window.history.back();
    else if (action === "home") window.location.replace("/");
    else quiet(CapacitorApp.minimizeApp());
  }));
  const setOnline = (next: boolean) => {
    if (next === online) return;
    online = next;
    window.dispatchEvent(new CustomEvent(NETWORK_EVENT, { detail: next }));
  };
  quiet(Network.addListener("networkStatusChange", ({ connected }) => setOnline(connected)));
  quiet(Network.getStatus().then(({ connected }) => setOnline(connected)));
  if (!client) return;
  if (config.accountDeletion) deletion = createAccountDeletion({ app: client,
    fresh: () => createClient(config.url ?? DEMO_URL, config.key ?? "demo", { global: { fetch: platformFetch },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "mylvl.confirm" } }) as unknown as PlatformAuthClient,
    clearDevice: async (userId) => {
      // Health consent and sync positions, and every web setting that carries the account id. The session follows with the sign-out.
      for (const source of ["apple_health", "health_connect"]) await sessionStorageAdapter.removeItem(`mylvl.sync.${source}.${userId}`);
      await sessionStorageAdapter.removeItem(`mylvl.health.consent.${userId}`);
      for (const key of Object.keys(window.localStorage)) if (key.includes(userId)) window.localStorage.removeItem(key);
    } });
  // Timers stop in the background; on return an expired token is refreshed before the next request needs it.
  quiet(CapacitorApp.addListener("appStateChange", ({ isActive }) => quiet(isActive ? client.auth.startAutoRefresh() : client.auth.stopAutoRefresh())));
  quiet(listenForAuthLinks(plugins, createAuthLinkHandler((code) => client.auth.exchangeCodeForSession(code), callback),
    (result) => { lastLink = result; window.dispatchEvent(new CustomEvent(AUTH_LINK_EVENT, { detail: result })); }, window.sessionStorage));
};
