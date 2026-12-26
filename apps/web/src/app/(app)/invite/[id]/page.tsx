import type { Metadata } from "next";
import { Suspense } from "react";
import { InviteSkeleton } from "@/components/common/skeletons";
import { InviteView } from "@/features/workspaces/invite-view";

export const metadata: Metadata = { title: "Invitation" };

export default function Page() {
  return (
    <Suspense fallback={<InviteSkeleton />}>
      <InviteView />
    </Suspense>
  );
}
