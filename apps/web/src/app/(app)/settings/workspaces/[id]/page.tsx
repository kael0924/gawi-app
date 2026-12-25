import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkspaceManageRoute } from "@/features/settings/workspace-manage";

export const metadata: Metadata = { title: "Workspace" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
      <WorkspaceManageRoute />
    </Suspense>
  );
}
