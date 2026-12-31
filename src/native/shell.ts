import type { AuthLinkResult } from "./deepLinks.ts";

type Listener = { remove(): Promise<void> };
/** The Capacitor plugins the shell uses, injected so the behaviour can be tested without a device. */
export type ShellPlugins = {
  app: {
    addListener(event: "backButton", listener: (state: { canGoBack: boolean }) => void): Promise<Listener>;
    addListener(event: "appUrlOpen", listener: (event: { url: string }) => void): Promise<Listener>;
    addListener(event: "appStateChange", listener: (state: { isActive: boolean }) => void): Promise<Listener>;
    getLaunchUrl(): Promise<{ url: string } | null | undefined>;
    minimizeApp(): Promise<void>;
  };
  browser: { open(options: { url: string }): Promise<void>; close(): Promise<void> };
};

/** Same-app links stay in the app; only https, mailto and tel leave it. Anything else is not opened at all. */
export function classifyLink(href: string, origin: string): "internal" | "browser" | "system" | "blocked" {
  let url: URL;
  try { url = new URL(href, origin); } catch { return "blocked"; }
  if (url.href === origin || url.href.startsWith(`${origin}/`)) return "internal";
  if (url.protocol === "https:") return "browser";
  return url.protocol === "mailto:" || url.protocol === "tel:" ? "system" : "blocked";
}

/** External links open in the system browser sheet; the WebView itself never leaves the app. */
export function handleLinkClick(event: MouseEvent, origin: string, open: (url: string) => void): void {
  if (event.defaultPrevented) return;
  const anchor = (event.target as Element | null)?.closest?.("a[href]");
  const href = anchor?.getAttribute("href");
  if (!href || href.startsWith("blob:")) return;
  const kind = classifyLink(href, origin);
  if (kind === "internal" || kind === "system") return;
  event.preventDefault();
  if (kind === "browser") open(new URL(href, origin).href);
}

/**
 * Android back: first closes an open dialog (they all listen to Escape or have a close button), then goes back in
 * the app, and on the start page moves the app to the background instead of ending it.
 */
export function backAction(state: { dialogOpen: boolean; path: string; canGoBack: boolean }): "close-dialog" | "back" | "home" | "minimize" {
  if (state.dialogOpen) return "close-dialog";
  if (state.path === "/" || state.path === "/auth") return "minimize";
  return state.canGoBack ? "back" : "home";
}

const LAUNCH_URL_KEY = "mylvl.native.launch-url-read";

/** Sign-in links while the app runs and the link that started it. */
export async function listenForAuthLinks(plugins: ShellPlugins, handle: (url: string) => Promise<AuthLinkResult>,
  report: (result: AuthLinkResult) => void, once: Pick<Storage, "getItem" | "setItem">): Promise<void> {
  const receive = async (url: string) => {
    const result = await handle(url);
    if (result === "ignored") return;
    report(result);
    await plugins.browser.close().catch(() => undefined); // Android has no close(); the sheet is already behind the app
  };
  await plugins.app.addListener("appUrlOpen", ({ url }) => { void receive(url); });
  // A reload of the WebView reports the same launch URL again.
  if (once.getItem(LAUNCH_URL_KEY)) return;
  once.setItem(LAUNCH_URL_KEY, "1");
  const launch = await plugins.app.getLaunchUrl();
  if (launch?.url) await receive(launch.url);
}
