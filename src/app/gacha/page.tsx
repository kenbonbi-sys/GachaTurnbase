import { PlayerGate } from "@/components/loading";
import { GachaScreen } from "./gacha-screen";

export default function GachaPage() {
  return (
    <PlayerGate>
      <GachaScreen />
    </PlayerGate>
  );
}
