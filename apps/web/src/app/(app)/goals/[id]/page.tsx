import type { Metadata } from "next";
import { Suspense } from "react";
import { DetailSkeleton } from "@/components/common/skeletons";
import { GoalDetailView } from "@/features/goals/goal-detail";

export const metadata: Metadata = { title: "Goal" };

export default function Page() {
  return (
    <Suspense fallback={<DetailSkeleton tiles={0} />}>
      <GoalDetailView />
    </Suspense>
  );
}
