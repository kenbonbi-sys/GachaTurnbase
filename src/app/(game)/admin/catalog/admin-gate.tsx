"use client";

// Checks access before showing a catalog admin page. Online it reuses the admin session
// from the /admin page (same client and storage key), so there is one login for everything.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getCatalogBackend, type AdminBanner, type AdminCharacter, type CatalogBackend } from "./catalog-backend";
import { Notice } from "./ui";

export interface CatalogData {
  characters: AdminCharacter[];
  banners: AdminBanner[];
}

type Phase =
  | { kind: "checking" }
  | { kind: "blocked"; text: React.ReactNode }
  | { kind: "ready"; data: CatalogData }
  | { kind: "error"; text: string };

export function AdminGate({ children }: { children(ctx: { backend: CatalogBackend; data: CatalogData; reload(): Promise<void> }): React.ReactNode }) {
  const backend = useMemo(() => getCatalogBackend(), []);
  const [phase, setPhase] = useState<Phase>({ kind: "checking" });

  const reload = useCallback(async () => {
    const data = await backend.load();
    setPhase({ kind: "ready", data });
  }, [backend]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const access = await backend.check();
      if (cancelled) return;
      if (!access.ok) {
        setPhase({
          kind: "blocked",
          text:
            access.reason === "login" ? (
              <>
                Chưa đăng nhập admin. Vào tab{" "}
                <Link href="/admin" className="underline text-gem">
                  Lobby & Stats
                </Link>{" "}
                để đăng nhập, rồi quay lại.
              </>
            ) : access.reason === "not_admin" ? (
              "Tài khoản đang đăng nhập không phải admin."
            ) : (
              access.message ?? "Không kiểm tra được quyền admin."
            ),
        });
        return;
      }
      await reload();
    })().catch((e: Error) => !cancelled && setPhase({ kind: "error", text: e.message }));
    return () => {
      cancelled = true;
    };
  }, [backend, reload]);

  return (
    <div className="space-y-4">
      {backend.kind === "sandbox" && (
        <Notice tone="warn">
          CHẾ ĐỘ THỬ: game đang chạy không có Supabase nên thay đổi chỉ nằm trong tab này (game offline trong tab vẫn thấy) và mất khi tải lại
          trang. Trên bản online, mọi thay đổi được lưu vào database.
        </Notice>
      )}
      {phase.kind === "checking" && <p className="font-pixel text-xs text-muted text-center mt-12 anim-blink">LOADING...</p>}
      {phase.kind === "blocked" && <Notice>{phase.text}</Notice>}
      {phase.kind === "error" && <Notice tone="error">{phase.text}</Notice>}
      {phase.kind === "ready" && children({ backend, data: phase.data, reload })}
    </div>
  );
}
