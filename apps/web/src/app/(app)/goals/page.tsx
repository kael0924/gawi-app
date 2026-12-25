import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { GoalsView } from "@/features/goals/goals-view";

export const metadata: Metadata = { title: "Goals" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[60svh] w-full max-w-5xl rounded-xl" />}>
      <GoalsView />
    </Suspense>
  );
}
