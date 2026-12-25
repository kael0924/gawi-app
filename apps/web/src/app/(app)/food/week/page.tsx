import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { FoodWeekView } from "@/features/food/week-view";

export const metadata: Metadata = { title: "Food this week" };

export default function FoodWeekPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[60svh] w-full max-w-5xl rounded-xl" />}>
      <FoodWeekView />
    </Suspense>
  );
}
