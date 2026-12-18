"use client";

import { useGame } from "@/lib/game-context";

/** Shows loading / error state until player data is ready. */
export function PlayerGate({ children }: { children: React.ReactNode }) {
  const { player, error, refresh } = useGame();
  if (error)
    return (
      <div className="pixel-panel p-6 max-w-lg mx-auto mt-16 text-center space-y-4">
        <p className="font-pixel text-xs text-crimson">CONNECTION ERROR</p>
        <p className="text-muted">{error}</p>
        <button className="pixel-btn" onClick={() => void refresh()}>
          Retry
        </button>
      </div>
    );
  if (!player)
    return <p className="font-pixel text-xs text-muted text-center mt-24 anim-blink">LOADING...</p>;
  return <>{children}</>;
}
