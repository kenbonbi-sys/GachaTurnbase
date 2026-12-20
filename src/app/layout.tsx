import type { Metadata } from "next";
import { Press_Start_2P, VT323 } from "next/font/google";
import { AppGate } from "@/components/app-gate";
import { GameProvider } from "@/lib/game-context";
import { SettingsProvider } from "@/lib/settings";
import { SETTINGS_BOOT_SCRIPT } from "@/lib/settings-boot";
import "./globals.css";

const pressStart = Press_Start_2P({
  variable: "--font-press-start",
  weight: "400",
  subsets: ["latin"],
});

const vt323 = VT323({
  variable: "--font-pixel-body",
  weight: "400",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Anime Battle — Shinobi Gacha",
  description: "Turn-based pixel gacha RPG (MVP)",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the boot script below may add setting classes to <html> first.
    <html lang="en" className={`${pressStart.variable} ${vt323.variable} h-full`} suppressHydrationWarning>
      <head>
        {/* Runs as soon as the browser reads it (before the first paint), so "Large text" and
            "Reduce motion" do not flicker on reload. next/script would only queue it until the JS loads. */}
        <script dangerouslySetInnerHTML={{ __html: SETTINGS_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col text-xl">
        <SettingsProvider>
          <GameProvider>
            <AppGate>{children}</AppGate>
          </GameProvider>
        </SettingsProvider>
      </body>
    </html>
  );
}
