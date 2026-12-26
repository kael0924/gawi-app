import type { Metadata } from "next";
import { QuickLogView } from "@/features/settings/quick-log";

export const metadata: Metadata = { title: "Quick log" };

export default function Page() {
  return <QuickLogView />;
}
