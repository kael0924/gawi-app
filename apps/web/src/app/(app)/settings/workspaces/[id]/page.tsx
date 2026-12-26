import type { Metadata } from "next";
import { Suspense } from "react";
import { WorkspaceManageSkeleton } from "@/components/common/skeletons";
import { WorkspaceManageRoute } from "@/features/settings/workspace-manage";

export const metadata: Metadata = { title: "Workspace" };

export default function Page() {
  return (
    <Suspense fallback={<WorkspaceManageSkeleton />}>
      <WorkspaceManageRoute />
    </Suspense>
  );
}
