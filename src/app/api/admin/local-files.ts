import { rename, rm, writeFile } from "node:fs/promises";

/** Only the developer's own browser on this machine may call this API. */
export function forbiddenReason(request: Request): string | null {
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
export function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = (g.__adminQueue ?? Promise.resolve()).then(task);
  g.__adminQueue = run.catch(() => {});
  return run;
}

/** Write to a temp file, then rename over the target (retry: Windows may hold the file briefly). */
export async function writeAtomic(target: string, data: string | Uint8Array) {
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
