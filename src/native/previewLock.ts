import { createClient } from "@supabase/supabase-js";
import { createReadOnlyFetch } from "./networkFetch.ts";

export const LOCK_MISSING_MESSAGE = "The server did not confirm the write lock of this test app. Nothing was loaded.";

function sessionOf(authorization: string | null): string | null {
  try {
    const payload = (authorization ?? "").replace(/^Bearer /, "").split(".")[1];
    const { session_id: id } = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as { session_id?: unknown };
    return typeof id === "string" && id ? id : null;
  } catch { return null; }
}

/**
 * Network of the Personal Preview (profile "readonly"). The protection is on the server
 * (supabase/proposals/native_preview_readonly.sql): before the first request with an account, the app locks its own
 * session there and waits until the database itself reports "read only". Without that answer nothing is loaded, so the
 * app does not work at all with a project that lacks the lock. The refusals of createReadOnlyFetch come on top.
 */
export function createPreviewFetch(next: typeof fetch, url: string, key: string): typeof fetch {
  const readOnly = createReadOnlyFetch(next);
  const confirmed = new Map<string, Promise<boolean>>();
  const lock = async (authorization: string) => {
    const client = createClient(url, key, { global: { fetch: next }, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "mylvl.preview-lock" } });
    for (let call = 0; call < 2; call += 1) {
      const { data, error } = await client.rpc("native_preview_lock").setHeader("Authorization", authorization);
      if (error) return false;
      if ((data as { readOnly?: unknown } | null)?.readOnly === true) return true; // the first call only creates the lock
    }
    return false;
  };
  return async (input, init) => {
    const request = new Request(input, init);
    const session = sessionOf(request.headers.get("authorization"));
    if (session && new URL(request.url).pathname.split("/")[1] !== "auth") {
      let answer = confirmed.get(session);
      if (!answer) {
        answer = lock(request.headers.get("authorization") ?? "").catch(() => false);
        confirmed.set(session, answer);
      }
      if (!await answer) {
        confirmed.delete(session); // offline or not installed: ask again next time
        return new Response(JSON.stringify({ message: LOCK_MISSING_MESSAGE, error: LOCK_MISSING_MESSAGE, code: "preview_lock_missing" }), { status: 403, headers: { "content-type": "application/json" } });
      }
    }
    return readOnly(input, init);
  };
}
