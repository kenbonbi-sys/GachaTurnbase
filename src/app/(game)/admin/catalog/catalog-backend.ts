// Where the character / banner admin pages read and write.
// - online: Supabase (the real game). Security is enforced by the database (is_admin + RPCs).
// - sandbox: in memory, when Supabase is not configured. Nothing is saved anywhere: changes
//   only apply to this browser tab (the offline game in the same tab sees them) and are
//   lost on reload. Useful to try the pages locally.
import type { SupabaseClient } from "@supabase/supabase-js";
import { BANNERS, applyBannerCatalog, parseRates, type BannerRow, type PoolRow } from "@/game/data/banners";
import { parseStats } from "@/game/data/character-overrides";
import {
  PLACEHOLDER_SPRITE,
  characterErrors,
  parseKit,
  skillsToKit,
  starterKit,
  type Kit,
  type SkillSlotName,
} from "@/game/data/character-schema";
import { CHARACTERS, applyCatalog, getBuiltIn, isBuiltIn, type CatalogRow } from "@/game/data/characters";
import { RARITIES, ROLES, type Rarity, type Role, type Stats } from "@/game/types";
import { ICON_PATH, SPRITE_BUCKET, iconUrl, spriteUrl } from "@/lib/api/supabase-api";
import { getAdminSupabase } from "@/lib/supabase/admin-client";
import { isSupabaseConfigured } from "@/lib/supabase/client";

export interface AdminCharacter {
  id: string;
  name: string;
  title: string;
  rarity: Rarity;
  role: Role;
  stats: Stats;
  /** Built-in character whose stats are not overridden (NULL in the database). */
  statsFromCode: boolean;
  kit: Kit;
  /** Built-in character whose skills are not overridden. */
  kitFromCode: boolean;
  sprite: string;
  /** An uploaded picture exists (built-ins always have their code picture). */
  hasSprite: boolean;
  enabled: boolean;
  /** Made in the admin page (no code version to fall back on). */
  custom: boolean;
  sortOrder: number | null;
  /** Stored data was invalid: the form starts from safe values and shows a warning. */
  repaired: boolean;
}

export interface AdminPoolEntry {
  characterId: string;
  weight: number;
  featured: boolean;
}

export interface AdminBanner {
  id: string;
  name: string;
  costPerPull: number;
  hardPity: number;
  rates: Record<Rarity, number>;
  pool: AdminPoolEntry[];
}

export interface SaveCharacterInput {
  id: string;
  name: string;
  title: string;
  rarity: Rarity;
  role: Role;
  /** null = use the code values (built-ins only). */
  stats: Stats | null;
  /** null = use the code skills (built-ins only). */
  kit: Kit | null;
  sortOrder: number | null;
}

export type AccessCheck = { ok: true; who: string } | { ok: false; reason: "login" | "not_admin" | "error"; message?: string };

export interface CatalogBackend {
  kind: "online" | "sandbox";
  check(): Promise<AccessCheck>;
  load(): Promise<{ characters: AdminCharacter[]; banners: AdminBanner[] }>;
  saveCharacter(input: SaveCharacterInput): Promise<void>;
  setEnabled(id: string, enabled: boolean): Promise<void>;
  uploadSprite(id: string, png: Blob): Promise<void>;
  /** Stores a skill icon and returns its path (to put in the kit). */
  uploadIcon(id: string, slot: SkillSlotName, png: Blob): Promise<string>;
  iconUrl(path: string): string | null;
  saveBanner(b: Omit<AdminBanner, "pool">): Promise<void>;
  /** weight 0 removes the character from the banner. */
  setPoolEntry(bannerId: string, characterId: string, weight: number, featured: boolean): Promise<void>;
}

// ------------------------------------------------------------------ shared row → admin model

interface RawCharacter {
  id: string;
  name?: unknown;
  title?: unknown;
  rarity?: unknown;
  role?: unknown;
  hp?: unknown;
  atk?: unknown;
  def?: unknown;
  spd?: unknown;
  kit?: unknown;
  enabled?: unknown;
  custom?: unknown;
  sort_order?: unknown;
}

