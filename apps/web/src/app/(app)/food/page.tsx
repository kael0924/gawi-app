import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { FoodView } from "@/features/food/food-view";

export const metadata: Metadata = { title: "Food" };

export default function FoodPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[60svh] w-full max-w-5xl rounded-xl" />}>
      <FoodView />
    </Suspense>
  );
}
