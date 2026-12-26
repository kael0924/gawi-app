import type { Metadata } from "next";
import { Suspense } from "react";
import { CalendarSkeleton } from "@/components/common/skeletons";
import { CalendarView } from "@/features/calendar/calendar-view";

export const metadata: Metadata = { title: "Calendar" };

export default function Page() {
  return (
    <Suspense fallback={<CalendarSkeleton />}>
      <CalendarView />
    </Suspense>
  );
}
