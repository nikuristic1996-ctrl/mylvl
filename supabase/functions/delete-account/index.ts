import { createClient } from "npm:@supabase/supabase-js@2";
import { previewGuarded } from "../_shared/previewGuard.ts";
import { withGuardHeader } from "../_shared/previewLock.ts";
import { handleDeleteAccount, type DeleteAccountDeps } from "./handler.ts";

// Prepared, NOT deployed (docs/MOBILE_NATIVE.md, "Konto löschen").
const deps: DeleteAccountDeps = {
  env: (key) => Deno.env.get(key),
  createClient: (url, key, options) => createClient(url, key, withGuardHeader(options)) as unknown as ReturnType<DeleteAccountDeps["createClient"]>,
};

Deno.serve(previewGuarded("delete-account", (request) => handleDeleteAccount(request, deps)));
