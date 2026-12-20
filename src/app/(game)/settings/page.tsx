import { PlayerGate } from "@/components/loading";
import { SettingsScreen } from "./settings-screen";

export default function SettingsPage() {
  return (
    <PlayerGate>
      <SettingsScreen />
    </PlayerGate>
  );
}
