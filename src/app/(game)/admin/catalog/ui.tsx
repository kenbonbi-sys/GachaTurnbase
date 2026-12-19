"use client";

// Small form pieces shared by the character and banner admin pages (pixel style).
import { useState } from "react";

export const inputClass = "bg-ink border-2 border-line px-2 py-1 w-full disabled:opacity-50";

export function Field({ label, error, hint, children }: { label: string; error?: string | null; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 min-w-0">
      <span className="text-muted text-base leading-none">{label}</span>
      {children}
      {hint && !error && <span className="text-muted text-sm leading-tight">{hint}</span>}
      {error && <span className="text-hp-low text-sm leading-tight">{error}</span>}
    </label>
  );
}

/**
 * Number input that lets the admin type freely ("0." or an empty box) and reports NaN
 * while the text is not a number. It follows `value` when the parent changes it.
 */
export function NumInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  disabled,
  ariaLabel,
  onCommit,
}: {
  value: number;
  onChange(n: number): void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  ariaLabel?: string;
  /** Called on blur / Enter with the current number (for save-as-you-go inputs). */
  onCommit?(n: number): void;
}) {
  const [text, setText] = useState(Number.isNaN(value) ? "" : String(value));
  const [seen, setSeen] = useState(value);
  // Derived state: the parent changed the value (reset, other control) → show it.
  if (!Object.is(value, seen)) {
    setSeen(value);
    setText(Number.isNaN(value) ? "" : String(value));
  }
  const parse = (t: string) => (t.trim() === "" ? NaN : Number(t));
  return (
    <input
      type="number"
      inputMode="decimal"
      aria-label={ariaLabel}
      className={inputClass}
      value={text}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      onChange={(e) => {
        const n = parse(e.target.value);
        setText(e.target.value);
        setSeen(n);
        onChange(n);
      }}
      onBlur={() => onCommit?.(parse(text))}
      onKeyDown={(e) => {
        if (e.key === "Enter" && onCommit) {
          e.preventDefault();
          onCommit(parse(text));
        }
      }}
    />
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "error" | "ok"; children: React.ReactNode }) {
  const color = { info: "border-line text-muted", warn: "border-energy text-energy", error: "border-crimson text-hp-low", ok: "border-hp text-hp" }[tone];
  return <div className={`border-2 ${color} bg-ink/60 px-3 py-2 text-base leading-snug`}>{children}</div>;
}

export function RarityBadge({ rarity }: { rarity: string }) {
  return <span className={`font-pixel text-[0.55rem] rarity-${rarity}`}>{rarity}</span>;
}

export type Flash = { kind: "ok" | "error"; text: string } | null;

export function FlashLine({ flash }: { flash: Flash }) {
  if (!flash) return null;
  return <p className={`text-base ${flash.kind === "ok" ? "text-hp" : "text-hp-low"}`}>{flash.text}</p>;
}
