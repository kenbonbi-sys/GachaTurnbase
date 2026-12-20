export const slots = {
  background: "Hình nền",
  forest: "1-1 · Forest Outskirts",
  hideout: "1-2 · Hidden Hideout",
  valley: "1-3 · Valley of the End",
  palace: "1-4 · Moon Palace",
  battle: "Battle",
  event: "Event",
  shop: "Shop",
  login: "Account",
  mail: "Mail",
  admin: "Settings",
  team: "Team",
  summon: "Summon",
  adventure: "Adventure",
  sword: "Lực chiến",
  gem: "Gem",
  star: "Lượt triệu hồi",
  speaker: "Thông báo",
  chapter: "Phần thưởng",
  lock: "Khóa",
  plus: "Thêm gem",
  alert: "Dấu báo",
  arrow: "Mũi tên",
} as const;

export type Slot = keyof typeof slots;
export const slotKeys = Object.keys(slots) as Slot[];
export const isSlot = (value: unknown): value is Slot =>
  typeof value === "string" && Object.hasOwn(slots, value);

export const defaultBackground = "/lobby/dusk.webp";
export const arenaSlots = { "1-1": "forest", "1-2": "hideout", "1-3": "valley", "1-4": "palace" } as const;
export type ArenaSlot = (typeof arenaSlots)[keyof typeof arenaSlots];
export function arenaFor(stage: string): ArenaSlot {
  return Object.hasOwn(arenaSlots, stage) ? arenaSlots[stage as keyof typeof arenaSlots] : "forest";
}
export const isArena = (slot: Slot): slot is ArenaSlot => Object.values<string>(arenaSlots).includes(slot);
export const isBackdrop = (slot: Slot) => slot === "background" || isArena(slot);
export function builtInAsset(slot: Slot) {
  if (slot === "background") return defaultBackground;
  return isArena(slot) ? "/battle/" + slot + ".webp" : "/lobby/" + slot + ".svg";
}
export const bucket = "lobby-assets";
export const maxBytes = 5 * 1024 * 1024;
export const formats = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
export const maxSide = (slot: Slot) => isBackdrop(slot) ? 4096 : 512;
export type Asset = { slot: Slot; path: string; name: string; active: boolean };
export type Theme = Partial<Record<Slot, string>>;

export function validPath(slot: Slot, path: unknown): path is string {
  return typeof path === "string" && path.startsWith(slot + "/") &&
    /^[a-z]+\/[a-f0-9-]{36}\.(png|jpg|webp)$/.test(path);
}

export function activeTheme(assets: Asset[], url: (path: string) => string): Theme {
  const theme: Theme = {};
  for (const asset of assets) {
    if (asset.active && isSlot(asset.slot) && validPath(asset.slot, asset.path)) {
      theme[asset.slot] = url(asset.path);
    }
  }
  return theme;
}

export function checkUpload(slot: Slot, file: File) {
  if (!Object.hasOwn(formats, file.type) || !file.size) throw new Error("Hãy chọn ảnh PNG, JPG hoặc WebP.");
  if (file.size > maxBytes) throw new Error("Ảnh vượt quá 5 MB.");
  return slot + "/" + crypto.randomUUID() + "." + formats[file.type as keyof typeof formats];
}

export function checkDimensions(slot: Slot, width: number, height: number) {
  const limit = maxSide(slot);
  if (!width || !height || Math.max(width, height) > limit) {
    throw new Error("Mỗi cạnh ảnh phải từ 1 đến " + limit + " px.");
  }
}
