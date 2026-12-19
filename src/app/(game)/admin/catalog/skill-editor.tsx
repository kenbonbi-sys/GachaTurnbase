"use client";

// Editor for one skill: text, target, cooldown / energy, the list of effects (built from the
// effects the engine supports), the icon and the impact animation.
import { useState } from "react";
import {
  BONUS_FACTOR,
  DAMAGE_CONDITIONS,
  EFFECT_KINDS,
  EFFECT_SPECS,
  FX_LABELS,
  SKILL_LIMITS,
  TARGETS,
  TEXT_LIMITS,
  defaultEffect,
  describeSkill,
  skillErrors,
  type SkillData,
  type SkillSlotName,
} from "@/game/data/character-schema";
import { SKILL_FX, type SkillEffect, type SkillFx, type TargetType } from "@/game/types";
import { processIcon } from "./process-icon";
import { Field, NumInput, inputClass } from "./ui";

const SLOT_LABEL: Record<SkillSlotName, string> = { basic: "BASIC", skill: "SKILL", ultimate: "ULTIMATE" };

export function SkillEditor({
  slot,
  value,
  onChange,
  disabled,
  iconUrl,
  uploadIcon,
}: {
  slot: SkillSlotName;
  value: SkillData;
  onChange(next: SkillData): void;
  disabled?: boolean;
  iconUrl(path: string): string | null;
  /** null = the character must be saved first. Returns the stored icon path. */
  uploadIcon: ((png: Blob) => Promise<string>) | null;
}) {
  const [iconBusy, setIconBusy] = useState(false);
  const [iconError, setIconError] = useState<string | null>(null);
  const errors = skillErrors(value, slot);
  const set = (patch: Partial<SkillData>) => onChange({ ...value, ...patch });
  const setEffect = (i: number, e: SkillEffect) => set({ effects: value.effects.map((x, j) => (j === i ? e : x)) });
  const move = (i: number, d: -1 | 1) => {
    const list = [...value.effects];
    [list[i], list[i + d]] = [list[i + d], list[i]];
    set({ effects: list });
  };
  const icon = value.icon ? iconUrl(value.icon) : null;
  const side = TARGETS.find((t) => t.value === value.target)?.side;

  return (
    <fieldset className="pixel-panel p-4 space-y-3 min-w-0" disabled={disabled}>
      <legend className="font-pixel text-[0.6rem] text-gem px-1">{SLOT_LABEL[slot]}</legend>
      <div className="grid sm:grid-cols-[1fr_auto] gap-3">
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Tên kỹ năng">
            <input className={inputClass} maxLength={TEXT_LIMITS.skillName} value={value.name} onChange={(e) => set({ name: e.target.value })} />
          </Field>
          <Field label="Mục tiêu">
            <select className={inputClass} value={value.target} onChange={(e) => set({ target: e.target.value as TargetType })}>
              {TARGETS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="flex items-start gap-2">
          <div className="w-16 h-16 bg-ink border-2 border-line flex items-center justify-center shrink-0" title="Icon kỹ năng">
            {icon ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={icon} alt="" className="w-full h-full object-contain pixelated" />
            ) : (
              <span className="text-muted text-sm text-center leading-tight">icon mặc định</span>
            )}
          </div>
          <div className="flex flex-col gap-1">
            <label className={`pixel-btn secondary text-[0.5rem] px-2 py-1 ${!uploadIcon || iconBusy ? "opacity-50 pointer-events-none" : ""}`}>
              {iconBusy ? "..." : "Tải icon"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                disabled={!uploadIcon || iconBusy}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file || !uploadIcon) return;
                  setIconBusy(true);
                  setIconError(null);
                  try {
                    set({ icon: await uploadIcon(await processIcon(file)) });
                  } catch (err) {
                    setIconError(err instanceof Error ? err.message : String(err));
                  } finally {
                    setIconBusy(false);
                  }
                }}
              />
            </label>
            {value.icon && (
              <button type="button" className="text-muted text-sm underline" onClick={() => set({ icon: undefined })}>
                Bỏ icon
              </button>
            )}
          </div>
        </div>
      </div>
      {!uploadIcon && <p className="text-muted text-sm">Lưu nhân vật lần đầu rồi mới tải icon được.</p>}
      {iconError && <p className="text-hp-low text-sm">{iconError}</p>}

      <Field label="Mô tả (hiện trong game)" hint="Bấm “Tự viết” để tạo câu mô tả tiếng Anh từ các hiệu ứng.">
        <div className="flex gap-2">
          <textarea
            className={`${inputClass} min-h-12`}
            maxLength={TEXT_LIMITS.description}
            value={value.description}
            onChange={(e) => set({ description: e.target.value })}
          />
          <button type="button" className="pixel-btn secondary text-[0.5rem] px-2 shrink-0" onClick={() => set({ description: describeSkill(value) })}>
            Tự viết
          </button>
        </div>
      </Field>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Field label="Hồi chiêu (lượt)">
          <NumInput
            value={value.cooldown}
            min={0}
            max={slot === "basic" ? 0 : SKILL_LIMITS.cooldown.max}
            disabled={slot === "basic"}
            onChange={(n) => set({ cooldown: n })}
          />
        </Field>
        <Field label="Năng lượng nhận">
          <NumInput value={value.energyGain} min={0} max={SKILL_LIMITS.energyGain.max} onChange={(n) => set({ energyGain: n })} />
        </Field>
        {slot === "ultimate" && (
          <Field label="Năng lượng cần">
            <NumInput value={value.energyCost ?? NaN} min={1} max={SKILL_LIMITS.energyCost.max} onChange={(n) => set({ energyCost: n })} />
          </Field>
        )}
        <Field label="Hiệu ứng hình ảnh">
          <select className={inputClass} value={value.fx ?? ""} onChange={(e) => set({ fx: (e.target.value || undefined) as SkillFx | undefined })}>
            <option value="">Mặc định của màn trận</option>
            {SKILL_FX.map((fx) => (
              <option key={fx} value={fx}>
                {FX_LABELS[fx]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="space-y-2">
        <p className="text-muted text-base leading-none">
          Hiệu ứng ({value.effects.length}/{SKILL_LIMITS.effects.max}) — áp dụng lần lượt lên mọi mục tiêu
        </p>
        {value.effects.map((e, i) => (
          <EffectRow
            key={i}
            effect={e}
            wrongSide={!!side && EFFECT_SPECS[e.kind].side !== side}
            onChange={(next) => setEffect(i, next)}
            onRemove={value.effects.length > 1 ? () => set({ effects: value.effects.filter((_, j) => j !== i) }) : undefined}
            onUp={i > 0 ? () => move(i, -1) : undefined}
            onDown={i < value.effects.length - 1 ? () => move(i, 1) : undefined}
          />
        ))}
        {value.effects.length < SKILL_LIMITS.effects.max && (
          <button
            type="button"
            className="pixel-btn secondary text-[0.55rem]"
            onClick={() => set({ effects: [...value.effects, defaultEffect(side === "ally" ? "heal" : "damage")] })}
          >
            + Thêm hiệu ứng
          </button>
        )}
      </div>

      {errors.length > 0 && (
        <ul className="text-hp-low text-sm leading-tight list-disc pl-5">
          {errors.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}

function EffectRow({
  effect,
  wrongSide,
  onChange,
  onRemove,
  onUp,
  onDown,
}: {
  effect: SkillEffect;
  wrongSide: boolean;
  onChange(e: SkillEffect): void;
  onRemove?: () => void;
  onUp?: () => void;
  onDown?: () => void;
}) {
  const spec = EFFECT_SPECS[effect.kind];
  const raw = effect as unknown as Record<string, unknown>;
  const setParam = (key: string, n: number) => onChange({ ...raw, [key]: n } as unknown as SkillEffect);
  const bonus = effect.kind === "damage" ? effect.bonus : undefined;
  return (
    <div className={`bg-ink/60 border-2 ${wrongSide ? "border-crimson" : "border-line"} p-2 space-y-2`}>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Loại">
          <select className={inputClass} value={effect.kind} onChange={(e) => onChange(defaultEffect(e.target.value as SkillEffect["kind"]))}>
            {EFFECT_KINDS.map((k) => (
              <option key={k} value={k}>
                {EFFECT_SPECS[k].label} ({EFFECT_SPECS[k].side === "enemy" ? "địch" : "mình"})
              </option>
            ))}
          </select>
        </Field>
        {spec.params.map((p) => (
          <div key={p.key} className="w-40">
            <Field label={p.label} error={inRange(raw[p.key], p.min, p.max, p.integer) ? null : `${p.min}–${p.max}`}>
              <NumInput value={raw[p.key] as number} min={p.min} max={p.max} step={p.step} onChange={(n) => setParam(p.key, n)} />
            </Field>
          </div>
        ))}
        <div className="ml-auto flex gap-1">
          <IconBtn label="Lên" onClick={onUp}>↑</IconBtn>
          <IconBtn label="Xuống" onClick={onDown}>↓</IconBtn>
          <IconBtn label="Xoá hiệu ứng" onClick={onRemove}>✕</IconBtn>
        </div>
      </div>
      {effect.kind === "damage" && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex items-center gap-2 text-base">
            <input
              type="checkbox"
              checked={!!bonus}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? { ...effect, bonus: { when: "target_stunned", factor: BONUS_FACTOR.default } }
                    : { kind: "damage", multiplier: effect.multiplier },
                )
              }
            />
            Sát thương thưởng khi
          </label>
          {bonus && (
            <>
              <select
                className={`${inputClass} w-auto`}
                value={bonus.when}
                onChange={(e) => onChange({ ...effect, bonus: { ...bonus, when: e.target.value as typeof bonus.when } })}
              >
                {DAMAGE_CONDITIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <div className="w-40">
                <Field label="Nhân thêm (1.5 = +50%)">
                  <NumInput
                    value={bonus.factor}
                    min={BONUS_FACTOR.min}
                    max={BONUS_FACTOR.max}
                    step={BONUS_FACTOR.step}
                    onChange={(n) => onChange({ ...effect, bonus: { ...bonus, factor: n } })}
                  />
                </Field>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const inRange = (v: unknown, min: number, max: number, integer?: boolean) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max && (!integer || Number.isInteger(v));

function IconBtn({ label, onClick, children }: { label: string; onClick?: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={!onClick}
      onClick={onClick}
      className="w-8 h-8 bg-panel-light border-2 border-ink font-pixel text-[0.6rem] disabled:opacity-30"
    >
      {children}
    </button>
  );
}
