import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(url && key);

let client: SupabaseClient | null = null;

/** Browser Supabase client (singleton). Only call when isSupabaseConfigured is true. */
export function getSupabase(): SupabaseClient {
  if (!url || !key) throw new Error("Supabase env vars are missing (see .env.example)");
  client ??= createBrowserClient(url, key);
  return client;
}