function toAdmin(row: RawCharacter, sprite: string | null): AdminCharacter {
  const code = getBuiltIn(row.id);
  const stats = parseStats({ hp: row.hp, atk: row.atk, def: row.def, spd: row.spd });
  const hasKit = row.kit !== null && row.kit !== undefined;
  const kit = hasKit ? parseKit(row.kit) : null;
  const rarity = (RARITIES as readonly unknown[]).includes(row.rarity) ? (row.rarity as Rarity) : null;
  const role = (ROLES as readonly unknown[]).includes(row.role) ? (row.role as Role) : null;
  const name = typeof row.name === "string" && row.name.trim() ? row.name : null;
  const repaired = (hasKit && !kit) || (!code && (!stats || !kit || !rarity || !role || !name));
  return {
    id: row.id,
    name: name ?? code?.name ?? row.id,
    title: typeof row.title === "string" ? row.title : (code?.title ?? ""),
    rarity: rarity ?? code?.rarity ?? "R",
    role: role ?? code?.role ?? "attacker",
    stats: stats ?? code?.baseStats ?? { hp: 900, atk: 110, def: 55, spd: 105 },
    statsFromCode: !!code && !stats,
    kit: kit ?? (code ? skillsToKit(code) : starterKit()),
    kitFromCode: !!code && !kit,
    sprite: sprite ?? code?.sprite ?? PLACEHOLDER_SPRITE,
    hasSprite: !!sprite || !!code,
    enabled: row.enabled !== false,
    custom: row.custom === true || !code,
    sortOrder: typeof row.sort_order === "number" ? row.sort_order : null,
    repaired,
  };
}

function toAdminBanners(rows: BannerRow[], pool: PoolRow[]): AdminBanner[] {
  return rows.map((b) => ({
    id: b.id,
    name: b.name,
    costPerPull: b.cost_per_pull,
    hardPity: b.hard_pity,
    rates:
      parseRates({ R: Number(b.rate_r ?? 0), SR: Number(b.rate_sr ?? 1 - b.ssr_rate), SSR: Number(b.rate_ssr ?? b.ssr_rate), UR: Number(b.rate_ur ?? 0) }) ??
      { R: 0, SR: 0.9, SSR: 0.1, UR: 0 },
    pool: pool
      .filter((p) => p.banner_id === b.id)
      .map((p) => ({ characterId: p.character_id, weight: p.weight, featured: p.featured === true })),
  }));
}

/** Database errors in words a beginner can act on. */
export function explain(message: string): string {
  if (/not an admin|42501/i.test(message)) return "Tài khoản này không phải admin.";
  if (/row-level security|permission denied/i.test(message)) return "Không có quyền (tài khoản không phải admin?).";
  if (/admin_save_character|admin_save_banner|admin_set_pool_entry|admin_set_character_enabled|schema cache|Could not find the function/i.test(message))
    return "Database chưa có phần quản lý nhân vật: chạy file supabase/migrations/20261220000000_character_catalog.sql (hoặc setup_all.sql) trong SQL Editor.";
  if (/duplicate|already exists/i.test(message)) return "Mã nhân vật đã tồn tại.";
  return message;
}

// ------------------------------------------------------------------ online (Supabase)

