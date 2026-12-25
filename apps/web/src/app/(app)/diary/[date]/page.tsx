import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { DiaryRoute } from "@/features/diary/diary-route";

export const metadata: Metadata = { title: "Diary" };

export default function DiaryDatePage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[60svh] w-full max-w-5xl rounded-xl" />}>
      <DiaryRoute />
    </Suspense>
  );
}
