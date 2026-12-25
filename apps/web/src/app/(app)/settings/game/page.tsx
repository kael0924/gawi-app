import type { Metadata } from "next";
import { GameView } from "@/features/settings/game";

export const metadata: Metadata = { title: "Game & celebrations" };

export default function Page() {
  return <GameView />;
}
