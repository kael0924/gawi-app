import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { InviteView } from "@/features/workspaces/invite-view";

export const metadata: Metadata = { title: "Invitation" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-72 w-full max-w-md rounded-xl" />}>
      <InviteView />
    </Suspense>
  );
}
