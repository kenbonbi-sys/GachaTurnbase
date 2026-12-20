"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AuthForms, plural } from "@/components/auth-forms";
import { PixelIcon } from "@/components/pixel-icon";
import { STARTING_GEMS } from "@/game/data/banners";
import { signOut } from "@/lib/auth";
import { useGame } from "@/lib/game-context";
import { type Settings, useSettings } from "@/lib/settings";
import { getSupabase } from "@/lib/supabase/client";

/**
 * Is the account playing the game an admin? Online: asks the database (is_admin); guests and normal
 * players never see the tab, so an admin logs in to the game with the admin email. Offline: only while
 * running locally.
 * Hiding the tab is just tidiness: the admin page and the database check is_admin themselves.
 */
function useIsAdmin(mode: "online" | "offline", userKey: string | null) {
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    if (mode !== "online") return;
    let cancelled = false;
    const ask = async () => {
      const client = getSupabase();
      const { data: session } = await client.auth.getSession();
      if (!session.session || session.session.user.is_anonymous) return false;
      const { data } = await client.rpc("is_admin");
      return data === true;
    };
    ask()
      .then((admin) => { if (!cancelled) setIsAdmin(admin); })
      .catch(() => { if (!cancelled) setIsAdmin(false); });
    return () => { cancelled = true; };
  }, [mode, userKey]);
  return mode === "online" ? isAdmin : process.env.NODE_ENV === "development";
}

// Settings: gameplay and display options (saved on this device), the account, and the admin link.
type Tab = "gameplay" | "display" | "account" | "admin";
const TAB_LABEL: Record<Tab, string> = { gameplay: "GAMEPLAY", display: "DISPLAY", account: "ACCOUNT", admin: "ADMIN" };

// Settings: tabs on the left (gameplay, display, account, admin), the chosen tab's options on the right.
export function SettingsScreen() {
  const { settings, update, resetAll } = useSettings();
  const { player, mode } = useGame();
  const [tab, setTab] = useState<Tab>("gameplay");
  const showAdmin = useIsAdmin(mode, player?.username ?? (player?.isGuest ? "guest" : null));
  if (!player) return null;
  const tabs: Tab[] = showAdmin ? ["gameplay", "display", "account", "admin"] : ["gameplay", "display", "account"];
  const current = tabs.includes(tab) ? tab : "gameplay";

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <h1 className="font-pixel text-xs text-muted">SETTINGS</h1>
      <div className="grid sm:grid-cols-[11rem_1fr] gap-4 sm:gap-6 items-start">
        {/* Tabs: a column on the left; a row of buttons on narrow phones. */}
        <div role="tablist" aria-label="Settings" aria-orientation="vertical" className="flex sm:flex-col flex-wrap gap-2">
          {tabs.map((t) => (
            <button
              key={t}
              role="tab"
              id={`tab-${t}`}
              aria-selected={current === t}
              aria-controls="settings-panel"
              onClick={() => setTab(t)}
              className={`pixel-btn text-left ${current === t ? "gold" : "secondary"}`}
            >
              {TAB_LABEL[t]}
            </button>
          ))}
        </div>

        <div id="settings-panel" role="tabpanel" aria-labelledby={`tab-${current}`}>
          {current === "gameplay" && (
            <Section title="GAMEPLAY">
              <Choice
                label="Battle speed"
                hint="How fast attacks and enemy turns play out."
                value={settings.battleSpeed}
                options={[
                  [1, "×1"],
                  [2, "×2"],
                  [3, "×3"],
                ]}
                onChange={(v) => update({ battleSpeed: v as Settings["battleSpeed"] })}
              />
              <Toggle
                label="Start battles on Auto"
                hint="Your team fights by itself; you can still switch Auto off in battle."
                on={settings.autoBattle}
                onChange={(v) => update({ autoBattle: v })}
              />
              <Toggle
                label="Ask before Summon ×10"
                hint="Shows how many gems you will have left before spending."
                on={settings.confirmBigSummon}
                onChange={(v) => update({ confirmBigSummon: v })}
              />
              <p className="text-muted text-base">Settings are saved on this device.</p>
            </Section>
          )}

          {current === "display" && (
            <Section title="DISPLAY">
              <Toggle
                label="Damage numbers"
                hint="Damage and heal amounts in battle. KO, STUN and BLOCK always show."
                on={settings.damageNumbers}
                onChange={(v) => update({ damageNumbers: v })}
              />
              <Toggle
                label="Reduce motion"
                hint="Stops bobbing, shaking, drifting leaves and flashing effects."
                on={settings.reduceMotion}
                onChange={(v) => update({ reduceMotion: v })}
              />
              <Toggle
                label="Large text"
                hint="Bigger text in menus and the phone battle. The home lobby and the PC battle already fit your window."
                on={settings.largeText}
                onChange={(v) => update({ largeText: v })}
              />
              <button className="text-muted underline underline-offset-4" onClick={resetAll}>
                Reset settings to default
              </button>
              <p className="text-muted text-base">Settings are saved on this device.</p>
            </Section>
          )}

          {current === "account" && (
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
          )}

          {current === "admin" && (
            <Section title="ADMIN">
              <p className="text-muted">Edit characters, banners and lobby art. Needs the admin email login.</p>
              <Link href="/admin" className="pixel-btn secondary inline-flex items-center gap-3">
                <PixelIcon name="admin" className="w-6 h-6" />
                Open admin
              </Link>
            </Section>
          )}
        </div>
      </div>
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

function Toggle({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange(v: boolean): void }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="leading-tight">{label}</p>
        <p className="text-muted text-base leading-tight">{hint}</p>
      </div>
      <button
        role="switch"
        aria-checked={on}
        aria-label={label}
        onClick={() => onChange(!on)}
        className={`shrink-0 w-16 h-9 relative shadow-[0_0_0_3px_#0b0a14] ${on ? "bg-hp/80" : "bg-ink"}`}
      >
        <span
          className={`absolute top-1 h-7 w-7 bg-text shadow-[inset_0_-3px_0_#0000004d] transition-[left] duration-100 ${
            on ? "left-8" : "left-1"
          }`}
        />
      </button>
    </div>
  );
}

function Choice<T extends number>({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint: string;
  value: T;
  options: [T, string][];
  onChange(v: T): void;
}) {
  return (
    <div className="space-y-2">
      <div>
        <p className="leading-tight">{label}</p>
        <p className="text-muted text-base leading-tight">{hint}</p>
      </div>
      <div className="flex gap-3" role="radiogroup" aria-label={label}>
        {options.map(([v, text]) => (
          <button
            key={v}
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v)}
            className={`pixel-btn ${value === v ? "gold" : "secondary"}`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
