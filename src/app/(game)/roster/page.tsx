import { PlayerGate } from "@/components/loading";
import { RosterScreen } from "./roster-screen";

export default function RosterPage() {
  return (
    <PlayerGate>
      <RosterScreen />
    </PlayerGate>
  );
}
