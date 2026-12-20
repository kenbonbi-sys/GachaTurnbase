import type { Metadata } from "next";
import { Press_Start_2P, VT323 } from "next/font/google";
import { AppGate } from "@/components/app-gate";
import { GameProvider } from "@/lib/game-context";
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
    <html lang="en" className={`${pressStart.variable} ${vt323.variable} h-full`}>
      <body className="min-h-full flex flex-col text-xl">
        <GameProvider>
          <AppGate>{children}</AppGate>
        </GameProvider>
      </body>
    </html>
  );
}
