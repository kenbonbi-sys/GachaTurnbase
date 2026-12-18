"use client";

import { useEffect, useState } from "react";
import { CHARACTER_LIST } from "@/game/data/characters";
import { STAT_KEYS, STAT_LIMITS, statError } from "@/game/data/character-overrides";
import type { CharacterDef, Stats } from "@/game/types";
import { processSprite } from "./process-sprite";

const API = "/api/admin/characters";

type Message = { kind: "ok" | "error"; text: string } | null;

async function callApi(init: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetch(API, { method: "POST", ...init });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || data.ok !== true) throw new Error(typeof data.error === "string" ? data.error : `Lỗi ${res.status}`);
  return data;
}

export function AdminScreen() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="font-pixel text-xs text-ssr">ADMIN · CHARACTERS</h1>
        <p className="text-muted text-base leading-snug">
          Trang này chỉ chạy khi mở game ở máy của bạn. Lưu xong, dữ liệu ghi thẳng vào thư mục game
          (src/game/data/character-overrides.json và public/sprites), trang có thể tự tải lại. Muốn bản
          online đổi theo thì cần commit, push rồi build lại. Lưu từng nhân vật một: khi trang tự tải lại, phần đang sửa dở ở thẻ khác sẽ mất. Đổi stats quá thấp có thể làm test trận 1-1 báo lỗi.
        </p>
      </header>
      <div className="grid md:grid-cols-2 gap-6">
        {CHARACTER_LIST.map((c) => (
          <CharacterCard key={c.id} character={c} />
        ))}
      </div>
    </div>
  );
}

function CharacterCard({ character: c }: { character: CharacterDef }) {
  const [stats, setStats] = useState<Record<keyof Stats, string>>(() => ({
    hp: String(c.baseStats.hp),
    atk: String(c.baseStats.atk),
    def: String(c.baseStats.def),
    spd: String(c.baseStats.spd),
  }));
  const [spriteUrl, setSpriteUrl] = useState(c.sprite);
  const [file, setFile] = useState<File | null>(null);
  const [removeWhite, setRemoveWhite] = useState(true);
  const [processed, setProcessed] = useState<{ blob: Blob; url: string } | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  // Saving rewrites a file the game imports, so the dev server reloads this page.
  // The success message is kept in sessionStorage so it survives that reload.
  const flashKey = `admin-flash-${c.id}`;
  function flash(text: string) {
    sessionStorage.setItem(flashKey, JSON.stringify({ text, at: Date.now() }));
    setMessage({ kind: "ok", text });
  }
  useEffect(() => {
    const raw = sessionStorage.getItem(flashKey);
    if (!raw) return;
    sessionStorage.removeItem(flashKey);
    try {
      const { text, at } = JSON.parse(raw) as { text: string; at: number };
      // Only show it right after the reload, not on a later visit.
      if (Date.now() - at < 15000) setMessage({ kind: "ok", text }); // eslint-disable-line react-hooks/set-state-in-effect
    } catch {}
  }, [flashKey]);

  // Re-process the chosen picture whenever it or the "remove white" option changes.
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    let url: string | null = null;
    processSprite(file, removeWhite)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setProcessed({ blob, url });
        setMessage(null);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setProcessed(null);
        setMessage({ kind: "error", text: err.message });
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, removeWhite]);

  const errors = Object.fromEntries(
    STAT_KEYS.map((k) => [k, statError(k, stats[k].trim() === "" ? NaN : Number(stats[k]))]),
  ) as Record<keyof Stats, string | null>;
  const statsValid = STAT_KEYS.every((k) => errors[k] === null);

  async function saveStats() {
    setBusy(true);
    setMessage(null);
    try {
      const baseStats = Object.fromEntries(STAT_KEYS.map((k) => [k, Number(stats[k])]));
      await callApi({ headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, baseStats }) });
      flash("Đã lưu stats.");
    } catch (err) {
      setMessage({ kind: "error", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function uploadSprite() {
    if (!processed) return;
    setBusy(true);
    setMessage(null);
    try {
      const form = new FormData();
      form.set("id", c.id);
      form.set("file", processed.blob, `${c.id}.png`);
      const data = await callApi({ body: form });
      setSpriteUrl(String(data.sprite));
      setFile(null);
      setProcessed(null);
      setInputKey((k) => k + 1);
      flash("Đã đổi ảnh.");
    } catch (err) {
      setMessage({ kind: "error", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="pixel-panel p-4 space-y-4">
      <div className="flex items-baseline gap-3">
        <h2 className="font-pixel text-[0.7rem]">{c.name}</h2>
        <span className={`font-pixel text-[0.55rem] rarity-${c.rarity}`}>{c.rarity}</span>
        <span className="text-muted text-base">{c.title}</span>
      </div>

      <div className="flex gap-4 items-end">
        <figure className="flex flex-col items-center gap-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={spriteUrl} alt={c.name} className="pixelated h-32 w-auto" />
          <figcaption className="text-muted text-sm">Hiện tại</figcaption>
        </figure>
        {processed && (
          <figure className="flex flex-col items-center gap-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={processed.url} alt="Ảnh mới" className="pixelated h-32 w-auto outline-2 outline-dashed outline-gem" />
            <figcaption className="text-gem text-sm">Ảnh mới</figcaption>
          </figure>
        )}
      </div>

      <div className="space-y-2 text-base">
        <input
          key={inputKey}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={busy}
          onChange={(e) => {
            setProcessed(null); // never upload a preview of the previous picture
            setFile(e.target.files?.[0] ?? null);
          }}
          className="block w-full text-sm file:mr-3 file:px-3 file:py-1 file:bg-panel-light file:text-text file:border-0"
        />
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={removeWhite} disabled={busy} onChange={(e) => {
              setProcessed(null);
              setRemoveWhite(e.target.checked);
            }} />
          Xóa nền trắng
        </label>
        <button className="pixel-btn gold" disabled={busy || !processed} onClick={uploadSprite}>
          Upload
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {STAT_KEYS.map((k) => (
          <label key={k} className="flex flex-col gap-1">
            <span className="font-pixel text-[0.55rem] text-muted">
              {k.toUpperCase()} ({STAT_LIMITS[k].min}–{STAT_LIMITS[k].max})
            </span>
            <input
              type="number"
              inputMode="numeric"
              step={1}
              min={STAT_LIMITS[k].min}
              max={STAT_LIMITS[k].max}
              value={stats[k]}
              disabled={busy}
              onChange={(e) => setStats((s) => ({ ...s, [k]: e.target.value }))}
              className={`bg-ink border-2 px-2 py-1 ${errors[k] ? "border-hp-low" : "border-line"}`}
            />
            {errors[k] && <span className="text-hp-low text-sm">{errors[k]}</span>}
          </label>
        ))}
      </div>
      <button className="pixel-btn blue" disabled={busy || !statsValid} onClick={saveStats}>
        Save stats
      </button>

      {message && (
        <p className={message.kind === "ok" ? "text-hp" : "text-hp-low"} role="status">
          {message.text}
        </p>
      )}
    </section>
  );
}
