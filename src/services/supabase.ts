import { createClient } from "@supabase/supabase-js";
import { supabaseSettings } from "#platform";

const url = import.meta.env.VITE_SUPABASE_URL;
const key =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  import.meta.env.VITE_SUPABASE_ANON_KEY;
const settings = supabaseSettings(url, key);
export const supabase = settings ? createClient(settings.url, settings.key, settings.options) : null;
