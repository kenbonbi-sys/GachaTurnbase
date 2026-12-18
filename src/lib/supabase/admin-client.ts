import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// The admin page signs in with email + password. It uses its own client with its own
// storage key, so logging in as admin never replaces the player's guest account
// (that one lives in cookies via @supabase/ssr).
let adminClient: SupabaseClient | null = null;

export function getAdminSupabase(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase env vars are missing (see .env.example)");
  adminClient ??= createClient(url, key, {
    auth: { storageKey: "anime-battle-admin", persistSession: true, autoRefreshToken: true },
  });
  return adminClient;
}
