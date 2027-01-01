// deno-lint-ignore no-import-prefix -- Supabase Edge Runtime resolves npm: imports natively.
import { createClient } from "npm:@supabase/supabase-js@2";
import { withGuardHeader, withPreviewLock } from "./previewLock.ts";

const LOOKUP_TIMEOUT_MS = 5_000;

/**
 * The write lock with the real runtime. One line at the entry of a function is enough:
 *   Deno.serve(previewGuarded("name", handler));
 * It fails closed: with the function in the database missing or unreachable, only the reading actions still answer.
 * So the database part has to be in place BEFORE a function with this check is deployed (docs/MOBILE_NATIVE.md).
 */
export const previewGuarded = (name: string, handler: (request: Request) => Promise<Response>) => withPreviewLock(name, handler, {
  cors: {
    allowedOrigins: Deno.env.get("ALLOWED_ORIGINS") ?? "",
    allowLocalhost: Deno.env.get("ALLOW_LOCALHOST_ORIGINS") !== "false",
    vercelPreviewProject: Deno.env.get("VERCEL_PREVIEW_PROJECT_SLUG") ?? "mylvl",
    vercelPreviewTeam: Deno.env.get("VERCEL_PREVIEW_TEAM_SLUG") ?? "nikuristic1996-5844s-projects",
  },
  isLocked: async (sessionId) => {
    const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", withGuardHeader({ auth: { persistSession: false, autoRefreshToken: false } }));
    const { data, error } = await admin.rpc("native_preview_is_locked", { p_session_id: sessionId }).abortSignal(AbortSignal.timeout(LOOKUP_TIMEOUT_MS));
    if (error || typeof data !== "boolean") {
      console.error("preview lock lookup failed", error?.code ?? "no answer"); // the code only, never the session
      throw new Error("preview_lock_unavailable");
    }
    return data;
  },
});
