import { BOOKING_HEADER, bookingVersion } from "./awardBooking.js";
import { corsHeaders, type CorsSettings } from "./cors.ts";

/**
 * Edge Function side of the Personal Preview write lock (migration native_preview_readonly). Edge Functions
 * write with the service role, so the database guard of the Data API cannot see which session asked. Every function is
 * therefore wrapped at its entry (previewGuard.ts): a locked session reaches only the reading actions listed here.
 */
export type PreviewLockDeps = {
  /** Must reject whenever the database gave no clear yes or no. */
  isLocked: (sessionId: string) => Promise<boolean>;
  cors?: CorsSettings;
};

/**
 * Actions checked to write nothing, not even a cache or a log row. Everything else counts as writing: other actions,
 * new ones, an unreadable body, and award-activity and delete-account as a whole.
 * Not listed on purpose: peki-scientific "preview" stores a preview ticket and may record a health entry.
 */
export const PREVIEW_READ_ACTIONS: Readonly<Record<string, readonly string[]>> = {
  "award-activity": [],
  "delete-account": [],
  "garmin-personal": ["status", "preview_awards"],
  "peki-adaptive": ["status", "preview"],
  "peki-scientific": ["status", "package2"],
};

/**
 * Raise together with the number in native_preview_readonly.sql and native/tools/preview-protection.mjs whenever one side
 * no longer protects with the other. Functions name it in two places: to the database with every service-role request
 * (without it nothing is written while a preview is active) and in the answer to a preflight, for the release check.
 */
export const PREVIEW_GUARD_VERSION = "1";
export const PREVIEW_GUARD_HEADER = "x-mylvl-preview-guard";

/** Options of a service-role client inside a guarded function. */
export const withGuardHeader = <T extends object>(options: T & { global?: { headers?: Record<string, string> } }) =>
  ({ ...options, global: { ...options.global, headers: { ...options.global?.headers, [PREVIEW_GUARD_HEADER]: PREVIEW_GUARD_VERSION } } });

/** Decoded only: the handler behind this check still verifies the token itself. The word "Bearer" is optional, as in garmin-personal. */
export function tokenClaims(authorization: string | null): Record<string, unknown> {
  try {
    const payload = (authorization ?? "").replace(/^Bearer /, "").split(".")[1];
    const claims: unknown = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return claims && typeof claims === "object" ? claims as Record<string, unknown> : {};
  } catch { return {}; }
}

export function withPreviewLock(name: string, handler: (request: Request) => Promise<Response>, deps: PreviewLockDeps) {
  const booking = name === "award-activity" ? bookingVersion(handler.toString()) : null;
  return async (request: Request): Promise<Response> => {
    const authorization = request.headers.get("Authorization");
    if (request.method === "OPTIONS") {
      const response = await handler(request), headers = new Headers(response.headers);
      headers.set(PREVIEW_GUARD_HEADER, `${name}/${PREVIEW_GUARD_VERSION}`);
      headers.delete(BOOKING_HEADER); // only the number read from the code counts
      if (booking) headers.set(BOOKING_HEADER, String(booking));
      return new Response(response.body, { status: response.status, headers });
    }
    // Other methods and requests without a token cannot write; the handler answers them (405, 401).
    if (request.method !== "POST" || !authorization) return handler(request);
    let action: unknown;
    try { action = (await request.clone().json() as { action?: unknown } | null)?.action; } catch { /* treated as writing */ }
    if (typeof action === "string" && Object.hasOwn(PREVIEW_READ_ACTIONS, name) && PREVIEW_READ_ACTIONS[name].includes(action)) return handler(request);

    const refuse = (status: number, code: string) => new Response(JSON.stringify({ error: code, code }), {
      status, headers: { ...corsHeaders(request.headers.get("Origin"), deps.cors), "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
    // Every sign-in token of the auth server names its session, and refreshing keeps it. A changed name breaks the
    // signature, which the handler checks; a token without one could not be checked here and never writes.
    const session = tokenClaims(authorization).session_id;
    if (typeof session !== "string" || !session) return refuse(401, "invalid_session");
    let locked: unknown;
    // Without a clear answer nothing is written.
    try { locked = await deps.isLocked(session); } catch { return refuse(503, "preview_lock_unavailable"); }
    if (locked === true) return refuse(403, "preview_read_only");
    return locked === false ? handler(request) : refuse(503, "preview_lock_unavailable");
  };
}
