import type { Metadata } from "next";
import { Suspense } from "react";
import { FoodSkeleton } from "@/components/common/skeletons";
import { FoodWeekView } from "@/features/food/week-view";

export const metadata: Metadata = { title: "Food this week" };

export default function FoodWeekPage() {
  return (
    <Suspense fallback={<FoodSkeleton week />}>
      <FoodWeekView />
    </Suspense>
  );
}
