import { createClient } from "npm:@supabase/supabase-js@2";
import { previewGuarded } from "../_shared/previewGuard.ts";
import { withGuardHeader } from "../_shared/previewLock.ts";
import { handlePekiAdaptiveRequest, type PekiAdaptiveDeps } from "./handler.ts";

// The request logic lives in handler.ts so it can be tested without Deno or a
// live Supabase project; this entry point only wires the real runtime.
const deps: PekiAdaptiveDeps = {
  env: (key) => Deno.env.get(key),
  createClient: (url, key, options) => createClient(url, key, withGuardHeader(options)) as unknown as ReturnType<PekiAdaptiveDeps["createClient"]>,
};

Deno.serve(previewGuarded("peki-adaptive", (request) => handlePekiAdaptiveRequest(request, deps)));
