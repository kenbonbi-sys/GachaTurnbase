"use client";

import { useEffect, useState } from "react";
import { STAT_KEYS, STAT_LIMITS, statError } from "@/game/data/character-overrides";
import type { CharacterDef, Stats } from "@/game/types";
import { processSprite } from "./process-sprite";

/** Where a card saves to: local files (dev) or Supabase (online). */
export interface CardBackend {
  saveStats(id: string, stats: Stats): Promise<void>;
  /** Returns the URL of the new sprite. */
  uploadSprite(id: string, png: Blob): Promise<string>;
  /** Online only: go back to the values in the game code. Returns them. */
  resetStats?(id: string): Promise<Stats>;
  resetSprite?(id: string): Promise<string>;
}

type Message = { kind: "ok" | "error"; text: string } | null;

const toForm = (s: Stats) => ({ hp: String(s.hp), atk: String(s.atk), def: String(s.def), spd: String(s.spd) });

export function CharacterCard({
  character: c,
  initialStats,
  initialSprite,
  backend,
}: {
  character: CharacterDef;
  initialStats: Stats;
  initialSprite: string;
  backend: CardBackend;
}) {
  const [stats, setStats] = useState<Record<keyof Stats, string>>(() => toForm(initialStats));
  const [spriteUrl, setSpriteUrl] = useState(initialSprite);
  const [file, setFile] = useState<File | null>(null);
  const [removeWhite, setRemoveWhite] = useState(true);
  const [processed, setProcessed] = useState<{ blob: Blob; url: string } | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  // In local mode saving rewrites a file the game imports, so the dev server reloads the page.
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

  async function run(task: () => Promise<string>) {
    setBusy(true);
    setMessage(null);
    try {
      flash(await task());
    } catch (err) {
      setMessage({ kind: "error", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const saveStats = () =>
    run(async () => {
      const s = Object.fromEntries(STAT_KEYS.map((k) => [k, Number(stats[k])])) as unknown as Stats;
      await backend.saveStats(c.id, s);
      return "Đã lưu stats.";
    });

  const uploadSprite = () =>
    run(async () => {
      if (!processed) throw new Error("Chưa có ảnh mới.");
      setSpriteUrl(await backend.uploadSprite(c.id, processed.blob));
      setFile(null);
      setProcessed(null);
      setInputKey((k) => k + 1);
      return "Đã đổi ảnh.";
    });

  const resetStats = backend.resetStats;
  const resetSprite = backend.resetSprite;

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
          <input
            type="checkbox"
            checked={removeWhite}
            disabled={busy}
            onChange={(e) => {
              setProcessed(null);
              setRemoveWhite(e.target.checked);
            }}
          />
          Xóa nền trắng
        </label>
        <div className="flex flex-wrap gap-3">
          <button className="pixel-btn gold" disabled={busy || !processed} onClick={uploadSprite}>
            Upload
          </button>
          {resetSprite && (
            <button
              className="pixel-btn secondary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  setSpriteUrl(await resetSprite(c.id));
                  return "Đã dùng lại ảnh gốc.";
                })
              }
            >
              Default image
            </button>
          )}
        </div>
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
      <div className="flex flex-wrap gap-3">
        <button className="pixel-btn blue" disabled={busy || !statsValid} onClick={saveStats}>
          Save stats
        </button>
        {resetStats && (
          <button
            className="pixel-btn secondary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                setStats(toForm(await resetStats(c.id)));
                return "Đã dùng lại stats gốc.";
              })
            }
          >
            Default stats
          </button>
        )}
      </div>

      {message && (
        <p className={message.kind === "ok" ? "text-hp" : "text-hp-low"} role="status">
          {message.text}
        </p>
      )}
    </section>
  );
}
