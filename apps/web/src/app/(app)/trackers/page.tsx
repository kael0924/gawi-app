import type { Metadata } from "next";
import { TrackersView } from "@/features/trackers/trackers-view";

export const metadata: Metadata = { title: "Trackers" };

export default function TrackersPage() {
  return <TrackersView />;
}
