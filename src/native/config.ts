/**
 * Build profile of a native bundle (VITE_NATIVE_PROFILE):
 * - "demo":     synthetic in-app backend; the bundle contains no Supabase project and never contacts one.
 * - "readonly": real Supabase project, but every write except sign-in/refresh/sign-out is refused in the app.
 * - "live":     normal behaviour, for approved store builds only.
 * An unknown or missing profile is a build error, never a silent "live".
 */
export type NativeProfile = "demo" | "readonly" | "live";
export type NativeConfig = { profile: NativeProfile; url: string | null; key: string | null; healthPreview: boolean; appleSignIn: boolean };

/** Provisional identifiers, see docs/MOBILE_NATIVE.md. The scheme must match AndroidManifest.xml and Info.plist. */
export const APP_ID = "ch.mylvl.app";
export const AUTH_CALLBACK_URL = `${APP_ID}://auth/callback`;

type Env = Record<string, string | undefined>;

/** Rejects keys that must never be in an app bundle (secret keys and service-role JWTs). */
export function assertPublicKey(key: string): void {
  if (/^sb_secret_/i.test(key)) throw new Error("A Supabase secret key must never be part of an app bundle.");
  const payload = key.split(".")[1];
  if (!payload) return;
  let role: unknown;
  try { role = (JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as { role?: unknown }).role; } catch { return; }
  if (role !== "anon") throw new Error("Only the public anon/publishable Supabase key may be part of an app bundle.");
}

export function nativeConfig(env: Env): NativeConfig {
  const profile = env.VITE_NATIVE_PROFILE;
  if (profile !== "demo" && profile !== "readonly" && profile !== "live") {
    throw new Error("VITE_NATIVE_PROFILE must be demo, readonly or live.");
  }
  const healthPreview = env.VITE_NATIVE_HEALTH === "1";
  const appleSignIn = env.VITE_NATIVE_APPLE_SIGN_IN === "1";
  if (profile === "demo") return { profile, url: null, key: null, healthPreview, appleSignIn };
  // `||`: CI passes an undefined repository variable as an empty string.
  const url = env.VITE_SUPABASE_URL, key = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error(`The ${profile} profile needs VITE_SUPABASE_URL and a publishable key.`);
  if (!/^https:\/\//.test(url)) throw new Error("The Supabase URL must use HTTPS.");
  assertPublicKey(key);
  return { profile, url, key, healthPreview, appleSignIn };
}
