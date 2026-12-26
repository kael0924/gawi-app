import type { Metadata } from "next";
import { Suspense } from "react";
import { NoteSkeleton } from "@/components/common/skeletons";
import { NoteRoute } from "@/features/notes/note-route";

export const metadata: Metadata = { title: "Note" };

export default function NotePage() {
  return (
    <Suspense fallback={<NoteSkeleton />}>
      <NoteRoute />
    </Suspense>
  );
}
