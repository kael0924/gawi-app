import type { Metadata } from "next";
import { Suspense } from "react";
import { DetailSkeleton } from "@/components/common/skeletons";
import { TrackerDetailView } from "@/features/trackers/tracker-detail";

export const metadata: Metadata = { title: "Tracker" };

export default function TrackerPage() {
  return (
    <Suspense fallback={<DetailSkeleton grid />}>
      <TrackerDetailView />
    </Suspense>
  );
}
