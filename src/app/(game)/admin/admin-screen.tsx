"use client";

// Local admin (offline mode, `npm run dev` only): saves into project files through /api/admin/characters.
import { CHARACTER_LIST } from "@/game/data/characters";
import { CharacterCard, type CardBackend } from "./character-card";
import { LobbyEditor } from "./lobby-editor";

const API = "/api/admin/characters";

async function callApi(init: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetch(API, { method: "POST", ...init });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || data.ok !== true) throw new Error(typeof data.error === "string" ? data.error : `Lỗi ${res.status}`);
  return data;
}

const localBackend: CardBackend = {
  async saveStats(id, baseStats) {
    await callApi({ headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, baseStats }) });
  },
  async uploadSprite(id, png) {
    const form = new FormData();
    form.set("id", id);
    form.set("file", png, `${id}.png`);
    const data = await callApi({ body: form });
    return String(data.sprite);
  },
};

export function AdminScreen() {
  return (
    <div className="space-y-6">
      <LobbyEditor />
      <header className="space-y-2">
        <h1 className="font-pixel text-xs text-ssr">ADMIN · CHARACTERS (LOCAL)</h1>
        <p className="text-muted text-base leading-snug">
          Game đang chạy offline nên trang này ghi thẳng vào thư mục game
          (src/game/data/character-overrides.json và public/sprites), trang có thể tự tải lại. Lưu từng nhân
          vật một: khi trang tự tải lại, phần đang sửa dở ở thẻ khác sẽ mất. Đổi stats quá thấp có thể làm test
          trận 1-1 báo lỗi.
        </p>
      </header>
      <div className="grid md:grid-cols-2 gap-6">
        {CHARACTER_LIST.map((c) => (
          <CharacterCard key={c.id} character={c} initialStats={c.baseStats} initialSprite={c.sprite} backend={localBackend} />
        ))}
      </div>
    </div>
  );
}
