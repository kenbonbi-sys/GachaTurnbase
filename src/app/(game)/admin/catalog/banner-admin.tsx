"use client";

// Admin page "Banner": price, pity, odds of the 4 tiers and which characters are in the
// pool (weight, featured), with a preview of the real odds of each character.
import { useState } from "react";
import { parseRates } from "@/game/data/banners";
import { tierOdds, type PoolEntry } from "@/game/gacha";
import { RARITIES, type BannerDef, type Rarity } from "@/game/types";
import { AdminGate, type CatalogData } from "./admin-gate";
import type { AdminBanner, CatalogBackend } from "./catalog-backend";
import { Field, FlashLine, NumInput, Notice, RarityBadge, inputClass, type Flash } from "./ui";

export function BannerAdmin() {
  return <AdminGate>{(ctx) => <BannerAdminReady {...ctx} />}</AdminGate>;
}

function BannerAdminReady({ backend, data, reload }: { backend: CatalogBackend; data: CatalogData; reload(): Promise<void> }) {
  const [bannerId, setBannerId] = useState(data.banners[0]?.id ?? "");
  const banner = data.banners.find((b) => b.id === bannerId);
  if (!banner) return <Notice tone="error">Chưa có banner nào trong database (chạy seed.sql / setup_all.sql).</Notice>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-pixel text-xs text-ssr">BANNER</h1>
        {data.banners.length > 1 && (
          <select className={`${inputClass} w-auto`} value={bannerId} onChange={(e) => setBannerId(e.target.value)} aria-label="Chọn banner">
            {data.banners.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <BannerEditor key={banner.id} banner={banner} data={data} backend={backend} reload={reload} />
    </div>
  );
}

const pct = (n: number) => `${(n * 100).toFixed(2).replace(/\.?0+$/, "")}%`;

/** Weight box saved on blur / Enter when it holds a new valid value. */
function WeightCell({ label, initial, onCommit }: { label: string; initial: number; onCommit(n: number): void }) {
  const [value, setValue] = useState(initial);
  return (
    <NumInput
      value={value}
      min={1}
      max={1000}
      ariaLabel={label}
      onChange={setValue}
      onCommit={(n) => Number.isInteger(n) && n >= 1 && n <= 1000 && n !== initial && onCommit(n)}
    />
  );
}

function BannerEditor({ banner, data, backend, reload }: { banner: AdminBanner; data: CatalogData; backend: CatalogBackend; reload(): Promise<void> }) {
  const [name, setName] = useState(banner.name);
  const [cost, setCost] = useState(banner.costPerPull);
  const [pity, setPity] = useState(banner.hardPity);
  // Percent in the form, fraction in the database.
  const [rates, setRates] = useState<Record<Rarity, number>>(() =>
    Object.fromEntries(RARITIES.map((r) => [r, Math.round(banner.rates[r] * 10000) / 100])) as Record<Rarity, number>,
  );
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<Flash>(null);

  const fractions = Object.fromEntries(RARITIES.map((r) => [r, rates[r] / 100])) as Record<Rarity, number>;
  const sum = RARITIES.reduce((s, r) => s + (Number.isFinite(rates[r]) ? rates[r] : 0), 0);
  const ratesOk = parseRates(fractions) !== null;
  const costOk = Number.isInteger(cost) && cost >= 1 && cost <= 100000;
  const pityOk = Number.isInteger(pity) && pity >= 1 && pity <= 1000;
  const nameOk = name.trim().length >= 1 && name.trim().length <= 60;

  const byId = new Map(data.characters.map((c) => [c.id, c]));
  // Only shown characters can be drawn (same rule as the server).
  const pool: PoolEntry[] = banner.pool.flatMap((p) => {
    const c = byId.get(p.characterId);
    return c && c.enabled && p.weight > 0 ? [{ characterId: c.id, rarity: c.rarity, weight: p.weight }] : [];
  });
  const preview: BannerDef = { id: banner.id, name, costPerPull: cost, rates: ratesOk ? fractions : banner.rates, ssrRate: 0, hardPity: pityOk ? pity : banner.hardPity, featured: [], pool: banner.pool };
  const odds = pool.length > 0 ? tierOdds(preview, pool, 0) : {};
  const pityOdds = pool.length > 0 ? tierOdds(preview, pool, preview.hardPity - 1) : {};
  const tierWeight = (r: Rarity) => pool.filter((p) => p.rarity === r).reduce((s, p) => s + p.weight, 0);

  const warnings: string[] = [];
  for (const r of RARITIES) {
    const has = pool.some((p) => p.rarity === r);
    if (has && fractions[r] === 0) warnings.push(`Bậc ${r} có nhân vật trong banner nhưng tỉ lệ 0%: họ sẽ không bao giờ ra.`);
    if (!has && fractions[r] > 0) warnings.push(`Bậc ${r} có tỉ lệ ${rates[r]}% nhưng chưa có nhân vật đang hiện: phần này được chia lại cho các bậc khác.`);
  }
  if (pool.length === 0) warnings.push("Banner chưa có nhân vật nào đang hiện: người chơi không quay được.");

  async function run(action: () => Promise<void>, ok: string) {
    setBusy(true);
    setFlash(null);
    try {
      await action();
      await reload();
      setFlash({ kind: "ok", text: ok });
    } catch (e) {
      setFlash({ kind: "error", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  const characters = [...data.characters].sort((a, b) => RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity) || a.name.localeCompare(b.name));

  return (
    <div className="space-y-6">
      <section className="grid lg:grid-cols-2 gap-6">
        <div className="pixel-panel p-4 space-y-3">
          <Field label="Tên banner" error={nameOk ? null : "1–60 ký tự"}>
            <input className={inputClass} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Giá mỗi lượt (gem)" error={costOk ? null : "1–100000"}>
              <NumInput value={cost} min={1} max={100000} onChange={setCost} />
            </Field>
            <Field label="Bảo đảm SSR+ sau (lượt)" error={pityOk ? null : "1–1000"}>
              <NumInput value={pity} min={1} max={1000} onChange={setPity} />
            </Field>
          </div>
          <div>
            <p className="text-muted text-base mb-1">Tỉ lệ mỗi bậc (%) — tổng phải đúng 100%</p>
            <div className="grid grid-cols-4 gap-3">
              {RARITIES.map((r) => (
                <Field key={r} label={r}>
                  <NumInput
                    value={rates[r]}
                    min={0}
                    max={100}
                    step={0.01}
                    ariaLabel={`Tỉ lệ ${r}`}
                    onChange={(n) => setRates({ ...rates, [r]: n })}
                  />
                </Field>
              ))}
            </div>
            <p className={`text-base mt-1 ${ratesOk ? "text-hp" : "text-hp-low"}`}>Tổng: {Math.round(sum * 100) / 100}%</p>
          </div>
          <button
            type="button"
            className="pixel-btn gold"
            disabled={busy || !ratesOk || !costOk || !pityOk || !nameOk}
            onClick={() =>
              run(
                () => backend.saveBanner({ id: banner.id, name: name.trim(), costPerPull: cost, hardPity: pity, rates: fractions }),
                "Đã lưu banner. Người chơi thấy khi tải lại game.",
              )
            }
          >
            {busy ? "..." : "Lưu banner"}
          </button>
          <FlashLine flash={flash} />
        </div>

        <div className="pixel-panel p-4 space-y-3">
          <p className="font-pixel text-[0.6rem] text-gem">REAL ODDS</p>
          <p className="text-muted text-sm leading-tight">
            Chỉ tính nhân vật đang hiện và có trong banner. Bậc chưa có ai thì phần tỉ lệ được chia lại. Theo tỉ lệ đang nhập (chưa lưu).
          </p>
          <table className="w-full text-base">
            <thead className="text-muted">
              <tr>
                <th className="text-left font-normal">Bậc</th>
                <th className="text-right font-normal">Mỗi lượt</th>
                <th className="text-right font-normal">Lượt bảo đảm</th>
                <th className="text-right font-normal">Số NV</th>
              </tr>
            </thead>
            <tbody>
              {RARITIES.slice()
                .reverse()
                .map((r) => (
                  <tr key={r}>
                    <td>
                      <RarityBadge rarity={r} />
                    </td>
                    <td className="text-right">{pct(odds[r] ?? 0)}</td>
                    <td className="text-right">{pct(pityOdds[r] ?? 0)}</td>
                    <td className="text-right">{pool.filter((p) => p.rarity === r).length}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          {warnings.map((w) => (
            <Notice key={w} tone="warn">
              {w}
            </Notice>
          ))}
        </div>
      </section>

      <section className="pixel-panel p-4 space-y-3">
        <p className="font-pixel text-[0.6rem] text-gem">BANNER POOL</p>
        <div className="overflow-x-auto">
          <table className="w-full text-base min-w-[640px]" data-testid="pool-table">
            <thead className="text-muted">
              <tr>
                <th className="text-left font-normal">Nhân vật</th>
                <th className="text-left font-normal">Bậc</th>
                <th className="text-left font-normal">Trong banner</th>
                <th className="text-left font-normal">Trọng số</th>
                <th className="text-left font-normal">Nổi bật</th>
                <th className="text-right font-normal">Tỉ lệ mỗi lượt</th>
              </tr>
            </thead>
            <tbody>
              {characters.map((c) => {
                const entry = banner.pool.find((p) => p.characterId === c.id);
                const drawable = c.enabled && !!entry;
                const chance = drawable ? (odds[c.rarity] ?? 0) * (entry!.weight / (tierWeight(c.rarity) || 1)) : 0;
                return (
                  <tr key={c.id} className={c.enabled ? "" : "opacity-60"}>
                    <td className="py-1">
                      <span className="flex items-center gap-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={c.sprite} alt="" className="h-8 pixelated" />
                        {c.name}
                        {!c.enabled && <span className="text-muted text-sm">(ẩn)</span>}
                      </span>
                    </td>
                    <td>
                      <RarityBadge rarity={c.rarity} />
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`${c.name} trong banner`}
                        disabled={busy}
                        checked={!!entry}
                        onChange={(e) =>
                          run(() => backend.setPoolEntry(banner.id, c.id, e.target.checked ? 1 : 0, false), e.target.checked ? `Đã thêm ${c.name}.` : `Đã bỏ ${c.name}.`)
                        }
                      />
                    </td>
                    <td className="w-28">
                      {entry && (
                        <WeightCell
                          key={entry.weight}
                          label={`Trọng số ${c.name}`}
                          initial={entry.weight}
                          onCommit={(n) => run(() => backend.setPoolEntry(banner.id, c.id, n, entry.featured), "Đã lưu trọng số.")}
                        />
                      )}
                    </td>
                    <td>
                      {entry && (
                        <input
                          type="checkbox"
                          aria-label={`${c.name} nổi bật`}
                          disabled={busy}
                          checked={entry.featured}
                          onChange={(e) => run(() => backend.setPoolEntry(banner.id, c.id, entry.weight, e.target.checked), "Đã lưu.")}
                        />
                      )}
                    </td>
                    <td className="text-right">{drawable ? pct(chance) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <FlashLine flash={flash} />
      </section>
    </div>
  );
}
