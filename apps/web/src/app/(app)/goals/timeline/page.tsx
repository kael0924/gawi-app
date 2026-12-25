import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { GoalTimelineView } from "@/features/goals/timeline-view";

export const metadata: Metadata = { title: "Goals timeline" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[60svh] w-full max-w-5xl rounded-xl" />}>
      <GoalTimelineView />
    </Suspense>
  );
}
