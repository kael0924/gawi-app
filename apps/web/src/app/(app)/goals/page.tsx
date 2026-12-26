import type { Metadata } from "next";
import { Suspense } from "react";
import { GoalsSkeleton } from "@/components/common/skeletons";
import { GoalsView } from "@/features/goals/goals-view";

export const metadata: Metadata = { title: "Goals" };

export default function Page() {
  return (
    <Suspense fallback={<GoalsSkeleton />}>
      <GoalsView />
    </Suspense>
  );
}
