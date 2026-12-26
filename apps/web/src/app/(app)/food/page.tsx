import type { Metadata } from "next";
import { Suspense } from "react";
import { FoodSkeleton } from "@/components/common/skeletons";
import { FoodView } from "@/features/food/food-view";

export const metadata: Metadata = { title: "Food" };

export default function FoodPage() {
  return (
    <Suspense fallback={<FoodSkeleton />}>
      <FoodView />
    </Suspense>
  );
}
