import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { type Asset, checkDimensions, checkUpload, isSlot, maxBytes, validPath } from "@/lib/lobby-assets";
import { enqueue, forbiddenReason, writeAtomic } from "../local-files";

const root = path.join(process.cwd(), "public", "lobby", "uploads");
const manifest = path.join(root, "library.json");
const fail = (error: string, status = 400) => Response.json({ error }, { status });

async function readLibrary(): Promise<Asset[]> {
  try {
    return JSON.parse(await readFile(manifest, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function GET() {
  return Response.json({ assets: await readLibrary() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const reason = forbiddenReason(request);
  if (reason || (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY))
    return fail(reason ?? "Chỉ dành cho chế độ offline.", 403);
  if (Number(request.headers.get("content-length")) > maxBytes + 16384) return fail("Ảnh vượt quá 5 MB.", 413);
  const form = await request.formData().catch(() => null);
  const slot = form?.get("slot");
  if (!form || !isSlot(slot)) return fail("Vị trí không hợp lệ.");
  const file = form.get("file");
  const target = form.get("path");
  const action = form.get("action");
  try {
    return await enqueue(async () => {
      const assets = await readLibrary();
      if (file instanceof File) {
        let key: string;
        let bytes: Buffer;
        try {
          key = checkUpload(slot, file);
          const image = sharp(await file.arrayBuffer(), { limitInputPixels: 4096 ** 2 });
          const meta = await image.metadata();
          if (file.type !== "image/" + meta.format || (meta.pages ?? 1) > 1) return fail("Cần ảnh tĩnh PNG, JPG hoặc WebP.");
          checkDimensions(slot, meta.width, meta.height);
          bytes = await image.autoOrient().toBuffer();
        } catch {
          return fail("Ảnh không hợp lệ hoặc vượt giới hạn kích thước.");
        }
        await mkdir(path.join(root, slot), { recursive: true });
        await writeAtomic(path.join(root, key), bytes);
        assets.unshift({ slot, path: key, name: file.name.slice(0, 100), active: false });
      } else {
        const index = assets.findIndex(a => a.slot === slot && a.path === target);
        if (target !== "" && (!validPath(slot, target) || index < 0)) return fail("Không tìm thấy ảnh.");
        if (action === "activate") {
          for (const item of assets) if (item.slot === slot) item.active = item.path === target;
        } else if (action === "delete" && index >= 0) {
          if (assets[index].active) return fail("Không thể xóa ảnh đang dùng.", 409);
          assets.splice(index, 1);
        } else return fail("Thao tác không hợp lệ.");
      }
      await mkdir(root, { recursive: true });
      await writeAtomic(manifest, JSON.stringify(assets, null, 2) + "\n");
      if (!file && action === "delete" && validPath(slot, target)) await rm(path.join(root, target), { force: true });
      return Response.json({ assets });
    });
  } catch (error) {
    console.error("[lobby]", error);
    return fail("Không thể lưu thư viện.", 500);
  }
}
