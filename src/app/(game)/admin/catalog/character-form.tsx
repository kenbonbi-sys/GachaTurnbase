"use client";

// Create / edit one character: info, stats, picture, the three skills, gacha visibility
// and banner pool. Saving goes through the CatalogBackend (database checks it again).
import { useEffect, useState } from "react";
import { STAT_KEYS, STAT_LIMITS, statError } from "@/game/data/character-overrides";
import {
  ID_PATTERN,
  RARITY_LABELS,
  ROLE_LABELS,
  SKILL_SLOTS,
  TEXT_LIMITS,
  characterErrors,
  starterKit,
  type Kit,
} from "@/game/data/character-schema";
import { getBuiltIn } from "@/game/data/characters";
import { RARITIES, ROLES, type Rarity, type Role, type Stats } from "@/game/types";
import { processSprite } from "../process-sprite";
import type { AdminBanner, AdminCharacter, CatalogBackend, SaveCharacterInput } from "./catalog-backend";
import { SkillEditor } from "./skill-editor";
import { Field, FlashLine, NumInput, Notice, RarityBadge, inputClass, type Flash } from "./ui";

interface Draft {
  id: string;
  name: string;
  title: string;
  rarity: Rarity;
  role: Role;
  sortOrder: number;
  useCodeStats: boolean;
  stats: Stats;
  useCodeKit: boolean;
  kit: Kit;
}

function toDraft(c: AdminCharacter | null): Draft {
  if (!c) {
    return {
      id: "",
      name: "",
      title: "",
      rarity: "R",
      role: "attacker",
      sortOrder: NaN,
      useCodeStats: false,
      stats: { hp: 900, atk: 110, def: 55, spd: 105 },
      useCodeKit: false,
      kit: starterKit(),
    };
  }
  return {
    id: c.id,
    name: c.name,
    title: c.title,
    rarity: c.rarity,
    role: c.role,
    sortOrder: c.sortOrder ?? NaN,
    useCodeStats: c.statsFromCode,
    stats: { ...c.stats },
    useCodeKit: c.kitFromCode,
    kit: structuredClone(c.kit),
  };
}

/** Turns a name into a suggested id: "Naruto Uzumaki" → "naruto_uzumaki". */
function suggestId(name: string) {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
}

