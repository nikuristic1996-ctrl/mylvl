import { corsHeaders, isOriginAllowed, type CorsSettings } from "../_shared/cors.ts";
import { tokenClaims } from "../_shared/previewLock.ts";

/**
 * Deletes the caller's own account. Prepared, NOT deployed, and off unless ACCOUNT_DELETION_ENABLED is "true".
 * - The account id comes from `auth.getUser`, never from the body; the body only has to repeat it, so a request that was
 *   prepared for another account (switch in a second window) is refused.
 * - The user must have signed in again shortly before: the auth server writes the time of every real sign-in into the
 *   token ("amr"); refreshing a session does not change it. This works for passwords, Google and Apple alike.
 * - Removing the auth user deletes all MYLVL rows in the same database transaction through the foreign keys
 *   (supabase/proposals/native_account_deletion.sql). There is no half-deleted account and no undo.
 */
export const REAUTHENTICATION_SECONDS = 10 * 60;

type AuthResult<T> = PromiseLike<{ data: T; error: unknown }>;
export type DeleteAccountClient = {
  auth: { getUser(token: string): AuthResult<{ user: { id: string } | null }>; admin: { deleteUser(id: string, soft?: boolean): AuthResult<unknown> } };
  rpc(name: string, args: Record<string, unknown>): AuthResult<unknown>;
};
export type DeleteAccountDeps = {
  env: (key: string) => string | undefined;
  createClient: (url: string, key: string, options: Record<string, unknown>) => DeleteAccountClient;
  now?: () => number;
};

/** Seconds since the last real sign-in; null when the token names none. */
export function secondsSinceSignIn(authorization: string | null, nowMs: number): number | null {
  const methods = tokenClaims(authorization).amr;
  if (!Array.isArray(methods)) return null;
  const times = methods.map((entry) => Number((entry as { timestamp?: unknown } | null)?.timestamp)).filter((time) => Number.isFinite(time) && time > 0);
  return times.length ? nowMs / 1000 - Math.max(...times) : null;
}

export async function handleDeleteAccount(request: Request, deps: DeleteAccountDeps): Promise<Response> {
  const origin = request.headers.get("Origin");
  const cors: CorsSettings = { allowedOrigins: deps.env("ALLOWED_ORIGINS") ?? "", allowLocalhost: deps.env("ALLOW_LOCALHOST_ORIGINS") !== "false" };
  const answer = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(origin, cors), "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (!isOriginAllowed(origin, cors)) return answer(403, { code: "origin_not_allowed" });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin, cors) });
  if (request.method !== "POST") return answer(405, { code: "method_not_allowed" });
  if (deps.env("ACCOUNT_DELETION_ENABLED") !== "true") return answer(503, { code: "deletion_disabled" });
  const authorization = request.headers.get("Authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return answer(401, { code: "authentication_required" });
  const url = deps.env("SUPABASE_URL"), service = deps.env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !service) return answer(503, { code: "configuration_missing" });

  const admin = deps.createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return answer(401, { code: "invalid_session" });
  let body: { action?: unknown; confirmUserId?: unknown } | null = null;
  try { body = await request.json(); } catch { /* refused below */ }
  if (body?.action !== "delete" || body.confirmUserId !== data.user.id) return answer(400, { code: "confirmation_missing" });
  const age = secondsSinceSignIn(authorization, (deps.now ?? Date.now)());
  if (age === null || age < -60 || age > REAUTHENTICATION_SECONDS) return answer(403, { code: "reauthentication_required" });
  const { error: failed } = await admin.auth.admin.deleteUser(data.user.id, false);
  // The original error can name rows of the account; it is not passed on.
  return failed ? answer(500, { code: "deletion_failed" }) : answer(200, { deleted: true });
}
