import type { Metadata } from "next";
import { WorkspacesView } from "@/features/settings/workspaces";

export const metadata: Metadata = { title: "Workspaces" };

export default function Page() {
  return <WorkspacesView />;
}
