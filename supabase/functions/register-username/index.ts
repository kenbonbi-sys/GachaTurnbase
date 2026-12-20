// Edge Function: turn the caller's guest (anonymous) account into a permanent account with a
// username + password, keeping the same user id (so all progress stays).
//
// Why a server function: "Confirm email" stays ON for the project, and usernames are stored as
// unreachable emails (<name>@players.example.com, a reserved domain nobody can own), so the
// confirmation mail could never be clicked. The service-role key (provided automatically to
// Edge Functions) lets us mark this one address as confirmed without sending any mail.
//
// Deployed from the Supabase Dashboard editor. Keep this file in sync with what is deployed.
import { createClient } from "npm:@supabase/supabase-js@2";

const USERNAME_DOMAIN = "players.example.com";
const USERNAME = /^[a-z0-9_]{3,16}$/;
const RESERVED = new Set(["admin", "administrator", "dev", "developer", "support", "mod", "moderator", "system", "root", "owner", "staff", "guest"]);

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "method not allowed" });

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return reply(401, { error: "not signed in" });

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Who is calling? The token is verified by the Auth server, not trusted blindly.
  const { data: who, error: whoError } = await admin.auth.getUser(token);
  if (whoError || !who.user) return reply(401, { error: "not signed in" });
  // Only a guest may register, and only itself: the id comes from the verified token, never the body.
  if (!who.user.is_anonymous || who.user.email) return reply(400, { error: "already registered" });

  let body: { username?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: "bad request" });
  }
  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!USERNAME.test(username)) return reply(400, { error: "bad username" });
  if (RESERVED.has(username)) return reply(400, { error: "username reserved" });
  // Supabase's limit is 72 bytes, not characters (an accented letter is 2 bytes).
  if (password.length < 8 || new TextEncoder().encode(password).length > 72) return reply(400, { error: "bad password" });

  const email = `${username}@${USERNAME_DOMAIN}`;
  // Is the name free? (private check, only callable with the service-role key)
  const taken = async () => {
    const { data } = await admin.rpc("player_email_taken", { p_email: email });
    return data === true;
  };
  if (await taken()) return reply(409, { error: "username taken" });

  const { error } = await admin.auth.admin.updateUserById(who.user.id, {
    email,
    password,
    email_confirm: true,
    user_metadata: { ...who.user.user_metadata, username },
  });
  if (error) {
    // Two players picking the same free name at the same moment: the Auth server's unique email
    // index lets only one through (it answers with a generic error), so check the name again.
    console.error("register-username failed", error.status); // never log keys or passwords
    if (await taken()) return reply(409, { error: "username taken" });
    return reply(500, { error: "could not register" });
  }
  return reply(200, { ok: true, username });
});
