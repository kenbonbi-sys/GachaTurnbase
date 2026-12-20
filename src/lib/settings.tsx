"use client";

// Player settings, saved on this device (localStorage). Based on the basic items of the
// Game Accessibility Guidelines: game speed, reduced motion, readable text size, no reliance
// on flashing effects, and settings that are always remembered.
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { SETTINGS_KEY } from "./settings-boot";

export interface Settings {
  /** Battle animation speed multiplier. */
  battleSpeed: 1 | 2 | 3;
  /** Start battles with Auto already on. */
  autoBattle: boolean;
  /** Ask before a ×10 summon. */
  confirmBigSummon: boolean;
  /** Show floating damage numbers in battle. */
  damageNumbers: boolean;
  /** Stop looping animations, shakes and drifting particles. */
  reduceMotion: boolean;
  /** Bigger text everywhere. */
  largeText: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  battleSpeed: 1,
  autoBattle: false,
  confirmBigSummon: true,
  damageNumbers: true,
  reduceMotion: false,
  largeText: false,
};

const KEY = SETTINGS_KEY;

function readSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const saved = JSON.parse(raw) as Record<string, unknown>;
    const s: Settings = { ...DEFAULT_SETTINGS };
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
      if (typeof saved[k] === typeof DEFAULT_SETTINGS[k]) (s as unknown as Record<string, unknown>)[k] = saved[k];
    }
    if (![1, 2, 3].includes(s.battleSpeed)) s.battleSpeed = 1;
    return s;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

interface SettingsValue {
  settings: Settings;
  update(patch: Partial<Settings>): void;
  resetAll(): void;
}

const SettingsContext = createContext<SettingsValue | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  // Read the saved settings after the first render (localStorage is browser-only).
  useEffect(() => {
    setSettings(readSettings()); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);

  // Apply the display settings to the whole page.
  useEffect(() => {
    const html = document.documentElement;
    html.classList.toggle("reduce-motion", settings.reduceMotion);
    html.classList.toggle("large-text", settings.largeText);
  }, [settings.reduceMotion, settings.largeText]);

  const value = useMemo<SettingsValue>(
    () => ({
      settings,
      update(patch) {
        setSettings((s) => {
          const next = { ...s, ...patch };
          try {
            localStorage.setItem(KEY, JSON.stringify(next));
          } catch {
            // Storage blocked (private mode / full): the setting still applies until the page closes.
          }
          return next;
        });
      },
      resetAll() {
        try {
          localStorage.removeItem(KEY);
        } catch {}
        setSettings(DEFAULT_SETTINGS);
      },
    }),
    [settings],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used inside <SettingsProvider>");
  return ctx;
}

/** For components that may render outside the provider (falls back to the defaults). */
export function useSettingsOrDefault(): Settings {
  return useContext(SettingsContext)?.settings ?? DEFAULT_SETTINGS;
}
