import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { NoteRoute } from "@/features/notes/note-route";

export const metadata: Metadata = { title: "Note" };

export default function NotePage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[70svh] w-full max-w-6xl rounded-xl" />}>
      <NoteRoute />
    </Suspense>
  );
}
