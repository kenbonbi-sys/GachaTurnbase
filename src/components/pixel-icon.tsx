"use client";

import Image from "next/image";
import { createContext, useContext, useEffect, useState } from "react";
import { type Slot, type Theme, activeTheme, builtInAsset, isBackdrop } from "@/lib/lobby-assets";
import { lobbyLibrary } from "@/lib/lobby-library";
import { getSupabase } from "@/lib/supabase/client";

export const LobbyTheme = createContext<Theme>({});

export function useArtwork(mode: "online" | "offline") {
  const [theme, setTheme] = useState<Theme>({});
  useEffect(() => {
    let cancelled = false;
    const library = lobbyLibrary(mode === "online" ? getSupabase() : undefined);
    library.list(true).then(assets => {
      if (!cancelled) setTheme(activeTheme(assets, library.url));
    }).catch(err => console.warn("[art] Using built-in art.", err));
    return () => { cancelled = true; };
  }, [mode]);
  return theme;
}

export function PixelIcon({ name, className }: { name: Slot; className?: string }) {
  const src = useContext(LobbyTheme)[name];
  const [broken, setBroken] = useState<string>();
  const fallback = builtInAsset(name);
  return (
    <Image unoptimized alt="" draggable={false} width={48} height={48}
      src={src && src !== broken ? src : fallback}
      loading={isBackdrop(name) ? "eager" : undefined}
      onError={() => setBroken(src)} className={className} />
  );
}
