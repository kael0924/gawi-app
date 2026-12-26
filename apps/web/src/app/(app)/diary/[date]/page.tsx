import type { Metadata } from "next";
import { Suspense } from "react";
import { DiarySkeleton } from "@/components/common/skeletons";
import { DiaryRoute } from "@/features/diary/diary-route";

export const metadata: Metadata = { title: "Diary" };

export default function DiaryDatePage() {
  return (
    <Suspense fallback={<DiarySkeleton />}>
      <DiaryRoute />
    </Suspense>
  );
}
