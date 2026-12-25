import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { CalendarView } from "@/features/calendar/calendar-view";

export const metadata: Metadata = { title: "Calendar" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[70svh] w-full max-w-5xl rounded-xl" />}>
      <CalendarView />
    </Suspense>
  );
}
