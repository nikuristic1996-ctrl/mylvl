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

/** The `session_id` claim of a Supabase access token (decoded only, not verified: used as an identity key). */
function sessionIdOf(session: Session | null): string | null {
  const payload = session?.access_token?.split(".")[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(payload.length / 4) * 4, "="));
    const claim = (JSON.parse(json) as { session_id?: unknown }).session_id;
    return typeof claim === "string" && claim ? claim : null;
  } catch {
    return null;
  }
}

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
 * active one. Reads the session through supabase-js (which refreshes an expiring token) and checks that it
 * still belongs to the same user and session before the request is sent.
 */
export async function pinnedAuthorization(scope: SessionScope): Promise<string | null> {
  if (!supabase || !scope.userId || !isCurrentSessionScope(scope)) return null;
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session || !isCurrentSessionScope(scope) || session.user.id !== scope.userId || sessionIdOf(session) !== scope.sessionId) return null;
  return `Bearer ${session.access_token}`;
}

/** Thrown when an action is abandoned because the user signed out or another account signed in meanwhile. */
export class SessionChangedError extends Error {
  constructor() {
    super("The signed-in account changed; the action was not applied.");
    this.name = "SessionChangedError";
  }
}
