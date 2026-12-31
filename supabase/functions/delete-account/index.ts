import { createClient } from "npm:@supabase/supabase-js@2";
import { withPreviewLock } from "../_shared/previewLock.ts";
import { handleDeleteAccount, type DeleteAccountDeps } from "./handler.ts";

// Prepared, NOT deployed (docs/MOBILE_NATIVE.md, "Konto löschen").
const deps: DeleteAccountDeps = {
  env: (key) => Deno.env.get(key),
  createClient: (url, key, options) => createClient(url, key, options) as unknown as ReturnType<DeleteAccountDeps["createClient"]>,
};

Deno.serve(withPreviewLock("delete-account", (request) => handleDeleteAccount(request, deps), {
  isLocked: async (sessionId) => {
    const admin = deps.createClient(deps.env("SUPABASE_URL") ?? "", deps.env("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
    const { data, error } = await admin.rpc("native_preview_is_locked", { p_session_id: sessionId });
    // PGRST202: this project has no preview lock, so there is no locked session.
    if (error && (error as { code?: unknown }).code !== "PGRST202") throw error;
    return data === true;
  },
}));
