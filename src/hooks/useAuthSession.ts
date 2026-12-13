import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { supabase } from "../services/supabase";
import { advanceSessionScope, currentSessionScope, type SessionScope } from "../state/sessionScope.ts";

type AuthState = { session: Session | null; scope: SessionScope };

/**
 * Current Supabase session and its session scope; follows sign-in, sign-out and token refresh (also from
 * other tabs). The scope generation changes only when the identity changes (see ../state/sessionScope.ts).
 */
export function useAuthSession(): AuthState {
  const [auth, setAuth] = useState<AuthState>(() => ({ session: null, scope: currentSessionScope() }));
  useEffect(() => {
    if (!supabase) return;
    let active = true;
    let heardEvent = false;
    const apply = (session: Session | null) => {
      // Advance the scope synchronously, before React re-renders: responses of the previous identity are
      // stale from this moment on.
      const scope = advanceSessionScope(session);
      setAuth({ session, scope });
    };
    void supabase.auth.getSession().then(({ data: authData }) => {
      // An auth event that arrived first is newer than this initial read.
      if (active && !heardEvent) apply(authData.session);
    });
    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        heardEvent = true;
        apply(nextSession);
      },
    );
    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);
  return auth;
}
