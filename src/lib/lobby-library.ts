import type { SupabaseClient } from "@supabase/supabase-js";
import { type Asset, type Slot, bucket, checkDimensions, checkUpload, isArena } from "./lobby-assets";

async function local(form?: FormData): Promise<Asset[]> {
  const res = await fetch("/api/admin/lobby", form ? { method: "POST", body: form } : { cache: "no-store" });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  return body.assets;
}

export function lobbyLibrary(client?: SupabaseClient) {
  const storage = client?.storage.from(bucket);
  return {
    url: (path: string) => storage ? storage.getPublicUrl(path).data.publicUrl : "/lobby/uploads/" + path,
    async list(activeOnly = false): Promise<Asset[]> {
      if (!client) return local();
      let query = client.from("lobby_assets").select("slot,path,name,active").order("created_at", { ascending: false });
      if (activeOnly) query = query.eq("active", true);
      const { data, error } = await query;
      if (error) throw new Error(/schema cache|does not exist/i.test(error.message)
        ? "Cần chạy migration 20261219020000_lobby.sql trên Supabase." : error.message);
      return data;
    },
    async upload(slot: Slot, file: File) {
      const path = checkUpload(slot, file);
      const image = await createImageBitmap(file).catch(() => { throw new Error("Không đọc được ảnh."); });
      const { width, height } = image;
      image.close();
      checkDimensions(slot, width, height);
      if (!client || !storage) {
        const form = new FormData();
        form.set("slot", slot);
        form.set("file", file);
        const rows = await local(form);
        return { path: rows[0].path, rows };
      }
      const upload = await storage.upload(path, file);
      if (upload.error) throw new Error(upload.error.message);
      const { error } = await client.from("lobby_assets").insert({ slot, path, name: file.name.slice(0, 100) });
      if (error) {
        await storage.remove([path]);
        if (isArena(slot) && error.message.includes("lobby_assets_slot_check")) {
          throw new Error("Cần chạy migration 20261219030000_battle_art.sql sau migration lobby để lưu nền trận.");
        }
        throw new Error(error.message);
      }
      return { path, rows: await this.list() };
    },
    async change(slot: Slot, path: string | null, action: "activate" | "delete") {
      if (!client || !storage) {
        const form = new FormData();
        form.set("slot", slot);
        form.set("action", action);
        form.set("path", path ?? "");
        return local(form);
      }
      if (action === "activate") {
        const { error } = await client.rpc("admin_activate_lobby_asset", { p_slot: slot, p_path: path });
        if (error) throw new Error(error.message);
      } else if (path) {
        const { error } = await client.from("lobby_assets").delete().eq("slot", slot)
          .eq("path", path).eq("active", false).select("path").single();
        if (error) throw new Error("Không thể xóa. Hãy tải lại và kiểm tra ảnh đang dùng.");
        const removed = await storage.remove([path]);
        if (removed.error) throw new Error("Đã gỡ khỏi thư viện nhưng chưa xóa được tệp trên Storage.");
      }
      return this.list();
    },
  };
}
