import type { Session, SupabaseClientOptions } from "@supabase/supabase-js";
import type { ComponentType } from "react";

/**
 * Platform seam (native foundation). The app imports `#platform`:
 * - Web/PWA and Node tests resolve it to ./web.ts (package.json "imports") – the unchanged browser behaviour.
 * - The iOS/Android bundle (`vite build --mode native`) resolves it to ../native/index.tsx.
 * The web bundle therefore contains no Capacitor or other native code.
 */
export type PlatformKind = "web" | "ios" | "android";

export type SupabaseSettings = { url: string; key: string; options?: SupabaseClientOptions<"public"> } | null;

/** The part of the Supabase client the platform layer needs. */
export type PlatformAuthClient = {
  auth: {
    exchangeCodeForSession(code: string): Promise<{ error: unknown }>;
    startAutoRefresh(): Promise<void>;
    stopAutoRefresh(): Promise<void>;
    getUser(token: string): Promise<{ error: unknown }>;
    signInWithPassword(credentials: { email: string; password: string }): Promise<{ data: { user: { id: string } | null; session: Session | null }; error: unknown }>;
    signOut(options: { scope: "local" }): Promise<{ error: unknown }>;
  };
  functions: { invoke(name: string, options: { headers: { Authorization: string }; body: Record<string, unknown> }): Promise<{ error: unknown }> };
};

/** Authorization of the sign-in a page belongs to (src/state/sessionScope.ts); null once that sign-in ended. */
export type AccountAccess = { authorization(): Promise<string | null>; bearer(session: Session): string };

export type PlatformModule = {
  isNativeApp: boolean;
  /** Supabase settings for this platform; web returns exactly the build-time values. */
  supabaseSettings(url: string | undefined, key: string | undefined): SupabaseSettings;
  /** Where Supabase sends the user back to after OAuth or an email link. */
  authRedirectUrl(): string;
  /** Native only: shows the provider page in the system browser sheet. The web client redirects by itself. */
  openAuthPage(url: string): Promise<void>;
  /** Called once after the first render. */
  startPlatform(client: PlatformAuthClient | null): void;
  /** Rendered next to the app (offline notice, sign-in problems); null on the web. */
  PlatformOverlay: ComponentType | null;
  /** Extra section of the settings page; null on the web. */
  PlatformSettings: ComponentType<{ userId: string | null; access: AccountAccess }> | null;
  /** Extra section of the sign-in page (test builds, prepared Sign in with Apple); null otherwise. */
  PlatformSignInHint: ComponentType<{ onUseDemo: (email: string, password: string) => void; onApple: () => void }> | null;
  /** Replaces the browser wording of a denied camera permission; null keeps the web text. */
  cameraDeniedMessage(): string | null;
};
