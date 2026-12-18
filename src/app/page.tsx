import Link from "next/link";
import { Sprite } from "@/components/sprite";
import { CHARACTER_LIST } from "@/game/data/characters";

export default function Home() {
  return (
    <div className="flex flex-col items-center gap-10 pt-6">
      <div className="text-center space-y-4">
        <h1 className="pixel-title text-3xl md:text-5xl text-ssr">TURNBASE</h1>
        <p className="font-pixel text-[0.6rem] text-muted tracking-widest">SHINOBI GACHA · MVP</p>
      </div>

      <div className="flex items-end justify-center gap-2 md:gap-6">
        {CHARACTER_LIST.map((c, i) => (
          <div key={c.id} className="anim-idle" style={{ animationDelay: `${i * 200}ms` }}>
            <Sprite characterId={c.id} height={i === 1 || i === 2 ? 200 : 170} />
          </div>
        ))}
      </div>

      <div className="flex flex-wrap justify-center gap-6">
        <Link href="/battle" className="pixel-btn crimson">
          ▶ Battle
        </Link>
        <Link href="/gacha" className="pixel-btn gold">
          ✦ Summon
        </Link>
        <Link href="/roster" className="pixel-btn secondary">
          ☰ Roster
        </Link>
      </div>
    </div>
  );
}
