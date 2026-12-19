import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { activeTheme, builtInAsset, checkDimensions, checkUpload, slotKeys, validPath } from "../../../../lib/lobby-assets";

vi.mock("@/lib/lobby-assets", () => import("../../../../lib/lobby-assets"));

describe("lobby artwork", () => {
  it("has a built-in asset for every slot", async () => {
    for (const slot of slotKeys) {
      expect((await readFile(join("public", builtInAsset(slot)))).length).toBeGreaterThan(0);
    }
  });
  it("rejects invalid paths, formats and oversized files", () => {
    expect(validPath("gem", "../icon.png")).toBe(false);
    expect(validPath("team", "gem/" + crypto.randomUUID() + ".png")).toBe(false);
    expect(() => checkUpload("gem", new File(["hello"], "test.svg", { type: "image/svg+xml" }))).toThrow();
    expect(() => checkUpload("gem", new File([new Uint8Array(5242881)], "test.png", { type: "image/png" }))).toThrow();
    expect(() => checkDimensions("gem", 520, 256)).toThrow();
    expect(() => checkDimensions("background", 4096, 2000)).not.toThrow();
  });
});

describe("local lobby API", () => {
  let root: string;
  let route: typeof import("./route");
  let png: File;
  const origin = "http://localhost:3000";
  const submit = (values: Record<string, File | string>, source = origin) => {
    const body = new FormData();
    for (const [key, value] of Object.entries(values)) body.set(key, value);
    return route.POST(new Request(origin + "/api/admin/lobby", {
      method: "POST", headers: { host: "localhost:3000", origin: source }, body,
    }));
  };

  beforeAll(async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    root = await mkdtemp(join(tmpdir(), "turnbase-art-"));
    png = new File([new Uint8Array(await readFile("public/sprites/sasuke.png"))], "hero.png", { type: "image/png" });
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(root);
    try {
      route = await import("./route");
    } finally {
      cwd.mockRestore();
    }
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    if (root) await rm(root, { recursive: true, force: true });
  });

  it("checks origin, slot and real image contents", async () => {
    expect((await submit({ slot: "team", file: png }, "https://example.invalid")).status).toBe(403);
    expect((await submit({ slot: "../sprites", file: png })).status).toBe(400);
    const file = new File(["broken"], "x.png", { type: "image/png" });
    expect((await submit({ slot: "team", file })).status).toBe(400);
  });

  it("keeps uploads separate from activation and protects the active image", async () => {
    for (const slot of ["background", "team", "palace"]) {
      const response = await submit({ slot, file: png });
      expect(response.status).toBe(200);
      const { assets } = await response.json();
      const { path } = assets[0];
      expect(assets[0].active).toBe(false);
      expect((await submit({ slot, action: "activate", path })).status).toBe(200);
      const loaded = await (await route.GET()).json();
      expect(activeTheme(loaded.assets, key => key)).toEqual({ [slot]: path });
      expect((await submit({ slot, action: "delete", path })).status).toBe(409);
      expect((await submit({ slot, action: "activate", path: "" })).status).toBe(200);
      expect((await submit({ slot, action: "delete", path })).status).toBe(200);
      await expect(readFile(join(root, "public", "lobby", "uploads", path))).rejects.toThrow();
    }
    expect(await (await route.GET()).json()).toEqual({ assets: [] });
  });
});
