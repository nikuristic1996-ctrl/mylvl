import type { PlatformModule } from "./types.ts";

/** Browser and PWA: every value is what the app used before the native apps existed. */
export const isNativeApp: PlatformModule["isNativeApp"] = false;
export const supabaseSettings: PlatformModule["supabaseSettings"] = (url, key) => (url && key ? { url, key } : null);
export const authRedirectUrl: PlatformModule["authRedirectUrl"] = () => window.location.origin;
export const openAuthPage: PlatformModule["openAuthPage"] = async () => undefined;
export const startPlatform: PlatformModule["startPlatform"] = () => undefined;
export const PlatformOverlay: PlatformModule["PlatformOverlay"] = null;
export const PlatformSettings: PlatformModule["PlatformSettings"] = null;
export const PlatformSignInHint: PlatformModule["PlatformSignInHint"] = null;
export const cameraDeniedMessage: PlatformModule["cameraDeniedMessage"] = () => null;
