// Admin API for /admin: edit character stats and upload sprites.
// LOCAL DEV ONLY. It writes files inside the project (a JSON file in src/ and PNGs in
// public/), which only works with `npm run dev`. On Vercel / `next start` it answers 403.
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { CHARACTERS } from "@/game/data/characters";
import { parseSpriteVersion, parseStats, type OverrideFile } from "@/game/data/character-overrides";

const ROOT = process.cwd();
const OVERRIDES_PATH = path.join(ROOT, "src", "game", "data", "character-overrides.json");
const SPRITES_DIR = path.join(ROOT, "public", "sprites");
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_SPRITE_SIDE = 2048;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_IEND = [0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];

const fail = (status: number, error: string) => Response.json({ ok: false, error }, { status });

/** Only the developer's own browser on this machine may call this API. */
function forbiddenReason(request: Request): string | null {
  if (process.env.NODE_ENV !== "development") return "Admin chỉ dùng được khi chạy local (npm run dev).";
  const host = request.headers.get("host") ?? "";
  const hostname = host.replace(/:\d+$/, "");
  if (hostname !== "localhost" && hostname !== "127.0.0.1") return "Chỉ mở admin bằng localhost.";
  if (request.headers.get("origin") !== `http://${host}`) return "Yêu cầu không đến từ trang admin.";
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return "Yêu cầu không đến từ trang admin.";
  return null;
}

// Every read-modify-write goes through this queue so two saves can't overwrite each other.
// Kept on globalThis so it survives the dev server reloading this module.
const g = globalThis as { __adminQueue?: Promise<unknown> };
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = (g.__adminQueue ?? Promise.resolve()).then(task);
  g.__adminQueue = run.catch(() => {});
  return run;
}

/** Write to a temp file, then rename over the target (retry: Windows may hold the file briefly). */
async function writeAtomic(target: string, data: string | Uint8Array) {
  const tmp = `${target}.${process.pid}.tmp`;
  await writeFile(tmp, data);
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(tmp, target);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (attempt < 3 && (code === "EPERM" || code === "EBUSY" || code === "EACCES")) {
        await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
        continue;
      }
      await rm(tmp, { force: true });
      throw err;
    }
  }
}

async function readOverrides(): Promise<OverrideFile> {
  try {
    const parsed: unknown = JSON.parse(await readFile(OVERRIDES_PATH, "utf8"));
    return typeof parsed === "object" && parsed !== null ? (parsed as OverrideFile) : {};
  } catch {
    return {}; // missing or broken file: start again from the defaults in code
  }
}

async function updateOverride(id: string, change: (o: OverrideFile[string]) => void) {
  const all = await readOverrides();
  const entry = { ...all[id] };
  change(entry);
  all[id] = entry;
  await writeAtomic(OVERRIDES_PATH, JSON.stringify(all, null, 2) + "\n");
  return entry;
}

function pngSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24 || PNG_SIGNATURE.some((b, i) => bytes[i] !== b)) return null;
  if (String.fromCharCode(...bytes.subarray(12, 16)) !== "IHDR") return null;
  // A complete PNG ends with an IEND chunk; a cut-off file would show as a broken image.
  const tail = bytes.subarray(bytes.length - PNG_IEND.length);
  if (bytes.length < 8 + 25 + 12 || PNG_IEND.some((b, i) => tail[i] !== b)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

export async function POST(request: Request) {
  const reason = forbiddenReason(request);
  if (reason) return fail(403, reason);

  const type = request.headers.get("content-type") ?? "";
  try {
    // ---- Stats ----
    if (type.startsWith("application/json")) {
      let body: { id?: unknown; baseStats?: unknown };
      try {
        const parsed: unknown = await request.json();
        if (typeof parsed !== "object" || parsed === null) return fail(400, "Dữ liệu gửi lên không hợp lệ.");
        body = parsed;
      } catch {
        return fail(400, "Dữ liệu gửi lên không hợp lệ.");
      }
      const id = typeof body.id === "string" && Object.hasOwn(CHARACTERS, body.id) ? body.id : null;
      if (!id) return fail(400, "Không có nhân vật này.");
      const stats = parseStats(body.baseStats);
      if (!stats) return fail(400, "Stats không hợp lệ.");
      const entry = await enqueue(() => updateOverride(id, (o) => (o.baseStats = stats)));
      return Response.json({ ok: true, id, baseStats: entry.baseStats });
    }

    // ---- Sprite upload ----
    if (type.startsWith("multipart/form-data")) {
      let form: FormData;
      try {
        form = await request.formData();
      } catch {
        return fail(400, "Dữ liệu gửi lên không hợp lệ.");
      }
      const rawId = form.get("id");
      const id = typeof rawId === "string" && Object.hasOwn(CHARACTERS, rawId) ? rawId : null;
      if (!id) return fail(400, "Không có nhân vật này.");
      const file = form.get("file");
      if (!(file instanceof File)) return fail(400, "Chưa chọn ảnh.");
      if (file.size > MAX_UPLOAD_BYTES) return fail(400, "Ảnh lớn hơn 5 MB.");
      const bytes = new Uint8Array(await file.arrayBuffer());
      const size = pngSize(bytes);
      if (!size) return fail(400, "File không phải ảnh PNG.");
      if (size.width < 1 || size.height < 1 || size.width > MAX_SPRITE_SIDE || size.height > MAX_SPRITE_SIDE)
        return fail(400, `Ảnh tối đa ${MAX_SPRITE_SIDE}px mỗi cạnh.`);

      const entry = await enqueue(async () => {
        await writeAtomic(path.join(SPRITES_DIR, `${id}.png`), bytes);
        return updateOverride(id, (o) => (o.spriteVersion = Math.max(Date.now(), parseSpriteVersion(o.spriteVersion) + 1)));
      });
      return Response.json({ ok: true, id, sprite: `/sprites/${id}.png?v=${entry.spriteVersion}` });
    }

    return fail(415, "Kiểu dữ liệu không hỗ trợ.");
  } catch (err) {
    console.error("[admin] save failed", err);
    return fail(500, "Lưu thất bại, xem log của server.");
  }
}
