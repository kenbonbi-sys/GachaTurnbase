"use client";

import { useState } from "react";
import { AuthForms, plural } from "@/components/auth-forms";
import { STARTING_GEMS } from "@/game/data/banners";
import { signOut } from "@/lib/auth";
import { useGame } from "@/lib/game-context";

// Settings. For now: the account (register / log in for guests, log out for players).
// Game options (battle speed, display…) come next.
export function SettingsScreen() {
  const { player, mode } = useGame();
  if (!player) return null;

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <h1 className="font-pixel text-xs text-muted">SETTINGS</h1>
      <Section title="ACCOUNT">
        {mode === "offline" ? (
          <p className="text-muted">Offline mode: your progress is saved in this browser only.</p>
        ) : player.isGuest ? (
          <GuestAccount
            progress={{ characters: player.roster.length, gems: player.gems, stages: player.clearedStages.length }}
            fresh={player.roster.length <= 1 && player.gems === STARTING_GEMS && player.clearedStages.length === 0}
          />
        ) : (
          <SignedIn username={player.username ?? ""} />
        )}
      </Section>
    </div>
  );
}

function GuestAccount({
  progress,
  fresh,
}: {
  progress: { characters: number; gems: number; stages: number };
  fresh: boolean;
}) {
  return (
    <div className="space-y-4">
      <p>
        You are playing as a <span className="text-ssr">guest</span>. A guest save is deleted after 7 days without playing.
        Register now to keep your {plural(progress.characters, "character")} and {progress.gems.toLocaleString("en-US")} gems
        forever, and to play on other devices.
      </p>
      <AuthForms initial="register" guestProgress={fresh ? null : progress} />
    </div>
  );
}

function SignedIn({ username }: { username: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-4">
      <p>
        Signed in as <span className="text-ssr">{username}</span>. Your save is kept on the server and never deleted.
      </p>
      <button
        className="pixel-btn secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await signOut(); // back to the welcome / login screen
        }}
      >
        {busy ? "Logging out..." : "Log out"}
      </button>
      <p className="text-muted text-base">Logging out only affects this device. Log in again any time to continue.</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="pixel-panel p-5 space-y-5">
      <h2 className="font-pixel text-xs text-ssr">{title}</h2>
      {children}
    </section>
  );
}
