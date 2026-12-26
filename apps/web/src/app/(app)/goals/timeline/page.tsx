import type { Metadata } from "next";
import { Suspense } from "react";
import { TimelineSkeleton } from "@/components/common/skeletons";
import { GoalTimelineView } from "@/features/goals/timeline-view";

export const metadata: Metadata = { title: "Goals timeline" };

export default function Page() {
  return (
    <Suspense fallback={<TimelineSkeleton />}>
      <GoalTimelineView />
    </Suspense>
  );
}
