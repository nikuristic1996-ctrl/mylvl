// Session scope: binds asynchronous results to the sign-in they were started for.
// Browser-only (reads the Supabase session); never import this module from shared/domain or an Edge Function.
//
// Every sign-in, sign-out, account switch and new sign-in of the same account (new Supabase session id)
// starts a new scope generation. Token refreshes of the same session keep the generation. Code that awaits
// a request captures the scope first and writes shared user state only while `isCurrentSessionScope(scope)`
// still holds; requests that act on an account pin that account's access token (`pinnedAuthorization`), so a
// switch while the request is being prepared can never send it with another account's token.
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../services/supabase";

export type SessionScope = Readonly<{
  /**
   * Increases on every identity change (including sign-out and a new session of the same account).
   * 0 = the auth state has not been read yet.
   */
  generation: number;
  userId: string | null;
  /** Supabase session id (`session_id` claim); null when signed out or when the token carries none. */
  sessionId: string | null;
}>;

let current: SessionScope = { generation: 0, userId: null, sessionId: null };

type TokenIdentity = { userId: string | null; sessionId: string | null };

/**
 * Identity claims (`sub`, `session_id`) of a Supabase access token. Decoded only, not verified: they serve
 * as an identity key on the client; the server verifies the token itself.
 */
function tokenIdentity(session: Session | null): TokenIdentity {
  const payload = session?.access_token?.split(".")[1];
  if (!payload) return { userId: null, sessionId: null };
  try {
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(payload.length / 4) * 4, "="));
    const claims = JSON.parse(json) as { sub?: unknown; session_id?: unknown };
    return {
      userId: typeof claims.sub === "string" && claims.sub ? claims.sub : null,
      sessionId: typeof claims.session_id === "string" && claims.session_id ? claims.session_id : null,
    };
  } catch {
    return { userId: null, sessionId: null };
  }
}
const sessionIdOf = (session: Session | null): string | null => tokenIdentity(session).sessionId;

/**
 * Records the latest auth state and returns the scope for it. Called synchronously by the auth listener,
 * before React re-renders, so requests of an old scope are already stale when their responses arrive.
 */
export function advanceSessionScope(session: Session | null): SessionScope {
  const userId = session?.user.id ?? null;
  const sessionId = sessionIdOf(session);
  if (current.generation > 0 && userId === current.userId && sessionId === current.sessionId) return current;
  current = { generation: current.generation + 1, userId, sessionId };
  return current;
}

export const currentSessionScope = (): SessionScope => current;
export const isCurrentSessionScope = (scope: SessionScope): boolean => scope.generation === current.generation;

/**
 * Authorization header value for a request on behalf of `scope`, or null if that sign-in is no longer the
 * active one.
 *
 * The token is read through supabase-js at this moment (so an expiring token of the same session is
 * refreshed first), but it is only returned if the token itself belongs to the scope: its `sub` claim must
 * be the scope's user and its `session_id` claim the scope's session, and the scope must still be the
 * active one after the read. A token of another account, or of a later sign-in of the same account, is
 * therefore never returned for an older scope — even while another tab has already switched the stored
 * session and this tab's auth event is still pending. The value is handed straight to the request; it is
 * never stored, logged or sent anywhere but the Supabase request it was read for.
 */
export async function pinnedAuthorization(scope: SessionScope): Promise<string | null> {
  if (!supabase || !scope.userId || !isCurrentSessionScope(scope)) return null;
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session || !isCurrentSessionScope(scope) || session.user.id !== scope.userId) return null;
  const token = tokenIdentity(session);
  if (token.userId !== scope.userId || token.sessionId !== scope.sessionId) return null;
  return `Bearer ${session.access_token}`;
}
/** Header of a separate sign-in that only confirms an action (native account deletion); never of the app's own session. */
export const bearer = (session: Session): string => `Bearer ${session.access_token}`;

/** Thrown when an action is abandoned because the user signed out or another account signed in meanwhile. */
export class SessionChangedError extends Error {
  constructor() {
    super("The signed-in account changed; the action was not applied.");
    this.name = "SessionChangedError";
  }
}

type SupabaseClient = NonNullable<typeof supabase>;

/**
 * Sends one authenticated Supabase request on behalf of `scope`:
 * - before sending: pins the scope's own token (`pinnedAuthorization`); if the scope is no longer active,
 *   nothing is sent and `SessionChangedError` is thrown;
 * - after the response: if another sign-in became active meanwhile, the result is discarded and
 *   `SessionChangedError` is thrown, so a late response, error or `finally` of the old sign-in cannot
 *   change the new one's state (callers skip their state updates for this error).
 * A request that was already sent keeps the authorization of the sign-in it was started for.
 */
export async function requestForScope<T>(
  scope: SessionScope,
  send: (client: SupabaseClient, authorization: string) => PromiseLike<T>,
): Promise<T> {
  const client = supabase;
  const authorization = client ? await pinnedAuthorization(scope) : null;
  if (!client || !authorization || !isCurrentSessionScope(scope)) throw new SessionChangedError();
  const result = await send(client, authorization);
  if (!isCurrentSessionScope(scope)) throw new SessionChangedError();
  return result;
}

/** `functions.invoke` bound to `scope` (see `requestForScope`). */
export function invokeForScope<T = any>(scope: SessionScope, name: string, body: Record<string, unknown>) {
  return requestForScope(scope, (client, authorization) =>
    client.functions.invoke<T>(name, { body, headers: { Authorization: authorization } }));
}

export const isSessionChange = (error: unknown): boolean => error instanceof SessionChangedError;
