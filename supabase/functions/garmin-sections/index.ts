import { createClient } from "npm:@supabase/supabase-js@2";
import { Decoder, Stream } from "npm:@garmin/fitsdk@21.225.0";
import type { FitSdk } from "../_shared/fitFile.ts";
import { handleGarminSections, type GarminSectionsDeps } from "./handler.ts";

// PREPARED, NOT DEPLOYED. The logic lives in handler.ts so that it can be tested without Deno, Garmin or a live project.
const deps: GarminSectionsDeps = {
  env: (key) => Deno.env.get(key),
  createClient: (url, key, options) => createClient(url, key, options) as unknown as ReturnType<GarminSectionsDeps["createClient"]>,
  fetch: (url, init) => fetch(url, init),
  sdk: { Stream, Decoder } as unknown as FitSdk,
};
Deno.serve((request: Request) => handleGarminSections(request, deps));
