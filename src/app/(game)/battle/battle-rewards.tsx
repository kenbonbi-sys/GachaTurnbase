"use client";

// What a win gives you: the 3 stars (and what each asks for), gems and XP per fighter.
// Shown on both the phone/tablet battle screen and the desktop arena.
import { GemIcon } from "@/components/gem-count";
import { getCharacter } from "@/game/data/characters";
import { MAX_LEVEL, type StarCheck, xpToNext } from "@/game/progression";
import type { BattleReward } from "@/lib/api/types";

function StarIcon({ on, size = 28 }: { on: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden>
      <path d="M3 0h2v2h1v1h2v2H7v1h1v2H6V7H5V6H3v1H2v1H0V6h1V5H0V3h2V2h1z" fill="#0b0a14" />
      <path d="M3 1h2v2h2v1H6v1h1v2H6V6H5V5H3v1H2v1H1V5h1V4H1V3h2z" fill={on ? "#ffc94d" : "#3a3366"} />
      {on && <path d="M3 1h1v2H2v1H1V3h2z" fill="#fff2c4" />}
    </svg>
  );
}

/** The three stars with what each one asks for. */
export function StarRow({ check, limit }: { check: StarCheck; limit: number }) {
  const rules = [
    { on: check.won, text: "Win" },
    { on: check.noKo, text: "No one on your team defeated" },
    { on: check.fast, text: `Win within ${limit} enemy turns` },
  ];
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex gap-2" role="img" aria-label={`${check.stars} of 3 stars`}>
        {rules.map((r, i) => (
          <span key={i} className={r.on ? "anim-reveal" : ""} style={{ animationDelay: `${i * 180}ms` }}>
            <StarIcon on={r.on} />
          </span>
        ))}
      </div>
      <ul className="text-base leading-tight text-center">
        {rules.map((r) => (
          <li key={r.text} className={r.on ? "text-text" : "text-muted line-through"}>
            {r.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Gems and XP from the server's answer (never recomputed here). */
export function RewardList({ reward }: { reward: BattleReward }) {
  return (
    <div className="flex flex-col items-center gap-2 text-base">
      {reward.gems > 0 ? (
        <p className="flex items-center gap-2 text-gem">
          <GemIcon /> +{reward.gems.toLocaleString("en-US")}
          <span className="sr-only"> gems</span>
        </p>
      ) : (
        <p className="text-muted">No new star rewards this time.</p>
      )}
      <ul className="flex flex-wrap justify-center gap-3">
        {reward.characters.map((c) => {
          const max = c.level >= MAX_LEVEL;
          return (
            <li key={c.id} className="bg-ink/70 px-2 py-1 min-w-28 shadow-[0_0_0_2px_#0b0a14] text-left">
              <p className="flex justify-between gap-2">
                <span>{getCharacter(c.id).name}</span>
                <span className="text-muted">Lv.{c.level}</span>
              </p>
              <div className="h-2 bg-ink">
                <div className="h-full bg-gem" style={{ width: max ? "100%" : `${(c.xp / xpToNext(c.level)) * 100}%` }} />
              </div>
              <p className={c.levelUps > 0 ? "text-ssr font-pixel text-[0.6875rem] anim-blink" : "text-muted"}>
                {c.levelUps > 0
                  ? `LEVEL UP! ${c.level - c.levelUps} → ${c.level}`
                  : max
                    ? "MAX"
                    : `+${c.gained} XP${c.reserve ? " (reserve)" : ""}`}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Everything under "VICTORY": stars, then the saved reward (or saving / retry). */
export function WonPanel({
  check,
  limit,
  reward,
  error,
  onRetryClaim,
}: {
  check: StarCheck;
  limit: number;
  reward: BattleReward | null;
  error: string | null;
  onRetryClaim(): void;
}) {
  return (
    <div className="flex flex-col items-center gap-3" aria-live="polite">
      <StarRow check={check} limit={limit} />
      {error ? (
        <>
          <p className="text-hp-low text-center max-w-xs">{error}</p>
          <button type="button" className="pixel-btn secondary" onClick={onRetryClaim}>
            Retry saving
          </button>
        </>
      ) : reward === null ? (
        <p className="text-gem">Saving your win...</p>
      ) : (
        <RewardList reward={reward} />
      )}
    </div>
  );
}
