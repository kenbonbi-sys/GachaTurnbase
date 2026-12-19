import { getCharacter } from "@/game/data/characters";

interface SpriteProps {
  characterId: string;
  /** Rendered height: px, or any CSS length such as "clamp(200px, 50vh, 460px)". */
  height: number | string;
  flip?: boolean;
  /** Black silhouette (locked / not owned). */
  silhouette?: boolean;
  className?: string;
}

export function Sprite({ characterId, height, flip, silhouette, className = "" }: SpriteProps) {
  const c = getCharacter(characterId);
  return (
    // Plain <img>: sprites are tiny local PNGs and must not be smoothed by an optimizer.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={c.sprite}
      alt={c.name}
      draggable={false}
      style={{
        height,
        width: "auto",
        transform: flip ? "scaleX(-1)" : undefined,
        filter: silhouette ? "brightness(0) opacity(0.55)" : "drop-shadow(0 4px 0 #0b0a1488)",
      }}
      className={`pixelated select-none ${className}`}
    />
  );
}
