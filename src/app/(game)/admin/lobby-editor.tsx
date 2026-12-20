"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LobbyView } from "@/components/lobby/lobby";
import { LobbyTheme, PixelIcon } from "@/components/pixel-icon";
import { Sprite } from "@/components/sprite";
import { STARTER_CHARACTER, STARTING_GEMS } from "@/game/data/banners";
import { activeTheme, formats, isArena, isBackdrop, maxSide, slotKeys, slots, type Asset, type Slot } from "@/lib/lobby-assets";
import { lobbyLibrary } from "@/lib/lobby-library";

const previewPlayer = {
  displayName: "Shinobi", gems: STARTING_GEMS, pity: {}, clearedStages: [], stageStars: {}, isGuest: false, username: null,
  roster: [{ characterId: STARTER_CHARACTER, level: 1, dupes: 0, xp: 0 }],
};

export function LobbyEditor({ client }: { client?: SupabaseClient }) {
  const library = useMemo(() => lobbyLibrary(client), [client]);
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [slot, setSlot] = useState<Slot>("background");
  const [preview, setPreview] = useState<string>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    library.list().then(rows => {
      if (!cancelled) setAssets(rows);
    }).catch(err => {
      if (!cancelled) setError(err.message);
    }).finally(() => {
      if (!cancelled) setBusy(false);
    });
    return () => { cancelled = true; };
  }, [library, retry]);

  const items = (assets ?? []).filter(a => a.slot === slot);
  const active = items.find(a => a.active)?.path ?? "";
  const selected = preview ?? active;
  const theme = activeTheme(assets ?? [], library.url);
  const draft = { ...theme, [slot]: selected ? library.url(selected) : undefined };
  const isBackground = isBackdrop(slot);
  const arena = isArena(slot);
  const choices = [{ name: "Mặc định", path: "" }, ...items];

  async function save(action: "activate" | "delete" | File) {
    if (action === "delete" && !window.confirm("Xóa ảnh đang xem trước khỏi thư viện?")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (action instanceof File) {
        const uploaded = await library.upload(slot, action);
        setAssets(uploaded.rows);
        setPreview(uploaded.path);
        setNotice("Đã tải lên. Chọn Áp dụng để đổi ảnh trong game.");
      } else {
        setAssets(await library.change(slot, selected || null, action));
        setPreview(undefined);
        setNotice(action === "delete" ? "Đã xóa ảnh." : arena ? "Đã cập nhật nền trận đấu." : "Đã cập nhật màn hình chính.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không lưu được ảnh.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details open className="pixel-panel p-4 sm:p-5">
      <summary className="font-pixel text-xs text-ssr cursor-pointer">ADMIN · LOBBY &amp; BATTLE</summary>
      <div className="mt-5 grid lg:grid-cols-[1fr_1.3fr] gap-6">
        <fieldset disabled={busy || !assets} className="min-w-0 space-y-3">
          <label className="flex items-center gap-3">
            <span>Vị trí</span>
            <select className="flex-1 min-w-0 bg-ink border-2 border-line px-2 py-1.5 text-text"
              value={slot} onChange={event => {
                setSlot(event.target.value as Slot);
                setPreview(undefined);
                setNotice("");
              }}>
              {slotKeys.map(key => <option key={key} value={key}>
                {isArena(key) ? "Nền trận · " : isBackdrop(key) ? "" : "Icon · "}{slots[key]}
              </option>)}
            </select>
          </label>
          <div className="flex items-center gap-3">
            <label className="relative shrink-0 bg-gem text-ink px-3 py-1 border-b-4 border-cyan-600 focus-within:outline-2">
              + Tải ảnh
              <input type="file" accept={Object.keys(formats).join(",")} aria-label="Tải ảnh"
                className="absolute inset-0 w-full opacity-0 cursor-pointer"
                onChange={event => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void save(file);
                }} />
            </label>
            <span className="text-base text-muted leading-tight">
              PNG, JPG, WebP · 5 MB · tối đa {maxSide(slot)} px/cạnh
              <br />{arena ? "Ảnh ngang 2:1, mặt đất ở 1/3 dưới." : isBackground ? "Gợi ý ảnh ngang 2:1, nhân vật đứng giữa." : "Ưu tiên PNG nền trong suốt."}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 max-h-60 overflow-auto">
            {choices.map(item => (
              <button type="button" key={item.path} aria-pressed={selected === item.path} title={item.name}
                className="group cursor-pointer relative min-w-0 bg-ink border-2 border-line aria-pressed:border-ssr hover:border-gem p-1"
                onClick={() => { setPreview(item.path); setNotice(""); }}>
                <LobbyTheme.Provider value={item.path ? { [slot]: library.url(item.path) } : {}}>
                  <PixelIcon name={slot} className={isBackground ? "w-full h-16 object-cover" : "mx-auto size-16 object-contain pixelated"} />
                </LobbyTheme.Provider>
                <span className="block truncate text-base">{item.name}</span>
                {item.path === active && <span className="absolute top-0 left-0 bg-ink/90 text-hp px-1 text-sm">Đang dùng</span>}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <button className="pixel-btn gold" disabled={busy || selected === active} onClick={() => void save("activate")}>Áp dụng</button>
            {selected && selected !== active && <button className="cursor-pointer underline text-hp-low" onClick={() => void save("delete")}>Xóa ảnh</button>}
            {busy && <span role="status">Đang xử lý…</span>}
          </div>
        </fieldset>
        <div className="min-w-0">
          <div className="flex justify-between items-center mb-2">
            <span className="text-ssr">{assets && selected === active ? "Đang dùng" : "Xem trước"} · {slots[slot]}</span>
            <Link href={arena ? "/battle" : "/home"} className="text-gem underline">{arena ? "Mở Battle" : "Mở Home"}</Link>
          </div>
          <div inert className="aspect-[2/1] [container-type:size] ring-2 ring-line">
            {arena ? (
              <LobbyTheme.Provider value={draft}>
                <div className="relative size-full overflow-hidden">
                  <PixelIcon name={slot} className="size-full object-cover pixelated" />
                  <div className="absolute inset-x-[20%] bottom-[24%] h-[32%] flex justify-between">
                    <Sprite characterId={STARTER_CHARACTER} height="100%" />
                    <Sprite characterId="madara" height="100%" flip />
                  </div>
                </div>
              </LobbyTheme.Provider>
            ) : <LobbyView theme={draft} player={previewPlayer} />}
          </div>
        </div>
      </div>
      <p role="status" className="text-hp mt-2">{notice}</p>
      {error && <p role="alert" className="text-hp-low">{error} <button className="underline cursor-pointer" onClick={() => {
        setBusy(true); setError(""); setPreview(undefined); setRetry(value => value + 1);
      }}>Tải lại</button></p>}
    </details>
  );
}
