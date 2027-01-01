import { createClient } from "npm:@supabase/supabase-js@2";
import { previewGuarded } from "../_shared/previewGuard.ts";
import { withGuardHeader } from "../_shared/previewLock.ts";
import { handlePekiScientificRequest, type PekiScientificDeps } from "./handler.ts";

// Phase 9.5d.5 – PREPARED, NOT DEPLOYED. The request logic lives in handler.ts so it can be tested without Deno or
// a live Supabase project; this entry point only wires the real runtime.
const deps: PekiScientificDeps = {
  env: (key) => Deno.env.get(key),
  createClient: (url, key, options) => createClient(url, key, withGuardHeader(options)) as unknown as ReturnType<PekiScientificDeps["createClient"]>,
};

Deno.serve(previewGuarded("peki-scientific", (request) => handlePekiScientificRequest(request, deps)));