export function CharacterForm({
  character,
  existingIds,
  banners,
  backend,
  onSaved,
  onClose,
}: {
  /** null = new character. */
  character: AdminCharacter | null;
  existingIds: Set<string>;
  banners: AdminBanner[];
  backend: CatalogBackend;
  /** Reload after a change; for a new character, `id` is the one just created. */
  onSaved(id: string): Promise<void>;
  onClose(): void;
}) {
  const isNew = character === null;
  const code = character ? getBuiltIn(character.id) : null;
  const [draft, setDraft] = useState<Draft>(() => toDraft(character));
  const [idTouched, setIdTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<Flash>(null);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  // Picture: chosen file → processed preview → upload.
  const [file, setFile] = useState<File | null>(null);
  const [removeWhite, setRemoveWhite] = useState(true);
  const [processed, setProcessed] = useState<{ blob: Blob; url: string } | null>(null);
  const [spriteError, setSpriteError] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    let url: string | null = null;
    processSprite(file, removeWhite)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setProcessed({ blob, url });
        setSpriteError(null);
      })
      .catch((e: Error) => !cancelled && setSpriteError(e.message));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, removeWhite]);

  // Effective values (code values when "use code" is on) are what gets validated.
  const effective = {
    id: draft.id,
    name: draft.name,
    title: draft.title,
    rarity: draft.rarity,
    role: draft.role,
    baseStats: draft.useCodeStats && code ? code.baseStats : draft.stats,
    kit: draft.useCodeKit && character ? character.kit : draft.kit,
  };
  const idTaken = isNew && existingIds.has(draft.id);
  const errors = [...characterErrors(effective), ...(idTaken ? ["Mã nhân vật đã tồn tại"] : [])];

  async function run(action: () => Promise<void>, ok: string, reloadId?: string) {
    setBusy(true);
    setFlash(null);
    try {
      await action();
      await onSaved(reloadId ?? draft.id);
      setFlash({ kind: "ok", text: ok });
    } catch (e) {
      setFlash({ kind: "error", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  const save = () => {
    const input: SaveCharacterInput = {
      id: draft.id,
      name: draft.name.trim(),
      title: draft.title.trim(),
      rarity: draft.rarity,
      role: draft.role,
      stats: draft.useCodeStats && code ? null : draft.stats,
      kit: draft.useCodeKit && code ? null : draft.kit,
      sortOrder: Number.isFinite(draft.sortOrder) ? Math.round(draft.sortOrder) : null,
    };
    return run(
      () => backend.saveCharacter(input),
      isNew ? "Đã tạo nhân vật (đang ẩn). Tải ảnh lên rồi bấm Hiện trong gacha." : "Đã lưu. Người chơi thấy thay đổi khi tải lại game.",
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="pixel-btn secondary text-[0.55rem]" onClick={onClose}>
          ← Danh sách
        </button>
        <h2 className="font-pixel text-xs text-ssr">{isNew ? "NEW CHARACTER" : `EDIT · ${character.name}`}</h2>
        {character && <RarityBadge rarity={character.rarity} />}
        {character && (
          <span className={`font-pixel text-[0.5rem] ${character.enabled ? "text-hp" : "text-muted"}`}>
            {character.enabled ? "SHOWN" : "HIDDEN"}
          </span>
        )}
      </div>

      {character?.repaired && (
        <Notice tone="warn">Dữ liệu đã lưu của nhân vật này bị lỗi; form đang hiện giá trị an toàn. Kiểm tra lại rồi bấm Lưu.</Notice>
      )}

      {/* ---------------- info + picture */}
      <section className="grid lg:grid-cols-[1fr_280px] gap-6">
        <div className="pixel-panel p-4 space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Tên" error={draft.name.trim() ? null : "Bắt buộc"}>
              <input
                className={inputClass}
                maxLength={TEXT_LIMITS.name}
                value={draft.name}
                onChange={(e) => set({ name: e.target.value, ...(isNew && !idTouched ? { id: suggestId(e.target.value) } : {}) })}
              />
            </Field>
            <Field
              label="Mã (id, không đổi được sau khi tạo)"
              error={isNew && draft.id && !ID_PATTERN.test(draft.id) ? "2–32 ký tự: a-z, 0-9, _ hoặc -" : idTaken ? "Đã tồn tại" : null}
            >
              <input
                className={inputClass}
                value={draft.id}
                disabled={!isNew}
                onChange={(e) => {
                  setIdTouched(true);
                  set({ id: e.target.value.toLowerCase() });
                }}
              />
            </Field>
            <Field label="Danh hiệu">
              <input className={inputClass} maxLength={TEXT_LIMITS.title} value={draft.title} onChange={(e) => set({ title: e.target.value })} />
            </Field>
            <Field label="Vai trò">
              <select className={inputClass} value={draft.role} onChange={(e) => set({ role: e.target.value as Role })}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Độ hiếm">
              <div className="flex gap-2">
                {RARITIES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => set({ rarity: r })}
                    className={`flex-1 border-2 py-1 font-pixel text-[0.6rem] rarity-${r} ${draft.rarity === r ? "border-ssr bg-panel-light" : "border-line bg-ink"}`}
                  >
                    {RARITY_LABELS[r]}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Thứ tự hiển thị" hint="Số nhỏ đứng trước. Để trống = mặc định.">
              <NumInput value={draft.sortOrder} onChange={(n) => set({ sortOrder: n })} />
            </Field>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-muted text-base">Chỉ số (ở cấp 1)</span>
              {code && (
                <label className="flex items-center gap-2 text-base">
                  <input type="checkbox" checked={draft.useCodeStats} onChange={(e) => set({ useCodeStats: e.target.checked })} />
                  Dùng chỉ số gốc trong code
                </label>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {STAT_KEYS.map((k) => {
                const shown = draft.useCodeStats && code ? code.baseStats[k] : draft.stats[k];
                return (
                  <Field key={k} label={k.toUpperCase()} error={draft.useCodeStats ? null : statError(k, draft.stats[k])}>
                    <NumInput
                      value={shown}
                      min={STAT_LIMITS[k].min}
                      max={STAT_LIMITS[k].max}
                      disabled={draft.useCodeStats && !!code}
                      onChange={(n) => set({ stats: { ...draft.stats, [k]: n } })}
                    />
                  </Field>
                );
              })}
            </div>
          </div>
        </div>

        <div className="pixel-panel p-4 space-y-3">
          <p className="text-muted text-base leading-none">Ảnh nhân vật</p>
          <div className="h-48 bg-ink/60 flex items-end justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={processed?.url ?? character?.sprite} alt="" className="max-h-full pixelated" />
          </div>
          {isNew ? (
            <p className="text-muted text-sm">Lưu nhân vật lần đầu rồi mới tải ảnh được.</p>
          ) : (
            <>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="text-base w-full"
                onChange={(e) => {
                  setProcessed(null);
                  setFile(e.target.files?.[0] ?? null);
                }}
              />
              <label className="flex items-center gap-2 text-base">
                <input type="checkbox" checked={removeWhite} onChange={(e) => setRemoveWhite(e.target.checked)} />
                Xoá nền trắng
              </label>
              {spriteError && <p className="text-hp-low text-sm">{spriteError}</p>}
              <button
                type="button"
                className="pixel-btn blue w-full text-[0.55rem]"
                disabled={!processed || busy}
                onClick={() =>
                  run(async () => {
                    await backend.uploadSprite(draft.id, processed!.blob);
                    setFile(null);
                    setProcessed(null);
                  }, "Đã tải ảnh lên.")
                }
              >
                Tải ảnh lên
              </button>
              {!character?.hasSprite && <p className="text-energy text-sm">Chưa có ảnh: cần ảnh trước khi hiện trong gacha.</p>}
            </>
          )}
        </div>
      </section>

      {/* ---------------- skills */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="font-pixel text-[0.6rem] text-ssr">SKILLS</h3>
          {code && (
            <label className="flex items-center gap-2 text-base">
              <input
                type="checkbox"
                checked={draft.useCodeKit}
                onChange={(e) => set({ useCodeKit: e.target.checked, ...(e.target.checked ? {} : { kit: structuredClone(character!.kit) }) })}
              />
              Dùng kỹ năng gốc trong code
            </label>
          )}
        </div>
        {SKILL_SLOTS.map((slot) => (
          <SkillEditor
            key={slot}
            slot={slot}
            value={draft.useCodeKit && character ? character.kit[slot] : draft.kit[slot]}
            disabled={draft.useCodeKit && !!code}
            onChange={(next) => set({ kit: { ...draft.kit, [slot]: next } })}
            iconUrl={(p) => backend.iconUrl(p)}
            uploadIcon={isNew ? null : (png) => backend.uploadIcon(draft.id, slot, png)}
          />
        ))}
      </section>

      {/* ---------------- save */}
      <section className="pixel-panel p-4 space-y-3 sticky bottom-2 z-10">
        {errors.length > 0 ? (
          <details>
            <summary className="text-hp-low text-base cursor-pointer">Còn {errors.length} lỗi cần sửa trước khi lưu</summary>
            <ul className="text-hp-low text-sm leading-tight list-disc pl-5 mt-2">
              {errors.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </details>
        ) : (
          <p className="text-hp text-base">Dữ liệu hợp lệ.</p>
        )}
        <div className="flex flex-wrap gap-3">
          <button type="button" className="pixel-btn gold" disabled={busy || errors.length > 0} onClick={save}>
            {busy ? "..." : isNew ? "Tạo nhân vật" : "Lưu"}
          </button>
          {character && (
            <button
              type="button"
              className={`pixel-btn ${character.enabled ? "crimson" : "blue"}`}
              disabled={busy}
              onClick={() =>
                run(
                  () => backend.setEnabled(character.id, !character.enabled),
                  character.enabled ? "Đã ẩn khỏi gacha. Người đã sở hữu vẫn dùng được." : "Đã hiện trong gacha.",
                )
              }
            >
              {character.enabled ? "Ẩn khỏi gacha" : "Hiện trong gacha"}
            </button>
          )}
        </div>
        <FlashLine flash={flash} />
      </section>

      {/* ---------------- banner pool */}
      {character && banners.length > 0 && (
        <section className="pixel-panel p-4 space-y-3">
          <h3 className="font-pixel text-[0.6rem] text-ssr">BANNER POOL</h3>
          {banners.map((b) => (
            <PoolControls key={b.id} banner={b} characterId={character.id} busy={busy} onSet={(w, f) => run(() => backend.setPoolEntry(b.id, character.id, w, f), "Đã cập nhật banner.")} />
          ))}
          <p className="text-muted text-sm">Nhân vật chỉ ra trong gacha khi đang hiện, có trong banner và tỉ lệ bậc {character.rarity} của banner lớn hơn 0%.</p>
        </section>
      )}
    </div>
  );
}

function PoolControls({ banner, characterId, busy, onSet }: { banner: AdminBanner; characterId: string; busy: boolean; onSet(weight: number, featured: boolean): void }) {
  const entry = banner.pool.find((p) => p.characterId === characterId);
  const [weight, setWeight] = useState(entry?.weight ?? 1);
  return (
    <div className="flex flex-wrap items-end gap-3">
      <span className="text-base min-w-40">{banner.name}</span>
      <label className="flex items-center gap-2 text-base">
        <input type="checkbox" disabled={busy} checked={!!entry} onChange={(e) => onSet(e.target.checked ? Math.max(1, weight || 1) : 0, entry?.featured ?? false)} />
        Có trong banner
      </label>
      {entry && (
        <>
          <div className="w-32">
            <Field label="Trọng số (1–1000)">
              <NumInput
                value={weight}
                min={1}
                max={1000}
                onChange={setWeight}
                onCommit={(n) => Number.isInteger(n) && n >= 1 && n <= 1000 && n !== entry.weight && onSet(n, entry.featured)}
              />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-base">
            <input type="checkbox" disabled={busy} checked={entry.featured} onChange={(e) => onSet(entry.weight, e.target.checked)} />
            Nổi bật (featured)
          </label>
        </>
      )}
    </div>
  );
}