function createOnlineBackend(): CatalogBackend {
  const supabase: SupabaseClient = getAdminSupabase();
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { error } = await supabase.rpc(fn, args);
    if (error) throw new Error(explain(error.message));
  };
  return {
    kind: "online",
    async check() {
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (!user) return { ok: false, reason: "login" };
      const admin = await supabase.rpc("is_admin");
      if (admin.error) return { ok: false, reason: "error", message: explain(admin.error.message) };
      return admin.data === true ? { ok: true, who: user.email ?? "" } : { ok: false, reason: "not_admin" };
    },
    async load() {
      const [chars, banners, pool] = await Promise.all([
        supabase.from("characters").select("*"),
        supabase.from("banners").select("*"),
        supabase.from("banner_pool").select("*"),
      ]);
      for (const r of [chars, banners, pool]) if (r.error) throw new Error(explain(r.error.message));
      const rows = (chars.data ?? []) as (RawCharacter & { sprite_path?: unknown })[];
      if (rows.length > 0 && !("custom" in rows[0])) {
        throw new Error(explain("Could not find the function admin_save_character"));
      }
      return {
        characters: rows.map((r) => toAdmin(r, spriteUrl(supabase, r.id, r.sprite_path))),
        banners: toAdminBanners((banners.data ?? []) as BannerRow[], (pool.data ?? []) as PoolRow[]),
      };
    },
    async saveCharacter(c) {
      await rpc("admin_save_character", {
        p: {
          id: c.id,
          name: c.name,
          title: c.title,
          rarity: c.rarity,
          role: c.role,
          hp: c.stats?.hp ?? null,
          atk: c.stats?.atk ?? null,
          def: c.stats?.def ?? null,
          spd: c.stats?.spd ?? null,
          kit: c.kit,
          sort_order: c.sortOrder,
        },
      });
    },
    setEnabled: (id, enabled) => rpc("admin_set_character_enabled", { p_id: id, p_enabled: enabled }),
    async uploadSprite(id, png) {
      const path = `${id}/${Date.now()}.png`; // new name every time: no stale CDN cache
      const up = await supabase.storage.from(SPRITE_BUCKET).upload(path, png, { contentType: "image/png", upsert: false });
      if (up.error) throw new Error(explain(up.error.message));
      await rpc("admin_set_character_sprite", { p_id: id, p_path: path });
    },
    async uploadIcon(id, slot, png) {
      const path = `${id}/icon-${slot}-${Date.now()}.png`;
      const up = await supabase.storage.from(SPRITE_BUCKET).upload(path, png, { contentType: "image/png", upsert: false });
      if (up.error) throw new Error(explain(up.error.message));
      return path; // saved with the kit
    },
    iconUrl: (path) => iconUrl(supabase, path),
    saveBanner: (b) =>
      rpc("admin_save_banner", {
        p_id: b.id,
        p_name: b.name,
        p_cost: b.costPerPull,
        p_hard_pity: b.hardPity,
        p_rate_r: b.rates.R,
        p_rate_sr: b.rates.SR,
        p_rate_ssr: b.rates.SSR,
        p_rate_ur: b.rates.UR,
      }),
    setPoolEntry: (bannerId, characterId, weight, featured) =>
      rpc("admin_set_pool_entry", { p_banner_id: bannerId, p_character_id: characterId, p_weight: weight, p_featured: featured }),
  };
}

// ------------------------------------------------------------------ sandbox (memory only)

interface SandboxCharacter extends RawCharacter {
  sprite_url: string | null;
}

interface SandboxState {
  characters: Map<string, SandboxCharacter>;
  banners: BannerRow[];
  pool: PoolRow[];
  icons: Map<string, string>;
}

let sandbox: SandboxState | null = null;

function sandboxState(): SandboxState {
  if (sandbox) return sandbox;
  const characters = new Map<string, SandboxCharacter>();
  for (const id of Object.keys(CHARACTERS)) {
    if (!isBuiltIn(id)) continue;
    const c = getBuiltIn(id)!;
    characters.set(id, { id, name: c.name, rarity: c.rarity, enabled: true, custom: false, sprite_url: null });
  }
  sandbox = {
    characters,
    banners: BANNERS.map((b) => ({
      id: b.id,
      name: b.name,
      cost_per_pull: b.costPerPull,
      hard_pity: b.hardPity,
      ssr_rate: b.ssrRate,
      rate_r: b.rates.R,
      rate_sr: b.rates.SR,
      rate_ssr: b.rates.SSR,
      rate_ur: b.rates.UR,
    })),
    pool: BANNERS.flatMap((b) =>
      (b.pool ?? [...characters.keys()].map((id) => ({ characterId: id, weight: 1 }))).map((p) => ({
        banner_id: b.id,
        character_id: p.characterId,
        weight: p.weight,
        featured: b.featured.includes(p.characterId),
      })),
    ),
    icons: new Map(),
  };
  return sandbox;
}

/** Pushes the sandbox into the running game (this tab only). */
function applySandboxToGame(s: SandboxState) {
  applyCatalog(
    [...s.characters.values()].map(
      (c): CatalogRow => ({
        id: c.id,
        name: c.name as string,
        title: (c.title as string | null) ?? null,
        rarity: c.rarity as string,
        role: (c.role as string | null) ?? null,
        hp: (c.hp as number | null) ?? null,
        atk: (c.atk as number | null) ?? null,
        def: (c.def as number | null) ?? null,
        spd: (c.spd as number | null) ?? null,
        sprite_url: c.sprite_url,
        kit: c.kit ?? null,
        enabled: c.enabled !== false,
        sort_order: (c.sort_order as number | null) ?? null,
      }),
    ),
    (path) => s.icons.get(path) ?? null,
  );
  applyBannerCatalog(s.banners, s.pool, (id) => Object.hasOwn(CHARACTERS, id));
}

