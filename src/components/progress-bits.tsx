import { MAX_LEVEL, xpToNext } from "@/game/progression";

export function MiniStar({ on }: { on: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden>
      <path d="M3 0h2v2h1v1h2v2H7v1h1v2H6V7H5V6H3v1H2v1H0V6h1V5H0V3h2V2h1z" fill="#0b0a14" />
      <path d="M3 1h2v2h2v1H6v1h1v2H6V6H5V5H3v1H2v1H1V5h1V4H1V3h2z" fill={on ? "#ffc94d" : "#3a3366"} />
    </svg>
  );
}

/** XP progress inside the current level; "MAX" at the level cap. */
export function XpBar({ level, xp, wide }: { level: number; xp: number; wide?: boolean }) {
  const max = level >= MAX_LEVEL;
  const need = xpToNext(level);
  return (
    <span className={`flex flex-col gap-0.5 ${wide ? "w-full" : "w-full max-w-20"}`} title={max ? "Max level" : `${xp} / ${need} XP`}>
      <span className="block h-1.5 bg-ink">
        <span className="block h-full bg-gem" style={{ width: max ? "100%" : `${(xp / need) * 100}%` }} />
      </span>
      {wide && (
        <span className="text-muted text-base leading-none">{max ? "MAX LEVEL" : `${xp} / ${need} XP to Lv.${level + 1}`}</span>
      )}
    </span>
  );
}
