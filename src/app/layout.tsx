import type { Metadata } from "next";
import { Press_Start_2P, VT323 } from "next/font/google";
import { TopBar } from "@/components/top-bar";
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
          <TopBar />
          <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-6">{children}</main>
        </GameProvider>
      </body>
    </html>
  );
}