function createSandboxBackend(): CatalogBackend {
  const s = sandboxState();
  return {
    kind: "sandbox",
    check: async () => ({ ok: true, who: "sandbox" }),
    async load() {
      return {
        characters: [...s.characters.values()].map((c) => toAdmin(c, c.sprite_url)),
        banners: toAdminBanners(s.banners, s.pool),
      };
    },
    async saveCharacter(c) {
      const existing = s.characters.get(c.id);
      const custom = existing ? existing.custom === true : true;
      if (custom) {
        const errors = characterErrors({ ...c, baseStats: c.stats, kit: c.kit });
        if (errors.length) throw new Error(errors[0]);
      }
      for (const slot of ["basic", "skill", "ultimate"] as const) {
        const icon = c.kit?.[slot].icon;
        if (icon && (!ICON_PATH.test(icon) || !icon.startsWith(`${c.id}/`))) throw new Error("Icon không hợp lệ");
      }
      s.characters.set(c.id, {
        id: c.id,
        name: c.name.trim(),
        title: c.title,
        rarity: c.rarity,
        role: c.role,
        hp: c.stats?.hp ?? null,
        atk: c.stats?.atk ?? null,
        def: c.stats?.def ?? null,
        spd: c.stats?.spd ?? null,
        kit: c.kit,
        sort_order: c.sortOrder,
        enabled: existing ? existing.enabled : false, // new characters start hidden, like online
        custom,
        sprite_url: existing?.sprite_url ?? null,
      });
      applySandboxToGame(s);
    },
    async setEnabled(id, enabled) {
      const c = s.characters.get(id);
      if (!c) throw new Error("character not found");
      if (enabled && c.custom && (!c.sprite_url || !c.kit || !c.role || c.hp === null || c.hp === undefined)) {
        throw new Error("Nhân vật chưa đủ dữ liệu (cần ảnh, chỉ số và kỹ năng) để hiện");
      }
      c.enabled = enabled;
      applySandboxToGame(s);
    },
    async uploadSprite(id, png) {
      const c = s.characters.get(id);
      if (!c) throw new Error("Lưu nhân vật trước khi tải ảnh");
      c.sprite_url = URL.createObjectURL(png);
      applySandboxToGame(s);
    },
    async uploadIcon(id, slot, png) {
      if (!s.characters.has(id)) throw new Error("Lưu nhân vật trước khi tải icon");
      const path = `${id}/icon-${slot}-${Date.now()}.png`;
      s.icons.set(path, URL.createObjectURL(png));
      return path;
    },
    iconUrl: (path) => s.icons.get(path) ?? null,
    async saveBanner(b) {
      const row = s.banners.find((x) => x.id === b.id);
      if (!row) throw new Error("banner not found");
      if (!parseRates(b.rates)) throw new Error("Tỉ lệ 4 bậc phải cộng lại đúng 100%");
      Object.assign(row, {
        name: b.name,
        cost_per_pull: b.costPerPull,
        hard_pity: b.hardPity,
        rate_r: b.rates.R,
        rate_sr: b.rates.SR,
        rate_ssr: b.rates.SSR,
        rate_ur: b.rates.UR,
        ssr_rate: b.rates.SSR + b.rates.UR,
      });
      applySandboxToGame(s);
    },
    async setPoolEntry(bannerId, characterId, weight, featured) {
      s.pool = s.pool.filter((p) => !(p.banner_id === bannerId && p.character_id === characterId));
      if (weight > 0) s.pool.push({ banner_id: bannerId, character_id: characterId, weight, featured });
      applySandboxToGame(s);
    },
  };
}

let backend: CatalogBackend | null = null;

export function getCatalogBackend(): CatalogBackend {
  backend ??= isSupabaseConfigured ? createOnlineBackend() : createSandboxBackend();
  return backend;
}
