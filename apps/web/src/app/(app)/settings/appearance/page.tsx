import type { Metadata } from "next";
import { AppearanceView } from "@/features/settings/appearance";

export const metadata: Metadata = { title: "Appearance" };

export default function Page() {
  return <AppearanceView />;
}
