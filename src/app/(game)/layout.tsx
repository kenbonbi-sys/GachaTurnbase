import { TopBar } from "@/components/top-bar";

// Every screen except the home lobby: top navigation bar + centered content.
export default function GameLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <TopBar />
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-6">{children}</main>
    </>
  );
}
