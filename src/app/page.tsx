import Link from "next/link";

export default function Home() {
  return (
    <div className="flex min-h-[calc(100vh-10rem)] flex-col items-center justify-center gap-10">
      <div className="text-center space-y-4">
        <h1 className="pixel-title text-3xl md:text-5xl text-ssr">ANIME BATTLE</h1>
        <p className="font-pixel text-[0.6rem] text-muted tracking-widest">SHINOBI GACHA · MVP</p>
      </div>

      <div className="flex flex-wrap justify-center gap-6">
        <Link href="/battle" className="pixel-btn blue">
          ▶ Battle
        </Link>
        <Link href="/gacha" className="pixel-btn gold">
          ✦ Summon
        </Link>
        <Link href="/roster" className="pixel-btn secondary">
          ☰ Collection
        </Link>
      </div>
    </div>
  );
}
