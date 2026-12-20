"use client";

// Admin page "Nhân vật": every character (built-in and admin-made) with filters, and the
// create / edit form.
import { useMemo, useState } from "react";
import { RARITY_LABELS, ROLE_LABELS } from "@/game/data/character-schema";
import { RARITIES, type Rarity } from "@/game/types";
import { AdminGate, type CatalogData } from "./admin-gate";
import { CharacterForm } from "./character-form";
import type { AdminCharacter, CatalogBackend } from "./catalog-backend";
import { RarityBadge, inputClass } from "./ui";

export function CharacterAdmin() {
  return <AdminGate>{(ctx) => <CharacterAdminReady {...ctx} />}</AdminGate>;
}

type Status = "all" | "shown" | "hidden" | "custom" | "no_banner";
const NEW = "__new__";

function CharacterAdminReady({ backend, data, reload }: { backend: CatalogBackend; data: CatalogData; reload(): Promise<void> }) {
  // "/admin/characters?new=1" (the "+ Thêm nhân vật" button on the Lobby & Stats page) opens the create form.
  // This part only renders in the browser, after the admin data has loaded, so reading the URL here is safe.
  const [selected, setSelected] = useState<string | null>(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).has("new") ? NEW : null,
  );
  const [query, setQuery] = useState("");
  const [rarity, setRarity] = useState<Rarity | "all">("all");
  const [status, setStatus] = useState<Status>("all");

  const inBanner = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of data.banners) for (const p of b.pool) m.set(p.characterId, (m.get(p.characterId) ?? 0) + p.weight);
    return m;
  }, [data.banners]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...data.characters]
      .sort((a, b) => (a.sortOrder ?? 1e9) - (b.sortOrder ?? 1e9) || RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity) || a.name.localeCompare(b.name))
      .filter((c) => !q || c.name.toLowerCase().includes(q) || c.id.includes(q) || c.title.toLowerCase().includes(q))
      .filter((c) => rarity === "all" || c.rarity === rarity)
      .filter((c) =>
        status === "all" ? true : status === "shown" ? c.enabled : status === "hidden" ? !c.enabled : status === "custom" ? c.custom : !inBanner.has(c.id),
      );
  }, [data.characters, query, rarity, status, inBanner]);

  if (selected !== null) {
    const character = selected === NEW ? null : (data.characters.find((c) => c.id === selected) ?? null);
    return (
      <CharacterForm
        key={selected}
        character={character}
        existingIds={new Set(data.characters.map((c) => c.id))}
        banners={data.banners}
        backend={backend}
        onSaved={async (id) => {
          await reload();
          if (selected === NEW) setSelected(id); // switch to the created character (enables uploads)
        }}
        onClose={() => {
          setSelected(null);
          // Drop "?new=1" so a reload shows the list, not the empty form again.
          if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
        }}
      />
    );
  }

  const counts = RARITIES.map((r) => [r, data.characters.filter((c) => c.rarity === r).length] as const);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-pixel text-xs text-ssr">CHARACTERS ({data.characters.length})</h1>
        <span className="text-muted text-base">
          {counts.map(([r, n]) => `${r}: ${n}`).join(" · ")} · đang hiện: {data.characters.filter((c) => c.enabled).length}
        </span>
        <button type="button" className="pixel-btn gold ml-auto" onClick={() => setSelected(NEW)}>
          + Thêm nhân vật
        </button>
      </div>

      <div className="grid sm:grid-cols-[1fr_auto_auto] gap-3">
        <input className={inputClass} placeholder="Tìm theo tên, mã, danh hiệu..." value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Tìm nhân vật" />
        <select className={inputClass} value={rarity} onChange={(e) => setRarity(e.target.value as Rarity | "all")} aria-label="Lọc độ hiếm">
          <option value="all">Mọi độ hiếm</option>
          {RARITIES.map((r) => (
            <option key={r} value={r}>
              {RARITY_LABELS[r]}
            </option>
          ))}
        </select>
        <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value as Status)} aria-label="Lọc trạng thái">
          <option value="all">Mọi trạng thái</option>
          <option value="shown">Đang hiện</option>
          <option value="hidden">Đang ẩn</option>
          <option value="custom">Tạo trong admin</option>
          <option value="no_banner">Chưa có trong banner</option>
        </select>
      </div>

      {list.length === 0 ? (
        <p className="text-muted text-center py-12">Không có nhân vật nào khớp bộ lọc.</p>
      ) : (
        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4" data-testid="character-grid">
          {list.map((c) => (
            <li key={c.id}>
              <CharacterTile character={c} weight={inBanner.get(c.id)} onOpen={() => setSelected(c.id)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CharacterTile({ character: c, weight, onOpen }: { character: AdminCharacter; weight?: number; onOpen(): void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`pixel-panel w-full p-3 flex flex-col items-center gap-1 cursor-pointer hover:brightness-110 ${c.enabled ? "" : "opacity-60"}`}
    >
      <div className="flex w-full items-center justify-between">
        <RarityBadge rarity={c.rarity} />
        <span className={`font-pixel text-[0.45rem] ${c.enabled ? "text-hp" : "text-muted"}`}>{c.enabled ? "SHOWN" : "HIDDEN"}</span>
      </div>
      <div className="h-28 flex items-end">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={c.sprite} alt="" className="max-h-28 pixelated" />
      </div>
      <span className="leading-none text-center">{c.name}</span>
      <span className="text-muted text-sm leading-none">
        {c.id} · {ROLE_LABELS[c.role]}
      </span>
      <span className="text-sm leading-none">
        {weight ? <span className="text-gem">Banner ×{weight}</span> : <span className="text-muted">Không trong banner</span>}
        {c.custom && <span className="text-energy"> · tự tạo</span>}
        {c.repaired && <span className="text-hp-low"> · lỗi dữ liệu</span>}
      </span>
    </button>
  );
}
