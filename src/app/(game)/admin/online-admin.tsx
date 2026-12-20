"use client";

// Online admin: sign in with an admin account, then edit stats / sprites stored in Supabase.
// Security is enforced by the database (is_admin(), RPCs, storage policy); this page is only the UI.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { parseStats } from "@/game/data/character-overrides";
import { CHARACTER_LIST, getDefaults } from "@/game/data/characters";
import type { Stats } from "@/game/types";
import { SPRITE_BUCKET, spriteUrl } from "@/lib/api/supabase-api";
import { getAdminSupabase } from "@/lib/supabase/admin-client";
import { CharacterCard, type CardBackend } from "./character-card";
import { LobbyEditor } from "./lobby-editor";

type Row = { id: string; hp: number | null; atk: number | null; def: number | null; spd: number | null; sprite_path: string | null };
type Phase =
  | { kind: "checking" }
  | { kind: "login"; error?: string }
  | { kind: "ready"; email: string; rows: Row[] }
  | { kind: "error"; error: string };

/** Turns Supabase error codes into something a beginner can act on. */
function explain(message: string): string {
  if (/not an admin/i.test(message)) return "Tài khoản này không phải admin.";
  if (/check constraint/i.test(message)) return "Số nằm ngoài giới hạn cho phép.";
  if (/row-level security|permission denied/i.test(message)) return "Không có quyền (tài khoản không phải admin?).";
  if (/does not exist|schema cache|Could not find/i.test(message))
    return "Database chưa có phần admin (chưa chạy file migration 20261219010000_admin.sql).";
  return message;
}

export function OnlineAdmin() {
  const supabase = useMemo(() => getAdminSupabase(), []);
  const [phase, setPhase] = useState<Phase>({ kind: "checking" });

  /** After sign-in: make sure the account is an admin, then load the current values. */
  const enter = useCallback(
    async (email: string) => {
      const admin = await supabase.rpc("is_admin");
      if (admin.error) throw new Error(explain(admin.error.message));
      if (admin.data !== true) {
        await supabase.auth.signOut();
        throw new Error("Tài khoản này không phải admin.");
      }
      const { data, error } = await supabase.from("characters").select("id, hp, atk, def, spd, sprite_path");
      if (error) throw new Error(explain(error.message));
      setPhase({ kind: "ready", email, rows: (data ?? []) as Row[] });
    },
    [supabase],
  );

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => {
        const user = data.session?.user;
        if (!user) return setPhase({ kind: "login" });
        return enter(user.email ?? "");
      })
      .catch((e: Error) => setPhase({ kind: "login", error: e.message }));
  }, [supabase, enter]);

  const backend = useMemo<CardBackend>(
    () => ({
      async saveStats(id, s) {
        const { error } = await supabase.rpc("admin_update_character_stats", {
          p_id: id, p_hp: s.hp, p_atk: s.atk, p_def: s.def, p_spd: s.spd,
        });
        if (error) throw new Error(explain(error.message));
      },
      async uploadSprite(id, png) {
        const path = `${id}/${Date.now()}.png`; // new name every time: no stale CDN cache
        const up = await supabase.storage.from(SPRITE_BUCKET).upload(path, png, { contentType: "image/png", upsert: false });
        if (up.error) throw new Error(explain(up.error.message));
        const { error } = await supabase.rpc("admin_set_character_sprite", { p_id: id, p_path: path });
        if (error) throw new Error(explain(error.message));
        return spriteUrl(supabase, id, path) ?? getDefaults(id).sprite;
      },
      async resetStats(id) {
        const { error } = await supabase.rpc("admin_update_character_stats", {
          p_id: id, p_hp: null, p_atk: null, p_def: null, p_spd: null,
        });
        if (error) throw new Error(explain(error.message));
        return getDefaults(id).baseStats;
      },
      async resetSprite(id) {
        const { error } = await supabase.rpc("admin_set_character_sprite", { p_id: id, p_path: null });
        if (error) throw new Error(explain(error.message));
        return getDefaults(id).sprite;
      },
    }),
    [supabase],
  );

  if (phase.kind === "checking")
    return <p className="font-pixel text-xs text-muted text-center mt-24 anim-blink">LOADING...</p>;

  if (phase.kind === "login")
    return (
      <LoginForm
        error={phase.error}
        onSubmit={async (email, password) => {
          const { data, error } = await supabase.auth.signInWithPassword({ email, password });
          if (error) {
            const text = /confirm/i.test(error.message)
              ? "Email chưa được xác nhận. Trong Supabase, tạo user với ô \"Auto Confirm User\"."
              : /invalid/i.test(error.message)
                ? "Sai email hoặc mật khẩu."
                : error.message;
            return setPhase({ kind: "login", error: text });
          }
          await enter(data.user.email ?? email).catch((e: Error) => setPhase({ kind: "login", error: e.message }));
        }}
      />
    );

  if (phase.kind === "error") return <p className="text-hp-low text-center mt-24">{phase.error}</p>;

  const byId = new Map(phase.rows.map((r) => [r.id, r]));
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="font-pixel text-xs text-ssr">ADMIN · ONLINE</h1>
          <span className="text-muted text-base">{phase.email}</span>
          <button
            className="text-muted text-base underline ml-auto"
            onClick={async () => {
              await supabase.auth.signOut();
              setPhase({ kind: "login" });
            }}
          >
            Đăng xuất
          </button>
        </div>
        <p className="text-muted text-base leading-snug">
          Người chơi sẽ thấy thay đổi khi tải lại game. Chọn Mặc định hoặc Default để khôi phục giá trị ban đầu.
        </p>
      </header>
      <LobbyEditor client={supabase} />
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-pixel text-xs text-ssr">CHARACTERS</h2>
        {/* Creating characters lives in the "Nhân vật" tab; this opens its empty form directly. */}
        <Link href="/admin/characters?new=1" className="pixel-btn gold ml-auto">
          + Thêm nhân vật
        </Link>
      </div>
      <div className="grid md:grid-cols-2 gap-6">
        {CHARACTER_LIST.map((c) => {
          const row = byId.get(c.id);
          const d = getDefaults(c.id);
          const stats: Stats =
            parseStats({ hp: row?.hp, atk: row?.atk, def: row?.def, spd: row?.spd }) ?? d.baseStats;
          return (
            <CharacterCard
              key={c.id}
              character={c}
              initialStats={stats}
              initialSprite={spriteUrl(supabase, c.id, row?.sprite_path) ?? d.sprite}
              backend={backend}
            />
          );
        })}
      </div>
    </div>
  );
}

function LoginForm({ error, onSubmit }: { error?: string; onSubmit(email: string, password: string): Promise<void> }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="pixel-panel p-6 max-w-sm mx-auto mt-12 space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        await onSubmit(email.trim(), password);
        setBusy(false);
      }}
    >
      <h1 className="font-pixel text-xs text-ssr">ADMIN LOGIN</h1>
      <label className="flex flex-col gap-1">
        <span className="text-muted text-base">Email</span>
        <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className="bg-ink border-2 border-line px-2 py-1" />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-muted text-base">Mật khẩu</span>
        <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="bg-ink border-2 border-line px-2 py-1" />
      </label>
      {error && <p className="text-hp-low text-base">{error}</p>}
      <button className="pixel-btn blue w-full" disabled={busy}>
        {busy ? "..." : "Login"}
      </button>
    </form>
  );
}
