import { createClient } from "@supabase/supabase-js";

const supabaseUrl = (
  import.meta.env.NEXT_PUBLIC_SUPABASE_URL ||
  import.meta.env.VITE_SUPABASE_URL
)?.trim();
const supabaseKey =
  (
    import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY
  )?.trim();

export let supabaseClient = null;
export let supabaseConfigError = "";

if (!supabaseUrl || !supabaseKey) {
  supabaseConfigError =
    "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, or their VITE_ equivalents, to your .env file, then restart Vite.";
} else {
  try {
    supabaseClient = createClient(supabaseUrl, supabaseKey, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
      },
    });
  } catch (error) {
    supabaseConfigError = `Supabase configuration is invalid: ${error.message}`;
  }
}

export function getSupabaseClient() {
  if (!supabaseClient) {
    throw new Error(supabaseConfigError || "Supabase client is unavailable.");
  }
  return supabaseClient;
}
