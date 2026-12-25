import type { Metadata } from "next";
import { SecurityView } from "@/features/settings/security";

export const metadata: Metadata = { title: "Security" };

export default function Page() {
  return <SecurityView />;
}
