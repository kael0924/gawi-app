import type { Metadata } from "next";
import { DataSettingsView } from "@/features/settings/data";

export const metadata: Metadata = { title: "Data & account" };

export default function Page() {
  return <DataSettingsView />;
}
