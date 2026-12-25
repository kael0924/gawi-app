import type { Metadata } from "next";
import { DiaryView } from "@/features/diary/diary-view";

export const metadata: Metadata = { title: "Diary" };

export default function DiaryPage() {
  return <DiaryView />;
}
