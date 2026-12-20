"use client";

import { usePathname } from "next/navigation";
import { LobbyTheme, PixelIcon, useArtwork } from "@/components/pixel-icon";
import { useGame } from "@/lib/game-context";
import { WelcomeScreen } from "./welcome-screen";

/**
 * Shows the welcome screen (Log in / Register / Play as guest) instead of any game page,
 * the lobby included, until the player picks how to play. The admin page has its own login.
 */
export function AppGate({ children }: { children: React.ReactNode }) {
  const { needsWelcome } = useGame();
  const pathname = usePathname();
  const onAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  if (!needsWelcome || onAdmin) return <>{children}</>;
  return <Welcome />;
}

function Welcome() {
  const { mode } = useGame();
  // Loaded only while the welcome screen shows: the lobby's own (admin-chosen) background art.
  const theme = useArtwork(mode);
  return (
    <LobbyTheme.Provider value={theme}>
      <div aria-hidden className="fixed inset-0 z-0 pointer-events-none">
        <PixelIcon name="background" className="h-full w-full object-cover brightness-50" />
      </div>
      <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-4 py-6">
        <WelcomeScreen />
      </main>
    </LobbyTheme.Provider>
  );
}
