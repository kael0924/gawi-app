import type { Metadata } from "next";
import { Suspense } from "react";
import { DetailSkeleton } from "@/components/common/skeletons";
import { CaloriesView } from "@/features/trackers/calories";

export const metadata: Metadata = { title: "Calories" };

export default function CaloriesPage() {
  return (
    <Suspense fallback={<DetailSkeleton grid />}>
      <CaloriesView />
    </Suspense>
  );
}
