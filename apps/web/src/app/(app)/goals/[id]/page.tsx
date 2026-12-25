import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { GoalDetailView } from "@/features/goals/goal-detail";

export const metadata: Metadata = { title: "Goal" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[60svh] w-full max-w-5xl rounded-xl" />}>
      <GoalDetailView />
    </Suspense>
  );
}
