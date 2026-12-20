// Sign-in, sign-up and sign-out for the online game (Supabase).
// Players register with a username, stored as <name>@players.example.com (a reserved domain
// nobody can own) through the register-username Edge Function. Dev / admin accounts sign in
// with their real email. After any change the page reloads, so no stale user stays in memory.
import { getSupabase } from "./supabase/client";
import { resetSession } from "./api/supabase-api";

export const USERNAME_DOMAIN = "players.example.com";
export const USERNAME_RULE = /^[a-z0-9_]{3,16}$/;
export const MIN_PASSWORD = 8;
/** Supabase limits passwords to 72 bytes (an accented letter takes 2). */
export const passwordTooLong = (pw: string) => new TextEncoder().encode(pw).length > 72;

// While this tab is signing in / registering, the session changes on purpose:
// the "other tab changed the user" check must not reload the page in the middle of it.
let busy = false;
export const authInProgress = () => busy;
async function guarded<T>(task: () => Promise<T>): Promise<T> {
  busy = true;
  try {
    return await task();
  } finally {
    busy = false;
  }
}

/** "ninja123" -> "ninja123@players.example.com"; an email stays as it is. */
export function toEmail(identifier: string): string {
  const id = identifier.trim().toLowerCase();
  return id.includes("@") ? id : `${id}@${USERNAME_DOMAIN}`;
}

/** Tags new guests so test accounts can be told apart later (label only, players can change it). */
const guestSource = () => (process.env.NODE_ENV === "development" ? "dev" : "web");

function backToGame() {
  resetSession();
  // A full reload on purpose: nothing from the previous user may stay in memory.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign("/home");
}

export const playAsGuest = () =>
  guarded(async () => {
    const supabase = getSupabase();
    // Reuse a guest this device already has (e.g. after a failed register) instead of making another.
    const { data } = await supabase.auth.getSession();
    // Already signed in with an account (e.g. the session came back after a network hiccup):
    // never replace it with a new guest.
    if (data.session && !data.session.user.is_anonymous) return backToGame();
    if (!data.session) {
      const { error } = await supabase.auth.signInAnonymously({ options: { data: { source: guestSource() } } });
      if (error) throw error;
    }
    backToGame();
  });

export const signIn = (identifier: string, password: string) =>
  guarded(async () => {
    const supabase = getSupabase();
    const { error } = await supabase.auth.signInWithPassword({ email: toEmail(identifier), password });
    if (error) throw new Error(/invalid/i.test(error.message) ? "wrong login" : error.message);
    backToGame();
  });

/** Turns the current guest (or a new one) into a registered player. Progress is kept. */
export const register = (username: string, password: string) => guarded(() => registerNow(username, password));

async function registerNow(username: string, password: string) {
  const supabase = getSupabase();
  const name = username.trim().toLowerCase();
  const { data } = await supabase.auth.getSession();
  if (!data.session) {
    // Registering straight from the welcome screen: start a guest first, then turn it into the account.
    const r = await supabase.auth.signInAnonymously({ options: { data: { source: guestSource() } } });
    if (r.error) throw r.error;
  }
  const { data: res, error } = await supabase.functions.invoke("register-username", {
    body: { username: name, password },
  });
  if (error) {
    let code = "could not register";
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (typeof body?.error === "string") code = body.error;
    } catch {}
    throw new Error(code);
  }
  if (!res?.ok) throw new Error("could not register");
  // The server change ends the old guest session, so sign in with the new name: same account,
  // same progress, and a fresh token that is no longer a guest.
  const { error: loginError } = await supabase.auth.signInWithPassword({ email: toEmail(name), password });
  if (loginError) {
    // The old guest session is already gone on the server; drop it here too.
    await supabase.auth.signOut({ scope: "local" });
    resetSession();
    throw new Error("registered, log in");
  }
  backToGame();
}

export async function signOut() {
  await getSupabase().auth.signOut({ scope: "local" }); // only this device
  backToGame();
}

/** Plain-language messages for the forms. */
export function authMessage(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  if (/wrong login/i.test(raw)) return "Wrong username or password.";
  if (/registered, log in/i.test(raw)) return "Your account was saved. Please log in with your new username.";
  if (/not confirmed/i.test(raw)) return "This email account is not confirmed yet.";
  if (/username taken/i.test(raw)) return "That username is already taken. Try another one.";
  if (/username reserved/i.test(raw)) return "That username is reserved. Try another one.";
  if (/bad username/i.test(raw)) return "Username: 3-16 letters, numbers or _.";
  if (/bad password/i.test(raw)) return `Password: at least ${MIN_PASSWORD} characters.`;
  if (/already registered/i.test(raw)) return "This account is already registered.";
  if (/not signed in/i.test(raw)) return "This guest session has expired. Go back and choose Play as guest again.";
  if (/rate limit|too many/i.test(raw)) return "Too many tries. Wait a little and try again.";
  if (/fetch|network|failed to/i.test(raw)) return "Couldn't reach the server. Check your connection.";
  console.warn("[auth]", raw);
  return "Something went wrong. Please try again.";
}
