import { createClient } from "npm:@supabase/supabase-js@2";
import { handlePekiCoachRequest } from "../_shared/pekiCoach.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const corsSettings = {
  allowedOrigins: Deno.env.get("ALLOWED_ORIGINS") ?? "",
  allowLocalhost: Deno.env.get("ALLOW_LOCALHOST_ORIGINS") === "true",
  vercelPreviewProject: Deno.env.get("VERCEL_PREVIEW_PROJECT_SLUG") ?? "mylvl",
  vercelPreviewTeam: Deno.env.get("VERCEL_PREVIEW_TEAM_SLUG") ?? "nikuristic1996-5844s-projects",
};

Deno.serve((request) => handlePekiCoachRequest(request, {
  provider: null,
  corsSettings,
  authenticate: async (accessToken) => {
    if (!supabaseUrl || !anonKey) throw new Error("Supabase authentication configuration is unavailable.");
    const client = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await client.auth.getUser(accessToken);
    if (error || !data.user) return null;
    return { id: data.user.id };
  },
}));
