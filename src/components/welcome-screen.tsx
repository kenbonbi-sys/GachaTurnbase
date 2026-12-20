"use client";

import { useState } from "react";
import { AuthForms } from "./auth-forms";
import { authMessage, playAsGuest } from "@/lib/auth";

/** First screen when nobody is signed in: Log in / Register for long-term play, or play as a guest. */
export function WelcomeScreen() {
  const [panel, setPanel] = useState<"login" | "register" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex min-h-[calc(100svh-3rem)] flex-col items-center justify-center gap-10">
      <div className="flex flex-col items-center gap-5 text-center px-6 py-6 bg-[radial-gradient(closest-side,#0b0a14c0,transparent)]">
        <h1 className="pixel-title text-ssr text-[2rem] leading-[1.15] sm:text-5xl md:text-6xl">
          ANIME
          <br className="sm:hidden" /> BATTLE
        </h1>
        <p className="font-pixel text-[0.7rem] tracking-widest px-5 py-2 bg-crimson text-text shadow-[0_0_0_3px_#0b0a14]">
          SHINOBI GACHA
        </p>
      </div>

      {panel ? (
        <div className="pixel-panel p-6 w-full max-w-sm space-y-4">
          <AuthForms initial={panel} />
          <button className="text-muted underline underline-offset-4" onClick={() => setPanel(null)}>
            Back
          </button>
        </div>
      ) : (
        <div className="flex flex-col items-stretch gap-5 w-full max-w-xs">
          <button className="pixel-btn blue" onClick={() => setPanel("login")}>
            Log in
          </button>
          <button className="pixel-btn gold" onClick={() => setPanel("register")}>
            Register
          </button>
          <button
            className="pixel-btn secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await playAsGuest(); // reloads the page
              } catch (e) {
                setError(authMessage(e));
                setBusy(false);
              }
            }}
          >
            {busy ? "Starting..." : "Play as guest"}
          </button>
          <p className="text-muted text-base leading-tight text-center bg-ink/70 px-3 py-2">
            Guests play right away. A guest save is deleted after 7 days without playing: register to keep it forever.
          </p>
          {error && (
            <p className="text-hp-low text-center" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
