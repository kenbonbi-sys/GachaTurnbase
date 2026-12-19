import { PlayerGate } from "@/components/loading";
import { BattleHub } from "./battle-hub";

export default function BattlePage() {
  return (
    <PlayerGate>
      <BattleHub />
    </PlayerGate>
  );
}
