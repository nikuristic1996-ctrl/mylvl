/**
 * Edge Function side of the Personal Preview write lock (supabase/proposals/native_preview_readonly.sql). Prepared: no
 * function uses it yet. Edge Functions write with the service role, so the database guard of the Data API cannot see
 * which session asked; a locked session may therefore only call the listed reading actions.
 */
export type PreviewLockDeps = { isLocked: (sessionId: string) => Promise<boolean> };

/** Reading actions per function; everything else, including an unreadable body, counts as writing. */
export const PREVIEW_READ_ACTIONS: Record<string, readonly string[]> = {
  "garmin-personal": ["status", "preview_awards"],
  "peki-adaptive": ["status"],
  "peki-scientific": ["status"],
};

/** Decoded only: the handler behind this check still verifies the token itself. */
export function tokenClaims(authorization: string | null): Record<string, unknown> {
  try {
    const payload = (authorization ?? "").replace(/^Bearer /, "").split(".")[1];
    const claims: unknown = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return claims && typeof claims === "object" ? claims as Record<string, unknown> : {};
  } catch { return {}; }
}

export function withPreviewLock(name: string, handler: (request: Request) => Promise<Response>, deps: PreviewLockDeps) {
  return async (request: Request): Promise<Response> => {
    const session = tokenClaims(request.headers.get("Authorization")).session_id;
    if (request.method !== "POST" || typeof session !== "string") return handler(request);
    let action: unknown;
    try { action = (await request.clone().json() as { action?: unknown }).action; } catch { /* treated as writing */ }
    if (typeof action === "string" && PREVIEW_READ_ACTIONS[name]?.includes(action)) return handler(request);
    const refuse = (status: number, code: string) => new Response(JSON.stringify({ error: code, code }), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    let locked: boolean;
    // Without an answer nothing is written: the database that could not answer would be needed for the write as well.
    try { locked = await deps.isLocked(session); } catch { return refuse(503, "preview_lock_unavailable"); }
    return locked ? refuse(403, "preview_read_only") : handler(request);
  };
}
