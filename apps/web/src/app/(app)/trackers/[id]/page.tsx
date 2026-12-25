import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { TrackerDetailView } from "@/features/trackers/tracker-detail";

export const metadata: Metadata = { title: "Tracker" };

export default function TrackerPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-72 w-full max-w-5xl rounded-xl" />}>
      <TrackerDetailView />
    </Suspense>
  );
}
